import * as THREE from 'three';

// ============================================================================
// Deterministic Daily Seed (YYYY-MM-DD UTC) & Seeded 2D Gradient Noise (fBM)
// ============================================================================

function getUtcDateString() {
  return new Date().toISOString().slice(0, 10);
}

function hashDateString(dateStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < dateStr.length; i += 1) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAILY_DATE_STRING = getUtcDateString();
const DAILY_SEED_INT = hashDateString(DAILY_DATE_STRING);
const prng = mulberry32(DAILY_SEED_INT);

// Build seeded permutation & 2D unit gradient table for smooth C2 Perlin noise
const PERM = new Uint8Array(512);
const GRAD_X = new Float32Array(256);
const GRAD_Y = new Float32Array(256);

{
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) {
    base[i] = i;
    const angle = prng() * Math.PI * 2;
    GRAD_X[i] = Math.cos(angle);
    GRAD_Y[i] = Math.sin(angle);
  }
  for (let i = 255; i > 0; i -= 1) {
    const j = Math.floor(prng() * (i + 1));
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }
  for (let i = 0; i < 512; i += 1) {
    PERM[i] = base[i & 255];
  }
}

// Daily course curve parameters derived deterministically from today's seed
const COURSE_PARAMS = Object.freeze({
  startZ: 70,
  endZ: -1620,
  glideStartZ: 10,
  glideEndZ: -1480,
  halfWidth: 260,
  summitAltitude: 2450,
  phaseA: prng() * Math.PI * 2,
  phaseB: prng() * Math.PI * 2,
  phaseC: prng() * Math.PI * 2,
  freqA: 0.0044 + prng() * 0.0014,
  freqB: 0.0092 + prng() * 0.0026,
  freqC: 0.0175 + prng() * 0.004,
  ampA: 38 + prng() * 16,
  ampB: 18 + prng() * 10,
  ampC: 7 + prng() * 5,
  noiseOffsetX: (prng() - 0.5) * 2000,
  noiseOffsetZ: (prng() - 0.5) * 2000,
});

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function gradNoise2D(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const X = xi & 255;
  const Y = yi & 255;

  const u = fade(xf);
  const v = fade(yf);

  const aa = PERM[PERM[X] + Y];
  const ab = PERM[PERM[X] + Y + 1];
  const ba = PERM[PERM[X + 1] + Y];
  const bb = PERM[PERM[X + 1] + Y + 1];

  const gAA = GRAD_X[aa] * xf + GRAD_Y[aa] * yf;
  const gBA = GRAD_X[ba] * (xf - 1) + GRAD_Y[ba] * yf;
  const gAB = GRAD_X[ab] * xf + GRAD_Y[ab] * (yf - 1);
  const gBB = GRAD_X[bb] * (xf - 1) + GRAD_Y[bb] * (yf - 1);

  return lerp(lerp(gAA, gBA, u), lerp(gAB, gBB, u), v);
}

/**
 * Layered fractional Brownian motion (fBM) noise in approximately [-1, 1].
 */
function fbm2D(x, z, octaves = 5, lacunarity = 2.05, gain = 0.5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;

  for (let i = 0; i < octaves; i += 1) {
    sum += amp * gradNoise2D(x * freq, z * freq);
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }

  return sum / norm;
}

/**
 * Ridged multifractal fBM in [0, 1] for dramatic alpine crests and granite peaks.
 */
function ridgedFbm2D(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;

  for (let i = 0; i < octaves; i += 1) {
    const n = 1.0 - Math.abs(gradNoise2D(x * freq, z * freq));
    sum += amp * n * n;
    norm += amp;
    freq *= 2.15;
    amp *= 0.48;
  }

  return sum / norm;
}

// ============================================================================
// Exported Daily Course & Terrain Query API
// ============================================================================

export function getDailySeed() {
  return {
    date: DAILY_DATE_STRING,
    seed: DAILY_SEED_INT,
  };
}

/**
 * Winding alpine ski valley centerline X coordinate for any downhill Z.
 */
export function getCourseCenterX(z) {
  const { phaseA, phaseB, phaseC, freqA, freqB, freqC, ampA, ampB, ampC } = COURSE_PARAMS;
  return (
    Math.sin(z * freqA + phaseA) * ampA +
    Math.cos(z * freqB + phaseB) * ampB +
    Math.sin(z * freqC + phaseC) * ampC
  );
}

/**
 * Exact procedural elevation at world coordinates (x, z).
 * Use this for grounding skiers, slalom gates, rocks, and alpine trees.
 */
export function getTerrainHeight(x, z) {
  const nx = x + COURSE_PARAMS.noiseOffsetX;
  const nz = z + COURSE_PARAMS.noiseOffsetZ;

  // Overall downhill descent along -Z with natural pitch undulations (steep chutes & flats)
  const downhillDist = -z;
  const baseDescent =
    -downhillDist * 0.295 +
    Math.sin(downhillDist * 0.0085 + COURSE_PARAMS.phaseA) * 8.5 +
    Math.cos(downhillDist * 0.02 + COURSE_PARAMS.phaseB) * 3.2;

  // Distance from the winding ski corridor centerline
  const centerX = getCourseCenterX(z);
  const dx = x - centerX;
  const absDx = Math.abs(dx);

  // Open alpine bowl width gently breathes between 36m and 50m half-width
  const widthMod = fbm2D(0.37, nz * 0.0045, 2) * 7.0;
  const corridorHalfWidth = 42.0 + widthMod;

  // 0 inside the wide open skiable bowl, rising gracefully into craggy mountain walls
  const shoulderMask = smoothstep(corridorHalfWidth * 0.72, corridorHalfWidth * 2.15, absDx);
  const peakMask = smoothstep(corridorHalfWidth * 1.45, corridorHalfWidth * 4.8, absDx);

  // Flowing alpine snow rollers, powder bowls, and sculpted wind-drifts across the run
  const macroRollers = fbm2D(nx * 0.011, nz * 0.011, 4) * 7.8;
  const midWaves = fbm2D(nx * 0.032, nz * 0.032, 3) * 2.1;
  const microSnow = fbm2D(nx * 0.085, nz * 0.085, 2) * 0.34;

  // Gentle natural banked valley basin keeping the run skiable and sunlit
  const valleyBowl = Math.pow(Math.min(absDx / corridorHalfWidth, 1.8), 2.1) * 4.6;

  // Dramatic craggy granite ridges (>32 deg faces) flanking the open alpine basin
  const ridgeCrests = ridgedFbm2D(nx * 0.009, nz * 0.009, 4);
  const cragDetail = ridgedFbm2D(nx * 0.026, nz * 0.026, 3);
  const ridgeLift =
    shoulderMask * (16.0 + ridgeCrests * 42.0 + cragDetail * 14.0) +
    peakMask * (34.0 + ridgeCrests * 74.0);

  // Sculpted rocky spurs & cliff shelves jutting cleanly near the valley edges (>32 deg)
  const spurZone = smoothstep(corridorHalfWidth * 0.75, corridorHalfWidth * 1.4, absDx);
  const spurNoise = Math.max(0, ridgedFbm2D(nx * 0.018 + 14.2, nz * 0.018 - 6.7, 3) - 0.34);
  const rockSpurs = spurZone * spurNoise * 46.0;

  return (
    baseDescent +
    valleyBowl +
    macroRollers * (0.58 + shoulderMask * 0.85) +
    midWaves * (0.68 + shoulderMask * 1.25) +
    microSnow +
    ridgeLift +
    rockSpurs
  );
}

/**
 * Exact unit surface normal at world coordinates (x, z).
 */
export function getTerrainNormal(x, z, target = new THREE.Vector3()) {
  const eps = 0.4;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);

  // Cross product of tangent vectors (2*eps, hR-hL, 0) and (0, hU-hD, 2*eps)
  return target.set(hL - hR, 2 * eps, hD - hU).normalize();
}

/**
 * Local terrain slope angle in degrees (0° = flat, 90° = vertical cliff).
 */
export function getTerrainSlopeDegrees(x, z) {
  const n = getTerrainNormal(x, z);
  return THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(n.y, -1, 1)));
}

// ============================================================================
// Custom Realistic Alpine Snow & Granite Cliff Material (Vertex + Fragment)
// ============================================================================

function createAlpineSnowMaterial(sunDirection) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.44,
    metalness: 0.03,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = { value: sunDirection.clone().normalize() };
    shader.uniforms.uCliffCosThreshold = {
      value: Math.cos(THREE.MathUtils.degToRad(32.0)),
    };

    // Custom vertex shader hooks: pass world-space position & geometric world normal
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 alpineWorldPos = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = alpineWorldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    // Custom fragment shader hooks:
    // - Procedural snow grain & wind-swept sastrugi relief
    // - Slope-based blending (>32° cliffs -> dark stratified granite/slate rock)
    // - Sun-glint specular micro-sparkles on sunlit snow
    // - Cool glacial ambient blue tint in shadow areas & warm golden highlight tint
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform float uCliffCosThreshold;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        vec2 hash22(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.xx + p3.yz) * p3.zy);
        }

        float valueNoise2D(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbmFrag(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * valueNoise2D(p);
            p = rot * p * 2.07;
            a *= 0.5;
          }
          return v;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 geoNormal = normalize(vWorldNormal);

        // Multi-scale procedural rock & snow detail in world space
        float rockMacro = fbmFrag(vWorldPos.xz * 0.065 + vec2(vWorldPos.y * 0.09, -vWorldPos.y * 0.05));
        float rockStrata = fbmFrag(vec2(vWorldPos.x * 0.12 + vWorldPos.z * 0.09, vWorldPos.y * 0.48));
        float rockCracks = valueNoise2D(vWorldPos.xz * 0.72 + vWorldPos.y * 0.92);

        // Slope > 32 degrees blends from crisp snow into dark granite/slate rock
        float cliffEdge = uCliffCosThreshold + (rockMacro - 0.5) * 0.055;
        float rockMask = smoothstep(cliffEdge + 0.045, cliffEdge - 0.055, geoNormal.y);

        // Crisp textured alpine snow with wind-swept sastrugi ripples & fine powder grain
        vec2 windCoord = vec2(vWorldPos.x * 0.28 + vWorldPos.z * 0.08, vWorldPos.z * 0.14 - vWorldPos.x * 0.05);
        float sastrugi = fbmFrag(windCoord);
        float sastrugiDx = fbmFrag(windCoord + vec2(0.18, 0.0)) - sastrugi;
        float sastrugiDz = fbmFrag(windCoord + vec2(0.0, 0.18)) - sastrugi;
        float fineSnow = valueNoise2D(vWorldPos.xz * 2.6);

        vec3 snowLow = vec3(0.83, 0.89, 0.96);
        vec3 snowHigh = vec3(0.97, 0.99, 1.00);
        float snowShade = clamp(0.5 + (sastrugi - 0.5) * 0.48 + (fineSnow - 0.5) * 0.16, 0.0, 1.0);
        vec3 snowAlbedo = mix(snowLow, snowHigh, snowShade);

        // Dark alpine granite & slate rock with stratified bands and sharp fractures
        vec3 slateDark = vec3(0.11, 0.14, 0.18);
        vec3 graniteMid = vec3(0.22, 0.25, 0.30);
        vec3 graniteLight = vec3(0.35, 0.38, 0.43);
        vec3 rockAlbedo = mix(slateDark, graniteMid, smoothstep(0.20, 0.78, rockStrata));
        rockAlbedo = mix(rockAlbedo, graniteLight, smoothstep(0.52, 0.90, rockMacro) * 0.62);
        rockAlbedo *= 0.76 + 0.36 * rockCracks;

        // Subtle windblown frost clinging to upward-facing granite ledges
        float frostDust = smoothstep(0.66, 0.84, geoNormal.y) * smoothstep(0.5, 0.84, rockStrata) * 0.28;
        rockAlbedo = mix(rockAlbedo, snowLow, frostDust);

        diffuseColor.rgb = mix(snowAlbedo, rockAlbedo, rockMask);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // Procedural snow wind-ripple and granite micro-relief normal perturbation
        vec3 microBumpWorld = mix(
          vec3(sastrugiDx * 1.1, 0.0, sastrugiDz * 1.1),
          vec3((rockStrata - 0.5) * 0.65, (rockCracks - 0.5) * 0.45, (rockMacro - 0.5) * 0.65),
          rockMask
        );
        vec3 perturbedViewNormal = normalize(normal + (viewMatrix * vec4(microBumpWorld, 0.0)).xyz * 0.28);
        normal = perturbedViewNormal;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float snowRough = mix(0.34, 0.52, sastrugi);
        float rockRough = mix(0.84, 0.96, rockCracks);
        roughnessFactor = mix(snowRough, rockRough, rockMask);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Cool glacial blue ambient tint in shadows, warm golden highlight tint in direct sun
        vec3 snowShadowTint = mix(vec3(0.70, 0.85, 1.09), vec3(0.88, 0.93, 1.0), rockMask);
        vec3 snowSunTint = mix(vec3(1.08, 1.02, 0.92), vec3(1.03, 0.99, 0.95), rockMask);
        reflectedLight.indirectDiffuse *= snowShadowTint;
        reflectedLight.directDiffuse *= snowSunTint;

        // View-dependent sun-glint specular micro-sparkles on sunlit snow crystals
        vec3 worldViewDir = normalize(cameraPosition - vWorldPos);
        float camDist = length(cameraPosition - vWorldPos);
        float sparkleFade = 1.0 - smoothstep(10.0, 140.0, camDist);
        float sunFacing = smoothstep(0.05, 0.35, dot(geoNormal, uSunDir));
        float snowPresence = 1.0 - rockMask;

        if (sparkleFade > 0.001 && snowPresence > 0.05 && sunFacing > 0.01) {
          vec3 halfVec = normalize(uSunDir + worldViewDir);

          vec2 cellA = floor(vWorldPos.xz * 6.5);
          vec2 rndA = hash22(cellA);
          vec3 flakeNormA = normalize(geoNormal + vec3((rndA.x - 0.5) * 1.15, 0.22, (rndA.y - 0.5) * 1.15));
          float glintA = pow(max(dot(flakeNormA, halfVec), 0.0), 120.0);

          vec2 cellB = floor(vWorldPos.xz * 14.0 + vec2(37.2, 91.7));
          vec2 rndB = hash22(cellB);
          vec3 flakeNormB = normalize(geoNormal + vec3((rndB.x - 0.5) * 1.25, 0.18, (rndB.y - 0.5) * 1.25));
          float glintB = pow(max(dot(flakeNormB, halfVec), 0.0), 160.0);

          float sparkle = (glintA * 2.1 + glintB * 1.6) * sparkleFade * sunFacing * snowPresence;
          reflectedLight.directSpecular += vec3(1.0, 0.96, 0.87) * sparkle * 2.6;
        }`,
      );
  };

  return material;
}

// ============================================================================
// Terrain Mesh Generation
// ============================================================================

/**
 * Generates the massive winding downhill alpine mountain mesh for today's date.
 */
export function createTerrain(sunDirection) {
  const segX = 176;
  const segZ = 520;
  const cols = segX + 1;
  const rows = segZ + 1;
  const vertexCount = cols * rows;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  const zStart = COURSE_PARAMS.startZ;
  const zEnd = COURSE_PARAMS.endZ;
  const zSpan = zStart - zEnd;
  const halfWidth = COURSE_PARAMS.halfWidth;
  const normalTmp = new THREE.Vector3();

  let pIdx = 0;
  let uvIdx = 0;

  for (let iz = 0; iz < rows; iz += 1) {
    const vzRatio = iz / segZ;
    const z = zStart - vzRatio * zSpan;
    const centerX = getCourseCenterX(z);

    for (let ix = 0; ix < cols; ix += 1) {
      const vxRatio = ix / segX;
      // Slightly denser lateral spacing near the skiable corridor for crisp slope detail
      const signed = vxRatio * 2 - 1;
      const curvedOffset = Math.sign(signed) * Math.pow(Math.abs(signed), 1.18) * halfWidth;
      const x = centerX + curvedOffset;
      const y = getTerrainHeight(x, z);

      getTerrainNormal(x, z, normalTmp);

      positions[pIdx] = x;
      positions[pIdx + 1] = y;
      positions[pIdx + 2] = z;

      normals[pIdx] = normalTmp.x;
      normals[pIdx + 1] = normalTmp.y;
      normals[pIdx + 2] = normalTmp.z;

      uvs[uvIdx] = vxRatio;
      uvs[uvIdx + 1] = vzRatio;

      pIdx += 3;
      uvIdx += 2;
    }
  }

  const indexCount = segX * segZ * 6;
  const indices = new Uint32Array(indexCount);
  let iIdx = 0;

  for (let iz = 0; iz < segZ; iz += 1) {
    for (let ix = 0; ix < segX; ix += 1) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = (iz + 1) * cols + ix;
      const d = c + 1;

      // Counter-clockwise winding facing upward (+Y)
      indices[iIdx] = a;
      indices[iIdx + 1] = b;
      indices[iIdx + 2] = c;

      indices[iIdx + 3] = b;
      indices[iIdx + 4] = d;
      indices[iIdx + 5] = c;

      iIdx += 6;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();

  const material = createAlpineSnowMaterial(sunDirection);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  return {
    mesh,
    geometry,
    material,
    course: COURSE_PARAMS,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

// ============================================================================
// Smooth Slope-Tracking Inspection Glide Camera
// ============================================================================

const SPEED_PRESETS = [
  { label: 'Slow', speed: 12 },
  { label: 'Cruise', speed: 24 },
  { label: 'Fast', speed: 42 },
];

const VIEW_PRESETS = [
  { label: 'Slope', heightOffset: 8.8, lookAhead: 68, lookHeightOffset: -2.0 },
  { label: 'Ridge', heightOffset: 28.0, lookAhead: 105, lookHeightOffset: -1.0 },
];

/**
 * Smoothly glides the camera down today's winding mountain course so you can
 * inspect snow micro-sparkles, lighting, shadows, and steep granite cliff faces.
 */
export function createSlopeCameraController(camera, domElement) {
  let zPos = COURSE_PARAMS.glideStartZ;
  let paused = false;
  let speedIdx = 0;
  let viewIdx = 0;

  // Optional gentle drag-to-peek yaw offset (iPad & desktop friendly)
  let dragging = false;
  let lastPointerX = 0;
  let peekOffset = 0;
  let targetPeekOffset = 0;

  const currentPos = new THREE.Vector3();
  const desiredPos = new THREE.Vector3();
  const currentLook = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const focusPoint = new THREE.Vector3();

  function snapToPosition(z) {
    const view = VIEW_PRESETS[viewIdx];
    const x = getCourseCenterX(z);
    const y = getTerrainHeight(x, z) + view.heightOffset;
    currentPos.set(x, y, z);

    const lookZ = z - view.lookAhead;
    const lookX = getCourseCenterX(lookZ);
    const lookY = getTerrainHeight(lookX, lookZ) + view.lookHeightOffset;
    currentLook.set(lookX, lookY, lookZ);

    camera.position.copy(currentPos);
    camera.lookAt(currentLook);
  }

  function handlePointerDown(event) {
    dragging = true;
    lastPointerX = event.clientX;
    domElement.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event) {
    if (!dragging) return;
    const dx = event.clientX - lastPointerX;
    lastPointerX = event.clientX;
    targetPeekOffset = THREE.MathUtils.clamp(targetPeekOffset - dx * 0.08, -26, 26);
  }

  function handlePointerUp() {
    dragging = false;
  }

  domElement.addEventListener('pointerdown', handlePointerDown);
  domElement.addEventListener('pointermove', handlePointerMove);
  domElement.addEventListener('pointerup', handlePointerUp);
  domElement.addEventListener('pointercancel', handlePointerUp);

  snapToPosition(zPos);

  function update(delta) {
    const clampedDelta = Math.min(delta, 0.05);
    const speed = SPEED_PRESETS[speedIdx].speed;
    const view = VIEW_PRESETS[viewIdx];

    if (!paused) {
      zPos -= speed * clampedDelta;
      if (zPos <= COURSE_PARAMS.glideEndZ) {
        zPos = COURSE_PARAMS.glideStartZ;
        snapToPosition(zPos);
      }
    }

    // Gently spring peek offset back toward center when not actively dragging
    if (!dragging) {
      targetPeekOffset = THREE.MathUtils.lerp(targetPeekOffset, 0, Math.min(1, clampedDelta * 1.4));
    }
    peekOffset = THREE.MathUtils.lerp(peekOffset, targetPeekOffset, Math.min(1, clampedDelta * 6.0));

    // Gentle inspection weave along the ski bowl to reveal shadows & snow glints
    const weave = Math.sin(zPos * 0.022) * 3.8;
    const targetX = getCourseCenterX(zPos) + weave;
    const groundY = getTerrainHeight(targetX, zPos);
    desiredPos.set(targetX, groundY + view.heightOffset, zPos);

    const lookZ = zPos - view.lookAhead;
    const lookX = getCourseCenterX(lookZ) + peekOffset;
    const lookGroundY = getTerrainHeight(lookX, lookZ);
    desiredLook.set(lookX, lookGroundY + view.lookHeightOffset, lookZ);

    const smooth = 1 - Math.exp(-clampedDelta * 4.5);
    currentPos.lerp(desiredPos, smooth);
    currentLook.lerp(desiredLook, smooth);

    // Ensure camera never clips below snow surface on steep crests
    const minCamY = getTerrainHeight(currentPos.x, currentPos.z) + 2.4;
    if (currentPos.y < minCamY) {
      currentPos.y = minCamY;
    }

    camera.position.copy(currentPos);
    camera.lookAt(currentLook);

    // Shadow frustum focus slightly ahead of the camera down the slope
    const focusZ = zPos - 55;
    const focusX = getCourseCenterX(focusZ);
    focusPoint.set(focusX, getTerrainHeight(focusX, focusZ), focusZ);

    const distanceRun = Math.max(0, COURSE_PARAMS.glideStartZ - zPos);
    const totalRun = COURSE_PARAMS.glideStartZ - COURSE_PARAMS.glideEndZ;
    const progressPct = Math.min(100, Math.round((distanceRun / totalRun) * 100));

    return {
      focusPoint,
      altitudeMeters: Math.round(COURSE_PARAMS.summitAltitude + groundY),
      distanceMeters: Math.round(distanceRun),
      slopeDegrees: getTerrainSlopeDegrees(targetX, zPos),
      progressPct,
    };
  }

  return {
    update,
    togglePause() {
      paused = !paused;
      return paused;
    },
    cycleSpeed() {
      speedIdx = (speedIdx + 1) % SPEED_PRESETS.length;
      return SPEED_PRESETS[speedIdx].label;
    },
    cycleView() {
      viewIdx = (viewIdx + 1) % VIEW_PRESETS.length;
      return VIEW_PRESETS[viewIdx].label;
    },
    reset() {
      zPos = COURSE_PARAMS.glideStartZ;
      targetPeekOffset = 0;
      peekOffset = 0;
      snapToPosition(zPos);
    },
    getState() {
      return {
        paused,
        speedLabel: SPEED_PRESETS[speedIdx].label,
        viewLabel: VIEW_PRESETS[viewIdx].label,
      };
    },
    dispose() {
      domElement.removeEventListener('pointerdown', handlePointerDown);
      domElement.removeEventListener('pointermove', handlePointerMove);
      domElement.removeEventListener('pointerup', handlePointerUp);
      domElement.removeEventListener('pointercancel', handlePointerUp);
    },
  };
}
