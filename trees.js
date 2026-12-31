import * as THREE from 'three';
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
  // Distinct salt from terrain.js so forest distribution is deterministic & independent
  return mulberry32((seed ^ 0x9e3779b9) >>> 0);
}

// ============================================================================
// Procedural Multi-Tier Radiating Bough Pine Geometry Builders
// (Individual sculpted 3D drooping pine fronds + matching upper snow pillows)
// ============================================================================

function mergeTreeParts(parts) {
  let totalVerts = 0;
  let totalIndices = 0;

  for (const part of parts) {
    totalVerts += part.positions.length / 3;
    totalIndices += part.indices.length;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const heightNorm = new Float32Array(totalVerts);
  const outerFactor = new Float32Array(totalVerts);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (const part of parts) {
    const vertCount = part.positions.length / 3;
    positions.set(part.positions, vOffset * 3);
    normals.set(part.normals, vOffset * 3);
    heightNorm.set(part.heightNorm, vOffset);
    outerFactor.set(part.outerFactor, vOffset);

    for (let i = 0; i < part.indices.length; i += 1) {
      indices[iOffset + i] = part.indices[i] + vOffset;
    }

    vOffset += vertCount;
    iOffset += part.indices.length;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('aHeightNorm', new THREE.BufferAttribute(heightNorm, 1));
  geometry.setAttribute('aOuterFactor', new THREE.BufferAttribute(outerFactor, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  return geometry;
}

const TREE_TOTAL_HEIGHT = 9.0;

/**
 * Natural tapered alpine trunk with flared roots extending below y = 0 so
 * trees never float on steep mountain gullies.
 */
function buildTrunkGeometry() {
  const radialSegs = 7;
  const heightRings = [
    { y: -1.2, r: 0.34, bendX: 0.0, bendZ: 0.0 },
    { y: 0.0, r: 0.26, bendX: 0.01, bendZ: 0.0 },
    { y: 2.0, r: 0.20, bendX: 0.03, bendZ: -0.02 },
    { y: 4.4, r: 0.14, bendX: 0.04, bendZ: 0.01 },
    { y: 6.8, r: 0.08, bendX: 0.02, bendZ: 0.02 },
    { y: 8.2, r: 0.03, bendX: 0.0, bendZ: 0.0 },
  ];

  const positions = [];
  const normals = [];
  const heightNorm = [];
  const outerFactor = [];
  const indices = [];

  const ringCount = heightRings.length;
  const stride = radialSegs + 1;

  for (let r = 0; r < ringCount; r += 1) {
    const ring = heightRings[r];
    const hNorm = Math.max(0, ring.y / TREE_TOTAL_HEIGHT);

    for (let s = 0; s <= radialSegs; s += 1) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const flute = r <= 1 ? 1.0 + Math.sin(theta * 5.0) * 0.08 : 1.0;
      const rad = ring.r * flute;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);

      positions.push(ring.bendX + cos * rad, ring.y, ring.bendZ + sin * rad);
      normals.push(cos, 0.1, sin);
      heightNorm.push(hNorm);
      outerFactor.push(0.0);
    }
  }

  for (let r = 0; r < ringCount - 1; r += 1) {
    for (let s = 0; s < radialSegs; s += 1) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;

      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  return mergeTreeParts([{ positions, normals, heightNorm, outerFactor, indices }]);
}

// 7 nested whorls of individual radiating, snow-laden drooping alpine spruce boughs
const BOUGH_WHORLS = [
  { y: 1.65, count: 8, length: 2.65, width: 1.15, thickness: 0.38, droop: 0.78, twist: 0.12 },
  { y: 2.75, count: 7, length: 2.32, width: 1.02, thickness: 0.34, droop: 0.68, twist: 0.58 },
  { y: 3.85, count: 7, length: 1.98, width: 0.90, thickness: 0.31, droop: 0.58, twist: 1.12 },
  { y: 4.92, count: 6, length: 1.62, width: 0.78, thickness: 0.28, droop: 0.46, twist: 0.34 },
  { y: 5.95, count: 6, length: 1.26, width: 0.64, thickness: 0.24, droop: 0.35, twist: 0.95 },
  { y: 6.92, count: 5, length: 0.90, width: 0.50, thickness: 0.20, droop: 0.24, twist: 0.22 },
  { y: 7.78, count: 4, length: 0.54, width: 0.34, thickness: 0.16, droop: 0.12, twist: 0.78 },
];

/**
 * Adds a single sculpted 3D drooping pine bough frond (needle cluster pad)
 * radiating outward from the trunk at `angle`.
 * Built from 3 cross-section diamonds (root, arched mid-bough, drooping tip)
 * so every branch has real 3D thickness, shaded undersides, and organic air gaps.
 */
function addNeedleBough(part, yAttach, angle, length, width, thickness, droop, rollBias) {
  const baseIdx = part.positions.length / 3;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Tangent perpendicular to bough axis in XZ
  const tx = -sin;
  const tz = cos;

  function pushVert(along, across, dy, outerVal) {
    const x = cos * along + tx * across;
    const z = sin * along + tz * across;
    const y = yAttach + dy;
    part.positions.push(x, y, z);
    part.normals.push(0, 1, 0);
    part.heightNorm.push(Math.max(0, y / TREE_TOTAL_HEIGHT));
    part.outerFactor.push(outerVal);
  }

  // 0: Root attachment inside trunk collar
  pushVert(0.08, 0.0, 0.12, 0.08);

  // Mid-bough arched diamond (widest part of the needle frond)
  const midAlong = length * 0.46;
  const midDroop = -droop * 0.34;
  const halfW = width * 0.5;
  pushVert(midAlong, 0.0, midDroop + thickness * 0.45, 0.62); // 1: mid top spine
  pushVert(midAlong, halfW, midDroop - 0.08 + rollBias, 0.78); // 2: mid right edge
  pushVert(midAlong, 0.0, midDroop - thickness * 0.68, 0.18); // 3: mid underside keel
  pushVert(midAlong, -halfW, midDroop - 0.08 - rollBias, 0.78); // 4: mid left edge

  // Secondary outer-mid taper for feathery pine branch silhouette
  const outAlong = length * 0.78;
  const outDroop = -droop * 0.76;
  const outHalfW = width * 0.34;
  pushVert(outAlong, 0.0, outDroop + thickness * 0.22, 0.88); // 5: outer top
  pushVert(outAlong, outHalfW, outDroop - 0.06, 0.94); // 6: outer right
  pushVert(outAlong, 0.0, outDroop - thickness * 0.34, 0.32); // 7: outer underside
  pushVert(outAlong, -outHalfW, outDroop - 0.06, 0.94); // 8: outer left

  // 9: Drooping outer needle tip (slight upward curl at very tip like real spruce!)
  pushVert(length, 0.0, -droop + 0.05, 1.0);

  const i = baseIdx;
  // Root to mid ring (outward CCW winding)
  part.indices.push(
    i + 0, i + 2, i + 1,
    i + 0, i + 3, i + 2,
    i + 0, i + 4, i + 3,
    i + 0, i + 1, i + 4,
  );
  // Mid ring to outer ring
  part.indices.push(
    i + 1, i + 2, i + 6, i + 1, i + 6, i + 5,
    i + 2, i + 3, i + 7, i + 2, i + 7, i + 6,
    i + 3, i + 4, i + 8, i + 3, i + 8, i + 7,
    i + 4, i + 1, i + 5, i + 4, i + 5, i + 8,
  );
  // Outer ring to drooping tip
  part.indices.push(
    i + 5, i + 6, i + 9,
    i + 6, i + 7, i + 9,
    i + 7, i + 8, i + 9,
    i + 8, i + 5, i + 9,
  );
}

/**
 * Adds a sculpted, pillowy white snow cap resting cleanly ON TOP of the
 * corresponding pine bough frond, following its exact drooping arc.
 */
function addSnowPillow(part, yAttach, angle, length, width, thickness, droop, rollBias, tierNorm) {
  const baseIdx = part.positions.length / 3;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tx = -sin;
  const tz = cos;

  function pushVert(along, across, dy) {
    const x = cos * along + tx * across;
    const z = sin * along + tz * across;
    const y = yAttach + dy;
    part.positions.push(x, y, z);
    part.normals.push(0, 1, 0);
    part.heightNorm.push(Math.max(0, y / TREE_TOTAL_HEIGHT));
    // Encode tierNorm in aOuterFactor so lower tiers have slightly lighter dusting than upper crown
    part.outerFactor.push(0.32 + tierNorm * 0.68);
  }

  const lift = 0.065;
  const capThick = 0.14 + tierNorm * 0.06;

  // 0: Root snow collar
  pushVert(0.14, 0.0, 0.15 + lift);

  // Mid snow pillow ridge & overhanging soft edges
  const midAlong = length * 0.45;
  const midDroop = -droop * 0.33;
  const halfW = width * 0.44;
  pushVert(midAlong, 0.0, midDroop + thickness * 0.45 + capThick); // 1: domed snow crest
  pushVert(midAlong, halfW, midDroop - 0.01 + rollBias + lift * 0.5); // 2: right lip
  pushVert(midAlong, -halfW, midDroop - 0.01 - rollBias + lift * 0.5); // 3: left lip

  // Outer snow cushion
  const outAlong = length * 0.76;
  const outDroop = -droop * 0.74;
  const outHalfW = width * 0.29;
  pushVert(outAlong, 0.0, outDroop + thickness * 0.22 + capThick * 0.72); // 4: outer crest
  pushVert(outAlong, outHalfW, outDroop - 0.01 + lift * 0.3); // 5: outer right
  pushVert(outAlong, -outHalfW, outDroop - 0.01 + lift * 0.3); // 6: outer left

  // 7: Soft snowy tip resting just above the needle tip
  pushVert(length * 0.96, 0.0, -droop + 0.09);

  const i = baseIdx;
  part.indices.push(
    // Root to mid pillow
    i + 0, i + 2, i + 1,
    i + 0, i + 1, i + 3,
    // Mid to outer pillow
    i + 1, i + 2, i + 5,
    i + 1, i + 5, i + 4,
    i + 3, i + 1, i + 4,
    i + 3, i + 4, i + 6,
    // Outer to tip
    i + 4, i + 5, i + 7,
    i + 6, i + 4, i + 7,
  );
}

/**
 * Adds a narrow sculpted evergreen crown spire + snow cap at the tree apex.
 */
function addCrownSpire(foliagePart, snowPart) {
  const segs = 5;
  const yBase = 7.95;
  const yTip = TREE_TOTAL_HEIGHT;

  // Foliage spire tuft
  const fBase = foliagePart.positions.length / 3;
  foliagePart.positions.push(0, yTip, 0);
  foliagePart.normals.push(0, 1, 0);
  foliagePart.heightNorm.push(1.0);
  foliagePart.outerFactor.push(1.0);

  for (let s = 0; s < segs; s += 1) {
    const a = (s / segs) * Math.PI * 2;
    const r = 0.28 * (0.85 + 0.15 * Math.cos(a * 3));
    foliagePart.positions.push(Math.cos(a) * r, yBase, Math.sin(a) * r);
    foliagePart.normals.push(Math.cos(a), 0.5, Math.sin(a));
    foliagePart.heightNorm.push(yBase / TREE_TOTAL_HEIGHT);
    foliagePart.outerFactor.push(0.85);
  }
  for (let s = 0; s < segs; s += 1) {
    const next = (s + 1) % segs;
    foliagePart.indices.push(fBase, fBase + 1 + next, fBase + 1 + s);
  }

  // Snow tip hood on crown spire
  const sBase = snowPart.positions.length / 3;
  snowPart.positions.push(0, yTip + 0.12, 0);
  snowPart.normals.push(0, 1, 0);
  snowPart.heightNorm.push(1.0);
  snowPart.outerFactor.push(1.0);

  for (let s = 0; s < segs; s += 1) {
    const a = (s / segs) * Math.PI * 2;
    const r = 0.24;
    snowPart.positions.push(Math.cos(a) * r, yBase + 0.28, Math.sin(a) * r);
    snowPart.normals.push(Math.cos(a), 0.65, Math.sin(a));
    snowPart.heightNorm.push((yBase + 0.28) / TREE_TOTAL_HEIGHT);
    snowPart.outerFactor.push(1.0);
  }
  for (let s = 0; s < segs; s += 1) {
    const next = (s + 1) % segs;
    snowPart.indices.push(sBase, sBase + 1 + next, sBase + 1 + s);
  }
}

function buildPineCanopyGeometries() {
  const foliagePart = {
    positions: [],
    normals: [],
    heightNorm: [],
    outerFactor: [],
    indices: [],
  };

  const snowPart = {
    positions: [],
    normals: [],
    heightNorm: [],
    outerFactor: [],
    indices: [],
  };

  // Fixed micro-PRNG for deterministic organic branch asymmetry inside the prototype tree
  const protoRng = mulberry32(0x51a7c9e3);

  for (let wIdx = 0; wIdx < BOUGH_WHORLS.length; wIdx += 1) {
    const w = BOUGH_WHORLS[wIdx];
    const tierNorm = wIdx / (BOUGH_WHORLS.length - 1);

    for (let b = 0; b < w.count; b += 1) {
      const jitterAngle = (protoRng() - 0.5) * 0.28;
      const angle = w.twist + (b / w.count) * Math.PI * 2 + jitterAngle;
      const lenVar = w.length * (0.88 + protoRng() * 0.24);
      const widthVar = w.width * (0.90 + protoRng() * 0.20);
      const yVar = w.y + (protoRng() - 0.5) * 0.22;
      const droopVar = w.droop * (0.88 + protoRng() * 0.24);
      const rollBias = (protoRng() - 0.5) * 0.08;

      addNeedleBough(foliagePart, yVar, angle, lenVar, widthVar, w.thickness, droopVar, rollBias);
      addSnowPillow(
        snowPart,
        yVar,
        angle,
        lenVar,
        widthVar,
        w.thickness,
        droopVar,
        rollBias,
        tierNorm,
      );
    }
  }

  addCrownSpire(foliagePart, snowPart);

  return {
    foliageGeo: mergeTreeParts([foliagePart]),
    snowCapGeo: mergeTreeParts([snowPart]),
  };
}

// ============================================================================
// Shared Wind Sway Vertex Shader & Realistic Pine/Snow Materials
// ============================================================================

const WIND_SWAY_VERTEX_PARS = /* glsl */ `
uniform float uTime;
attribute float aHeightNorm;
attribute float aOuterFactor;
attribute float aSnowCoverage;
varying float vHeightNorm;
varying float vOuterFactor;
varying float vSnowCoverage;
varying vec3 vTreeWorldPos;
varying vec3 vTreeWorldNormal;
`;

const WIND_SWAY_VERTEX_BODY = /* glsl */ `
vHeightNorm = aHeightNorm;
vOuterFactor = aOuterFactor;
vSnowCoverage = aSnowCoverage;

// Instance world base position for coherent rolling alpine wind gusts
vec3 instOrigin = vec3(0.0);
#ifdef USE_INSTANCING
  instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#endif

float flex = aHeightNorm * aHeightNorm;
float gustPhase = uTime * 1.15 + instOrigin.x * 0.042 + instOrigin.z * 0.031;
float flutterPhase = uTime * 2.45 + instOrigin.x * 0.13 - instOrigin.z * 0.09 + position.y * 0.85;

float swayX = (sin(gustPhase) * 0.20 + sin(gustPhase * 0.47 + 1.3) * 0.10 + sin(flutterPhase) * 0.035 * aOuterFactor) * flex;
float swayZ = (cos(gustPhase * 0.85 + 0.6) * 0.14 + cos(flutterPhase * 0.9) * 0.025 * aOuterFactor) * flex;

transformed.x += swayX;
transformed.z += swayZ;
transformed.y -= (swayX * swayX + swayZ * swayZ) * 0.18;
`;

function applyWindWorldVaryings(shader) {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <worldpos_vertex>',
    `#include <worldpos_vertex>
    vec4 treeWp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      treeWp = instanceMatrix * treeWp;
    #endif
    treeWp = modelMatrix * treeWp;
    vTreeWorldPos = treeWp.xyz;

    vec3 treeWn = objectNormal;
    #ifdef USE_INSTANCING
      treeWn = mat3(instanceMatrix) * treeWn;
    #endif
    vTreeWorldNormal = normalize(mat3(modelMatrix) * treeWn);`,
  );
}

function createTrunkMaterial(timeUniform) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.3,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_SWAY_VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIND_SWAY_VERTEX_BODY}`);
    applyWindWorldVaryings(shader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vHeightNorm;
        varying vec3 vTreeWorldPos;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float barkGrain = 0.84 + 0.16 * sin(vTreeWorldPos.x * 18.0 + vTreeWorldPos.z * 18.0 + sin(vTreeWorldPos.y * 5.0));
        float baseShade = mix(0.68, 1.0, smoothstep(0.0, 0.28, vHeightNorm));
        diffuseColor.rgb *= barkGrain * baseShade;`,
      );
  };

  return material;
}

function createFoliageMaterial(timeUniform) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.32,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_SWAY_VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIND_SWAY_VERTEX_BODY}`);
    applyWindWorldVaryings(shader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vHeightNorm;
        varying float vOuterFactor;
        varying float vSnowCoverage;
        varying vec3 vTreeWorldPos;
        varying vec3 vTreeWorldNormal;

        float pineHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 nWorld = normalize(vTreeWorldNormal);

        // High-frequency pine needle speckle + deep interior branch ambient occlusion
        float needleNoise = pineHash(floor(vTreeWorldPos.xz * 9.0 + vTreeWorldPos.y * 7.0));
        float boughAO = mix(0.42, 1.12, clamp(vOuterFactor, 0.0, 1.0));
        float crownLift = mix(0.82, 1.14, clamp(vHeightNorm, 0.0, 1.0));
        vec3 needleColor = diffuseColor.rgb * boughAO * crownLift * (0.86 + 0.24 * needleNoise);

        // Fine frost & snow-powder dusting along upward-facing needle tips (varied per tree)
        float upFacing = smoothstep(0.42, 0.88, nWorld.y);
        float frostDust = upFacing * clamp((vSnowCoverage - 0.30) * 0.48, 0.0, 0.42) * smoothstep(0.35, 0.95, vOuterFactor);
        vec3 frostColor = vec3(0.88, 0.93, 0.99);

        diffuseColor.rgb = mix(needleColor, frostColor, frostDust);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Cold alpine blue ambient bounce in pine shadows + warm golden highlight on sunlit boughs
        reflectedLight.indirectDiffuse *= vec3(0.78, 0.89, 1.08);
        reflectedLight.directDiffuse *= vec3(1.06, 1.01, 0.92);`,
      );
  };

  return material;
}

function createSnowCapMaterial(timeUniform, sunDirection) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    roughness: 0.40,
    metalness: 0.02,
    envMapIntensity: 0.82,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uSunDir = { value: sunDirection.clone().normalize() };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_SWAY_VERTEX_PARS}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // Vary snow-cap puffiness & reach per tree instance for organic forest variety
        float tierWeight = mix(0.55, 1.0, aOuterFactor);
        float snowScale = clamp(aSnowCoverage * tierWeight, 0.25, 1.18);
        transformed.xz *= mix(0.70, 1.05, clamp(snowScale, 0.0, 1.0));
        transformed.y += (snowScale - 0.72) * 0.09;
        ${WIND_SWAY_VERTEX_BODY}`,
      );
    applyWindWorldVaryings(shader);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        varying float vSnowCoverage;
        varying vec3 vTreeWorldPos;
        varying vec3 vTreeWorldNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float puffShade = 0.88 + 0.12 * clamp(vTreeWorldNormal.y, 0.0, 1.0);
        diffuseColor.rgb = mix(vec3(0.84, 0.90, 0.97), vec3(0.98, 0.99, 1.0), puffShade);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Match terrain glacial-blue shadows & warm golden alpine sunlight
        reflectedLight.indirectDiffuse *= vec3(0.72, 0.86, 1.09);
        reflectedLight.directDiffuse *= vec3(1.07, 1.01, 0.92);

        // Crisp sunlit snow rim glint
        vec3 nWorld = normalize(vTreeWorldNormal);
        vec3 vDir = normalize(cameraPosition - vTreeWorldPos);
        vec3 hVec = normalize(uSunDir + vDir);
        float rimGlint = pow(max(dot(nWorld, hVec), 0.0), 48.0) * smoothstep(0.1, 0.5, dot(nWorld, uSunDir));
        reflectedLight.directSpecular += vec3(1.0, 0.96, 0.88) * rimGlint * 0.42;`,
      );
  };

  return material;
}

// ============================================================================
// Natural Winding Ski Corridor & Dense Alpine Forest Scattering
// ============================================================================

function generateForestPlacements(rng) {
  const zStart = 55;
  const zEnd = -1560;
  const maxLateral = 138;
  const maxSlopeCos = Math.cos(THREE.MathUtils.degToRad(34.5)); // Stay off sheer granite cliffs

  const corridorPhaseA = rng() * Math.PI * 2;
  const corridorPhaseB = rng() * Math.PI * 2;

  function getClearCorridorHalfWidth(z) {
    // Clearly readable, winding natural ski corridor (~20m to ~26m half-width)
    return (
      22.5 +
      Math.sin(z * 0.011 + corridorPhaseA) * 2.8 +
      Math.cos(z * 0.023 + corridorPhaseB) * 1.4
    );
  }

  const cellSize = 4.0;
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
          if (ddx * ddx + ddz * ddz < minDistSq) {
            return true;
          }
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
  const targetCount = 2600;
  const maxAttempts = 28000;
  const normalTmp = new THREE.Vector3();

  // Deep authentic alpine evergreen palette (spruce, mountain pine, dark blue-fir, cedar)
  const foliagePalette = [
    new THREE.Color(0x112b1f),
    new THREE.Color(0x153424),
    new THREE.Color(0x102927),
    new THREE.Color(0x1b3b26),
    new THREE.Color(0x0d2219),
  ];

  const barkBase = new THREE.Color(0x3f2c21);

  function tryPlaceTree(x, z, biasScale = 1.0) {
    if (z > zStart || z < zEnd) return false;

    const centerX = getCourseCenterX(z);
    const dx = x - centerX;
    const absDx = Math.abs(dx);
    const clearHalf = getClearCorridorHalfWidth(z);

    // Strictly keep the winding downhill ski corridor clear & readable
    if (absDx < clearHalf) return false;
    if (absDx > maxLateral) return false;

    // Natural organic feathering along the ski corridor treeline
    const edgeDist = absDx - clearHalf;
    if (edgeDist < 7.5 && rng() > edgeDist / 7.5) {
      return false;
    }

    // Keep trees off sheer rocky cliffs
    getTerrainNormal(x, z, normalTmp);
    if (normalTmp.y < maxSlopeCos) {
      return false;
    }

    // Scale strictly within 0.7x to 1.4x
    const rawScale = 0.7 + rng() * 0.7;
    const scale = THREE.MathUtils.clamp(rawScale * biasScale, 0.7, 1.4);
    const minSpacing = 2.65 * (0.65 + scale * 0.35);

    if (hasNearbyTree(x, z, minSpacing)) {
      return false;
    }

    const y = getTerrainHeight(x, z);
    registerTree(x, z);

    // Subtle natural tilt (~14% slope lean + organic alpine wind tilt)
    const tiltX = normalTmp.z * 0.14 + (rng() - 0.5) * 0.11;
    const tiltZ = -normalTmp.x * 0.14 + (rng() - 0.5) * 0.11;
    const rotY = rng() * Math.PI * 2;
    const stretchY = 0.9 + rng() * 0.22;

    // Foliage hue & luminance variation
    const baseHue = foliagePalette[Math.floor(rng() * foliagePalette.length)].clone();
    const hsl = { h: 0, s: 0, l: 0 };
    baseHue.getHSL(hsl);
    baseHue.setHSL(
      (hsl.h + (rng() - 0.5) * 0.032 + 1) % 1,
      THREE.MathUtils.clamp(hsl.s + (rng() - 0.5) * 0.14, 0.20, 0.58),
      THREE.MathUtils.clamp(hsl.l + (rng() - 0.5) * 0.06, 0.07, 0.21),
    );

    const barkColor = barkBase.clone().multiplyScalar(0.78 + rng() * 0.38);

    // Varied snow coverage per tree (0.42 = wind-swept pine, 1.18 = heavy alpine snow cap)
    const snowCoverage = 0.42 + rng() * 0.76;

    placements.push({
      x,
      y: y - 0.18,
      z,
      scale,
      stretchY,
      rotY,
      tiltX,
      tiltZ,
      foliageColor: baseHue,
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

    // Pack trees thickly along the snowy flanks and gullies right outside the corridor
    const u = rng();
    const flankOffset = clearHalf + Math.pow(u, 1.85) * (maxLateral - clearHalf);
    const seedX = centerX + side * flankOffset;

    const placedLeader = tryPlaceTree(seedX, z, 1.0);
    if (!placedLeader) continue;

    // Spawn dense 2–5 tree natural alpine copses in gullies and shoulders
    const clusterSize = rng() < 0.68 ? 2 + Math.floor(rng() * 4) : 0;
    for (let c = 0; c < clusterSize && placements.length < targetCount; c += 1) {
      const angle = rng() * Math.PI * 2;
      const dist = 2.9 + rng() * 5.2;
      const cx = seedX + Math.cos(angle) * dist;
      const cz = z + Math.sin(angle) * dist;
      tryPlaceTree(cx, cz, 0.85 + rng() * 0.3);
    }
  }

  return placements;
}

// ============================================================================
// Public Forest Factory (3 InstancedMeshes -> 60 FPS on iPad)
// ============================================================================

/**
 * Creates a dense, daily-seeded alpine pine forest using THREE.InstancedMesh
 * with multi-tier radiating drooping boughs, upper snow caps, and wind sway.
 */
export function createForest(sunDirection = new THREE.Vector3(-0.7, 0.4, -0.5).normalize()) {
  const rng = createDailyForestRng();
  const placements = generateForestPlacements(rng);
  const count = placements.length;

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

  const trunkMat = createTrunkMaterial(timeUniform);
  const foliageMat = createFoliageMaterial(timeUniform);
  const snowCapMat = createSnowCapMaterial(timeUniform, sunDirection);

  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const foliageMesh = new THREE.InstancedMesh(foliageGeo, foliageMat, count);
  const snowCapMesh = new THREE.InstancedMesh(snowCapGeo, snowCapMat, count);

  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  foliageMesh.castShadow = true;
  foliageMesh.receiveShadow = true;
  snowCapMesh.castShadow = false;
  snowCapMesh.receiveShadow = true;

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
  group.add(trunkMesh, foliageMesh, snowCapMesh);

  function update(elapsedSeconds) {
    timeUniform.value = elapsedSeconds;
  }

  function dispose() {
    trunkGeo.dispose();
    foliageGeo.dispose();
    snowCapGeo.dispose();
    trunkMat.dispose();
    foliageMat.dispose();
    snowCapMat.dispose();
  }

  return {
    group,
    count,
    trunkMesh,
    foliageMesh,
    snowCapMesh,
    update,
    dispose,
  };
}
