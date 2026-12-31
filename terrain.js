import * as THREE from 'three';
import { getSnowPBRMaps, getRockPBRMaps } from './materials.js';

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
  endZ: -3160,
  glideStartZ: 0,
  glideEndZ: -3000,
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

export function getCourseCenterX(z) {
  const { phaseA, phaseB, phaseC, freqA, freqB, freqC, ampA, ampB, ampC } = COURSE_PARAMS;
  return (
    Math.sin(z * freqA + phaseA) * ampA +
    Math.cos(z * freqB + phaseB) * ampB +
    Math.sin(z * freqC + phaseC) * ampC
  );
}

/**
 * Exact procedural elevation at world coordinates (x, z), including layered
 * snow rollers, soft corridor-edge snow ridges/berms, and steep granite walls.
 */
export function getTerrainHeight(x, z) {
  const nx = x + COURSE_PARAMS.noiseOffsetX;
  const nz = z + COURSE_PARAMS.noiseOffsetZ;

  // Overall downhill descent along -Z with natural pitch undulations
  const downhillDist = -z;
  const baseDescent =
    -downhillDist * 0.295 +
    Math.sin(downhillDist * 0.0085 + COURSE_PARAMS.phaseA) * 8.5 +
    Math.cos(downhillDist * 0.02 + COURSE_PARAMS.phaseB) * 3.2;

  const centerX = getCourseCenterX(z);
  const dx = x - centerX;
  const absDx = Math.abs(dx);

  const widthMod = fbm2D(0.37, nz * 0.0045, 2) * 7.0;
  const corridorHalfWidth = 42.0 + widthMod;

  const shoulderMask = smoothstep(corridorHalfWidth * 0.72, corridorHalfWidth * 2.15, absDx);
  const peakMask = smoothstep(corridorHalfWidth * 1.45, corridorHalfWidth * 4.8, absDx);

  // Layered flowing alpine snow rollers, gullies, and wind-sculpted powder waves
  const macroRollers = fbm2D(nx * 0.011, nz * 0.011, 4) * 7.8;
  const midWaves = fbm2D(nx * 0.032, nz * 0.032, 3) * 2.15;
  const microDrifts = fbm2D(nx * 0.078, nz * 0.062, 3) * 0.42;

  // Soft snow ridges / powder berms flanking both edges of the ski corridor (~20–24m)
  const bermCenter = 22.0 + Math.sin(z * 0.012 + COURSE_PARAMS.phaseC) * 2.5;
  const bermDist = (absDx - bermCenter) / 4.6;
  const bermWave = 0.65 + 0.35 * fbm2D(nx * 0.035 + 4.1, nz * 0.025, 2);
  const corridorSnowRidge = Math.exp(-bermDist * bermDist) * 1.55 * bermWave;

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
    corridorSnowRidge +
    macroRollers * (0.58 + shoulderMask * 0.85) +
    midWaves * (0.68 + shoulderMask * 1.25) +
    microDrifts +
    ridgeLift +
    rockSpurs
  );
}

export function getTerrainNormal(x, z, target = new THREE.Vector3()) {
  const eps = 0.4;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);

  return target.set(hL - hR, 2 * eps, hD - hU).normalize();
}

export function getTerrainSlopeDegrees(x, z) {
  const n = getTerrainNormal(x, z);
  return THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(n.y, -1, 1)));
}

// ============================================================================
// Custom PBR Snow & Granite Cliff Material
// (Procedural normal & roughness maps, >32° cliff blend, gully blue/violet
//  ambient shadows, warm crest highlights, and sun-glint micro-sparkles)
// ============================================================================

function createAlpineSnowMaterial(sunDirection) {
  const snowMaps = getSnowPBRMaps();
  const rockMaps = getRockPBRMaps();

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.44,
    metalness: 0.03,
    envMapIntensity: 0.88,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = { value: sunDirection.clone().normalize() };
    shader.uniforms.uCliffCosThreshold = {
      value: Math.cos(THREE.MathUtils.degToRad(32.0)),
    };
    shader.uniforms.uSnowNormalMap = { value: snowMaps.normalMap };
    shader.uniforms.uSnowRoughMap = { value: snowMaps.roughnessMap };
    shader.uniforms.uRockNormalMap = { value: rockMaps.normalMap };
    shader.uniforms.uRockRoughMap = { value: rockMaps.roughnessMap };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aCurvature;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vCurvature;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 alpineWorldPos = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = alpineWorldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vCurvature = aCurvature;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform float uCliffCosThreshold;
        uniform sampler2D uSnowNormalMap;
        uniform sampler2D uSnowRoughMap;
        uniform sampler2D uRockNormalMap;
        uniform sampler2D uRockRoughMap;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vCurvature;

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

        // World-space procedural PBR texture coordinates
        vec2 snowUV = vWorldPos.xz * 0.068;
        vec2 rockUV = vec2(vWorldPos.x * 0.055 + vWorldPos.z * 0.045, vWorldPos.y * 0.095);

        float snowRoughSample = texture2D(uSnowRoughMap, snowUV).r;
        float rockRoughSample = texture2D(uRockRoughMap, rockUV).r;
        vec3 snowNormTex = texture2D(uSnowNormalMap, snowUV).xyz * 2.0 - 1.0;
        vec3 rockNormTex = texture2D(uRockNormalMap, rockUV).xyz * 2.0 - 1.0;

        float rockMacro = fbmFrag(vWorldPos.xz * 0.065 + vec2(vWorldPos.y * 0.09, -vWorldPos.y * 0.05));
        float rockStrata = fbmFrag(vec2(vWorldPos.x * 0.12 + vWorldPos.z * 0.09, vWorldPos.y * 0.48));
        float rockCracks = valueNoise2D(vWorldPos.xz * 0.72 + vWorldPos.y * 0.92);

        // Slope > 32 degrees transitions crisply from wind-packed snow to rough dark slate/granite
        float cliffEdge = uCliffCosThreshold + (rockMacro - 0.5) * 0.055;
        float rockMask = smoothstep(cliffEdge + 0.042, cliffEdge - 0.052, geoNormal.y);

        // Gully concavity (< 0) vs convex ridge crest (> 0) for subtle alpine snow depth
        float gullyMask = clamp(-vCurvature * 1.4, 0.0, 1.0);
        float crestMask = clamp(vCurvature * 1.4, 0.0, 1.0);

        // Crisp wind-packed snow albedo with subtle blue-violet trough depth & warm bright crests
        vec2 windCoord = vec2(vWorldPos.x * 0.28 + vWorldPos.z * 0.08, vWorldPos.z * 0.14 - vWorldPos.x * 0.05);
        float sastrugi = fbmFrag(windCoord);
        vec3 snowGully = vec3(0.75, 0.81, 0.94);
        vec3 snowMid = vec3(0.88, 0.92, 0.98);
        vec3 snowCrest = vec3(0.99, 0.98, 0.96);

        vec3 snowAlbedo = mix(snowMid, snowGully, gullyMask * 0.55);
        snowAlbedo = mix(snowAlbedo, snowCrest, clamp(crestMask * 0.55 + (sastrugi - 0.45) * 0.4, 0.0, 1.0));

        // Dark rough slate & granite rock on steep cliffs (>32 deg)
        vec3 slateDeep = vec3(0.09, 0.11, 0.15);
        vec3 graniteMid = vec3(0.19, 0.22, 0.27);
        vec3 graniteEdge = vec3(0.32, 0.35, 0.41);
        vec3 rockAlbedo = mix(slateDeep, graniteMid, smoothstep(0.20, 0.78, rockStrata));
        rockAlbedo = mix(rockAlbedo, graniteEdge, smoothstep(0.50, 0.90, rockMacro) * 0.65);
        rockAlbedo *= 0.74 + 0.36 * rockCracks;

        // Subtle windblown snow dusting caught on flatter cliff ledges
        float ledgeDust = smoothstep(0.68, 0.84, geoNormal.y) * smoothstep(0.52, 0.85, rockStrata) * 0.26;
        rockAlbedo = mix(rockAlbedo, snowMid, ledgeDust);

        diffuseColor.rgb = mix(snowAlbedo, rockAlbedo, rockMask);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // World-space procedural snow sastrugi & fractured rock PBR normal perturbation
        vec3 snowBumpWorld = vec3(snowNormTex.x, 0.0, snowNormTex.y) * 0.42;
        vec3 rockBumpWorld = vec3(rockNormTex.x, rockNormTex.y * 0.55, rockNormTex.x * 0.45) * 0.75;
        vec3 combinedBump = mix(snowBumpWorld, rockBumpWorld, rockMask);
        normal = normalize(normal + (viewMatrix * vec4(combinedBump, 0.0)).xyz * 0.34);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float snowRough = mix(0.28, 0.54, snowRoughSample);
        float rockRough = mix(0.84, 0.97, rockRoughSample);
        roughnessFactor = mix(snowRough, rockRough, rockMask);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Cool blue/violet ambient shadows in gullies; warm golden highlights on snow crests
        vec3 gullyTint = mix(vec3(0.70, 0.82, 1.12), vec3(0.64, 0.71, 1.14), gullyMask);
        vec3 snowShadowTint = mix(gullyTint, vec3(0.84, 0.89, 1.02), rockMask);
        vec3 crestWarm = mix(vec3(1.08, 1.01, 0.90), vec3(1.14, 1.04, 0.87), crestMask);
        vec3 snowSunTint = mix(crestWarm, vec3(1.03, 0.98, 0.92), rockMask);

        reflectedLight.indirectDiffuse *= snowShadowTint;
        reflectedLight.directDiffuse *= snowSunTint;

        // Crisp view-dependent sun-glint specular micro-sparkles on sunlit snow crystals
        vec3 worldViewDir = normalize(cameraPosition - vWorldPos);
        float camDist = length(cameraPosition - vWorldPos);
        float sparkleFade = 1.0 - smoothstep(12.0, 145.0, camDist);
        float sunFacing = smoothstep(0.05, 0.34, dot(geoNormal, uSunDir));
        float snowPresence = 1.0 - rockMask;

        if (sparkleFade > 0.001 && snowPresence > 0.05 && sunFacing > 0.01) {
          vec3 halfVec = normalize(uSunDir + worldViewDir);

          vec2 cellA = floor(vWorldPos.xz * 6.8);
          vec2 rndA = hash22(cellA);
          vec3 flakeNormA = normalize(geoNormal + vec3((rndA.x - 0.5) * 1.15, 0.22, (rndA.y - 0.5) * 1.15));
          float glintA = pow(max(dot(flakeNormA, halfVec), 0.0), 130.0);

          vec2 cellB = floor(vWorldPos.xz * 15.0 + vec2(37.2, 91.7));
          vec2 rndB = hash22(cellB);
          vec3 flakeNormB = normalize(geoNormal + vec3((rndB.x - 0.5) * 1.25, 0.18, (rndB.y - 0.5) * 1.25));
          float glintB = pow(max(dot(flakeNormB, halfVec), 0.0), 175.0);

          float sparkle = (glintA * 2.25 + glintB * 1.75) * sparkleFade * sunFacing * snowPresence;
          reflectedLight.directSpecular += vec3(1.12, 1.02, 0.88) * sparkle * 2.8;
        }`,
      );
  };

  return material;
}

// ============================================================================
// Terrain Mesh Generation (with Curvature Attribute for Gully & Crest Shading)
// ============================================================================

export function createTerrain(sunDirection) {
  const segX = 168;
  const segZ = 720;
  const cols = segX + 1;
  const rows = segZ + 1;
  const vertexCount = cols * rows;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const curvature = new Float32Array(vertexCount);

  const zStart = COURSE_PARAMS.startZ;
  const zEnd = COURSE_PARAMS.endZ;
  const zSpan = zStart - zEnd;
  const halfWidth = COURSE_PARAMS.halfWidth;
  const normalTmp = new THREE.Vector3();

  let pIdx = 0;
  let uvIdx = 0;
  let vIdx = 0;

  for (let iz = 0; iz < rows; iz += 1) {
    const vzRatio = iz / segZ;
    const z = zStart - vzRatio * zSpan;
    const centerX = getCourseCenterX(z);

    for (let ix = 0; ix < cols; ix += 1) {
      const vxRatio = ix / segX;
      const signed = vxRatio * 2 - 1;
      const curvedOffset = Math.sign(signed) * Math.pow(Math.abs(signed), 1.18) * halfWidth;
      const x = centerX + curvedOffset;
      const y = getTerrainHeight(x, z);

      getTerrainNormal(x, z, normalTmp);

      // Local concavity/crest curvature via 4-point neighborhood Laplacian
      const sampleSpan = 3.2;
      const avgNeighbors =
        (getTerrainHeight(x - sampleSpan, z) +
          getTerrainHeight(x + sampleSpan, z) +
          getTerrainHeight(x, z - sampleSpan) +
          getTerrainHeight(x, z + sampleSpan)) *
        0.25;
      curvature[vIdx] = THREE.MathUtils.clamp((y - avgNeighbors) * 0.42, -1, 1);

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
      vIdx += 1;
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
  geometry.setAttribute('aCurvature', new THREE.BufferAttribute(curvature, 1));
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
// Smooth Slope-Tracking Inspection Glide Camera (Preserved Export)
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

export function createSlopeCameraController(camera, domElement) {
  let zPos = COURSE_PARAMS.glideStartZ;
  let paused = false;
  let speedIdx = 0;
  let viewIdx = 0;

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

    if (!dragging) {
      targetPeekOffset = THREE.MathUtils.lerp(targetPeekOffset, 0, Math.min(1, clampedDelta * 1.4));
    }
    peekOffset = THREE.MathUtils.lerp(peekOffset, targetPeekOffset, Math.min(1, clampedDelta * 6.0));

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

    const minCamY = getTerrainHeight(currentPos.x, currentPos.z) + 2.4;
    if (currentPos.y < minCamY) {
      currentPos.y = minCamY;
    }

    camera.position.copy(currentPos);
    camera.lookAt(currentLook);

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
