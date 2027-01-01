import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  getDailySeed,
  getCourseCenterX,
  getTerrainHeight,
} from './terrain.js';
import {
  submitRun,
  getLeaderboard,
  isFirebaseConfigured,
} from './firebase.js';
import {
  getBrushedMetalMaps,
  getTechFabricMaps,
  getSlalomFlagTexture,
} from './materials.js';

export const COURSE_START_Z = 0;
export const COURSE_FINISH_Z = -3000;
export const CHECKPOINT_ZS = [-750, -1500, -2250];
const GHOST_SAMPLE_INTERVAL = 1 / 15; // ~15 Hz recording

const PB_STORAGE_PREFIX = 'ski-downrush:pb:';
const NAME_STORAGE_KEY = 'ski-downrush:player-name';
const GHOST_VISIBLE_STORAGE_KEY = 'ski-downrush:show-ghost';

// ============================================================================
// Formatting Helpers
// ============================================================================

export function formatTimeMs(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) {
    return '--.---s';
  }
  return `${Math.max(0, seconds).toFixed(3)}s`;
}

export function formatDelta(deltaSeconds) {
  if (typeof deltaSeconds !== 'number' || !Number.isFinite(deltaSeconds)) {
    return 'Setting Pace';
  }
  const abs = Math.abs(deltaSeconds).toFixed(3);
  if (deltaSeconds <= -0.005) {
    return `-${abs}s Faster`;
  }
  if (deltaSeconds >= 0.005) {
    return `+${abs}s Slower`;
  }
  return 'Even Pace';
}

// ============================================================================
// 1. Course Visuals: Start Gate, Red/Blue Slalom Flags, Checkpoints & Finish Banner
// ============================================================================

function createBannerTexture(label, accentHex, bannerWidth, bannerHeight, options = {}) {
  const { checkered = false, badge = '' } = options;
  const canvasW = 2048;
  const canvasH = Math.max(192, Math.round(canvasW * (bannerHeight / Math.max(bannerWidth, 1))));
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Deep alpine navy broadcast banner backdrop with subtle vertical satin sheen
    const bgGrad = ctx.createLinearGradient(0, 0, 0, canvasH);
    bgGrad.addColorStop(0.0, '#0f233e');
    bgGrad.addColorStop(0.48, '#1a3a63');
    bgGrad.addColorStop(1.0, '#0d1f38');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Subtle diagonal World Cup racing chevrons near left and right edges
    const stripeH = Math.max(14, Math.round(canvasH * 0.105));
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    for (let i = 0; i < 3; i += 1) {
      const offL = 72 + i * 54;
      ctx.beginPath();
      ctx.moveTo(offL, 0);
      ctx.lineTo(offL + 30, 0);
      ctx.lineTo(offL - 12, canvasH);
      ctx.lineTo(offL - 42, canvasH);
      ctx.closePath();
      ctx.fill();

      const offR = canvasW - 72 - i * 54;
      ctx.beginPath();
      ctx.moveTo(offR, 0);
      ctx.lineTo(offR - 30, 0);
      ctx.lineTo(offR + 12, canvasH);
      ctx.lineTo(offR + 42, canvasH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Top and bottom vibrant FIS accent bars
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, canvasW, stripeH);
    ctx.fillRect(0, canvasH - stripeH, canvasW, stripeH);

    // Crisp hairline white trim inside accent bars
    const trimH = Math.max(3, Math.round(canvasH * 0.016));
    ctx.fillStyle = 'rgba(244, 249, 255, 0.85)';
    ctx.fillRect(0, stripeH, canvasW, trimH);
    ctx.fillRect(0, canvasH - stripeH - trimH, canvasW, trimH);

    if (checkered) {
      const sq = Math.max(18, Math.round(canvasH * 0.105));
      for (let x = 0; x < canvasW; x += sq) {
        const even = Math.floor(x / sq) % 2 === 0;
        ctx.fillStyle = even ? '#f6fbff' : '#091526';
        ctx.fillRect(x, stripeH + trimH, sq, sq);
        ctx.fillStyle = even ? '#091526' : '#f6fbff';
        ctx.fillRect(x, canvasH - stripeH - trimH - sq, sq, sq);
      }
    }

    // Left & right sector / distance badges with clean pill frame
    if (badge) {
      const badgeFontPx = Math.round(canvasH * 0.25);
      ctx.font = `800 ${badgeFontPx}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
      const badgeTextW = ctx.measureText(badge).width;
      const padX = Math.round(badgeFontPx * 0.72);
      const pillW = badgeTextW + padX * 2;
      const pillH = Math.round(canvasH * 0.42);
      const pillY = Math.round((canvasH - pillH) * 0.5);

      for (const pillX of [Math.round(canvasW * 0.065), Math.round(canvasW * 0.935 - pillW)]) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
        ctx.fillRect(pillX, pillY, pillW, pillH);
        ctx.strokeStyle = accentHex;
        ctx.lineWidth = Math.max(3, Math.round(canvasH * 0.016));
        ctx.strokeRect(pillX, pillY, pillW, pillH);

        ctx.fillStyle = '#eaf4ff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badge, pillX + pillW * 0.5, canvasH * 0.51);
      }
    }

    // Perfectly proportioned centered headline text (zero horizontal stretching!)
    let fontPx = Math.round(canvasH * (checkered ? 0.44 : 0.48));
    ctx.font = `900 ${fontPx}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
    const maxTextW = canvasW * 0.56;
    const measuredW = ctx.measureText(label).width;
    if (measuredW > maxTextW) {
      fontPx = Math.floor(fontPx * (maxTextW / measuredW));
      ctx.font = `900 ${fontPx}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = Math.round(canvasH * 0.05);
    ctx.shadowOffsetY = Math.round(canvasH * 0.018);
    ctx.fillStyle = '#f8fcff';
    ctx.fillText(label, canvasW * 0.5, canvasH * 0.515);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function buildGateArchway({
  z,
  width,
  height,
  bannerHeight = 2.55,
  label,
  badge = '',
  bannerColor,
  checkered = false,
  disposables,
}) {
  const gateGroup = new THREE.Group();
  const cx = getCourseCenterX(z);
  const leftX = cx - width * 0.5;
  const rightX = cx + width * 0.5;
  const leftY = getTerrainHeight(leftX, z);
  const rightY = getTerrainHeight(rightX, z);
  const topY = Math.max(leftY, rightY) + height;

  const metalMaps = getBrushedMetalMaps();
  const fabricMaps = getTechFabricMaps();

  const trussMat = new THREE.MeshStandardMaterial({
    color: 0xd0dbe8,
    normalMap: metalMaps.normalMap,
    roughnessMap: metalMaps.roughnessMap,
    roughness: 0.28,
    metalness: 0.84,
    envMapIntensity: 0.95,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x162233,
    normalMap: metalMaps.normalMap,
    roughness: 0.42,
    metalness: 0.65,
  });
  const footMat = new THREE.MeshStandardMaterial({ color: 0x182230, roughness: 0.78, metalness: 0.16 });
  const redPadMat = new THREE.MeshStandardMaterial({
    color: 0xdc322f,
    normalMap: fabricMaps.normalMap,
    roughnessMap: fabricMaps.roughnessMap,
    roughness: 0.54,
  });
  const bluePadMat = new THREE.MeshStandardMaterial({
    color: 0x1877d2,
    normalMap: fabricMaps.normalMap,
    roughnessMap: fabricMaps.roughnessMap,
    roughness: 0.54,
  });
  disposables.materials.push(trussMat, frameMat, footMat, redPadMat, bluePadMat);

  const poleGeo = new THREE.CylinderGeometry(0.11, 0.125, 1, 10);
  const rungGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.76, 8);
  rungGeo.rotateZ(Math.PI * 0.5);
  const padGeo = new THREE.CylinderGeometry(0.32, 0.35, 2.55, 12);
  const footGeo = new THREE.BoxGeometry(1.32, 1.50, 0.95);
  const finialGeo = new THREE.ConeGeometry(0.22, 0.62, 10);
  disposables.geometries.push(poleGeo, rungGeo, padGeo, footGeo, finialGeo);

  // Twin-column aluminum lattice gantry towers grounded deeply (-1.6m) into snowpack
  const towerSpread = 0.36;
  const pillars = [
    { x: leftX, y: leftY, padMat: redPadMat, side: -1 },
    { x: rightX, y: rightY, padMat: bluePadMat, side: 1 },
  ];

  for (const p of pillars) {
    const colBottom = p.y - 1.6;
    const colH = topY + 0.25 - colBottom;

    for (const dxOff of [-towerSpread, towerSpread]) {
      const pole = new THREE.Mesh(poleGeo, trussMat);
      pole.scale.set(1, colH, 1);
      pole.position.set(p.x + dxOff, colBottom + colH * 0.5, z);
      pole.castShadow = true;
      pole.receiveShadow = true;
      gateGroup.add(pole);
    }

    // Horizontal truss cross-rungs along each vertical tower
    for (let ry = p.y + 2.4; ry <= topY; ry += 1.35) {
      const rung = new THREE.Mesh(rungGeo, trussMat);
      rung.position.set(p.x, ry, z);
      rung.castShadow = true;
      gateGroup.add(rung);
    }

    // Deeply embedded concrete/rubber snow footing so slopes never expose floating edges
    const foot = new THREE.Mesh(footGeo, footMat);
    foot.position.set(p.x, p.y - 0.58, z);
    foot.receiveShadow = true;
    gateGroup.add(foot);

    // FIS high-impact cylindrical crash pad protecting the inside leg of each tower
    const pad = new THREE.Mesh(padGeo, p.padMat);
    pad.position.set(p.x - p.side * towerSpread, p.y + 1.25, z);
    pad.castShadow = true;
    pad.receiveShadow = true;
    gateGroup.add(pad);

    const finial = new THREE.Mesh(finialGeo, p.padMat);
    finial.position.set(p.x, topY + 0.55, z);
    gateGroup.add(finial);
  }

  // Structural aluminum overhead gantry truss beams framing the banner cleanly
  const bannerWidth = width - towerSpread * 2 - 0.16;
  const beamGeo = new THREE.CylinderGeometry(0.085, 0.085, width + towerSpread * 2 + 0.5, 10);
  beamGeo.rotateZ(Math.PI * 0.5);
  disposables.geometries.push(beamGeo);

  const topBeam = new THREE.Mesh(beamGeo, trussMat);
  topBeam.position.set(cx, topY + 0.14, z);
  topBeam.castShadow = true;
  const botBeam = new THREE.Mesh(beamGeo, trussMat);
  botBeam.position.set(cx, topY - bannerHeight - 0.12, z);
  botBeam.castShadow = true;
  gateGroup.add(topBeam, botBeam);

  // Tensioned overhead alpine banner with exact 1:1 aspect-ratio high-DPI canvas & clean framed sides
  const bannerTex = createBannerTexture(label, bannerColor, bannerWidth, bannerHeight, {
    checkered,
    badge,
  });
  const bannerGeo = new THREE.BoxGeometry(bannerWidth, bannerHeight, 0.18);
  const bannerFaceMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    emissive: 0xffffff,
    emissiveMap: bannerTex,
    emissiveIntensity: 0.28,
    normalMap: fabricMaps.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: fabricMaps.roughnessMap,
    roughness: 0.46,
    metalness: 0.04,
  });
  disposables.textures.push(bannerTex);
  disposables.geometries.push(bannerGeo);
  disposables.materials.push(bannerFaceMat);

  // Map high-res banner only to front (+Z) and back (-Z); keep top/bottom/sides clean dark aluminum
  const bannerMaterials = [
    frameMat,
    frameMat,
    frameMat,
    frameMat,
    bannerFaceMat,
    bannerFaceMat,
  ];
  const banner = new THREE.Mesh(bannerGeo, bannerMaterials);
  banner.position.set(cx, topY - bannerHeight * 0.5, z);
  banner.castShadow = true;
  banner.receiveShadow = true;
  gateGroup.add(banner);

  // Painted snow threshold dye line conforming smoothly to terrain contour with zero Z-fighting
  const lineSegs = 24;
  const linePositions = new Float32Array((lineSegs + 1) * 2 * 3);
  const lineIndices = [];
  for (let i = 0; i <= lineSegs; i += 1) {
    const t = i / lineSegs;
    const lx = THREE.MathUtils.lerp(leftX + 0.5, rightX - 0.5, t);
    const lyF = getTerrainHeight(lx, z + 0.42) + 0.055;
    const lyB = getTerrainHeight(lx, z - 0.42) + 0.055;
    const base = i * 6;
    linePositions[base] = lx;
    linePositions[base + 1] = lyF;
    linePositions[base + 2] = z + 0.42;
    linePositions[base + 3] = lx;
    linePositions[base + 4] = lyB;
    linePositions[base + 5] = z - 0.42;
    if (i < lineSegs) {
      const a = i * 2;
      lineIndices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  lineGeo.setIndex(lineIndices);
  const lineMat = new THREE.MeshBasicMaterial({
    color: bannerColor,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  disposables.geometries.push(lineGeo);
  disposables.materials.push(lineMat);

  const snowLine = new THREE.Mesh(lineGeo, lineMat);
  snowLine.renderOrder = 1;
  gateGroup.add(snowLine);

  return gateGroup;
}

function buildCourseVisuals(obstacles = null) {
  const group = new THREE.Group();
  group.name = 'DailySlalomCourse';

  const disposables = {
    geometries: [],
    materials: [],
    textures: [],
  };

  // Start Gate at z = +4
  group.add(
    buildGateArchway({
      z: COURSE_START_Z + 4,
      width: 16.5,
      height: 7.2,
      bannerHeight: 2.35,
      label: 'DOWNRUSH START',
      badge: '0M',
      bannerColor: '#1e88e5',
      checkered: false,
      disposables,
    }),
  );

  // 3 Checkpoint Split Gates (-750m, -1500m, -2250m)
  CHECKPOINT_ZS.forEach((cpZ, idx) => {
    const distM = Math.abs(cpZ);
    group.add(
      buildGateArchway({
        z: cpZ,
        width: 22.5,
        height: 7.8,
        bannerHeight: 2.65,
        label: `CHECKPOINT ${idx + 1}`,
        badge: `${distM}M`,
        bannerColor: idx % 2 === 0 ? '#e53935' : '#1e88e5',
        checkered: false,
        disposables,
      }),
    );
  });

  // Grand Finish Gate & Finish Banner at z = -3000m
  group.add(
    buildGateArchway({
      z: COURSE_FINISH_Z,
      width: 26.0,
      height: 8.8,
      bannerHeight: 2.90,
      label: 'FINISH',
      badge: '3000M',
      bannerColor: '#e53935',
      checkered: true,
      disposables,
    }),
  );

  // Instanced Multi-Part Grounded Red & Blue Alpine Slalom Gate Flags (double-pole FIS style)
  const slalomEntries = [];
  let gateIndex = 0;

  for (let z = -65; z >= COURSE_FINISH_Z + 65; z -= 72) {
    if (CHECKPOINT_ZS.some((cpZ) => Math.abs(z - cpZ) < 32)) {
      continue;
    }

    const isRed = gateIndex % 2 === 0;
    const centerX = getCourseCenterX(z);
    const swayOffset = (isRed ? -1 : 1) * 4.4;
    const gateHalfSpan = 7.8;

    for (const side of [-1, 1]) {
      let fx = centerX + swayOffset + side * gateHalfSpan;
      // Verify clearance against ramps & boulders; nudge laterally outward if needed so zero poles clip
      if (obstacles?.isClearOfObstacles) {
        let clear = obstacles.isClearOfObstacles(fx, z, 2.4, false);
        if (!clear) {
          for (const shift of [2.5, 4.5, -2.5]) {
            const candidate = fx + side * shift;
            if (Math.abs(candidate - centerX) < 19.5 && obstacles.isClearOfObstacles(candidate, z, 2.4, false)) {
              fx = candidate;
              clear = true;
              break;
            }
          }
        }
        if (!clear) continue;
      }

      const fy = getTerrainHeight(fx, z);
      slalomEntries.push({ x: fx, y: fy, z, isRed, side });
    }
    gateIndex += 1;
  }

  const redEntries = slalomEntries.filter((e) => e.isRed);
  const blueEntries = slalomEntries.filter((e) => !e.isRed);

  const fabricMaps = getTechFabricMaps();

  // Deeply snow-anchored rubber base + inner/outer twin slalom poles + chevron fabric banner
  const baseBootGeo = new THREE.CylinderGeometry(0.11, 0.145, 0.65, 8);
  baseBootGeo.translate(0, -0.04, 0);

  const poleGeo = new THREE.CylinderGeometry(0.036, 0.040, 3.15, 8);
  poleGeo.translate(0, 1.24, 0);

  const outerPoleGeo = new THREE.CylinderGeometry(0.034, 0.038, 3.15, 8);
  outerPoleGeo.translate(0.92, 1.20, 0);

  const flagGeo = new THREE.BoxGeometry(0.90, 0.64, 0.024);
  flagGeo.translate(0.46, 2.26, 0);

  const bootMat = new THREE.MeshStandardMaterial({ color: 0x161f2c, roughness: 0.80, metalness: 0.14 });
  const redPoleMat = new THREE.MeshPhysicalMaterial({ color: 0xdc322f, roughness: 0.28, clearcoat: 0.6 });
  const bluePoleMat = new THREE.MeshPhysicalMaterial({ color: 0x1877d2, roughness: 0.28, clearcoat: 0.6 });
  const redFlagMat = new THREE.MeshStandardMaterial({
    map: getSlalomFlagTexture(true),
    normalMap: fabricMaps.normalMap,
    roughnessMap: fabricMaps.roughnessMap,
    roughness: 0.56,
  });
  const blueFlagMat = new THREE.MeshStandardMaterial({
    map: getSlalomFlagTexture(false),
    normalMap: fabricMaps.normalMap,
    roughnessMap: fabricMaps.roughnessMap,
    roughness: 0.56,
  });

  disposables.geometries.push(baseBootGeo, poleGeo, outerPoleGeo, flagGeo);
  disposables.materials.push(bootMat, redPoleMat, bluePoleMat, redFlagMat, blueFlagMat);

  function addInstancedFlags(entries, poleMaterial, flagMaterial) {
    const count = entries.length;
    if (count === 0) return;

    const bootMesh = new THREE.InstancedMesh(baseBootGeo, bootMat, count);
    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMaterial, count);
    const outerPoleMesh = new THREE.InstancedMesh(outerPoleGeo, poleMaterial, count);
    const flagMesh = new THREE.InstancedMesh(flagGeo, flagMaterial, count);

    poleMesh.castShadow = true;
    outerPoleMesh.castShadow = true;
    flagMesh.castShadow = true;
    bootMesh.frustumCulled = false;
    poleMesh.frustumCulled = false;
    outerPoleMesh.frustumCulled = false;
    flagMesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i += 1) {
      const e = entries[i];
      dummy.position.set(e.x, e.y, e.z);
      dummy.rotation.set(0, e.side > 0 ? 0 : Math.PI, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();

      bootMesh.setMatrixAt(i, dummy.matrix);
      poleMesh.setMatrixAt(i, dummy.matrix);
      outerPoleMesh.setMatrixAt(i, dummy.matrix);
      flagMesh.setMatrixAt(i, dummy.matrix);
    }

    bootMesh.instanceMatrix.needsUpdate = true;
    poleMesh.instanceMatrix.needsUpdate = true;
    outerPoleMesh.instanceMatrix.needsUpdate = true;
    flagMesh.instanceMatrix.needsUpdate = true;
    group.add(bootMesh, poleMesh, outerPoleMesh, flagMesh);
  }

  addInstancedFlags(redEntries, redPoleMat, redFlagMat);
  addInstancedFlags(blueEntries, bluePoleMat, blueFlagMat);

  return {
    group,
    dispose() {
      disposables.geometries.forEach((g) => g.dispose());
      disposables.materials.forEach((m) => m.dispose());
      disposables.textures.forEach((t) => t.dispose());
    },
  };
}

// ============================================================================
// 2. Semi-Transparent Cyan "Ghost Skier" 3D Mesh
// ============================================================================

function buildGhostSkierRig() {
  const root = new THREE.Group();
  root.name = 'CyanGhostSkier';
  root.visible = false;

  const cyanBodyMat = new THREE.MeshStandardMaterial({
    color: 0x00d9ff,
    emissive: 0x00b8e6,
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.1,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });

  const cyanAccentMat = new THREE.MeshBasicMaterial({
    color: 0x4df4ff,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });

  const leanPivot = new THREE.Group();
  root.add(leanPivot);

  const proceduralGroup = new THREE.Group();
  leanPivot.add(proceduralGroup);

  // Twin translucent cyan carving skis (instant fallback while GLB loads)
  const skiGeo = new THREE.BoxGeometry(0.12, 0.03, 1.85);
  for (const side of [-0.20, 0.20]) {
    const ski = new THREE.Mesh(skiGeo, cyanAccentMat);
    ski.position.set(side, 0.03, -0.04);
    proceduralGroup.add(ski);
  }

  // Articulated legs + crouching torso + helmet
  const legGeo = new THREE.CapsuleGeometry(0.08, 0.68, 6, 8);
  for (const side of [-0.17, 0.17]) {
    const leg = new THREE.Mesh(legGeo, cyanBodyMat);
    leg.position.set(side, 0.50, 0.04);
    leg.rotation.x = 0.22;
    proceduralGroup.add(leg);
  }

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.92, 0.06);
  proceduralGroup.add(torsoPivot);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.42, 6, 10), cyanBodyMat);
  torso.position.set(0, 0.28, 0);
  torsoPivot.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), cyanAccentMat);
  head.position.set(0, 0.70, -0.02);
  torsoPivot.add(head);

  // Translucent tucked arms + ski poles
  const poleGeo = new THREE.CylinderGeometry(0.01, 0.01, 1.15, 6);
  for (const side of [-1, 1]) {
    const pole = new THREE.Mesh(poleGeo, cyanAccentMat);
    pole.position.set(side * 0.28, 0.24, 0.42);
    pole.rotation.x = -1.25;
    torsoPivot.add(pole);
  }

  // Floating cyan chevron beacon above ghost helmet so rival is always readable down-slope
  const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), cyanAccentMat);
  beacon.position.set(0, 2.35, 0);
  root.add(beacon);

  // Progressively load realistic holographic GLB ghost skier (skier_human_blue + skis_racing + helmet)
  let disposed = false;
  let glbGhostPose = null;
  let glbGhostHolder = null;

  const loader = new GLTFLoader();
  Promise.all([
    loader.loadAsync('./assets/models/skier_human_blue.glb'),
    loader.loadAsync('./assets/models/skis_racing.glb'),
    loader.loadAsync('./assets/models/ski_helmet_white.glb'),
  ])
    .then(([humanGltf, skisGltf, helmetGltf]) => {
      if (disposed) return;

      const humanRoot = humanGltf.scene;
      humanRoot.updateMatrixWorld(true);
      humanRoot.traverse((obj) => {
        if (obj.isMesh) {
          obj.frustumCulled = false;
          obj.material = cyanBodyMat;
        }
      });

      const normKey = (s) => s.replace(/[\s_.-]+/g, '').toLowerCase();
      const rawBoneLookup = new Map();
      humanRoot.traverse((obj) => {
        if (obj.isBone || obj.name) {
          const k = normKey(obj.name);
          if (k && !rawBoneLookup.has(k)) rawBoneLookup.set(k, obj);
        }
      });

      const boneMap = {};
      for (const name of [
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
        'Bip01 L UpperArm',
        'Bip01 L Forearm',
        'Bip01 R UpperArm',
        'Bip01 R Forearm',
      ]) {
        const b = humanRoot.getObjectByName(name) || rawBoneLookup.get(normKey(name));
        if (!b) continue;
        const restWorldQ = b.getWorldQuaternion(new THREE.Quaternion());
        boneMap[name] = {
          bone: b,
          restLocalQ: b.quaternion.clone(),
          restWorldQ,
          invRestWorldQ: restWorldQ.clone().invert(),
        };
      }

      const headRec = boneMap['Bip01 Head'];
      if (headRec) {
        const anchor = new THREE.Group();
        anchor.quaternion.copy(headRec.invRestWorldQ);
        headRec.bone.add(anchor);
        helmetGltf.scene.traverse((obj) => {
          if (obj.isMesh) {
            const hm = new THREE.Mesh(obj.geometry.clone(), cyanAccentMat);
            hm.scale.setScalar(0.172);
            hm.position.set(0, 0.072, 0.002);
            anchor.add(hm);
          }
        });
      }

      const holder = new THREE.Group();
      holder.name = 'GLBGhostSkierAssembly';

      const bodyHolder = new THREE.Group();
      bodyHolder.rotation.y = Math.PI;
      bodyHolder.position.set(0, 0.04, 0.02);
      bodyHolder.add(humanRoot);
      holder.add(bodyHolder);

      skisGltf.scene.traverse((obj) => {
        if (obj.isMesh) {
          const sm = new THREE.Mesh(obj.geometry.clone(), cyanAccentMat);
          sm.rotation.x = -Math.PI * 0.5;
          sm.scale.setScalar(0.94);
          sm.position.set(0, 0.05, -0.05);
          holder.add(sm);
        }
      });

      const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
      const tmpCharQ = new THREE.Quaternion();
      const tmpLocalQ = new THREE.Quaternion();

      function poseGhostBone(key, pitchX, yawY = 0, rollZ = 0) {
        const rec = boneMap[key];
        if (!rec) return;
        tmpEuler.set(pitchX, yawY, rollZ, 'YXZ');
        tmpCharQ.setFromEuler(tmpEuler);
        tmpLocalQ.copy(rec.invRestWorldQ).multiply(tmpCharQ).multiply(rec.restWorldQ);
        rec.bone.quaternion.copy(rec.restLocalQ).multiply(tmpLocalQ);
      }

      glbGhostPose = (tuck) => {
        const kneeBend = 0.65 + tuck * 0.55;
        const thighFwd = kneeBend * 0.50;
        const drop = 0.793 * (1 - Math.cos(thighFwd));
        bodyHolder.position.y = 0.04 - drop;

        poseGhostBone('Bip01 L Thigh', -thighFwd, 0, -0.04);
        poseGhostBone('Bip01 L Calf', kneeBend, 0, 0.03);
        poseGhostBone('Bip01 L Foot', -thighFwd, 0, 0);
        poseGhostBone('Bip01 R Thigh', -thighFwd, 0, 0.04);
        poseGhostBone('Bip01 R Calf', kneeBend, 0, -0.03);
        poseGhostBone('Bip01 R Foot', -thighFwd, 0, 0);

        const torsoFwd = 0.40 + tuck * 0.70;
        poseGhostBone('Bip01 Spine', torsoFwd * 0.32, 0, 0);
        poseGhostBone('Bip01 Spine1', torsoFwd * 0.34, 0, 0);
        poseGhostBone('Bip01 Spine2', torsoFwd * 0.34, 0, 0);
        poseGhostBone('Bip01 Neck', -torsoFwd * 0.34, 0, 0);
        poseGhostBone('Bip01 Head', -torsoFwd * 0.42, 0, 0);

        const armFwd = 0.58 + tuck * 0.54;
        const adduct = 0.64 + tuck * 0.14;
        poseGhostBone('Bip01 L UpperArm', -armFwd, -0.18 - 0.16 * tuck, -adduct);
        poseGhostBone('Bip01 R UpperArm', -armFwd, 0.18 + 0.16 * tuck, adduct);
        poseGhostBone('Bip01 L Forearm', -(0.95 + tuck * 0.78), -0.32 - 0.20 * tuck, 0.14);
        poseGhostBone('Bip01 R Forearm', -(0.95 + tuck * 0.78), 0.32 + 0.20 * tuck, -0.14);
      };

      glbGhostPose(0.25);
      glbGhostHolder = holder;
      proceduralGroup.visible = false;
      leanPivot.add(holder);
    })
    .catch((err) => {
      console.warn('GLB ghost skier load failed; keeping procedural ghost:', err);
    });

  function setPose(sample, elapsedTime) {
    if (!sample) {
      root.visible = false;
      return;
    }

    root.visible = true;
    root.position.set(sample.x, sample.y, sample.z);
    root.rotation.set(0, sample.h ?? 0, 0);
    leanPivot.rotation.z = sample.l ?? 0;

    // Subtle speed tuck on ghost torso
    const tuck = THREE.MathUtils.clamp(((sample.s ?? 15) - 10) / 24, 0, 1);
    if (glbGhostPose) {
      glbGhostPose(tuck);
    } else {
      torsoPivot.rotation.x = -(0.3 + tuck * 0.72);
      torsoPivot.position.y = 0.94 - tuck * 0.16;
    }

    // Gentle floating bob on beacon
    beacon.position.y = 2.35 + Math.sin(elapsedTime * 4.2) * 0.14;
    beacon.rotation.y = elapsedTime * 2.2;
  }

  function dispose() {
    disposed = true;
    if (glbGhostHolder) {
      glbGhostHolder.traverse((node) => {
        if (node.isMesh) node.geometry?.dispose();
      });
    }
    root.traverse((node) => {
      if (node.isMesh) node.geometry?.dispose();
    });
    cyanBodyMat.dispose();
    cyanAccentMat.dispose();
  }

  return { root, setPose, dispose };
}

// ============================================================================
// 3. Ghost Interpolation & Live Pace Comparison Helpers
// ============================================================================

/**
 * Interpolates a recorded ~15 Hz ghost run at exact runTime (seconds).
 */
function sampleGhostAtTime(points, timeSec) {
  if (!Array.isArray(points) || points.length === 0) return null;
  if (timeSec <= points[0].t) return points[0];
  const last = points[points.length - 1];
  if (timeSec >= last.t) return last;

  // Binary search for bracketing keyframes
  let lo = 0;
  let hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= timeSec) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const a = points[lo];
  const b = points[hi];
  const span = Math.max(b.t - a.t, 0.0001);
  const alpha = THREE.MathUtils.clamp((timeSec - a.t) / span, 0, 1);

  return {
    t: timeSec,
    x: THREE.MathUtils.lerp(a.x, b.x, alpha),
    y: THREE.MathUtils.lerp(a.y, b.y, alpha),
    z: THREE.MathUtils.lerp(a.z, b.z, alpha),
    s: THREE.MathUtils.lerp(a.s ?? 0, b.s ?? 0, alpha),
    l: THREE.MathUtils.lerp(a.l ?? 0, b.l ?? 0, alpha),
    h: THREE.MathUtils.lerp(a.h ?? 0, b.h ?? 0, alpha),
  };
}

/**
 * Finds the ghost's elapsed time when crossing a given downhill `targetZ`
 * so we can display live "Faster / Slower than best" delta continuously.
 */
function estimateGhostTimeAtZ(points, targetZ) {
  if (!Array.isArray(points) || points.length < 2) return null;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    if (curr.z <= targetZ && prev.z >= targetZ) {
      const dz = prev.z - curr.z;
      const alpha = dz > 0.0001 ? THREE.MathUtils.clamp((prev.z - targetZ) / dz, 0, 1) : 0;
      return THREE.MathUtils.lerp(prev.t, curr.t, alpha);
    }
  }
  return null;
}

// ============================================================================
// 4. LocalStorage Personal Best Persistence
// ============================================================================

function loadPersonalBest(dateKey) {
  try {
    const raw = window.localStorage.getItem(PB_STORAGE_PREFIX + dateKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.time === 'number' && Array.isArray(parsed.ghostPoints)) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function savePersonalBest(dateKey, runData) {
  try {
    window.localStorage.setItem(PB_STORAGE_PREFIX + dateKey, JSON.stringify(runData));
  } catch {
    // Ignore storage quota errors
  }
}

function loadSavedPlayerName() {
  try {
    return window.localStorage.getItem(NAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function savePlayerName(name) {
  try {
    window.localStorage.setItem(NAME_STORAGE_KEY, name);
  } catch {
    // Ignore storage errors
  }
}

function loadGhostEnabled() {
  try {
    const raw = window.localStorage.getItem(GHOST_VISIBLE_STORAGE_KEY);
    if (raw === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

function saveGhostEnabled(enabled) {
  try {
    window.localStorage.setItem(GHOST_VISIBLE_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

// ============================================================================
// 5. Downrush Daily Game Loop Controller
// ============================================================================

export function createDailyGame({ scene, skier, obstacles = null, ui }) {
  const { date: dailyDate } = getDailySeed();

  const courseVisuals = buildCourseVisuals(obstacles);
  scene.add(courseVisuals.group);

  const ghostRig = buildGhostSkierRig();
  scene.add(ghostRig.root);

  let personalBest = loadPersonalBest(dailyDate);
  let leaderboardEntries = [];
  let activeGhost = null; // { label, time, splits, ghostPoints }
  let ghostEnabled = loadGhostEnabled();

  // Active run recording state
  let currentGhostPoints = [];
  let nextSampleTime = 0;
  let currentSplits = [null, null, null];
  let finishHandled = false;
  let completedRun = null; // { time, splits, ghostPoints, maxSpeedKmh, isNewPB }
  let splitToastTimer = 0;
  let multiplayerActive = false;

  function setGhostEnabled(enabled) {
    ghostEnabled = Boolean(enabled);
    saveGhostEnabled(ghostEnabled);
    if (!ghostEnabled) {
      ghostRig.root.visible = false;
    }
    updateGhostHudLabel();
    ui.onGhostToggleChange?.(ghostEnabled);
    return ghostEnabled;
  }

  function isGhostEnabled() {
    return ghostEnabled;
  }

  function setActiveGhostFromPB() {
    if (personalBest && personalBest.ghostPoints?.length > 1) {
      activeGhost = {
        label: `Personal Best (${formatTimeMs(personalBest.time)})`,
        name: 'Personal Best',
        time: personalBest.time,
        splits: personalBest.splits || [],
        ghostPoints: personalBest.ghostPoints,
      };
    } else {
      activeGhost = null;
    }
    updateGhostHudLabel();
  }

  function setActiveGhostFromRun(entry, rankLabel = '') {
    if (!entry || !Array.isArray(entry.ghostPoints) || entry.ghostPoints.length < 2) {
      return;
    }
    const prefix = rankLabel ? `${rankLabel} ` : '';
    activeGhost = {
      label: `${prefix}${entry.name} (${formatTimeMs(entry.time)})`,
      name: entry.name,
      time: entry.time,
      splits: entry.splits || [],
      ghostPoints: entry.ghostPoints,
    };
    updateGhostHudLabel();
  }

  function updateGhostHudLabel() {
    if (!ui.ghostBadgeEl) return;
    if (!ghostEnabled) {
      ui.ghostBadgeEl.textContent = 'Ghost: Off';
      ui.ghostBadgeEl.dataset.disabled = 'true';
      return;
    }
    delete ui.ghostBadgeEl.dataset.disabled;
    ui.ghostBadgeEl.textContent = activeGhost
      ? `Ghost: ${activeGhost.label}`
      : 'Ghost: First Daily Run';
  }

  function showSplitToast(label, splitTime, delta) {
    if (!ui.splitToastEl || !ui.splitToastTitleEl || !ui.splitToastDeltaEl) return;
    ui.splitToastTitleEl.textContent = `${label} • ${formatTimeMs(splitTime)}`;
    ui.splitToastDeltaEl.textContent = formatDelta(delta);
    ui.splitToastDeltaEl.dataset.trend =
      delta === null ? 'neutral' : delta <= -0.005 ? 'faster' : delta >= 0.005 ? 'slower' : 'neutral';
    ui.splitToastEl.hidden = false;
    splitToastTimer = 2.6;
  }

  function renderSplitPills() {
    if (!ui.splitEls) return;
    for (let i = 0; i < CHECKPOINT_ZS.length; i += 1) {
      const el = ui.splitEls[i];
      if (!el) continue;
      const val = currentSplits[i];
      el.textContent = val !== null ? formatTimeMs(val) : '--.---s';
      el.dataset.crossed = val !== null ? 'true' : 'false';
    }
  }

  function resetRunState() {
    currentGhostPoints = [];
    nextSampleTime = 0;
    currentSplits = [null, null, null];
    finishHandled = false;
    completedRun = null;
    splitToastTimer = 0;
    if (ui.splitToastEl) ui.splitToastEl.hidden = true;
    closeModal();
    renderSplitPills();
    updateGhostHudLabel();
  }

  function startFreshRun() {
    ui.onStartRun?.();
    skier.setPaused(false);
    skier.reset();
    resetRunState();
    ui.onPauseChange?.(false);
  }

  // --------------------------------------------------------------------------
  // End-of-Run & Top 10 Leaderboard Modal UI (Safe DOM construction, zero innerHTML)
  // --------------------------------------------------------------------------

  function closeModal() {
    if (ui.modalEl) {
      ui.modalEl.hidden = true;
    }
  }

  function renderLeaderboardList() {
    const listEl = ui.leaderboardListEl;
    if (!listEl) return;
    listEl.replaceChildren();

    if (ui.leaderboardSourceEl) {
      ui.leaderboardSourceEl.textContent = isFirebaseConfigured()
        ? `Live Global Top 10 • ${dailyDate}`
        : `Local Top 10 (${dailyDate}) • Add Firebase config in firebase.js for global sync`;
    }

    if (leaderboardEntries.length === 0) {
      const emptyRow = document.createElement('li');
      emptyRow.className = 'lb-empty';
      emptyRow.textContent = 'No times posted yet for today. Finish a run to set the #1 ghost!';
      listEl.appendChild(emptyRow);
      return;
    }

    leaderboardEntries.slice(0, 10).forEach((entry, idx) => {
      const row = document.createElement('li');
      row.className = 'lb-row';

      const rank = document.createElement('span');
      rank.className = 'lb-rank';
      rank.textContent = `#${idx + 1}`;

      const nameSpan = document.createElement('span');
      nameSpan.className = 'lb-name';
      nameSpan.textContent = entry.name;

      const timeSpan = document.createElement('span');
      timeSpan.className = 'lb-time';
      timeSpan.textContent = formatTimeMs(entry.time);

      const raceBtn = document.createElement('button');
      raceBtn.type = 'button';
      raceBtn.className = 'lb-ghost-btn';
      const hasGhost = Array.isArray(entry.ghostPoints) && entry.ghostPoints.length > 1;
      raceBtn.disabled = !hasGhost;
      raceBtn.textContent = hasGhost ? 'Race this Ghost' : 'No Ghost';
      raceBtn.addEventListener('click', () => {
        setActiveGhostFromRun(entry, `#${idx + 1}`);
        setGhostEnabled(true);
        startFreshRun();
      });

      row.append(rank, nameSpan, timeSpan, raceBtn);
      listEl.appendChild(row);
    });
  }

  function renderFinishSummary() {
    if (!ui.finishSummaryEl) return;

    if (!completedRun) {
      ui.finishSummaryEl.hidden = true;
      return;
    }

    ui.finishSummaryEl.hidden = false;

    if (ui.finalTimeEl) {
      ui.finalTimeEl.textContent = formatTimeMs(completedRun.time);
    }

    if (ui.pbBadgeEl) {
      ui.pbBadgeEl.hidden = !completedRun.isNewPB;
    }

    if (ui.vsBestEl) {
      const topEntry = leaderboardEntries[0];
      if (topEntry) {
        const deltaTop = completedRun.time - topEntry.time;
        ui.vsBestEl.textContent = `vs Today's #1 (${topEntry.name}): ${formatDelta(deltaTop)}`;
        ui.vsBestEl.dataset.trend =
          deltaTop <= -0.005 ? 'faster' : deltaTop >= 0.005 ? 'slower' : 'neutral';
      } else if (personalBest) {
        const deltaPb = completedRun.time - personalBest.time;
        ui.vsBestEl.textContent = completedRun.isNewPB
          ? 'New Daily Personal Best!'
          : `vs Personal Best: ${formatDelta(deltaPb)}`;
        ui.vsBestEl.dataset.trend = completedRun.isNewPB ? 'faster' : 'slower';
      } else {
        ui.vsBestEl.textContent = 'First completed run today!';
        ui.vsBestEl.dataset.trend = 'neutral';
      }
    }

    // Split breakdown table
    if (ui.splitBreakdownEl) {
      ui.splitBreakdownEl.replaceChildren();
      const refSplits = activeGhost?.splits || personalBest?.splits || [];
      const rows = [
        { label: 'CP 1 (750m)', time: completedRun.splits[0], ref: refSplits[0] },
        { label: 'CP 2 (1500m)', time: completedRun.splits[1], ref: refSplits[1] },
        { label: 'CP 3 (2250m)', time: completedRun.splits[2], ref: refSplits[2] },
        { label: 'Finish (3000m)', time: completedRun.time, ref: activeGhost?.time ?? personalBest?.time },
      ];

      for (const item of rows) {
        const rowEl = document.createElement('div');
        rowEl.className = 'split-row';

        const lbl = document.createElement('span');
        lbl.className = 'split-row-label';
        lbl.textContent = item.label;

        const tm = document.createElement('span');
        tm.className = 'split-row-time';
        tm.textContent = formatTimeMs(item.time);

        const dl = document.createElement('span');
        dl.className = 'split-row-delta';
        const delta =
          typeof item.time === 'number' && typeof item.ref === 'number'
            ? item.time - item.ref
            : null;
        dl.textContent = delta !== null ? formatDelta(delta) : '--';
        dl.dataset.trend =
          delta === null ? 'neutral' : delta <= -0.005 ? 'faster' : delta >= 0.005 ? 'slower' : 'neutral';

        rowEl.append(lbl, tm, dl);
        ui.splitBreakdownEl.appendChild(rowEl);
      }
    }

    if (ui.submitFormEl) {
      ui.submitFormEl.hidden = false;
    }
    if (ui.submitStatusEl) {
      ui.submitStatusEl.textContent = '';
    }
    if (ui.nameInputEl && !ui.nameInputEl.value) {
      ui.nameInputEl.value = loadSavedPlayerName();
    }
    if (ui.submitBtnEl) {
      ui.submitBtnEl.disabled = false;
      ui.submitBtnEl.textContent = 'Submit Time';
    }
  }

  async function refreshLeaderboard({ selectTopGhostIfUnset = false } = {}) {
    leaderboardEntries = await getLeaderboard(dailyDate);
    if (selectTopGhostIfUnset && !activeGhost && leaderboardEntries[0]?.ghostPoints?.length > 1) {
      setActiveGhostFromRun(leaderboardEntries[0], '#1');
    } else if (selectTopGhostIfUnset && leaderboardEntries[0]?.ghostPoints?.length > 1) {
      // Automatically race today's Top #1 Firestore ghost when faster than local PB
      if (!personalBest || leaderboardEntries[0].time <= personalBest.time) {
        setActiveGhostFromRun(leaderboardEntries[0], '#1');
      }
    }
    renderLeaderboardList();
    if (completedRun) {
      renderFinishSummary();
    }
  }

  function openLeaderboardModal() {
    if (!ui.modalEl) return;
    skier.setPaused(true);
    ui.onPauseChange?.(true);
    renderFinishSummary();
    renderLeaderboardList();
    ui.modalEl.hidden = false;
    refreshLeaderboard();
  }

  // Wire modal buttons & submit form
  ui.submitFormEl?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!completedRun) return;

    const rawName = ui.nameInputEl?.value?.trim() || 'Alpine Skier';
    savePlayerName(rawName);

    if (ui.submitBtnEl) {
      ui.submitBtnEl.disabled = true;
      ui.submitBtnEl.textContent = 'Submitting...';
    }
    if (ui.submitStatusEl) {
      ui.submitStatusEl.textContent = 'Saving run and ghost replay...';
    }

    try {
      await submitRun(
        dailyDate,
        rawName,
        completedRun.time,
        completedRun.ghostPoints,
        completedRun.splits,
      );
      if (ui.submitStatusEl) {
        ui.submitStatusEl.textContent = isFirebaseConfigured()
          ? 'Submitted to today’s global leaderboard!'
          : 'Saved to today’s local leaderboard!';
      }
      if (ui.submitBtnEl) {
        ui.submitBtnEl.textContent = 'Submitted ✓';
      }
      await refreshLeaderboard();
    } catch {
      if (ui.submitStatusEl) {
        ui.submitStatusEl.textContent = 'Could not submit run right now. Please try again.';
      }
      if (ui.submitBtnEl) {
        ui.submitBtnEl.disabled = false;
        ui.submitBtnEl.textContent = 'Submit Time';
      }
    }
  });

  ui.raceAgainBtnEl?.addEventListener('click', () => {
    startFreshRun();
  });

  ui.closeModalBtnEl?.addEventListener('click', () => {
    closeModal();
    if (typeof ui.onModalClose === 'function') {
      ui.onModalClose({ finishHandled });
    } else if (!finishHandled) {
      skier.setPaused(false);
      ui.onPauseChange?.(false);
    }
  });

  ui.openLeaderboardBtnEl?.addEventListener('click', () => {
    openLeaderboardModal();
  });

  // Initial ghost setup: load local PB immediately, then fetch today's Firestore Top #1 ghost
  setActiveGhostFromPB();
  ui.onGhostToggleChange?.(ghostEnabled);
  refreshLeaderboard({ selectTopGhostIfUnset: true });

  // --------------------------------------------------------------------------
  // Per-Frame Daily Loop Update
  // --------------------------------------------------------------------------

  function update(delta, elapsedSec, telemetry) {
    // Handle quick Restart (R) detected via skier runTime drop
    if (telemetry.runTime < 0.08 && currentGhostPoints.length > 5) {
      resetRunState();
    }

    // Fade split toast after 2.6 seconds
    if (splitToastTimer > 0) {
      splitToastTimer -= delta;
      if (splitToastTimer <= 0 && ui.splitToastEl) {
        ui.splitToastEl.hidden = true;
      }
    }

    // Record ~15 Hz ghost samples while actively racing
    if (!skier.isPaused() && !finishHandled && telemetry.runTime >= nextSampleTime) {
      currentGhostPoints.push({
        t: telemetry.runTime,
        x: telemetry.x,
        y: telemetry.y,
        z: telemetry.z,
        s: telemetry.speedMs,
        l: telemetry.lean,
        h: telemetry.heading,
      });
      nextSampleTime = telemetry.runTime + GHOST_SAMPLE_INTERVAL;
    }

    // Detect crossing each of the 3 checkpoints (-750m, -1500m, -2250m)
    if (!finishHandled) {
      for (let i = 0; i < CHECKPOINT_ZS.length; i += 1) {
        if (currentSplits[i] === null && telemetry.z <= CHECKPOINT_ZS[i]) {
          currentSplits[i] = telemetry.runTime;
          renderSplitPills();

          const refSplit = activeGhost?.splits?.[i] ??
            estimateGhostTimeAtZ(activeGhost?.ghostPoints, CHECKPOINT_ZS[i]);
          const deltaSplit = typeof refSplit === 'number' ? telemetry.runTime - refSplit : null;
          showSplitToast(`CP ${i + 1}`, telemetry.runTime, deltaSplit);
        }
      }
    }

    // Update live Cyan Ghost Skier mesh racing alongside player (hidden in multiplayer or when disabled)
    if (!multiplayerActive && ghostEnabled && !skier.isPaused() && activeGhost?.ghostPoints?.length > 1) {
      const ghostSample = sampleGhostAtTime(activeGhost.ghostPoints, telemetry.runTime);
      ghostRig.setPose(ghostSample, elapsedSec);
    } else if (!multiplayerActive && ghostEnabled && skier.isPaused() && telemetry.runTime > 0.05 && activeGhost?.ghostPoints?.length > 1) {
      // Keep ghost frozen in place while paused mid-run, but keep summit preview uncluttered on Intro/Settings
      const ghostSample = sampleGhostAtTime(activeGhost.ghostPoints, telemetry.runTime);
      ghostRig.setPose(ghostSample, elapsedSec);
    } else {
      ghostRig.setPose(null, elapsedSec);
    }

    // Compute live "Faster / Slower than best" pace delta at current downhill Z
    let liveDelta = null;
    if (!multiplayerActive && activeGhost?.ghostPoints?.length > 1 && telemetry.z < COURSE_START_Z - 15) {
      const refTimeAtZ = estimateGhostTimeAtZ(activeGhost.ghostPoints, telemetry.z);
      if (refTimeAtZ !== null) {
        liveDelta = telemetry.runTime - refTimeAtZ;
      }
    }

    // Detect crossing Finish Gate (z <= -3000m)
    if (!finishHandled && telemetry.finished) {
      finishHandled = true;
      if (multiplayerActive) {
        return {
          dailyDate,
          liveDelta: null,
          splits: currentSplits,
          activeGhostLabel: null,
          ghostEnabled,
          finished: true,
        };
      }

      currentGhostPoints.push({
        t: telemetry.runTime,
        x: telemetry.x,
        y: telemetry.y,
        z: telemetry.z,
        s: telemetry.speedMs,
        l: telemetry.lean,
        h: telemetry.heading,
      });

      const isNewPB = !personalBest || telemetry.runTime < personalBest.time;
      completedRun = {
        date: dailyDate,
        time: telemetry.runTime,
        splits: [...currentSplits],
        ghostPoints: currentGhostPoints,
        maxSpeedKmh: telemetry.maxSpeedKmh,
        isNewPB,
      };

      if (isNewPB) {
        personalBest = {
          date: dailyDate,
          time: completedRun.time,
          splits: completedRun.splits,
          ghostPoints: completedRun.ghostPoints,
          maxSpeedKmh: completedRun.maxSpeedKmh,
        };
        savePersonalBest(dailyDate, personalBest);
        if (!activeGhost || completedRun.time < activeGhost.time) {
          setActiveGhostFromPB();
        }
      }

      openLeaderboardModal();
    }

    return {
      dailyDate,
      liveDelta,
      splits: currentSplits,
      activeGhostLabel: activeGhost?.label || null,
      ghostEnabled,
      finished: finishHandled,
    };
  }

  return {
    dailyDate,
    update,
    resetRun: startFreshRun,
    resetStateOnly: resetRunState,
    openLeaderboard: openLeaderboardModal,
    closeLeaderboard: closeModal,
    setGhostEnabled,
    isGhostEnabled,
    setMultiplayerActive(active) {
      multiplayerActive = Boolean(active);
      if (multiplayerActive) {
        ghostRig.root.visible = false;
      }
    },
    dispose() {
      courseVisuals.dispose();
      ghostRig.dispose();
    },
  };
}
