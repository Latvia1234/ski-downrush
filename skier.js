import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  getCourseCenterX,
  getTerrainHeight,
  getTerrainNormal,
  getTerrainSlopeDegrees,
} from './terrain.js';

const GRAVITY = 28.0;
const START_Z = 0;
const FINISH_Z = -3000;
const SUMMIT_ALTITUDE = 2450;

// ============================================================================
// 1. High-Res (512x512) Procedural Canvas Textures for Pro Alpine Ski Gear
//    (Tailored crimson/charcoal ripstop shell, insulated ski pants & carving skis)
// ============================================================================

let cachedSkierTextures = null;

function createSkierTextures() {
  if (cachedSkierTextures) return cachedSkierTextures;

  const size = 512;

  // --- A. Pro Alpine Racing Jacket: Tailored Crimson & Matte Charcoal Ripstop Shell ---
  const suitAlbedoCanvas = document.createElement('canvas');
  const suitNormalCanvas = document.createElement('canvas');
  const suitRoughCanvas = document.createElement('canvas');
  suitAlbedoCanvas.width = suitNormalCanvas.width = suitRoughCanvas.width = size;
  suitAlbedoCanvas.height = suitNormalCanvas.height = suitRoughCanvas.height = size;

  const aCtx = suitAlbedoCanvas.getContext('2d');
  const nCtx = suitNormalCanvas.getContext('2d');
  const rCtx = suitRoughCanvas.getContext('2d');

  // Rich alpine crimson jacket base
  const bodyGrad = aCtx.createLinearGradient(0, 0, 0, size);
  bodyGrad.addColorStop(0.0, '#18202e'); // Dark storm collar & upper shoulder yoke
  bodyGrad.addColorStop(0.20, '#1d2738');
  bodyGrad.addColorStop(0.22, '#c82d20'); // Crisp crimson race body
  bodyGrad.addColorStop(0.84, '#b8251a');
  bodyGrad.addColorStop(0.86, '#171f2c'); // Tailored charcoal snow-skirt hem
  bodyGrad.addColorStop(1.0, '#141b26');
  aCtx.fillStyle = bodyGrad;
  aCtx.fillRect(0, 0, size, size);

  // Sculpted matte charcoal athletic side-rib panels (wrap cleanly around flanks u=0.25, 0.75)
  aCtx.fillStyle = '#1b2433';
  aCtx.fillRect(96, 108, 68, size - 150);
  aCtx.fillRect(size - 164, 108, 68, size - 150);

  // Subtle dark center-back ergonomic spine taper & waterproof seam
  aCtx.fillStyle = '#1c2535';
  aCtx.beginPath();
  aCtx.moveTo(0, 105);
  aCtx.lineTo(38, 105);
  aCtx.lineTo(24, size - 72);
  aCtx.lineTo(0, size - 72);
  aCtx.closePath();
  aCtx.fill();

  aCtx.beginPath();
  aCtx.moveTo(size, 105);
  aCtx.lineTo(size - 38, 105);
  aCtx.lineTo(size - 24, size - 72);
  aCtx.lineTo(size, size - 72);
  aCtx.closePath();
  aCtx.fill();

  // Crisp alpine white & gold tailored shoulder piping accents
  aCtx.fillStyle = '#f2f6fc';
  aCtx.fillRect(0, 106, size, 9);
  aCtx.fillStyle = '#f0b636';
  aCtx.fillRect(0, 115, size, 4);

  // Clean stitched flank seam piping
  aCtx.fillStyle = 'rgba(242, 246, 252, 0.85)';
  aCtx.fillRect(93, 115, 3, size - 186);
  aCtx.fillRect(size - 96, 115, 3, size - 186);

  // Tailored horizontal baffle stitching across back & chest
  aCtx.strokeStyle = 'rgba(12, 16, 24, 0.38)';
  aCtx.lineWidth = 2.5;
  for (const sy of [195, 278, 362, 434]) {
    aCtx.beginPath();
    aCtx.moveTo(0, sy);
    aCtx.lineTo(size, sy);
    aCtx.stroke();
  }

  // Ripstop nylon weave micro-pattern into Albedo, NormalMap & RoughnessMap (~0.70)
  const aImg = aCtx.getImageData(0, 0, size, size);
  const nImg = nCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const ripY = y % 8 === 0 ? 1.0 : 0.0;
    const seamY =
      Math.abs(y - 195) < 2 || Math.abs(y - 278) < 2 || Math.abs(y - 362) < 2 || Math.abs(y - 434) < 2
        ? -0.75
        : 0.0;
    for (let x = 0; x < size; x += 1) {
      const ripX = x % 8 === 0 ? 1.0 : 0.0;
      const seamX = Math.abs(x - 95) < 2 || Math.abs(x - (size - 95)) < 2 ? -0.75 : 0.0;
      const fineWeave = ((x + y) & 1) * 0.22 + (x % 2) * 0.14;
      const ripGrid = Math.max(ripX, ripY) * 0.44;
      const h = 0.5 + fineWeave + ripGrid + seamX + seamY;
      heights[y * size + x] = h;

      const p = (y * size + x) * 4;
      const tint = 0.94 + ripGrid * 0.09 + fineWeave * 0.07 + (seamX + seamY) * 0.10;
      aImg.data[p] = Math.max(0, Math.min(255, Math.round(aImg.data[p] * tint)));
      aImg.data[p + 1] = Math.max(0, Math.min(255, Math.round(aImg.data[p + 1] * tint)));
      aImg.data[p + 2] = Math.max(0, Math.min(255, Math.round(aImg.data[p + 2] * tint)));

      const rough = THREE.MathUtils.clamp(0.72 + (0.5 - ripGrid) * 0.10 - (seamX + seamY) * 0.06, 0.58, 0.84);
      const rv = Math.round(rough * 255);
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
      const dx = (heights[y * size + x0] - heights[y * size + x1]) * 2.1;
      const dy = (heights[y0 * size + x] - heights[y1 * size + x]) * 2.1;
      const inv = 1 / Math.hypot(dx, dy, 1.0);
      const p = (y * size + x) * 4;
      nImg.data[p] = Math.round((dx * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // --- B. Seamless Insulated Sleeve Texture (dark shoulder blending into crimson arm & black cuff) ---
  const sleeveCanvas = document.createElement('canvas');
  sleeveCanvas.width = sleeveCanvas.height = 256;
  const slCtx = sleeveCanvas.getContext('2d');
  const slGrad = slCtx.createLinearGradient(0, 0, 0, 256);
  slGrad.addColorStop(0.0, '#1b2434'); // Matches jacket shoulder yoke seamlessly!
  slGrad.addColorStop(0.24, '#202b3d');
  slGrad.addColorStop(0.27, '#c82d20'); // Crimson upper & lower sleeve
  slGrad.addColorStop(0.76, '#b8251a');
  slGrad.addColorStop(0.79, '#192230'); // Reinforced forearm cuff
  slGrad.addColorStop(1.0, '#141c28');
  slCtx.fillStyle = slGrad;
  slCtx.fillRect(0, 0, 256, 256);
  slCtx.fillStyle = '#f2f6fc';
  slCtx.fillRect(0, 64, 256, 6);
  slCtx.fillStyle = '#f0b636';
  slCtx.fillRect(0, 70, 256, 3);

  // --- C. Insulated Alpine Ski Pants Texture (charcoal slate with reinforced knee & boot gaiter cuff) ---
  const pantsCanvas = document.createElement('canvas');
  pantsCanvas.width = pantsCanvas.height = 256;
  const pCtx = pantsCanvas.getContext('2d');
  const pGrad = pCtx.createLinearGradient(0, 0, 0, 256);
  pGrad.addColorStop(0.0, '#161e2b');
  pGrad.addColorStop(0.42, '#1d2738');
  pGrad.addColorStop(0.56, '#232f42'); // Articulated knee fabric panel
  pGrad.addColorStop(0.84, '#1a2332');
  pGrad.addColorStop(0.87, '#111824'); // Cordura scuff-guard boot cuff
  pGrad.addColorStop(1.0, '#0f1520');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 256, 256);
  // Subtle crimson + white side racing stripe along outer leg
  pCtx.fillStyle = '#c82d20';
  pCtx.fillRect(118, 0, 12, 224);
  pCtx.fillStyle = '#eef4fb';
  pCtx.fillRect(130, 0, 5, 224);

  // --- D. Glossy Painted Carving Ski Top Sheet Livery ---
  const skiCanvas = document.createElement('canvas');
  skiCanvas.width = 128;
  skiCanvas.height = 512;
  const sCtx = skiCanvas.getContext('2d');
  const sGrad = sCtx.createLinearGradient(0, 0, 0, 512);
  sGrad.addColorStop(0, '#0c1829');
  sGrad.addColorStop(0.45, '#172e4f');
  sGrad.addColorStop(1, '#091220');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 512);

  sCtx.fillStyle = '#e4422a';
  sCtx.beginPath();
  sCtx.moveTo(0, 38);
  sCtx.lineTo(64, 10);
  sCtx.lineTo(128, 38);
  sCtx.lineTo(128, 126);
  sCtx.lineTo(64, 96);
  sCtx.lineTo(0, 126);
  sCtx.closePath();
  sCtx.fill();

  sCtx.fillStyle = '#ffbe34';
  sCtx.fillRect(55, 86, 18, 365);
  sCtx.fillStyle = '#f2f7fd';
  sCtx.fillRect(18, 138, 10, 290);
  sCtx.fillRect(100, 138, 10, 290);

  function wrapTex(canvas, isSRGB, repX = 1, repY = 1) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repX, repY);
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  cachedSkierTextures = {
    suitMap: wrapTex(suitAlbedoCanvas, true, 1, 1),
    suitNormal: wrapTex(suitNormalCanvas, false, 2, 2),
    suitRough: wrapTex(suitRoughCanvas, false, 2, 2),
    sleeveMap: wrapTex(sleeveCanvas, true, 1, 1),
    pantsMap: wrapTex(pantsCanvas, true, 1, 1),
    skiMap: wrapTex(skiCanvas, true, 1, 1),
  };

  return cachedSkierTextures;
}

// ============================================================================
// 2. Seamless SkinnedMesh Anatomical Loft & Sculpted Ski Equipment Builders
// ============================================================================

function createSculptedLathe(profilePairs, segments = 18, scaleX = 1, scaleZ = 1) {
  const pts = profilePairs.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
  const geo = new THREE.LatheGeometry(pts, segments);
  if (scaleX !== 1 || scaleZ !== 1) {
    geo.scale(scaleX, 1, scaleZ);
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * Builds a single watertight, organically contoured SkinnedMesh loft along
 * cross-section rings with smooth multi-bone skin weights — eliminating all
 * visible seams or detached joints at waist, hips, knees, shoulders & elbows.
 *
 * Each ring: { cx, cy, cz, rx, rz, v, b0, b1, w0, w1, backIndent? }
 */
function createSkinnedLoftGeometry(rings, radialSegs = 22) {
  const ringCount = rings.length;
  const stride = radialSegs + 1;
  const vertCount = ringCount * stride;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const skinIndices = new Uint16Array(vertCount * 4);
  const skinWeights = new Float32Array(vertCount * 4);
  const indices = [];

  for (let r = 0; r < ringCount; r += 1) {
    const ring = rings[r];
    const backIndent = ring.backIndent || 0;
    const frontFlat = ring.frontFlat || 0;

    for (let s = 0; s <= radialSegs; s += 1) {
      const u = s / radialSegs;
      // theta = 0 at +Z (back), PI/2 at +X (right), PI at -Z (front)
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let localX = sinT * ring.rx;
      let localZ = cosT * ring.rz;

      // Subtle natural spine-groove contour along center back (+Z)
      if (backIndent > 0 && cosT > 0.45) {
        const spineCurve = Math.pow((cosT - 0.45) / 0.55, 2.0);
        localZ -= spineCurve * backIndent;
      }
      // Subtle athletic chest/ab contour along front (-Z)
      if (frontFlat > 0 && cosT < -0.3) {
        const frontCurve = Math.pow((-cosT - 0.3) / 0.7, 2.0);
        localZ += frontCurve * frontFlat;
      }

      const idx = r * stride + s;
      positions[idx * 3 + 0] = ring.cx + localX;
      positions[idx * 3 + 1] = ring.cy;
      positions[idx * 3 + 2] = ring.cz + localZ;

      uvs[idx * 2 + 0] = u;
      uvs[idx * 2 + 1] = ring.v;

      skinIndices[idx * 4 + 0] = ring.b0;
      skinIndices[idx * 4 + 1] = ring.b1;
      skinIndices[idx * 4 + 2] = 0;
      skinIndices[idx * 4 + 3] = 0;

      const wSum = Math.max(ring.w0 + ring.w1, 0.0001);
      skinWeights[idx * 4 + 0] = ring.w0 / wSum;
      skinWeights[idx * 4 + 1] = ring.w1 / wSum;
      skinWeights[idx * 4 + 2] = 0;
      skinWeights[idx * 4 + 3] = 0;
    }
  }

  for (let r = 0; r < ringCount - 1; r += 1) {
    for (let s = 0; s < radialSegs; s += 1) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createCamberedSkiGeometry(widthScale = 1.0, depth = 0.020) {
  const w = widthScale;
  const shape = new THREE.Shape();
  shape.moveTo(-0.049 * w, 0.88);
  shape.lineTo(0.049 * w, 0.88);
  shape.quadraticCurveTo(0.056 * w, 0.44, 0.041 * w, 0.0);
  shape.quadraticCurveTo(0.065 * w, -0.58, 0.063 * w, -0.84);
  shape.quadraticCurveTo(0.044 * w, -1.04, 0.0, -1.09);
  shape.quadraticCurveTo(-0.044 * w, -1.04, -0.063 * w, -0.84);
  shape.quadraticCurveTo(-0.065 * w, -0.58, -0.041 * w, 0.0);
  shape.quadraticCurveTo(-0.056 * w, 0.44, -0.049 * w, 0.88);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.0035,
    bevelSegments: 2,
    curveSegments: 12,
  });

  geo.rotateX(Math.PI * 0.5);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const z = pos.getZ(i);
    let y = pos.getY(i);

    if (z > -0.72 && z < 0.72) {
      y += Math.cos((z / 0.72) * Math.PI * 0.5) * 0.016;
    }
    if (z < -0.72) {
      const t = (-0.72 - z) / 0.37;
      y += t * t * 0.145;
    } else if (z > 0.72) {
      const t = (z - 0.72) / 0.18;
      y += t * t * 0.042;
    }
    pos.setY(i, y + depth);
  }
  geo.computeVertexNormals();
  return geo;
}

function createBootFootGeometry() {
  const profile = new THREE.Shape();
  profile.moveTo(-0.16, 0.0);
  profile.lineTo(0.17, 0.0);
  profile.lineTo(0.17, 0.036);
  profile.quadraticCurveTo(0.13, 0.072, 0.05, 0.088);
  profile.lineTo(-0.02, 0.12);
  profile.lineTo(-0.13, 0.115);
  profile.quadraticCurveTo(-0.165, 0.06, -0.16, 0.0);

  const geo = new THREE.ExtrudeGeometry(profile, {
    depth: 0.094,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.047);
  geo.rotateY(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function createSkiAssembly(side, materials, sharedGeos) {
  const skiGroup = new THREE.Group();
  skiGroup.name = side < 0 ? 'SkiLeft' : 'SkiRight';

  const deck = new THREE.Mesh(sharedGeos.skiDeck, materials.skiTop);
  deck.castShadow = true;
  deck.receiveShadow = true;
  skiGroup.add(deck);

  const steelEdge = new THREE.Mesh(sharedGeos.skiEdge, materials.steelEdge);
  steelEdge.position.y = -0.004;
  skiGroup.add(steelEdge);

  const riser = new THREE.Mesh(sharedGeos.bindingRiser, materials.bindingDark);
  riser.position.y = 0.046;
  skiGroup.add(riser);

  const toeMesh = new THREE.Mesh(sharedGeos.toeHousing, materials.metal);
  toeMesh.position.set(0, 0.046, -0.21);
  toeMesh.castShadow = true;
  skiGroup.add(toeMesh);

  const heelMesh = new THREE.Mesh(sharedGeos.heelTurret, materials.metal);
  heelMesh.position.set(0, 0.046, 0.21);
  heelMesh.castShadow = true;
  skiGroup.add(heelMesh);

  for (const bSide of [-1, 1]) {
    const brakeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bSide * 0.038, 0.052, 0.14),
      new THREE.Vector3(bSide * 0.058, 0.068, 0.22),
      new THREE.Vector3(bSide * 0.056, 0.056, 0.30),
    ]);
    const brakeWire = new THREE.Mesh(
      new THREE.TubeGeometry(brakeCurve, 8, 0.0045, 6, false),
      materials.metal,
    );
    skiGroup.add(brakeWire);
  }

  const bootFoot = new THREE.Mesh(sharedGeos.bootFoot, materials.boot);
  bootFoot.position.set(0, 0.044, -0.01);
  bootFoot.castShadow = true;
  bootFoot.receiveShadow = true;
  skiGroup.add(bootFoot);

  const bootCuff = new THREE.Mesh(sharedGeos.bootCuff, materials.boot);
  bootCuff.position.set(0, 0.132, 0.048);
  bootCuff.rotation.x = -0.24;
  bootCuff.castShadow = true;
  bootCuff.receiveShadow = true;
  skiGroup.add(bootCuff);

  const strap = new THREE.Mesh(sharedGeos.bootStrap, materials.accent);
  strap.position.set(0, 0.285, 0.008);
  strap.rotation.x = -0.24;
  skiGroup.add(strap);

  for (const [by, bz] of [
    [0.125, -0.04],
    [0.195, 0.030],
    [0.245, 0.018],
  ]) {
    const buckleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.056, by, bz),
      new THREE.Vector3(0, by + 0.008, bz - 0.056),
      new THREE.Vector3(0.056, by, bz),
    ]);
    const buckle = new THREE.Mesh(
      new THREE.TubeGeometry(buckleCurve, 8, 0.006, 6, false),
      materials.metal,
    );
    skiGroup.add(buckle);
  }

  return skiGroup;
}

function createBentRacingPole(side, materials) {
  const poleGroup = new THREE.Group();

  const gripGeo = createSculptedLathe(
    [
      [0.004, 0.07],
      [0.023, 0.058],
      [0.019, 0.025],
      [0.016, -0.02],
      [0.020, -0.055],
      [0.014, -0.09],
      [0.009, -0.105],
    ],
    12,
    0.92,
    1.12,
  );
  const grip = new THREE.Mesh(gripGeo, materials.bindingDark);
  poleGroup.add(grip);

  const strapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.048, 0.012),
    new THREE.Vector3(side * 0.036, 0.042, 0.076),
    new THREE.Vector3(side * 0.022, -0.018, 0.084),
    new THREE.Vector3(0, 0.022, 0.016),
  ]);
  const wristStrap = new THREE.Mesh(
    new THREE.TubeGeometry(strapCurve, 14, 0.005, 6, true),
    materials.accent,
  );
  poleGroup.add(wristStrap);

  const shaftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.095, 0),
    new THREE.Vector3(-side * 0.025, -0.34, 0.085),
    new THREE.Vector3(-side * 0.072, -0.68, 0.132),
    new THREE.Vector3(-side * 0.042, -0.98, 0.072),
    new THREE.Vector3(0, -1.24, 0.01),
  ]);
  const shaft = new THREE.Mesh(
    new THREE.TubeGeometry(shaftCurve, 18, 0.0072, 8, false),
    materials.metal,
  );
  shaft.castShadow = true;
  poleGroup.add(shaft);

  const basketGeo = createSculptedLathe(
    [
      [0.008, 0.026],
      [0.016, 0.014],
      [0.044, -0.006],
      [0.048, -0.012],
      [0.040, -0.014],
      [0.012, -0.004],
    ],
    14,
  );
  const basket = new THREE.Mesh(basketGeo, materials.bindingDark);
  basket.position.set(-side * 0.016, -1.14, 0.032);
  poleGroup.add(basket);

  return poleGroup;
}

/**
 * Adds sun-angle directional reflection & alpine sky/snow shadow-side bounce.
 * Hooks `#include <project_vertex>` (AFTER `#include <skinning_vertex>` and
 * `#include <skinnormal_vertex>`) so BOTH SkinnedMesh and rigid gear reflect
 * sunlight accurately in their live posed world orientations.
 */
function applySunBodyReflection(
  material,
  sunDirection,
  {
    cacheKey = 'skier-sun-refl',
    rimStrength = 0.44,
    specStrength = 0.34,
    specPower = 26.0,
    bounceStrength = 0.24,
  } = {},
) {
  const normSun = sunDirection.clone().normalize();
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBodySunDir = { value: normSun };
    shader.uniforms.uBodyRimStrength = { value: rimStrength };
    shader.uniforms.uBodySpecStrength = { value: specStrength };
    shader.uniforms.uBodySpecPower = { value: specPower };
    shader.uniforms.uBodyBounceStrength = { value: bounceStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSkierWorldPos;
        varying vec3 vSkierWorldNormal;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 skWorldPos = modelMatrix * vec4(transformed, 1.0);
        vSkierWorldPos = skWorldPos.xyz;
        vSkierWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uBodySunDir;
        uniform float uBodyRimStrength;
        uniform float uBodySpecStrength;
        uniform float uBodySpecPower;
        uniform float uBodyBounceStrength;
        varying vec3 vSkierWorldPos;
        varying vec3 vSkierWorldNormal;`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        vec3 skN = normalize(vSkierWorldNormal);
        vec3 skV = normalize(cameraPosition - vSkierWorldPos);
        vec3 skL = normalize(uBodySunDir);
        float skSunFace = smoothstep(-0.08, 0.72, dot(skN, skL));
        float skFresnel = pow(1.0 - max(dot(skN, skV), 0.0), 2.4);
        vec3 skH = normalize(skL + skV);
        float skSpec = pow(max(dot(skN, skH), 0.0), uBodySpecPower) * skSunFace;

        reflectedLight.directSpecular +=
          vec3(1.22, 1.06, 0.84) * (skFresnel * skSunFace * uBodyRimStrength + skSpec * uBodySpecStrength);

        float skShadowRim = (1.0 - skSunFace) * skFresnel;
        reflectedLight.indirectSpecular += vec3(0.50, 0.74, 1.12) * skShadowRim * uBodyBounceStrength;`,
      );
  };
  return material;
}

/**
 * Builds the seamless SkinnedMesh alpine ski racer rig with continuous welded
 * ski-jacket torso, continuous skinned sleeves & ski pant legs (zero detached
 * ball joints or part gaps), sculpted FIS helmet, goggles, boots & carving skis.
 */
function buildSkierRig(sunDirection) {
  const textures = createSkierTextures();

  const materials = {
    suit: applySunBodyReflection(
      new THREE.MeshPhysicalMaterial({
        map: textures.suitMap,
        normalMap: textures.suitNormal,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: textures.suitRough,
        roughness: 0.66,
        metalness: 0.04,
        sheen: 0.68,
        sheenRoughness: 0.34,
        sheenColor: new THREE.Color(0xffe6c2),
        clearcoat: 0.22,
        clearcoatRoughness: 0.44,
        envMapIntensity: 0.95,
      }),
      sunDirection,
      { cacheKey: 'skier-suit-sk', rimStrength: 0.56, specStrength: 0.42, specPower: 22.0, bounceStrength: 0.26 },
    ),
    sleeve: applySunBodyReflection(
      new THREE.MeshPhysicalMaterial({
        map: textures.sleeveMap,
        normalMap: textures.suitNormal,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: textures.suitRough,
        roughness: 0.66,
        metalness: 0.04,
        sheen: 0.66,
        sheenRoughness: 0.36,
        sheenColor: new THREE.Color(0xffe6c2),
        clearcoat: 0.22,
        clearcoatRoughness: 0.44,
        envMapIntensity: 0.92,
      }),
      sunDirection,
      { cacheKey: 'skier-sleeve-sk', rimStrength: 0.54, specStrength: 0.40, specPower: 22.0, bounceStrength: 0.26 },
    ),
    pants: applySunBodyReflection(
      new THREE.MeshPhysicalMaterial({
        map: textures.pantsMap,
        normalMap: textures.suitNormal,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: textures.suitRough,
        roughness: 0.72,
        metalness: 0.04,
        sheen: 0.56,
        sheenRoughness: 0.40,
        sheenColor: new THREE.Color(0xffdfba),
        clearcoat: 0.16,
        clearcoatRoughness: 0.50,
        envMapIntensity: 0.80,
      }),
      sunDirection,
      { cacheKey: 'skier-pants-sk', rimStrength: 0.46, specStrength: 0.32, specPower: 20.0, bounceStrength: 0.24 },
    ),
    gaiter: new THREE.MeshStandardMaterial({
      color: 0x131a24,
      normalMap: textures.suitNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.86,
      metalness: 0.0,
    }),
    boot: applySunBodyReflection(
      new THREE.MeshPhysicalMaterial({
        color: 0x128ee0,
        roughness: 0.18,
        metalness: 0.10,
        clearcoat: 0.85,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.25,
      }),
      sunDirection,
      { cacheKey: 'skier-boot-v2', rimStrength: 0.52, specStrength: 0.55, specPower: 42.0, bounceStrength: 0.28 },
    ),
    bindingDark: new THREE.MeshStandardMaterial({
      color: 0x131922,
      roughness: 0.42,
      metalness: 0.34,
    }),
    skiTop: applySunBodyReflection(
      new THREE.MeshPhysicalMaterial({
        map: textures.skiMap,
        roughness: 0.10,
        metalness: 0.16,
        clearcoat: 1.0,
        clearcoatRoughness: 0.07,
        envMapIntensity: 1.5,
      }),
      sunDirection,
      { cacheKey: 'skier-ski-v2', rimStrength: 0.48, specStrength: 0.65, specPower: 56.0, bounceStrength: 0.30 },
    ),
    steelEdge: new THREE.MeshStandardMaterial({
      color: 0xe6eef7,
      roughness: 0.14,
      metalness: 0.96,
      envMapIntensity: 1.5,
    }),
    accent: applySunBodyReflection(
      new THREE.MeshPhysicalMaterial({
        color: 0xffbf36,
        roughness: 0.22,
        metalness: 0.14,
        clearcoat: 0.78,
        envMapIntensity: 1.15,
      }),
      sunDirection,
      { cacheKey: 'skier-accent-v2', rimStrength: 0.42, specStrength: 0.45, specPower: 38.0, bounceStrength: 0.20 },
    ),
    helmet: applySunBodyReflection(
      new THREE.MeshPhysicalMaterial({
        color: 0x101927,
        roughness: 0.09,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.65,
      }),
      sunDirection,
      { cacheKey: 'skier-helmet-v2', rimStrength: 0.64, specStrength: 0.78, specPower: 64.0, bounceStrength: 0.34 },
    ),
    goggles: new THREE.MeshPhysicalMaterial({
      color: 0xffa024,
      roughness: 0.07,
      metalness: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 1.0,
      iridescenceIOR: 1.52,
      iridescenceThicknessRange: [180, 420],
      emissive: 0x2d1200,
      emissiveIntensity: 0.18,
      envMapIntensity: 1.9,
    }),
    armor: applySunBodyReflection(
      new THREE.MeshPhysicalMaterial({
        color: 0x1b2432,
        roughness: 0.34,
        metalness: 0.24,
        clearcoat: 0.50,
        clearcoatRoughness: 0.26,
        envMapIntensity: 1.05,
      }),
      sunDirection,
      { cacheKey: 'skier-armor-v2', rimStrength: 0.46, specStrength: 0.44, specPower: 36.0, bounceStrength: 0.24 },
    ),
    glove: new THREE.MeshStandardMaterial({
      color: 0x161d27,
      normalMap: textures.suitNormal,
      roughness: 0.56,
      metalness: 0.08,
    }),
    metal: new THREE.MeshStandardMaterial({
      color: 0xd6e1ee,
      roughness: 0.20,
      metalness: 0.92,
      envMapIntensity: 1.4,
    }),
  };

  const sharedGeos = {
    skiDeck: createCamberedSkiGeometry(1.0, 0.020),
    skiEdge: createCamberedSkiGeometry(1.045, 0.008),
    bootFoot: createBootFootGeometry(),
    bootCuff: createSculptedLathe(
      [
        [0.054, 0.0],
        [0.058, 0.06],
        [0.062, 0.13],
        [0.068, 0.19],
        [0.064, 0.21],
      ],
      14,
      0.95,
      1.10,
    ),
    bootStrap: createSculptedLathe(
      [
        [0.067, 0.0],
        [0.070, 0.02],
        [0.070, 0.042],
        [0.067, 0.048],
      ],
      14,
      0.96,
      1.10,
    ),
    bindingRiser: (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.035, -0.26);
      s.lineTo(0.035, -0.26);
      s.lineTo(0.032, 0.27);
      s.lineTo(-0.032, 0.27);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, {
        depth: 0.018,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.003,
        bevelSegments: 1,
      });
      g.rotateX(Math.PI * 0.5);
      return g;
    })(),
    toeHousing: (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.042, -0.06);
      s.lineTo(0.042, -0.06);
      s.lineTo(0.048, 0.02);
      s.lineTo(0.028, 0.065);
      s.lineTo(-0.028, 0.065);
      s.lineTo(-0.048, 0.02);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, {
        depth: 0.044,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.005,
        bevelSegments: 2,
      });
      g.rotateX(Math.PI * 0.5);
      g.translate(0, 0.044, 0);
      return g;
    })(),
    heelTurret: (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.036, -0.065);
      s.lineTo(0.036, -0.065);
      s.lineTo(0.040, 0.05);
      s.lineTo(0.022, 0.095);
      s.lineTo(-0.022, 0.095);
      s.lineTo(-0.040, 0.05);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, {
        depth: 0.060,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.005,
        bevelSegments: 2,
      });
      g.rotateX(Math.PI * 0.5);
      g.translate(0, 0.060, 0);
      return g;
    })(),
  };

  const root = new THREE.Group();
  root.name = 'SeamlessSkinnedSkier';

  const slopePivot = new THREE.Group();
  root.add(slopePivot);

  const leanPivot = new THREE.Group();
  slopePivot.add(leanPivot);

  // Twin cambered carving skis + bindings + lower alpine race boots
  const skiLeft = createSkiAssembly(-1, materials, sharedGeos);
  const skiRight = createSkiAssembly(1, materials, sharedGeos);
  skiLeft.position.set(-0.185, 0, 0);
  skiRight.position.set(0.185, 0, 0);
  slopePivot.add(skiLeft, skiRight);

  // ==========================================================================
  // Skeleton Hierarchy (12 Bones for Fluid, Seam-Free Articulation)
  // ==========================================================================
  const pelvisBone = new THREE.Bone(); // 0
  pelvisBone.position.set(0, 0.96, 0.04);

  const spineBone = new THREE.Bone(); // 1
  spineBone.position.set(0, 0.20, 0);
  pelvisBone.add(spineBone);

  const chestBone = new THREE.Bone(); // 2
  chestBone.position.set(0, 0.24, 0);
  spineBone.add(chestBone);

  const neckBone = new THREE.Bone(); // 3
  neckBone.position.set(0, 0.16, -0.01);
  chestBone.add(neckBone);

  const hipLBone = new THREE.Bone(); // 4
  hipLBone.position.set(-0.132, -0.03, 0);
  pelvisBone.add(hipLBone);

  const kneeLBone = new THREE.Bone(); // 5
  kneeLBone.position.set(0, -0.43, 0);
  hipLBone.add(kneeLBone);

  const hipRBone = new THREE.Bone(); // 6
  hipRBone.position.set(0.132, -0.03, 0);
  pelvisBone.add(hipRBone);

  const kneeRBone = new THREE.Bone(); // 7
  kneeRBone.position.set(0, -0.43, 0);
  hipRBone.add(kneeRBone);

  const shoulderLBone = new THREE.Bone(); // 8
  shoulderLBone.position.set(-0.205, 0.065, 0);
  chestBone.add(shoulderLBone);

  const elbowLBone = new THREE.Bone(); // 9
  elbowLBone.position.set(0, -0.275, 0);
  shoulderLBone.add(elbowLBone);

  const shoulderRBone = new THREE.Bone(); // 10
  shoulderRBone.position.set(0.205, 0.065, 0);
  chestBone.add(shoulderRBone);

  const elbowRBone = new THREE.Bone(); // 11
  elbowRBone.position.set(0, -0.275, 0);
  shoulderRBone.add(elbowRBone);

  const bones = [
    pelvisBone,
    spineBone,
    chestBone,
    neckBone,
    hipLBone,
    kneeLBone,
    hipRBone,
    kneeRBone,
    shoulderLBone,
    elbowLBone,
    shoulderRBone,
    elbowRBone,
  ];

  // Attach skeleton root into leanPivot and compute bind pose matrices
  leanPivot.add(pelvisBone);
  leanPivot.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  // ==========================================================================
  // A. Seamless Unified Ski Jacket Torso + Pelvis Skirt + Storm Collar
  //    (Continuous welded geometry across pelvisBone -> spineBone -> chestBone -> neckBone)
  // ==========================================================================
  const torsoRings = [
    // Closed rounded under-hem inside pants so it never shows open hollow undersides
    { cx: 0, cy: 0.79, cz: 0.04, rx: 0.145, rz: 0.112, v: 0.99, b0: 0, b1: 0, w0: 1.0, w1: 0.0 },
    // Tailored ski jacket snow-skirt hem overlapping upper hips smoothly
    { cx: 0, cy: 0.83, cz: 0.045, rx: 0.212, rz: 0.156, v: 0.94, b0: 0, b1: 0, w0: 1.0, w1: 0.0, backIndent: 0.010 },
    { cx: 0, cy: 0.90, cz: 0.046, rx: 0.208, rz: 0.152, v: 0.86, b0: 0, b1: 1, w0: 0.92, w1: 0.08, backIndent: 0.012 },
    { cx: 0, cy: 0.97, cz: 0.044, rx: 0.194, rz: 0.142, v: 0.78, b0: 0, b1: 1, w0: 0.78, w1: 0.22, backIndent: 0.014 },
    // Athletic waist taper
    { cx: 0, cy: 1.04, cz: 0.042, rx: 0.184, rz: 0.135, v: 0.70, b0: 0, b1: 1, w0: 0.50, w1: 0.50, backIndent: 0.016 },
    { cx: 0, cy: 1.12, cz: 0.040, rx: 0.190, rz: 0.138, v: 0.60, b0: 0, b1: 1, w0: 0.18, w1: 0.82, backIndent: 0.016 },
    // Mid ribcage & lat flare
    { cx: 0, cy: 1.20, cz: 0.038, rx: 0.206, rz: 0.146, v: 0.50, b0: 1, b1: 2, w0: 0.75, w1: 0.25, backIndent: 0.015 },
    { cx: 0, cy: 1.28, cz: 0.036, rx: 0.224, rz: 0.154, v: 0.40, b0: 1, b1: 2, w0: 0.40, w1: 0.60, backIndent: 0.013, frontFlat: 0.010 },
    { cx: 0, cy: 1.36, cz: 0.035, rx: 0.242, rz: 0.156, v: 0.30, b0: 1, b1: 2, w0: 0.12, w1: 0.88, backIndent: 0.010, frontFlat: 0.012 },
    // Broad sculpted alpine racer upper back & shoulder yoke (seamless root for arms!)
    { cx: 0, cy: 1.44, cz: 0.034, rx: 0.250, rz: 0.150, v: 0.22, b0: 2, b1: 2, w0: 1.0, w1: 0.0, backIndent: 0.008 },
    { cx: 0, cy: 1.50, cz: 0.033, rx: 0.228, rz: 0.136, v: 0.16, b0: 2, b1: 3, w0: 0.85, w1: 0.15 },
    // Smooth trapezius taper into high windproof alpine collar
    { cx: 0, cy: 1.55, cz: 0.032, rx: 0.155, rz: 0.114, v: 0.10, b0: 2, b1: 3, w0: 0.52, w1: 0.48 },
    { cx: 0, cy: 1.60, cz: 0.030, rx: 0.106, rz: 0.098, v: 0.04, b0: 2, b1: 3, w0: 0.18, w1: 0.82 },
    { cx: 0, cy: 1.64, cz: 0.029, rx: 0.096, rz: 0.092, v: 0.00, b0: 3, b1: 3, w0: 1.0, w1: 0.0 },
  ];

  const torsoGeo = createSkinnedLoftGeometry(torsoRings, 26);
  const torsoSkinnedMesh = new THREE.SkinnedMesh(torsoGeo, materials.suit);
  torsoSkinnedMesh.castShadow = true;
  torsoSkinnedMesh.receiveShadow = true;
  torsoSkinnedMesh.frustumCulled = false;
  torsoSkinnedMesh.bind(skeleton);
  leanPivot.add(torsoSkinnedMesh);

  // ==========================================================================
  // B. Seamless Continuous Skinned Ski Pant Legs (Hip -> Thigh -> Knee -> Boot Cuff)
  //    Zero joint seams or detached knee/hip pieces!
  // ==========================================================================
  function createSkinnedLeg(side) {
    const hipX = side * 0.132;
    const bootX = side * 0.182;
    const cz = 0.04;
    const hipIdx = side < 0 ? 4 : 6;
    const kneeIdx = side < 0 ? 5 : 7;

    // Coordinates in bind pose (smoothly aligns from hip socket down to dead-center over ski boot cuff)
    const rings = [
      { cx: hipX * 0.72, cy: 0.99, cz, rx: 0.118, rz: 0.122, v: 0.00, b0: 0, b1: hipIdx, w0: 0.95, w1: 0.05 },
      { cx: hipX * 0.88, cy: 0.93, cz, rx: 0.114, rz: 0.120, v: 0.07, b0: 0, b1: hipIdx, w0: 0.65, w1: 0.35 },
      { cx: hipX * 0.98, cy: 0.86, cz, rx: 0.106, rz: 0.112, v: 0.15, b0: 0, b1: hipIdx, w0: 0.28, w1: 0.72 },
      // Sculpted upper & mid thigh (athletic quad/hamstring curve)
      { cx: THREE.MathUtils.lerp(hipX, bootX, 0.15), cy: 0.78, cz: cz - 0.004, rx: 0.098, rz: 0.106, v: 0.24, b0: hipIdx, b1: hipIdx, w0: 1.0, w1: 0.0 },
      { cx: THREE.MathUtils.lerp(hipX, bootX, 0.32), cy: 0.69, cz: cz - 0.006, rx: 0.090, rz: 0.098, v: 0.34, b0: hipIdx, b1: hipIdx, w0: 1.0, w1: 0.0 },
      // Smooth multi-ring knee articulation (fluid fabric bend, zero pinching or separation!)
      { cx: THREE.MathUtils.lerp(hipX, bootX, 0.48), cy: 0.60, cz: cz - 0.008, rx: 0.082, rz: 0.090, v: 0.44, b0: hipIdx, b1: kneeIdx, w0: 0.88, w1: 0.12 },
      { cx: THREE.MathUtils.lerp(hipX, bootX, 0.56), cy: 0.54, cz: cz - 0.010, rx: 0.079, rz: 0.086, v: 0.50, b0: hipIdx, b1: kneeIdx, w0: 0.68, w1: 0.32 },
      { cx: THREE.MathUtils.lerp(hipX, bootX, 0.62), cy: 0.50, cz: cz - 0.012, rx: 0.078, rz: 0.085, v: 0.55, b0: hipIdx, b1: kneeIdx, w0: 0.50, w1: 0.50 },
      { cx: THREE.MathUtils.lerp(hipX, bootX, 0.70), cy: 0.45, cz: cz - 0.008, rx: 0.076, rz: 0.083, v: 0.61, b0: hipIdx, b1: kneeIdx, w0: 0.26, w1: 0.74 },
      { cx: THREE.MathUtils.lerp(hipX, bootX, 0.78), cy: 0.39, cz: cz - 0.002, rx: 0.076, rz: 0.082, v: 0.68, b0: hipIdx, b1: kneeIdx, w0: 0.08, w1: 0.92 },
      // Calf & flared snow-gaiter ski-pant cuff draping dead-center over the ski boot top!
      { cx: THREE.MathUtils.lerp(hipX, bootX, 0.88), cy: 0.31, cz: cz + 0.004, rx: 0.080, rz: 0.086, v: 0.78, b0: kneeIdx, b1: kneeIdx, w0: 1.0, w1: 0.0 },
      { cx: THREE.MathUtils.lerp(hipX, bootX, 0.96), cy: 0.22, cz: cz + 0.006, rx: 0.084, rz: 0.092, v: 0.89, b0: kneeIdx, b1: kneeIdx, w0: 1.0, w1: 0.0 },
      { cx: bootX, cy: 0.14, cz: cz + 0.006, rx: 0.088, rz: 0.096, v: 0.97, b0: kneeIdx, b1: kneeIdx, w0: 1.0, w1: 0.0 },
      { cx: bootX, cy: 0.13, cz: cz + 0.006, rx: 0.066, rz: 0.072, v: 1.00, b0: kneeIdx, b1: kneeIdx, w0: 1.0, w1: 0.0 },
    ];

    const geo = createSkinnedLoftGeometry(rings, 20);
    const mesh = new THREE.SkinnedMesh(geo, materials.pants);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.bind(skeleton);
    leanPivot.add(mesh);
    return mesh;
  }

  const legLSkinnedMesh = createSkinnedLeg(-1);
  const legRSkinnedMesh = createSkinnedLeg(1);

  // ==========================================================================
  // C. Seamless Continuous Skinned Jacket Sleeves (Shoulder -> Bicep -> Elbow -> Wrist)
  //    Zero floating ball caps or disconnected elbow joints!
  // ==========================================================================
  function createSkinnedArm(side) {
    const shX = side * 0.205;
    const shY = 1.465; // pelvis(0.96) + spine(0.20) + chest(0.24) + shoulder(0.065)
    const shZ = 0.04;
    const shIdx = side < 0 ? 8 : 10;
    const elIdx = side < 0 ? 9 : 11;

    const rings = [
      // Root embedded cleanly inside chest shoulder yoke (100% chestBone -> smooth blend to shoulderBone)
      { cx: shX * 0.72, cy: shY + 0.025, cz: shZ, rx: 0.078, rz: 0.088, v: 0.00, b0: 2, b1: shIdx, w0: 0.95, w1: 0.05 },
      { cx: shX * 0.90, cy: shY + 0.015, cz: shZ, rx: 0.076, rz: 0.084, v: 0.06, b0: 2, b1: shIdx, w0: 0.65, w1: 0.35 },
      { cx: shX * 1.03, cy: shY - 0.020, cz: shZ, rx: 0.070, rz: 0.076, v: 0.14, b0: 2, b1: shIdx, w0: 0.26, w1: 0.74 },
      // Contoured bicep / upper sleeve
      { cx: shX * 1.05, cy: shY - 0.095, cz: shZ, rx: 0.064, rz: 0.068, v: 0.26, b0: shIdx, b1: shIdx, w0: 1.0, w1: 0.0 },
      { cx: shX * 1.04, cy: shY - 0.180, cz: shZ, rx: 0.059, rz: 0.062, v: 0.38, b0: shIdx, b1: shIdx, w0: 1.0, w1: 0.0 },
      // Smooth multi-ring elbow bend (zero crease separation)
      { cx: shX * 1.03, cy: shY - 0.235, cz: shZ, rx: 0.056, rz: 0.058, v: 0.47, b0: shIdx, b1: elIdx, w0: 0.80, w1: 0.20 },
      { cx: shX * 1.03, cy: shY - 0.275, cz: shZ, rx: 0.055, rz: 0.057, v: 0.54, b0: shIdx, b1: elIdx, w0: 0.50, w1: 0.50 },
      { cx: shX * 1.03, cy: shY - 0.315, cz: shZ, rx: 0.053, rz: 0.055, v: 0.61, b0: shIdx, b1: elIdx, w0: 0.20, w1: 0.80 },
      // Forearm tapering seamlessly into ski glove gauntlet cuff
      { cx: shX * 1.02, cy: shY - 0.390, cz: shZ, rx: 0.050, rz: 0.052, v: 0.74, b0: elIdx, b1: elIdx, w0: 1.0, w1: 0.0 },
      { cx: shX * 1.01, cy: shY - 0.470, cz: shZ, rx: 0.047, rz: 0.049, v: 0.88, b0: elIdx, b1: elIdx, w0: 1.0, w1: 0.0 },
      { cx: shX * 1.00, cy: shY - 0.535, cz: shZ, rx: 0.044, rz: 0.046, v: 1.00, b0: elIdx, b1: elIdx, w0: 1.0, w1: 0.0 },
    ];

    const geo = createSkinnedLoftGeometry(rings, 18);
    const mesh = new THREE.SkinnedMesh(geo, materials.sleeve);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.bind(skeleton);
    leanPivot.add(mesh);
    return mesh;
  }

  const armLSkinnedMesh = createSkinnedArm(-1);
  const armRSkinnedMesh = createSkinnedArm(1);

  // ==========================================================================
  // D. Rigid Pro Gear Mounted Directly to Skeleton Bones (Helmet, Gloves, Poles)
  // ==========================================================================
  const headPivot = new THREE.Group();
  neckBone.add(headPivot);

  // Knit thermal balaclava bridging smoothly inside the storm collar & helmet base
  const gaiterGeo = createSculptedLathe(
    [
      [0.088, -0.04],
      [0.080, 0.02],
      [0.082, 0.07],
      [0.102, 0.12],
      [0.112, 0.155],
    ],
    18,
    0.94,
    1.04,
  );
  const gaiter = new THREE.Mesh(gaiterGeo, materials.gaiter);
  gaiter.castShadow = true;
  gaiter.receiveShadow = true;
  headPivot.add(gaiter);

  // Sleek FIS aerodynamic racing helmet shell
  const helmetGeo = createSculptedLathe(
    [
      [0.106, 0.068],
      [0.144, 0.098],
      [0.154, 0.152],
      [0.149, 0.210],
      [0.124, 0.264],
      [0.070, 0.296],
      [0.005, 0.305],
    ],
    24,
    0.96,
    1.12,
  );
  const helmet = new THREE.Mesh(helmetGeo, materials.helmet);
  helmet.position.set(0, 0, 0.014);
  helmet.castShadow = true;
  helmet.receiveShadow = true;
  headPivot.add(helmet);

  // Subtle crimson/gold aero racing stripe along crown
  const aeroCrestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.246, -0.138),
    new THREE.Vector3(0, 0.306, -0.018),
    new THREE.Vector3(0, 0.276, 0.122),
    new THREE.Vector3(0, 0.184, 0.182),
  ]);
  const aeroCrest = new THREE.Mesh(
    new THREE.TubeGeometry(aeroCrestCurve, 16, 0.013, 8, false),
    materials.accent,
  );
  headPivot.add(aeroCrest);

  // Wrap-around curved iridescent toric ski goggles
  const goggleLensGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.146, 0.122),
      new THREE.Vector2(0.156, 0.152),
      new THREE.Vector2(0.154, 0.184),
      new THREE.Vector2(0.144, 0.204),
    ],
    22,
    Math.PI * 0.65,
    Math.PI * 0.70,
  );
  const goggleLens = new THREE.Mesh(goggleLensGeo, materials.goggles);
  goggleLens.position.set(0, 0, -0.015);
  headPivot.add(goggleLens);

  const goggleFrameGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.142, 0.114),
      new THREE.Vector2(0.151, 0.158),
      new THREE.Vector2(0.141, 0.212),
    ],
    22,
    Math.PI * 0.63,
    Math.PI * 0.74,
  );
  const goggleFrame = new THREE.Mesh(goggleFrameGeo, materials.bindingDark);
  goggleFrame.position.set(0, 0, -0.012);
  headPivot.add(goggleFrame);

  const strapLoopPts = [];
  for (let i = 0; i <= 20; i += 1) {
    const a = (i / 20) * Math.PI * 2;
    strapLoopPts.push(new THREE.Vector3(Math.sin(a) * 0.148, 0.162 + Math.cos(a) * 0.009, Math.cos(a) * 0.170 + 0.014));
  }
  const goggleStrap = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapLoopPts, true), 28, 0.014, 6, true),
    materials.bindingDark,
  );
  headPivot.add(goggleStrap);

  // Contoured Insulated Racing Ski Gloves + Bent World Cup Downhill Poles
  const gloveGeo = createSculptedLathe(
    [
      [0.012, -0.088],
      [0.038, -0.068],
      [0.044, -0.020],
      [0.046, 0.028],
      [0.052, 0.068], // Gauntlet cuff gripping smoothly over sleeve wrist
      [0.046, 0.082],
    ],
    14,
    0.88,
    1.12,
  );

  function mountHandAndPole(side, elbowBone) {
    const hand = new THREE.Group();
    hand.position.set(0, -0.260, 0);
    elbowBone.add(hand);

    const glove = new THREE.Mesh(gloveGeo, materials.glove);
    glove.castShadow = true;
    glove.receiveShadow = true;
    hand.add(glove);

    const pole = createBentRacingPole(side, materials);
    hand.add(pole);

    return { hand, pole };
  }

  const handL = mountHandAndPole(-1, elbowLBone);
  const handR = mountHandAndPole(1, elbowRBone);

  const proceduralBodyNodes = [
    torsoSkinnedMesh,
    legLSkinnedMesh,
    legRSkinnedMesh,
    armLSkinnedMesh,
    armRSkinnedMesh,
    headPivot,
    handL.hand,
    handR.hand,
  ];
  const proceduralSkiLeftChildren = [...skiLeft.children];
  const proceduralSkiRightChildren = [...skiRight.children];

  let glbRig = null;
  let glbDisposed = false;
  let onGlbLoadedCallback = null;
  let activeJacketColorId = DEFAULT_JACKET_COLOR_ID;

  function applyProceduralJacketTint(hex) {
    if (materials.jacket) materials.jacket.color.set(hex);
    if (materials.sleeve) materials.sleeve.color.set(hex);
  }

  function setJacketColor(colorIdOrHex) {
    const entry = getJacketColorEntry(colorIdOrHex);
    activeJacketColorId = entry.id;
    applyProceduralJacketTint(entry.hex);
    if (glbRig?.setJacketColor) {
      glbRig.setJacketColor(entry.hex);
    }
    return entry;
  }

  loadRealisticSkierGLBAssembly(sunDirection, getJacketColorEntry(activeJacketColorId).hex)
    .then((built) => {
      if (glbDisposed) {
        built.dispose();
        return;
      }

      glbRig = built;
      glbRig.setJacketColor(getJacketColorEntry(activeJacketColorId).hex);

      // Hide procedural fallback body & skis and mount realistic GLB skier + gear
      for (const node of proceduralBodyNodes) node.visible = false;
      for (const c of proceduralSkiLeftChildren) c.visible = false;
      for (const c of proceduralSkiRightChildren) c.visible = false;

      // Narrow stance slightly so Rocketbox ankles drop squarely inside the alpine ski boot cuffs
      skiLeft.position.x = -0.145;
      skiRight.position.x = 0.145;

      leanPivot.add(built.bodyHolder);
      skiLeft.add(built.leftSkiGroup);
      skiRight.add(built.rightSkiGroup);

      if (onGlbLoadedCallback) onGlbLoadedCallback();
    })
    .catch((err) => {
      console.warn('GLB skier assembly load failed; keeping procedural skier fallback:', err);
    });

  function dispose() {
    glbDisposed = true;
    glbRig?.dispose();
    root.traverse((node) => {
      if (node.isMesh) node.geometry?.dispose();
    });
    skeleton.dispose();
    Object.values(sharedGeos).forEach((g) => g.dispose());
    Object.values(materials).forEach((m) => m.dispose());
  }

  return {
    root,
    slopePivot,
    leanPivot,
    pelvisBone,
    spineBone,
    chestBone,
    neckBone,
    hipLBone,
    kneeLBone,
    hipRBone,
    kneeRBone,
    shoulderLBone,
    elbowLBone,
    shoulderRBone,
    elbowRBone,
    headPivot,
    poleL: handL.pole,
    poleR: handR.pole,
    skiLeft,
    skiRight,
    skinnedMeshes: [torsoSkinnedMesh, legLSkinnedMesh, legRSkinnedMesh, armLSkinnedMesh, armRSkinnedMesh],
    getGlbRig: () => glbRig,
    setJacketColor,
    getJacketColor: () => activeJacketColorId,
    setOnGlbLoaded: (cb) => {
      onGlbLoadedCallback = cb;
      if (glbRig && cb) cb();
    },
    dispose,
  };
}

// ============================================================================
// 2b. Realistic PBR Jacket Color Customization (14 Alpine Shell Colors)
//     & Realistic GLB Skier + Alpine Equipment Loader (80-Bone Bip01 Rig)
// ============================================================================

export const DEFAULT_JACKET_COLOR_ID = 'deep-red';

export const JACKET_COLORS = Object.freeze([
  Object.freeze({ id: 'forest-green', name: 'Forest Green', hex: '#1f5c35' }),
  Object.freeze({ id: 'deep-red', name: 'Deep Red', hex: '#a11d26' }),
  Object.freeze({ id: 'baby-pink', name: 'Baby Pink', hex: '#f4b5c8' }),
  Object.freeze({ id: 'mint-green', name: 'Mint Green', hex: '#86e0b5' }),
  Object.freeze({ id: 'hot-pink', name: 'Hot Pink', hex: '#ea2c8b' }),
  Object.freeze({ id: 'lemon-yellow', name: 'Lemon Yellow', hex: '#f4df4c' }),
  Object.freeze({ id: 'sky-blue', name: 'Sky Blue', hex: '#59b8f5' }),
  Object.freeze({ id: 'baby-blue', name: 'Baby Blue', hex: '#a7d8f7' }),
  Object.freeze({ id: 'dark-brown', name: 'Dark Brown', hex: '#4d301d' }),
  Object.freeze({ id: 'black', name: 'Black', hex: '#1d2129' }),
  Object.freeze({ id: 'beige', name: 'Beige', hex: '#d8c6a8' }),
  Object.freeze({ id: 'light-orange', name: 'Light Orange', hex: '#f69d42' }),
  Object.freeze({ id: 'dark-orange', name: 'Dark Orange', hex: '#cc4e12' }),
  Object.freeze({ id: 'lily-purple', name: 'Lily Purple', hex: '#9f73d6' }),
]);

export function getJacketColorEntry(idOrHex) {
  if (typeof idOrHex === 'string') {
    const clean = idOrHex.trim().toLowerCase();
    const byId = JACKET_COLORS.find((c) => c.id === clean);
    if (byId) return byId;
    const byHex = JACKET_COLORS.find((c) => c.hex.toLowerCase() === clean);
    if (byHex) return byHex;
    if (/^#[0-9a-f]{6}$/i.test(clean)) {
      return { id: 'custom', name: 'Custom', hex: clean };
    }
  }
  return JACKET_COLORS.find((c) => c.id === DEFAULT_JACKET_COLOR_ID) || JACKET_COLORS[1];
}

/**
 * Injects a luminance-preserving PBR fabric recolor shader onto the Rocketbox
 * `m024_body` material. Recolors ONLY the crimson winter shell jacket pixels
 * while leaving silver zippers, white/grey sleeve stripes, black ski pants,
 * skin/hands, normal maps, roughness maps, and fabric fold shadows 100% intact!
 */
export function applyRealisticJacketRecolor(material, colorUniform) {
  if (!material) return;
  material.customProgramCacheKey = () => 'rocketbox-pbr-jacket-recolor-v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uJacketColor = colorUniform;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uJacketColor;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Mask ONLY the red shell jacket fabric (excludes neutral zippers, stripes, black pants & warm-peach hands)
        float jRedDom = diffuseColor.r - max(diffuseColor.g, diffuseColor.b);
        float jSkinRatio = (diffuseColor.g - diffuseColor.b) / max(diffuseColor.r - diffuseColor.b, 0.0001);
        float jNotSkin = 1.0 - smoothstep(0.18, 0.42, jSkinRatio);
        float jMask = smoothstep(0.025, 0.115, jRedDom) * jNotSkin;

        // Preserve original Rocketbox fabric fold shading, seam AO & specular texture depth
        float jRawFold = clamp(diffuseColor.r / 0.165, 0.15, 1.95);
        float jFoldShade = mix(pow(jRawFold, 0.72), jRawFold, 0.48);
        float jTargetLuma = dot(uJacketColor, vec3(0.2126, 0.7152, 0.0722));
        float jToneComp = mix(1.12, 0.92, smoothstep(0.04, 0.65, jTargetLuma));

        vec3 jRecolored = uJacketColor * jFoldShade * jToneComp;
        diffuseColor.rgb = mix(diffuseColor.rgb, jRecolored, jMask);`,
      );
  };
  material.needsUpdate = true;
}

const SKIER_GLB_URLS = {
  human: './assets/models/skier_human_red.glb',
  skis: './assets/models/skis_carving.glb',
  boots: './assets/models/ski_boots.glb',
  helmet: './assets/models/ski_helmet_white.glb',
  goggles: './assets/models/ski_goggles.glb',
  poles: './assets/models/ski_poles.glb',
};

function extractMeshHalfByX(sourceMesh, keepPositiveX, xThreshold = 0.0) {
  const srcGeo = sourceMesh.geometry;
  const posAttr = srcGeo.attributes.position;
  const normAttr = srcGeo.attributes.normal;
  const uvAttr = srcGeo.attributes.uv;
  const index = srcGeo.index;

  const triCount = index ? index.count / 3 : posAttr.count / 3;
  const positions = [];
  const normals = [];
  const uvs = [];

  for (let t = 0; t < triCount; t += 1) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

    const x0 = posAttr.getX(i0);
    const x1 = posAttr.getX(i1);
    const x2 = posAttr.getX(i2);

    const keep = keepPositiveX
      ? x0 > xThreshold && x1 > xThreshold && x2 > xThreshold
      : x0 < -xThreshold && x1 < -xThreshold && x2 < -xThreshold;
    if (!keep) continue;

    for (const idx of [i0, i1, i2]) {
      positions.push(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
      if (normAttr) normals.push(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx));
      if (uvAttr) uvs.push(uvAttr.getX(idx), uvAttr.getY(idx));
    }
  }

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length > 0) outGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  if (uvs.length > 0) outGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

  outGeo.computeBoundingBox();
  if (outGeo.boundingBox) {
    const cx = (outGeo.boundingBox.min.x + outGeo.boundingBox.max.x) * 0.5;
    outGeo.translate(-cx, 0, 0);
  }
  outGeo.computeBoundingBox();
  outGeo.computeBoundingSphere();

  const mat = sourceMesh.material ? sourceMesh.material.clone() : new THREE.MeshStandardMaterial();
  return new THREE.Mesh(outGeo, mat);
}

function findFirstMesh(root) {
  let found = null;
  root.traverse((obj) => {
    if (!found && obj.isMesh && obj.geometry) found = obj;
  });
  return found;
}

export async function loadRealisticSkierGLBAssembly(
  sunDirection,
  initialJacketHex = getJacketColorEntry(DEFAULT_JACKET_COLOR_ID).hex,
) {
  const loader = new GLTFLoader();
  const [humanGltf, skisGltf, bootsGltf, helmetGltf, gogglesGltf, polesGltf] = await Promise.all([
    loader.loadAsync(SKIER_GLB_URLS.human),
    loader.loadAsync(SKIER_GLB_URLS.skis),
    loader.loadAsync(SKIER_GLB_URLS.boots),
    loader.loadAsync(SKIER_GLB_URLS.helmet),
    loader.loadAsync(SKIER_GLB_URLS.goggles),
    loader.loadAsync(SKIER_GLB_URLS.poles),
  ]);

  const humanRoot = humanGltf.scene;
  humanRoot.updateMatrixWorld(true);

  const disposableGeos = [];
  const disposableMats = [];
  const jacketColorUniform = { value: new THREE.Color(initialJacketHex) };

  // Configure realistic PBR shadows, alpine lighting & fabric-preserving jacket recolor on Rocketbox human
  humanRoot.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = mats.map((m) => {
        if (!m) return m;
        const cloned = m.clone();
        cloned.envMapIntensity = 0.72;
        if (cloned.roughness !== undefined) {
          cloned.roughness = THREE.MathUtils.clamp(cloned.roughness, 0.35, 0.85);
        }
        if ((cloned.name || '').toLowerCase().includes('body')) {
          applyRealisticJacketRecolor(cloned, jacketColorUniform);
        } else {
          cloned.needsUpdate = true;
        }
        disposableMats.push(cloned);
        return cloned;
      });
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
    }
  });

  // Index all skeleton bones by normalized name (Three.js GLTFLoader strips/replaces spaces in Bip01 names)
  const normKey = (s) => s.replace(/[\s_.-]+/g, '').toLowerCase();
  const rawBoneLookup = new Map();
  humanRoot.traverse((obj) => {
    if (obj.isBone || obj.name) {
      const k = normKey(obj.name);
      if (k && !rawBoneLookup.has(k)) rawBoneLookup.set(k, obj);
    }
  });

  // Snapshot rest transforms for every controlled Bip01 bone in character space (+X Left, +Y Up, +Z Forward)
  const boneNames = [
    'Bip01 Pelvis',
    'Bip01 Spine',
    'Bip01 Spine1',
    'Bip01 Spine2',
    'Bip01 Neck',
    'Bip01 Head',
    'Bip01 L Thigh',
    'Bip01 L Calf',
    'Bip01 L Foot',
    'Bip01 R Thigh',
    'Bip01 R Calf',
    'Bip01 R Foot',
    'Bip01 L Clavicle',
    'Bip01 L UpperArm',
    'Bip01 L Forearm',
    'Bip01 L Hand',
    'Bip01 R Clavicle',
    'Bip01 R UpperArm',
    'Bip01 R Forearm',
    'Bip01 R Hand',
  ];

  const bones = {};
  for (const name of boneNames) {
    const b = humanRoot.getObjectByName(name) || rawBoneLookup.get(normKey(name));
    if (!b) continue;
    const restWorldQ = b.getWorldQuaternion(new THREE.Quaternion());
    bones[name] = {
      bone: b,
      restLocalQ: b.quaternion.clone(),
      restWorldQ,
      invRestWorldQ: restWorldQ.clone().invert(),
    };
  }

  // Reusable math temporaries for zero-allocation per-frame bone posing
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const tmpDeltaCharQ = new THREE.Quaternion();
  const tmpDeltaLocalQ = new THREE.Quaternion();

  function poseBoneCharSpace(key, pitchX, yawY = 0, rollZ = 0) {
    const rec = bones[key];
    if (!rec) return;
    tmpEuler.set(pitchX, yawY, rollZ, 'YXZ');
    tmpDeltaCharQ.setFromEuler(tmpEuler);
    tmpDeltaLocalQ.copy(rec.invRestWorldQ).multiply(tmpDeltaCharQ).multiply(rec.restWorldQ);
    rec.bone.quaternion.copy(rec.restLocalQ).multiply(tmpDeltaLocalQ);
  }

  // --- Mount Realistic Helmet + Goggles onto Bip01 Head (aligned cleanly to character space) ---
  const headRec = bones['Bip01 Head'];
  if (headRec) {
    const headAnchor = new THREE.Group();
    headAnchor.name = 'HeadGearAnchor';
    headAnchor.quaternion.copy(headRec.invRestWorldQ);
    headRec.bone.add(headAnchor);

    const helmetSrc = findFirstMesh(helmetGltf.scene);
    if (helmetSrc) {
      const helmetMesh = new THREE.Mesh(helmetSrc.geometry.clone(), helmetSrc.material.clone());
      helmetMesh.castShadow = true;
      helmetMesh.receiveShadow = true;
      helmetMesh.material.roughness = 0.24;
      helmetMesh.material.metalness = 0.08;
      helmetMesh.material.envMapIntensity = 1.15;
      helmetMesh.scale.setScalar(0.175);
      helmetMesh.position.set(0, 0.072, 0.002);
      headAnchor.add(helmetMesh);
      disposableGeos.push(helmetMesh.geometry);
      disposableMats.push(helmetMesh.material);
    }

    const gogglesSrc = findFirstMesh(gogglesGltf.scene);
    if (gogglesSrc) {
      const gogglesMesh = new THREE.Mesh(gogglesSrc.geometry.clone(), gogglesSrc.material.clone());
      gogglesMesh.castShadow = true;
      gogglesMesh.receiveShadow = true;
      gogglesMesh.material.roughness = 0.14;
      gogglesMesh.material.metalness = 0.25;
      gogglesMesh.material.envMapIntensity = 1.35;
      gogglesMesh.scale.setScalar(0.130);
      gogglesMesh.position.set(0, 0.112, 0.014);
      headAnchor.add(gogglesMesh);
      disposableGeos.push(gogglesMesh.geometry);
      disposableMats.push(gogglesMesh.material);
    }
  }

  // --- Extract Clean Single Ski Pole & Mount in Left/Right Hands ---
  let polePivotL = null;
  let polePivotR = null;
  const polesSrc = findFirstMesh(polesGltf.scene);
  if (polesSrc) {
    const singlePole = extractMeshHalfByX(polesSrc, true, 0.10);
    // Shift origin to grip center near top of shaft (+0.78) so hand wraps cleanly around grip
    singlePole.geometry.translate(0, -0.78, 0);
    singlePole.geometry.computeBoundingBox();
    singlePole.geometry.computeBoundingSphere();
    singlePole.material.roughness = 0.36;
    singlePole.material.metalness = 0.45;
    singlePole.material.envMapIntensity = 0.9;
    disposableGeos.push(singlePole.geometry);
    disposableMats.push(singlePole.material);

    function attachPoleToHand(handKey, sideSign) {
      const rec = bones[handKey];
      if (!rec) return null;
      const handAnchor = new THREE.Group();
      handAnchor.quaternion.copy(rec.invRestWorldQ);
      rec.bone.add(handAnchor);

      const pivot = new THREE.Group();
      pivot.rotation.order = 'YXZ';
      pivot.position.set(sideSign * 0.014, -0.020, 0.032);
      handAnchor.add(pivot);

      const poleMesh = new THREE.Mesh(singlePole.geometry, singlePole.material);
      poleMesh.castShadow = true;
      poleMesh.receiveShadow = true;
      poleMesh.scale.setScalar(0.60);
      pivot.add(poleMesh);
      return pivot;
    }

    polePivotL = attachPoleToHand('Bip01 L Hand', 1);
    polePivotR = attachPoleToHand('Bip01 R Hand', -1);
  }

  // --- Split Carving Skis Pair into Independent Left & Right Skis + Alpine Ski Boots ---
  const leftSkiGroup = new THREE.Group();
  leftSkiGroup.name = 'GLBLeftSkiAssembly';
  const rightSkiGroup = new THREE.Group();
  rightSkiGroup.name = 'GLBRightSkiAssembly';

  const skisSrc = findFirstMesh(skisGltf.scene);
  if (skisSrc) {
    const leftSkiMesh = extractMeshHalfByX(skisSrc, false, 0.0);
    const rightSkiMesh = extractMeshHalfByX(skisSrc, true, 0.0);

    for (const [mesh, targetGroup] of [
      [leftSkiMesh, leftSkiGroup],
      [rightSkiMesh, rightSkiGroup],
    ]) {
      // Lay upright ski flat along -Z (tip forward, bindings up along +Y)
      mesh.geometry.rotateX(-Math.PI * 0.5);
      mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox) {
        mesh.geometry.translate(0, -mesh.geometry.boundingBox.min.y, 0);
      }
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();

      mesh.material.roughness = 0.28;
      mesh.material.metalness = 0.22;
      mesh.material.envMapIntensity = 1.1;
      mesh.scale.set(0.74, 0.90, 0.96);
      mesh.position.set(0, 0.008, -0.05);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      targetGroup.add(mesh);
      disposableGeos.push(mesh.geometry);
      disposableMats.push(mesh.material);
    }
  }

  const bootSrc = findFirstMesh(bootsGltf.scene);
  if (bootSrc) {
    const bootGeo = bootSrc.geometry.clone();
    bootGeo.rotateY(Math.PI); // Toe forward along -Z
    bootGeo.computeBoundingBox();
    if (bootGeo.boundingBox) {
      bootGeo.translate(0, -bootGeo.boundingBox.min.y, 0);
    }
    bootGeo.computeBoundingBox();
    bootGeo.computeBoundingSphere();

    const bootMat = bootSrc.material.clone();
    bootMat.roughness = 0.34;
    bootMat.metalness = 0.08;
    bootMat.envMapIntensity = 0.9;
    disposableGeos.push(bootGeo);
    disposableMats.push(bootMat);

    for (const targetGroup of [leftSkiGroup, rightSkiGroup]) {
      const bootMesh = new THREE.Mesh(bootGeo, bootMat);
      bootMesh.scale.setScalar(0.185);
      bootMesh.position.set(0, 0.036, 0.02);
      bootMesh.castShadow = true;
      bootMesh.receiveShadow = true;
      targetGroup.add(bootMesh);
    }
  }

  // Rotate Rocketbox human 180 deg around Y so +Z character forward aligns with -Z downhill slope
  const bodyHolder = new THREE.Group();
  bodyHolder.name = 'GLBRocketboxSkierBody';
  bodyHolder.rotation.y = Math.PI;
  bodyHolder.position.set(0, 0.045, 0.02);
  bodyHolder.add(humanRoot);

  const THIGH_LEN = 0.398;
  const SHIN_LEN = 0.395;
  const FULL_LEG = THIGH_LEN + SHIN_LEN;

  /**
   * Drives the 80-bone Rocketbox skeleton cleanly in character space with authentic
   * alpine skiing biomechanics:
   * - Start push-off: rhythmic double-pole plant & drive out of the start gate
   * - Carving/cruising: quiet hands forward in front of hips, poles compact & parallel
   *   to shins with subtle wrist-driven inside pole-touch at turn initiation
   * - High-speed downhill tuck: elbows hugging ribs/knees, hands close in front of
   *   chin, poles tucked straight back tightly under armpits parallel to slope
   */
  function updatePose({
    bendL,
    bendR,
    tuckAmount,
    carveAngle,
    steerInput,
    brakeInput,
    landingCompression,
    bumpCompression,
    airExtend,
    grounded,
    startPushPhase = 0,
    startPushWeight = 0,
    poleTouchL = 0,
    poleTouchR = 0,
  }) {
    const kneeBendL = THREE.MathUtils.clamp(0.42 + bendL * 0.92, 0.20, 1.48);
    const kneeBendR = THREE.MathUtils.clamp(0.42 + bendR * 0.92, 0.20, 1.48);

    // Symmetric two-bone crouch keeps ankles stationary in Z directly inside the ski boot cuffs
    const thighFwdL = kneeBendL * 0.50;
    const thighFwdR = kneeBendR * 0.50;

    const spanL = THIGH_LEN * Math.cos(thighFwdL) + SHIN_LEN * Math.cos(kneeBendL - thighFwdL);
    const spanR = THIGH_LEN * Math.cos(thighFwdR) + SHIN_LEN * Math.cos(kneeBendR - thighFwdR);
    const legDrop = FULL_LEG - Math.min(spanL, spanR);

    bodyHolder.position.set(0, 0.045 - legDrop + airExtend * 0.06, 0.02);

    // Subtle leg stance width splay to drop calves straight into ski boots at x = ±0.145
    poseBoneCharSpace('Bip01 L Thigh', -thighFwdL, 0, -0.055);
    poseBoneCharSpace('Bip01 L Calf', kneeBendL, 0, 0.045);
    poseBoneCharSpace('Bip01 L Foot', -(kneeBendL - thighFwdL), 0, 0);

    poseBoneCharSpace('Bip01 R Thigh', -thighFwdR, 0, 0.055);
    poseBoneCharSpace('Bip01 R Calf', kneeBendR, 0, -0.045);
    poseBoneCharSpace('Bip01 R Foot', -(kneeBendR - thighFwdR), 0, 0);

    // Start double-pole torso pump during opening acceleration out of the start gate
    const pushDrive = Math.sin(startPushPhase); // +1 = reach forward, -1 = push back through
    const pushTorsoPump = startPushWeight * Math.max(0, -pushDrive) * 0.20;

    // Smooth 3-segment alpine torso forward aero tuck & carve counter-rotation
    const totalTorsoFwd =
      0.34 +
      tuckAmount * 0.74 +
      pushTorsoPump +
      landingCompression * 0.20 +
      bumpCompression * 0.08 -
      brakeInput * 0.14 -
      airExtend * 0.16;

    const counterYaw = carveAngle * 0.12;
    const counterRoll = -carveAngle * 0.08 * (grounded ? 1 : 0.15);

    poseBoneCharSpace('Bip01 Spine', totalTorsoFwd * 0.32, counterYaw * 0.35, counterRoll * 0.35);
    poseBoneCharSpace('Bip01 Spine1', totalTorsoFwd * 0.34, counterYaw * 0.35, counterRoll * 0.35);
    poseBoneCharSpace('Bip01 Spine2', totalTorsoFwd * 0.34, counterYaw * 0.30, counterRoll * 0.30);

    // Keep head & goggles tracking cleanly down the fall line
    const headLift = -(totalTorsoFwd * 0.76 + 0.04);
    const gazeYaw = steerInput * 0.20;
    poseBoneCharSpace('Bip01 Neck', headLift * 0.45, gazeYaw * 0.45, 0);
    poseBoneCharSpace('Bip01 Head', headLift * 0.55, gazeYaw * 0.55, 0);

    // Authentic alpine upper-body & arm posture:
    // - Carving/cruising: elbows compact & forward, hands quiet in front of hips
    // - Speed tuck: elbows pinned tight against ribs/knees, fists close in front of chin
    // - Start push-off: synchronized reach-forward and push-back stroke
    const pushArmDelta = startPushWeight * pushDrive * 0.48;
    const pushElbowDelta = startPushWeight * (-pushDrive * 0.28);

    const armSpread =
      Math.abs(carveAngle) * 0.16 + brakeInput * 0.14 + airExtend * 0.26 - tuckAmount * 0.16;
    const adductBase = THREE.MathUtils.clamp(0.68 - armSpread, 0.36, 0.86);

    const armFwdBase = 0.52 + tuckAmount * 0.54 + pushArmDelta - airExtend * 0.10;
    const armFwdL = armFwdBase + carveAngle * 0.06 + poleTouchL * 0.16;
    const armFwdR = armFwdBase - carveAngle * 0.06 + poleTouchR * 0.16;

    const shoulderYawIn = 0.10 + tuckAmount * 0.22;
    poseBoneCharSpace('Bip01 L Clavicle', 0.06 + tuckAmount * 0.05, 0, -0.06);
    poseBoneCharSpace('Bip01 R Clavicle', 0.06 + tuckAmount * 0.05, 0, 0.06);

    poseBoneCharSpace('Bip01 L UpperArm', -armFwdL, -shoulderYawIn, -adductBase);
    poseBoneCharSpace('Bip01 R UpperArm', -armFwdR, shoulderYawIn, adductBase);

    const elbowBase = THREE.MathUtils.clamp(
      0.86 + tuckAmount * 0.72 + pushElbowDelta - airExtend * 0.24,
      0.32,
      1.68,
    );
    const elbowL = elbowBase - poleTouchL * 0.14;
    const elbowR = elbowBase - poleTouchR * 0.14;

    // Bring forearms inward in front of hips (carving) and close together near chin (speed tuck)
    const forearmYawIn = 0.24 + tuckAmount * 0.26 - airExtend * 0.08;
    poseBoneCharSpace('Bip01 L Forearm', -elbowL, -forearmYawIn, 0.12);
    poseBoneCharSpace('Bip01 R Forearm', -elbowR, forearmYawIn, -0.12);

    // Exact character-space ski pole alignment:
    // Net X pitch inherited by handAnchor is (totalTorsoFwd - armFwd - elbow).
    // Adding (targetTrailAngle - handNetPitchX) places pole shafts at the exact authentic angle:
    //   ~0.58 rad (33°) down-back parallel to shins when carving
    //   ~1.44 rad (82°) tucked tightly horizontal straight back under armpits in downhill aero tuck
    //   sweeping from -0.18 rad (planted) to +1.05 rad (push-through) during start double-pole!
    const pushPoleTrail = startPushWeight * (-pushDrive * 0.58 + 0.12);
    const baseTrailAngle = THREE.MathUtils.lerp(0.60, 1.44, tuckAmount) + pushPoleTrail - airExtend * 0.12;

    const trailAngleL = baseTrailAngle - poleTouchL * 0.52;
    const trailAngleR = baseTrailAngle - poleTouchR * 0.52;

    const polePitchL = trailAngleL + armFwdL + elbowL - totalTorsoFwd;
    const polePitchR = trailAngleR + armFwdR + elbowR - totalTorsoFwd;

    // Counter-rotate forearm inward yaw so tucked poles run straight back closely along the flanks (zero wide wing splay!)
    const poleCounterYaw = (shoulderYawIn + forearmYawIn) * 0.82;
    const subtleSplay = THREE.MathUtils.lerp(0.08, 0.04, tuckAmount);

    if (polePivotL) polePivotL.rotation.set(polePitchL, poleCounterYaw, subtleSplay);
    if (polePivotR) polePivotR.rotation.set(polePitchR, -poleCounterYaw, -subtleSplay);
  }

  function dispose() {
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
    humanRoot.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      }
    });
  }

  function setJacketColor(hex) {
    jacketColorUniform.value.set(hex);
  }

  return {
    bodyHolder,
    leftSkiGroup,
    rightSkiGroup,
    updatePose,
    setJacketColor,
    dispose,
  };
}

// ============================================================================
// 3. AAA Photorealistic Carved Dual Ski Tracks
//    (Sun-Lit Sculpted Snow Trench + Asymmetric Displaced Powder Berms)
// ============================================================================

function createSkiTrailShaderMaterial(sunDirection) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: sunDirection.clone().normalize() },
      uFogColor: { value: new THREE.Color(0xc2d8ef) },
      uFogDensity: { value: 0.00225 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSurfNormal;
      attribute vec3 aTrackRight;
      attribute vec4 aTrackMeta; // x: crossV (0..1), y: distM, z: intensity/alpha, w: carveAsym (-1..+1)

      varying vec3 vWorldPos;
      varying vec3 vSurfNormal;
      varying vec3 vTrackRight;
      varying vec4 vMeta;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vSurfNormal = normalize(mat3(modelMatrix) * aSurfNormal);
        vTrackRight = normalize(mat3(modelMatrix) * aTrackRight);
        vMeta = aTrackMeta;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying vec3 vSurfNormal;
      varying vec3 vTrackRight;
      varying vec4 vMeta;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.53);
        return fract(p.x * p.y);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        float v = vMeta.x;        // 0 = outer left berm edge .. 0.5 = trench center .. 1 = outer right berm edge
        float distM = vMeta.y;    // distance traveled along ski track in meters
        float fadeAlpha = vMeta.z;
        float carveAsym = vMeta.w; // signed carve load (-1..+1)

        if (fadeAlpha <= 0.005) discard;

        // Organic displaced snow clump grain breaks up geometric ribbon edges completely
        float clumpNoise = valueNoise(vec2(v * 7.0, distM * 2.8)) * 0.65 +
          valueNoise(vec2(v * 18.0 + 3.1, distM * 7.5)) * 0.35;
        float fineGrain = valueNoise(vec2(v * 42.0, distM * 14.0));

        // Soft outer powder feathering with natural granular raggedness
        float edgeJitter = (clumpNoise - 0.5) * 0.14;
        float outerMask = smoothstep(0.02, 0.18, v + edgeJitter) *
          (1.0 - smoothstep(0.82, 0.98, v - edgeJitter));
        if (outerMask <= 0.01) discard;

        // Asymmetric berm prominence: hard carving piles a taller displaced snow ridge on the downhill outside edge
        float leftBermBoost = 1.0 + max(0.0, carveAsym) * 0.65;
        float rightBermBoost = 1.0 + max(0.0, -carveAsym) * 0.65;

        // Cross-section profile: raised outer powder berms + crisp cut ski-edge walls + compacted flat groove floor
        float inGroove = smoothstep(0.27, 0.35, v) * (1.0 - smoothstep(0.65, 0.73, v));
        float leftBerm = exp(-pow((v - 0.21) / 0.11, 2.0)) * leftBermBoost;
        float rightBerm = exp(-pow((v - 0.79) / 0.11, 2.0)) * rightBermBoost;
        float leftCutWall = exp(-pow((v - 0.32) / 0.045, 2.0));
        float rightCutWall = exp(-pow((v - 0.68) / 0.045, 2.0));

        // Signed lateral slope across the trench profile (positive tilts normal right, negative tilts normal left)
        float slopeProfile =
          -smoothstep(0.04, 0.20, v) * (1.0 - smoothstep(0.20, 0.29, v)) * 0.75 * leftBermBoost +
          leftCutWall * 1.45 * leftBermBoost -
          rightCutWall * 1.45 * rightBermBoost +
          smoothstep(0.71, 0.80, v) * (1.0 - smoothstep(0.80, 0.96, v)) * 0.75 * rightBermBoost;

        // Longitudinal ski-base / metal-edge micro-striations inside the compacted groove
        float baseStriation = (sin(v * 68.0) * 0.5 + 0.5) * 0.45 + (fineGrain - 0.5) * 0.55;
        float bermClumpSlope = (clumpNoise - 0.5) * (leftBerm + rightBerm) * 0.85;

        vec3 N = normalize(vSurfNormal);
        vec3 R = normalize(vTrackRight);
        vec3 carvedN = normalize(N + R * (slopeProfile * 0.62 + bermClumpSlope * 0.35));

        float sunDot = dot(carvedN, uSunDir);
        float baseSunDot = dot(N, uSunDir);
        float sunLit = smoothstep(-0.18, 0.62, sunDot);

        // Recessed ambient occlusion inside the carved trench (deepest right along the cut edge walls)
        float trenchAO = 1.0 - inGroove * 0.42 - (leftCutWall + rightCutWall) * 0.26;

        // Photorealistic alpine snow palette: cool glacial-blue recessed groove vs crisp sunlit golden berm crests
        vec3 grooveShadowCol = vec3(0.42, 0.58, 0.84);
        vec3 packedFloorCol = vec3(0.68, 0.79, 0.94);
        vec3 sunlitBermCol = vec3(1.03, 0.99, 0.94);
        vec3 shadedBermCol = vec3(0.62, 0.74, 0.94);

        vec3 bermCol = mix(shadedBermCol, sunlitBermCol, sunLit);
        vec3 floorCol = mix(grooveShadowCol, packedFloorCol, smoothstep(-0.08, 0.52, baseSunDot));
        floorCol *= 0.92 + baseStriation * 0.14;

        // Crisp dark-blue sheared edge rail lines where the steel ski edges slice cleanly through snow
        float edgeRail = max(leftCutWall, rightCutWall);
        vec3 trackCol = mix(bermCol, floorCol, inGroove);
        trackCol = mix(trackCol, grooveShadowCol * 0.82, edgeRail * (1.0 - sunLit * 0.55) * 0.68);
        trackCol *= mix(0.76, 1.06, trenchAO);

        // Subtle compacted ice-sheen specular highlight inside the ski glide groove & sunlit berm crests
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 halfVec = normalize(uSunDir + viewDir);
        float glideSpec = pow(max(dot(carvedN, halfVec), 0.0), 42.0) * inGroove * smoothstep(0.05, 0.45, sunDot);
        float crystalGlint = pow(max(dot(carvedN, halfVec), 0.0), 90.0) *
          smoothstep(0.68, 0.96, fineGrain) * (leftBerm + rightBerm) * 0.55;
        trackCol += vec3(1.08, 1.00, 0.88) * (glideSpec * 0.32 + crystalGlint * 0.45);

        // Visibility mask: strongest in the recessed groove & raised displaced powder ridges
        float presence = clamp(
          inGroove * 0.92 +
          edgeRail * 0.95 +
          (leftBerm + rightBerm) * (0.46 + clumpNoise * 0.28),
          0.0,
          1.0
        );
        float alpha = outerMask * presence * fadeAlpha;

        // Exponential fog match with scene FogExp2 so far ski tracks blend seamlessly into alpine mist
        float camDist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
        trackCol = mix(trackCol, uFogColor, clamp(fogFactor, 0.0, 1.0));
        alpha *= 1.0 - smoothstep(140.0, 260.0, camDist);

        gl_FragColor = vec4(trackCol, clamp(alpha, 0.0, 0.94));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2.5,
    polygonOffsetUnits: -3.0,
  });
}

function createSingleSkiTrail(material, maxPoints = 640) {
  const vertsPerSample = 6;
  const vertexCount = maxPoints * vertsPerSample;
  const positions = new Float32Array(vertexCount * 3);
  const surfNormals = new Float32Array(vertexCount * 3);
  const trackRights = new Float32Array(vertexCount * 3);
  const trackMeta = new Float32Array(vertexCount * 4);
  const indices = new Uint16Array((maxPoints - 1) * (vertsPerSample - 1) * 6);

  let ptr = 0;
  for (let i = 0; i < maxPoints - 1; i += 1) {
    const a = i * vertsPerSample;
    const b = (i + 1) * vertsPerSample;
    for (let strip = 0; strip < vertsPerSample - 1; strip += 1) {
      const a0 = a + strip;
      const a1 = a0 + 1;
      const b0 = b + strip;
      const b1 = b0 + 1;
      indices[ptr++] = a0;
      indices[ptr++] = b0;
      indices[ptr++] = a1;
      indices[ptr++] = a1;
      indices[ptr++] = b0;
      indices[ptr++] = b1;
    }
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const normAttr = new THREE.BufferAttribute(surfNormals, 3);
  normAttr.setUsage(THREE.DynamicDrawUsage);
  const rightAttr = new THREE.BufferAttribute(trackRights, 3);
  rightAttr.setUsage(THREE.DynamicDrawUsage);
  const metaAttr = new THREE.BufferAttribute(trackMeta, 4);
  metaAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aSurfNormal', normAttr);
  geometry.setAttribute('aTrackRight', rightAttr);
  geometry.setAttribute('aTrackMeta', metaAttr);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  // Cross-section lateral stations across each ski trench (0 = left outer powder .. 1 = right outer powder)
  const crossV = [0.0, 0.21, 0.34, 0.66, 0.79, 1.0];
  const crossSpan = [-2.05, -1.18, -0.58, 0.58, 1.18, 2.05];

  const samples = [];
  let totalDist = 0;
  let lastX = 0;
  let lastZ = 0;
  let hasLast = false;

  function clear() {
    samples.length = 0;
    totalDist = 0;
    hasLast = false;
    geometry.setDrawRange(0, 0);
  }

  function pushSample(centerPos, rightVec, normalVec, halfWidth, intensity, carveAsym = 0, isBreak = false) {
    if (!isBreak && hasLast) {
      totalDist += Math.hypot(centerPos.x - lastX, centerPos.z - lastZ);
    }
    if (!isBreak) {
      lastX = centerPos.x;
      lastZ = centerPos.z;
      hasLast = true;
    } else {
      hasLast = false;
    }

    samples.push({
      x: centerPos.x + normalVec.x * 0.032,
      y: centerPos.y + normalVec.y * 0.032,
      z: centerPos.z + normalVec.z * 0.032,
      nx: normalVec.x,
      ny: normalVec.y,
      nz: normalVec.z,
      rxDir: rightVec.x,
      ryDir: rightVec.y,
      rzDir: rightVec.z,
      halfWidth: isBreak ? 0 : halfWidth,
      intensity: isBreak ? 0 : intensity,
      carveAsym: isBreak ? 0 : carveAsym,
      distM: totalDist,
      isBreak,
    });

    if (samples.length > maxPoints) samples.shift();

    const len = samples.length;
    if (len < 2) {
      geometry.setDrawRange(0, 0);
      return;
    }

    for (let i = 0; i < len; i += 1) {
      const s = samples[i];
      const ageRatio = i / (len - 1);
      const tailFade = Math.min(1, ageRatio * 5.0);
      const prevBreak = i > 0 && samples[i - 1].isBreak;
      const nextBreak = i < len - 1 && samples[i + 1].isBreak;
      const alpha = s.isBreak || prevBreak || nextBreak ? 0 : tailFade * s.intensity;

      // Subtle 3D relief: displaced snow berms lift slightly above slope; trench sits tightly flush
      const leftBermLift = s.isBreak ? 0 : (0.042 + Math.max(0, s.carveAsym) * 0.038) * s.intensity;
      const rightBermLift = s.isBreak ? 0 : (0.042 + Math.max(0, -s.carveAsym) * 0.038) * s.intensity;
      const lifts = [0.004, leftBermLift, -0.006, -0.006, rightBermLift, 0.004];

      for (let k = 0; k < vertsPerSample; k += 1) {
        const idx = i * vertsPerSample + k;
        const v3 = idx * 3;
        const v4 = idx * 4;
        const offset = crossSpan[k] * s.halfWidth;
        const lift = lifts[k];

        positions[v3] = s.x + s.rxDir * offset + s.nx * lift;
        positions[v3 + 1] = s.y + s.ryDir * offset + s.ny * lift;
        positions[v3 + 2] = s.z + s.rzDir * offset + s.nz * lift;

        surfNormals[v3] = s.nx;
        surfNormals[v3 + 1] = s.ny;
        surfNormals[v3 + 2] = s.nz;

        trackRights[v3] = s.rxDir;
        trackRights[v3 + 1] = s.ryDir;
        trackRights[v3 + 2] = s.rzDir;

        trackMeta[v4] = crossV[k];
        trackMeta[v4 + 1] = s.distM;
        trackMeta[v4 + 2] = alpha;
        trackMeta[v4 + 3] = s.carveAsym;
      }
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
    rightAttr.needsUpdate = true;
    metaAttr.needsUpdate = true;
    geometry.setDrawRange(0, (len - 1) * (vertsPerSample - 1) * 6);
  }

  function dispose() {
    geometry.dispose();
  }

  return { mesh, pushSample, clear, dispose };
}

function createDualSkiTrails(sunDirection, obstacles = null) {
  const sharedMat = createSkiTrailShaderMaterial(sunDirection);
  const left = createSingleSkiTrail(sharedMat, 640);
  const right = createSingleSkiTrail(sharedMat, 640);
  const group = new THREE.Group();
  group.name = 'SkiCarveTrails';
  group.add(left.mesh, right.mesh);

  let wasGrounded = false;
  const lastSamplePos = new THREE.Vector3(Infinity, Infinity, Infinity);
  const tmpLeft = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();

  function sampleSurfaceY(x, z, fallbackRampBoost) {
    const base = getTerrainHeight(x, z);
    if (obstacles?.sampleRamp) {
      const hit = obstacles.sampleRamp(x, z);
      if (hit) return base + hit.heightBoost;
    }
    return base + fallbackRampBoost;
  }

  function update(skierPos, rightVec, normalVec, grounded, carveAngleSigned, brakeStrength, rampBoost = 0) {
    if (!grounded) {
      if (wasGrounded) {
        tmpLeft.copy(skierPos).addScaledVector(rightVec, -0.175);
        tmpRight.copy(skierPos).addScaledVector(rightVec, 0.175);
        left.pushSample(tmpLeft, rightVec, normalVec, 0, 0, 0, true);
        right.pushSample(tmpRight, rightVec, normalVec, 0, 0, 0, true);
        wasGrounded = false;
      }
      return;
    }

    const distSq = skierPos.distanceToSquared(lastSamplePos);
    if (wasGrounded && distSq < 0.14) return;

    lastSamplePos.copy(skierPos);
    const absCarve = Math.abs(carveAngleSigned);
    const edgeLoad = Math.min(1, absCarve * 0.95 + brakeStrength * 1.05);
    // Realistic carving ski width (~11cm straight glide -> ~24cm sheared trench on hard carve/brake)
    const halfWidth = 0.068 + edgeLoad * 0.115;
    const intensity = 0.72 + edgeLoad * 0.28;
    const carveAsym = THREE.MathUtils.clamp(carveAngleSigned * 1.25, -1, 1);

    // Slight snowplow tail spread when braking
    const skiHalfStance = 0.175 + brakeStrength * 0.06;
    tmpLeft.copy(skierPos).addScaledVector(rightVec, -skiHalfStance);
    tmpRight.copy(skierPos).addScaledVector(rightVec, skiHalfStance);
    tmpLeft.y = sampleSurfaceY(tmpLeft.x, tmpLeft.z, rampBoost);
    tmpRight.y = sampleSurfaceY(tmpRight.x, tmpRight.z, rampBoost);

    if (!wasGrounded) {
      left.pushSample(tmpLeft, rightVec, normalVec, 0, 0, 0, true);
      right.pushSample(tmpRight, rightVec, normalVec, 0, 0, 0, true);
    }

    left.pushSample(tmpLeft, rightVec, normalVec, halfWidth, intensity, carveAsym, false);
    right.pushSample(tmpRight, rightVec, normalVec, halfWidth, intensity, carveAsym, false);
    wasGrounded = true;
  }

  function clear() {
    left.clear();
    right.clear();
    wasGrounded = false;
    lastSamplePos.set(Infinity, Infinity, Infinity);
  }

  function dispose() {
    left.dispose();
    right.dispose();
    sharedMat.dispose();
  }

  return { group, update, clear, dispose };
}

// ============================================================================
// 4. Dense Wind-Blown Carving Snow Spray Particle System
// ============================================================================

function createSnowPuffTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createRadialGradient(size * 0.46, size * 0.44, 2, size * 0.5, size * 0.5, size * 0.5);
    grad.addColorStop(0.0, 'rgba(255, 253, 248, 0.96)');
    grad.addColorStop(0.42, 'rgba(236, 245, 255, 0.72)');
    grad.addColorStop(0.76, 'rgba(204, 224, 248, 0.22)');
    grad.addColorStop(1.0, 'rgba(195, 218, 246, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createSnowSpray(maxParticles = 720) {
  const positions = new Float32Array(maxParticles * 3);
  const sizes = new Float32Array(maxParticles);
  const alphas = new Float32Array(maxParticles);

  const velX = new Float32Array(maxParticles);
  const velY = new Float32Array(maxParticles);
  const velZ = new Float32Array(maxParticles);
  const life = new Float32Array(maxParticles);
  const maxLife = new Float32Array(maxParticles);
  const baseSize = new Float32Array(maxParticles);

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aSize', sizeAttr);
  geometry.setAttribute('aAlpha', alphaAttr);

  const puffTexture = createSnowPuffTexture();

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: puffTexture },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = aSize * uPixelRatio * (185.0 / max(-mvPosition.z, 0.8));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.005) discard;
        vec4 tex = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(tex.rgb, tex.a * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 3;

  let cursor = 0;
  let emitAccumulator = 0;

  function spawnParticle(ox, oy, oz, vx, vy, vz, pSize, pLife) {
    const idx = cursor;
    cursor = (cursor + 1) % maxParticles;

    positions[idx * 3] = ox;
    positions[idx * 3 + 1] = oy;
    positions[idx * 3 + 2] = oz;

    velX[idx] = vx;
    velY[idx] = vy;
    velZ[idx] = vz;

    life[idx] = pLife;
    maxLife[idx] = pLife;
    baseSize[idx] = pSize;
    sizes[idx] = pSize;
    alphas[idx] = 0.88;
  }

  function emitLandingBurst(pos, rightVec, skierVel, intensity) {
    const burstCount = Math.min(64, Math.round(22 + intensity * 38));
    for (let i = 0; i < burstCount; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = (Math.random() - 0.5) * 1.8;
      const outSpeed = (2.4 + Math.random() * 5.2) * (0.65 + intensity * 0.8);
      const ox = pos.x + rightVec.x * side * (0.20 + Math.random() * 0.24);
      const oy = pos.y + 0.10 + Math.random() * 0.18;
      const oz = pos.z + rightVec.z * side * (0.20 + Math.random() * 0.24);

      spawnParticle(
        ox,
        oy,
        oz,
        skierVel.x * 0.35 + rightVec.x * side * outSpeed + spread,
        1.8 + Math.random() * 3.6 * intensity,
        skierVel.z * 0.35 + rightVec.z * side * outSpeed + spread,
        0.38 + Math.random() * 0.58,
        0.44 + Math.random() * 0.40,
      );
    }
  }

  function update(dt, skierPos, fwdVec, rightVec, skierVel, grounded, speed, carveAngle, brake) {
    if (grounded && speed > 3.0) {
      const absCarve = Math.abs(carveAngle);
      const speedNorm = THREE.MathUtils.clamp((speed - 3.0) / 26, 0, 1.45);
      const intensity = speedNorm * (0.28 + absCarve * 1.75 + brake * 1.85);
      const emitRate = intensity * 240;

      emitAccumulator += emitRate * dt;
      const spraySide = absCarve > 0.06 ? -Math.sign(carveAngle) : 0;

      while (emitAccumulator >= 1) {
        emitAccumulator -= 1;

        const skiSide =
          spraySide !== 0 && Math.random() < 0.78
            ? spraySide
            : Math.random() < 0.5
              ? -1
              : 1;
        const alongSki = (Math.random() - 0.3) * 0.95;

        const ox = skierPos.x + rightVec.x * skiSide * 0.20 - fwdVec.x * (0.35 + alongSki);
        const oy = skierPos.y + 0.06 + Math.random() * 0.14;
        const oz = skierPos.z + rightVec.z * skiSide * 0.20 - fwdVec.z * (0.35 + alongSki);

        const lateralKick =
          (spraySide !== 0 ? spraySide : skiSide) * (2.0 + absCarve * 6.8 + brake * 4.2);
        const upKick = 1.4 + speedNorm * (1.9 + absCarve * 3.0 + brake * 2.4) + Math.random() * 1.5;
        const backKick = -(1.6 + speed * 0.20 + Math.random() * 2.0);

        spawnParticle(
          ox,
          oy,
          oz,
          skierVel.x * 0.30 + rightVec.x * lateralKick + fwdVec.x * backKick + 1.1 + (Math.random() - 0.5) * 1.3,
          upKick,
          skierVel.z * 0.30 + rightVec.z * lateralKick + fwdVec.z * backKick + (Math.random() - 0.5) * 1.3,
          0.26 + Math.random() * 0.48 * (0.7 + absCarve * 0.8 + brake * 0.6),
          0.32 + Math.random() * 0.46,
        );
      }
    }

    const drag = Math.exp(-dt * 2.4);
    for (let i = 0; i < maxParticles; i += 1) {
      if (life[i] <= 0) continue;

      life[i] -= dt;
      if (life[i] <= 0) {
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }

      velX[i] = velX[i] * drag + 1.6 * dt;
      velZ[i] *= drag;
      velY[i] = velY[i] * Math.exp(-dt * 1.35) - 8.8 * dt;

      positions[i * 3] += velX[i] * dt;
      positions[i * 3 + 1] += velY[i] * dt;
      positions[i * 3 + 2] += velZ[i] * dt;

      const t = 1 - life[i] / maxLife[i];
      sizes[i] = baseSize[i] * (0.8 + t * 2.1);
      alphas[i] = (1 - t) * (1 - t) * 0.82;
    }

    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  function clear() {
    for (let i = 0; i < maxParticles; i += 1) {
      life[i] = 0;
      alphas[i] = 0;
      sizes[i] = 0;
    }
    emitAccumulator = 0;
    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  function dispose() {
    geometry.dispose();
    material.dispose();
    puffTexture.dispose();
  }

  return { points, update, emitLandingBurst, clear, dispose };
}

// ============================================================================
// 5. Grounded Ski Contact Shadow (Soft AO Cushion Under Both Skis)
// ============================================================================

function createSkierContactShadow() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.52, 4, size * 0.5, size * 0.5, size * 0.48);
    grad.addColorStop(0.0, 'rgba(18, 34, 62, 0.56)');
    grad.addColorStop(0.38, 'rgba(22, 42, 76, 0.34)');
    grad.addColorStop(0.72, 'rgba(30, 52, 88, 0.12)');
    grad.addColorStop(1.0, 'rgba(30, 52, 88, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;

  const geometry = new THREE.PlaneGeometry(1.5, 2.3);
  geometry.rotateX(-Math.PI * 0.5);

  const material = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;

  const upVec = new THREE.Vector3(0, 1, 0);
  const alignQuat = new THREE.Quaternion();
  const yawQuat = new THREE.Quaternion();

  function update(skierPos, terrainNormal, headingAngle, surfaceY) {
    const clearance = Math.max(0, skierPos.y - surfaceY);
    const fade = THREE.MathUtils.clamp(1.0 - clearance / 3.8, 0, 1);
    material.opacity = 0.74 * fade * fade;
    const spread = 1.0 + clearance * 0.22;
    mesh.scale.set(spread, 1, spread);
    mesh.position.set(
      skierPos.x + terrainNormal.x * 0.036,
      surfaceY + terrainNormal.y * 0.036,
      skierPos.z + terrainNormal.z * 0.036,
    );
    alignQuat.setFromUnitVectors(upVec, terrainNormal);
    yawQuat.setFromAxisAngle(upVec, headingAngle);
    mesh.quaternion.copy(alignQuat).multiply(yawQuat);
  }

  function dispose() {
    geometry.dispose();
    material.dispose();
    tex.dispose();
  }

  return { mesh, update, dispose };
}

// ============================================================================
// 6. Skier Physics, Ramp Jumping, Obstacle & Tree Collisions, Skeletal IK
// ============================================================================

export function createSkier(
  camera,
  controls,
  sunDirection = new THREE.Vector3(-0.5, 0.42, -0.75).normalize(),
  { obstacles = null, forest = null } = {},
) {
  const rig = buildSkierRig(sunDirection);
  const trails = createDualSkiTrails(sunDirection, obstacles);
  const spray = createSnowSpray(720);
  const contactShadow = createSkierContactShadow();

  const group = new THREE.Group();
  group.name = 'SkierSystem';
  group.add(rig.root, contactShadow.mesh, trails.group, spray.points);

  const pos = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const normal = new THREE.Vector3(0, 1, 0);
  const smoothNormal = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3(0, 0, -1);
  const right = new THREE.Vector3(1, 0, 0);
  const gSlope = new THREE.Vector3();
  const focusPoint = new THREE.Vector3();

  let heading = 0;
  let grounded = true;
  let coyoteTimer = 0;
  let airTime = 0;
  let carveAngle = 0;
  let tuckAmount = 0;
  let landingCompression = 0;
  let landingCompVel = 0;
  let bumpCompressionL = 0;
  let bumpCompressionR = 0;
  let prevGroundVy = 0;
  let runTime = 0;
  let paused = false;
  let finished = false;
  let finishTime = 0;
  let maxSpeedKmh = 0;

  // Authentic alpine pole-plant & start double-pole push-off animation state
  let poleTouchL = 0;
  let poleTouchR = 0;
  let lastTurnSide = 0;

  // Ramp jump & obstacle collision state
  let onRamp = false;
  let currentRampBoost = 0;
  let currentRampSlope = 0;
  let lastRampLaunchPower = 0;
  let bigAirActive = false;
  let crashed = false;
  let crashCause = null;
  let crashCallback = null;

  // Multiplayer-only recovery state (solo still triggers the full restart crash screen!)
  let multiplayerMode = false;
  let multiplayerCrashCallback = null;
  let crashRecoveryTimer = 0;
  let recoveryPushTimer = 0;

  function computeStartHeading(z) {
    const x0 = getCourseCenterX(z);
    const x1 = getCourseCenterX(z - 18);
    return Math.atan2(-(x1 - x0), 18);
  }

  function findSafeMultiplayerRecoverySpot(curX, curZ) {
    const targetZ = Math.min(START_Z - 1.5, curZ + 8.5);
    const centerX = getCourseCenterX(targetZ);
    const curOffset = THREE.MathUtils.clamp(curX - centerX, -15, 15);

    const candidates = [
      curOffset,
      curOffset * 0.55,
      0,
      -4.5,
      4.5,
      -9.0,
      9.0,
      -13.5,
      13.5,
    ];

    for (const off of candidates) {
      const cx = centerX + off;
      const cy = getTerrainHeight(cx, targetZ);
      const rockFree = !obstacles?.isClearOfObstacles || obstacles.isClearOfObstacles(cx, targetZ, 2.3, false);
      const treeFree = !forest?.checkCollision || !forest.checkCollision(cx, cy, targetZ, 1.35);
      if (rockFree && treeFree) {
        return { x: cx, y: cy, z: targetZ };
      }
    }
    return { x: centerX, y: getTerrainHeight(centerX, targetZ), z: targetZ };
  }

  function reset(options = {}) {
    const lateralOffset = typeof options?.lateralOffset === 'number' ? options.lateralOffset : 0;
    const startSpeed = typeof options?.startSpeed === 'number' ? options.startSpeed : 11.5;

    const startX = getCourseCenterX(START_Z) + lateralOffset;
    const startY = getTerrainHeight(startX, START_Z);
    pos.set(startX, startY, START_Z);

    heading = computeStartHeading(START_Z);
    fwd.set(-Math.sin(heading), 0, -Math.cos(heading)).normalize();
    right.set(Math.cos(heading), 0, -Math.sin(heading)).normalize();

    getTerrainNormal(startX, START_Z, normal);
    smoothNormal.copy(normal);

    vel.copy(fwd).multiplyScalar(startSpeed);
    const hAhead = getTerrainHeight(startX + fwd.x * 2, START_Z + fwd.z * 2);
    vel.y = ((hAhead - startY) / 2) * startSpeed;

    grounded = true;
    coyoteTimer = 0.12;
    airTime = 0;
    carveAngle = 0;
    tuckAmount = 0.12;
    landingCompression = 0;
    landingCompVel = 0;
    bumpCompressionL = 0;
    bumpCompressionR = 0;
    prevGroundVy = vel.y;
    runTime = 0;
    finished = false;
    finishTime = 0;
    maxSpeedKmh = 0;
    poleTouchL = 0;
    poleTouchR = 0;
    lastTurnSide = 0;

    onRamp = false;
    currentRampBoost = 0;
    currentRampSlope = 0;
    lastRampLaunchPower = 0;
    bigAirActive = false;
    crashed = false;
    crashCause = null;
    crashRecoveryTimer = 0;
    recoveryPushTimer = 0;

    trails.clear();
    spray.clear();
    controls?.reset();

    focusPoint.set(pos.x + fwd.x * 8, pos.y, pos.z + fwd.z * 8);
    updateRigPose(0.016, 0, 0, startSpeed || 11.5);
  }

  /**
   * Drives both the fallback 12-bone skeleton and the 80-bone GLB Rocketbox rig
   * with authentic alpine skiing posture, start double-pole push-off, turn pole-touch,
   * and tight World Cup downhill aero tuck.
   */
  function updateRigPose(dt, steerInput, brakeInput, speed) {
    rig.root.position.copy(pos);
    rig.root.rotation.set(0, heading, 0);
    const surfaceY = getTerrainHeight(pos.x, pos.z) + currentRampBoost;
    contactShadow.update(pos, smoothNormal, heading, surfaceY);

    const pitchSin = THREE.MathUtils.clamp(
      -(smoothNormal.x * fwd.x + smoothNormal.z * fwd.z),
      -0.65,
      0.65,
    );
    const rampPitchLift = onRamp ? Math.atan(currentRampSlope) * 0.95 : 0;
    const targetPitch = grounded
      ? Math.asin(pitchSin) + rampPitchLift
      : THREE.MathUtils.clamp(vel.y * 0.028, -0.35, 0.36);

    rig.slopePivot.rotation.x = THREE.MathUtils.lerp(
      rig.slopePivot.rotation.x,
      targetPitch,
      1 - Math.exp(-dt * 12),
    );

    // Rhythmic double-pole push-off out of the start gate OR after multiplayer obstacle recovery
    let startPushWeight = 0;
    let startPushPhase = 0;
    if (grounded && !paused && brakeInput < 0.2) {
      if (runTime > 0.02 && runTime < 1.85) {
        const rampIn = THREE.MathUtils.smoothstep(runTime, 0.02, 0.16);
        const rampOut = 1.0 - THREE.MathUtils.smoothstep(runTime, 1.32, 1.85);
        startPushWeight = rampIn * rampOut;
        startPushPhase = runTime * Math.PI * 2.25;
      } else if (recoveryPushTimer > 0) {
        const elapsed = 1.5 - recoveryPushTimer;
        const rampIn = THREE.MathUtils.smoothstep(elapsed, 0.0, 0.15);
        const rampOut = 1.0 - THREE.MathUtils.smoothstep(elapsed, 1.05, 1.5);
        startPushWeight = rampIn * rampOut;
        startPushPhase = elapsed * Math.PI * 2.35;
      }
    }

    // Subtle inside-hand timing pole touch when initiating a carve into a new turn
    const turnSide = Math.abs(steerInput) > 0.34 && grounded && tuckAmount < 0.65 ? Math.sign(steerInput) : 0;
    if (turnSide !== 0 && turnSide !== lastTurnSide && startPushWeight < 0.2) {
      if (turnSide < 0) poleTouchL = 1.0; // Turning left -> brief left pole touch
      else poleTouchR = 1.0; // Turning right -> brief right pole touch
      lastTurnSide = turnSide;
    } else if (Math.abs(steerInput) < 0.14) {
      lastTurnSide = 0;
    }
    const touchDecay = Math.exp(-dt * 8.5);
    poleTouchL *= touchDecay;
    poleTouchR *= touchDecay;

    const speedFactor = THREE.MathUtils.clamp((speed - 11.5) / 22.5, 0, 1);
    const straightness = 1 - THREE.MathUtils.clamp(Math.abs(carveAngle) * 1.35 + brakeInput * 1.4, 0, 1);
    const targetTuck = grounded && !onRamp ? speedFactor * straightness * (1 - startPushWeight * 0.85) : 0;
    tuckAmount = THREE.MathUtils.lerp(tuckAmount, targetTuck, 1 - Math.exp(-dt * 6.5));

    const springForce = -95.0 * landingCompression - 14.0 * landingCompVel;
    landingCompVel += springForce * dt;
    landingCompression = THREE.MathUtils.clamp(landingCompression + landingCompVel * dt, 0, 1.0);

    const airExtend = grounded ? 0 : THREE.MathUtils.clamp(airTime * 3.4, 0, 1);

    const leftX = pos.x - right.x * 0.20;
    const leftZ = pos.z - right.z * 0.20;
    const rightX = pos.x + right.x * 0.20;
    const rightZ = pos.z + right.z * 0.20;
    const hL = getTerrainHeight(leftX, leftZ);
    const hR = getTerrainHeight(rightX, rightZ);
    const crossDelta = grounded ? THREE.MathUtils.clamp(hL - hR, -0.24, 0.24) : 0;

    rig.skiLeft.position.y = THREE.MathUtils.lerp(
      rig.skiLeft.position.y,
      Math.max(-0.07, Math.min(0.11, crossDelta * 0.48)),
      1 - Math.exp(-dt * 16),
    );
    rig.skiRight.position.y = THREE.MathUtils.lerp(
      rig.skiRight.position.y,
      Math.max(-0.07, Math.min(0.11, -crossDelta * 0.48)),
      1 - Math.exp(-dt * 16),
    );

    const targetLean = -carveAngle * (0.46 + speedFactor * 0.24) * (grounded ? 1 : 0.35);
    rig.leanPivot.rotation.z = THREE.MathUtils.lerp(
      rig.leanPivot.rotation.z,
      targetLean,
      1 - Math.exp(-dt * 11.5),
    );

    const skiEdgeRoll = -carveAngle * 0.48 * (grounded ? 1 : 0.22);
    const snowplowYaw = brakeInput * 0.28 * (grounded ? 1 : 0);
    rig.skiLeft.rotation.set(0, -snowplowYaw, skiEdgeRoll);
    rig.skiRight.rotation.set(0, snowplowYaw, skiEdgeRoll);

    const baseCrouch = THREE.MathUtils.clamp(
      0.34 +
        tuckAmount * 0.46 +
        Math.abs(carveAngle) * 0.22 +
        brakeInput * 0.18 +
        landingCompression * 0.52 -
        airExtend * 0.28,
      0.08,
      1.0,
    );

    const carveAsym = carveAngle * 0.18 * (grounded ? 1 : 0);
    const bendL = THREE.MathUtils.clamp(
      baseCrouch - carveAsym + bumpCompressionL * 0.38 + crossDelta * 0.85,
      0.08,
      1.0,
    );
    const bendR = THREE.MathUtils.clamp(
      baseCrouch + carveAsym + bumpCompressionR * 0.38 - crossDelta * 0.85,
      0.08,
      1.0,
    );

    const avgBend = (bendL + bendR) * 0.5;
    const thighLen = 0.43;
    const shinLen = 0.41;
    const legSpanL = Math.max(0.45, (thighLen + shinLen) * (1 - bendL * 0.35));
    const legSpanR = Math.max(0.45, (thighLen + shinLen) * (1 - bendR * 0.35));
    const pelvisY = 0.16 + Math.min(legSpanL, legSpanR) + airExtend * 0.07;
    const pelvisZ = 0.03 + avgBend * 0.10;
    rig.pelvisBone.position.set(0, pelvisY, pelvisZ);

    function applyLegBoneIK(hipBone, kneeBone, targetSpan) {
      const d = THREE.MathUtils.clamp(targetSpan, 0.38, thighLen + shinLen - 0.005);
      const cosKnee = THREE.MathUtils.clamp(
        (thighLen * thighLen + shinLen * shinLen - d * d) / (2 * thighLen * shinLen),
        -1,
        1,
      );
      const kneeInterior = Math.acos(cosKnee);
      const kneeBend = Math.PI - kneeInterior;
      hipBone.rotation.x = kneeBend * 0.54 + 0.12;
      kneeBone.rotation.x = -kneeBend;
    }

    applyLegBoneIK(rig.hipLBone, rig.kneeLBone, legSpanL);
    applyLegBoneIK(rig.hipRBone, rig.kneeRBone, legSpanR);

    // Smooth two-segment spine + chest forward tuck (fallback procedural rig)
    const pushDrive = Math.sin(startPushPhase);
    const totalTorsoPitch = -(
      0.30 +
      tuckAmount * 0.80 +
      startPushWeight * Math.max(0, -pushDrive) * 0.18 +
      landingCompression * 0.24 +
      (bumpCompressionL + bumpCompressionR) * 0.07 -
      brakeInput * 0.16 -
      airExtend * 0.18
    );
    rig.spineBone.rotation.set(totalTorsoPitch * 0.48, -carveAngle * 0.12, carveAngle * 0.11 * (grounded ? 1 : 0.1));
    rig.chestBone.rotation.set(totalTorsoPitch * 0.52, -carveAngle * 0.14, carveAngle * 0.11 * (grounded ? 1 : 0.1));

    rig.neckBone.rotation.set(-totalTorsoPitch * 0.78 - 0.06, -steerInput * 0.18, 0);

    // Compact alpine arms & tucked poles on fallback procedural rig
    const baseSpread = THREE.MathUtils.clamp(
      0.10 + Math.abs(carveAngle) * 0.18 + brakeInput * 0.14 + airExtend * 0.26 - tuckAmount * 0.08,
      0.03,
      0.42,
    );
    const armForward = 0.50 + tuckAmount * 0.58 + startPushWeight * pushDrive * 0.42 - airExtend * 0.12;

    rig.shoulderLBone.rotation.set(armForward - carveAngle * 0.08 + poleTouchL * 0.14, 0, -baseSpread);
    rig.shoulderRBone.rotation.set(armForward + carveAngle * 0.08 + poleTouchR * 0.14, 0, baseSpread);

    const elbowBend = THREE.MathUtils.clamp(
      0.86 + tuckAmount * 0.74 - startPushWeight * pushDrive * 0.24 - airExtend * 0.24,
      0.32,
      1.68,
    );
    rig.elbowLBone.rotation.set(elbowBend, 0.22 + 0.22 * tuckAmount, 0.12);
    rig.elbowRBone.rotation.set(elbowBend, -(0.22 + 0.22 * tuckAmount), -0.12);

    const targetTrail = THREE.MathUtils.lerp(0.60, 1.42, tuckAmount) + startPushWeight * (-pushDrive * 0.54);
    const poleBackAngleL = -(targetTrail - poleTouchL * 0.45 + armForward + elbowBend + totalTorsoPitch);
    const poleBackAngleR = -(targetTrail - poleTouchR * 0.45 + armForward + elbowBend + totalTorsoPitch);
    rig.poleL.rotation.set(poleBackAngleL, 0, -0.05);
    rig.poleR.rotation.set(poleBackAngleR, 0, 0.05);

    const glbRig = rig.getGlbRig();
    if (glbRig) {
      glbRig.updatePose({
        bendL,
        bendR,
        tuckAmount,
        carveAngle,
        steerInput,
        brakeInput,
        landingCompression,
        bumpCompression: (bumpCompressionL + bumpCompressionR) * 0.5,
        airExtend,
        grounded,
        startPushPhase,
        startPushWeight,
        poleTouchL,
        poleTouchR,
      });
    }
  }

  function update(rawDelta) {
    const dt = Math.min(Math.max(rawDelta, 0.001), 0.05);
    const input = controls
      ? controls.update(dt)
      : { steer: 0, rawSteer: 0, brake: 0, consumeJump: () => false };

    if (paused || crashed) {
      // Keep snow impact burst animating briefly while crashed
      if (crashed) {
        spray.update(dt, pos, fwd, right, vel, false, 0, 0, 0);
      }
      return buildTelemetry(crashed ? 0 : vel.length());
    }

    if (!finished) {
      runTime += dt;
    }

    const steerInput = input.steer;
    const brakeInput = input.brake;
    const wantsJump = input.consumeJump();

    const horizSpeed = Math.hypot(vel.x, vel.z);
    const turnAuthority = grounded
      ? (1.72 + Math.min(horizSpeed / 30, 0.65)) * (1 - brakeInput * 0.15)
      : 0.55;
    heading -= steerInput * turnAuthority * dt;
    heading = THREE.MathUtils.clamp(heading, -Math.PI * 0.48, Math.PI * 0.48);

    fwd.set(-Math.sin(heading), 0, -Math.cos(heading)).normalize();
    right.set(Math.cos(heading), 0, -Math.sin(heading)).normalize();

    carveAngle = THREE.MathUtils.lerp(
      carveAngle,
      steerInput * THREE.MathUtils.clamp(horizSpeed / 12, 0.25, 1),
      1 - Math.exp(-dt * 10.5),
    );

    const prevY = pos.y;
    const wasOnRamp = onRamp;
    getTerrainNormal(pos.x, pos.z, normal);

    if (grounded) {
      coyoteTimer = 0.12;
      airTime = 0;
      bigAirActive = false;

      const gDotN = -GRAVITY * normal.y;
      gSlope.set(-normal.x * gDotN, -GRAVITY - normal.y * gDotN, -normal.z * gDotN);
      vel.addScaledVector(gSlope, dt);

      const vFwd = vel.x * fwd.x + vel.z * fwd.z;
      const vLat = vel.x * right.x + vel.z * right.z;

      const edgeGrip = THREE.MathUtils.clamp(1 - brakeInput * 0.55, 0.35, 1.0);
      const retainedLat = vLat * Math.exp(-dt * (7.2 * edgeGrip));
      const carvedTransfer = (vLat - retainedLat) * 0.42;

      let nextFwd = Math.max(0, vFwd + Math.abs(carvedTransfer) * 0.35);

      const snowFriction = 0.52;
      const turningDrag = steerInput * steerInput * nextFwd * 0.36;
      const aeroDragCoeff = THREE.MathUtils.lerp(0.0085, 0.0044, tuckAmount);
      const aeroDrag = aeroDragCoeff * nextFwd * nextFwd;
      const brakeDecel = brakeInput * (16.5 + nextFwd * 0.72);

      nextFwd = Math.max(0, nextFwd - (snowFriction + turningDrag + aeroDrag + brakeDecel) * dt);

      const vx = fwd.x * nextFwd + right.x * retainedLat;
      const vz = fwd.z * nextFwd + right.z * retainedLat;
      const tangentVy = -(vx * normal.x + vz * normal.z) / Math.max(normal.y, 0.25);

      const vertAccel = (tangentVy - prevGroundVy) / dt;
      const baseBump = THREE.MathUtils.clamp(-vertAccel * 0.020, 0, 0.85);
      const ripplePhase = pos.z * 0.45;
      const bumpLTarget = THREE.MathUtils.clamp(
        baseBump + Math.max(0, Math.sin(ripplePhase)) * 0.10 * Math.min(1, nextFwd / 18),
        0,
        0.9,
      );
      const bumpRTarget = THREE.MathUtils.clamp(
        baseBump + Math.max(0, Math.sin(ripplePhase + 1.3)) * 0.10 * Math.min(1, nextFwd / 18),
        0,
        0.9,
      );
      bumpCompressionL = THREE.MathUtils.lerp(bumpCompressionL, bumpLTarget, 1 - Math.exp(-dt * 11));
      bumpCompressionR = THREE.MathUtils.lerp(bumpCompressionR, bumpRTarget, 1 - Math.exp(-dt * 11));
      prevGroundVy = tangentVy;

      vel.set(vx, tangentVy, vz);

      if (wantsJump) {
        if (onRamp) {
          // Pressing jump actively on a snow kicker boosts launch smoothly into Big Air
          const rampLaunch = Math.max(7.6, lastRampLaunchPower * 0.88);
          vel.y = Math.max(vel.y, 0) + rampLaunch;
          bigAirActive = true;
          spray.emitLandingBurst(pos, right, vel, 0.90);
        } else {
          // Authentic athletic ski ollie (~0.62–0.74m peak height above descending snow slope)
          const hopImpulse = 5.9 + Math.min(nextFwd * 0.03, 0.8);
          vel.y = vel.y + hopImpulse;
          spray.emitLandingBurst(pos, right, vel, 0.42);
        }
        grounded = false;
        onRamp = false;
        coyoteTimer = 0;
        airTime = 0.02;
      }
    } else {
      coyoteTimer = Math.max(0, coyoteTimer - dt);
      airTime += dt;
      bumpCompressionL = THREE.MathUtils.lerp(bumpCompressionL, 0, 1 - Math.exp(-dt * 8));
      bumpCompressionR = THREE.MathUtils.lerp(bumpCompressionR, 0, 1 - Math.exp(-dt * 8));

      if (wantsJump && coyoteTimer > 0) {
        const spd = Math.hypot(vel.x, vel.z);
        vel.y = vel.y + 5.8 + Math.min(spd * 0.03, 0.75);
        coyoteTimer = 0;
      }

      vel.y -= GRAVITY * dt;
      const airDrag = Math.exp(-dt * 0.14);
      vel.x *= airDrag;
      vel.z *= airDrag;
    }

    pos.addScaledVector(vel, dt);

    const centerX = getCourseCenterX(pos.z);
    const dx = pos.x - centerX;
    const maxRunLateral = 96;
    if (Math.abs(dx) > maxRunLateral) {
      const sign = Math.sign(dx);
      pos.x = centerX + sign * maxRunLateral;
      if (vel.x * sign > 0) vel.x *= -0.25;
    }

    const groundY = getTerrainHeight(pos.x, pos.z);
    const rampSample = obstacles ? obstacles.sampleRamp(pos.x, pos.z) : null;
    currentRampBoost = rampSample ? rampSample.heightBoost : 0;
    currentRampSlope = rampSample ? rampSample.slopeUp : 0;
    const surfaceY = groundY + currentRampBoost;
    getTerrainNormal(pos.x, pos.z, normal);

    if (grounded) {
      if (rampSample) {
        onRamp = true;
        lastRampLaunchPower = Math.max(lastRampLaunchPower, rampSample.launchPower);
        pos.y = surfaceY;

        // Automatic dramatic kicker launch when hitting the ramp lip at speed!
        if (rampSample.isLipZone && horizSpeed > 9.5) {
          const speedScale = THREE.MathUtils.clamp(horizSpeed / 22.0, 0.72, 1.55);
          vel.y = Math.max(vel.y, 0) + rampSample.launchPower * speedScale;
          grounded = false;
          onRamp = false;
          coyoteTimer = 0;
          airTime = 0.02;
          bigAirActive = true;
          spray.emitLandingBurst(pos, right, vel, 0.92);
        }
      } else if (wasOnRamp) {
        // Launched right off the top lip of a snow ramp!
        const speedScale = THREE.MathUtils.clamp(horizSpeed / 22.0, 0.72, 1.5);
        vel.y = Math.max(vel.y, 0) + Math.max(8.5, lastRampLaunchPower) * speedScale;
        grounded = false;
        onRamp = false;
        coyoteTimer = 0;
        airTime = 0.02;
        bigAirActive = true;
        spray.emitLandingBurst(pos, right, vel, 0.90);
      } else {
        const clearance = pos.y - surfaceY;
        const slopeDrop = surfaceY - prevY;
        if (clearance > 0.28 && horizSpeed > 15.0 && slopeDrop < -0.15) {
          grounded = false;
          airTime = 0.02;
        } else {
          pos.y = surfaceY;
        }
      }
    } else if (pos.y <= surfaceY && vel.y <= 0.5) {
      const impactSpeed = Math.max(0, -(vel.x * normal.x + vel.y * normal.y + vel.z * normal.z));
      pos.y = surfaceY;
      grounded = true;
      onRamp = Boolean(rampSample);
      lastRampLaunchPower = rampSample ? rampSample.launchPower : 0;
      bigAirActive = false;

      const vDotN = vel.x * normal.x + vel.y * normal.y + vel.z * normal.z;
      if (vDotN < 0) vel.addScaledVector(normal, -vDotN);

      const scrub = THREE.MathUtils.clamp((impactSpeed - 4.0) * 0.014, 0, 0.20);
      vel.multiplyScalar(1 - scrub);

      const impactNorm = THREE.MathUtils.clamp(impactSpeed / 16.0, 0.15, 1.0);
      landingCompression = Math.min(1, landingCompression + impactNorm * 0.65);
      landingCompVel += impactNorm * 4.5;
      if (impactSpeed > 3.2) {
        spray.emitLandingBurst(pos, right, vel, impactNorm);
      }
      prevGroundVy = vel.y;
    }

    if (crashRecoveryTimer > 0) crashRecoveryTimer = Math.max(0, crashRecoveryTimer - dt);
    if (recoveryPushTimer > 0) {
      recoveryPushTimer = Math.max(0, recoveryPushTimer - dt);
      if (grounded && vel.length() < 7.5 && brakeInput < 0.2) {
        // Gentle pole-push acceleration from 0 km/h so skier never stalls on a flat crest after crash recovery
        vel.addScaledVector(fwd, 3.4 * dt);
      }
    }

    // Physical collision check against alpine granite rocks & side pine trees
    if (!finished && !crashed) {
      const hit =
        obstacles?.checkRockCollision(pos.x, pos.y, pos.z, 0.42) ||
        forest?.checkCollision(pos.x, pos.y, pos.z, 0.42);
      if (hit) {
        if (multiplayerMode) {
          if (crashRecoveryTimer <= 0) {
            spray.emitLandingBurst(pos, right, vel, 1.3);
            const safe = findSafeMultiplayerRecoverySpot(pos.x, pos.z);
            pos.set(safe.x, safe.y, safe.z);
            heading = computeStartHeading(safe.z);
            fwd.set(-Math.sin(heading), 0, -Math.cos(heading)).normalize();
            right.set(Math.cos(heading), 0, -Math.sin(heading)).normalize();
            getTerrainNormal(safe.x, safe.z, normal);
            smoothNormal.copy(normal);
            vel.set(0, 0, 0);
            prevGroundVy = 0;
            grounded = true;
            onRamp = false;
            bigAirActive = false;
            carveAngle = 0;
            tuckAmount = 0;
            crashRecoveryTimer = 1.65;
            recoveryPushTimer = 1.5;
            // Break carved ski trails cleanly across the uphill recovery jump
            trails.update(pos, right, smoothNormal, false, 0, 0, 0);
            multiplayerCrashCallback?.(hit);
          }
        } else {
          crashed = true;
          crashCause = hit.type;
          paused = true;
          spray.emitLandingBurst(pos, right, vel, 1.35);
          vel.set(0, 0, 0);
          crashCallback?.(hit);
        }
      }
    }

    if (!finished && !crashed && pos.z <= FINISH_Z) {
      finished = true;
      finishTime = runTime;
    }

    if (finished && pos.z < FINISH_Z - 45) {
      vel.multiplyScalar(Math.exp(-dt * 4.5));
    }

    smoothNormal.lerp(normal, 1 - Math.exp(-dt * 14)).normalize();

    const speed = vel.length();
    const speedKmh = speed * 3.6;
    if (speedKmh > maxSpeedKmh) maxSpeedKmh = speedKmh;

    updateRigPose(dt, steerInput, brakeInput, speed);
    trails.update(pos, right, smoothNormal, grounded, carveAngle, brakeInput, currentRampBoost);
    spray.update(dt, pos, fwd, right, vel, grounded, speed, carveAngle, brakeInput);

    focusPoint.set(pos.x + fwd.x * 8, pos.y, pos.z + fwd.z * 8);

    return buildTelemetry(speed);
  }

  function buildTelemetry(speed) {
    const distanceRun = Math.max(0, START_Z - pos.z);
    const totalRun = START_Z - FINISH_Z;
    const progressPct = Math.min(100, Math.round((distanceRun / totalRun) * 100));

    return {
      focusPoint,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      velX: vel.x,
      velY: vel.y,
      velZ: vel.z,
      fwdX: fwd.x,
      fwdZ: fwd.z,
      rightX: right.x,
      rightZ: right.z,
      heading,
      carveAngle,
      tuckAmount,
      lean: rig.leanPivot.rotation.z,
      pitch: rig.slopePivot.rotation.x,
      shoulderY: pos.y + rig.pelvisBone.position.y + 0.45,
      speedMs: speed,
      speedKmh: Math.round(speed * 3.6),
      altitudeMeters: Math.round(SUMMIT_ALTITUDE + pos.y),
      distanceMeters: Math.round(distanceRun),
      slopeDegrees: getTerrainSlopeDegrees(pos.x, pos.z),
      progressPct,
      runTime: finished ? finishTime : runTime,
      grounded,
      airborne: !grounded,
      bigAir: !grounded && bigAirActive,
      tucking: grounded && tuckAmount > 0.55,
      recovering: crashRecoveryTimer > 0.65,
      finished,
      crashed,
      crashCause,
      maxSpeedKmh: Math.round(maxSpeedKmh),
    };
  }

  reset();
  rig.setOnGlbLoaded(() => {
    updateRigPose(0.016, 0, 0, vel.length() || 11.5);
  });

  return {
    group,
    update,
    reset,
    getTelemetry() {
      return buildTelemetry(vel.length());
    },
    setJacketColor(colorIdOrHex) {
      return rig.setJacketColor(colorIdOrHex);
    },
    getJacketColor() {
      return rig.getJacketColor();
    },
    setMultiplayerMode(enabled) {
      multiplayerMode = Boolean(enabled);
      return multiplayerMode;
    },
    isMultiplayerMode() {
      return multiplayerMode;
    },
    setOnCrash(cb) {
      crashCallback = typeof cb === 'function' ? cb : null;
    },
    setOnMultiplayerCrash(cb) {
      multiplayerCrashCallback = typeof cb === 'function' ? cb : null;
    },
    isCrashed() {
      return crashed;
    },
    togglePause() {
      if (crashed) return true;
      paused = !paused;
      return paused;
    },
    setPaused(value) {
      paused = Boolean(value);
      return paused;
    },
    isPaused() {
      return paused;
    },
    dispose() {
      rig.dispose();
      contactShadow.dispose();
      trails.dispose();
      spray.dispose();
    },
  };
}
