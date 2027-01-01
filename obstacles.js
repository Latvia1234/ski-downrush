import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  getDailySeed,
  getCourseCenterX,
  getTerrainHeight,
  getTerrainTextures,
  createAlpineSnowMaterial,
} from './terrain.js';

const CHECKPOINT_ZS = [-750, -1500, -2250];
const ARCHWAY_ZONES = [
  { z: 0, halfWidth: 12.0, zPad: 11.0 },
  { z: -750, halfWidth: 15.5, zPad: 12.0 },
  { z: -1500, halfWidth: 15.5, zPad: 12.0 },
  { z: -2250, halfWidth: 15.5, zPad: 12.0 },
  { z: -3000, halfWidth: 17.5, zPad: 13.0 },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// ============================================================================
// 1. Sculpted Snow Jump Ramps (Smooth Terrain-Welded Alpine Kickers)
// ============================================================================

const RAMP_DECK_PAD = 0.11;

/**
 * Smooth C1 elevation profile for a sculpted alpine snow kicker.
 * Inside the rideable deck (u in [0, 1.22], |latRatio| < 1), adds a gentle
 * clearance pad (+0.11m) so coarse terrain triangles NEVER poke through or
 * Z-fight. Beyond the deck perimeter, the snow skirt curves smoothly down
 * (-0.58m) into the mountain snowpack with zero hard step discontinuity.
 */
function computeRampSurfaceOffset(u, latRatio, lipHeight) {
  const absLat = Math.abs(latRatio);

  // Smooth lateral deck shoulder & buried perimeter skirt
  const latDeckMask = 1.0 - smoothstep(0.64, 1.0, absLat);
  const latPadMask = 1.0 - smoothstep(0.86, 1.04, absLat);
  const latSkirtT = smoothstep(0.96, 1.16, absLat);

  // Longitudinal deck curve & buried entry/exit skirts
  let boost = 0;
  let slopeUp = 0;

  if (u > 0 && u <= 1.0) {
    // Smooth concave World Cup ski-kicker curve (gentle transition into crisp takeoff lip)
    const curve = Math.pow(u, 1.72);
    boost = curve * lipHeight * latDeckMask;
    slopeUp = 1.72 * Math.pow(Math.max(u, 0.001), 0.72) * lipHeight * latDeckMask;
  } else if (u > 1.0 && u <= 1.24) {
    // Smooth snow back-wall behind the takeoff lip so ramp reads as a solid snowpack block
    const backT = (u - 1.0) / 0.24;
    const backFall = 0.5 * (1.0 + Math.cos(backT * Math.PI));
    boost = backFall * lipHeight * latDeckMask;
  }

  const uPadIn = smoothstep(-0.04, 0.08, u);
  const uPadOut = 1.0 - smoothstep(1.14, 1.26, u);
  const padLift = RAMP_DECK_PAD * uPadIn * uPadOut * latPadMask;

  // Smooth buried snow skirt around all 4 edges (prevents floating edges & normal artifacts)
  const uFrontSkirt = smoothstep(0.0, -0.10, u);
  const uBackSkirt = smoothstep(1.20, 1.34, u);
  const skirtMask = Math.max(latSkirtT, Math.max(uFrontSkirt, uBackSkirt));
  const skirtSink = -0.58 * skirtMask * skirtMask;

  return {
    offsetY: boost + padLift + skirtSink,
    rideBoost: boost + padLift,
    slopeUp,
  };
}

function generateRampPlacements(rng) {
  const ramps = [];
  let z = -72;

  while (z > -2870) {
    // Keep ramps cleanly away from checkpoint archways
    if (CHECKPOINT_ZS.some((cpZ) => Math.abs(z - cpZ) < 46)) {
      z -= 52;
      continue;
    }

    const centerX = getCourseCenterX(z);
    // Keep ramps well inside the groomed central ski corridor (never clipping side trees!)
    const lateralOffset = (rng() - 0.5) * 16.5;
    const x = centerX + lateralOffset;
    const length = 13.0 + rng() * 3.0;
    const halfWidth = 3.3 + rng() * 0.8;
    const lipHeight = 2.0 + rng() * 0.8;

    // Align ramp naturally with local course downhill tangent
    const xAhead = getCourseCenterX(z - 16);
    const yaw = Math.atan2(-(xAhead - centerX), 16) * 0.65;

    ramps.push({
      x,
      z,
      yaw,
      cos: Math.cos(yaw),
      sin: Math.sin(yaw),
      length,
      halfWidth,
      lipHeight,
      launchPower: 8.4 + lipHeight * 2.1,
    });

    z -= 122 + rng() * 44;
  }

  return ramps;
}

function buildCombinedRampsGeometry(ramps) {
  const segU = 22;
  const segW = 18;
  const cols = segW + 1;
  const rows = segU + 1;
  const vertsPerRamp = cols * rows;
  const idxPerRamp = segU * segW * 6;

  const positions = new Float32Array(ramps.length * vertsPerRamp * 3);
  const uvs = new Float32Array(ramps.length * vertsPerRamp * 2);
  const indices = new Uint32Array(ramps.length * idxPerRamp);

  let pOff = 0;
  let uvOff = 0;
  let iOff = 0;

  // Non-uniform longitudinal sample stations: dense near entry apron, launch lip & back face
  const uStations = [];
  for (let iu = 0; iu <= segU; iu += 1) {
    const t = iu / segU;
    if (iu === 0) uStations.push(-0.10);
    else if (iu === 1) uStations.push(-0.03);
    else if (iu <= segU - 4) {
      const deckT = (iu - 2) / (segU - 6);
      uStations.push(deckT);
    } else if (iu === segU - 3) uStations.push(1.04);
    else if (iu === segU - 2) uStations.push(1.13);
    else if (iu === segU - 1) uStations.push(1.23);
    else uStations.push(1.34);
  }

  // Non-uniform lateral stations: smooth buried left/right skirts + crisp shoulder bevels
  const latStations = [];
  for (let iw = 0; iw <= segW; iw += 1) {
    const t = (iw / segW) * 2.0 - 1.0; // -1..+1
    latStations.push(t * 1.16);
  }

  for (let rIdx = 0; rIdx < ramps.length; rIdx += 1) {
    const r = ramps[rIdx];
    const baseVert = rIdx * vertsPerRamp;

    // Forward downhill direction for ramp (matches skier heading convention: -sin, -cos)
    const fwdX = -r.sin;
    const fwdZ = -r.cos;
    const rightX = r.cos;
    const rightZ = -r.sin;

    for (let iu = 0; iu <= segU; iu += 1) {
      const u = uStations[iu];
      const along = (u - 0.5) * r.length;

      for (let iw = 0; iw <= segW; iw += 1) {
        const latRatio = latStations[iw];
        const across = latRatio * r.halfWidth;

        const wx = r.x + fwdX * along + rightX * across;
        const wz = r.z + fwdZ * along + rightZ * across;
        const baseGroundY = getTerrainHeight(wx, wz);

        const { offsetY } = computeRampSurfaceOffset(u, latRatio, r.lipHeight);
        const wy = baseGroundY + offsetY;

        positions[pOff++] = wx;
        positions[pOff++] = wy;
        positions[pOff++] = wz;

        // Store (latRatio, u) in UV so the ramp snow shader paints crisp FIS blue/orange dye lines
        uvs[uvOff++] = latRatio;
        uvs[uvOff++] = u;
      }
    }

    for (let iu = 0; iu < segU; iu += 1) {
      for (let iw = 0; iw < segW; iw += 1) {
        const a = baseVert + iu * cols + iw;
        const b = a + 1;
        const c = baseVert + (iu + 1) * cols + iw;
        const d = c + 1;
        // Winding (a, b, c) with (b-a)=+right and (c-a)=+fwd(-Z) produces upward +Y normals!
        indices[iOff++] = a;
        indices[iOff++] = b;
        indices[iOff++] = c;
        indices[iOff++] = b;
        indices[iOff++] = d;
        indices[iOff++] = c;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildRampMarkerPoles(ramps) {
  const count = ramps.length * 2;
  if (count === 0) return null;

  // Realistic FIS alpine kicker marker poles with snow-buried rubber boots & high-vis hazard stripes
  const poleGeo = new THREE.CylinderGeometry(0.044, 0.052, 2.55, 10);
  poleGeo.translate(0, 1.02, 0); // Bottom -0.255m buries firmly into the ramp snow shoulder

  const bootGeo = new THREE.CylinderGeometry(0.095, 0.135, 0.36, 10);
  bootGeo.translate(0, -0.02, 0);

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = (y / 32) % 2 === 0 ? '#ee541c' : '#f4f8ff';
      ctx.fillRect(0, y, 64, 32);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const poleMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.34,
    metalness: 0.06,
    envMapIntensity: 0.7,
  });

  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x1b2330,
    roughness: 0.86,
    metalness: 0.06,
  });

  const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, count);
  const bootMesh = new THREE.InstancedMesh(bootGeo, bootMat, count);
  poleMesh.castShadow = true;
  poleMesh.receiveShadow = true;
  bootMesh.castShadow = true;
  bootMesh.receiveShadow = true;
  poleMesh.frustumCulled = false;
  bootMesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  let idx = 0;
  for (const r of ramps) {
    const fwdX = -r.sin;
    const fwdZ = -r.cos;
    const rightX = r.cos;
    const rightZ = -r.sin;

    // Anchor marker poles accurately onto the launch lip side shoulders (u = 0.90, latRatio = ±0.88)
    const uPole = 0.90;
    const along = (uPole - 0.5) * r.length;
    for (const side of [-1, 1]) {
      const latRatio = side * 0.88;
      const px = r.x + fwdX * along + rightX * (latRatio * r.halfWidth);
      const pz = r.z + fwdZ * along + rightZ * (latRatio * r.halfWidth);
      const { offsetY } = computeRampSurfaceOffset(uPole, latRatio, r.lipHeight);
      const py = getTerrainHeight(px, pz) + Math.max(0, offsetY);

      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, r.yaw, side * -0.09);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(idx, dummy.matrix);
      bootMesh.setMatrixAt(idx, dummy.matrix);
      idx += 1;
    }
  }
  poleMesh.instanceMatrix.needsUpdate = true;
  bootMesh.instanceMatrix.needsUpdate = true;

  const group = new THREE.Group();
  group.name = 'RampMarkerPoles';
  group.add(poleMesh, bootMesh);

  return {
    mesh: group,
    dispose() {
      poleGeo.dispose();
      bootGeo.dispose();
      poleMat.dispose();
      bootMat.dispose();
      tex.dispose();
    },
  };
}

// ============================================================================
// 2. Sculpted Craggy Granite Boulders + Embedded Alpine Snow-Drift Collars
// ============================================================================

function buildBoulderGeometries() {
  // Craggy faceted alpine granite boulder from displaced icosahedron (instant fallback)
  const baseGeo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = baseGeo.attributes.position;
  const rng = mulberry32(0x3a91e4c1);

  const planes = [];
  for (let i = 0; i < 9; i += 1) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    planes.push({
      nx: Math.sin(phi) * Math.cos(theta),
      ny: Math.cos(phi),
      nz: Math.sin(phi) * Math.sin(theta),
      strength: 0.14 + rng() * 0.16,
      phase: rng() * Math.PI * 2,
    });
  }

  for (let i = 0; i < pos.count; i += 1) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);

    let disp = 1.0;
    for (let p = 0; p < planes.length; p += 1) {
      const pl = planes[p];
      const d = vx * pl.nx + vy * pl.ny + vz * pl.nz;
      disp += Math.sin(d * 3.1 + pl.phase) * pl.strength * 0.45;
      if (d > 0.55) {
        disp -= (d - 0.55) * pl.strength * 0.72;
      }
    }

    const yScale = vy > 0 ? 0.88 : 0.62;
    pos.setXYZ(i, vx * disp * 1.12, vy * disp * yScale, vz * disp * 1.04);
  }
  baseGeo.computeVertexNormals();

  // Snow cap resting naturally on upper boulder facets (fallback only)
  const capGeo = baseGeo.clone();
  const cPos = capGeo.attributes.position;
  const cNorm = capGeo.attributes.normal;
  for (let i = 0; i < cPos.count; i += 1) {
    const ny = cNorm.getY(i);
    const x = cPos.getX(i);
    const y = cPos.getY(i);
    const z = cPos.getZ(i);

    if (ny > 0.24 && y > 0.04) {
      const lift = smoothstep(0.24, 0.78, ny) * 0.14;
      cPos.setXYZ(i, x * 0.99, y + lift, z * 0.99);
    } else {
      cPos.setXYZ(i, x * 0.62, Math.max(-0.2, y * 0.65), z * 0.62);
    }
  }
  capGeo.computeVertexNormals();

  return { rockGeo: baseGeo, capGeo };
}

/**
 * Builds an organic banked alpine snow-drift collar that surrounds the base of
 * each granite boulder so boulders look embedded in wind-drifted snow rather
 * than floating or pasted onto the mountain slope.
 */
function buildBoulderSnowDriftGeometry() {
  const segR = 18;
  const segRad = 5;
  const cols = segR + 1;
  const rows = segRad + 1;

  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices = new Uint16Array(segR * segRad * 6);

  // Radial rings from inner rock core (r=0.45) out to buried snow feather (r=1.68)
  const rings = [
    { r: 0.48, y: 0.36 },
    { r: 0.78, y: 0.29 },
    { r: 1.04, y: 0.16 },
    { r: 1.28, y: 0.03 },
    { r: 1.50, y: -0.14 },
    { r: 1.72, y: -0.44 },
  ];

  let pOff = 0;
  let uvOff = 0;
  for (let ir = 0; ir <= segRad; ir += 1) {
    const ring = rings[ir];
    const radialT = ir / segRad;
    for (let ia = 0; ia <= segR; ia += 1) {
      const u = ia / segR;
      const theta = u * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);

      // Subtle asymmetric wind-packed snow tail on one flank of the boulder
      const driftAsym = 1.0 + 0.16 * Math.sin(theta * 2.0 + 0.6) + 0.14 * Math.max(0, sin);
      const rad = ring.r * driftAsym;
      const yLift = ring.y + Math.max(0, sin) * (1.0 - radialT) * 0.14;

      positions[pOff++] = cos * rad;
      positions[pOff++] = yLift;
      positions[pOff++] = sin * rad;

      uvs[uvOff++] = u;
      uvs[uvOff++] = radialT;
    }
  }

  let iOff = 0;
  for (let ir = 0; ir < segRad; ir += 1) {
    for (let ia = 0; ia < segR; ia += 1) {
      const a = ir * cols + ia;
      const b = a + 1;
      const c = (ir + 1) * cols + ia;
      const d = c + 1;
      indices[iOff++] = a;
      indices[iOff++] = b;
      indices[iOff++] = c;
      indices[iOff++] = b;
      indices[iOff++] = d;
      indices[iOff++] = c;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function isPointInsideRampBuffer(x, z, r, extraWidth, approachPad, landingPad) {
  const dx = x - r.x;
  const dz = z - r.z;
  const fwdX = -r.sin;
  const fwdZ = -r.cos;
  const rightX = r.cos;
  const rightZ = -r.sin;

  const along = dx * fwdX + dz * fwdZ;
  const across = dx * rightX + dz * rightZ;

  const halfL = r.length * 0.5;
  return (
    along >= -(halfL + approachPad) &&
    along <= halfL + landingPad &&
    Math.abs(across) <= r.halfWidth + extraWidth
  );
}

function generateRockPlacements(rng, ramps) {
  const rocks = [];
  const targetCount = 72;
  const maxAttempts = 2600;

  for (let attempt = 0; attempt < maxAttempts && rocks.length < targetCount; attempt += 1) {
    const z = -62 - rng() * 2845;

    // Keep generously clear of start, checkpoint, and finish archway zones
    if (ARCHWAY_ZONES.some((az) => Math.abs(z - az.z) < 30)) continue;

    const centerX = getCourseCenterX(z);
    // Scatter rocks naturally across the ski corridor (±16.5m) while keeping opening start line clear
    let lateral = (rng() - 0.5) * 33.0;
    if (z > -88 && Math.abs(lateral) < 6.0) {
      lateral = lateral < 0 ? -8.0 : 8.0;
    }
    const x = centerX + lateral;

    const scaleX = 1.05 + rng() * 1.40;
    const scaleY = 0.85 + rng() * 1.12;
    const scaleZ = 1.05 + rng() * 1.38;
    const hitRadius = Math.max(scaleX, scaleZ) * 0.84;

    // Exact oriented clearance from every snow ramp's approach, deck, sides, and landing zone
    if (ramps.some((r) => isPointInsideRampBuffer(x, z, r, hitRadius + 4.5, 16.0, 26.0))) {
      continue;
    }

    // Ensure rocks never cluster into an impassable wall or clip each other (min 12m apart)
    let tooClose = false;
    for (let i = 0; i < rocks.length; i += 1) {
      const other = rocks[i];
      const dx = x - other.x;
      const dz = z - other.z;
      const minGap = 12.0 + hitRadius + other.hitRadius;
      if (dx * dx + dz * dz < minGap * minGap) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const groundY = getTerrainHeight(x, z);
    // Embed boulder base slightly deeper into snowpack so steep slopes never expose underside gaps
    const y = groundY + scaleY * 0.14;

    rocks.push({
      x,
      y,
      z,
      groundY,
      scaleX,
      scaleY,
      scaleZ,
      rotY: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * 0.18,
      tiltZ: (rng() - 0.5) * 0.18,
      hitRadius,
      topY: y + scaleY * 0.86,
    });
  }

  return rocks;
}

// ============================================================================
// 2b. Realistic Poly Haven Photogrammetry Granite Boulder GLB Loader
// ============================================================================

const BOULDER_GLB_URLS = [
  './assets/models/boulder_granite_a.glb',
  './assets/models/boulder_granite_b.glb',
];

let cachedBoulderAssetsPromise = null;

function normalizeBoulderGeometry(rawGeo) {
  const geo = rawGeo.clone();
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  // Match procedural boulder envelope (~2.1m wide, ~1.65m tall at unit scale)
  const scaleX = 2.08 / Math.max(size.x, 1e-4);
  const scaleZ = 2.08 / Math.max(size.z, 1e-4);
  const horizScale = Math.min(scaleX, scaleZ);
  const scaleY = Math.min(horizScale * 1.45, 1.72 / Math.max(size.y, 1e-4));

  const m = new THREE.Matrix4()
    .makeScale(horizScale, scaleY, horizScale)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));
  geo.applyMatrix4(m);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function loadBoulderAssets() {
  if (cachedBoulderAssetsPromise) return cachedBoulderAssetsPromise;

  const loader = new GLTFLoader();
  cachedBoulderAssetsPromise = Promise.all(
    BOULDER_GLB_URLS.map((url) =>
      loader.loadAsync(url).then((gltf) => {
        let foundMesh = null;
        gltf.scene.traverse((obj) => {
          if (!foundMesh && obj.isMesh && obj.geometry) {
            foundMesh = obj;
          }
        });
        if (!foundMesh) throw new Error(`Boulder GLB has no mesh: ${url}`);
        return {
          geometry: normalizeBoulderGeometry(foundMesh.geometry),
          sourceMaterial: foundMesh.material,
        };
      }),
    ),
  );
  return cachedBoulderAssetsPromise;
}

function createGlbBoulderMaterial(sourceMat, sunDirection) {
  const mat = new THREE.MeshStandardMaterial({
    map: sourceMat?.map ?? null,
    normalMap: sourceMat?.normalMap ?? null,
    normalScale: new THREE.Vector2(1.35, 1.35),
    roughnessMap: sourceMat?.roughnessMap ?? null,
    aoMap: sourceMat?.aoMap ?? null,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.65,
  });

  mat.customProgramCacheKey = () => 'glb-alpine-boulder-v2';

  const normSun = sunDirection.clone().normalize();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRockSunDir = { value: normSun };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRockWorldNormal;
        varying vec3 vRockWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 rwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          rwp = instanceMatrix * rwp;
        #endif
        rwp = modelMatrix * rwp;
        vRockWorldPos = rwp.xyz;

        vec3 rwn = objectNormal;
        #ifdef USE_INSTANCING
          rwn = mat3(instanceMatrix) * rwn;
        #endif
        vRockWorldNormal = normalize(mat3(modelMatrix) * rwn);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRockSunDir;
        varying vec3 vRockWorldNormal;
        varying vec3 vRockWorldPos;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Harmonize granite tone with alpine cliff slate & break snow-cap edge organically
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.76, 0.82, 0.92), 0.48);
        vec3 rnw = normalize(vRockWorldNormal);
        float driftBreak = sin(vRockWorldPos.x * 3.2 + vRockWorldPos.z * 2.7) * 0.08 +
          cos(vRockWorldPos.x * 7.1 - vRockWorldPos.z * 6.3) * 0.04;
        float snowCap = smoothstep(0.46 + driftBreak, 0.74 + driftBreak, rnw.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.97, 1.0), snowCap * 0.92);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec3 rnwR = normalize(vRockWorldNormal);
        float rDriftBreak = sin(vRockWorldPos.x * 3.2 + vRockWorldPos.z * 2.7) * 0.08;
        float rSnowCap = smoothstep(0.46 + rDriftBreak, 0.74 + rDriftBreak, rnwR.y);
        roughnessFactor = mix(roughnessFactor, 0.38, rSnowCap);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        vec3 rnwL = normalize(vRockWorldNormal);
        float lSnow = smoothstep(0.46, 0.76, rnwL.y);
        reflectedLight.indirectDiffuse *= mix(vec3(0.78, 0.85, 1.04), vec3(0.60, 0.74, 1.16), lSnow);
        reflectedLight.directDiffuse *= mix(vec3(1.02, 0.97, 0.90), vec3(1.08, 1.00, 0.88), lSnow);`,
      );
  };

  return mat;
}

// ============================================================================
// 3. Exported Mountain Obstacles System (Ramps + Boulders + Clearance Queries)
// ============================================================================

export function createObstacles(sunDirection = new THREE.Vector3(-0.5, 0.42, -0.75).normalize()) {
  const { seed } = getDailySeed();
  const rng = mulberry32((seed ^ 0x4f1bbcdc) >>> 0);

  const textures = getTerrainTextures();
  const ramps = generateRampPlacements(rng);
  const rocks = generateRockPlacements(rng, ramps);

  const group = new THREE.Group();
  group.name = 'MountainObstacles';

  // --- Sculpted Snow Jump Ramps (Sharing Photorealistic Alpine Snow PBR + FIS Dye Lines) ---
  const rampGeo = buildCombinedRampsGeometry(ramps);
  const rampMat = createAlpineSnowMaterial(sunDirection, { isRamp: true });
  const rampMesh = new THREE.Mesh(rampGeo, rampMat);
  rampMesh.castShadow = true;
  rampMesh.receiveShadow = true;
  rampMesh.frustumCulled = false;
  group.add(rampMesh);

  const rampPoles = buildRampMarkerPoles(ramps);
  if (rampPoles) group.add(rampPoles.mesh);

  // --- Banked Snow-Drift Collars Around Every Granite Boulder ---
  const driftGeo = buildBoulderSnowDriftGeometry();
  const driftMat = createAlpineSnowMaterial(sunDirection, { isSnowDrift: true });
  const rockCount = rocks.length;
  const driftMesh = new THREE.InstancedMesh(driftGeo, driftMat, Math.max(1, rockCount));
  driftMesh.count = rockCount;
  driftMesh.castShadow = false;
  driftMesh.receiveShadow = true;
  driftMesh.frustumCulled = false;

  // --- Instanced Craggy Snow-Capped Granite Boulders (Instant Procedural Fallback) ---
  const { rockGeo, capGeo } = buildBoulderGeometries();

  const rockMat = new THREE.MeshStandardMaterial({
    map: textures.rock.albedoMap,
    normalMap: textures.rock.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: textures.rock.roughnessMap,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.55,
  });

  const capMat = new THREE.MeshStandardMaterial({
    map: textures.snow.albedoMap,
    normalMap: textures.snow.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: textures.snow.roughnessMap,
    roughness: 0.42,
    metalness: 0.02,
    envMapIntensity: 0.88,
  });

  const normSun = sunDirection.clone().normalize();
  capMat.customProgramCacheKey = () => 'procedural-boulder-cap-v1';
  capMat.onBeforeCompile = (shader) => {
    shader.uniforms.uCapSunDir = { value: normSun };
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse *= vec3(0.62, 0.76, 1.15);
      reflectedLight.directDiffuse *= vec3(1.06, 0.99, 0.88);`,
    );
  };

  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, rockCount));
  const rockSnowMesh = new THREE.InstancedMesh(capGeo, capMat, Math.max(1, rockCount));
  rockMesh.count = rockCount;
  rockSnowMesh.count = rockCount;
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  rockSnowMesh.castShadow = true;
  rockSnowMesh.receiveShadow = true;
  rockMesh.frustumCulled = false;
  rockSnowMesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const driftDummy = new THREE.Object3D();
  const baseColor = new THREE.Color();
  const rockTones = new Float32Array(rockCount);

  // Spatial hash grid for O(1) boulder collision & clearance checks
  const colCellSize = 8.0;
  const rockGrid = new Map();

  for (let i = 0; i < rockCount; i += 1) {
    const b = rocks[i];
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(b.tiltX, b.rotY, b.tiltZ, 'YXZ');
    dummy.scale.set(b.scaleX, b.scaleY, b.scaleZ);
    dummy.updateMatrix();

    rockMesh.setMatrixAt(i, dummy.matrix);
    rockSnowMesh.setMatrixAt(i, dummy.matrix);

    // Banked snow-drift collar hugging terrain around boulder base
    driftDummy.position.set(b.x, b.groundY - 0.06, b.z);
    driftDummy.rotation.set(0, b.rotY * 0.5, 0);
    driftDummy.scale.set(b.scaleX * 0.96, Math.min(0.76, b.scaleY * 0.52), b.scaleZ * 0.96);
    driftDummy.updateMatrix();
    driftMesh.setMatrixAt(i, driftDummy.matrix);

    const tone = 0.78 + rng() * 0.32;
    rockTones[i] = tone;
    baseColor.setRGB(tone, tone * 1.02, tone * 1.08);
    rockMesh.setColorAt(i, baseColor);

    const cx = Math.floor(b.x / colCellSize);
    const cz = Math.floor(b.z / colCellSize);
    const key = `${cx},${cz}`;
    let bucket = rockGrid.get(key);
    if (!bucket) {
      bucket = [];
      rockGrid.set(key, bucket);
    }
    bucket.push(b);
  }

  rockMesh.instanceMatrix.needsUpdate = true;
  rockSnowMesh.instanceMatrix.needsUpdate = true;
  driftMesh.instanceMatrix.needsUpdate = true;
  if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;

  group.add(driftMesh);

  const fallbackRockGroup = new THREE.Group();
  fallbackRockGroup.name = 'ProceduralBoulderFallback';
  fallbackRockGroup.add(rockMesh, rockSnowMesh);
  group.add(fallbackRockGroup);

  let disposed = false;
  const glbMaterials = [];
  const glbMeshes = [];

  // Progressively swap procedural boulders to realistic Poly Haven photogrammetry GLBs
  loadBoulderAssets()
    .then((variants) => {
      if (disposed || rockCount === 0) return;

      const glbGroup = new THREE.Group();
      glbGroup.name = 'RealisticGLBBoulders';

      for (let v = 0; v < variants.length; v += 1) {
        const subset = [];
        for (let i = 0; i < rockCount; i += 1) {
          if (i % variants.length === v) subset.push(i);
        }
        if (subset.length === 0) continue;

        const mat = createGlbBoulderMaterial(variants[v].sourceMaterial, sunDirection);
        glbMaterials.push(mat);

        const inst = new THREE.InstancedMesh(variants[v].geometry, mat, subset.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.frustumCulled = false;

        for (let k = 0; k < subset.length; k += 1) {
          const i = subset[k];
          const b = rocks[i];
          dummy.position.set(b.x, b.y, b.z);
          dummy.rotation.set(b.tiltX, b.rotY, b.tiltZ, 'YXZ');
          dummy.scale.set(b.scaleX, b.scaleY, b.scaleZ);
          dummy.updateMatrix();
          inst.setMatrixAt(k, dummy.matrix);

          const tone = 0.85 + (rockTones[i] - 0.78) * 0.75;
          baseColor.setRGB(tone, tone * 1.02, tone * 1.06);
          inst.setColorAt(k, baseColor);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        glbGroup.add(inst);
        glbMeshes.push(inst);
      }

      group.add(glbGroup);
      group.remove(fallbackRockGroup);
      rockGeo.dispose();
      capGeo.dispose();
      rockMat.dispose();
      capMat.dispose();
    })
    .catch((err) => {
      console.warn('GLB boulder load failed; keeping procedural boulders:', err);
    });

  /**
   * Samples whether world (x, z) lies on a sculpted snow jump ramp.
   * Returns { heightBoost, slopeUp, isLipZone, launchPower } or null.
   */
  function sampleRamp(x, z) {
    for (let i = 0; i < ramps.length; i += 1) {
      const r = ramps[i];
      if (Math.abs(z - r.z) > r.length * 0.85 || Math.abs(x - r.x) > r.halfWidth + r.length * 0.52) {
        continue;
      }
      const dx = x - r.x;
      const dz = z - r.z;
      const fwdX = -r.sin;
      const fwdZ = -r.cos;
      const rightX = r.cos;
      const rightZ = -r.sin;

      const along = dx * fwdX + dz * fwdZ;
      const across = dx * rightX + dz * rightZ;
      const u = along / r.length + 0.5;
      const latRatio = across / r.halfWidth;

      if (u >= -0.02 && u <= 1.04 && Math.abs(latRatio) < 0.98) {
        const { rideBoost, slopeUp } = computeRampSurfaceOffset(Math.min(u, 1.0), latRatio, r.lipHeight);
        if (rideBoost > 0.015) {
          return {
            heightBoost: rideBoost,
            slopeUp: slopeUp / r.length,
            isLipZone: u >= 0.84 && Math.abs(latRatio) < 0.82,
            launchPower: r.launchPower * (1.0 - smoothstep(0.62, 0.95, Math.abs(latRatio))),
          };
        }
      }
    }
    return null;
  }

  /**
   * Unified clearance check used by trees.js & game.js so zero trees, slalom gates,
   * or signage ever intersect or clip into ramps, boulders, or course archways.
   */
  function isClearOfObstacles(x, z, padRadius = 2.0, includeArchways = true) {
    if (includeArchways) {
      for (let i = 0; i < ARCHWAY_ZONES.length; i += 1) {
        const az = ARCHWAY_ZONES[i];
        if (Math.abs(z - az.z) < az.zPad + padRadius) {
          const cx = getCourseCenterX(az.z);
          if (Math.abs(x - cx) < az.halfWidth + padRadius) {
            return false;
          }
        }
      }
    }

    for (let i = 0; i < ramps.length; i += 1) {
      const r = ramps[i];
      if (Math.abs(z - r.z) > r.length + 18 + padRadius) continue;
      if (isPointInsideRampBuffer(x, z, r, padRadius + 2.2, 6.0 + padRadius, 12.0 + padRadius)) {
        return false;
      }
    }

    const cx = Math.floor(x / colCellSize);
    const cz = Math.floor(z / colCellSize);
    const searchCells = Math.ceil((padRadius + 3.5) / colCellSize);
    for (let dx = -searchCells; dx <= searchCells; dx += 1) {
      for (let dz = -searchCells; dz <= searchCells; dz += 1) {
        const bucket = rockGrid.get(`${cx + dx},${cz + dz}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const b = bucket[i];
          const minDist = b.hitRadius + padRadius + 1.0;
          const ddx = x - b.x;
          const ddz = z - b.z;
          if (ddx * ddx + ddz * ddz < minDist * minDist) {
            return false;
          }
        }
      }
    }

    return true;
  }

  /**
   * O(1) spatial-hash collision check against all corridor boulders.
   * Skier can cleanly jump OVER boulders when airborne above `topY`.
   */
  function checkRockCollision(x, y, z, skierRadius = 0.42) {
    const cx = Math.floor(x / colCellSize);
    const cz = Math.floor(z / colCellSize);

    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const bucket = rockGrid.get(`${cx + dx},${cz + dz}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const b = bucket[i];
          if (y > b.topY - 0.16) continue;
          const ddx = x - b.x;
          const ddz = z - b.z;
          const minDist = skierRadius + b.hitRadius;
          if (ddx * ddx + ddz * ddz < minDist * minDist) {
            return { hit: true, type: 'rock', x: b.x, z: b.z };
          }
        }
      }
    }
    return null;
  }

  function dispose() {
    disposed = true;
    rampGeo.dispose();
    rampMat.dispose();
    driftGeo.dispose();
    driftMat.dispose();
    rampPoles?.dispose();
    if (fallbackRockGroup.parent === group) {
      rockGeo.dispose();
      capGeo.dispose();
      rockMat.dispose();
      capMat.dispose();
    }
    for (const m of glbMaterials) m.dispose();
  }

  return {
    group,
    rampCount: ramps.length,
    rockCount,
    sampleRamp,
    isClearOfObstacles,
    checkRockCollision,
    dispose,
  };
}
