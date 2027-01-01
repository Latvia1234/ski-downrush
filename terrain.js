import * as THREE from 'three';

// ============================================================================
// Deterministic Daily Seed (YYYY-MM-DD UTC) & Smooth C2 Gradient fBM Noise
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
// High-Resolution (512x512) Procedural Canvas PBR Textures for Snow & Granite
// (Albedo, NormalMap, RoughnessMap — seamlessly tileable for close-up clarity)
// ============================================================================

function hashTile(x, y, seed) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileValueNoise(u, v, px, py, seed) {
  const fx = u * px;
  const fy = v * py;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const xi0 = ((x0 % px) + px) % px;
  const xi1 = (xi0 + 1) % px;
  const yi0 = ((y0 % py) + py) % py;
  const yi1 = (yi0 + 1) % py;

  const a = hashTile(xi0, yi0, seed);
  const b = hashTile(xi1, yi0, seed);
  const c = hashTile(xi0, yi1, seed);
  const d = hashTile(xi1, yi1, seed);

  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

function tileFbm(u, v, px, py, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * tileValueNoise(u, v, px * freq, py * freq, seed + i * 53);
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function makeCanvasTexture(canvas, isColor = false) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function generateCanvasPBRSet(size, sampleFn, normalStrength) {
  const albedoCanvas = document.createElement('canvas');
  const normalCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  albedoCanvas.width = normalCanvas.width = roughCanvas.width = size;
  albedoCanvas.height = normalCanvas.height = roughCanvas.height = size;

  const aCtx = albedoCanvas.getContext('2d');
  const nCtx = normalCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  const aImg = aCtx.createImageData(size, size);
  const nImg = nCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const heights = new Float32Array(size * size);
  const out = { h: 0, r: 0, g: 0, b: 0, rough: 0.5 };

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;
      sampleFn(u, v, out);
      heights[idx] = out.h;

      const p = idx * 4;
      aImg.data[p] = Math.max(0, Math.min(255, Math.round(out.r * 255)));
      aImg.data[p + 1] = Math.max(0, Math.min(255, Math.round(out.g * 255)));
      aImg.data[p + 2] = Math.max(0, Math.min(255, Math.round(out.b * 255)));
      aImg.data[p + 3] = 255;

      const rv = Math.max(0, Math.min(255, Math.round(out.rough * 255)));
      rImg.data[p] = rv;
      rImg.data[p + 1] = rv;
      rImg.data[p + 2] = rv;
      rImg.data[p + 3] = 255;
    }
  }

  for (let y = 0; y < size; y += 1) {
    const y0 = (y - 1 + size) % size;
    const y1 = (y + 1) % size;
    for (let x = 0; x < size; x += 1) {
      const x0 = (x - 1 + size) % size;
      const x1 = (x + 1) % size;

      const hL = heights[y * size + x0];
      const hR = heights[y * size + x1];
      const hD = heights[y0 * size + x];
      const hU = heights[y1 * size + x];

      const dx = (hL - hR) * normalStrength;
      const dy = (hD - hU) * normalStrength;
      const dz = 1.0;
      const inv = 1 / Math.hypot(dx, dy, dz);

      const p = (y * size + x) * 4;
      nImg.data[p] = Math.round((dx * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    albedoMap: makeCanvasTexture(albedoCanvas, true),
    normalMap: makeCanvasTexture(normalCanvas, false),
    roughnessMap: makeCanvasTexture(roughCanvas, false),
  };
}

function tileRidgedFbm(u, v, px, py, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    const n = 1.0 - Math.abs(tileValueNoise(u, v, px * freq, py * freq, seed + i * 71) * 2.0 - 1.0);
    sum += amp * n * n;
    norm += amp;
    freq *= 2;
    amp *= 0.48;
  }
  return sum / norm;
}

let cachedTerrainTextures = null;

function getHighResTerrainTextures() {
  if (cachedTerrainTextures) return cachedTerrainTextures;

  // 512x512 Photorealistic Alpine Powder & Wind-Carved Sastrugi Snow PBR Set
  // Combines domain-warped wind drifts, churned piste powder clumps, and crisp ice-crystal grain
  const snow = generateCanvasPBRSet(
    512,
    (u, v, out) => {
      // Domain warp breaks up grid alignment completely for organic natural drifts
      const warpX = (tileFbm(u, v, 4, 4, 3, 101) - 0.5) * 0.24;
      const warpY = (tileFbm(u, v, 4, 4, 3, 157) - 0.5) * 0.24;
      const wu = (u + warpX + 1.0) % 1.0;
      const wv = (v + warpY + 1.0) % 1.0;

      // Elongated wind-carved sastrugi pillows & sharp undercut drift crests
      const macroDrift = tileFbm(wu, wv, 4, 8, 4, 107);
      const windRidge = tileRidgedFbm(wu, wv, 6, 12, 3, 211);
      // Softly churned alpine ski-slope powder chunks & granular clumping
      const powderClumps = tileRidgedFbm(u, v, 20, 20, 3, 317);
      const fineClumps = tileValueNoise(u, v, 48, 48, 431);
      // Subtle downhill groomed/skied snow micro-streaks
      const skiGrain = tileValueNoise(wu, wv, 36, 8, 521);
      const microCrystal = tileValueNoise(u, v, 128, 128, 619);

      const h =
        macroDrift * 0.34 +
        windRidge * 0.26 +
        powderClumps * 0.20 +
        fineClumps * 0.10 +
        skiGrain * 0.06 +
        microCrystal * 0.04;
      out.h = h;

      // Authentic alpine snow tonal range: subtle cool blue-grey micro-occlusion in pockets -> clean snow crests
      const pocketAO = smoothstep(0.16, 0.84, h);
      const clumpPop = (powderClumps - 0.5) * 0.045 + (microCrystal - 0.5) * 0.028;
      out.r = lerp(0.77, 0.985, pocketAO) + clumpPop;
      out.g = lerp(0.83, 0.990, pocketAO) + clumpPop * 0.92;
      out.b = lerp(0.92, 0.998, pocketAO) + clumpPop * 0.72;

      // Wind-glazed crust ridges have silky sheen (0.28), churned loose powder pockets are matte (0.78)
      const glazedCrust = smoothstep(0.45, 0.88, windRidge * 0.65 + macroDrift * 0.35);
      out.rough = lerp(0.78, 0.28, glazedCrust) + (fineClumps - 0.5) * 0.12;
    },
    9.4,
  );

  // 512x512 Stratified Dark Alpine Granite & Slate Cliff Rock
  const rock = generateCanvasPBRSet(
    512,
    (u, v, out) => {
      const warp = tileFbm(u, v, 4, 4, 3, 509) * 0.35;
      // Layered diagonal/horizontal metamorphic strata & angular cleavage
      const strata = tileFbm(u, (v + warp * 0.45) % 1, 4, 16, 4, 613);
      const ridgeA = 1 - Math.abs(tileValueNoise(u, v, 8, 12, 719) * 2 - 1);
      const ridgeB = 1 - Math.abs(tileValueNoise(u, v, 20, 20, 823) * 2 - 1);
      const crack = smoothstep(0.0, 0.18, Math.abs(tileFbm(u, v, 10, 10, 3, 929) - 0.5));
      const speckle = tileValueNoise(u, v, 96, 96, 1031);

      const h = (strata * 0.45 + ridgeA * ridgeA * 0.28 + ridgeB * 0.17 + speckle * 0.10) * (0.45 + 0.55 * crack);
      out.h = h;

      // Dark alpine slate/granite with mica flecks & deep dark fracture crevices
      const baseTone = lerp(0.08, 0.36, h) * (0.52 + 0.48 * crack);
      const warmTint = smoothstep(0.45, 0.85, strata) * 0.035;
      const mica = speckle > 0.92 ? 0.09 : 0.0;
      out.r = baseTone + warmTint + mica;
      out.g = baseTone * 1.04 + warmTint * 0.7 + mica;
      out.b = baseTone * 1.14 + mica;

      out.rough = lerp(0.96, 0.74, ridgeA * crack) - mica * 1.8;
    },
    7.2,
  );

  cachedTerrainTextures = { snow, rock };
  return cachedTerrainTextures;
}

export function getTerrainTextures() {
  return getHighResTerrainTextures();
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
 * Exact procedural elevation at world coordinates (x, z) with flowing alpine
 * rollers, soft corridor-edge snow berms, and dramatic >30° granite cliffs.
 */
export function getTerrainHeight(x, z) {
  const nx = x + COURSE_PARAMS.noiseOffsetX;
  const nz = z + COURSE_PARAMS.noiseOffsetZ;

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

  // Layered rollers, concave gullies, and subtle wind-drifts across the snowpack
  const macroRollers = fbm2D(nx * 0.011, nz * 0.011, 4) * 7.8;
  const midWaves = fbm2D(nx * 0.032, nz * 0.032, 3) * 2.15;
  const microDrifts = fbm2D(nx * 0.078, nz * 0.062, 3) * 0.42;

  // Soft snow ridges flanking both edges of the ski corridor
  const bermCenter = 22.0 + Math.sin(z * 0.012 + COURSE_PARAMS.phaseC) * 2.5;
  const bermDist = (absDx - bermCenter) / 4.6;
  const bermWave = 0.65 + 0.35 * fbm2D(nx * 0.035 + 4.1, nz * 0.025, 2);
  const corridorSnowRidge = Math.exp(-bermDist * bermDist) * 1.55 * bermWave;

  const valleyBowl = Math.pow(Math.min(absDx / corridorHalfWidth, 1.8), 2.1) * 4.6;

  // Dramatic craggy granite ridges (>30° cliff faces) framing the open ski basin
  const ridgeCrests = ridgedFbm2D(nx * 0.009, nz * 0.009, 4);
  const cragDetail = ridgedFbm2D(nx * 0.026, nz * 0.026, 3);
  const ridgeLift =
    shoulderMask * (16.0 + ridgeCrests * 42.0 + cragDetail * 14.0) +
    peakMask * (34.0 + ridgeCrests * 74.0);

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
// High-Detail Close-Up PBR Snow, Groomed Corduroy & Stratified Granite Material
// ============================================================================

export function createAlpineSnowMaterial(sunDirection, options = {}) {
  const { isRamp = false, isSnowDrift = false } = options;
  const { snow, rock } = getHighResTerrainTextures();

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: isRamp ? 0.40 : 0.44,
    metalness: 0.03,
    envMapIntensity: 0.92,
    polygonOffset: isRamp || isSnowDrift,
    polygonOffsetFactor: isRamp ? -1.5 : isSnowDrift ? -1.0 : 0,
    polygonOffsetUnits: isRamp ? -2.0 : isSnowDrift ? -1.5 : 0,
  });

  const cacheKey = isRamp
    ? 'alpine-snow-ramp-v2'
    : isSnowDrift
      ? 'alpine-snow-drift-v2'
      : 'alpine-snow-terrain-v2';
  material.customProgramCacheKey = () => cacheKey;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = { value: sunDirection.clone().normalize() };
    // Sharp cliff transition at > 30 degrees slope (cos(30°) = 0.866025)
    shader.uniforms.uCliffCosThreshold = {
      value: Math.cos(THREE.MathUtils.degToRad(30.0)),
    };
    shader.uniforms.uSnowAlbedo = { value: snow.albedoMap };
    shader.uniforms.uSnowNormal = { value: snow.normalMap };
    shader.uniforms.uSnowRough = { value: snow.roughnessMap };
    shader.uniforms.uRockAlbedo = { value: rock.albedoMap };
    shader.uniforms.uRockNormal = { value: rock.normalMap };
    shader.uniforms.uRockRough = { value: rock.roughnessMap };

    const extraVertDecl = isRamp
      ? `varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vRampUv;
        varying float vCurvature;
        varying float vPisteMask;
        varying vec2 vCourseCoord;`
      : isSnowDrift
        ? `varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vCurvature;
        varying float vPisteMask;
        varying vec2 vCourseCoord;`
        : `attribute float aCurvature;
        attribute float aPisteMask;
        attribute vec2 aCourseCoord;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vCurvature;
        varying float vPisteMask;
        varying vec2 vCourseCoord;`;

    const extraVertBody = isRamp
      ? `vec4 alpineWorldPos = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = alpineWorldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vRampUv = uv;
        vCurvature = 0.22;
        vPisteMask = 0.85;
        vCourseCoord = vec2(uv.x * 4.0, uv.y * 14.0);`
      : isSnowDrift
        ? `vec4 driftPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          driftPos = instanceMatrix * driftPos;
        #endif
        driftPos = modelMatrix * driftPos;
        vWorldPos = driftPos.xyz;
        vec3 driftN = objectNormal;
        #ifdef USE_INSTANCING
          driftN = mat3(instanceMatrix) * driftN;
        #endif
        vWorldNormal = normalize(mat3(modelMatrix) * driftN);
        vCurvature = 0.14;
        vPisteMask = 0.0;
        vCourseCoord = vec2(0.0);`
        : `vec4 alpineWorldPos = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = alpineWorldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vCurvature = aCurvature;
        vPisteMask = aPisteMask;
        vCourseCoord = aCourseCoord;`;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${extraVertDecl}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${extraVertBody}`);

    const fragDecl = isRamp
      ? `varying vec2 vRampUv;`
      : ``;

    const rampDyeLogic = isRamp
      ? `
        // Authentic FIS World Cup alpine kicker dye lines (subtle ice-blue apron rails & orange takeoff lip stripe)
        float absLat = abs(vRampUv.x);
        float alongU = vRampUv.y;
        float onDeck = smoothstep(0.02, 0.09, alongU) * (1.0 - smoothstep(1.00, 1.04, alongU));
        float sideLine = smoothstep(0.76, 0.80, absLat) * (1.0 - smoothstep(0.86, 0.90, absLat)) * onDeck;
        float lipStripe = smoothstep(0.915, 0.94, alongU) * (1.0 - smoothstep(0.985, 1.005, alongU)) * (1.0 - smoothstep(0.80, 0.87, absLat));
        // Dashed subtle distance ticks along the kicker runway
        float tickDash = smoothstep(0.45, 0.65, sin(alongU * 28.0)) * sideLine;
        float dyeNoise = 0.72 + 0.28 * snowColMicro.r;
        snowAlbedo = mix(snowAlbedo, vec3(0.24, 0.50, 0.86) * dyeNoise, (sideLine * 0.42 + tickDash * 0.14));
        snowAlbedo = mix(snowAlbedo, vec3(0.92, 0.34, 0.14) * dyeNoise, lipStripe * 0.58);
      `
      : ``;

    const rockBlendLogic =
      isRamp || isSnowDrift
        ? `
        float rockMask = 0.0;
        vec3 rockNormTex = vec3(0.0, 1.0, 0.0);
        float rockRoughSample = 0.85;
        vec3 rockAlbedo = snowAlbedo;
      `
        : `
        // Triplanar-style world rock UVs so vertical cliffs show crisp horizontal granite strata
        vec2 rockUVX = vec2(vWorldPos.z * 0.056, vWorldPos.y * 0.078);
        vec2 rockUVZ = vec2(vWorldPos.x * 0.056, vWorldPos.y * 0.078);
        vec2 rockUVFineX = vec2(vWorldPos.z * 0.16 + 0.31, vWorldPos.y * 0.22);
        vec2 rockUVFineZ = vec2(vWorldPos.x * 0.16 + 0.31, vWorldPos.y * 0.22);
        float triWeightX = abs(geoNormal.x) / max(abs(geoNormal.x) + abs(geoNormal.z), 0.001);

        vec3 rockAlbedoMacro = mix(
          texture2D(uRockAlbedo, rockUVZ).rgb,
          texture2D(uRockAlbedo, rockUVX).rgb,
          triWeightX
        );
        vec3 rockAlbedoFine = mix(
          texture2D(uRockAlbedo, rockUVFineZ).rgb,
          texture2D(uRockAlbedo, rockUVFineX).rgb,
          triWeightX
        );
        vec3 rockAlbedo = mix(rockAlbedoMacro, rockAlbedoMacro * (0.68 + rockAlbedoFine * 1.45), 0.52);

        vec3 rockNormMacro = mix(
          texture2D(uRockNormal, rockUVZ).xyz * 2.0 - 1.0,
          texture2D(uRockNormal, rockUVX).xyz * 2.0 - 1.0,
          triWeightX
        );
        vec3 rockNormFine = mix(
          texture2D(uRockNormal, rockUVFineZ).xyz * 2.0 - 1.0,
          texture2D(uRockNormal, rockUVFineX).xyz * 2.0 - 1.0,
          triWeightX
        );
        vec3 rockNormTex = normalize(rockNormMacro + rockNormFine * 0.55);

        float rockRoughSample = mix(
          texture2D(uRockRough, rockUVZ).r,
          texture2D(uRockRough, rockUVX).r,
          triWeightX
        );

        // Sharp slope blend at > 30° exposing stratified dark granite with snow tucked into flat ledges & couloirs
        float strataBreak = (rockAlbedoMacro.r - 0.19) * 0.26 + (rockAlbedoFine.b - 0.20) * 0.10;
        float cliffEdge = uCliffCosThreshold + strataBreak;
        float rockMask = smoothstep(cliffEdge + 0.026, cliffEdge - 0.038, geoNormal.y);

        // Snow clinging inside flatter horizontal strata shelves & windward granite pockets
        float flatLedgeSnow = smoothstep(0.60, 0.84, geoNormal.y + rockNormTex.y * 0.26) *
          smoothstep(0.11, 0.28, rockAlbedoMacro.b) * 0.68;
        // Deep shadow darkening inside sharp fracture crevices
        float rockCrevice = smoothstep(0.08, 0.26, rockAlbedoFine.r);
        rockAlbedo *= mix(0.64, 1.08, rockCrevice);
        rockAlbedo = mix(rockAlbedo, snowAlbedo * 0.94, flatLedgeSnow);
      `;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform float uCliffCosThreshold;
        uniform sampler2D uSnowAlbedo;
        uniform sampler2D uSnowNormal;
        uniform sampler2D uSnowRough;
        uniform sampler2D uRockAlbedo;
        uniform sampler2D uRockNormal;
        uniform sampler2D uRockRough;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vCurvature;
        varying float vPisteMask;
        varying vec2 vCourseCoord;
        ${fragDecl}

        vec2 hash22(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.xx + p3.yz) * p3.zy);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 geoNormal = normalize(vWorldNormal);

        // Three rotated world-space snow scales completely eliminate tiling & add crisp close-up powder relief
        float camDistCol = length(cameraPosition - vWorldPos);
        float nearDetailFade = 1.0 - smoothstep(14.0, 68.0, camDistCol);
        float corduroyFade = (1.0 - smoothstep(8.0, 44.0, camDistCol)) * clamp(vPisteMask, 0.0, 1.0);

        vec2 snowUVMicro = vWorldPos.xz * 0.42;
        vec2 rotMid = vec2(
          vWorldPos.x * 0.866 - vWorldPos.z * 0.500,
          vWorldPos.x * 0.500 + vWorldPos.z * 0.866
        );
        vec2 snowUVMid = rotMid * 0.115 + vec2(0.19, 0.43);
        vec2 rotMacro = vec2(
          vWorldPos.x * 0.600 + vWorldPos.z * 0.800,
          -vWorldPos.x * 0.800 + vWorldPos.z * 0.600
        );
        vec2 snowUVMacro = rotMacro * 0.028 + vec2(0.37, 0.61);

        vec3 snowColMicro = texture2D(uSnowAlbedo, snowUVMicro).rgb;
        vec3 snowColMid = texture2D(uSnowAlbedo, snowUVMid).rgb;
        vec3 snowColMacro = texture2D(uSnowAlbedo, snowUVMacro).rgb;
        vec3 snowAlbedo = mix(mix(snowColMacro, snowColMid, 0.58), snowColMicro, 0.42 * nearDetailFade + 0.14);

        vec3 snowNormMicro = texture2D(uSnowNormal, snowUVMicro).xyz * 2.0 - 1.0;
        vec3 snowNormMid = texture2D(uSnowNormal, snowUVMid).xyz * 2.0 - 1.0;
        vec3 snowNormMacro = texture2D(uSnowNormal, snowUVMacro).xyz * 2.0 - 1.0;
        // Rotate mid & macro tangent normals back into world XZ frame
        vec2 nMidW = vec2(
          snowNormMid.x * 0.866 + snowNormMid.y * 0.500,
          -snowNormMid.x * 0.500 + snowNormMid.y * 0.866
        );
        vec2 nMacroW = vec2(
          snowNormMacro.x * 0.600 - snowNormMacro.y * 0.800,
          snowNormMacro.x * 0.800 + snowNormMacro.y * 0.600
        );

        // Groomed alpine piste corduroy ribs along the winding center run (blends naturally into flank powder)
        float groomPassEdge = smoothstep(0.0, 0.14, abs(fract(vCourseCoord.x * 0.24) - 0.5));
        float cordPhase = vCourseCoord.x * 21.0 + sin(vCourseCoord.y * 0.08) * 0.35;
        float cordWave = sin(cordPhase);
        float cordSlope = cos(cordPhase) * corduroyFade * (0.45 + 0.55 * groomPassEdge);
        float cordAO = mix(0.955, 1.025, 0.5 + 0.5 * cordWave);

        vec2 snowSlopeXZ =
          snowNormMicro.xy * (0.58 * nearDetailFade + 0.16) +
          nMidW * (0.68 - corduroyFade * 0.22) +
          nMacroW * (0.44 - corduroyFade * 0.12) +
          vec2(cordSlope * 0.34, 0.0);

        float snowRoughSample = mix(
          mix(texture2D(uSnowRough, snowUVMacro).r, texture2D(uSnowRough, snowUVMid).r, 0.60),
          texture2D(uSnowRough, snowUVMicro).r,
          0.45 * nearDetailFade + 0.12
        );
        // Groomed piste snow is slightly crisper/firmer than deep loose flank powder
        snowRoughSample = mix(snowRoughSample, snowRoughSample * 0.82 + 0.06, corduroyFade * 0.65);

        ${rockBlendLogic}

        // Organic wind-packed snowpack drift height (zero synthetic sine stripes)
        float snowDriftHeight = clamp(
          (snowColMacro.r - 0.78) * 3.1 + (snowColMid.r - 0.82) * 2.2,
          0.0,
          1.0
        );

        // Concave gully cooling vs convex sunlit snow crest warmth
        float gullyMask = clamp(-vCurvature * 1.5, 0.0, 1.0);
        float crestMask = clamp(vCurvature * 1.5, 0.0, 1.0);

        // Subtle glacial-blue ambient occlusion inside snow drift hollows + corduroy rib micro-shading
        snowAlbedo = mix(snowAlbedo * vec3(0.86, 0.91, 1.02), snowAlbedo * vec3(1.02, 1.01, 0.98), snowDriftHeight);
        snowAlbedo *= mix(1.0, cordAO, corduroyFade * 0.72);
        snowAlbedo = mix(snowAlbedo, snowAlbedo * vec3(0.82, 0.88, 1.06), gullyMask * 0.65);
        snowAlbedo = mix(snowAlbedo, snowAlbedo * vec3(1.04, 1.01, 0.95), crestMask * 0.55);
        ${rampDyeLogic}

        diffuseColor.rgb = mix(snowAlbedo, rockAlbedo, rockMask);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // Strong tactile PBR normal relief on wind-sculpted powder drifts, groomed corduroy & craggy granite
        vec3 snowBumpW = vec3(snowSlopeXZ.x, 0.0, snowSlopeXZ.y) * 1.05;
        vec3 rockBumpW = vec3(rockNormTex.x, rockNormTex.y * 0.68, rockNormTex.x * 0.55) * 1.12;
        vec3 bumpW = mix(snowBumpW, rockBumpW, rockMask);
        normal = normalize(normal + (viewMatrix * vec4(bumpW, 0.0)).xyz * 0.66);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float snowRough = clamp(snowRoughSample, 0.24, 0.82);
        float rockRough = clamp(rockRoughSample, 0.70, 0.97);
        roughnessFactor = mix(snowRough, rockRough, rockMask);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Photorealistic snow lighting: warm golden sunlit drift crests vs cool alpine-blue micro-shadows
        vec3 perturbedWorldN = normalize(geoNormal + snowBumpW * (1.0 - rockMask) * 0.78);
        float microSunDot = dot(perturbedWorldN, uSunDir);
        float driftSunHit = smoothstep(-0.10, 0.58, microSunDot);
        float driftContrast = mix(0.68, 1.08, driftSunHit);

        vec3 gullyTint = mix(vec3(0.54, 0.70, 1.18), vec3(0.46, 0.58, 1.22), gullyMask);
        vec3 snowShadowTint = mix(gullyTint, vec3(0.72, 0.80, 1.04), rockMask);
        vec3 crestWarm = mix(vec3(1.04, 0.96, 0.85), vec3(1.12, 1.00, 0.82), crestMask);
        vec3 snowSunTint = mix(crestWarm * driftContrast, vec3(1.03, 0.96, 0.88), rockMask);

        reflectedLight.indirectDiffuse *= snowShadowTint;
        reflectedLight.directDiffuse *= snowSunTint;

        // Subtle crystalline snow subsurface forward-scattering glow when looking toward the low sun
        vec3 worldViewDir = normalize(cameraPosition - vWorldPos);
        float camDist = length(cameraPosition - vWorldPos);
        float snowPresence = 1.0 - rockMask;
        // Mask out sparkles & SSS inside cast shadows (trees, ramps, archways, skier)
        float shadowSunVis = smoothstep(0.06, 0.28, length(reflectedLight.directDiffuse));
        float sssForward = pow(max(dot(-worldViewDir, uSunDir), 0.0), 4.0) * smoothstep(0.0, 0.55, microSunDot) * shadowSunVis;
        reflectedLight.directDiffuse += vec3(0.16, 0.13, 0.09) * sssForward * snowPresence * (0.4 + 0.6 * snowDriftHeight);

        // Delicate pinpoint ice-crystal micro-sparkles reacting to sun & view angle (sunlit snow only)
        float sparkleFade = 1.0 - smoothstep(6.0, 82.0, camDist);
        float sunFacing = smoothstep(0.06, 0.36, microSunDot) * shadowSunVis;

        if (sparkleFade > 0.001 && snowPresence > 0.05 && sunFacing > 0.01) {
          vec3 halfVec = normalize(uSunDir + worldViewDir);

          vec2 uvFine = vWorldPos.xz * 48.0;
          vec2 cellFine = floor(uvFine);
          vec2 rndF = hash22(cellFine);
          float dotFine = smoothstep(0.36, 0.04, length(fract(uvFine) - (0.25 + rndF * 0.5)));
          vec3 flakeF = normalize(geoNormal + vec3((rndF.x - 0.5) * 1.4, 0.16, (rndF.y - 0.5) * 1.4));
          float glintFine = pow(max(dot(flakeF, halfVec), 0.0), 220.0) * dotFine * (1.0 - smoothstep(3.0, 26.0, camDist));

          vec2 uvMed = vWorldPos.xz * 24.0 + vec2(41.7, 83.2);
          vec2 cellMed = floor(uvMed);
          vec2 rndM = hash22(cellMed);
          float dotMed = smoothstep(0.32, 0.04, length(fract(uvMed) - (0.25 + rndM * 0.5)));
          vec3 flakeM = normalize(geoNormal + vec3((rndM.x - 0.5) * 1.25, 0.22, (rndM.y - 0.5) * 1.25));
          float glintMed = pow(max(dot(flakeM, halfVec), 0.0), 185.0) * dotMed;

          float sparkle = (glintFine * 2.1 + glintMed * 1.2) * sparkleFade * sunFacing * snowPresence;
          reflectedLight.directSpecular += vec3(1.14, 1.04, 0.88) * sparkle * 1.25;
        }`,
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        #ifdef USE_FOG
          // Distant mountain ridge atmospheric perspective (keeps foreground crisp, veils far peaks)
          float distToCam = length(cameraPosition - vWorldPos);
          float mountainHaze = smoothstep(105.0, 580.0, distToCam) * 0.48;
          vec3 viewRay = normalize(vWorldPos - cameraPosition);
          float sunScatter = pow(max(dot(viewRay, uSunDir), 0.0), 3.5) * 0.26;
          vec3 distantFogCol = mix(fogColor, vec3(0.95, 0.90, 0.83), sunScatter * smoothstep(115.0, 420.0, distToCam));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, distantFogCol, clamp(mountainHaze, 0.0, 0.68));
        #endif`,
      );
  };

  return material;
}

// ============================================================================
// Terrain Mesh Generation (with Curvature, Groomed Piste Mask & Course Coords)
// ============================================================================

export function createTerrain(sunDirection) {
  const segX = 208;
  const segZ = 920;
  const cols = segX + 1;
  const rows = segZ + 1;
  const vertexCount = cols * rows;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const curvature = new Float32Array(vertexCount);
  const pisteMask = new Float32Array(vertexCount);
  const courseCoord = new Float32Array(vertexCount * 2);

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
      const curvedOffset = Math.sign(signed) * Math.pow(Math.abs(signed), 1.22) * halfWidth;
      const x = centerX + curvedOffset;
      const y = getTerrainHeight(x, z);

      getTerrainNormal(x, z, normalTmp);

      const sampleSpan = 3.2;
      const avgNeighbors =
        (getTerrainHeight(x - sampleSpan, z) +
          getTerrainHeight(x + sampleSpan, z) +
          getTerrainHeight(x, z - sampleSpan) +
          getTerrainHeight(x, z + sampleSpan)) *
        0.25;
      curvature[vIdx] = THREE.MathUtils.clamp((y - avgNeighbors) * 0.45, -1, 1);

      // Groomed alpine piste corduroy smoothly blankets the central ~17m ski corridor
      const absLat = Math.abs(curvedOffset);
      pisteMask[vIdx] = 1.0 - smoothstep(14.0, 21.5, absLat);

      positions[pIdx] = x;
      positions[pIdx + 1] = y;
      positions[pIdx + 2] = z;

      normals[pIdx] = normalTmp.x;
      normals[pIdx + 1] = normalTmp.y;
      normals[pIdx + 2] = normalTmp.z;

      uvs[uvIdx] = vxRatio;
      uvs[uvIdx + 1] = vzRatio;

      courseCoord[uvIdx] = curvedOffset;
      courseCoord[uvIdx + 1] = z;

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
  geometry.setAttribute('aPisteMask', new THREE.BufferAttribute(pisteMask, 1));
  geometry.setAttribute('aCourseCoord', new THREE.BufferAttribute(courseCoord, 2));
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
