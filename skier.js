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
// 1. Procedural Articulated Skier Rig
// (Skis, bindings, boots, shins, knees, thighs, pelvis, torso, helmet, goggles, poles)
// ============================================================================

function createSkiAssembly(side, materials) {
  const skiGroup = new THREE.Group();
  skiGroup.name = side < 0 ? 'SkiLeft' : 'SkiRight';

  // Main shaped carving ski body (longitudinal along -Z forward)
  const deckGeo = new THREE.BoxGeometry(0.115, 0.026, 1.72);
  const deck = new THREE.Mesh(deckGeo, materials.skiTop);
  deck.position.set(0, 0.015, -0.04);
  deck.castShadow = true;
  skiGroup.add(deck);

  // Subtle metallic steel edge trim underneath
  const edgeGeo = new THREE.BoxGeometry(0.122, 0.012, 1.66);
  const edge = new THREE.Mesh(edgeGeo, materials.metal);
  edge.position.set(0, 0.006, -0.04);
  skiGroup.add(edge);

  // Racing accent stripe along topsheet
  const stripeGeo = new THREE.BoxGeometry(0.044, 0.028, 1.32);
  const stripe = new THREE.Mesh(stripeGeo, materials.accent);
  stripe.position.set(0, 0.016, -0.06);
  skiGroup.add(stripe);

  // Upturned curved carving ski shovel tip (front is -Z)
  const tipGeo = new THREE.BoxGeometry(0.118, 0.022, 0.30);
  const tip = new THREE.Mesh(tipGeo, materials.skiTop);
  tip.position.set(0, 0.068, -1.01);
  tip.rotation.x = 0.36;
  tip.castShadow = true;
  skiGroup.add(tip);

  // Slightly upturned twin-tip tail (+Z)
  const tailGeo = new THREE.BoxGeometry(0.106, 0.022, 0.16);
  const tail = new THREE.Mesh(tailGeo, materials.skiTop);
  tail.position.set(0, 0.032, 0.87);
  tail.rotation.x = -0.18;
  skiGroup.add(tail);

  // Alpine ski binding: toe piece & heel release unit
  const toeBind = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.044, 0.13), materials.binding);
  toeBind.position.set(0, 0.044, -0.22);
  toeBind.castShadow = true;
  skiGroup.add(toeBind);

  const heelBind = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.055, 0.16), materials.binding);
  heelBind.position.set(0, 0.05, 0.19);
  heelBind.castShadow = true;
  skiGroup.add(heelBind);

  // Rigid alpine racing boot shell mounted in the binding
  const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.082, 0.33), materials.boot);
  bootSole.position.set(0, 0.095, -0.01);
  bootSole.castShadow = true;
  skiGroup.add(bootSole);

  const bootCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.058, 0.21, 10), materials.boot);
  bootCuff.position.set(0, 0.21, 0.045);
  bootCuff.rotation.x = -0.22; // Forward racing boot flex
  bootCuff.castShadow = true;
  skiGroup.add(bootCuff);

  const buckleStrap = new THREE.Mesh(new THREE.BoxGeometry(0.132, 0.038, 0.132), materials.accent);
  buckleStrap.position.set(0, 0.27, 0.032);
  buckleStrap.rotation.x = -0.22;
  skiGroup.add(buckleStrap);

  return skiGroup;
}

function createPoleAssembly(materials) {
  const poleGroup = new THREE.Group();

  // Ergonomic grip in glove
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.02, 0.14, 8), materials.binding);
  grip.position.set(0, -0.02, 0);
  poleGroup.add(grip);

  // Carbon-alloy ski pole shaft extending downward/back
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.006, 1.18, 7), materials.metal);
  shaft.position.set(0, -0.64, 0);
  shaft.castShadow = true;
  poleGroup.add(shaft);

  // Alpine snow basket near pole tip
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.016, 10), materials.binding);
  basket.position.set(0, -1.14, 0);
  poleGroup.add(basket);

  return poleGroup;
}

function buildSkierRig() {
  const materials = {
    jacket: new THREE.MeshStandardMaterial({ color: 0xe6492d, roughness: 0.48, metalness: 0.04 }),
    jacketTrim: new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.42, metalness: 0.05 }),
    pants: new THREE.MeshStandardMaterial({ color: 0x1b2738, roughness: 0.68, metalness: 0.03 }),
    boot: new THREE.MeshStandardMaterial({ color: 0x249be8, roughness: 0.34, metalness: 0.14 }),
    binding: new THREE.MeshStandardMaterial({ color: 0x151a22, roughness: 0.42, metalness: 0.35 }),
    skiTop: new THREE.MeshStandardMaterial({ color: 0x142234, roughness: 0.28, metalness: 0.22 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xffc13b, roughness: 0.32, metalness: 0.18 }),
    helmet: new THREE.MeshStandardMaterial({ color: 0x131e2c, roughness: 0.32, metalness: 0.18 }),
    goggles: new THREE.MeshStandardMaterial({
      color: 0xffa828,
      roughness: 0.1,
      metalness: 0.85,
      emissive: 0x3b1800,
      emissiveIntensity: 0.25,
    }),
    glove: new THREE.MeshStandardMaterial({ color: 0x1c222b, roughness: 0.65, metalness: 0.05 }),
    pack: new THREE.MeshStandardMaterial({ color: 0x223044, roughness: 0.6, metalness: 0.08 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xcfdbe8, roughness: 0.28, metalness: 0.82 }),
  };

  const root = new THREE.Group();
  root.name = 'ArticulatedSkier';

  // Slope alignment pivot -> sideways carving lean pivot
  const slopePivot = new THREE.Group();
  root.add(slopePivot);

  const leanPivot = new THREE.Group();
  slopePivot.add(leanPivot);

  // Skis stay on the snow surface beneath the legs and roll onto their carving edges
  const skiLeft = createSkiAssembly(-1, materials);
  const skiRight = createSkiAssembly(1, materials);
  skiLeft.position.set(-0.20, 0, 0);
  skiRight.position.set(0.20, 0, 0);
  slopePivot.add(skiLeft, skiRight);

  // Pelvis / hip assembly (dynamically moves up/down with knee bend, tuck & landing)
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.96, 0.06);
  leanPivot.add(pelvis);

  const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.22), materials.pants);
  pelvisMesh.castShadow = true;
  pelvis.add(pelvisMesh);

  // Build articulated Left & Right Legs (Hip -> Thigh -> Knee -> Shin)
  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.16, -0.05, 0);
    pelvis.add(hip);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.34, 6, 10), materials.pants);
    thigh.position.set(0, -0.22, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.084, 10, 8), materials.pants);
    knee.add(kneePad);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.34, 6, 10), materials.pants);
    shin.position.set(0, -0.21, 0);
    shin.castShadow = true;
    knee.add(shin);

    return { hip, knee };
  }

  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // Leaning Torso Pivot
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.09, 0);
  pelvis.add(torsoPivot);

  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.185, 0.34, 8, 12), materials.jacket);
  chest.scale.set(1.16, 1.0, 0.78);
  chest.position.set(0, 0.30, 0);
  chest.castShadow = true;
  torsoPivot.add(chest);

  // Crisp alpine racing chest stripe & collar
  const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.295), materials.jacketTrim);
  chestStripe.position.set(0, 0.37, -0.005);
  torsoPivot.add(chestStripe);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.10, 10), materials.pants);
  collar.position.set(0, 0.56, -0.01);
  torsoPivot.add(collar);

  // Compact aero back protector pack
  const backPack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.10), materials.pack);
  backPack.position.set(0, 0.32, 0.155);
  backPack.castShadow = true;
  torsoPivot.add(backPack);

  // Head + Helmet + Mirrored Goggles
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.62, -0.02);
  torsoPivot.add(headPivot);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 14), materials.helmet);
  helmet.scale.set(0.95, 1.02, 1.08);
  helmet.position.set(0, 0.11, 0.01);
  helmet.castShadow = true;
  headPivot.add(helmet);

  const helmetStripe = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.28), materials.accent);
  helmetStripe.position.set(0, 0.18, 0.01);
  headPivot.add(helmetStripe);

  // Curved ski goggles sitting cleanly over the front face (-Z)
  const goggles = new THREE.Mesh(
    new THREE.CylinderGeometry(0.142, 0.142, 0.088, 16, 1, false, Math.PI * 0.66, Math.PI * 0.68),
    materials.goggles,
  );
  goggles.position.set(0, 0.105, -0.02);
  headPivot.add(goggles);

  const goggleStrap = new THREE.Mesh(new THREE.TorusGeometry(0.146, 0.018, 6, 18), materials.accent);
  goggleStrap.rotation.x = Math.PI * 0.5;
  goggleStrap.position.set(0, 0.11, 0.01);
  headPivot.add(goggleStrap);

  // Articulated Left & Right Arms + Gloves + Ski Poles
  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.24, 0.48, 0);
    torsoPivot.add(shoulder);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.22, 6, 8), materials.jacket);
    upperArm.position.set(0, -0.14, 0);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.21, 6, 8), materials.jacketTrim);
    forearm.position.set(0, -0.13, 0);
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Group();
    hand.position.set(0, -0.26, 0);
    elbow.add(hand);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), materials.glove);
    hand.add(glove);

    const pole = createPoleAssembly(materials);
    hand.add(pole);

    return { shoulder, elbow, hand, pole };
  }

  const armL = buildArm(-1);
  const armR = buildArm(1);

  function dispose() {
    root.traverse((node) => {
      if (node.isMesh) {
        node.geometry?.dispose();
      }
    });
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
// 2. Persistent Dual Ski Carve Trails (Dynamic Ribbon Meshes)
// ============================================================================

function createSingleSkiTrail(maxPoints = 260) {
  const vertexCount = maxPoints * 2;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 4);
  const indices = new Uint16Array((maxPoints - 1) * 6);

  for (let i = 0; i < maxPoints - 1; i += 1) {
    const v = i * 2;
    const idx = i * 6;
    indices[idx] = v;
    indices[idx + 1] = v + 2;
    indices[idx + 2] = v + 1;

    indices[idx + 3] = v + 1;
    indices[idx + 4] = v + 2;
    indices[idx + 5] = v + 3;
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
    opacity: 0.84,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;

  // Chronological ring buffer of points
  const samples = [];

  function clear() {
    samples.length = 0;
    geometry.setDrawRange(0, 0);
  }

  function pushSample(centerPos, rightVec, normalVec, halfWidth, intensity, isBreak = false) {
    samples.push({
      x: centerPos.x + normalVec.x * 0.055,
      y: centerPos.y + normalVec.y * 0.055,
      z: centerPos.z + normalVec.z * 0.055,
      rx: rightVec.x * (isBreak ? 0 : halfWidth),
      ry: rightVec.y * (isBreak ? 0 : halfWidth),
      rz: rightVec.z * (isBreak ? 0 : halfWidth),
      intensity: isBreak ? 0 : intensity,
      isBreak,
    });

    if (samples.length > maxPoints) {
      samples.shift();
    }

    const len = samples.length;
    if (len < 2) {
      geometry.setDrawRange(0, 0);
      return;
    }

    for (let i = 0; i < len; i += 1) {
      const s = samples[i];
      const vBase = i * 6;
      const cBase = i * 8;

      // Left ribbon edge
      positions[vBase] = s.x - s.rx;
      positions[vBase + 1] = s.y - s.ry;
      positions[vBase + 2] = s.z - s.rz;

      // Right ribbon edge
      positions[vBase + 3] = s.x + s.rx;
      positions[vBase + 4] = s.y + s.ry;
      positions[vBase + 5] = s.z + s.rz;

      // Smooth fade at oldest 25% of trail + clean zero alpha across airborne breaks
      const ageRatio = i / (len - 1);
      const tailFade = Math.min(1, ageRatio * 4.0);
      const prevBreak = i > 0 && samples[i - 1].isBreak;
      const nextBreak = i < len - 1 && samples[i + 1].isBreak;
      const alpha = s.isBreak || prevBreak || nextBreak ? 0 : tailFade * s.intensity;

      // Crisp recessed alpine glacier-blue snow trench color
      const r = 0.36;
      const g = 0.51;
      const b = 0.72;

      colors[cBase] = r;
      colors[cBase + 1] = g;
      colors[cBase + 2] = b;
      colors[cBase + 3] = alpha;

      colors[cBase + 4] = r;
      colors[cBase + 5] = g;
      colors[cBase + 6] = b;
      colors[cBase + 7] = alpha;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    geometry.setDrawRange(0, (len - 1) * 6);
  }

  function dispose() {
    geometry.dispose();
    material.dispose();
  }

  return { mesh, pushSample, clear, dispose };
}

function createDualSkiTrails() {
  const left = createSingleSkiTrail(280);
  const right = createSingleSkiTrail(280);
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
        // Terminate both trails cleanly at airborne launch
        tmpLeft.copy(skierPos).addScaledVector(rightVec, -0.20);
        tmpRight.copy(skierPos).addScaledVector(rightVec, 0.20);
        left.pushSample(tmpLeft, rightVec, normalVec, 0, 0, true);
        right.pushSample(tmpRight, rightVec, normalVec, 0, 0, true);
        wasGrounded = false;
      }
      return;
    }

    const distSq = skierPos.distanceToSquared(lastSamplePos);
    if (wasGrounded && distSq < 0.34) {
      return;
    }

    lastSamplePos.copy(skierPos);
    const edgeLoad = Math.min(1, carveStrength * 0.85 + brakeStrength * 0.9);
    const halfWidth = 0.105 + edgeLoad * 0.125;
    const intensity = 0.56 + edgeLoad * 0.40;

    tmpLeft.copy(skierPos).addScaledVector(rightVec, -0.20);
    tmpRight.copy(skierPos).addScaledVector(rightVec, 0.20);
    tmpLeft.y = getTerrainHeight(tmpLeft.x, tmpLeft.z);
    tmpRight.y = getTerrainHeight(tmpRight.x, tmpRight.z);

    if (!wasGrounded) {
      // Insert invisible break vertex before starting fresh touchdown track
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
// 3. Realistic Snow Spray Particle System
// ============================================================================

function createSnowPuffTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 2, size * 0.5, size * 0.5, size * 0.5);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.45, 'rgba(235, 245, 255, 0.65)');
    grad.addColorStop(0.8, 'rgba(210, 228, 248, 0.18)');
    grad.addColorStop(1.0, 'rgba(200, 220, 245, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createSnowSpray(maxParticles = 440) {
  const positions = new Float32Array(maxParticles * 3);
  const sizes = new Float32Array(maxParticles);
  const alphas = new Float32Array(maxParticles);

  const velX = new Float32Array(maxParticles);
  const velY = new Float32Array(maxParticles);
  const velZ = new Float32Array(maxParticles);
  const life = new Float32Array(maxParticles);
  const maxLife = new Float32Array(maxParticles);
  const baseSize = new Float32Array(maxParticles);

  for (let i = 0; i < maxParticles; i += 1) {
    life[i] = 0;
    alphas[i] = 0;
    sizes[i] = 0;
  }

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
        gl_PointSize = aSize * uPixelRatio * (220.0 / max(-mvPosition.z, 1.0));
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
    alphas[idx] = 0.85;
  }

  function emitLandingBurst(pos, rightVec, skierVel, intensity) {
    const burstCount = Math.min(36, Math.round(14 + intensity * 22));
    for (let i = 0; i < burstCount; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = (Math.random() - 0.5) * 1.4;
      const outSpeed = (2.2 + Math.random() * 4.5) * (0.6 + intensity * 0.7);
      const ox = pos.x + rightVec.x * side * (0.22 + Math.random() * 0.18);
      const oy = pos.y + 0.12 + Math.random() * 0.15;
      const oz = pos.z + rightVec.z * side * (0.22 + Math.random() * 0.18);

      spawnParticle(
        ox,
        oy,
        oz,
        skierVel.x * 0.35 + rightVec.x * side * outSpeed + spread,
        1.8 + Math.random() * 3.2 * intensity,
        skierVel.z * 0.35 + rightVec.z * side * outSpeed + spread,
        0.55 + Math.random() * 0.65,
        0.45 + Math.random() * 0.38,
      );
    }
  }

  function update(dt, skierPos, fwdVec, rightVec, skierVel, grounded, speed, carveAngle, brake) {
    // Emit continuous rooster-tail spray scaled by speed, carving angle, and braking
    if (grounded && speed > 3.5) {
      const absCarve = Math.abs(carveAngle);
      const speedNorm = THREE.MathUtils.clamp((speed - 3.5) / 28, 0, 1.35);
      const intensity = speedNorm * (0.24 + absCarve * 1.35 + brake * 1.45);
      const emitRate = intensity * 155; // particles/sec

      emitAccumulator += emitRate * dt;
      const spraySide = absCarve > 0.08 ? -Math.sign(carveAngle) : 0;

      while (emitAccumulator >= 1) {
        emitAccumulator -= 1;

        const skiSide = spraySide !== 0 && Math.random() < 0.72
          ? spraySide
          : (Math.random() < 0.5 ? -1 : 1);
        const tailJitter = (Math.random() - 0.35) * 0.75;

        const ox = skierPos.x + rightVec.x * skiSide * 0.22 - fwdVec.x * (0.42 + tailJitter);
        const oy = skierPos.y + 0.08 + Math.random() * 0.14;
        const oz = skierPos.z + rightVec.z * skiSide * 0.22 - fwdVec.z * (0.42 + tailJitter);

        // Kick spray outward opposite the turn direction (carving rooster tail!)
        const lateralKick = (spraySide !== 0 ? spraySide : skiSide) * (1.8 + absCarve * 5.8 + brake * 3.5);
        const upKick = 1.4 + speedNorm * (1.8 + absCarve * 2.6 + brake * 2.1) + Math.random() * 1.4;
        const backKick = -(1.5 + speed * 0.18 + Math.random() * 1.8);

        spawnParticle(
          ox,
          oy,
          oz,
          skierVel.x * 0.32 + rightVec.x * lateralKick + fwdVec.x * backKick + (Math.random() - 0.5) * 1.2,
          upKick,
          skierVel.z * 0.32 + rightVec.z * lateralKick + fwdVec.z * backKick + (Math.random() - 0.5) * 1.2,
          0.35 + Math.random() * 0.55 * (0.7 + absCarve * 0.7 + brake * 0.5),
          0.32 + Math.random() * 0.42,
        );
      }
    }

    // Integrate active particles
    const drag = Math.exp(-dt * 2.6);
    for (let i = 0; i < maxParticles; i += 1) {
      if (life[i] <= 0) continue;

      life[i] -= dt;
      if (life[i] <= 0) {
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }

      velX[i] *= drag;
      velZ[i] *= drag;
      velY[i] = velY[i] * Math.exp(-dt * 1.3) - 9.2 * dt;

      positions[i * 3] += velX[i] * dt;
      positions[i * 3 + 1] += velY[i] * dt;
      positions[i * 3 + 2] += velZ[i] * dt;

      const t = 1 - life[i] / maxLife[i];
      // Expand gently into powdery mist as particle ages and fades
      sizes[i] = baseSize[i] * (0.85 + t * 1.85);
      alphas[i] = (1 - t) * (1 - t) * 0.78;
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
// 4. Main Skier Physics, Kinematics, Posture & Dynamic Chase Camera Controller
// ============================================================================

export function createSkier(camera, controls) {
  const rig = buildSkierRig();
  const trails = createDualSkiTrails();
  const spray = createSnowSpray(440);

  const group = new THREE.Group();
  group.name = 'SkierSystem';
  group.add(rig.root, trails.group, spray.points);

  // Physics state
  const pos = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const normal = new THREE.Vector3(0, 1, 0);
  const smoothNormal = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3(0, 0, -1);
  const right = new THREE.Vector3(1, 0, 0);
  const slopeFwd = new THREE.Vector3(0, 0, -1);
  const gSlope = new THREE.Vector3();

  let heading = 0; // 0 rad faces -Z (downhill)
  let grounded = true;
  let coyoteTimer = 0;
  let airTime = 0;
  let carveAngle = 0;
  let tuckAmount = 0;
  let landingCompression = 0;
  let landingCompVel = 0;
  let bumpCompression = 0;
  let prevGroundVy = 0;
  let runTime = 0;
  let paused = false;
  let finished = false;
  let finishTime = 0;
  let maxSpeedKmh = 0;

  // Dynamic third-person chase camera state
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const camDesiredPos = new THREE.Vector3();
  const camDesiredTarget = new THREE.Vector3();
  const focusPoint = new THREE.Vector3();
  const camUp = new THREE.Vector3(0, 1, 0);
  let camRoll = 0;
  let currentFov = 58;

  const tmpQuat = new THREE.Quaternion();
  const tmpAxis = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);

  function computeStartHeading(z) {
    const x0 = getCourseCenterX(z);
    const x1 = getCourseCenterX(z - 18);
    // Heading 0 points along (0, -1); positive heading rotates left (+X -> -X? Let's match sin/cos below!)
    // Forward direction is (-sin(heading), 0, -cos(heading))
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

    // Gentle starting push downhill so the run begins with immediate momentum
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
    bumpCompression = 0;
    prevGroundVy = vel.y;
    runTime = 0;
    finished = false;
    finishTime = 0;
    maxSpeedKmh = 0;

    trails.clear();
    spray.clear();
    controls?.reset();

    // Snap chase camera cleanly behind skier
    camPos.set(pos.x - fwd.x * 8.2, pos.y + 3.8, pos.z - fwd.z * 8.2);
    camTarget.set(pos.x + fwd.x * 14, pos.y + 0.9, pos.z + fwd.z * 14);
    camRoll = 0;
    currentFov = 58;
    camera.fov = currentFov;
    camera.up.set(0, 1, 0);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    camera.updateProjectionMatrix();

    updateRigPose(0.016, 0, 0, 11.5);
  }

  function updateRigPose(dt, steerInput, brakeInput, speed) {
    rig.root.position.copy(pos);

    // Orient skier root along heading and terrain slope pitch/roll
    rig.root.rotation.set(0, heading, 0);

    // Compute local slope pitch along skier's forward axis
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

    // Dynamic tuck factor: crouches low into an aerodynamic tuck when speeding straight
    const speedFactor = THREE.MathUtils.clamp((speed - 10) / 24, 0, 1);
    const straightness = 1 - THREE.MathUtils.clamp(Math.abs(carveAngle) * 1.35 + brakeInput * 1.4, 0, 1);
    const targetTuck = grounded ? speedFactor * straightness : 0;
    tuckAmount = THREE.MathUtils.lerp(tuckAmount, targetTuck, 1 - Math.exp(-dt * 6.5));

    // Damped spring for landing impact knee compression
    const springForce = -95.0 * landingCompression - 14.0 * landingCompVel;
    landingCompVel += springForce * dt;
    landingCompression = THREE.MathUtils.clamp(landingCompression + landingCompVel * dt, 0, 1.0);

    // Airborne extension factor (0 = grounded, 1 = extended in mid-air)
    const airExtend = grounded ? 0 : THREE.MathUtils.clamp(airTime * 3.8, 0, 1);

    // Hard lean into carving turns (up to ~34 deg)
    const targetLean = -carveAngle * (0.42 + speedFactor * 0.22) * (grounded ? 1 : 0.38);
    rig.leanPivot.rotation.z = THREE.MathUtils.lerp(
      rig.leanPivot.rotation.z,
      targetLean,
      1 - Math.exp(-dt * 11),
    );

    // Ski edge roll into carving turns (edging into the mountain slope!)
    const skiEdgeRoll = -carveAngle * 0.42 * (grounded ? 1 : 0.25);
    const snowplowYaw = brakeInput * 0.28 * (grounded ? 1 : 0);
    rig.skiLeft.rotation.set(0, -snowplowYaw, skiEdgeRoll);
    rig.skiRight.rotation.set(0, snowplowYaw, skiEdgeRoll);

    // Total knee crouch combines base athletic stance, speed tuck, bump absorption, and landing shock
    const crouch = THREE.MathUtils.clamp(
      0.34 +
        tuckAmount * 0.42 +
        Math.abs(carveAngle) * 0.22 +
        brakeInput * 0.18 +
        bumpCompression * 0.35 +
        landingCompression * 0.55 -
        airExtend * 0.34,
      0.06,
      1.0,
    );

    // Pelvis drops smoothly as knees bend; rises and extends in the air
    const pelvisY = 1.04 - crouch * 0.34 + airExtend * 0.08;
    const pelvisZ = 0.04 + crouch * 0.10;
    rig.pelvis.position.set(0, pelvisY, pelvisZ);

    // Asymmetric carving knee articulation (inside leg bends slightly deeper than outside leg!)
    const asym = carveAngle * 0.18 * (grounded ? 1 : 0);
    const bendL = THREE.MathUtils.clamp(crouch - asym, 0.05, 1.05);
    const bendR = THREE.MathUtils.clamp(crouch + asym, 0.05, 1.05);

    // Hip flexes forward (+X tilts thigh forward toward -Z), knee bends backward (-X)
    rig.legL.hip.rotation.x = 0.28 + bendL * 0.92;
    rig.legL.knee.rotation.x = -(0.52 + bendL * 1.48);

    rig.legR.hip.rotation.x = 0.28 + bendR * 0.92;
    rig.legR.knee.rotation.x = -(0.52 + bendR * 1.48);

    // Dynamic torso lean: forward aero tuck when speeding straight, counter-rotated into turns, upright in air
    const torsoForwardPitch = -(
      0.26 +
      tuckAmount * 0.82 +
      landingCompression * 0.30 +
      bumpCompression * 0.15 -
      brakeInput * 0.18 -
      airExtend * 0.24
    );
    rig.torsoPivot.rotation.x = torsoForwardPitch;
    // Classic alpine angulation: slight counter-roll & counter-twist of upper torso toward fall line
    rig.torsoPivot.rotation.z = carveAngle * 0.18 * (grounded ? 1 : 0.1);
    rig.torsoPivot.rotation.y = -carveAngle * 0.24;

    // Head stabilizes smoothly toward the downhill horizon even in a deep speed tuck
    rig.headPivot.rotation.x = -torsoForwardPitch * 0.78 - 0.08;
    rig.headPivot.rotation.y = -steerInput * 0.18;

    // Dynamic arms & ski poles:
    // - Tucked tight alongside torso with poles angled aerodynamically back in straight speed tuck
    // - Spread outward for carving balance or mid-air stability
    const armSpread = 0.18 + Math.abs(carveAngle) * 0.34 + brakeInput * 0.25 + airExtend * 0.55 - tuckAmount * 0.14;
    const armForward = 0.45 + tuckAmount * 0.78 - airExtend * 0.22;

    rig.armL.shoulder.rotation.set(armForward, 0, -armSpread);
    rig.armR.shoulder.rotation.set(armForward, 0, armSpread);

    const elbowBend = 0.72 + tuckAmount * 0.95 - airExtend * 0.35;
    rig.armL.elbow.rotation.set(elbowBend, 0.18 * tuckAmount, 0.15);
    rig.armR.elbow.rotation.set(elbowBend, -0.18 * tuckAmount, -0.15);

    // Poles sweep cleanly back along flanks in tuck and trail naturally behind boots during carves
    const poleBackAngle = -(armForward + elbowBend + 0.55 + tuckAmount * 0.42 - airExtend * 0.35);
    rig.armL.pole.rotation.set(poleBackAngle, 0, -0.14);
    rig.armR.pole.rotation.set(poleBackAngle, 0, 0.14);
  }

  function updateChaseCamera(dt, speed) {
    const speedNorm = THREE.MathUtils.clamp(speed / 36, 0, 1.15);

    // Chase offset pulls slightly back & lower at blistering speeds for heightened speed sense
    const followDist = 7.4 + speedNorm * 1.9 + (grounded ? 0 : 1.0);
    const followHeight = 3.55 - tuckAmount * 0.38 + (grounded ? 0 : 0.75);

    // Track slightly behind travel direction blended with ski heading so wide drifts feel cinematic
    const horizSpeed = Math.hypot(vel.x, vel.z);
    const dirX = horizSpeed > 2.0 ? THREE.MathUtils.lerp(fwd.x, vel.x / horizSpeed, 0.55) : fwd.x;
    const dirZ = horizSpeed > 2.0 ? THREE.MathUtils.lerp(fwd.z, vel.z / horizSpeed, 0.55) : fwd.z;
    const dirLen = Math.hypot(dirX, dirZ) || 1;
    const trackX = dirX / dirLen;
    const trackZ = dirZ / dirLen;

    camDesiredPos.set(
      pos.x - trackX * followDist + right.x * (-carveAngle * 0.85),
      pos.y + followHeight,
      pos.z - trackZ * followDist + right.z * (-carveAngle * 0.85),
    );

    // Never allow camera to dip into terrain crests behind the skier
    const camGroundY = getTerrainHeight(camDesiredPos.x, camDesiredPos.z);
    if (camDesiredPos.y < camGroundY + 2.0) {
      camDesiredPos.y = camGroundY + 2.0;
    }

    const lookAhead = 15.0 + speedNorm * 12.0;
    const lookX = pos.x + trackX * lookAhead;
    const lookZ = pos.z + trackZ * lookAhead;
    const lookGroundY = getTerrainHeight(lookX, lookZ);
    camDesiredTarget.set(
      lookX,
      THREE.MathUtils.lerp(pos.y + 1.15, lookGroundY + 1.4, 0.45),
      lookZ,
    );

    const posSmooth = 1 - Math.exp(-dt * 7.8);
    const targetSmooth = 1 - Math.exp(-dt * 9.5);
    camPos.lerp(camDesiredPos, posSmooth);
    camTarget.lerp(camDesiredTarget, targetSmooth);

    // Keep actual lerped camera above snow surface too
    const actualGround = getTerrainHeight(camPos.x, camPos.z);
    if (camPos.y < actualGround + 1.85) {
      camPos.y = actualGround + 1.85;
    }

    // Dynamic FOV widening as speed increases (56° slow -> 74° high-speed tuck)
    const targetFov = 56 + speedNorm * 16.5 + (grounded ? 0 : 2.5);
    currentFov = THREE.MathUtils.lerp(currentFov, targetFov, 1 - Math.exp(-dt * 4.5));
    if (Math.abs(camera.fov - currentFov) > 0.02) {
      camera.fov = currentFov;
      camera.updateProjectionMatrix();
    }

    // Slight camera roll leaning into carving turns
    const targetRoll = carveAngle * (0.045 + speedNorm * 0.048);
    camRoll = THREE.MathUtils.lerp(camRoll, targetRoll, 1 - Math.exp(-dt * 7.0));

    tmpAxis.subVectors(camTarget, camPos).normalize();
    tmpQuat.setFromAxisAngle(tmpAxis, camRoll);
    camUp.copy(upVec).applyQuaternion(tmpQuat);

    camera.up.copy(camUp);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);

    // Directional shadow frustum focus ahead of skier
    const fz = pos.z + trackZ * 42;
    const fx = pos.x + trackX * 42;
    focusPoint.set(fx, getTerrainHeight(fx, fz), fz);
  }

  function update(rawDelta) {
    const dt = Math.min(Math.max(rawDelta, 0.001), 0.05);
    const input = controls ? controls.update(dt) : { steer: 0, rawSteer: 0, brake: 0, consumeJump: () => false };

    if (paused) {
      const spd = vel.length();
      updateChaseCamera(dt, spd);
      return buildTelemetry(spd);
    }

    if (!finished) {
      runTime += dt;
    }

    const steerInput = input.steer;
    const brakeInput = input.brake;
    const wantsJump = input.consumeJump();

    // Update heading from steer input (agile carving on snow, gentle trim in air)
    const horizSpeed = Math.hypot(vel.x, vel.z);
    const turnAuthority = grounded
      ? (1.72 + Math.min(horizSpeed / 30, 0.65)) * (1 - brakeInput * 0.15)
      : 0.55;
    heading -= steerInput * turnAuthority * dt;
    // Keep heading within plausible downhill arc so player can't spin endlessly uphill
    heading = THREE.MathUtils.clamp(heading, -Math.PI * 0.48, Math.PI * 0.48);

    fwd.set(-Math.sin(heading), 0, -Math.cos(heading)).normalize();
    right.set(Math.cos(heading), 0, -Math.sin(heading)).normalize();

    // Smooth carving angle used by posture, camera lean, trails, and spray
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

      // Project gravity onto terrain tangent plane for true slope-driven acceleration
      const gDotN = -GRAVITY * normal.y;
      gSlope.set(-normal.x * gDotN, -GRAVITY - normal.y * gDotN, -normal.z * gDotN);

      // Slight extra glide boost along ski heading on gentle benches so momentum feels crisp
      vel.addScaledVector(gSlope, dt);

      // Decompose horizontal velocity into forward ski axis and lateral edge axis
      const vFwd = vel.x * fwd.x + vel.z * fwd.z;
      const vLat = vel.x * right.x + vel.z * right.z;

      // Strong ski carving edge redirects lateral velocity into forward glide (carve bite)
      const edgeGrip = THREE.MathUtils.clamp(1 - brakeInput * 0.55, 0.35, 1.0);
      const retainedLat = vLat * Math.exp(-dt * (7.2 * edgeGrip));
      const carvedTransfer = (vLat - retainedLat) * 0.42; // Energy preserved through clean carve

      let nextFwd = Math.max(0, vFwd + Math.abs(carvedTransfer) * 0.35);

      // Snow friction + turning drag + aerodynamic drag (significantly lower in straight tuck!)
      const snowFriction = 0.52;
      const turningDrag = steerInput * steerInput * nextFwd * 0.36;
      const aeroDragCoeff = THREE.MathUtils.lerp(0.0085, 0.0044, tuckAmount);
      const aeroDrag = aeroDragCoeff * nextFwd * nextFwd;
      const brakeDecel = brakeInput * (16.5 + nextFwd * 0.72);

      nextFwd = Math.max(0, nextFwd - (snowFriction + turningDrag + aeroDrag + brakeDecel) * dt);

      // Reconstruct horizontal velocity & project along slope tangent
      const vx = fwd.x * nextFwd + right.x * retainedLat;
      const vz = fwd.z * nextFwd + right.z * retainedLat;

      // Slope-conforming vertical velocity component
      const tangentVy = -(vx * normal.x + vz * normal.z) / Math.max(normal.y, 0.25);

      // Measure vertical bump acceleration so skier knees compress naturally over rollers
      const vertAccel = (tangentVy - prevGroundVy) / dt;
      const targetBump = THREE.MathUtils.clamp(-vertAccel * 0.018, 0, 0.85);
      bumpCompression = THREE.MathUtils.lerp(bumpCompression, targetBump, 1 - Math.exp(-dt * 10));
      prevGroundVy = tangentVy;

      vel.set(vx, tangentVy, vz);

      // Manual jump trigger
      if (wantsJump) {
        const speedBoost = Math.min(nextFwd * 0.14, 3.6);
        vel.y = Math.max(vel.y, 0) + 9.4 + speedBoost;
        grounded = false;
        coyoteTimer = 0;
        airTime = 0.02;
        spray.emitLandingBurst(pos, right, vel, 0.55);
      }
    } else {
      // Airborne ballistic trajectory
      coyoteTimer = Math.max(0, coyoteTimer - dt);
      airTime += dt;
      bumpCompression = THREE.MathUtils.lerp(bumpCompression, 0, 1 - Math.exp(-dt * 8));

      // Allow coyote-time jump right after rolling off a crest
      if (wantsJump && coyoteTimer > 0) {
        const spd = Math.hypot(vel.x, vel.z);
        vel.y = Math.max(vel.y, 0) + 9.4 + Math.min(spd * 0.14, 3.6);
        coyoteTimer = 0;
      }

      // Gravity + subtle aerodynamic drag in flight
      vel.y -= GRAVITY * dt;
      const airDrag = Math.exp(-dt * 0.14);
      vel.x *= airDrag;
      vel.z *= airDrag;
    }

    // Advance position
    pos.addScaledVector(vel, dt);

    // Keep skier safely inside the sculpted alpine valley walls (soft canyon deflection)
    const centerX = getCourseCenterX(pos.z);
    const dx = pos.x - centerX;
    const maxRunLateral = 96;
    if (Math.abs(dx) > maxRunLateral) {
      const sign = Math.sign(dx);
      pos.x = centerX + sign * maxRunLateral;
      if (vel.x * sign > 0) {
        vel.x *= -0.25;
      }
    }

    // Check ground contact, natural crest launches, and landing impact absorption
    const groundY = getTerrainHeight(pos.x, pos.z);
    getTerrainNormal(pos.x, pos.z, normal);

    if (grounded) {
      const clearance = pos.y - groundY;
      const slopeDrop = groundY - prevY;
      // Launch naturally off sharp convex crests when moving fast enough that terrain drops away
      const crestLaunchThreshold = 0.28;
      if (clearance > crestLaunchThreshold && horizSpeed > 15.0 && slopeDrop < -0.15) {
        grounded = false;
        airTime = 0.02;
      } else {
        pos.y = groundY;
      }
    } else if (pos.y <= groundY && vel.y <= 0.5) {
      // Touchdown! Compute normal impact speed for realistic landing absorption
      const impactSpeed = Math.max(0, -(vel.x * normal.x + vel.y * normal.y + vel.z * normal.z));
      pos.y = groundY;
      grounded = true;

      // Project velocity cleanly onto the landing slope (steep downhill landings preserve speed!)
      const vDotN = vel.x * normal.x + vel.y * normal.y + vel.z * normal.z;
      if (vDotN < 0) {
        vel.addScaledVector(normal, -vDotN);
      }

      // Slight speed scrub on heavy flat impacts
      const scrub = THREE.MathUtils.clamp((impactSpeed - 4.0) * 0.015, 0, 0.22);
      vel.multiplyScalar(1 - scrub);

      // Drive knee impact absorption spring + snow puff landing burst
      const impactNorm = THREE.MathUtils.clamp(impactSpeed / 16.0, 0.15, 1.0);
      landingCompression = Math.min(1, landingCompression + impactNorm * 0.65);
      landingCompVel += impactNorm * 4.5;
      if (impactSpeed > 3.2) {
        spray.emitLandingBurst(pos, right, vel, impactNorm);
      }
      prevGroundVy = vel.y;
    }

    // Check daily time-trial finish line
    if (!finished && pos.z <= FINISH_Z) {
      finished = true;
      finishTime = runTime;
    }

    // Gently coast to a stop in the finish runoff apron rather than auto-restarting
    if (finished && pos.z < FINISH_Z - 45) {
      vel.multiplyScalar(Math.exp(-dt * 4.5));
    }

    // Smooth normal for clean visual tilt without micro-jitter
    smoothNormal.lerp(normal, 1 - Math.exp(-dt * 14)).normalize();

    const speed = vel.length();
    const speedKmh = speed * 3.6;
    if (speedKmh > maxSpeedKmh) {
      maxSpeedKmh = speedKmh;
    }

    // Update articulated posture, persistent dual ski trails, snow spray, and chase camera
    updateRigPose(dt, steerInput, brakeInput, speed);
    trails.update(pos, right, smoothNormal, grounded, Math.abs(carveAngle), brakeInput);
    spray.update(dt, pos, fwd, right, vel, grounded, speed, carveAngle, brakeInput);
    updateChaseCamera(dt, speed);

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
      heading,
      lean: rig.leanPivot.rotation.z,
      pitch: rig.slopePivot.rotation.x,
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
      trails.dispose();
      spray.dispose();
    },
  };
}
