import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createForest } from './trees.js';
import { createControls } from './controls.js';
import { createSkier } from './skier.js';

const FOG_COLOR = 0xc6d9ee;
const FOG_DENSITY = 0.00168;
const SUN_COLOR = 0xffe8c2;
const HEMI_SKY_COLOR = 0x9ec4ff;
const HEMI_GROUND_COLOR = 0x52628c;

// Crisp low-angle golden sun raking diagonally across snow crests, pines, and skier
const SUN_ELEVATION_DEG = 16.5;
const SUN_AZIMUTH_DEG = -56;

function computeSunDirection(elevationDeg, azimuthDeg) {
  const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
  const theta = THREE.MathUtils.degToRad(azimuthDeg);
  return new THREE.Vector3().setFromSphericalCoords(1, phi, theta).normalize();
}

function createProceduralSky(sunDirection) {
  const sky = new Sky();
  sky.scale.setScalar(10000);

  const uniforms = sky.material.uniforms;
  uniforms.turbidity.value = 2.6;
  uniforms.rayleigh.value = 1.85;
  uniforms.mieCoefficient.value = 0.0052;
  uniforms.mieDirectionalG.value = 0.86;
  uniforms.sunPosition.value.copy(sunDirection);

  return sky;
}

/**
 * Dynamic high-altitude drifting mountain cloud layer rendered inside the sky dome.
 * Lit by the low-angle warm golden sun with cool blue undersides and smooth horizon mist blend.
 */
function createMovingCloudDome(sunDirection, timeUniform) {
  const geometry = new THREE.SphereGeometry(4800, 32, 20);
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
        if (dir.y <= 0.015) discard;

        // Perspective-projected high-altitude cloud plane
        vec2 cloudUV = dir.xz / (dir.y + 0.19);
        vec2 driftA = vec2(uTime * 0.014, uTime * 0.008);
        vec2 driftB = vec2(-uTime * 0.007, uTime * 0.011);

        // Layered alpine cirrus streaks + soft sunlit mountain cloud banks
        float baseLayer = fbm(cloudUV * 0.52 + driftA);
        float detailLayer = fbm(cloudUV * 1.45 + driftB + vec2(baseLayer * 0.65));
        float cirrus = fbm(vec2(cloudUV.x * 1.9 + driftA.x * 1.6, cloudUV.y * 0.45 + driftA.y));

        float density = smoothstep(0.42, 0.78, baseLayer * 0.72 + detailLayer * 0.28);
        float wisps = smoothstep(0.56, 0.86, cirrus) * 0.42;
        float cloudAlpha = clamp(density * 0.78 + wisps, 0.0, 0.86);

        // Fade cleanly near horizon & directly below mountain ridges
        float horizonFade = smoothstep(0.03, 0.24, dir.y);
        cloudAlpha *= horizonFade;
        if (cloudAlpha < 0.005) discard;

        // Warm golden forward-scattering & sunlit cloud rims vs cool alpine undersides
        float sunDot = max(dot(dir, uSunDir), 0.0);
        float sunGlow = pow(sunDot, 5.0) * 0.75 + pow(sunDot, 24.0) * 0.85;
        float lightSample = fbm((cloudUV + uSunDir.xz * 0.14) * 0.52 + driftA);
        float edgeLit = clamp((baseLayer - lightSample) * 1.8 + 0.55, 0.0, 1.0);

        vec3 shadowCol = vec3(0.55, 0.66, 0.83);
        vec3 litCol = vec3(0.98, 0.96, 0.93);
        vec3 warmRim = vec3(1.18, 0.96, 0.74);

        vec3 cloudCol = mix(shadowCol, litCol, edgeLit * 0.78 + 0.22);
        cloudCol = mix(cloudCol, warmRim, clamp(sunGlow * (0.45 + 0.55 * edgeLit), 0.0, 0.85));

        // Gentle atmospheric blend toward pale icy-blue mist near the horizon
        cloudCol = mix(uFogColor, cloudCol, smoothstep(0.04, 0.34, dir.y));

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
 * Lightweight GPU-animated ambient wind-blown alpine snow flurries wrapping
 * continuously around the camera (1 draw call, zero CPU per-particle updates).
 */
function createSnowFlurries(timeUniform, sunDirection) {
  const count = 900;
  const boxWidth = 68;
  const boxHeight = 36;
  const boxDepth = 68;

  const offsets = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);

  let s = 0x4c957f2d;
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

    seeds[i * 3] = 0.65 + rand() * 1.15; // size & fall speed variation
    seeds[i * 3 + 1] = rand() * Math.PI * 2; // sway phase
    seeds[i * 3 + 2] = 0.5 + rand() * 0.5; // opacity multiplier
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
      uSunDir: { value: sunDirection.clone().normalize() },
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

        // Gentle diagonal mountain wind drift + subtle swirling turbulence
        vec3 windDrift = vec3(
          uTime * (2.6 + speedScale * 0.9) + sin(uTime * 0.9 + phase) * 1.4,
          -uTime * (2.3 + speedScale * 1.15),
          uTime * (1.2 + speedScale * 0.5) + cos(uTime * 0.75 + phase) * 1.2
        );

        vec3 rel = position + windDrift - uCamPos;
        vec3 wrapped = mod(rel + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
        vec3 worldPos = uCamPos + wrapped;

        // Fade near outer box boundary and immediately in front of camera lens
        vec3 edgeNorm = abs(wrapped) / (uBoxSize * 0.5);
        float edgeFade = 1.0 - smoothstep(0.72, 1.0, max(edgeNorm.x, max(edgeNorm.y, edgeNorm.z)));
        float camDist = length(wrapped);
        float nearFade = smoothstep(2.2, 6.0, camDist);

        vAlpha = edgeFade * nearFade * aSeed.z * 0.62;

        vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = (2.1 + speedScale * 1.9) * uPixelRatio * (18.0 / max(-mvPosition.z, 2.0));
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = dot(c, c);
        if (d > 0.25 || vAlpha <= 0.01) discard;
        float soft = smoothstep(0.25, 0.03, d);
        // Subtle warm-tinted alpine snow crystal mote
        gl_FragColor = vec4(0.98, 0.97, 0.96, soft * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: false,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 4;

  function update(camPos) {
    material.uniforms.uCamPos.value.copy(camPos);
  }

  function dispose() {
    geometry.dispose();
    material.dispose();
  }

  return { points, update, dispose };
}

/**
 * Sets up the Three.js renderer, moving alpine sky + PMREM environment, warm sun
 * & cool fill lighting, atmospheric mist, snow flurries, subtle bloom post-processing,
 * instanced forest, controls, and articulated skier.
 */
export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });

  // Cap pixelRatio at 2 for consistent 60 fps on iPad / Retina screens
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FOG_COLOR);
  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);

  const camera = new THREE.PerspectiveCamera(
    58,
    Math.max(window.innerWidth, 1) / Math.max(window.innerHeight, 1),
    0.4,
    2400,
  );

  const timeUniform = { value: 0 };
  const sunDirection = computeSunDirection(SUN_ELEVATION_DEG, SUN_AZIMUTH_DEG);

  // Bake procedural Sky + sunlit alpine clouds into PMREMGenerator as scene.environment
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const envSky = createProceduralSky(sunDirection);
  const envClouds = createMovingCloudDome(sunDirection, { value: 4.0 });
  envScene.add(envSky, envClouds);

  const envRenderTarget = pmremGenerator.fromScene(envScene, 0.032);
  scene.environment = envRenderTarget.texture;
  scene.environmentIntensity = 0.84;

  envSky.geometry.dispose();
  envSky.material.dispose();
  envClouds.geometry.dispose();
  envClouds.material.dispose();
  pmremGenerator.dispose();

  // Visible moving alpine sky dome + drifting high-altitude clouds in main scene
  const skyGroup = new THREE.Group();
  skyGroup.name = 'MovingAlpineSky';
  const sky = createProceduralSky(sunDirection);
  const cloudDome = createMovingCloudDome(sunDirection, timeUniform);
  skyGroup.add(sky, cloudDome);
  scene.add(skyGroup);

  // Cool icy-blue HemisphereLight for crisp blue/violet shadow depth
  const hemiLight = new THREE.HemisphereLight(HEMI_SKY_COLOR, HEMI_GROUND_COLOR, 1.02);
  hemiLight.position.set(0, 220, 0);
  scene.add(hemiLight);

  // Single crisp low-angle warm golden DirectionalLight with soft PCFSoftShadowMap shadows
  const sunLight = new THREE.DirectionalLight(SUN_COLOR, 3.1);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);

  const shadowExtent = 128;
  sunLight.shadow.camera.near = 12;
  sunLight.shadow.camera.far = 480;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.00038;
  sunLight.shadow.normalBias = 0.085;

  scene.add(sunLight);
  scene.add(sunLight.target);

  const sunOffset = sunDirection.clone().multiplyScalar(215);
  const shadowTexelSize = (shadowExtent * 2) / 2048;

  // Ambient wind-blown alpine snow flurries
  const snowFlurries = createSnowFlurries(timeUniform, sunDirection);
  scene.add(snowFlurries.points);

  // Post-processing pipeline: subtle soft bloom on sun & brightest snow glints + ACES Filmic output
  const initWidth = Math.max(canvas.clientWidth || window.innerWidth, 1);
  const initHeight = Math.max(canvas.clientHeight || window.innerHeight, 1);
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(initWidth, initHeight);

  const renderPass = new RenderPass(scene, camera);
  // Half-resolution bloom target keeps post-processing ultra-lightweight at 60 fps on iPad
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(initWidth * 0.5)), Math.max(1, Math.floor(initHeight * 0.5))),
    0.24, // subtle soft bloom strength
    0.58, // gentle dreamy radius
    0.94, // high threshold: blooms only sun disc & brightest snow micro-glints
  );
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  function updateSunTarget(focusPoint) {
    const snappedX = Math.round(focusPoint.x / shadowTexelSize) * shadowTexelSize;
    const snappedY = Math.round(focusPoint.y / shadowTexelSize) * shadowTexelSize;
    const snappedZ = Math.round(focusPoint.z / shadowTexelSize) * shadowTexelSize;

    sunLight.target.position.set(snappedX, snappedY, snappedZ);
    sunLight.position.set(
      snappedX + sunOffset.x,
      snappedY + sunOffset.y,
      snappedZ + sunOffset.z,
    );
    sunLight.target.updateMatrixWorld();
  }

  function updateAtmosphere(elapsedSec) {
    timeUniform.value = elapsedSec;
    // Keep moving sky & cloud dome centered on the camera across the 3000m descent
    skyGroup.position.copy(camera.position);
    snowFlurries.update(camera.position);
    // Subtle slow environment drift matching the moving high-altitude cloud deck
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

  const forest = createForest(sunDirection);
  scene.add(forest.group);

  let skier;
  const controls = createControls(canvas, {
    onRestart: () => {
      skier?.reset();
    },
  });

  skier = createSkier(camera, controls);
  scene.add(skier.group);

  function dispose() {
    controls.dispose();
    skier.dispose();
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
    controls,
    skier,
    updateSunTarget,
    updateAtmosphere,
    renderFrame,
    resize,
    dispose,
  };
}
