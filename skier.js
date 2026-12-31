import * as THREE from 'three';
import {
  getCourseCenterX,
  getTerrainHeight,
  getTerrainNormal,
  getTerrainSlopeDegrees,
} from './terrain.js';
import {
  getBrushedMetalMaps,
  getTechFabricMaps,
  getSkiTopsheetTexture,
} from './materials.js';

const GRAVITY = 28.0;
const START_Z = 0;
const FINISH_Z = -3000;
const SUMMIT_ALTITUDE = 2450;

// ============================================================================
// 1. Detailed Procedural Articulated Skier Rig & Distinct PBR Materials
// ============================================================================

function createParabolicSkiGeometry() {
  // Hourglass alpine carving sidecut shape in XY, extruded into a sleek deck
  const shape = new THREE.Shape();
  shape.moveTo(-0.048, 0.86); // tail left
  shape.lineTo(0.048, 0.86); // tail right
  shape.quadraticCurveTo(0.056, 0.42, 0.042, 0.0); // right waist
  shape.quadraticCurveTo(0.064, -0.58, 0.062, -0.84); // right shovel
  shape.quadraticCurveTo(0.045, -1.03, 0.0, -1.07); // curved tip apex
  shape.quadraticCurveTo(-0.045, -1.03, -0.062, -0.84); // left shovel
  shape.quadraticCurveTo(-0.064, -0.58, -0.042, 0.0); // left waist
  shape.quadraticCurveTo(-0.056, 0.42, -0.048, 0.86); // tail left

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 10,
  });

  // Rotate flat onto XZ plane with tip along -Z
  geo.rotateX(Math.PI * 0.5);

  // Bend the front shovel tip gracefully upward and tail slightly upward
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const z = pos.getZ(i);
    let y = pos.getY(i);
    if (z < -0.74) {
      const t = (-0.74 - z) / 0.34;
      y += t * t * 0.135;
    } else if (z > 0.72) {
      const t = (z - 0.72) / 0.16;
      y += t * t * 0.038;
    }
    pos.setY(i, y + 0.022);
  }
  geo.computeVertexNormals();
  return geo;
}

function createSkiAssembly(side, materials, sharedSkiGeo) {
  const skiGroup = new THREE.Group();
  skiGroup.name = side < 0 ? 'SkiLeft' : 'SkiRight';

  // Glossy painted parabolic carving ski body
  const skiDeck = new THREE.Mesh(sharedSkiGeo, materials.skiTop);
  skiDeck.castShadow = true;
  skiGroup.add(skiDeck);

  // Beveled metallic steel base & edges
  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.009, 1.56), materials.metal);
  basePlate.position.set(0, 0.006, -0.03);
  skiGroup.add(basePlate);

  // Multi-part metallic alpine racing binding (riser plate, toe jaws, heel tower, brake arms)
  const riser = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.018, 0.52), materials.bindingDark);
  riser.position.set(0, 0.030, -0.02);
  skiGroup.add(riser);

  const toeHousing = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.044, 0.13), materials.metal);
  toeHousing.position.set(0, 0.052, -0.22);
  toeHousing.castShadow = true;
  skiGroup.add(toeHousing);

  const toeWingL = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.032, 0.06), materials.bindingDark);
  toeWingL.position.set(-0.044, 0.05, -0.18);
  const toeWingR = toeWingL.clone();
  toeWingR.position.x = 0.044;
  skiGroup.add(toeWingL, toeWingR);

  const heelTower = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.064, 0.15), materials.metal);
  heelTower.position.set(0, 0.060, 0.21);
  heelTower.rotation.x = -0.14;
  heelTower.castShadow = true;
  skiGroup.add(heelTower);

  const heelLever = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.016, 0.09), materials.accent);
  heelLever.position.set(0, 0.082, 0.27);
  heelLever.rotation.x = -0.45;
  skiGroup.add(heelLever);

  // Sculpted multi-part alpine racing boot (sole, rigid shell, articulated cuff, power strap, buckles)
  const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.106, 0.026, 0.34), materials.bindingDark);
  bootSole.position.set(0, 0.052, -0.01);
  skiGroup.add(bootSole);

  const bootShell = new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.078, 0.31), materials.boot);
  bootShell.position.set(0, 0.102, -0.015);
  bootShell.castShadow = true;
  skiGroup.add(bootShell);

  const bootToeBox = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), materials.boot);
  bootToeBox.scale.set(0.96, 0.72, 1.18);
  bootToeBox.position.set(0, 0.096, -0.15);
  skiGroup.add(bootToeBox);

  const bootCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.055, 0.23, 12), materials.boot);
  bootCuff.position.set(0, 0.215, 0.042);
  bootCuff.rotation.x = -0.24;
  bootCuff.castShadow = true;
  skiGroup.add(bootCuff);

  const powerStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.069, 0.067, 0.044, 12), materials.accent);
  powerStrap.position.set(0, 0.295, 0.024);
  powerStrap.rotation.x = -0.24;
  skiGroup.add(powerStrap);

  // Metallic micro-buckles on outer boot shell
  for (const [by, bz] of [
    [0.125, -0.05],
    [0.20, 0.03],
    [0.255, 0.025],
  ]) {
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.014, 0.032), materials.metal);
    buckle.position.set(0, by, bz);
    skiGroup.add(buckle);
  }

  return skiGroup;
}

function createPoleAssembly(materials) {
  const poleGroup = new THREE.Group();

  // Contoured racing grip + wrist strap loop
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.017, 0.145, 10), materials.bindingDark);
  grip.position.set(0, -0.02, 0);
  poleGroup.add(grip);

  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.023, 8, 8), materials.accent);
  pommel.position.set(0, 0.055, 0);
  poleGroup.add(pommel);

  // Aerodynamic subtly curved downhill racing pole shaft (brushed metallic)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.08, 0),
    new THREE.Vector3(0, -0.45, 0.045),
    new THREE.Vector3(0, -0.84, 0.03),
    new THREE.Vector3(0, -1.20, 0),
  ]);
  const shaftGeo = new THREE.TubeGeometry(curve, 12, 0.0075, 7, false);
  const shaft = new THREE.Mesh(shaftGeo, materials.metal);
  shaft.castShadow = true;
  poleGroup.add(shaft);

  // Conical racing snow basket + carbide tip
  const basketRing = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.007, 6, 12), materials.bindingDark);
  basketRing.rotation.x = Math.PI * 0.5;
  basketRing.position.set(0, -1.12, 0.005);
  poleGroup.add(basketRing);

  const basketHub = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.026, 8), materials.bindingDark);
  basketHub.position.set(0, -1.12, 0.005);
  poleGroup.add(basketHub);

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.055, 6), materials.metal);
  tip.rotation.x = Math.PI;
  tip.position.set(0, -1.22, 0);
  poleGroup.add(tip);

  return poleGroup;
}

function buildSkierRig() {
  const metalMaps = getBrushedMetalMaps();
  const fabricMaps = getTechFabricMaps();
  const skiTopTex = getSkiTopsheetTexture();

  const materials = {
    jacket: new THREE.MeshStandardMaterial({
      color: 0xe6462b,
      normalMap: fabricMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: fabricMaps.roughnessMap,
      roughness: 0.54,
      metalness: 0.03,
    }),
    jacketTrim: new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      normalMap: fabricMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.46,
      metalness: 0.04,
    }),
    pants: new THREE.MeshStandardMaterial({
      color: 0x182334,
      normalMap: fabricMaps.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: fabricMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.02,
    }),
    boot: new THREE.MeshPhysicalMaterial({
      color: 0x1b96e6,
      roughness: 0.24,
      metalness: 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
    }),
    bindingDark: new THREE.MeshStandardMaterial({
      color: 0x141a23,
      roughness: 0.42,
      metalness: 0.35,
    }),
    skiTop: new THREE.MeshPhysicalMaterial({
      map: skiTopTex,
      roughness: 0.18,
      metalness: 0.15,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.15,
    }),
    accent: new THREE.MeshPhysicalMaterial({
      color: 0xffbf36,
      roughness: 0.22,
      metalness: 0.12,
      clearcoat: 0.75,
    }),
    helmet: new THREE.MeshPhysicalMaterial({
      color: 0x111b2a,
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 0.96,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.25,
    }),
    goggles: new THREE.MeshPhysicalMaterial({
      color: 0xffa626,
      roughness: 0.06,
      metalness: 0.92,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      emissive: 0x3b1700,
      emissiveIntensity: 0.22,
      envMapIntensity: 1.5,
    }),
    glove: new THREE.MeshStandardMaterial({
      color: 0x192029,
      normalMap: fabricMaps.normalMap,
      roughness: 0.62,
      metalness: 0.05,
    }),
    pack: new THREE.MeshStandardMaterial({
      color: 0x1d2a3d,
      normalMap: fabricMaps.normalMap,
      roughness: 0.58,
      metalness: 0.08,
    }),
    metal: new THREE.MeshStandardMaterial({
      color: 0xd8e2ee,
      normalMap: metalMaps.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: metalMaps.roughnessMap,
      roughness: 0.24,
      metalness: 0.88,
      envMapIntensity: 1.2,
    }),
  };

  const sharedSkiGeo = createParabolicSkiGeometry();

  const root = new THREE.Group();
  root.name = 'ArticulatedSkier';

  const slopePivot = new THREE.Group();
  root.add(slopePivot);

  const leanPivot = new THREE.Group();
  slopePivot.add(leanPivot);

  // Skis stay on the snow surface beneath the legs and roll onto their carving edges
  const skiLeft = createSkiAssembly(-1, materials, sharedSkiGeo);
  const skiRight = createSkiAssembly(1, materials, sharedSkiGeo);
  skiLeft.position.set(-0.20, 0, 0);
  skiRight.position.set(0.20, 0, 0);
  slopePivot.add(skiLeft, skiRight);

  // Pelvis / hip assembly
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.96, 0.06);
  leanPivot.add(pelvis);

  const pelvisMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.18, 6, 10), materials.pants);
  pelvisMesh.rotation.z = Math.PI * 0.5;
  pelvisMesh.castShadow = true;
  pelvis.add(pelvisMesh);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.05, 0.22), materials.bindingDark);
  belt.position.set(0, 0.06, 0);
  pelvis.add(belt);

  // Articulated Left & Right Legs (Hip -> Tapered Thigh -> Knee Guard -> Shin)
  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.155, -0.05, 0);
    pelvis.add(hip);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.072, 0.42, 12), materials.pants);
    thigh.position.set(0, -0.22, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), materials.bindingDark);
    kneePad.scale.set(0.95, 1.0, 1.08);
    knee.add(kneePad);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.062, 0.40, 12), materials.pants);
    shin.position.set(0, -0.21, 0);
    shin.castShadow = true;
    knee.add(shin);

    // Side racing stripe along outer leg
    const legTrim = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.34, 0.036), materials.jacketTrim);
    legTrim.position.set(side * 0.074, -0.20, 0);
    hip.add(legTrim);

    return { hip, knee };
  }

  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // Contoured Leaning Torso Pivot
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.09, 0);
  pelvis.add(torsoPivot);

  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.15, 0.22, 12), materials.jacket);
  waist.scale.set(1.12, 1.0, 0.78);
  waist.position.set(0, 0.14, 0);
  waist.castShadow = true;
  torsoPivot.add(waist);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.165, 0.30, 14), materials.jacket);
  chest.scale.set(1.18, 1.0, 0.80);
  chest.position.set(0, 0.38, 0);
  chest.castShadow = true;
  torsoPivot.add(chest);

  // White racing chevron yoke & shoulder guards
  const shoulderYoke = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.28), materials.jacketTrim);
  shoulderYoke.position.set(0, 0.48, -0.005);
  shoulderYoke.castShadow = true;
  torsoPivot.add(shoulderYoke);

  const chestAccent = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.045, 0.305), materials.accent);
  chestAccent.position.set(0, 0.36, -0.005);
  torsoPivot.add(chestAccent);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.118, 0.10, 12), materials.bindingDark);
  collar.position.set(0, 0.57, -0.01);
  torsoPivot.add(collar);

  // Sculpted aerodynamic speed-pack / spine protector on upper back
  const backPack = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.24, 6, 10), materials.pack);
  backPack.scale.set(1.15, 1.0, 0.55);
  backPack.position.set(0, 0.34, 0.145);
  backPack.castShadow = true;
  torsoPivot.add(backPack);

  const packStripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.03), materials.accent);
  packStripe.position.set(0, 0.34, 0.205);
  torsoPivot.add(packStripe);

  // Sculpted Glossy Aero Ski Helmet + Iridescent Mirrored Goggles
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.62, -0.02);
  torsoPivot.add(headPivot);

  const helmetShell = new THREE.Mesh(new THREE.SphereGeometry(0.156, 20, 16), materials.helmet);
  helmetShell.scale.set(0.95, 1.02, 1.12);
  helmetShell.position.set(0, 0.115, 0.015);
  helmetShell.castShadow = true;
  headPivot.add(helmetShell);

  // Aerodynamic rear spoiler crest on helmet
  const aeroFin = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.055, 0.24), materials.accent);
  aeroFin.position.set(0, 0.245, 0.04);
  aeroFin.rotation.x = -0.18;
  headPivot.add(aeroFin);

  // Ear shields & goggle retention clip
  for (const side of [-1, 1]) {
    const earPad = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.032, 10), materials.bindingDark);
    earPad.rotation.z = Math.PI * 0.5;
    earPad.position.set(side * 0.142, 0.065, 0.025);
    headPivot.add(earPad);
  }

  const goggleClip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.055, 0.024), materials.metal);
  goggleClip.position.set(0, 0.105, 0.185);
  headPivot.add(goggleClip);

  // Wrap-around glossy mirrored alpine goggles (-Z front face)
  const goggleFrame = new THREE.Mesh(
    new THREE.CylinderGeometry(0.147, 0.147, 0.098, 20, 1, false, Math.PI * 0.64, Math.PI * 0.72),
    materials.bindingDark,
  );
  goggleFrame.position.set(0, 0.105, -0.018);
  headPivot.add(goggleFrame);

  const goggles = new THREE.Mesh(
    new THREE.CylinderGeometry(0.150, 0.150, 0.080, 20, 1, false, Math.PI * 0.66, Math.PI * 0.68),
    materials.goggles,
  );
  goggles.position.set(0, 0.105, -0.022);
  headPivot.add(goggles);

  const goggleStrap = new THREE.Mesh(new THREE.TorusGeometry(0.150, 0.017, 8, 22), materials.accent);
  goggleStrap.rotation.x = Math.PI * 0.5;
  goggleStrap.position.set(0, 0.11, 0.015);
  headPivot.add(goggleStrap);

  // Articulated Left & Right Arms + Gloves + Curved Racing Ski Poles
  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.25, 0.49, 0);
    torsoPivot.add(shoulder);

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), materials.jacketTrim);
    shoulder.add(shoulderCap);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.27, 10), materials.jacket);
    upperArm.position.set(0, -0.14, 0);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);

    const elbowGuard = new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 8), materials.bindingDark);
    elbow.add(elbowGuard);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.042, 0.25, 10), materials.jacketTrim);
    forearm.position.set(0, -0.13, 0);
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Group();
    hand.position.set(0, -0.26, 0);
    elbow.add(hand);

    const glove = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.045, 6, 8), materials.glove);
    glove.rotation.x = Math.PI * 0.4;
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
    sharedSkiGeo.dispose();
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
// 2. Persistent Dual Carved Ski Tracks with 3D Recessed Groove + Raised Snow Lips
// ============================================================================

function createSingleSkiTrail(maxPoints = 260) {
  // 4 vertices across each track cross-section:
  // [0: outer left snow berm, 1: left trench floor, 2: right trench floor, 3: outer right snow berm]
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
    opacity: 0.90,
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
      x: centerPos.x + normalVec.x * 0.055,
      y: centerPos.y + normalVec.y * 0.055,
      z: centerPos.z + normalVec.z * 0.055,
      nx: normalVec.x,
      ny: normalVec.y,
      nz: normalVec.z,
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
      const vBase = i * 12;
      const cBase = i * 16;

      // Cross-section offsets: raised snow lips on outside, recessed groove inside
      const lipLift = s.isBreak ? 0 : 0.042 * s.intensity;
      const grooveDepth = s.isBreak ? 0 : -0.015;

      // 0: Outer left pushed snow lip
      positions[vBase + 0] = s.x - s.rx * 1.55 + s.nx * lipLift;
      positions[vBase + 1] = s.y - s.ry * 1.55 + s.ny * lipLift;
      positions[vBase + 2] = s.z - s.rz * 1.55 + s.nz * lipLift;

      // 1: Inner left carved trench groove
      positions[vBase + 3] = s.x - s.rx * 0.65 + s.nx * grooveDepth;
      positions[vBase + 4] = s.y - s.ry * 0.65 + s.ny * grooveDepth;
      positions[vBase + 5] = s.z - s.rz * 0.65 + s.nz * grooveDepth;

      // 2: Inner right carved trench groove
      positions[vBase + 6] = s.x + s.rx * 0.65 + s.nx * grooveDepth;
      positions[vBase + 7] = s.y + s.ry * 0.65 + s.ny * grooveDepth;
      positions[vBase + 8] = s.z + s.rz * 0.65 + s.nz * grooveDepth;

      // 3: Outer right pushed snow lip
      positions[vBase + 9] = s.x + s.rx * 1.55 + s.nx * lipLift;
      positions[vBase + 10] = s.y + s.ry * 1.55 + s.ny * lipLift;
      positions[vBase + 11] = s.z + s.rz * 1.55 + s.nz * lipLift;

      const ageRatio = i / (len - 1);
      const tailFade = Math.min(1, ageRatio * 4.0);
      const prevBreak = i > 0 && samples[i - 1].isBreak;
      const nextBreak = i < len - 1 && samples[i + 1].isBreak;
      const alpha = s.isBreak || prevBreak || nextBreak ? 0 : tailFade * s.intensity;

      // Outer snow rim highlight (warm sunlit snow berm, fades softly at edges)
      const lipR = 0.99;
      const lipG = 0.98;
      const lipB = 0.96;
      const lipA = alpha * 0.42;

      // Inner recessed carved shadow trench (cool alpine blue-violet depth)
      const trR = 0.30;
      const trG = 0.43;
      const trB = 0.68;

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
