import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { createForest } from './trees.js';
import { createControls } from './controls.js';
import { createSkier } from './skier.js';

const FOG_COLOR = 0xc6d8eb;
const FOG_DENSITY = 0.00175;
const SUN_COLOR = 0xfff4e0;
const HEMI_SKY_COLOR = 0xa8c7ff;
const HEMI_GROUND_COLOR = 0x5d6f8f;

// Low-angle alpine sun for long crisp diagonal shadows and warm grazing light
const SUN_ELEVATION_DEG = 21.5;
const SUN_AZIMUTH_DEG = -58;

function computeSunDirection(elevationDeg, azimuthDeg) {
  const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
  const theta = THREE.MathUtils.degToRad(azimuthDeg);
  return new THREE.Vector3().setFromSphericalCoords(1, phi, theta).normalize();
}

function createProceduralSky(sunDirection) {
  const sky = new Sky();
  sky.scale.setScalar(10000);

  const uniforms = sky.material.uniforms;
  uniforms.turbidity.value = 3.2;
  uniforms.rayleigh.value = 1.6;
  uniforms.mieCoefficient.value = 0.0045;
  uniforms.mieDirectionalG.value = 0.84;
  uniforms.sunPosition.value.copy(sunDirection);

  return sky;
}

/**
 * Sets up the Three.js renderer, scene, camera, atmospheric fog, alpine lighting,
 * and procedural Sky PMREM environment map.
 */
export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });

  // Cap pixelRatio at 2 for smooth iPad / high-DPI mobile performance
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FOG_COLOR);
  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);

  const camera = new THREE.PerspectiveCamera(
    58,
    Math.max(window.innerWidth, 1) / Math.max(window.innerHeight, 1),
    0.4,
    2200,
  );

  // Sun direction shared between Sky shader, DirectionalLight, and snow micro-sparkles
  const sunDirection = computeSunDirection(SUN_ELEVATION_DEG, SUN_AZIMUTH_DEG);

  // Procedural Sky shader baked into PMREMGenerator for crisp alpine IBL reflections
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const envSky = createProceduralSky(sunDirection);
  envScene.add(envSky);

  const envRenderTarget = pmremGenerator.fromScene(envScene, 0.035);
  scene.environment = envRenderTarget.texture;
  scene.environmentIntensity = 0.72;

  envSky.geometry.dispose();
  envSky.material.dispose();
  pmremGenerator.dispose();

  // Visible procedural Sky dome in the main scene (exempt from fog automatically via Sky shader)
  const sky = createProceduralSky(sunDirection);
  scene.add(sky);

  // Icy-blue HemisphereLight for natural cold alpine fill and cool shadow depth
  const hemiLight = new THREE.HemisphereLight(HEMI_SKY_COLOR, HEMI_GROUND_COLOR, 1.05);
  hemiLight.position.set(0, 200, 0);
  scene.add(hemiLight);

  // Low-angle warm DirectionalLight with soft shadows
  const sunLight = new THREE.DirectionalLight(SUN_COLOR, 2.75);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);

  const shadowExtent = 135;
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 480;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.09;

  scene.add(sunLight);
  scene.add(sunLight.target);

  const sunOffset = sunDirection.clone().multiplyScalar(210);
  const shadowTexelSize = (shadowExtent * 2) / 2048;

  /**
   * Keeps the directional shadow frustum centered near the camera's downhill focus
   * so mountain shadows remain crisp along the entire descent.
   */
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

  function resize() {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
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
    envRenderTarget.dispose();
    sky.geometry.dispose();
    sky.material.dispose();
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
    resize,
    dispose,
  };
}
