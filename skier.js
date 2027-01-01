import * as THREE from 'three';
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
// 1. High-Res (512x512) Procedural Canvas Textures for Ski Suit, Skis & Metal
//    (Ripstop nylon weave normalMap + roughnessMap ~0.75 + stitched seams)
// ============================================================================

let cachedSkierTextures = null;

function createSkierTextures() {
  if (cachedSkierTextures) return cachedSkierTextures;

  const size = 512;

  // --- A. Ripstop Nylon Ski Suit: Albedo (with seams & racing stripes), NormalMap, RoughnessMap ---
  const suitAlbedoCanvas = document.createElement('canvas');
  const suitNormalCanvas = document.createElement('canvas');
  const suitRoughCanvas = document.createElement('canvas');
  suitAlbedoCanvas.width = suitNormalCanvas.width = suitRoughCanvas.width = size;
  suitAlbedoCanvas.height = suitNormalCanvas.height = suitRoughCanvas.height = size;

  const aCtx = suitAlbedoCanvas.getContext('2d');
  const nCtx = suitNormalCanvas.getContext('2d');
  const rCtx = suitRoughCanvas.getContext('2d');

  // Base alpine crimson racing suit across front & back (u=0/1 back, u=0.5 front)
  aCtx.fillStyle = '#cc3222';
  aCtx.fillRect(0, 0, size, size);

  // Dark charcoal articulated side gusset panels cleanly on left & right flanks (u=0.25, u=0.75)
  aCtx.fillStyle = '#1b2433';
  aCtx.fillRect(92, 0, 76, size);
  aCtx.fillRect(size - 168, 0, 76, size);

  // Crisp alpine white upper-shoulder / back-yoke racing chevron & gold race piping
  aCtx.fillStyle = '#f2f6fb';
  aCtx.fillRect(0, 62, size, 42);
  aCtx.fillStyle = '#f0b636';
  aCtx.fillRect(0, 104, size, 9);
  aCtx.fillRect(88, 0, 5, size);
  aCtx.fillRect(168, 0, 5, size);
  aCtx.fillRect(size - 173, 0, 5, size);
  aCtx.fillRect(size - 93, 0, 5, size);

  // Horizontal tailored contour seam bands
  aCtx.strokeStyle = 'rgba(12, 18, 28, 0.52)';
  aCtx.lineWidth = 3;
  for (const sy of [113, 236, 368]) {
    aCtx.beginPath();
    aCtx.moveTo(0, sy);
    aCtx.lineTo(size, sy);
    aCtx.stroke();
  }

  // Fine dashed stitched seam accents along flank panel joints
  aCtx.strokeStyle = 'rgba(242, 247, 254, 0.50)';
  aCtx.lineWidth = 1.6;
  aCtx.setLineDash([6, 5]);
  for (const sx of [82, 178, size - 178, size - 82]) {
    aCtx.beginPath();
    aCtx.moveTo(sx, 0);
    aCtx.lineTo(sx, size);
    aCtx.stroke();
  }
  aCtx.setLineDash([]);

  // Ripstop nylon weave micro-pattern into Albedo, NormalMap, and RoughnessMap (~0.75)
  const aImg = aCtx.getImageData(0, 0, size, size);
  const nImg = nCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const ripY = y % 8 === 0 ? 1.0 : 0.0;
    const seamY = Math.abs(y - 112) < 2 || Math.abs(y - 236) < 2 || Math.abs(y - 368) < 2 ? -0.8 : 0.0;
    for (let x = 0; x < size; x += 1) {
      const ripX = x % 8 === 0 ? 1.0 : 0.0;
      const seamX = Math.abs(x - 118) < 2 || Math.abs(x - (size - 118)) < 2 ? -0.8 : 0.0;
      const fineWeave = ((x + y) & 1) * 0.22 + (x % 2) * 0.14;
      const ripGrid = Math.max(ripX, ripY) * 0.46;
      const h = 0.5 + fineWeave + ripGrid + seamX + seamY;
      heights[y * size + x] = h;

      const p = (y * size + x) * 4;
      // Subtle ripstop grid tonal texture in albedo
      const tint = 0.94 + ripGrid * 0.10 + fineWeave * 0.08 + (seamX + seamY) * 0.12;
      aImg.data[p] = Math.max(0, Math.min(255, Math.round(aImg.data[p] * tint)));
      aImg.data[p + 1] = Math.max(0, Math.min(255, Math.round(aImg.data[p + 1] * tint)));
      aImg.data[p + 2] = Math.max(0, Math.min(255, Math.round(aImg.data[p + 2] * tint)));

      // Matte ripstop nylon roughness centered around ~0.75 (0.68..0.84)
      const rough = THREE.MathUtils.clamp(0.75 + (0.5 - ripGrid) * 0.10 - (seamX + seamY) * 0.06, 0.64, 0.86);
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
      const dx = (heights[y * size + x0] - heights[y * size + x1]) * 2.2;
      const dy = (heights[y0 * size + x] - heights[y1 * size + x]) * 2.2;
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

  // --- B. Matte Ripstop Ski Pants Albedo (charcoal navy with side race stripes & seams) ---
  const pantsCanvas = document.createElement('canvas');
  pantsCanvas.width = pantsCanvas.height = 256;
  const pCtx = pantsCanvas.getContext('2d');
  pCtx.fillStyle = '#182130';
  pCtx.fillRect(0, 0, 256, 256);
  pCtx.fillStyle = '#243044';
  pCtx.fillRect(28, 0, 74, 256);
  pCtx.fillRect(154, 0, 74, 256);
  pCtx.fillStyle = '#e8ecf2';
  pCtx.fillRect(120, 0, 14, 256);
  pCtx.fillStyle = '#d43d2b';
  pCtx.fillRect(114, 0, 6, 256);

  // --- C. Glossy Painted Carving Ski Top Sheet Livery ---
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

  // Racing chevrons & metallic trim lines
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
    pantsMap: wrapTex(pantsCanvas, true, 1, 1),
    skiMap: wrapTex(skiCanvas, true, 1, 1),
  };

  return cachedSkierTextures;
}

// ============================================================================
// 2. Sculpted Human-Silhouette Downhill Racer Rig
//    (LatheGeometry / ExtrudeGeometry / TubeGeometry — ZERO plain primitives)
// ============================================================================

/**
 * Helper to create a sculpted LatheGeometry from [radius, y] profile pairs
 * with optional elliptical X/Z anatomical shaping.
 */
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
 * Sculpted curved, cambered parabolic carving ski with beveled metallic edges.
 */
function createCamberedSkiGeometry(widthScale = 1.0, depth = 0.020) {
  const w = widthScale;
  const shape = new THREE.Shape();
  shape.moveTo(-0.049 * w, 0.88);
  shape.lineTo(0.049 * w, 0.88);
  shape.quadraticCurveTo(0.056 * w, 0.44, 0.041 * w, 0.0); // narrow carving waist
  shape.quadraticCurveTo(0.065 * w, -0.58, 0.063 * w, -0.84); // wide shovel
  shape.quadraticCurveTo(0.044 * w, -1.04, 0.0, -1.09); // pointed tip apex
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

  // Add realistic underfoot alpine camber arch + upturned rockered shovel tip & tail
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const z = pos.getZ(i);
    let y = pos.getY(i);

    // Subtle positive camber underfoot (-0.65..+0.65)
    if (z > -0.72 && z < 0.72) {
      const camber = Math.cos((z / 0.72) * Math.PI * 0.5) * 0.016;
      y += camber;
    }
    // Rockered upturned front shovel tip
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

/**
 * Sculpted extruded rigid alpine race boot lower shell (side profile extruded across foot width).
 */
function createBootFootGeometry() {
  const profile = new THREE.Shape();
  profile.moveTo(-0.16, 0.0); // heel lug
  profile.lineTo(0.17, 0.0); // toe lug
  profile.lineTo(0.17, 0.036); // toe lip
  profile.quadraticCurveTo(0.13, 0.072, 0.05, 0.088); // instep ramp
  profile.lineTo(-0.02, 0.12); // ankle throat
  profile.lineTo(-0.13, 0.115); // heel counter top
  profile.quadraticCurveTo(-0.165, 0.06, -0.16, 0.0);

  const geo = new THREE.ExtrudeGeometry(profile, {
    depth: 0.094,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 2,
  });
  // Align boot forward along -Z and center X
  geo.translate(0, 0, -0.047);
  geo.rotateY(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted extruded metallic binding toe/heel chassis & wire brake arms.
 */
function createSkiAssembly(side, materials, sharedGeos) {
  const skiGroup = new THREE.Group();
  skiGroup.name = side < 0 ? 'SkiLeft' : 'SkiRight';

  // Glossy cambered carving ski topsheet
  const deck = new THREE.Mesh(sharedGeos.skiDeck, materials.skiTop);
  deck.castShadow = true;
  skiGroup.add(deck);

  // Sharp beveled metallic steel carving edges visible along underside/flanks
  const steelEdge = new THREE.Mesh(sharedGeos.skiEdge, materials.steelEdge);
  steelEdge.position.y = -0.004;
  skiGroup.add(steelEdge);

  // Metallic World Cup alpine racing binding assembly
  const riserGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.035, -0.26);
      s.lineTo(0.035, -0.26);
      s.lineTo(0.032, 0.27);
      s.lineTo(-0.032, 0.27);
      s.closePath();
      return s;
    })(),
    { depth: 0.018, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 },
  );
  riserGeo.rotateX(Math.PI * 0.5);
  const riser = new THREE.Mesh(riserGeo, materials.bindingDark);
  riser.position.y = 0.046;
  skiGroup.add(riser);

  // Sculpted metallic toe binding housing + angled release jaws
  const toeMesh = new THREE.Mesh(sharedGeos.toeHousing, materials.metal);
  toeMesh.position.set(0, 0.046, -0.21);
  toeMesh.castShadow = true;
  skiGroup.add(toeMesh);

  // Sculpted metallic heel turret + step-in release lever
  const heelMesh = new THREE.Mesh(sharedGeos.heelTurret, materials.metal);
  heelMesh.position.set(0, 0.046, 0.21);
  heelMesh.castShadow = true;
  skiGroup.add(heelMesh);

  // Twin curved wire ski-brake arms tucked cleanly beside the heel binding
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

  // Rigid alpine race boot locked into bindings
  const bootFoot = new THREE.Mesh(sharedGeos.bootFoot, materials.boot);
  bootFoot.position.set(0, 0.044, -0.01);
  bootFoot.castShadow = true;
  skiGroup.add(bootFoot);

  // Contoured flared boot shin cuff (LatheGeometry)
  const bootCuff = new THREE.Mesh(sharedGeos.bootCuff, materials.boot);
  bootCuff.position.set(0, 0.135, 0.052);
  bootCuff.rotation.x = -0.26;
  bootCuff.castShadow = true;
  skiGroup.add(bootCuff);

  // High-visibility gold power strap + 3 metallic micro-buckles
  const strap = new THREE.Mesh(sharedGeos.bootStrap, materials.accent);
  strap.position.set(0, 0.315, 0.006);
  strap.rotation.x = -0.26;
  skiGroup.add(strap);

  for (const [by, bz] of [
    [0.125, -0.04],
    [0.205, 0.032],
    [0.265, 0.018],
  ]) {
    const buckleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.058, by, bz),
      new THREE.Vector3(0, by + 0.008, bz - 0.058),
      new THREE.Vector3(0.058, by, bz),
    ]);
    const buckle = new THREE.Mesh(
      new THREE.TubeGeometry(buckleCurve, 8, 0.0065, 6, false),
      materials.metal,
    );
    skiGroup.add(buckle);
  }

  return skiGroup;
}

/**
 * Angled bent World Cup downhill racing pole with sculpted grip, wrist strap,
 * curved aerodynamic shaft, conical snow basket, and carbide tip.
 */
function createBentRacingPole(side, materials) {
  const poleGroup = new THREE.Group();

  // Sculpted ergonomic rubber handle grip (LatheGeometry)
  const gripGeo = createSculptedLathe(
    [
      [0.004, 0.07],
      [0.024, 0.058],
      [0.020, 0.025],
      [0.017, -0.02],
      [0.021, -0.055],
      [0.015, -0.09],
      [0.009, -0.105],
    ],
    12,
    0.92,
    1.12,
  );
  const grip = new THREE.Mesh(gripGeo, materials.bindingDark);
  poleGroup.add(grip);

  // Woven nylon wrist strap looping around the skier's gloved hand
  const strapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.048, 0.012),
    new THREE.Vector3(side * 0.038, 0.042, 0.078),
    new THREE.Vector3(side * 0.024, -0.018, 0.088),
    new THREE.Vector3(0, 0.022, 0.016),
  ]);
  const wristStrap = new THREE.Mesh(
    new THREE.TubeGeometry(strapCurve, 14, 0.0055, 6, true),
    materials.accent,
  );
  poleGroup.add(wristStrap);

  // World Cup bent aerodynamic downhill racing pole shaft (curves around hips/flanks!)
  const shaftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.095, 0),
    new THREE.Vector3(-side * 0.025, -0.34, 0.085),
    new THREE.Vector3(-side * 0.075, -0.68, 0.135),
    new THREE.Vector3(-side * 0.045, -0.98, 0.075),
    new THREE.Vector3(0, -1.24, 0.01),
  ]);
  const shaft = new THREE.Mesh(
    new THREE.TubeGeometry(shaftCurve, 18, 0.0075, 8, false),
    materials.metal,
  );
  shaft.castShadow = true;
  poleGroup.add(shaft);

  // Conical alpine aerodynamic snow basket (LatheGeometry)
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
 * Adds sun-angle directional reflection & alpine sky/snow shadow-side bounce
 * so the skier's suit, helmet, boots, and skis visibly catch sunlight based on
 * where the sun hits the body as the racer carves and tucks.
 */
function applySunBodyReflection(
  material,
  sunDirection,
  {
    cacheKey = 'skier-sun-refl',
    rimStrength = 0.42,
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
        '#include <begin_vertex>',
        `#include <begin_vertex>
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

        // Warm golden sun reflection gliding across sun-facing shoulders, suit & gear
        reflectedLight.directSpecular +=
          vec3(1.22, 1.06, 0.84) * (skFresnel * skSunFace * uBodyRimStrength + skSpec * uBodySpecStrength);

        // Cool icy-blue sky & snow bounce reflection on the shadowed side of the body
        float skShadowRim = (1.0 - skSunFace) * skFresnel;
        reflectedLight.indirectSpecular += vec3(0.50, 0.74, 1.12) * skShadowRim * uBodyBounceStrength;`,
      );
  };
  return material;
}

/**
 * Builds the complete sculpted human-silhouette downhill ski racer rig.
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
        clearcoat: 0.24,
        clearcoatRoughness: 0.42,
        envMapIntensity: 0.95,
      }),
      sunDirection,
      { cacheKey: 'skier-suit', rimStrength: 0.56, specStrength: 0.42, specPower: 22.0, bounceStrength: 0.26 },
    ),
    pants: applySunBodyReflection(
      new THREE.MeshPhysicalMaterial({
        map: textures.pantsMap,
        normalMap: textures.suitNormal,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: textures.suitRough,
        roughness: 0.70,
        metalness: 0.04,
        sheen: 0.58,
        sheenRoughness: 0.38,
        sheenColor: new THREE.Color(0xffdfba),
        clearcoat: 0.18,
        clearcoatRoughness: 0.48,
        envMapIntensity: 0.82,
      }),
      sunDirection,
      { cacheKey: 'skier-pants', rimStrength: 0.46, specStrength: 0.32, specPower: 20.0, bounceStrength: 0.24 },
    ),
    gaiter: new THREE.MeshStandardMaterial({
      color: 0x141b26,
      normalMap: textures.suitNormal,
      normalScale: new THREE.Vector2(1.3, 1.3),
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
      { cacheKey: 'skier-boot', rimStrength: 0.52, specStrength: 0.55, specPower: 42.0, bounceStrength: 0.28 },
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
      { cacheKey: 'skier-ski', rimStrength: 0.48, specStrength: 0.65, specPower: 56.0, bounceStrength: 0.30 },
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
      { cacheKey: 'skier-accent', rimStrength: 0.42, specStrength: 0.45, specPower: 38.0, bounceStrength: 0.20 },
    ),
    helmet: applySunBodyReflection(
      new THREE.MeshPhysicalMaterial({
        color: 0x0f1928,
        roughness: 0.09,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.65,
      }),
      sunDirection,
      { cacheKey: 'skier-helmet', rimStrength: 0.64, specStrength: 0.78, specPower: 64.0, bounceStrength: 0.34 },
    ),
    // Iridescent chrome/amber reflective ski goggles reflecting the real moving sky PMREM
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
        color: 0x1c2534,
        roughness: 0.32,
        metalness: 0.26,
        clearcoat: 0.55,
        clearcoatRoughness: 0.24,
        envMapIntensity: 1.05,
      }),
      sunDirection,
      { cacheKey: 'skier-armor', rimStrength: 0.48, specStrength: 0.48, specPower: 36.0, bounceStrength: 0.24 },
    ),
    glove: new THREE.MeshStandardMaterial({
      color: 0x181f29,
      normalMap: textures.suitNormal,
      roughness: 0.58,
      metalness: 0.08,
    }),
    metal: new THREE.MeshStandardMaterial({
      color: 0xd6e1ee,
      roughness: 0.20,
      metalness: 0.92,
      envMapIntensity: 1.4,
    }),
  };

  // Shared sculpted geometries for skis, bindings, boots, and limbs
  const sharedGeos = {
    skiDeck: createCamberedSkiGeometry(1.0, 0.020),
    skiEdge: createCamberedSkiGeometry(1.045, 0.008),
    bootFoot: createBootFootGeometry(),
    bootCuff: createSculptedLathe(
      [
        [0.056, 0.0],
        [0.060, 0.06],
        [0.064, 0.14],
        [0.072, 0.21],
        [0.068, 0.23],
      ],
      14,
      0.95,
      1.12,
    ),
    bootStrap: createSculptedLathe(
      [
        [0.071, 0.0],
        [0.074, 0.02],
        [0.074, 0.045],
        [0.071, 0.05],
      ],
      14,
      0.96,
      1.12,
    ),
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
  root.name = 'ArticulatedSkier';

  const slopePivot = new THREE.Group();
  root.add(slopePivot);

  const leanPivot = new THREE.Group();
  slopePivot.add(leanPivot);

  // Left & Right Cambered Carving Skis + Metallic Bindings + Race Boots
  const skiLeft = createSkiAssembly(-1, materials, sharedGeos);
  const skiRight = createSkiAssembly(1, materials, sharedGeos);
  skiLeft.position.set(-0.20, 0, 0);
  skiRight.position.set(0.20, 0, 0);
  slopePivot.add(skiLeft, skiRight);

  // Sculpted Anatomical Pelvis / Hip Core (LatheGeometry)
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.96, 0.06);
  leanPivot.add(pelvis);

  const pelvisGeo = createSculptedLathe(
    [
      [0.01, -0.11],
      [0.145, -0.075],
      [0.175, -0.01],
      [0.168, 0.065],
      [0.150, 0.11],
    ],
    18,
    1.12,
    0.76,
  );
  const pelvisMesh = new THREE.Mesh(pelvisGeo, materials.pants);
  pelvisMesh.castShadow = true;
  pelvis.add(pelvisMesh);

  // Sculpted Thigh, Hard-Shell Knee Pad & Calf Builder
  const thighGeo = createSculptedLathe(
    [
      [0.066, -0.44],
      [0.075, -0.34],
      [0.089, -0.20],
      [0.098, -0.06],
      [0.086, 0.02],
      [0.02, 0.04],
    ],
    16,
    0.96,
    1.08,
  );

  const calfGeo = createSculptedLathe(
    [
      [0.056, -0.41],
      [0.062, -0.30],
      [0.077, -0.15],
      [0.072, -0.04],
      [0.058, 0.02],
    ],
    16,
    0.95,
    1.06,
  );

  const kneePadGeo = (() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.075);
    s.quadraticCurveTo(0.066, 0.055, 0.062, -0.015);
    s.quadraticCurveTo(0.050, -0.075, 0, -0.085);
    s.quadraticCurveTo(-0.050, -0.075, -0.062, -0.015);
    s.quadraticCurveTo(-0.066, 0.055, 0, 0.075);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.010,
      bevelSegments: 2,
    });
    g.translate(0, 0, -0.082);
    return g;
  })();

  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.145, -0.045, 0);
    pelvis.add(hip);

    const thigh = new THREE.Mesh(thighGeo, materials.pants);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.43, 0);
    hip.add(knee);

    const kneePad = new THREE.Mesh(kneePadGeo, materials.armor);
    kneePad.castShadow = true;
    knee.add(kneePad);

    const calf = new THREE.Mesh(calfGeo, materials.pants);
    calf.castShadow = true;
    knee.add(calf);

    return { hip, knee };
  }

  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // Sculpted Anatomical Athletic Torso (LatheGeometry with shoulder-to-waist taper)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.085, 0);
  pelvis.add(torsoPivot);

  const torsoGeo = createSculptedLathe(
    [
      [0.148, 0.0],
      [0.156, 0.12],
      [0.174, 0.24],
      [0.198, 0.38],
      [0.214, 0.49],
      [0.185, 0.55],
      [0.105, 0.58],
    ],
    22,
    1.16,
    0.78,
  );
  const torsoMesh = new THREE.Mesh(torsoGeo, materials.suit);
  torsoMesh.castShadow = true;
  torsoPivot.add(torsoMesh);

  // Sculpted aerodynamic racing spine protector / back fairing (ExtrudeGeometry)
  const spineShape = new THREE.Shape();
  spineShape.moveTo(0, 0.18);
  spineShape.quadraticCurveTo(0.115, 0.15, 0.102, -0.05);
  spineShape.quadraticCurveTo(0.082, -0.19, 0, -0.21);
  spineShape.quadraticCurveTo(-0.082, -0.19, -0.102, -0.05);
  spineShape.quadraticCurveTo(-0.115, 0.15, 0, 0.18);

  const spineGeo = new THREE.ExtrudeGeometry(spineShape, {
    depth: 0.048,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 3,
  });
  const spinePack = new THREE.Mesh(spineGeo, materials.armor);
  spinePack.position.set(0, 0.34, 0.125);
  spinePack.castShadow = true;
  torsoPivot.add(spinePack);

  // Subtle metallic zipper/trim spine accent
  const spineAccentCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.50, 0.175),
    new THREE.Vector3(0, 0.34, 0.196),
    new THREE.Vector3(0, 0.16, 0.170),
  ]);
  const spineAccent = new THREE.Mesh(
    new THREE.TubeGeometry(spineAccentCurve, 10, 0.011, 6, false),
    materials.accent,
  );
  torsoPivot.add(spineAccent);

  // Head + Knit Neck Gaiter + Sculpted Aero Helmet + Iridescent Curved Ski Goggles
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.585, -0.015);
  torsoPivot.add(headPivot);

  // Thermal neck gaiter / balaclava bridging collar cleanly into helmet base
  const gaiterGeo = createSculptedLathe(
    [
      [0.098, -0.025],
      [0.084, 0.025],
      [0.080, 0.075],
      [0.098, 0.125],
      [0.108, 0.155],
    ],
    18,
    0.92,
    1.04,
  );
  const gaiter = new THREE.Mesh(gaiterGeo, materials.gaiter);
  gaiter.castShadow = true;
  headPivot.add(gaiter);

  // Sculpted FIS Aerodynamic Downhill Racing Helmet Shell (LatheGeometry)
  const helmetGeo = createSculptedLathe(
    [
      [0.108, 0.068],
      [0.146, 0.095],
      [0.156, 0.148],
      [0.152, 0.205],
      [0.126, 0.262],
      [0.072, 0.296],
      [0.005, 0.306],
    ],
    24,
    0.96,
    1.14,
  );
  const helmet = new THREE.Mesh(helmetGeo, materials.helmet);
  helmet.position.set(0, 0, 0.015);
  helmet.castShadow = true;
  headPivot.add(helmet);

  // Sculpted aerodynamic rear spoiler ridge & racing stripe along crown
  const aeroCrestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.245, -0.142),
    new THREE.Vector3(0, 0.308, -0.02),
    new THREE.Vector3(0, 0.278, 0.125),
    new THREE.Vector3(0, 0.185, 0.186),
  ]);
  const aeroCrest = new THREE.Mesh(
    new THREE.TubeGeometry(aeroCrestCurve, 16, 0.016, 8, false),
    materials.accent,
  );
  headPivot.add(aeroCrest);

  // Sculpted contoured helmet ear shields + rear metallic goggle retention clip
  const earShieldGeo = createSculptedLathe(
    [
      [0.01, 0.0],
      [0.056, 0.012],
      [0.048, 0.032],
      [0.005, 0.040],
    ],
    12,
    0.85,
    1.18,
  );
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earShieldGeo, materials.armor);
    ear.rotation.z = side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
    ear.position.set(side * 0.132, 0.115, 0.025);
    headPivot.add(ear);
  }

  // Wrap-around curved reflective toric ski goggles (LatheGeometry arc slice!)
  const goggleLensGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.148, 0.122),
      new THREE.Vector2(0.158, 0.152),
      new THREE.Vector2(0.156, 0.184),
      new THREE.Vector2(0.146, 0.204),
    ],
    22,
    Math.PI * 0.65,
    Math.PI * 0.70,
  );
  const goggleLens = new THREE.Mesh(goggleLensGeo, materials.goggles);
  goggleLens.position.set(0, 0, -0.016);
  headPivot.add(goggleLens);

  const goggleFrameGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.144, 0.114),
      new THREE.Vector2(0.153, 0.158),
      new THREE.Vector2(0.143, 0.212),
    ],
    22,
    Math.PI * 0.63,
    Math.PI * 0.74,
  );
  const goggleFrame = new THREE.Mesh(goggleFrameGeo, materials.bindingDark);
  goggleFrame.position.set(0, 0, -0.013);
  headPivot.add(goggleFrame);

  // Elastic racing goggle strap hugging helmet circumference
  const strapLoopPts = [];
  for (let i = 0; i <= 20; i += 1) {
    const a = (i / 20) * Math.PI * 2;
    strapLoopPts.push(new THREE.Vector3(Math.sin(a) * 0.150, 0.162 + Math.cos(a) * 0.01, Math.cos(a) * 0.174 + 0.014));
  }
  const goggleStrap = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapLoopPts, true), 28, 0.015, 6, true),
    materials.accent,
  );
  headPivot.add(goggleStrap);

  // Sculpted Arms, Armored Forearms, Gloved Hands & Bent Downhill Racing Poles
  const shoulderCapGeo = createSculptedLathe(
    [
      [0.01, 0.072],
      [0.068, 0.052],
      [0.076, 0.0],
      [0.062, -0.045],
    ],
    14,
  );

  const upperArmGeo = createSculptedLathe(
    [
      [0.052, -0.27],
      [0.059, -0.18],
      [0.066, -0.08],
      [0.060, 0.0],
    ],
    14,
    0.96,
    1.04,
  );

  const forearmGeo = createSculptedLathe(
    [
      [0.040, -0.255],
      [0.046, -0.16],
      [0.055, -0.06],
      [0.050, 0.01],
    ],
    14,
  );

  const gloveGeo = (() => {
    const s = new THREE.Shape();
    s.moveTo(-0.036, 0.045);
    s.lineTo(0.036, 0.045);
    s.quadraticCurveTo(0.048, -0.01, 0.034, -0.065);
    s.quadraticCurveTo(0, -0.082, -0.034, -0.065);
    s.quadraticCurveTo(-0.048, -0.01, -0.036, 0.045);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.010,
      bevelSegments: 2,
    });
    g.translate(0, 0, -0.024);
    g.rotateX(Math.PI * 0.35);
    return g;
  })();

  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.245, 0.495, 0);
    torsoPivot.add(shoulder);

    const cap = new THREE.Mesh(shoulderCapGeo, materials.suit);
    cap.castShadow = true;
    shoulder.add(cap);

    const upperArm = new THREE.Mesh(upperArmGeo, materials.suit);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.275, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(forearmGeo, materials.suit);
    forearm.castShadow = true;
    elbow.add(forearm);

    // Sculpted speed-suit forearm guard
    const guardCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.036, -0.03, -0.02),
      new THREE.Vector3(side * 0.042, -0.12, -0.025),
      new THREE.Vector3(side * 0.034, -0.21, -0.018),
    ]);
    const guard = new THREE.Mesh(
      new THREE.TubeGeometry(guardCurve, 8, 0.018, 6, false),
      materials.armor,
    );
    elbow.add(guard);

    const hand = new THREE.Group();
    hand.position.set(0, -0.26, 0);
    elbow.add(hand);

    const glove = new THREE.Mesh(gloveGeo, materials.glove);
    glove.castShadow = true;
    hand.add(glove);

    const pole = createBentRacingPole(side, materials);
    hand.add(pole);

    return { shoulder, elbow, hand, pole };
  }

  const armL = buildArm(-1);
  const armR = buildArm(1);

  root.traverse((node) => {
    if (node.isMesh && node.castShadow) {
      node.receiveShadow = true;
    }
  });

  function dispose() {
    root.traverse((node) => {
      if (node.isMesh) node.geometry?.dispose();
    });
    Object.values(sharedGeos).forEach((g) => g.dispose());
    Object.values(materials).forEach((m) => m.dispose());
  }

  return {
    root,
    slopePivot,
    leanPivot,
    pelvis,
    legL,
    legR,
    torsoPivot,
    headPivot,
    armL,
    armR,
    skiLeft,
    skiRight,
    dispose,
  };
}

// ============================================================================
// 3. Deep Carved Dual Ski Tracks (4-Strip Recessed Groove + Raised Snow Rims)
// ============================================================================

function createSingleSkiTrail(maxPoints = 300) {
  const vertsPerSample = 4;
  const vertexCount = maxPoints * vertsPerSample;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 4);
  const indices = new Uint16Array((maxPoints - 1) * 18);

  let ptr = 0;
  for (let i = 0; i < maxPoints - 1; i += 1) {
    const a = i * vertsPerSample;
    const b = (i + 1) * vertsPerSample;
    for (let strip = 0; strip < 3; strip += 1) {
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
  const colAttr = new THREE.BufferAttribute(colors, 4);
  colAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('color', colAttr);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));

  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  const samples = [];

  function clear() {
    samples.length = 0;
    geometry.setDrawRange(0, 0);
  }

  function pushSample(centerPos, rightVec, normalVec, halfWidth, intensity, isBreak = false) {
    samples.push({
      x: centerPos.x + normalVec.x * 0.048,
      y: centerPos.y + normalVec.y * 0.048,
      z: centerPos.z + normalVec.z * 0.048,
      nx: normalVec.x,
      ny: normalVec.y,
      nz: normalVec.z,
      rx: rightVec.x * (isBreak ? 0 : halfWidth),
      ry: rightVec.y * (isBreak ? 0 : halfWidth),
      rz: rightVec.z * (isBreak ? 0 : halfWidth),
      intensity: isBreak ? 0 : intensity,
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
      const vBase = i * 12;
      const cBase = i * 16;

      const lipLift = s.isBreak ? 0 : 0.048 * s.intensity;
      const grooveDepth = s.isBreak ? 0 : -0.016;

      // Outer pushed sunlit snow berm + recessed cool blue-violet carved edge groove
      positions[vBase + 0] = s.x - s.rx * 1.65 + s.nx * lipLift;
      positions[vBase + 1] = s.y - s.ry * 1.65 + s.ny * lipLift;
      positions[vBase + 2] = s.z - s.rz * 1.65 + s.nz * lipLift;

      positions[vBase + 3] = s.x - s.rx * 0.62 + s.nx * grooveDepth;
      positions[vBase + 4] = s.y - s.ry * 0.62 + s.ny * grooveDepth;
      positions[vBase + 5] = s.z - s.rz * 0.62 + s.nz * grooveDepth;

      positions[vBase + 6] = s.x + s.rx * 0.62 + s.nx * grooveDepth;
      positions[vBase + 7] = s.y + s.ry * 0.62 + s.ny * grooveDepth;
      positions[vBase + 8] = s.z + s.rz * 0.62 + s.nz * grooveDepth;

      positions[vBase + 9] = s.x + s.rx * 1.65 + s.nx * lipLift;
      positions[vBase + 10] = s.y + s.ry * 1.65 + s.ny * lipLift;
      positions[vBase + 11] = s.z + s.rz * 1.65 + s.nz * lipLift;

      const ageRatio = i / (len - 1);
      const tailFade = Math.min(1, ageRatio * 4.0);
      const prevBreak = i > 0 && samples[i - 1].isBreak;
      const nextBreak = i < len - 1 && samples[i + 1].isBreak;
      const alpha = s.isBreak || prevBreak || nextBreak ? 0 : tailFade * s.intensity;

      const lipR = 0.99;
      const lipG = 0.98;
      const lipB = 0.96;
      const lipA = alpha * 0.48;

      const trR = 0.26;
      const trG = 0.39;
      const trB = 0.66;

      colors[cBase + 0] = lipR;
      colors[cBase + 1] = lipG;
      colors[cBase + 2] = lipB;
      colors[cBase + 3] = lipA;

      colors[cBase + 4] = trR;
      colors[cBase + 5] = trG;
      colors[cBase + 6] = trB;
      colors[cBase + 7] = alpha;

      colors[cBase + 8] = trR;
      colors[cBase + 9] = trG;
      colors[cBase + 10] = trB;
      colors[cBase + 11] = alpha;

      colors[cBase + 12] = lipR;
      colors[cBase + 13] = lipG;
      colors[cBase + 14] = lipB;
      colors[cBase + 15] = lipA;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    geometry.setDrawRange(0, (len - 1) * 18);
  }

  function dispose() {
    geometry.dispose();
    material.dispose();
  }

  return { mesh, pushSample, clear, dispose };
}

function createDualSkiTrails() {
  const left = createSingleSkiTrail(300);
  const right = createSingleSkiTrail(300);
  const group = new THREE.Group();
  group.name = 'SkiCarveTrails';
  group.add(left.mesh, right.mesh);

  let wasGrounded = false;
  const lastSamplePos = new THREE.Vector3(Infinity, Infinity, Infinity);
  const tmpLeft = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();

  function update(skierPos, rightVec, normalVec, grounded, carveStrength, brakeStrength) {
    if (!grounded) {
      if (wasGrounded) {
        tmpLeft.copy(skierPos).addScaledVector(rightVec, -0.20);
        tmpRight.copy(skierPos).addScaledVector(rightVec, 0.20);
        left.pushSample(tmpLeft, rightVec, normalVec, 0, 0, true);
        right.pushSample(tmpRight, rightVec, normalVec, 0, 0, true);
        wasGrounded = false;
      }
      return;
    }

    const distSq = skierPos.distanceToSquared(lastSamplePos);
    if (wasGrounded && distSq < 0.24) return;

    lastSamplePos.copy(skierPos);
    const edgeLoad = Math.min(1, carveStrength * 0.9 + brakeStrength * 0.95);
    const halfWidth = 0.095 + edgeLoad * 0.135;
    const intensity = 0.62 + edgeLoad * 0.36;

    tmpLeft.copy(skierPos).addScaledVector(rightVec, -0.20);
    tmpRight.copy(skierPos).addScaledVector(rightVec, 0.20);
    tmpLeft.y = getTerrainHeight(tmpLeft.x, tmpLeft.z);
    tmpRight.y = getTerrainHeight(tmpRight.x, tmpRight.z);

    if (!wasGrounded) {
      left.pushSample(tmpLeft, rightVec, normalVec, 0, 0, true);
      right.pushSample(tmpRight, rightVec, normalVec, 0, 0, true);
    }

    left.pushSample(tmpLeft, rightVec, normalVec, halfWidth, intensity, false);
    right.pushSample(tmpRight, rightVec, normalVec, halfWidth, intensity, false);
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
    const burstCount = Math.min(54, Math.round(20 + intensity * 34));
    for (let i = 0; i < burstCount; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = (Math.random() - 0.5) * 1.6;
      const outSpeed = (2.4 + Math.random() * 5.0) * (0.65 + intensity * 0.75);
      const ox = pos.x + rightVec.x * side * (0.20 + Math.random() * 0.22);
      const oy = pos.y + 0.10 + Math.random() * 0.15;
      const oz = pos.z + rightVec.z * side * (0.20 + Math.random() * 0.22);

      spawnParticle(
        ox,
        oy,
        oz,
        skierVel.x * 0.35 + rightVec.x * side * outSpeed + spread,
        1.8 + Math.random() * 3.4 * intensity,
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
      // Dense rooster-tail snow spray kicking sharply off ski edges on carves & braking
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

        const ox = skierPos.x + rightVec.x * skiSide * 0.22 - fwdVec.x * (0.35 + alongSki);
        const oy = skierPos.y + 0.06 + Math.random() * 0.14;
        const oz = skierPos.z + rightVec.z * skiSide * 0.22 - fwdVec.z * (0.35 + alongSki);

        // Wind-blown lateral rooster tail opposite turn direction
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

      // Gentle ambient alpine cross-wind blowing powder plumes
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
    // Elongated soft blue-slate shadow hugging both skis & boot stance
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.52, 4, size * 0.5, size * 0.5, size * 0.48);
    grad.addColorStop(0.0, 'rgba(18, 34, 62, 0.58)');
    grad.addColorStop(0.38, 'rgba(22, 42, 76, 0.36)');
    grad.addColorStop(0.72, 'rgba(30, 52, 88, 0.12)');
    grad.addColorStop(1.0, 'rgba(30, 52, 88, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;

  const geometry = new THREE.PlaneGeometry(1.55, 2.35);
  geometry.rotateX(-Math.PI * 0.5);

  const material = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.78,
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

  function update(skierPos, terrainNormal, headingAngle, groundY) {
    const clearance = Math.max(0, skierPos.y - groundY);
    const fade = THREE.MathUtils.clamp(1.0 - clearance / 3.4, 0, 1);
    material.opacity = 0.76 * fade * fade;
    const spread = 1.0 + clearance * 0.22;
    mesh.scale.set(spread, 1, spread);
    mesh.position.set(
      skierPos.x + terrainNormal.x * 0.036,
      groundY + terrainNormal.y * 0.036,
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
// 6. Skier Physics, Dynamic IK-Style Posture & Kinematics Export
//    (Gameplay physics, controls, jumping & telemetry preserved identically)
// ============================================================================

export function createSkier(
  camera,
  controls,
  sunDirection = new THREE.Vector3(-0.7, 0.4, -0.5).normalize(),
) {
  const rig = buildSkierRig(sunDirection);
  const trails = createDualSkiTrails();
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

  function computeStartHeading(z) {
    const x0 = getCourseCenterX(z);
    const x1 = getCourseCenterX(z - 18);
    return Math.atan2(-(x1 - x0), 18);
  }

  function reset() {
    const startX = getCourseCenterX(START_Z);
    const startY = getTerrainHeight(startX, START_Z);
    pos.set(startX, startY, START_Z);

    heading = computeStartHeading(START_Z);
    fwd.set(-Math.sin(heading), 0, -Math.cos(heading)).normalize();
    right.set(Math.cos(heading), 0, -Math.sin(heading)).normalize();

    getTerrainNormal(startX, START_Z, normal);
    smoothNormal.copy(normal);

    vel.copy(fwd).multiplyScalar(11.5);
    const hAhead = getTerrainHeight(startX + fwd.x * 2, START_Z + fwd.z * 2);
    vel.y = ((hAhead - startY) / 2) * 11.5;

    grounded = true;
    coyoteTimer = 0.12;
    airTime = 0;
    carveAngle = 0;
    tuckAmount = 0.25;
    landingCompression = 0;
    landingCompVel = 0;
    bumpCompressionL = 0;
    bumpCompressionR = 0;
    prevGroundVy = vel.y;
    runTime = 0;
    finished = false;
    finishTime = 0;
    maxSpeedKmh = 0;

    trails.clear();
    spray.clear();
    controls?.reset();

    focusPoint.set(pos.x + fwd.x * 8, pos.y, pos.z + fwd.z * 8);
    updateRigPose(0.016, 0, 0, 11.5);
  }

  /**
   * Two-bone analytical IK-style hip/knee flexion keeping both boots solidly
   * grounded across independent left/right terrain snow bumps and carving lean.
   */
  function updateRigPose(dt, steerInput, brakeInput, speed) {
    rig.root.position.copy(pos);
    rig.root.rotation.set(0, heading, 0);
    contactShadow.update(pos, smoothNormal, heading, getTerrainHeight(pos.x, pos.z));

    const pitchSin = THREE.MathUtils.clamp(
      -(smoothNormal.x * fwd.x + smoothNormal.z * fwd.z),
      -0.65,
      0.65,
    );
    const targetPitch = grounded ? Math.asin(pitchSin) : THREE.MathUtils.clamp(vel.y * 0.025, -0.35, 0.28);
    rig.slopePivot.rotation.x = THREE.MathUtils.lerp(
      rig.slopePivot.rotation.x,
      targetPitch,
      1 - Math.exp(-dt * 12),
    );

    // High-speed aerodynamic egg-tuck when charging straight
    const speedFactor = THREE.MathUtils.clamp((speed - 10) / 24, 0, 1);
    const straightness = 1 - THREE.MathUtils.clamp(Math.abs(carveAngle) * 1.35 + brakeInput * 1.4, 0, 1);
    const targetTuck = grounded ? speedFactor * straightness : 0;
    tuckAmount = THREE.MathUtils.lerp(tuckAmount, targetTuck, 1 - Math.exp(-dt * 6.5));

    // Damped spring for landing impact shock absorption
    const springForce = -95.0 * landingCompression - 14.0 * landingCompVel;
    landingCompVel += springForce * dt;
    landingCompression = THREE.MathUtils.clamp(landingCompression + landingCompVel * dt, 0, 1.0);

    const airExtend = grounded ? 0 : THREE.MathUtils.clamp(airTime * 3.8, 0, 1);

    // Independent left/right ski terrain contact sampling for IK knee flexion over bumps
    const leftX = pos.x - right.x * 0.22;
    const leftZ = pos.z - right.z * 0.22;
    const rightX = pos.x + right.x * 0.22;
    const rightZ = pos.z + right.z * 0.22;
    const hL = getTerrainHeight(leftX, leftZ);
    const hR = getTerrainHeight(rightX, rightZ);
    const crossDelta = grounded ? THREE.MathUtils.clamp(hL - hR, -0.26, 0.26) : 0;

    // Slight independent vertical ski compliance on uneven snowpack
    rig.skiLeft.position.y = THREE.MathUtils.lerp(rig.skiLeft.position.y, Math.max(-0.08, Math.min(0.12, crossDelta * 0.5)), 1 - Math.exp(-dt * 16));
    rig.skiRight.position.y = THREE.MathUtils.lerp(rig.skiRight.position.y, Math.max(-0.08, Math.min(0.12, -crossDelta * 0.5)), 1 - Math.exp(-dt * 16));

    // Whole body leans sharply inward on carving turns
    const targetLean = -carveAngle * (0.48 + speedFactor * 0.24) * (grounded ? 1 : 0.35);
    rig.leanPivot.rotation.z = THREE.MathUtils.lerp(
      rig.leanPivot.rotation.z,
      targetLean,
      1 - Math.exp(-dt * 11.5),
    );

    // Sharp ski edging into turns + snowplow angle when braking
    const skiEdgeRoll = -carveAngle * 0.48 * (grounded ? 1 : 0.22);
    const snowplowYaw = brakeInput * 0.28 * (grounded ? 1 : 0);
    rig.skiLeft.rotation.set(0, -snowplowYaw, skiEdgeRoll);
    rig.skiRight.rotation.set(0, snowplowYaw, skiEdgeRoll);

    // Base athletic stance + low hips in speed tuck + landing impact compression
    const baseCrouch = THREE.MathUtils.clamp(
      0.32 +
        tuckAmount * 0.48 +
        Math.abs(carveAngle) * 0.22 +
        brakeInput * 0.18 +
        landingCompression * 0.55 -
        airExtend * 0.32,
      0.06,
      1.0,
    );

    // Independent left & right leg IK flexion driven by terrain cross-slope, bumps, and carving edge
    const carveAsym = carveAngle * 0.20 * (grounded ? 1 : 0);
    const bendL = THREE.MathUtils.clamp(baseCrouch - carveAsym + bumpCompressionL * 0.42 + crossDelta * 0.9, 0.05, 1.05);
    const bendR = THREE.MathUtils.clamp(baseCrouch + carveAsym + bumpCompressionR * 0.42 - crossDelta * 0.9, 0.05, 1.05);

    // Pelvis height tracks average leg flexion so boots stay seated in bindings
    const avgBend = (bendL + bendR) * 0.5;
    const thighLen = 0.43;
    const shinLen = 0.41;
    const legSpanL = Math.max(0.42, (thighLen + shinLen) * (1 - bendL * 0.38));
    const legSpanR = Math.max(0.42, (thighLen + shinLen) * (1 - bendR * 0.38));
    const pelvisY = 0.17 + Math.min(legSpanL, legSpanR) + airExtend * 0.08;
    const pelvisZ = 0.04 + avgBend * 0.11;
    rig.pelvis.position.set(0, pelvisY, pelvisZ);

    // Analytical two-bone law-of-cosines knee bend per leg
    function applyLegIK(leg, targetSpan) {
      const d = THREE.MathUtils.clamp(targetSpan, 0.34, thighLen + shinLen - 0.005);
      const cosKnee = THREE.MathUtils.clamp(
        (thighLen * thighLen + shinLen * shinLen - d * d) / (2 * thighLen * shinLen),
        -1,
        1,
      );
      const kneeInterior = Math.acos(cosKnee);
      const kneeBend = Math.PI - kneeInterior;
      const hipForward = kneeBend * 0.54 + 0.14;

      leg.hip.rotation.x = hipForward;
      leg.knee.rotation.x = -kneeBend;
    }

    applyLegIK(rig.legL, legSpanL);
    applyLegIK(rig.legR, legSpanR);

    // Torso drops low into tight aero tuck at speed; counter-angulates into turns
    const torsoForwardPitch = -(
      0.24 +
      tuckAmount * 0.92 +
      landingCompression * 0.28 +
      (bumpCompressionL + bumpCompressionR) * 0.08 -
      brakeInput * 0.18 -
      airExtend * 0.22
    );
    rig.torsoPivot.rotation.x = torsoForwardPitch;
    rig.torsoPivot.rotation.z = carveAngle * 0.22 * (grounded ? 1 : 0.1);
    rig.torsoPivot.rotation.y = -carveAngle * 0.26;

    // Head tracks smoothly down the fall line even in a full aero tuck
    rig.headPivot.rotation.x = -torsoForwardPitch * 0.80 - 0.06;
    rig.headPivot.rotation.y = -steerInput * 0.18;

    // Arms & bent downhill racing poles tuck tightly around flanks at high speed,
    // widen dynamically for carving balance, and counter-shift with turn direction
    const baseSpread =
      0.16 + Math.abs(carveAngle) * 0.38 + brakeInput * 0.26 + airExtend * 0.58 - tuckAmount * 0.12;
    const armForward = 0.44 + tuckAmount * 0.82 - airExtend * 0.20;

    rig.armL.shoulder.rotation.set(armForward - carveAngle * 0.14, 0, -(baseSpread + Math.max(0, -carveAngle) * 0.16));
    rig.armR.shoulder.rotation.set(armForward + carveAngle * 0.14, 0, baseSpread + Math.max(0, carveAngle) * 0.16);

    const elbowBend = 0.78 + tuckAmount * 0.96 - airExtend * 0.36;
    rig.armL.elbow.rotation.set(elbowBend, 0.22 * tuckAmount, 0.16);
    rig.armR.elbow.rotation.set(elbowBend, -0.22 * tuckAmount, -0.16);

    const poleBackAngle = -(armForward + elbowBend + 0.54 + tuckAmount * 0.44 - airExtend * 0.32);
    rig.armL.pole.rotation.set(poleBackAngle, 0, -0.12);
    rig.armR.pole.rotation.set(poleBackAngle, 0, 0.12);
  }

  function update(rawDelta) {
    const dt = Math.min(Math.max(rawDelta, 0.001), 0.05);
    const input = controls
      ? controls.update(dt)
      : { steer: 0, rawSteer: 0, brake: 0, consumeJump: () => false };

    if (paused) {
      return buildTelemetry(vel.length());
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
    getTerrainNormal(pos.x, pos.z, normal);

    if (grounded) {
      coyoteTimer = 0.12;
      airTime = 0;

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

      // Independent micro-bump flexion per leg over snow ripples
      const vertAccel = (tangentVy - prevGroundVy) / dt;
      const baseBump = THREE.MathUtils.clamp(-vertAccel * 0.020, 0, 0.85);
      const ripplePhase = pos.z * 0.45;
      const bumpLTarget = THREE.MathUtils.clamp(baseBump + Math.max(0, Math.sin(ripplePhase)) * 0.10 * Math.min(1, nextFwd / 18), 0, 0.9);
      const bumpRTarget = THREE.MathUtils.clamp(baseBump + Math.max(0, Math.sin(ripplePhase + 1.3)) * 0.10 * Math.min(1, nextFwd / 18), 0, 0.9);
      bumpCompressionL = THREE.MathUtils.lerp(bumpCompressionL, bumpLTarget, 1 - Math.exp(-dt * 11));
      bumpCompressionR = THREE.MathUtils.lerp(bumpCompressionR, bumpRTarget, 1 - Math.exp(-dt * 11));
      prevGroundVy = tangentVy;

      vel.set(vx, tangentVy, vz);

      if (wantsJump) {
        const speedBoost = Math.min(nextFwd * 0.14, 3.6);
        vel.y = Math.max(vel.y, 0) + 9.4 + speedBoost;
        grounded = false;
        coyoteTimer = 0;
        airTime = 0.02;
        spray.emitLandingBurst(pos, right, vel, 0.55);
      }
    } else {
      coyoteTimer = Math.max(0, coyoteTimer - dt);
      airTime += dt;
      bumpCompressionL = THREE.MathUtils.lerp(bumpCompressionL, 0, 1 - Math.exp(-dt * 8));
      bumpCompressionR = THREE.MathUtils.lerp(bumpCompressionR, 0, 1 - Math.exp(-dt * 8));

      if (wantsJump && coyoteTimer > 0) {
        const spd = Math.hypot(vel.x, vel.z);
        vel.y = Math.max(vel.y, 0) + 9.4 + Math.min(spd * 0.14, 3.6);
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
    getTerrainNormal(pos.x, pos.z, normal);

    if (grounded) {
      const clearance = pos.y - groundY;
      const slopeDrop = groundY - prevY;
      if (clearance > 0.28 && horizSpeed > 15.0 && slopeDrop < -0.15) {
        grounded = false;
        airTime = 0.02;
      } else {
        pos.y = groundY;
      }
    } else if (pos.y <= groundY && vel.y <= 0.5) {
      const impactSpeed = Math.max(0, -(vel.x * normal.x + vel.y * normal.y + vel.z * normal.z));
      pos.y = groundY;
      grounded = true;

      const vDotN = vel.x * normal.x + vel.y * normal.y + vel.z * normal.z;
      if (vDotN < 0) vel.addScaledVector(normal, -vDotN);

      const scrub = THREE.MathUtils.clamp((impactSpeed - 4.0) * 0.015, 0, 0.22);
      vel.multiplyScalar(1 - scrub);

      const impactNorm = THREE.MathUtils.clamp(impactSpeed / 16.0, 0.15, 1.0);
      landingCompression = Math.min(1, landingCompression + impactNorm * 0.65);
      landingCompVel += impactNorm * 4.5;
      if (impactSpeed > 3.2) {
        spray.emitLandingBurst(pos, right, vel, impactNorm);
      }
      prevGroundVy = vel.y;
    }

    if (!finished && pos.z <= FINISH_Z) {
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
    trails.update(pos, right, smoothNormal, grounded, Math.abs(carveAngle), brakeInput);
    spray.update(dt, pos, fwd, right, vel, grounded, speed, carveAngle, brakeInput);

    // Shadow frustum focus centered tightly around the skier for razor-sharp shadows under skis & body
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
      shoulderY: pos.y + rig.pelvis.position.y + 0.45,
      speedMs: speed,
      speedKmh: Math.round(speed * 3.6),
      speedMph: Math.round(speed * 2.23694),
      altitudeMeters: Math.round(SUMMIT_ALTITUDE + pos.y),
      distanceMeters: Math.round(distanceRun),
      slopeDegrees: getTerrainSlopeDegrees(pos.x, pos.z),
      progressPct,
      runTime: finished ? finishTime : runTime,
      grounded,
      airborne: !grounded,
      tucking: grounded && tuckAmount > 0.55,
      finished,
      maxSpeedKmh: Math.round(maxSpeedKmh),
      maxSpeedMph: Math.round(maxSpeedKmh * 0.621371),
    };
  }

  reset();

  return {
    group,
    update,
    reset,
    getTelemetry() {
      return buildTelemetry(vel.length());
    },
    togglePause() {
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
