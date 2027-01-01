import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { getTerrainHeight } from './terrain.js';
import { createForest } from './trees.js';
import { createObstacles } from './obstacles.js';
import { createControls } from './controls.js';
import { createSkier } from './skier.js';

// Cinematic Winter Palette & High-Contrast Alpine Lighting
const FOG_COLOR = 0xc2d8ef;
const FOG_DENSITY = 0.00225;
const SUN_COLOR = 0xffe6c2;
const SUN_INTENSITY = 2.75;
const HEMI_SKY_COLOR = 0x8bb4ff;
const HEMI_GROUND_COLOR = 0x26385c;
const HEMI_INTENSITY = 0.72;

// Raking golden alpine sun down the open valley: clears ridges, lights snow/tree layers & casts crisp shadows
const SUN_ELEVATION_DEG = 25.0;
const SUN_AZIMUTH_DEG = -142;

// Default close-up third-person chase camera settings (adjustable live in Settings)
export const DEFAULT_CAMERA_CONFIG = Object.freeze({
  distBack: 3.2,
  heightAbove: 1.55,
  lookOffsetY: 0.08,
  baseFov: 58,
});

function computeSunDirection(elevationDeg, azimuthDeg) {
  const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
  const theta = THREE.MathUtils.degToRad(azimuthDeg);
  return new THREE.Vector3().setFromSphericalCoords(1, phi, theta).normalize();
}

function createProceduralSky(sunDirection) {
  const sky = new Sky();
  sky.scale.setScalar(10000);

  const uniforms = sky.material.uniforms;
  uniforms.turbidity.value = 2.4;
  uniforms.rayleigh.value = 1.9;
  uniforms.mieCoefficient.value = 0.0055;
  uniforms.mieDirectionalG.value = 0.87;
  uniforms.sunPosition.value.copy(sunDirection);

  return sky;
}

/**
 * Moving high-altitude alpine sky cloud shader with drifting sunlit cumulus & cirrus strata.
 * Baked into PMREMGenerator as scene.environment so goggles, helmet & skis reflect the real sky.
 */
function createMovingCloudDome(sunDirection, timeUniform) {
  const geometry = new THREE.SphereGeometry(4800, 36, 22);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uSunDir: { value: sunDirection.clone().normalize() },
      uFogColor: { value: new THREE.Color(FOG_COLOR) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.53);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 5; i++) {
          v += a * noise2D(p);
          p = rot * p * 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vDir);
        if (dir.y <= 0.012) discard;

        vec2 cloudUV = dir.xz / (dir.y + 0.18);
        vec2 driftA = vec2(uTime * 0.015, uTime * 0.008);
        vec2 driftB = vec2(-uTime * 0.008, uTime * 0.012);

        float baseLayer = fbm(cloudUV * 0.54 + driftA);
        float detailLayer = fbm(cloudUV * 1.52 + driftB + vec2(baseLayer * 0.62));
        float cirrus = fbm(vec2(cloudUV.x * 2.0 + driftA.x * 1.6, cloudUV.y * 0.42 + driftA.y));

        float density = smoothstep(0.40, 0.78, baseLayer * 0.70 + detailLayer * 0.30);
        float wisps = smoothstep(0.55, 0.86, cirrus) * 0.44;
        float cloudAlpha = clamp(density * 0.82 + wisps, 0.0, 0.90);

        float horizonFade = smoothstep(0.025, 0.22, dir.y);
        cloudAlpha *= horizonFade;
        if (cloudAlpha < 0.005) discard;

        // Warm golden backlit rims toward sun, crisp cool alpine slate-blue undersides
        float sunDot = max(dot(dir, uSunDir), 0.0);
        float sunGlow = pow(sunDot, 5.0) * 0.72 + pow(sunDot, 22.0) * 0.92;
        float sunOffsetSample = fbm((cloudUV + uSunDir.xz * 0.14) * 0.54 + driftA);
        float edgeLit = clamp((baseLayer - sunOffsetSample) * 2.0 + 0.52, 0.0, 1.0);

        vec3 cloudShadow = vec3(0.48, 0.60, 0.80);
        vec3 cloudLit = vec3(0.99, 0.97, 0.94);
        vec3 warmSilver = vec3(1.25, 1.02, 0.78);

        vec3 cloudCol = mix(cloudShadow, cloudLit, edgeLit * 0.78 + 0.22);
        cloudCol = mix(cloudCol, warmSilver, clamp(sunGlow * (0.45 + 0.55 * edgeLit), 0.0, 0.88));
        cloudCol = mix(uFogColor, cloudCol, smoothstep(0.04, 0.32, dir.y));

        gl_FragColor = vec4(cloudCol, cloudAlpha);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

/**
 * Gentle GPU-animated falling alpine snow flurries wrapping seamlessly around the camera.
 */
function createSnowFlurries(timeUniform) {
  const count = 1000;
  const boxWidth = 56;
  const boxHeight = 28;
  const boxDepth = 56;

  const offsets = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  let s = 0x5f3759df;
  function rand() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  for (let i = 0; i < count; i += 1) {
    offsets[i * 3] = (rand() - 0.5) * boxWidth;
    offsets[i * 3 + 1] = (rand() - 0.5) * boxHeight;
    offsets[i * 3 + 2] = (rand() - 0.5) * boxDepth;

    seeds[i * 3] = 0.65 + rand() * 1.15;
    seeds[i * 3 + 1] = rand() * Math.PI * 2;
    seeds[i * 3 + 2] = 0.48 + rand() * 0.52;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(offsets, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uCamPos: { value: new THREE.Vector3() },
      uBoxSize: { value: new THREE.Vector3(boxWidth, boxHeight, boxDepth) },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform vec3 uBoxSize;
      uniform float uPixelRatio;
      varying float vAlpha;

      void main() {
        float speedScale = aSeed.x;
        float phase = aSeed.y;

        vec3 drift = vec3(
          uTime * (2.4 + speedScale * 0.85) + sin(uTime * 0.95 + phase) * 1.25,
          -uTime * (2.1 + speedScale * 1.1),
          uTime * (1.1 + speedScale * 0.45) + cos(uTime * 0.8 + phase) * 1.1
        );

        vec3 rel = position + drift - uCamPos;
        vec3 wrapped = mod(rel + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
        vec3 worldPos = uCamPos + wrapped;

        vec3 edgeNorm = abs(wrapped) / (uBoxSize * 0.5);
        float edgeFade = 1.0 - smoothstep(0.72, 1.0, max(edgeNorm.x, max(edgeNorm.y, edgeNorm.z)));
        float nearFade = smoothstep(1.4, 4.2, length(wrapped));

        vAlpha = edgeFade * nearFade * aSeed.z * 0.58;

        vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = (1.8 + speedScale * 1.7) * uPixelRatio * (15.0 / max(-mvPosition.z, 1.5));
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = dot(c, c);
        if (d > 0.25 || vAlpha <= 0.01) discard;
        float soft = smoothstep(0.25, 0.03, d);
        gl_FragColor = vec4(0.99, 0.98, 0.96, soft * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: false,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;

  return {
    points,
    update(camPos) {
      material.uniforms.uCamPos.value.copy(camPos);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Close-up spring-damped third-person chase camera (~3.2m behind, ~1.55m above skis),
 * looking slightly ahead of the skier's shoulders, with subtle turn bank and dynamic
 * speed FOV widening (58° at rest -> 72° at top speed).
 */
function createCloseUpChaseCamera(camera) {
  const config = { ...DEFAULT_CAMERA_CONFIG };

  const camPos = new THREE.Vector3();
  const camVel = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const desiredPos = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();
  const tmpAxis = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const camUp = new THREE.Vector3(0, 1, 0);
  const worldUp = new THREE.Vector3(0, 1, 0);

  let currentFov = config.baseFov;
  let currentRoll = 0;
  let initialized = false;

  function computeTrackDir(t) {
    const horizSpeed = Math.hypot(t.velX, t.velZ);
    const dirX = horizSpeed > 1.8 ? THREE.MathUtils.lerp(t.fwdX, t.velX / horizSpeed, 0.42) : t.fwdX;
    const dirZ = horizSpeed > 1.8 ? THREE.MathUtils.lerp(t.fwdZ, t.velZ / horizSpeed, 0.42) : t.fwdZ;
    const len = Math.hypot(dirX, dirZ) || 1;
    return { x: dirX / len, z: dirZ / len };
  }

  function snap(t) {
    if (!t) return;
    const dir = computeTrackDir(t);
    camPos.set(
      t.x - dir.x * config.distBack,
      t.y + config.heightAbove,
      t.z - dir.z * config.distBack,
    );
    const groundY = getTerrainHeight(camPos.x, camPos.z);
    if (camPos.y < groundY + 0.72) {
      camPos.y = groundY + 0.72;
    }
    camVel.set(0, 0, 0);

    const lookAhead = 7.2;
    const lookX = t.x + dir.x * lookAhead;
    const lookZ = t.z + dir.z * lookAhead;
    const lookGroundY = getTerrainHeight(lookX, lookZ);
    camTarget.set(
      lookX,
      THREE.MathUtils.lerp(t.shoulderY + config.lookOffsetY, lookGroundY + 1.05 + config.lookOffsetY, 0.28),
      lookZ,
    );

    currentFov = config.baseFov;
    currentRoll = 0;
    camera.fov = currentFov;
    camera.up.copy(worldUp);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    camera.updateProjectionMatrix();
    initialized = true;
  }

  function setConfig(partial, liveTelemetry) {
    if (typeof partial.distBack === 'number') {
      config.distBack = THREE.MathUtils.clamp(partial.distBack, 2.2, 7.5);
    }
    if (typeof partial.heightAbove === 'number') {
      config.heightAbove = THREE.MathUtils.clamp(partial.heightAbove, 1.0, 3.6);
    }
    if (typeof partial.lookOffsetY === 'number') {
      config.lookOffsetY = THREE.MathUtils.clamp(partial.lookOffsetY, -0.45, 0.75);
    }
    if (typeof partial.baseFov === 'number') {
      config.baseFov = THREE.MathUtils.clamp(partial.baseFov, 48, 72);
    }
    if (liveTelemetry) {
      snap(liveTelemetry);
    }
  }

  function getConfig() {
    return { ...config };
  }

  function update(rawDelta, t, isPaused = false) {
    if (!t) return;
    if (!initialized) {
      snap(t);
      return;
    }

    const dt = Math.min(Math.max(rawDelta, 0.001), 0.05);
    const speedNorm = isPaused ? 0 : THREE.MathUtils.clamp(t.speedMs / 36, 0, 1);
    const dir = computeTrackDir(t);

    const distBack = config.distBack + speedNorm * 0.45 + (t.grounded ? 0 : 0.42);
    const heightAbove = config.heightAbove - (isPaused ? 0 : t.tuckAmount * 0.14) + (t.grounded ? 0 : 0.28);
    const lateralShift = isPaused ? 0 : -t.carveAngle * 0.38;

    desiredPos.set(
      t.x - dir.x * distBack + t.rightX * lateralShift,
      t.y + heightAbove,
      t.z - dir.z * distBack + t.rightZ * lateralShift,
    );

    const desiredGroundY = getTerrainHeight(desiredPos.x, desiredPos.z);
    if (desiredPos.y < desiredGroundY + 0.75) {
      desiredPos.y = desiredGroundY + 0.75;
    }

    // Critically damped 2nd-order spring for cushioned, zero-jitter damping over terrain bumps
    const stiffnessXZ = 86;
    const dampingXZ = 2 * Math.sqrt(stiffnessXZ);
    const stiffnessY = 58;
    const dampingY = 2 * Math.sqrt(stiffnessY);

    const ax = (desiredPos.x - camPos.x) * stiffnessXZ - camVel.x * dampingXZ;
    const ay = (desiredPos.y - camPos.y) * stiffnessY - camVel.y * dampingY;
    const az = (desiredPos.z - camPos.z) * stiffnessXZ - camVel.z * dampingXZ;

    camVel.x += ax * dt;
    camVel.y += ay * dt;
    camVel.z += az * dt;

    camPos.x += camVel.x * dt;
    camPos.y += camVel.y * dt;
    camPos.z += camVel.z * dt;

    const actualGroundY = getTerrainHeight(camPos.x, camPos.z);
    if (camPos.y < actualGroundY + 0.72) {
      camPos.y = actualGroundY + 0.72;
      if (camVel.y < 0) camVel.y = 0;
    }

    const lookAhead = 6.8 + speedNorm * 4.5;
    const lookX = t.x + dir.x * lookAhead + (isPaused ? 0 : t.rightX * (t.carveAngle * 0.45));
    const lookZ = t.z + dir.z * lookAhead + (isPaused ? 0 : t.rightZ * (t.carveAngle * 0.45));
    const lookGroundY = getTerrainHeight(lookX, lookZ);
    const shoulderFocusY = t.shoulderY + config.lookOffsetY;
    desiredTarget.set(
      lookX,
      THREE.MathUtils.lerp(shoulderFocusY, lookGroundY + 1.05 + config.lookOffsetY, 0.28),
      lookZ,
    );

    camTarget.lerp(desiredTarget, 1 - Math.exp(-dt * 13.5));

    // Dynamic FOV widening from user's Base FOV (default 58°) up to +14° (72°) at top speed
    const targetFov = Math.min(82, config.baseFov + speedNorm * 14.0);
    currentFov = THREE.MathUtils.lerp(currentFov, targetFov, 1 - Math.exp(-dt * 5.2));
    if (Math.abs(camera.fov - currentFov) > 0.015) {
      camera.fov = currentFov;
      camera.updateProjectionMatrix();
    }

    const targetRoll = isPaused ? 0 : t.carveAngle * (0.048 + speedNorm * 0.055);
    currentRoll = THREE.MathUtils.lerp(currentRoll, targetRoll, 1 - Math.exp(-dt * 7.5));

    tmpAxis.subVectors(camTarget, camPos).normalize();
    tmpQuat.setFromAxisAngle(tmpAxis, currentRoll);
    camUp.copy(worldUp).applyQuaternion(tmpQuat);

    camera.up.copy(camUp);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
  }

  return { snap, update, setConfig, getConfig };
}

/**
 * Sets up the Three.js renderer, moving alpine sky + PMREM environment, crisp warm
 * golden sun + cool alpine HemisphereLight, tight skier-following PCFSoftShadowMap,
 * live-configurable close-up chase camera, falling snow flurries, UnrealBloomPass,
 * and ACESFilmicToneMapping.
 */
export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });

  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FOG_COLOR);
  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);

  const camera = new THREE.PerspectiveCamera(
    DEFAULT_CAMERA_CONFIG.baseFov,
    Math.max(window.innerWidth, 1) / Math.max(window.innerHeight, 1),
    0.22,
    2400,
  );

  const timeUniform = { value: 0 };
  const sunDirection = computeSunDirection(SUN_ELEVATION_DEG, SUN_AZIMUTH_DEG);

  // Bake moving high-altitude alpine sky & sunlit clouds into scene.environment via PMREMGenerator
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const envSky = createProceduralSky(sunDirection);
  const envClouds = createMovingCloudDome(sunDirection, { value: 5.0 });
  envScene.add(envSky, envClouds);

  const envRenderTarget = pmremGenerator.fromScene(envScene, 0.026);
  scene.environment = envRenderTarget.texture;
  scene.environmentIntensity = 0.94;

  envSky.geometry.dispose();
  envSky.material.dispose();
  envClouds.geometry.dispose();
  envClouds.material.dispose();
  pmremGenerator.dispose();

  const skyGroup = new THREE.Group();
  skyGroup.name = 'MovingAlpineSky';
  const sky = createProceduralSky(sunDirection);
  const cloudDome = createMovingCloudDome(sunDirection, timeUniform);
  skyGroup.add(sky, cloudDome);
  scene.add(skyGroup);

  // Fill Light: Cool alpine HemisphereLight for rich cold-vs-warm winter shadow contrast
  const hemiLight = new THREE.HemisphereLight(HEMI_SKY_COLOR, HEMI_GROUND_COLOR, HEMI_INTENSITY);
  hemiLight.position.set(0, 220, 0);
  scene.add(hemiLight);

  // Key Light: Crisp low-angle warm golden DirectionalLight with stable light-space snapped shadows
  const sunLight = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.radius = 2.0;

  const shadowExtent = 46;
  sunLight.shadow.camera.near = 12;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.00018;
  sunLight.shadow.normalBias = 0.044;

  scene.add(sunLight);
  scene.add(sunLight.target);

  const sunOffset = sunDirection.clone().multiplyScalar(135);
  const shadowTexelSize = (shadowExtent * 2) / 2048;
  // Orthonormal light-space basis for exact shadow-map texel locking (eliminates shadow crawling & shimmer!)
  const lightFwd = sunDirection.clone().normalize();
  const lightRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), lightFwd).normalize();
  const lightUp = new THREE.Vector3().crossVectors(lightFwd, lightRight).normalize();

  const snowFlurries = createSnowFlurries(timeUniform);
  scene.add(snowFlurries.points);

  // Post-processing: RenderPass -> subtle half-res UnrealBloomPass -> OutputPass (ACES)
  const initWidth = Math.max(canvas.clientWidth || window.innerWidth, 1);
  const initHeight = Math.max(canvas.clientHeight || window.innerHeight, 1);
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(initWidth, initHeight);

  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(initWidth * 0.5)), Math.max(1, Math.floor(initHeight * 0.5))),
    0.15,
    0.46,
    0.93,
  );
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  // Build obstacles before forest so trees keep clean physical clearances around ramps, rocks & gates
  const obstacles = createObstacles(sunDirection);
  scene.add(obstacles.group);

  const forest = createForest(sunDirection, obstacles);
  scene.add(forest.group);

  const chaseCamera = createCloseUpChaseCamera(camera);

  let skier;
  const controls = createControls(canvas, {
    onRestart: () => {
      if (!skier || skier.isMultiplayerMode()) return;
      // Only handle keyboard R when already inside a solo run (main.js handles menu/crash state cleanly)
      if (!skier.isPaused() || skier.isCrashed()) {
        skier.reset();
        chaseCamera.snap(skier.getTelemetry());
      }
    },
  });

  skier = createSkier(camera, controls, sunDirection, { obstacles, forest });
  scene.add(skier.group);

  const rawReset = skier.reset;
  skier.reset = () => {
    rawReset();
    chaseCamera.snap(skier.getTelemetry());
  };

  chaseCamera.snap(skier.getTelemetry());

  const snappedTarget = new THREE.Vector3();
  function updateSunTarget(focusPoint) {
    // Snap focus point in directional-light UV space so shadow texels stay 100% locked to world geometry
    const u = Math.round(focusPoint.dot(lightRight) / shadowTexelSize) * shadowTexelSize;
    const v = Math.round(focusPoint.dot(lightUp) / shadowTexelSize) * shadowTexelSize;
    const w = focusPoint.dot(lightFwd);

    snappedTarget
      .copy(lightRight)
      .multiplyScalar(u)
      .addScaledVector(lightUp, v)
      .addScaledVector(lightFwd, w);

    sunLight.target.position.copy(snappedTarget);
    sunLight.position.copy(snappedTarget).add(sunOffset);
    sunLight.target.updateMatrixWorld();
  }

  function updateChaseCamera(delta, telemetry, isPaused = false) {
    chaseCamera.update(delta, telemetry, isPaused);
  }

  function setCameraConfig(partial) {
    chaseCamera.setConfig(partial, skier?.getTelemetry());
  }

  function getCameraConfig() {
    return chaseCamera.getConfig();
  }

  function snapChaseCamera() {
    if (skier) chaseCamera.snap(skier.getTelemetry());
  }

  function updateAtmosphere(elapsedSec) {
    timeUniform.value = elapsedSec;
    skyGroup.position.copy(camera.position);
    snowFlurries.update(camera.position);
    if (scene.environmentRotation) {
      scene.environmentRotation.y = elapsedSec * 0.008;
    }
  }

  function renderFrame() {
    composer.render();
  }

  function resize() {
    const width = Math.max(canvas.clientWidth || window.innerWidth, 1);
    const height = Math.max(canvas.clientHeight || window.innerHeight, 1);
    const pr = Math.min(window.devicePixelRatio || 1, 2);

    renderer.setPixelRatio(pr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    composer.setPixelRatio(pr);
    composer.setSize(width, height);
    bloomPass.resolution.set(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5)));
  }

  function dispose() {
    controls.dispose();
    skier.dispose();
    obstacles.dispose();
    forest.dispose();
    snowFlurries.dispose();
    composer.dispose();
    envRenderTarget.dispose();
    sky.geometry.dispose();
    sky.material.dispose();
    cloudDome.geometry.dispose();
    cloudDome.material.dispose();
    renderer.dispose();
  }

  resize();

  return {
    renderer,
    scene,
    camera,
    sunLight,
    hemiLight,
    sunDirection,
    sky,
    forest,
    obstacles,
    controls,
    skier,
    updateSunTarget,
    updateChaseCamera,
    setCameraConfig,
    getCameraConfig,
    snapChaseCamera,
    updateAtmosphere,
    renderFrame,
    resize,
    dispose,
  };
}
