import * as THREE from 'three';
import {
  getDailySeed,
  getCourseCenterX,
  getTerrainHeight,
  getTerrainNormal,
} from './terrain.js';
import {
  getBarkPBRMaps,
  getNeedlePBRMaps,
  getSnowPBRMaps,
} from './materials.js';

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
// Procedural Multi-Tier Radiating Bough Pine Geometry Builders (with UVs)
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
  const uvs = new Float32Array(totalVerts * 2);
  const heightNorm = new Float32Array(totalVerts);
  const outerFactor = new Float32Array(totalVerts);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (const part of parts) {
    const vertCount = part.positions.length / 3;
    positions.set(part.positions, vOffset * 3);
    normals.set(part.normals, vOffset * 3);
    uvs.set(part.uvs, vOffset * 2);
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
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aHeightNorm', new THREE.BufferAttribute(heightNorm, 1));
  geometry.setAttribute('aOuterFactor', new THREE.BufferAttribute(outerFactor, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  return geometry;
}

const TREE_TOTAL_HEIGHT = 9.2;

/**
 * Tapered natural conifer trunk with flared buttress roots below y = 0 and clean UVs
 * for matte fissured wood bark normal & roughness maps.
 */
function buildTrunkGeometry() {
  const radialSegs = 8;
  const heightRings = [
    { y: -1.25, r: 0.36, bendX: 0.0, bendZ: 0.0 },
    { y: 0.0, r: 0.27, bendX: 0.01, bendZ: 0.0 },
    { y: 1.8, r: 0.21, bendX: 0.03, bendZ: -0.02 },
    { y: 4.1, r: 0.145, bendX: 0.04, bendZ: 0.01 },
    { y: 6.5, r: 0.085, bendX: 0.02, bendZ: 0.02 },
    { y: 8.3, r: 0.03, bendX: 0.0, bendZ: 0.0 },
  ];

  const positions = [];
  const normals = [];
  const uvs = [];
  const heightNorm = [];
  const outerFactor = [];
  const indices = [];

  const ringCount = heightRings.length;
  const stride = radialSegs + 1;

  for (let r = 0; r < ringCount; r += 1) {
    const ring = heightRings[r];
    const hNorm = Math.max(0, ring.y / TREE_TOTAL_HEIGHT);
    const vCoord = (ring.y + 1.25) / 3.2;

    for (let s = 0; s <= radialSegs; s += 1) {
      const uCoord = s / radialSegs;
      const theta = uCoord * Math.PI * 2;
      const flute = r <= 1 ? 1.0 + Math.sin(theta * 5.0) * 0.10 : 1.0;
      const rad = ring.r * flute;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);

      positions.push(ring.bendX + cos * rad, ring.y, ring.bendZ + sin * rad);
      normals.push(cos, 0.1, sin);
      uvs.push(uCoord * 2.0, vCoord);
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

  return mergeTreeParts([{ positions, normals, uvs, heightNorm, outerFactor, indices }]);
}

// 8 dense nested whorls of sculpted drooping alpine spruce boughs
const BOUGH_WHORLS = [
  { y: 1.55, count: 8, length: 2.72, width: 1.16, thickness: 0.38, droop: 0.82, twist: 0.12 },
  { y: 2.52, count: 8, length: 2.40, width: 1.04, thickness: 0.35, droop: 0.72, twist: 0.56 },
  { y: 3.48, count: 7, length: 2.08, width: 0.92, thickness: 0.32, droop: 0.62, twist: 1.08 },
  { y: 4.44, count: 7, length: 1.74, width: 0.80, thickness: 0.29, droop: 0.50, twist: 0.34 },
  { y: 5.38, count: 6, length: 1.40, width: 0.68, thickness: 0.25, droop: 0.39, twist: 0.92 },
  { y: 6.28, count: 6, length: 1.06, width: 0.54, thickness: 0.22, droop: 0.29, twist: 0.18 },
  { y: 7.12, count: 5, length: 0.74, width: 0.42, thickness: 0.18, droop: 0.18, twist: 0.76 },
  { y: 7.90, count: 4, length: 0.44, width: 0.28, thickness: 0.14, droop: 0.10, twist: 0.25 },
];

function addNeedleBough(part, yAttach, angle, length, width, thickness, droop, rollBias) {
  const baseIdx = part.positions.length / 3;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tx = -sin;
  const tz = cos;

  function pushVert(along, across, dy, outerVal, u, v) {
    const x = cos * along + tx * across;
    const z = sin * along + tz * across;
    const y = yAttach + dy;
    part.positions.push(x, y, z);
    part.normals.push(0, 1, 0);
    part.uvs.push(u, v);
    part.heightNorm.push(Math.max(0, y / TREE_TOTAL_HEIGHT));
    part.outerFactor.push(outerVal);
  }

  pushVert(0.08, 0.0, 0.12, 0.08, 0.5, 0.0);

  const midAlong = length * 0.46;
  const midDroop = -droop * 0.34;
  const halfW = width * 0.5;
  pushVert(midAlong, 0.0, midDroop + thickness * 0.45, 0.62, 0.5, 0.46);
  pushVert(midAlong, halfW, midDroop - 0.08 + rollBias, 0.78, 1.0, 0.46);
  pushVert(midAlong, 0.0, midDroop - thickness * 0.68, 0.18, 0.5, 0.46);
  pushVert(midAlong, -halfW, midDroop - 0.08 - rollBias, 0.78, 0.0, 0.46);

  const outAlong = length * 0.78;
  const outDroop = -droop * 0.76;
  const outHalfW = width * 0.34;
  pushVert(outAlong, 0.0, outDroop + thickness * 0.22, 0.88, 0.5, 0.78);
  pushVert(outAlong, outHalfW, outDroop - 0.06, 0.94, 0.85, 0.78);
  pushVert(outAlong, 0.0, outDroop - thickness * 0.34, 0.32, 0.5, 0.78);
  pushVert(outAlong, -outHalfW, outDroop - 0.06, 0.94, 0.15, 0.78);

  pushVert(length, 0.0, -droop + 0.05, 1.0, 0.5, 1.0);

  const i = baseIdx;
  part.indices.push(
    i + 0, i + 2, i + 1,
    i + 0, i + 3, i + 2,
    i + 0, i + 4, i + 3,
    i + 0, i + 1, i + 4,
    i + 1, i + 2, i + 6, i + 1, i + 6, i + 5,
    i + 2, i + 3, i + 7, i + 2, i + 7, i + 6,
    i + 3, i + 4, i + 8, i + 3, i + 8, i + 7,
    i + 4, i + 1, i + 5, i + 4, i + 5, i + 8,
    i + 5, i + 6, i + 9,
    i + 6, i + 7, i + 9,
    i + 7, i + 8, i + 9,
    i + 8, i + 5, i + 9,
  );
}

function addSnowPillow(part, yAttach, angle, length, width, thickness, droop, rollBias, tierNorm) {
  const baseIdx = part.positions.length / 3;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tx = -sin;
  const tz = cos;

  function pushVert(along, across, dy, u, v) {
    const x = cos * along + tx * across;
    const z = sin * along + tz * across;
    const y = yAttach + dy;
    part.positions.push(x, y, z);
    part.normals.push(0, 1, 0);
    part.uvs.push(u, v);
    part.heightNorm.push(Math.max(0, y / TREE_TOTAL_HEIGHT));
    part.outerFactor.push(0.32 + tierNorm * 0.68);
  }

  const lift = 0.068;
  const capThick = 0.145 + tierNorm * 0.065;

  pushVert(0.14, 0.0, 0.15 + lift, 0.5, 0.0);

  const midAlong = length * 0.45;
  const midDroop = -droop * 0.33;
  const halfW = width * 0.44;
  pushVert(midAlong, 0.0, midDroop + thickness * 0.45 + capThick, 0.5, 0.45);
  pushVert(midAlong, halfW, midDroop - 0.01 + rollBias + lift * 0.5, 1.0, 0.45);
  pushVert(midAlong, -halfW, midDroop - 0.01 - rollBias + lift * 0.5, 0.0, 0.45);

  const outAlong = length * 0.76;
  const outDroop = -droop * 0.74;
  const outHalfW = width * 0.29;
  pushVert(outAlong, 0.0, outDroop + thickness * 0.22 + capThick * 0.72, 0.5, 0.76);
  pushVert(outAlong, outHalfW, outDroop - 0.01 + lift * 0.3, 0.85, 0.76);
  pushVert(outAlong, -outHalfW, outDroop - 0.01 + lift * 0.3, 0.15, 0.76);

  pushVert(length * 0.96, 0.0, -droop + 0.09, 0.5, 1.0);

  const i = baseIdx;
  part.indices.push(
    i + 0, i + 2, i + 1,
    i + 0, i + 1, i + 3,
    i + 1, i + 2, i + 5,
    i + 1, i + 5, i + 4,
    i + 3, i + 1, i + 4,
    i + 3, i + 4, i + 6,
    i + 4, i + 5, i + 7,
    i + 6, i + 4, i + 7,
  );
}

function addCrownSpire(foliagePart, snowPart) {
  const segs = 5;
  const yBase = 8.1;
  const yTip = TREE_TOTAL_HEIGHT;

  const fBase = foliagePart.positions.length / 3;
  foliagePart.positions.push(0, yTip, 0);
  foliagePart.normals.push(0, 1, 0);
  foliagePart.uvs.push(0.5, 1.0);
  foliagePart.heightNorm.push(1.0);
  foliagePart.outerFactor.push(1.0);

  for (let s = 0; s < segs; s += 1) {
    const a = (s / segs) * Math.PI * 2;
    const r = 0.28 * (0.85 + 0.15 * Math.cos(a * 3));
    foliagePart.positions.push(Math.cos(a) * r, yBase, Math.sin(a) * r);
    foliagePart.normals.push(Math.cos(a), 0.5, Math.sin(a));
    foliagePart.uvs.push(s / segs, 0.0);
    foliagePart.heightNorm.push(yBase / TREE_TOTAL_HEIGHT);
    foliagePart.outerFactor.push(0.85);
  }
  for (let s = 0; s < segs; s += 1) {
    const next = (s + 1) % segs;
    foliagePart.indices.push(fBase, fBase + 1 + next, fBase + 1 + s);
  }

  const sBase = snowPart.positions.length / 3;
  snowPart.positions.push(0, yTip + 0.12, 0);
  snowPart.normals.push(0, 1, 0);
  snowPart.uvs.push(0.5, 1.0);
  snowPart.heightNorm.push(1.0);
  snowPart.outerFactor.push(1.0);

  for (let s = 0; s < segs; s += 1) {
    const a = (s / segs) * Math.PI * 2;
    const r = 0.24;
    snowPart.positions.push(Math.cos(a) * r, yBase + 0.28, Math.sin(a) * r);
    snowPart.normals.push(Math.cos(a), 0.65, Math.sin(a));
    snowPart.uvs.push(s / segs, 0.0);
    snowPart.heightNorm.push((yBase + 0.28) / TREE_TOTAL_HEIGHT);
    snowPart.outerFactor.push(1.0);
  }
  for (let s = 0; s < segs; s += 1) {
    const next = (s + 1) % segs;
    snowPart.indices.push(sBase, sBase + 1 + next, sBase + 1 + s);
  }
}

function buildPineCanopyGeometries() {
  const foliagePart = { positions: [], normals: [], uvs: [], heightNorm: [], outerFactor: [], indices: [] };
  const snowPart = { positions: [], normals: [], uvs: [], heightNorm: [], outerFactor: [], indices: [] };

  const protoRng = mulberry32(0x51a7c9e3);

  for (let wIdx = 0; wIdx < BOUGH_WHORLS.length; wIdx += 1) {
    const w = BOUGH_WHORLS[wIdx];
    const tierNorm = wIdx / (BOUGH_WHORLS.length - 1);

    for (let b = 0; b < w.count; b += 1) {
      const jitterAngle = (protoRng() - 0.5) * 0.28;
      const angle = w.twist + (b / w.count) * Math.PI * 2 + jitterAngle;
      const lenVar = w.length * (0.88 + protoRng() * 0.24);
      const widthVar = w.width * (0.90 + protoRng() * 0.20);
      const yVar = w.y + (protoRng() - 0.5) * 0.20;
      const droopVar = w.droop * (0.88 + protoRng() * 0.24);
      const rollBias = (protoRng() - 0.5) * 0.08;

      addNeedleBough(foliagePart, yVar, angle, lenVar, widthVar, w.thickness, droopVar, rollBias);
      addSnowPillow(snowPart, yVar, angle, lenVar, widthVar, w.thickness, droopVar, rollBias, tierNorm);
    }
  }

  addCrownSpire(foliagePart, snowPart);

  return {
    foliageGeo: mergeTreeParts([foliagePart]),
    snowCapGeo: mergeTreeParts([snowPart]),
  };
}

// ============================================================================
// Shared Wind Sway Vertex Shader & Distinct PBR Materials (Bark, Needles, Snow)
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
  const barkMaps = getBarkPBRMaps();
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    normalMap: barkMaps.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: barkMaps.roughnessMap,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.25,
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
        float barkGrain = 0.82 + 0.18 * sin(vTreeWorldPos.x * 18.0 + vTreeWorldPos.z * 18.0 + sin(vTreeWorldPos.y * 5.0));
        float baseShade = mix(0.66, 1.0, smoothstep(0.0, 0.28, vHeightNorm));
        diffuseColor.rgb *= barkGrain * baseShade;`,
      );
  };

  return material;
}

function createFoliageMaterial(timeUniform) {
  const needleMaps = getNeedlePBRMaps();
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    normalMap: needleMaps.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: needleMaps.roughnessMap,
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.34,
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

        float needleNoise = pineHash(floor(vTreeWorldPos.xz * 9.0 + vTreeWorldPos.y * 7.0));
        float boughAO = mix(0.40, 1.14, clamp(vOuterFactor, 0.0, 1.0));
        float crownLift = mix(0.82, 1.16, clamp(vHeightNorm, 0.0, 1.0));
        vec3 needleColor = diffuseColor.rgb * boughAO * crownLift * (0.85 + 0.26 * needleNoise);

        // Fine frost & wind-blown snow dusting on upward-facing pine needles
        float upFacing = smoothstep(0.42, 0.88, nWorld.y);
        float frostDust = upFacing * clamp((vSnowCoverage - 0.28) * 0.50, 0.0, 0.44) * smoothstep(0.35, 0.95, vOuterFactor);
        vec3 frostColor = vec3(0.89, 0.93, 0.99);

        diffuseColor.rgb = mix(needleColor, frostColor, frostDust);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Cool blue/violet alpine shadow depth + warm golden sun spill on sunlit needles
        reflectedLight.indirectDiffuse *= vec3(0.75, 0.85, 1.10);
        reflectedLight.directDiffuse *= vec3(1.09, 1.01, 0.89);`,
      );
  };

  return material;
}

function createSnowCapMaterial(timeUniform, sunDirection) {
  const snowMaps = getSnowPBRMaps();
  const material = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    normalMap: snowMaps.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: snowMaps.roughnessMap,
    roughness: 0.42,
    metalness: 0.02,
    envMapIntensity: 0.86,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uSunDir = { value: sunDirection.clone().normalize() };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_SWAY_VERTEX_PARS}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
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
        diffuseColor.rgb = mix(vec3(0.84, 0.89, 0.97), vec3(0.99, 0.99, 1.0), puffShade);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= vec3(0.69, 0.81, 1.12);
        reflectedLight.directDiffuse *= vec3(1.10, 1.02, 0.89);

        vec3 nWorld = normalize(vTreeWorldNormal);
        vec3 vDir = normalize(cameraPosition - vTreeWorldPos);
        vec3 hVec = normalize(uSunDir + vDir);
        float rimGlint = pow(max(dot(nWorld, hVec), 0.0), 48.0) * smoothstep(0.1, 0.5, dot(nWorld, uSunDir));
        reflectedLight.directSpecular += vec3(1.08, 0.98, 0.84) * rimGlint * 0.48;`,
      );
  };

  return material;
}

// ============================================================================
// Natural Winding Ski Corridor & Dense Alpine Forest Scattering
// ============================================================================

function generateForestPlacements(rng) {
  const zStart = 55;
  const zEnd = -3080;
  const maxLateral = 138;
  const maxSlopeCos = Math.cos(THREE.MathUtils.degToRad(34.5));

  const corridorPhaseA = rng() * Math.PI * 2;
  const corridorPhaseB = rng() * Math.PI * 2;

  function getClearCorridorHalfWidth(z) {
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
  const targetCount = 3600;
  const maxAttempts = 42000;
  const normalTmp = new THREE.Vector3();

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

    if (absDx < clearHalf) return false;
    if (absDx > maxLateral) return false;

    const edgeDist = absDx - clearHalf;
    if (edgeDist < 7.5 && rng() > edgeDist / 7.5) {
      return false;
    }

    getTerrainNormal(x, z, normalTmp);
    if (normalTmp.y < maxSlopeCos) {
      return false;
    }

    const rawScale = 0.7 + rng() * 0.7;
    const scale = THREE.MathUtils.clamp(rawScale * biasScale, 0.7, 1.4);
    const minSpacing = 2.65 * (0.65 + scale * 0.35);

    if (hasNearbyTree(x, z, minSpacing)) {
      return false;
    }

    const y = getTerrainHeight(x, z);
    registerTree(x, z);

    const tiltX = normalTmp.z * 0.14 + (rng() - 0.5) * 0.11;
    const tiltZ = -normalTmp.x * 0.14 + (rng() - 0.5) * 0.11;
    const rotY = rng() * Math.PI * 2;
    const stretchY = 0.9 + rng() * 0.22;

    const baseHue = foliagePalette[Math.floor(rng() * foliagePalette.length)].clone();
    const hsl = { h: 0, s: 0, l: 0 };
    baseHue.getHSL(hsl);
    baseHue.setHSL(
      (hsl.h + (rng() - 0.5) * 0.032 + 1) % 1,
      THREE.MathUtils.clamp(hsl.s + (rng() - 0.5) * 0.14, 0.20, 0.58),
      THREE.MathUtils.clamp(hsl.l + (rng() - 0.5) * 0.06, 0.07, 0.21),
    );

    const barkColor = barkBase.clone().multiplyScalar(0.78 + rng() * 0.38);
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

    const u = rng();
    const flankOffset = clearHalf + Math.pow(u, 1.85) * (maxLateral - clearHalf);
    const seedX = centerX + side * flankOffset;

    const placedLeader = tryPlaceTree(seedX, z, 1.0);
    if (!placedLeader) continue;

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
