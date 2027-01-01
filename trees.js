import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  getDailySeed,
  getCourseCenterX,
  getTerrainHeight,
  getTerrainNormal,
} from './terrain.js';

// ============================================================================
// Deterministic Daily Forest PRNG (Salted from Today's YYYY-MM-DD Seed)
// ============================================================================

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createDailyForestRng() {
  const { seed } = getDailySeed();
  return mulberry32((seed ^ 0x9e3779b9) >>> 0);
}

// ============================================================================
// Procedural 512x512 Conifer Needle Bough, Snow Clump & Bark Canvas Textures
// (Organic feathery pine-needle alpha silhouettes + rich fibrous bump detail)
// ============================================================================

let cachedPineTextures = null;

function createPineTextures() {
  if (cachedPineTextures) return cachedPineTextures;

  const size = 512;
  const rng = mulberry32(0x7c3e91a5);

  // 1. Feathered Alpine Spruce Branch Albedo + Alpha + Bump
  const branchCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const snowCanvas = document.createElement('canvas');
  const snowBumpCanvas = document.createElement('canvas');
  branchCanvas.width = bumpCanvas.width = snowCanvas.width = snowBumpCanvas.width = size;
  branchCanvas.height = bumpCanvas.height = snowCanvas.height = snowBumpCanvas.height = size;

  const bCtx = branchCanvas.getContext('2d');
  const nCtx = bumpCanvas.getContext('2d');
  const sCtx = snowCanvas.getContext('2d');
  const snCtx = snowBumpCanvas.getContext('2d');

  // Fill bump backgrounds dark neutral
  nCtx.fillStyle = '#181818';
  nCtx.fillRect(0, 0, size, size);
  snCtx.fillStyle = '#202020';
  snCtx.fillRect(0, 0, size, size);

  // Helper: draw a feathery cluster of individual spruce needles along a twig segment
  function drawNeedleTwig(x0, y0, x1, y1, needleLen, density, isOuter) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);

    // Central dark woody twig
    bCtx.strokeStyle = '#3b291e';
    bCtx.lineWidth = isOuter ? 3.2 : 5.0;
    bCtx.lineCap = 'round';
    bCtx.beginPath();
    bCtx.moveTo(x0, y0);
    bCtx.lineTo(x1, y1);
    bCtx.stroke();

    const steps = Math.max(8, Math.floor(len * density));
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const px = x0 + dx * t;
      const py = y0 + dy * t;
      const taper = 1.0 - t * 0.42;

      for (const side of [-1, 1]) {
        const splay = side * (0.48 + rng() * 0.52);
        const nAngle = angle + splay;
        const nLen = needleLen * taper * (0.72 + rng() * 0.56);
        const ex = px + Math.cos(nAngle) * nLen;
        const ey = py + Math.sin(nAngle) * nLen;

        // Rich layered alpine spruce greens (darker inner needles, fresher sunlit outer tips)
        const shade = 0.68 + t * 0.34 + (rng() - 0.5) * 0.24;
        const r = Math.round(THREE.MathUtils.clamp(38 * shade, 14, 92));
        const g = Math.round(THREE.MathUtils.clamp(86 * shade, 36, 152));
        const b = Math.round(THREE.MathUtils.clamp(68 * shade, 28, 128));

        bCtx.strokeStyle = `rgb(${r},${g},${b})`;
        bCtx.lineWidth = 2.4 + rng() * 1.8;
        bCtx.beginPath();
        bCtx.moveTo(px, py);
        bCtx.lineTo(ex, ey);
        bCtx.stroke();

        // Matching high-contrast needle height in bump map
        const bv = Math.round(135 + shade * 95);
        nCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
        nCtx.lineWidth = 2.0 + rng() * 1.4;
        nCtx.beginPath();
        nCtx.moveTo(px, py);
        nCtx.lineTo(ex, ey);
        nCtx.stroke();
      }
    }
  }

  // Main spine runs from bottom center (u=0.5, v=0.96 -> trunk) to top tip (u=0.5, v=0.05)
  const rootX = size * 0.5;
  const rootY = size * 0.96;
  const tipY = size * 0.06;

  // Draw 11 pairs of diverging feathery side boughs along the main branch spine
  const pairCount = 11;
  for (let p = 0; p < pairCount; p += 1) {
    const frac = p / (pairCount - 1);
    const sy = THREE.MathUtils.lerp(rootY - 18, tipY + 26, frac);
    // Natural diamond/tear-drop pine bough silhouette (widest near 30% out from trunk, tapering to tip)
    const envWidth = Math.sin(Math.pow(frac, 0.78) * Math.PI) * 0.92 + (1 - frac) * 0.25;
    const twigSpan = size * 0.43 * Math.min(1.0, envWidth);

    for (const side of [-1, 1]) {
      const jitterY = (rng() - 0.5) * 14;
      const forwardSweep = twigSpan * (0.42 + frac * 0.22);
      const ex = rootX + side * twigSpan * (0.86 + rng() * 0.24);
      const ey = sy - forwardSweep + jitterY;
      drawNeedleTwig(rootX, sy, ex, ey, 22 + (1 - frac) * 10, 0.42, true);

      // Secondary feathery sub-twigs branching off larger lower/mid lateral boughs
      if (twigSpan > 95) {
        const mx = THREE.MathUtils.lerp(rootX, ex, 0.52);
        const my = THREE.MathUtils.lerp(sy, ey, 0.52);
        drawNeedleTwig(
          mx,
          my,
          mx + side * twigSpan * 0.30,
          my - twigSpan * 0.34,
          17,
          0.45,
          true,
        );
      }

      // Organic snow pillow clumps clinging naturally along the upper spine & lateral twigs
      const clumpSteps = 5;
      for (let c = 0; c <= clumpSteps; c += 1) {
        const ct = c / clumpSteps;
        const cx = THREE.MathUtils.lerp(rootX, ex, ct * 0.88) + (rng() - 0.5) * 10;
        const cy = THREE.MathUtils.lerp(sy, ey, ct * 0.88) + (rng() - 0.5) * 10;
        const rad = (24 - frac * 9) * (1.0 - ct * 0.38) * (0.78 + rng() * 0.48);

        const grad = sCtx.createRadialGradient(cx, cy - rad * 0.15, rad * 0.12, cx, cy, rad);
        grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
        grad.addColorStop(0.62, 'rgba(242, 248, 255, 0.96)');
        grad.addColorStop(0.88, 'rgba(220, 234, 250, 0.58)');
        grad.addColorStop(1.0, 'rgba(210, 226, 245, 0.0)');
        sCtx.fillStyle = grad;
        sCtx.beginPath();
        sCtx.arc(cx, cy, rad, 0, Math.PI * 2);
        sCtx.fill();

        const bGrad = snCtx.createRadialGradient(cx, cy, 1, cx, cy, rad);
        bGrad.addColorStop(0.0, 'rgba(245,245,245,0.9)');
        bGrad.addColorStop(1.0, 'rgba(40,40,40,0.0)');
        snCtx.fillStyle = bGrad;
        snCtx.beginPath();
        snCtx.arc(cx, cy, rad, 0, Math.PI * 2);
        snCtx.fill();
      }
    }
  }

  // Central leader needle plume down the spine
  drawNeedleTwig(rootX, rootY, rootX, tipY, 26, 0.45, false);

  // Heavy spine snow ridge down the center of the bough
  for (let i = 0; i < 18; i += 1) {
    const t = i / 17;
    const cx = rootX + (rng() - 0.5) * 14;
    const cy = THREE.MathUtils.lerp(rootY - 26, tipY + 18, t);
    const rad = THREE.MathUtils.lerp(36, 16, t) * (0.85 + rng() * 0.35);
    const grad = sCtx.createRadialGradient(cx, cy - 3, 2, cx, cy, rad);
    grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.68, 'rgba(244,249,255,0.95)');
    grad.addColorStop(1.0, 'rgba(215,230,248,0.0)');
    sCtx.fillStyle = grad;
    sCtx.beginPath();
    sCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    sCtx.fill();
  }

  // 2. High-detail Fissured Matte Alpine Spruce Bark Texture (Albedo + Bump)
  const barkCanvas = document.createElement('canvas');
  const barkBumpCanvas = document.createElement('canvas');
  barkCanvas.width = barkBumpCanvas.width = 256;
  barkCanvas.height = barkBumpCanvas.height = 512;
  const bkCtx = barkCanvas.getContext('2d');
  const bknCtx = barkBumpCanvas.getContext('2d');

  bkCtx.fillStyle = '#3c2a1f';
  bkCtx.fillRect(0, 0, 256, 512);
  bknCtx.fillStyle = '#606060';
  bknCtx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 420; i += 1) {
    const bx = rng() * 256;
    const by = rng() * 512;
    const bw = 4 + rng() * 14;
    const bh = 28 + rng() * 84;
    const dark = rng() < 0.45;
    bkCtx.fillStyle = dark
      ? `rgba(${34 + Math.floor(rng() * 18)}, ${22 + Math.floor(rng() * 14)}, ${16 + Math.floor(rng() * 10)}, 0.72)`
      : `rgba(${78 + Math.floor(rng() * 28)}, ${55 + Math.floor(rng() * 20)}, ${42 + Math.floor(rng() * 16)}, 0.65)`;
    bkCtx.fillRect(bx, by, bw, bh);

    bknCtx.fillStyle = dark ? 'rgba(28,28,28,0.8)' : 'rgba(215,215,215,0.75)';
    bknCtx.fillRect(bx, by, bw, bh);
  }

  function makeTex(canvas, isSRGB, repeat = false) {
    const tex = new THREE.CanvasTexture(canvas);
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  cachedPineTextures = {
    boughMap: makeTex(branchCanvas, true, false),
    boughBump: makeTex(bumpCanvas, false, false),
    snowMap: makeTex(snowCanvas, true, false),
    snowBump: makeTex(snowBumpCanvas, false, false),
    barkMap: makeTex(barkCanvas, true, true),
    barkBump: makeTex(barkBumpCanvas, false, true),
  };

  return cachedPineTextures;
}

// ============================================================================
// Multi-Tier Overlapping Drooping Branch Canopy Geometry with Baked Interior AO
// ============================================================================

const TREE_TOTAL_HEIGHT = 9.6;

function mergeParts(parts) {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const part of parts) {
    totalVerts += part.positions.length / 3;
    totalIndices += part.indices.length;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const heightNorm = new Float32Array(totalVerts);
  const treeAO = new Float32Array(totalVerts);
  const indices = new Uint32Array(totalIndices);

  let vOff = 0;
  let iOff = 0;

  for (const part of parts) {
    const vc = part.positions.length / 3;
    positions.set(part.positions, vOff * 3);
    normals.set(part.normals, vOff * 3);
    uvs.set(part.uvs, vOff * 2);
    heightNorm.set(part.heightNorm, vOff);
    treeAO.set(part.treeAO, vOff);

    for (let i = 0; i < part.indices.length; i += 1) {
      indices[iOff + i] = part.indices[i] + vOff;
    }
    vOff += vc;
    iOff += part.indices.length;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aHeightNorm', new THREE.BufferAttribute(heightNorm, 1));
  geo.setAttribute('aTreeAO', new THREE.BufferAttribute(treeAO, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Natural flared-root gnarled trunk extending below y = 0 so trees stay deeply
 * anchored on steep slopes and gullies.
 */
function buildTrunkGeometry() {
  const radialSegs = 9;
  const rings = [
    { y: -1.35, r: 0.39, bx: 0.0, bz: 0.0 },
    { y: 0.0, r: 0.28, bx: 0.01, bz: 0.0 },
    { y: 2.0, r: 0.21, bx: 0.03, bz: -0.02 },
    { y: 4.5, r: 0.145, bx: 0.04, bz: 0.01 },
    { y: 7.0, r: 0.08, bx: 0.02, bz: 0.02 },
    { y: 8.9, r: 0.028, bx: 0.0, bz: 0.0 },
  ];

  const positions = [];
  const normals = [];
  const uvs = [];
  const heightNorm = [];
  const treeAO = [];
  const indices = [];

  const stride = radialSegs + 1;
  for (let r = 0; r < rings.length; r += 1) {
    const ring = rings[r];
    const hNorm = Math.max(0, ring.y / TREE_TOTAL_HEIGHT);
    const vCoord = (ring.y + 1.35) / 3.0;
    // Darker interior AO beneath dense lower branches
    const ao = 0.42 + hNorm * 0.45;

    for (let s = 0; s <= radialSegs; s += 1) {
      const uCoord = s / radialSegs;
      const theta = uCoord * Math.PI * 2;
      const flute = r <= 1 ? 1.0 + Math.sin(theta * 5.0) * 0.12 : 1.0;
      const rad = ring.r * flute;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);

      positions.push(ring.bx + cos * rad, ring.y, ring.bz + sin * rad);
      normals.push(cos, 0.1, sin);
      uvs.push(uCoord * 2.0, vCoord);
      heightNorm.push(hNorm);
      treeAO.push(ao);
    }
  }

  for (let r = 0; r < rings.length - 1; r += 1) {
    for (let s = 0; s < radialSegs; s += 1) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  return mergeParts([{ positions, normals, uvs, heightNorm, treeAO, indices }]);
}

// 10 dense staggered whorls of arched drooping spruce branch fronds
const BRANCH_WHORLS = [
  { y: 1.45, count: 7, length: 2.95, width: 2.15, droop: 1.05, twist: 0.10 },
  { y: 2.25, count: 7, length: 2.68, width: 1.98, droop: 0.94, twist: 0.56 },
  { y: 3.08, count: 6, length: 2.38, width: 1.80, droop: 0.82, twist: 1.12 },
  { y: 3.92, count: 6, length: 2.08, width: 1.62, droop: 0.70, twist: 0.34 },
  { y: 4.76, count: 6, length: 1.78, width: 1.42, droop: 0.58, twist: 0.94 },
  { y: 5.58, count: 5, length: 1.48, width: 1.22, droop: 0.46, twist: 0.22 },
  { y: 6.38, count: 5, length: 1.18, width: 1.02, droop: 0.35, twist: 0.82 },
  { y: 7.14, count: 4, length: 0.90, width: 0.82, droop: 0.24, twist: 0.16 },
  { y: 7.84, count: 4, length: 0.64, width: 0.62, droop: 0.14, twist: 0.74 },
  { y: 8.48, count: 3, length: 0.42, width: 0.44, droop: 0.06, twist: 0.30 },
];

/**
 * Adds a curved, arched, drooping 3D branch surface (4 lengthwise × 3 crosswise grid)
 * so every conifer branch has natural arch, downward snow-weight droop, V-camber,
 * and baked soft ambient occlusion darkening toward the inner trunk core.
 */
function addArchedBranchCard(part, yAttach, angle, length, width, droop, yLift, tierNorm, rollJitter) {
  const baseIdx = part.positions.length / 3;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tx = -sin;
  const tz = cos;

  const segL = 3; // 4 lengthwise stations
  const segW = 2; // 3 crosswise stations (left edge, central spine ridge, right edge)
  const cols = segW + 1;

  for (let il = 0; il <= segL; il += 1) {
    const tL = il / segL; // 0 = trunk interior, 1 = outer drooping tip
    const along = 0.05 + tL * length;

    // Arch slightly upward near trunk, droop heavily downward under alpine snow, subtle spruce tip upturn
    const arch = Math.sin(tL * Math.PI) * 0.18;
    const droopCurve = Math.pow(tL, 1.55) * droop;
    const tipCurl = tL > 0.75 ? Math.pow((tL - 0.75) / 0.25, 2) * 0.16 : 0;

    // Baked soft interior AO: deep shadowed green near trunk/lower whorls -> bright outer sunlit tips
    const radialAO = THREE.MathUtils.lerp(0.28, 1.06, Math.pow(tL, 0.72));
    const heightAO = THREE.MathUtils.lerp(0.76, 1.08, tierNorm);

    for (let iw = 0; iw <= segW; iw += 1) {
      const u = iw / segW; // 0..1
      const signed = (u - 0.5) * 2; // -1, 0, +1
      const across = signed * width * 0.5;

      // Cross-section dome camber (spine higher than outer drooping needles)
      const camberY = (1 - Math.abs(signed)) * (0.14 + yLift * 0.35) - Math.abs(signed) * 0.12 * tL;
      const rollY = signed * rollJitter;

      const x = cos * along + tx * across;
      const z = sin * along + tz * across;
      const y = yAttach + arch - droopCurve + tipCurl + camberY + rollY + yLift;

      // UV: v=1 at trunk root, v=0 at branch tip (matches our canvas texture orientation!)
      const v = 1.0 - tL;

      part.positions.push(x, y, z);
      part.normals.push(0, 1, 0);
      part.uvs.push(u, v);
      part.heightNorm.push(Math.max(0, y / TREE_TOTAL_HEIGHT));
      part.treeAO.push(radialAO * heightAO * (0.9 + 0.1 * (1 - Math.abs(signed))));
    }
  }

  for (let il = 0; il < segL; il += 1) {
    for (let iw = 0; iw < segW; iw += 1) {
      const a = baseIdx + il * cols + iw;
      const b = a + 1;
      const c = baseIdx + (il + 1) * cols + iw;
      const d = c + 1;
      part.indices.push(a, c, b, b, c, d);
    }
  }
}

/**
 * Adds vertical crossed apical leader cards at the very crown tip so silhouettes
 * end in natural feathery alpine spruce spires.
 */
function addSpireLeader(foliagePart, snowPart) {
  const y0 = 8.45;
  const y1 = TREE_TOTAL_HEIGHT;
  const halfW = 0.36;

  for (let k = 0; k < 2; k += 1) {
    const a = (k * Math.PI) * 0.5 + 0.3;
    const dx = Math.cos(a) * halfW;
    const dz = Math.sin(a) * halfW;

    for (const [target, lift] of [
      [foliagePart, 0.0],
      [snowPart, 0.08],
    ]) {
      const b = target.positions.length / 3;
      target.positions.push(
        -dx, y0 + lift, -dz,
        dx, y0 + lift, dz,
        -dx * 0.35, y1 + lift, -dz * 0.35,
        dx * 0.35, y1 + lift, dz * 0.35,
      );
      target.normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      target.uvs.push(0.15, 0.95, 0.85, 0.95, 0.25, 0.05, 0.75, 0.05);
      target.heightNorm.push(y0 / TREE_TOTAL_HEIGHT, y0 / TREE_TOTAL_HEIGHT, 1.0, 1.0);
      target.treeAO.push(0.85, 0.85, 1.08, 1.08);
      target.indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
}

function buildPineCanopyGeometries() {
  const foliagePart = { positions: [], normals: [], uvs: [], heightNorm: [], treeAO: [], indices: [] };
  const snowPart = { positions: [], normals: [], uvs: [], heightNorm: [], treeAO: [], indices: [] };

  const protoRng = mulberry32(0x61b2d4e9);

  for (let wIdx = 0; wIdx < BRANCH_WHORLS.length; wIdx += 1) {
    const w = BRANCH_WHORLS[wIdx];
    const tierNorm = wIdx / (BRANCH_WHORLS.length - 1);

    for (let b = 0; b < w.count; b += 1) {
      const jitterAngle = (protoRng() - 0.5) * 0.30;
      const angle = w.twist + (b / w.count) * Math.PI * 2 + jitterAngle;
      const lenVar = w.length * (0.86 + protoRng() * 0.28);
      const widthVar = w.width * (0.88 + protoRng() * 0.24);
      const yVar = w.y + (protoRng() - 0.5) * 0.24;
      const droopVar = w.droop * (0.85 + protoRng() * 0.30);
      const rollJitter = (protoRng() - 0.5) * 0.14;

      // Primary lush feathered spruce branch frond
      addArchedBranchCard(foliagePart, yVar, angle, lenVar, widthVar, droopVar, 0.0, tierNorm, rollJitter);

      // Thick white snow cap resting cleanly above the upper surface of the drooping branch
      addArchedBranchCard(
        snowPart,
        yVar,
        angle,
        lenVar * 0.94,
        widthVar * 0.92,
        droopVar * 0.96,
        0.095 + tierNorm * 0.045,
        tierNorm,
        rollJitter * 0.85,
      );
    }
  }

  addSpireLeader(foliagePart, snowPart);

  return {
    foliageGeo: mergeParts([foliagePart]),
    snowCapGeo: mergeParts([snowPart]),
  };
}

// ============================================================================
// Wind-Sway Vertex Shader (World-Space Per-Tree Gust Phase) & PBR Materials
// ============================================================================

const WIND_VERTEX_PARS = /* glsl */ `
uniform float uTime;
attribute float aHeightNorm;
attribute float aTreeAO;
attribute float aSnowCoverage;
varying float vHeightNorm;
varying float vTreeAO;
varying float vSnowCoverage;
varying vec3 vTreeWorldPos;
varying vec3 vTreeWorldNormal;
`;

const WIND_VERTEX_BODY = /* glsl */ `
vHeightNorm = aHeightNorm;
vTreeAO = aTreeAO;
vSnowCoverage = aSnowCoverage;

vec3 instOrigin = vec3(0.0);
#ifdef USE_INSTANCING
  instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#endif

// Per-tree phase offset by world position so rolling gusts ripple across the forest
float flex = aHeightNorm * aHeightNorm;
float worldPhase = instOrigin.x * 0.048 + instOrigin.z * 0.036;
float primaryGust = sin(uTime * 1.18 + worldPhase) * 0.24 + sin(uTime * 0.52 + worldPhase * 0.65 + 1.4) * 0.12;
float boughFlutter = sin(uTime * 2.75 + worldPhase * 2.3 + position.y * 0.9) * 0.045;

float swayX = (primaryGust + boughFlutter) * flex;
float swayZ = (cos(uTime * 0.92 + worldPhase + 0.7) * 0.15 + boughFlutter * 0.65) * flex;

transformed.x += swayX;
transformed.z += swayZ;
transformed.y -= (swayX * swayX + swayZ * swayZ) * 0.16;
`;

function injectWorldVaryings(shader) {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <worldpos_vertex>',
    `#include <worldpos_vertex>
    vec4 twp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      twp = instanceMatrix * twp;
    #endif
    twp = modelMatrix * twp;
    vTreeWorldPos = twp.xyz;

    vec3 twn = objectNormal;
    #ifdef USE_INSTANCING
      twn = mat3(instanceMatrix) * twn;
    #endif
    vTreeWorldNormal = normalize(mat3(modelMatrix) * twn);`,
  );
}

function createTrunkMaterial(timeUniform, textures) {
  const mat = new THREE.MeshStandardMaterial({
    map: textures.barkMap,
    bumpMap: textures.barkBump,
    bumpScale: 0.08,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIND_VERTEX_BODY}`);
    injectWorldVaryings(shader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vTreeAO;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= vTreeAO;`,
      );
  };

  return mat;
}

function createFoliageMaterial(timeUniform, sunDirection, textures) {
  const mat = new THREE.MeshStandardMaterial({
    map: textures.boughMap,
    bumpMap: textures.boughBump,
    bumpScale: 0.10,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.84,
    metalness: 0.0,
    envMapIntensity: 0.36,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uSunDir = { value: sunDirection.clone().normalize() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIND_VERTEX_BODY}`);
    injectWorldVaryings(shader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        varying float vHeightNorm;
        varying float vTreeAO;
        varying float vSnowCoverage;
        varying vec3 vTreeWorldNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Distinct conifer whorl depth: deep shadowed inner tiers vs sunlit outer needles
        float tierBand = 0.86 + 0.18 * smoothstep(0.15, 0.92, fract(vHeightNorm * 8.5));
        diffuseColor.rgb *= vTreeAO * tierBand;

        // Subtle windblown frost dusting on upward-facing outer needles
        vec3 nw = normalize(vTreeWorldNormal);
        float frost = smoothstep(0.45, 0.9, nw.y) * clamp((vSnowCoverage - 0.35) * 0.34, 0.0, 0.32) * smoothstep(0.55, 1.0, vTreeAO);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.93, 0.99), frost);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Clear sunlit golden bough tips vs deep cool blue shadowed lower/leeward whorls
        vec3 fnw = normalize(vTreeWorldNormal);
        float boughSun = smoothstep(-0.15, 0.62, dot(fnw, uSunDir)) * smoothstep(0.42, 0.96, vTreeAO);
        float crownLift = mix(0.84, 1.18, vHeightNorm);
        reflectedLight.indirectDiffuse *= vec3(0.62, 0.76, 1.14);
        reflectedLight.directDiffuse *= mix(vec3(0.86, 0.90, 0.96), vec3(1.24, 1.08, 0.84) * crownLift, boughSun);`,
      );
  };

  return mat;
}

/**
 * Alpha-tested depth material with matching wind sway so cast shadows under
 * every spruce tree display crisp feathered conifer branch silhouettes.
 */
function createFoliageDepthMaterial(timeUniform, textures) {
  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: textures.boughMap,
    alphaTest: 0.45,
  });

  depthMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIND_VERTEX_BODY}`);
  };

  return depthMat;
}

/**
 * Alpha-tested depth material for snow-laden branch hoods so upper boughs cast
 * layered shadows onto lower tiers and onto the ski slope below.
 */
function createSnowCapDepthMaterial(timeUniform, textures) {
  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: textures.snowMap,
    alphaTest: 0.42,
  });

  depthMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_VERTEX_PARS}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float snowScale = clamp(aSnowCoverage, 0.42, 1.18);
        transformed.xz *= mix(0.80, 1.06, clamp(snowScale, 0.0, 1.0));
        transformed.y += (snowScale - 0.78) * 0.06;
        ${WIND_VERTEX_BODY}`,
      );
  };

  return depthMat;
}

function createSnowCapMaterial(timeUniform, sunDirection, textures) {
  const mat = new THREE.MeshStandardMaterial({
    map: textures.snowMap,
    bumpMap: textures.snowBump,
    bumpScale: 0.085,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.34,
    metalness: 0.02,
    envMapIntensity: 0.90,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uSunDir = { value: sunDirection.clone().normalize() };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_VERTEX_PARS}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // Per-tree snow load variation on upper branch snow hoods
        float snowScale = clamp(aSnowCoverage, 0.42, 1.18);
        transformed.xz *= mix(0.80, 1.06, clamp(snowScale, 0.0, 1.0));
        transformed.y += (snowScale - 0.78) * 0.06;
        ${WIND_VERTEX_BODY}`,
      );
    injectWorldVaryings(shader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        varying float vHeightNorm;
        varying float vTreeAO;
        varying vec3 vTreeWorldPos;
        varying vec3 vTreeWorldNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Layered snow-hood depth: cool blue shadowed underside vs crisp upper bough shelves
        float shelfGrad = mix(0.84, 1.04, smoothstep(0.1, 0.95, vHeightNorm));
        diffuseColor.rgb *= mix(0.76, 1.02, clamp(vTreeAO, 0.0, 1.0)) * shelfGrad;`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        vec3 nw = normalize(vTreeWorldNormal);
        float capSunHit = smoothstep(-0.10, 0.56, dot(nw, uSunDir));
        reflectedLight.indirectDiffuse *= vec3(0.60, 0.74, 1.16);
        reflectedLight.directDiffuse *= mix(vec3(0.88, 0.92, 1.02), vec3(1.18, 1.05, 0.86), capSunHit);

        vec3 vd = normalize(cameraPosition - vTreeWorldPos);
        vec3 hv = normalize(uSunDir + vd);
        float glint = pow(max(dot(nw, hv), 0.0), 48.0) * smoothstep(0.06, 0.48, dot(nw, uSunDir));
        reflectedLight.directSpecular += vec3(1.16, 1.04, 0.88) * glint * 0.62;`,
      );
  };

  return mat;
}

// ============================================================================
// Deterministic Daily Alpine Forest Placement (Scale 0.7x–1.5x, Natural Corridor)
// ============================================================================

function generateForestPlacements(rng, obstacles = null) {
  const zStart = 55;
  const zEnd = -3080;
  const maxLateral = 138;
  const maxSlopeCos = Math.cos(THREE.MathUtils.degToRad(34.0));

  const corridorPhaseA = rng() * Math.PI * 2;
  const corridorPhaseB = rng() * Math.PI * 2;

  function getClearCorridorHalfWidth(z) {
    return (
      22.5 +
      Math.sin(z * 0.011 + corridorPhaseA) * 2.8 +
      Math.cos(z * 0.023 + corridorPhaseB) * 1.4
    );
  }

  const cellSize = 4.2;
  const occupied = new Map();

  function gridKey(cx, cz) {
    return `${cx},${cz}`;
  }

  function hasNearbyTree(x, z, minDist) {
    const cx = Math.floor(x / cellSize);
    const cz = Math.floor(z / cellSize);
    const minDistSq = minDist * minDist;

    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const bucket = occupied.get(gridKey(cx + dx, cz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const pt = bucket[i];
          const ddx = x - pt.x;
          const ddz = z - pt.z;
          if (ddx * ddx + ddz * ddz < minDistSq) return true;
        }
      }
    }
    return false;
  }

  function registerTree(x, z) {
    const cx = Math.floor(x / cellSize);
    const cz = Math.floor(z / cellSize);
    const key = gridKey(cx, cz);
    let bucket = occupied.get(key);
    if (!bucket) {
      bucket = [];
      occupied.set(key, bucket);
    }
    bucket.push({ x, z });
  }

  const placements = [];
  const targetCount = 3400;
  const maxAttempts = 40000;
  const normalTmp = new THREE.Vector3();

  // Subtle evergreen tint multipliers (applied atop the richly painted pine branch texture)
  const foliageTints = [
    new THREE.Color(0x90baa4),
    new THREE.Color(0x88b498),
    new THREE.Color(0x80ada9),
    new THREE.Color(0x9bc09c),
    new THREE.Color(0x789e8c),
  ];

  const barkBase = new THREE.Color(0xdccbc0);

  function tryPlaceTree(x, z, biasScale = 1.0) {
    if (z > zStart || z < zEnd) return false;

    const centerX = getCourseCenterX(z);
    const dx = x - centerX;
    const absDx = Math.abs(dx);
    const clearHalf = getClearCorridorHalfWidth(z);

    if (absDx < clearHalf || absDx > maxLateral) return false;

    const edgeDist = absDx - clearHalf;
    if (edgeDist < 7.5 && rng() > edgeDist / 7.5) return false;

    getTerrainNormal(x, z, normalTmp);
    if (normalTmp.y < maxSlopeCos) return false;

    // Scale 0.7x to 1.5x per instance
    const rawScale = 0.7 + rng() * 0.8;
    const scale = THREE.MathUtils.clamp(rawScale * biasScale, 0.7, 1.5);
    const canopyRadius = 2.6 * scale;
    const minSpacing = 3.2 * (0.65 + scale * 0.35);

    if (hasNearbyTree(x, z, minSpacing)) return false;

    // Keep trees cleanly clear of ramps, boulders, and checkpoint archway towers
    if (obstacles?.isClearOfObstacles && !obstacles.isClearOfObstacles(x, z, canopyRadius + 1.5, true)) {
      return false;
    }

    const y = getTerrainHeight(x, z);
    registerTree(x, z);

    const tiltX = normalTmp.z * 0.14 + (rng() - 0.5) * 0.12;
    const tiltZ = -normalTmp.x * 0.14 + (rng() - 0.5) * 0.12;
    const rotY = rng() * Math.PI * 2;
    const stretchY = 0.88 + rng() * 0.26;

    // Foliage hue & luminance variation per instance
    const tint = foliageTints[Math.floor(rng() * foliageTints.length)].clone();
    const hsl = { h: 0, s: 0, l: 0 };
    tint.getHSL(hsl);
    tint.setHSL(
      (hsl.h + (rng() - 0.5) * 0.04 + 1) % 1,
      THREE.MathUtils.clamp(hsl.s + (rng() - 0.5) * 0.14, 0.12, 0.45),
      THREE.MathUtils.clamp(hsl.l + (rng() - 0.5) * 0.12, 0.46, 0.78),
    );

    const barkColor = barkBase.clone().multiplyScalar(0.75 + rng() * 0.35);
    const snowCoverage = 0.48 + rng() * 0.72;

    placements.push({
      x,
      y: y - 0.20,
      z,
      scale,
      stretchY,
      rotY,
      tiltX,
      tiltZ,
      foliageColor: tint,
      barkColor,
      snowCoverage,
    });
    return true;
  }

  for (let attempt = 0; attempt < maxAttempts && placements.length < targetCount; attempt += 1) {
    const z = zStart - rng() * (zStart - zEnd);
    const centerX = getCourseCenterX(z);
    const clearHalf = getClearCorridorHalfWidth(z);
    const side = rng() < 0.5 ? -1 : 1;

    const u = rng();
    const flankOffset = clearHalf + Math.pow(u, 1.85) * (maxLateral - clearHalf);
    const seedX = centerX + side * flankOffset;

    if (!tryPlaceTree(seedX, z, 1.0)) continue;

    const clusterSize = rng() < 0.68 ? 2 + Math.floor(rng() * 4) : 0;
    for (let c = 0; c < clusterSize && placements.length < targetCount; c += 1) {
      const angle = rng() * Math.PI * 2;
      const dist = 3.0 + rng() * 5.4;
      tryPlaceTree(seedX + Math.cos(angle) * dist, z + Math.sin(angle) * dist, 0.85 + rng() * 0.32);
    }
  }

  return placements;
}

// ============================================================================
// Realistic GLB Conifer Loader & Chunked Instanced Forest Builder
// (alpine_fir.glb + alpine_pine.glb with PBR bark/needles, wind sway & snow)
// ============================================================================

const CONIFER_GLB_URLS = {
  fir: './assets/models/alpine_fir.glb',
  pine: './assets/models/alpine_pine.glb',
};

let cachedConiferAssetsPromise = null;

function prepareConiferGeometry(sourceGeo, isFoliage) {
  const geo = sourceGeo.clone();
  const pos = geo.attributes.position;
  const count = pos.count;
  const heightNorm = new Float32Array(count);
  const treeAO = new Float32Array(count);

  geo.computeBoundingBox();
  const maxY = Math.max(geo.boundingBox ? geo.boundingBox.max.y : 12.0, 1.0);

  for (let i = 0; i < count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const hn = THREE.MathUtils.clamp(y / maxY, 0, 1);
    heightNorm[i] = hn;

    if (isFoliage) {
      const radial = Math.hypot(x, z);
      const outer = THREE.MathUtils.clamp(radial / 2.6, 0, 1);
      treeAO[i] = THREE.MathUtils.clamp(0.46 + outer * 0.34 + hn * 0.24, 0.38, 1.0);
    } else {
      treeAO[i] = THREE.MathUtils.clamp(0.56 + hn * 0.36, 0.45, 0.96);
    }
  }

  geo.setAttribute('aHeightNorm', new THREE.BufferAttribute(heightNorm, 1));
  geo.setAttribute('aTreeAO', new THREE.BufferAttribute(treeAO, 1));
  return geo;
}

function loadConiferAssets() {
  if (cachedConiferAssetsPromise) return cachedConiferAssetsPromise;

  const loader = new GLTFLoader();
  const loadOne = (url) =>
    loader.loadAsync(url).then((gltf) => {
      let barkGeo = null;
      let barkMat = null;
      let foliageGeo = null;
      let foliageMat = null;

      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry) return;
        const name = (obj.name || '').toLowerCase();
        const matName = (obj.material?.name || '').toLowerCase();
        const isFoliage =
          name.includes('foliage') ||
          name.includes('leaf') ||
          matName.includes('foliage') ||
          Boolean(obj.material?.alphaTest > 0);

        if (isFoliage && !foliageGeo) {
          foliageGeo = prepareConiferGeometry(obj.geometry, true);
          foliageMat = obj.material;
        } else if (!isFoliage && !barkGeo) {
          barkGeo = prepareConiferGeometry(obj.geometry, false);
          barkMat = obj.material;
        }
      });

      if (!barkGeo || !foliageGeo) {
        throw new Error(`Conifer GLB missing bark or foliage mesh: ${url}`);
      }
      return { barkGeo, barkMat, foliageGeo, foliageMat };
    });

  cachedConiferAssetsPromise = Promise.all([
    loadOne(CONIFER_GLB_URLS.fir),
    loadOne(CONIFER_GLB_URLS.pine),
  ]).then(([fir, pine]) => ({ fir, pine }));

  return cachedConiferAssetsPromise;
}

function createGlbBarkMaterial(sourceMat, timeUniform) {
  const mat = new THREE.MeshStandardMaterial({
    map: sourceMat?.map ?? null,
    normalMap: sourceMat?.normalMap ?? null,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.25,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIND_VERTEX_BODY}`);
    injectWorldVaryings(shader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vTreeAO;
        varying float vSnowCoverage;
        varying vec3 vTreeWorldNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= vTreeAO;
        float barkSnow = smoothstep(0.42, 0.85, normalize(vTreeWorldNormal).y) * clamp(vSnowCoverage * 0.55, 0.0, 0.52);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.94, 0.99), barkSnow);`,
      );
  };

  return mat;
}

function createGlbFoliageMaterial(sourceMat, timeUniform, sunDirection) {
  const mat = new THREE.MeshStandardMaterial({
    map: sourceMat?.map ?? null,
    normalMap: sourceMat?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.75, 0.75),
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.76,
    metalness: 0.0,
    envMapIntensity: 0.44,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uSunDir = { value: sunDirection.clone().normalize() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIND_VERTEX_BODY}`);
    injectWorldVaryings(shader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        varying float vHeightNorm;
        varying float vTreeAO;
        varying float vSnowCoverage;
        varying vec3 vTreeWorldPos;
        varying vec3 vTreeWorldNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= mix(0.68, 1.08, vTreeAO);
        vec3 nw = normalize(vTreeWorldNormal);
        // Natural alpine winter snow accumulation on upward-facing conifer sprays & crown tips
        float upward = smoothstep(0.14, 0.74, abs(nw.y) * 0.45 + max(nw.y, 0.0) * 0.65);
        float crownSnow = smoothstep(0.18, 0.95, vHeightNorm);
        float snowNoise = fract(sin(dot(floor(vTreeWorldPos.xz * 4.5), vec2(12.9898, 78.233))) * 43758.5453);
        float snowMask = clamp((upward * 0.68 + crownSnow * 0.36 + snowNoise * 0.14) * vSnowCoverage * 0.68, 0.0, 0.78);
        snowMask = smoothstep(0.24, 0.72, snowMask) * 0.82;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 1.0), snowMask);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        vec3 fnw = normalize(vTreeWorldNormal);
        float boughSun = smoothstep(-0.18, 0.65, dot(fnw, uSunDir)) * smoothstep(0.40, 0.96, vTreeAO);
        float crownLift = mix(0.86, 1.16, vHeightNorm);
        reflectedLight.indirectDiffuse *= vec3(0.66, 0.78, 1.14);
        reflectedLight.directDiffuse *= mix(vec3(0.88, 0.92, 0.98), vec3(1.20, 1.06, 0.86) * crownLift, boughSun);`,
      );
  };

  return mat;
}

function createGlbFoliageDepthMaterial(sourceMat, timeUniform) {
  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: sourceMat?.map ?? null,
    alphaTest: 0.40,
  });

  depthMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIND_VERTEX_BODY}`);
  };

  return depthMat;
}

function buildChunkedConiferInstancedMeshes(placements, speciesKey, asset, materials, glbScaleFactor) {
  const chunkCount = 16;
  const zStart = 60;
  const zEnd = -3090;
  const zSpan = zStart - zEnd;

  const buckets = Array.from({ length: chunkCount }, () => []);
  for (let i = 0; i < placements.length; i += 1) {
    const p = placements[i];
    const isPine = ((i * 2654435761) >>> 0) % 100 < 22;
    if ((speciesKey === 'pine') !== isPine) continue;
    const t = THREE.MathUtils.clamp((zStart - p.z) / zSpan, 0, 0.9999);
    const cIdx = Math.floor(t * chunkCount);
    buckets[cIdx].push(p);
  }

  const meshes = [];
  const geometriesToDispose = [];
  const dummy = new THREE.Object3D();
  const minPt = new THREE.Vector3();
  const maxPt = new THREE.Vector3();
  const center = new THREE.Vector3();

  for (let c = 0; c < chunkCount; c += 1) {
    const list = buckets[c];
    if (list.length === 0) continue;

    const barkGeo = asset.barkGeo.clone();
    const foliageGeo = asset.foliageGeo.clone();
    const snowArr = new Float32Array(list.length);
    for (let i = 0; i < list.length; i += 1) {
      snowArr[i] = list[i].snowCoverage;
    }
    const snowAttr = new THREE.InstancedBufferAttribute(snowArr, 1);
    barkGeo.setAttribute('aSnowCoverage', snowAttr);
    foliageGeo.setAttribute('aSnowCoverage', snowAttr);
    geometriesToDispose.push(barkGeo, foliageGeo);

    const barkInst = new THREE.InstancedMesh(barkGeo, materials.barkMat, list.length);
    const foliageInst = new THREE.InstancedMesh(foliageGeo, materials.foliageMat, list.length);

    minPt.set(Infinity, Infinity, Infinity);
    maxPt.set(-Infinity, -Infinity, -Infinity);

    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      const s = p.scale * glbScaleFactor;
      const sy = s * p.stretchY;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ, 'YXZ');
      dummy.scale.set(s, sy, s);
      dummy.updateMatrix();

      barkInst.setMatrixAt(i, dummy.matrix);
      foliageInst.setMatrixAt(i, dummy.matrix);
      barkInst.setColorAt(i, p.barkColor);
      foliageInst.setColorAt(i, p.foliageColor);

      const padXZ = 4.2 * s;
      const padY = 12.6 * sy;
      if (p.x - padXZ < minPt.x) minPt.x = p.x - padXZ;
      if (p.y - 1.0 < minPt.y) minPt.y = p.y - 1.0;
      if (p.z - padXZ < minPt.z) minPt.z = p.z - padXZ;
      if (p.x + padXZ > maxPt.x) maxPt.x = p.x + padXZ;
      if (p.y + padY > maxPt.y) maxPt.y = p.y + padY;
      if (p.z + padXZ > maxPt.z) maxPt.z = p.z + padXZ;
    }

    barkInst.instanceMatrix.needsUpdate = true;
    foliageInst.instanceMatrix.needsUpdate = true;
    if (barkInst.instanceColor) barkInst.instanceColor.needsUpdate = true;
    if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;

    center.addVectors(minPt, maxPt).multiplyScalar(0.5);
    const radius = center.distanceTo(maxPt);
    const sphere = new THREE.Sphere(center.clone(), radius);
    barkInst.boundingSphere = sphere.clone();
    foliageInst.boundingSphere = sphere.clone();
    barkInst.frustumCulled = true;
    foliageInst.frustumCulled = true;

    barkInst.castShadow = true;
    barkInst.receiveShadow = true;
    foliageInst.castShadow = true;
    foliageInst.receiveShadow = true;
    foliageInst.customDepthMaterial = materials.foliageDepthMat;

    meshes.push({
      barkInst,
      foliageInst,
      minZ: minPt.z,
      maxZ: maxPt.z,
    });
  }

  return { meshes, geometriesToDispose };
}

export function createForest(
  sunDirection = new THREE.Vector3(-0.7, 0.4, -0.5).normalize(),
  obstacles = null,
) {
  const rng = createDailyForestRng();
  const placements = generateForestPlacements(rng, obstacles);
  const count = placements.length;
  const textures = createPineTextures();

  const trunkGeo = buildTrunkGeometry();
  const { foliageGeo, snowCapGeo } = buildPineCanopyGeometries();

  const snowCoverageArray = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    snowCoverageArray[i] = placements[i].snowCoverage;
  }
  const snowCoverageAttr = new THREE.InstancedBufferAttribute(snowCoverageArray, 1);
  trunkGeo.setAttribute('aSnowCoverage', snowCoverageAttr);
  foliageGeo.setAttribute('aSnowCoverage', snowCoverageAttr);
  snowCapGeo.setAttribute('aSnowCoverage', snowCoverageAttr);

  const timeUniform = { value: 0 };

  const trunkMat = createTrunkMaterial(timeUniform, textures);
  const foliageMat = createFoliageMaterial(timeUniform, sunDirection, textures);
  const foliageDepthMat = createFoliageDepthMaterial(timeUniform, textures);
  const snowCapMat = createSnowCapMaterial(timeUniform, sunDirection, textures);
  const snowCapDepthMat = createSnowCapDepthMaterial(timeUniform, textures);

  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const foliageMesh = new THREE.InstancedMesh(foliageGeo, foliageMat, count);
  const snowCapMesh = new THREE.InstancedMesh(snowCapGeo, snowCapMat, count);

  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  foliageMesh.castShadow = true;
  foliageMesh.receiveShadow = true;
  foliageMesh.customDepthMaterial = foliageDepthMat;
  snowCapMesh.castShadow = true;
  snowCapMesh.receiveShadow = true;
  snowCapMesh.customDepthMaterial = snowCapDepthMat;

  trunkMesh.frustumCulled = false;
  foliageMesh.frustumCulled = false;
  snowCapMesh.frustumCulled = false;

  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i += 1) {
    const p = placements[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ, 'YXZ');
    dummy.scale.set(p.scale, p.scale * p.stretchY, p.scale);
    dummy.updateMatrix();

    trunkMesh.setMatrixAt(i, dummy.matrix);
    foliageMesh.setMatrixAt(i, dummy.matrix);
    snowCapMesh.setMatrixAt(i, dummy.matrix);

    trunkMesh.setColorAt(i, p.barkColor);
    foliageMesh.setColorAt(i, p.foliageColor);
  }

  trunkMesh.instanceMatrix.needsUpdate = true;
  foliageMesh.instanceMatrix.needsUpdate = true;
  snowCapMesh.instanceMatrix.needsUpdate = true;
  if (trunkMesh.instanceColor) trunkMesh.instanceColor.needsUpdate = true;
  if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;

  const group = new THREE.Group();
  group.name = 'AlpinePineForest';
  const fallbackGroup = new THREE.Group();
  fallbackGroup.name = 'ProceduralForestFallback';
  fallbackGroup.add(trunkMesh, foliageMesh, snowCapMesh);
  group.add(fallbackGroup);

  let disposed = false;
  const glbCleanup = {
    meshes: [],
    geometries: [],
    materials: [],
  };

  // Progressively swap procedural forest to realistic chunked GLB conifers once loaded
  loadConiferAssets()
    .then(({ fir, pine }) => {
      if (disposed) return;

      const firMats = {
        barkMat: createGlbBarkMaterial(fir.barkMat, timeUniform),
        foliageMat: createGlbFoliageMaterial(fir.foliageMat, timeUniform, sunDirection),
        foliageDepthMat: createGlbFoliageDepthMaterial(fir.foliageMat, timeUniform),
      };
      const pineMats = {
        barkMat: createGlbBarkMaterial(pine.barkMat, timeUniform),
        foliageMat: createGlbFoliageMaterial(pine.foliageMat, timeUniform, sunDirection),
        foliageDepthMat: createGlbFoliageDepthMaterial(pine.foliageMat, timeUniform),
      };

      const firBuilt = buildChunkedConiferInstancedMeshes(placements, 'fir', fir, firMats, 0.80);
      const pineBuilt = buildChunkedConiferInstancedMeshes(placements, 'pine', pine, pineMats, 0.82);

      const glbGroup = new THREE.Group();
      glbGroup.name = 'RealisticGLBConiferForest';
      for (const ch of firBuilt.meshes) {
        glbGroup.add(ch.barkInst, ch.foliageInst);
        glbCleanup.meshes.push(ch);
      }
      for (const ch of pineBuilt.meshes) {
        glbGroup.add(ch.barkInst, ch.foliageInst);
        glbCleanup.meshes.push(ch);
      }
      group.add(glbGroup);
      applyChunkCulling(lastRefZ);

      glbCleanup.geometries.push(...firBuilt.geometriesToDispose, ...pineBuilt.geometriesToDispose);
      glbCleanup.materials.push(
        firMats.barkMat,
        firMats.foliageMat,
        firMats.foliageDepthMat,
        pineMats.barkMat,
        pineMats.foliageMat,
        pineMats.foliageDepthMat,
      );

      // Remove procedural fallback meshes now that realistic GLB trees are live
      group.remove(fallbackGroup);
      trunkGeo.dispose();
      foliageGeo.dispose();
      snowCapGeo.dispose();
      trunkMat.dispose();
      foliageMat.dispose();
      foliageDepthMat.dispose();
      snowCapMat.dispose();
      snowCapDepthMat.dispose();
    })
    .catch((err) => {
      console.warn('GLB conifer forest load failed; keeping procedural fallback:', err);
    });

  let lastRefZ = 0;
  function applyChunkCulling(refZ) {
    const visMinZ = refZ - 540;
    const visMaxZ = refZ + 85;
    const shadMinZ = refZ - 140;
    const shadMaxZ = refZ + 55;
    for (let i = 0; i < glbCleanup.meshes.length; i += 1) {
      const ch = glbCleanup.meshes[i];
      const vis = ch.maxZ >= visMinZ && ch.minZ <= visMaxZ;
      ch.barkInst.visible = vis;
      ch.foliageInst.visible = vis;
      if (vis) {
        const cast = ch.maxZ >= shadMinZ && ch.minZ <= shadMaxZ;
        ch.barkInst.castShadow = cast;
        ch.foliageInst.castShadow = cast;
      }
    }
  }

  // Spatial hash grid for O(1) physical tree collision checks
  const colCellSize = 6.0;
  const colGrid = new Map();
  for (let i = 0; i < count; i += 1) {
    const p = placements[i];
    const cx = Math.floor(p.x / colCellSize);
    const cz = Math.floor(p.z / colCellSize);
    const key = `${cx},${cz}`;
    let bucket = colGrid.get(key);
    if (!bucket) {
      bucket = [];
      colGrid.set(key, bucket);
    }
    bucket.push({
      x: p.x,
      y: p.y,
      z: p.z,
      radius: 0.62 * p.scale,
      topY: p.y + 8.0 * p.scale * p.stretchY,
    });
  }

  function checkCollision(x, y, z, skierRadius = 0.42) {
    const cx = Math.floor(x / colCellSize);
    const cz = Math.floor(z / colCellSize);

    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const bucket = colGrid.get(`${cx + dx},${cz + dz}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const t = bucket[i];
          if (y > t.topY || y < t.y - 1.5) continue;
          const ddx = x - t.x;
          const ddz = z - t.z;
          const minDist = skierRadius + t.radius;
          if (ddx * ddx + ddz * ddz < minDist * minDist) {
            return { hit: true, type: 'tree', x: t.x, z: t.z };
          }
        }
      }
    }
    return null;
  }

  function update(elapsedSeconds, refZ = lastRefZ) {
    timeUniform.value = elapsedSeconds;
    if (typeof refZ === 'number' && Number.isFinite(refZ)) {
      lastRefZ = refZ;
      if (glbCleanup.meshes.length > 0) {
        applyChunkCulling(refZ);
      }
    }
  }

  function dispose() {
    disposed = true;
    if (fallbackGroup.parent === group) {
      trunkGeo.dispose();
      foliageGeo.dispose();
      snowCapGeo.dispose();
      trunkMat.dispose();
      foliageMat.dispose();
      foliageDepthMat.dispose();
      snowCapMat.dispose();
      snowCapDepthMat.dispose();
    }
    for (const g of glbCleanup.geometries) g.dispose();
    for (const m of glbCleanup.materials) m.dispose();
  }

  return {
    group,
    count,
    trunkMesh,
    foliageMesh,
    snowCapMesh,
    checkCollision,
    update,
    dispose,
  };
}
