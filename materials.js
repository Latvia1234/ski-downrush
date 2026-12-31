import * as THREE from 'three';

/**
 * Procedural PBR normal, roughness, and surface textures for Ski Downrush.
 * Generated once in lightweight 256x256 tileable buffers for zero-asset-load
 * performance and 60 fps on iPad.
 */

const cache = new Map();

function hash2i(x, y, seed) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Periodic (seamlessly tileable) 2D value noise with smooth cubic interpolation.
 */
function tileNoise(u, v, periodX, periodY, seed) {
  const fx = u * periodX;
  const fy = v * periodY;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const xi0 = ((x0 % periodX) + periodX) % periodX;
  const xi1 = (xi0 + 1) % periodX;
  const yi0 = ((y0 % periodY) + periodY) % periodY;
  const yi1 = (yi0 + 1) % periodY;

  const a = hash2i(xi0, yi0, seed);
  const b = hash2i(xi1, yi0, seed);
  const c = hash2i(xi0, yi1, seed);
  const d = hash2i(xi1, yi1, seed);

  const top = a + (b - a) * sx;
  const bot = c + (d - c) * sx;
  return top + (bot - top) * sy;
}

function tileFbm(u, v, px, py, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * tileNoise(u, v, px * freq, py * freq, seed + i * 31);
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

/**
 * Converts a tileable scalar heightfield array [0..1] into a tangent-space Normal DataTexture
 * and a grayscale Roughness DataTexture.
 */
function buildNormalAndRoughness(size, heightFn, roughFn, normalStrength = 2.4, repeatX = 1, repeatY = 1) {
  const heights = new Float32Array(size * size);
  const roughData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;
      const h = heightFn(u, v);
      heights[idx] = h;

      const r = Math.max(0, Math.min(255, Math.round(roughFn(u, v, h) * 255)));
      const p = idx * 4;
      roughData[p] = r;
      roughData[p + 1] = r;
      roughData[p + 2] = r;
      roughData[p + 3] = 255;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x += 1) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;

      const hL = heights[y * size + xPrev];
      const hR = heights[y * size + xNext];
      const hD = heights[yPrev * size + x];
      const hU = heights[yNext * size + x];

      const dx = (hL - hR) * normalStrength;
      const dy = (hD - hU) * normalStrength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const p = (y * size + x) * 4;
      normalData[p] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      normalData[p + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      normalData[p + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      normalData[p + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(repeatX, repeatY);
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.generateMipmaps = true;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.generateMipmaps = true;
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

function getCached(key, factory) {
  if (!cache.has(key)) {
    cache.set(key, factory());
  }
  return cache.get(key);
}

/**
 * Wind-packed alpine snow sastrugi ripples & crystalline sparkle roughness.
 */
export function getSnowPBRMaps() {
  return getCached('snow', () =>
    buildNormalAndRoughness(
      256,
      (u, v) => {
        // Anisotropic wind-swept snow ripples + fine powder grain
        const drift = tileFbm(u, v, 4, 8, 4, 101);
        const ripple = Math.sin((u * 4 + v * 1.0 + drift * 0.9) * Math.PI * 2) * 0.16;
        const grain = tileNoise(u, v, 32, 32, 207) * 0.18;
        return drift * 0.72 + ripple + grain;
      },
      (u, v, h) => {
        const crust = tileNoise(u, v, 16, 16, 309);
        return 0.30 + (1 - h) * 0.22 + crust * 0.12;
      },
      2.1,
    ),
  );
}

/**
 * Dark fractured slate & granite cliff rock normal and rough matte maps.
 */
export function getRockPBRMaps() {
  return getCached('rock', () =>
    buildNormalAndRoughness(
      256,
      (u, v) => {
        const strata = tileFbm(u, v, 4, 12, 4, 411);
        const ridge = 1 - Math.abs(tileNoise(u, v, 8, 8, 523) * 2 - 1);
        const fracture = tileNoise(u, v, 24, 24, 619);
        return strata * 0.55 + ridge * ridge * 0.32 + fracture * 0.13;
      },
      (u, v, h) => 0.80 + (1 - h) * 0.16 + tileNoise(u, v, 16, 16, 701) * 0.04,
      3.8,
    ),
  );
}

/**
 * Deeply fissured matte alpine conifer bark maps.
 */
export function getBarkPBRMaps() {
  return getCached('bark', () =>
    buildNormalAndRoughness(
      128,
      (u, v) => {
        // Strong vertical bark furrows with knotted cross-cracks
        const furrow = tileFbm(u, v, 14, 3, 3, 811);
        const knots = tileNoise(u, v, 24, 8, 877);
        return furrow * 0.75 + knots * 0.25;
      },
      (u, v, h) => 0.86 + (1 - h) * 0.12,
      3.4,
      2,
      3,
    ),
  );
}

/**
 * Fine evergreen pine-needle cluster micro-normal & roughness maps.
 */
export function getNeedlePBRMaps() {
  return getCached('needle', () =>
    buildNormalAndRoughness(
      128,
      (u, v) => {
        const clusters = tileFbm(u, v, 10, 10, 3, 919);
        const needles = tileNoise(u, v, 32, 16, 991);
        return clusters * 0.58 + needles * 0.42;
      },
      (u, v, h) => 0.76 + (1 - h) * 0.18,
      2.6,
      2,
      2,
    ),
  );
}

/**
 * Brushed anodized metal maps for bindings, ski edges, poles, and gate trusses.
 */
export function getBrushedMetalMaps() {
  return getCached('metal', () =>
    buildNormalAndRoughness(
      128,
      (u, v) => tileNoise(u, v, 4, 48, 1103) * 0.7 + tileNoise(u, v, 16, 64, 1151) * 0.3,
      (u, v, h) => 0.20 + h * 0.16,
      0.85,
      1,
      2,
    ),
  );
}

/**
 * Woven technical alpine ripstop fabric maps for racing jacket, pants, and gate banners.
 */
export function getTechFabricMaps() {
  return getCached('fabric', () =>
    buildNormalAndRoughness(
      128,
      (u, v) => {
        const gridX = Math.sin(u * 32 * Math.PI * 2) * 0.5 + 0.5;
        const gridY = Math.sin(v * 32 * Math.PI * 2) * 0.5 + 0.5;
        const subtleFolds = tileFbm(u, v, 4, 4, 2, 1223);
        return (gridX * 0.25 + gridY * 0.25) * 0.45 + subtleFolds * 0.55;
      },
      (u, v, h) => 0.44 + (1 - h) * 0.22,
      1.1,
      3,
      3,
    ),
  );
}

/**
 * Glossy painted alpine racing ski topsheet livery texture.
 */
export function getSkiTopsheetTexture() {
  return getCached('ski-topsheet', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      // Deep midnight alpine carbon base
      const grad = ctx.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, '#0f1f36');
      grad.addColorStop(0.48, '#162d4d');
      grad.addColorStop(1, '#0b1626');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 512);

      // Sharp racing chevron graphics
      ctx.fillStyle = '#e8482d';
      ctx.beginPath();
      ctx.moveTo(0, 48);
      ctx.lineTo(64, 18);
      ctx.lineTo(128, 48);
      ctx.lineTo(128, 120);
      ctx.lineTo(64, 90);
      ctx.lineTo(0, 120);
      ctx.closePath();
      ctx.fill();

      // Gold accent racing pin-stripes
      ctx.fillStyle = '#ffc13b';
      ctx.fillRect(54, 90, 20, 340);

      ctx.fillStyle = '#f4f9ff';
      ctx.fillRect(20, 150, 10, 240);
      ctx.fillRect(98, 150, 10, 240);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

/**
 * Crisp alpine racing slalom gate panel fabric texture (red or blue with white chevron).
 */
export function getSlalomFlagTexture(isRed) {
  const key = isRed ? 'slalom-flag-red' : 'slalom-flag-blue';
  return getCached(key, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 192;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = isRed ? '#dc322f' : '#1877d2';
      ctx.fillRect(0, 0, 256, 192);

      // Reinforced dark top/bottom binding sleeves
      ctx.fillStyle = '#111d2e';
      ctx.fillRect(0, 0, 256, 16);
      ctx.fillRect(0, 176, 256, 16);

      // High-visibility white alpine racing diagonal stripe
      ctx.fillStyle = '#f3f8ff';
      ctx.beginPath();
      ctx.moveTo(0, 134);
      ctx.lineTo(256, 48);
      ctx.lineTo(256, 86);
      ctx.lineTo(0, 172);
      ctx.closePath();
      ctx.fill();

      // Subtle darker side seam
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.fillRect(0, 0, 14, 192);
      ctx.fillRect(242, 0, 14, 192);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}
