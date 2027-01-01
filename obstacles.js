import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  getDailySeed,
  getCourseCenterX,
  getTerrainHeight,
  getTerrainTextures,
} from './terrain.js';

const CHECKPOINT_ZS = [-750, -1500, -2250];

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
// 1. Sculpted Snow Jump Ramps (Terrain-Conforming Curved Kickers)
// ============================================================================

function computeRampProfile(u, latRatio, lipHeight) {
  // u in [0, 1] from uphill entry (0) to sharp takeoff lip (1); small rounded back drop u in (1, 1.18]
  if (u < 0 || u > 1.18) return { boost: 0, slopeUp: 0 };

  // Smooth lateral snow bank feathering (flat runway center, softly sloped side shoulders)
  const absLat = Math.abs(latRatio);
  if (absLat >= 1.0) return { boost: 0, slopeUp: 0 };
  const latFade = 1.0 - smoothstep(0.62, 1.0, absLat);

  if (u <= 1.0) {
    // Smooth concave ski-kicker curve (gentle transition into steep launch lip)
    const curve = Math.pow(u, 1.72);
    const slope = 1.72 * Math.pow(Math.max(u, 0.001), 0.72) * lipHeight;
    return { boost: curve * lipHeight * latFade, slopeUp: slope * latFade };
  }

  // Steep snow back-face right behind the takeoff lip so ramp looks solid from all angles
  const backT = (u - 1.0) / 0.18;
  const backFall = Math.max(0, 1.0 - backT * backT);
  return { boost: backFall * lipHeight * latFade, slopeUp: 0 };
}

function generateRampPlacements(rng) {
  const ramps = [];
  let z = -68;

  while (z > -2880) {
    // Keep ramps cleanly away from checkpoint archways
    if (CHECKPOINT_ZS.some((cpZ) => Math.abs(z - cpZ) < 42)) {
      z -= 48;
      continue;
    }

    const centerX = getCourseCenterX(z);
    const lateralOffset = (rng() - 0.5) * 20.0;
    const x = centerX + lateralOffset;
    const length = 12.5 + rng() * 3.0;
    const halfWidth = 3.2 + rng() * 0.85;
    const lipHeight = 2.05 + rng() * 0.85;

    // Align ramp slightly with local course downhill tangent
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
      launchPower: 8.6 + lipHeight * 2.1,
    });

    z -= 118 + rng() * 44;
  }

  return ramps;
}

function buildCombinedRampsGeometry(ramps) {
  const segU = 14;
  const segW = 10;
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

  for (let rIdx = 0; rIdx < ramps.length; rIdx += 1) {
    const r = ramps[rIdx];
    const baseVert = rIdx * vertsPerRamp;

    // Forward downhill direction for ramp (matches skier heading convention: -sin, -cos)
    const fwdX = -r.sin;
    const fwdZ = -r.cos;
    const rightX = r.cos;
    const rightZ = -r.sin;

    for (let iu = 0; iu <= segU; iu += 1) {
      // Sample u from -0.02 (buried entry) through 1.0 (launch lip) to 1.18 (back face)
      const u = iu <= segU - 2 ? (iu / (segU - 2)) * 1.02 - 0.02 : 1.0 + ((iu - (segU - 2)) / 2) * 0.18;
      const along = (u - 0.5) * r.length;

      for (let iw = 0; iw <= segW; iw += 1) {
        const latRatio = (iw / segW) * 2.0 - 1.0; // -1..+1
        const across = latRatio * r.halfWidth;

        const wx = r.x + fwdX * along + rightX * across;
        const wz = r.z + fwdZ * along + rightZ * across;
        const baseGroundY = getTerrainHeight(wx, wz);

        const { boost } = computeRampProfile(Math.max(0, u), latRatio, r.lipHeight);
        // Slightly bury perimeter edges (-0.14m) so snow ramp welds invisibly into mountain slope
        const edgeSink = boost <= 0.01 ? -0.14 : 0.02;
        const wy = baseGroundY + boost + edgeSink;

        positions[pOff++] = wx;
        positions[pOff++] = wy;
        positions[pOff++] = wz;

        uvs[uvOff++] = wx * 0.18;
        uvs[uvOff++] = wz * 0.18;
      }
    }

    for (let iu = 0; iu < segU; iu += 1) {
      for (let iw = 0; iw < segW; iw += 1) {
        const a = baseVert + iu * cols + iw;
        const b = a + 1;
        const c = baseVert + (iu + 1) * cols + iw;
        const d = c + 1;
        indices[iOff++] = a;
        indices[iOff++] = c;
        indices[iOff++] = b;
        indices[iOff++] = b;
        indices[iOff++] = c;
        indices[iOff++] = d;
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

  // Bright alpine kicker edge poles with orange/black hazard stripes so ramps read clearly ahead
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.065, 2.35, 8);
  poleGeo.translate(0, 1.05, 0);

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = (y / 32) % 2 === 0 ? '#ff6a1a' : '#f4f8ff';
      ctx.fillRect(0, y, 64, 32);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const poleMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.36,
    metalness: 0.08,
  });

  const mesh = new THREE.InstancedMesh(poleGeo, poleMat, count);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  let idx = 0;
  for (const r of ramps) {
    const fwdX = -r.sin;
    const fwdZ = -r.cos;
    const rightX = r.cos;
    const rightZ = -r.sin;

    // Place marker poles at the outer edges of the launch lip (u = 0.92)
    const along = 0.42 * r.length;
    for (const side of [-1, 1]) {
      const px = r.x + fwdX * along + rightX * side * (r.halfWidth * 0.92);
      const pz = r.z + fwdZ * along + rightZ * side * (r.halfWidth * 0.92);
      const py = getTerrainHeight(px, pz) + r.lipHeight * 0.25;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, r.yaw, side * -0.10);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx++, dummy.matrix);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;

  return {
    mesh,
    dispose() {
      poleGeo.dispose();
      poleMat.dispose();
      tex.dispose();
    },
  };
}

// ============================================================================
// 2. Sculpted Craggy Granite Boulders with Snow Caps (Avoidable Obstacles)
// ============================================================================

function buildBoulderGeometries() {
  // Craggy faceted alpine granite boulder from displaced icosahedron
  const baseGeo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = baseGeo.attributes.position;
  const rng = mulberry32(0x3a91e4c1);

  // Build deterministic angular cleavage planes for sharp natural mountain granite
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

    // Grounded broad base, slightly tapered craggy alpine crown
    const yScale = vy > 0 ? 0.88 : 0.62;
    pos.setXYZ(i, vx * disp * 1.12, vy * disp * yScale, vz * disp * 1.04);
  }
  baseGeo.computeVertexNormals();

  // Snow cap resting naturally on upper boulder facets (slightly lifted & smoothed)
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
      // Tuck lower vertices inside boulder core so only upper snow-pillowed ledges show
      cPos.setXYZ(i, x * 0.62, Math.max(-0.2, y * 0.65), z * 0.62);
    }
  }
  capGeo.computeVertexNormals();

  return { rockGeo: baseGeo, capGeo };
}

function generateRockPlacements(rng, ramps) {
  const rocks = [];
  const targetCount = 72;
  const maxAttempts = 2200;

  for (let attempt = 0; attempt < maxAttempts && rocks.length < targetCount; attempt += 1) {
    const z = -56 - rng() * 2860;

    // Keep clear of checkpoint gates
    if (CHECKPOINT_ZS.some((cpZ) => Math.abs(z - cpZ) < 28)) continue;

    // Keep clear of ramp approaches and landing zones
    if (
      ramps.some((r) => {
        const dz = z - r.z;
        return dz < 22 && dz > -34 && Math.abs(getCourseCenterX(z) - r.x) < 24;
      })
    ) {
      continue;
    }

    const centerX = getCourseCenterX(z);
    // Scatter rocks naturally across the ski corridor (±17m) while keeping opening start line clear
    let lateral = (rng() - 0.5) * 34.0;
    if (z > -82 && Math.abs(lateral) < 5.5) {
      lateral = lateral < 0 ? -7.5 : 7.5;
    }
    const x = centerX + lateral;

    const scaleX = 1.05 + rng() * 1.45;
    const scaleY = 0.85 + rng() * 1.15;
    const scaleZ = 1.05 + rng() * 1.40;
    const hitRadius = Math.max(scaleX, scaleZ) * 0.84;

    // Ensure rocks never cluster into an impassable wall (min 11.5m apart)
    let tooClose = false;
    for (let i = 0; i < rocks.length; i += 1) {
      const other = rocks[i];
      const dx = x - other.x;
      const dz = z - other.z;
      const minGap = 11.5 + hitRadius + other.hitRadius;
      if (dx * dx + dz * dz < minGap * minGap) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const groundY = getTerrainHeight(x, z);
    const y = groundY + scaleY * 0.22;

    rocks.push({
      x,
      y,
      z,
      groundY,
      scaleX,
      scaleY,
      scaleZ,
      rotY: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * 0.22,
      tiltZ: (rng() - 0.5) * 0.22,
      hitRadius,
      topY: y + scaleY * 0.88,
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
  const scaleX = 2.05 / Math.max(size.x, 1e-4);
  const scaleZ = 2.05 / Math.max(size.z, 1e-4);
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
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: sourceMat?.roughnessMap ?? null,
    aoMap: sourceMat?.aoMap ?? null,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.62,
  });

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
        // Cool alpine granite tint & snow resting naturally on upper rock ledges
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 0.90, 0.98), 0.35);
        vec3 rnw = normalize(vRockWorldNormal);
        float snowCap = smoothstep(0.42, 0.76, rnw.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.97, 1.0), snowCap * 0.92);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rSnowCap = smoothstep(0.42, 0.76, normalize(vRockWorldNormal).y);
        roughnessFactor = mix(roughnessFactor, 0.40, rSnowCap);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float lSnow = smoothstep(0.42, 0.76, normalize(vRockWorldNormal).y);
        reflectedLight.indirectDiffuse *= mix(vec3(0.82, 0.88, 1.04), vec3(0.66, 0.78, 1.15), lSnow);`,
      );
  };

  return mat;
}

// ============================================================================
// 3. Exported Mountain Obstacles System (Ramps + Boulders + O(1) Queries)
// ============================================================================

export function createObstacles(sunDirection = new THREE.Vector3(-0.5, 0.42, -0.75).normalize()) {
  const { seed } = getDailySeed();
  const rng = mulberry32((seed ^ 0x4f1bbcdc) >>> 0);

  const textures = getTerrainTextures();
  const ramps = generateRampPlacements(rng);
  const rocks = generateRockPlacements(rng, ramps);

  const group = new THREE.Group();
  group.name = 'MountainObstacles';

  // --- Snow Jump Ramps Mesh ---
  const rampGeo = buildCombinedRampsGeometry(ramps);
  const rampMat = new THREE.MeshStandardMaterial({
    map: textures.snow.albedoMap,
    normalMap: textures.snow.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: textures.snow.roughnessMap,
    roughness: 0.44,
    metalness: 0.02,
    envMapIntensity: 0.92,
  });
  const rampMesh = new THREE.Mesh(rampGeo, rampMat);
  rampMesh.castShadow = true;
  rampMesh.receiveShadow = true;
  rampMesh.frustumCulled = false;
  group.add(rampMesh);

  const rampPoles = buildRampMarkerPoles(ramps);
  if (rampPoles) group.add(rampPoles.mesh);

  // --- Instanced Craggy Snow-Capped Granite Boulders ---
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

  // Subtle sunlit warm / shadow cool contrast on rock snow caps matching terrain
  const normSun = sunDirection.clone().normalize();
  capMat.onBeforeCompile = (shader) => {
    shader.uniforms.uCapSunDir = { value: normSun };
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse *= vec3(0.62, 0.76, 1.15);
      reflectedLight.directDiffuse *= vec3(1.06, 0.99, 0.88);`,
    );
  };

  const rockCount = rocks.length;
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
  const baseColor = new THREE.Color();
  const rockTones = new Float32Array(rockCount);

  // Spatial hash grid for O(1) boulder collision checks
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

    const tone = 0.78 + rng() * 0.34;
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
  if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;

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
   * Samples whether world (x, z) lies on a snow jump ramp.
   * Returns { heightBoost, slopeUp, isLipZone, launchPower } or null.
   */
  function sampleRamp(x, z) {
    for (let i = 0; i < ramps.length; i += 1) {
      const r = ramps[i];
      if (Math.abs(z - r.z) > r.length * 0.82 || Math.abs(x - r.x) > r.halfWidth + r.length * 0.5) {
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

      if (u >= 0 && u <= 1.04 && Math.abs(latRatio) < 0.98) {
        const { boost, slopeUp } = computeRampProfile(Math.min(u, 1.0), latRatio, r.lipHeight);
        if (boost > 0.01) {
          return {
            heightBoost: boost,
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
    checkRockCollision,
    dispose,
  };
}
