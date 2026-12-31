import * as THREE from 'three';

const SLOPE_HALF_WIDTH = 14;
const TRACK_LENGTH = 180;
const BASE_SPEED = 24;
const MAX_SPEED = 46;
const TREE_COUNT = 42;
const GATE_COUNT = 6;

function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * Core 3D Three.js alpine skiing scene for Ski Downrush.
 */
export class SkiScene {
  constructor(canvas, { onTelemetry, reducedMotion = false } = {}) {
    this.canvas = canvas;
    this.onTelemetry = onTelemetry;
    this.reducedMotion = reducedMotion;

    this.running = false;
    this.paused = false;
    this.disposed = false;
    this.rafId = 0;

    this.speed = BASE_SPEED;
    this.distance = 0;
    this.gatesCleared = 0;
    this.steerInput = 0;
    this.pointerSteer = null;
    this.skierX = 0;
    this.skierVelX = 0;
    this.lastFrameTime = 0;
    this.lastHudEmit = 0;

    this.keys = new Set();
    this.trees = [];
    this.gates = [];

    this.#initRenderer();
    this.#initScene();
    this.#buildEnvironment();
    this.#buildSkier();
    this.#bindEvents();
    this.#resize();
    this.#emitTelemetry(true);
  }

  #initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
  }

  #initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcce6ff);
    this.scene.fog = new THREE.FogExp2(0xd8ecff, 0.0115);

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 260);
    this.camera.position.set(0, 5.2, 10.5);
    this.camera.lookAt(0, 1.2, -16);

    const hemiLight = new THREE.HemisphereLight(0xeef8ff, 0x7398bd, 0.95);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff7e6, 1.45);
    sunLight.position.set(22, 36, 18);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 110;
    sunLight.shadow.camera.left = -28;
    sunLight.shadow.camera.right = 28;
    sunLight.shadow.camera.top = 28;
    sunLight.shadow.camera.bottom = -28;
    this.scene.add(sunLight);
  }

  #buildEnvironment() {
    const slopeGeo = new THREE.PlaneGeometry(SLOPE_HALF_WIDTH * 4.5, TRACK_LENGTH + 40, 24, 24);
    slopeGeo.rotateX(-Math.PI / 2);

    const slopeMat = new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      roughness: 0.85,
      metalness: 0.04,
    });
    const slope = new THREE.Mesh(slopeGeo, slopeMat);
    slope.position.set(0, 0, -TRACK_LENGTH / 2 + 20);
    slope.receiveShadow = true;
    this.scene.add(slope);

    // Subtle trail boundary markers
    const railGeo = new THREE.BoxGeometry(0.35, 0.12, TRACK_LENGTH + 40);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x6ba7dc,
      roughness: 0.6,
    });
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(side * (SLOPE_HALF_WIDTH + 0.6), 0.06, -TRACK_LENGTH / 2 + 20);
      this.scene.add(rail);
    }

    // Reusable alpine pine tree geometry/materials
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.3, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d2e, roughness: 0.9 });
    const foliageGeo = new THREE.ConeGeometry(1.35, 3.6, 7);
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x1e5945, roughness: 0.85 });
    const snowCapGeo = new THREE.ConeGeometry(0.85, 1.3, 7);
    const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf4faff, roughness: 0.8 });

    for (let i = 0; i < TREE_COUNT; i += 1) {
      const tree = new THREE.Group();

      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.65;
      trunk.castShadow = true;
      tree.add(trunk);

      const foliage = new THREE.Mesh(foliageGeo, foliageMat);
      foliage.position.y = 2.6;
      foliage.castShadow = true;
      tree.add(foliage);

      const snowCap = new THREE.Mesh(snowCapGeo, snowCapMat);
      snowCap.position.y = 3.95;
      tree.add(snowCap);

      const scale = randomRange(0.75, 1.35);
      tree.scale.setScalar(scale);

      this.#placeTree(tree, -randomRange(8, TRACK_LENGTH));
      this.scene.add(tree);
      this.trees.push(tree);
    }

    // Slalom gates
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.5, 8);
    const flagGeo = new THREE.PlaneGeometry(0.75, 0.55);

    for (let i = 0; i < GATE_COUNT; i += 1) {
      const isRed = i % 2 === 0;
      const color = isRed ? 0xe04848 : 0x2679d6;
      const poleMat = new THREE.MeshStandardMaterial({ color, roughness: 0.4 });
      const flagMat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.5,
        side: THREE.DoubleSide,
      });

      const gate = new THREE.Group();
      const gateHalfGap = 2.4;

      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(side * gateHalfGap, 1.25, 0);
        pole.castShadow = true;
        gate.add(pole);

        const flag = new THREE.Mesh(flagGeo, flagMat);
        flag.position.set(side * (gateHalfGap + side * 0.36), 2.1, 0);
        gate.add(flag);
      }

      gate.userData = {
        halfGap: gateHalfGap,
        cleared: false,
      };
      this.#placeGate(gate, -(i + 1) * (TRACK_LENGTH / GATE_COUNT));
      this.scene.add(gate);
      this.gates.push(gate);
    }
  }

  #placeTree(tree, zPos) {
    const onTrack = Math.random() < 0.32;
    const xPos = onTrack
      ? randomRange(-SLOPE_HALF_WIDTH + 1.5, SLOPE_HALF_WIDTH - 1.5)
      : (Math.random() < 0.5 ? -1 : 1) * randomRange(SLOPE_HALF_WIDTH + 1.8, SLOPE_HALF_WIDTH + 15);
    tree.position.set(xPos, 0, zPos);
  }

  #placeGate(gate, zPos) {
    const xPos = randomRange(-SLOPE_HALF_WIDTH + 4, SLOPE_HALF_WIDTH - 4);
    gate.position.set(xPos, 0, zPos);
    gate.userData.cleared = false;
  }

  #buildSkier() {
    this.skier = new THREE.Group();

    const skiGeo = new THREE.BoxGeometry(0.18, 0.06, 2.2);
    const skiMat = new THREE.MeshStandardMaterial({ color: 0x102a43, roughness: 0.35 });
    for (const side of [-0.28, 0.28]) {
      const ski = new THREE.Mesh(skiGeo, skiMat);
      ski.position.set(side, 0.04, 0);
      ski.castShadow = true;
      this.skier.add(ski);
    }

    const torsoGeo = new THREE.CapsuleGeometry(0.32, 0.72, 6, 12);
    const torsoMat = new THREE.MeshStandardMaterial({ color: 0xff5a36, roughness: 0.45 });
    const torso = new THREE.Mesh(torsoGeo, torsoMat);
    torso.position.set(0, 1.05, 0);
    torso.rotation.x = 0.22;
    torso.castShadow = true;
    this.skier.add(torso);

    const helmetGeo = new THREE.SphereGeometry(0.28, 16, 12);
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.3 });
    const helmet = new THREE.Mesh(helmetGeo, helmetMat);
    helmet.position.set(0, 1.75, -0.1);
    helmet.castShadow = true;
    this.skier.add(helmet);

    const goggleGeo = new THREE.BoxGeometry(0.36, 0.14, 0.14);
    const goggleMat = new THREE.MeshStandardMaterial({
      color: 0x20a4f3,
      roughness: 0.15,
      metalness: 0.5,
    });
    const goggles = new THREE.Mesh(goggleGeo, goggleMat);
    goggles.position.set(0, 1.75, -0.32);
    this.skier.add(goggles);

    this.skier.position.set(0, 0, 0);
    this.scene.add(this.skier);
  }

  #bindEvents() {
    this.#handleKeyDown = (event) => {
      if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
        this.keys.add('left');
      } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
        this.keys.add('right');
      } else if (event.code === 'Space') {
        event.preventDefault();
        this.togglePause();
      } else if (event.code === 'KeyR') {
        this.reset();
      }
    };

    this.#handleKeyUp = (event) => {
      if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
        this.keys.delete('left');
      } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
        this.keys.delete('right');
      }
    };

    this.#handlePointerDown = (event) => {
      this.canvas.setPointerCapture(event.pointerId);
      this.#updatePointerSteer(event.clientX);
    };

    this.#handlePointerMove = (event) => {
      if (this.pointerSteer !== null) {
        this.#updatePointerSteer(event.clientX);
      }
    };

    this.#handlePointerUp = () => {
      this.pointerSteer = null;
    };

    this.#handleResize = () => {
      this.#resize();
    };

    window.addEventListener('keydown', this.#handleKeyDown);
    window.addEventListener('keyup', this.#handleKeyUp);
    window.addEventListener('resize', this.#handleResize);
    this.canvas.addEventListener('pointerdown', this.#handlePointerDown);
    this.canvas.addEventListener('pointermove', this.#handlePointerMove);
    this.canvas.addEventListener('pointerup', this.#handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.#handlePointerUp);
  }

  #handleKeyDown;
  #handleKeyUp;
  #handlePointerDown;
  #handlePointerMove;
  #handlePointerUp;
  #handleResize;

  #updatePointerSteer(clientX) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    const normalized = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerSteer = THREE.MathUtils.clamp(normalized * 1.5, -1, 1);
  }

  #resize() {
    if (this.disposed) {
      return;
    }
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  start() {
    if (this.running || this.disposed) {
      return;
    }
    this.running = true;
    this.paused = false;
    this.lastFrameTime = performance.now();
    this.#emitTelemetry(true);
    this.rafId = window.requestAnimationFrame(this.#loop);
  }

  togglePause() {
    if (this.disposed) {
      return;
    }
    this.paused = !this.paused;
    if (!this.paused) {
      this.lastFrameTime = performance.now();
    }
    this.#emitTelemetry(true);
  }

  reset() {
    if (this.disposed) {
      return;
    }
    this.speed = BASE_SPEED;
    this.distance = 0;
    this.gatesCleared = 0;
    this.skierX = 0;
    this.skierVelX = 0;
    this.paused = false;
    this.skier.position.x = 0;
    this.skier.rotation.set(0, 0, 0);

    this.trees.forEach((tree) => {
      this.#placeTree(tree, -randomRange(10, TRACK_LENGTH));
    });
    this.gates.forEach((gate, index) => {
      this.#placeGate(gate, -(index + 1) * (TRACK_LENGTH / GATE_COUNT));
    });

    this.lastFrameTime = performance.now();
    this.#emitTelemetry(true);
  }

  #loop = (now) => {
    if (!this.running || this.disposed) {
      return;
    }

    const delta = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;

    if (!this.paused) {
      this.#update(delta);
    }

    this.renderer.render(this.scene, this.camera);

    if (now - this.lastHudEmit >= 80) {
      this.#emitTelemetry(false);
      this.lastHudEmit = now;
    }

    this.rafId = window.requestAnimationFrame(this.#loop);
  };

  #update(delta) {
    const motionScale = this.reducedMotion ? 0.65 : 1;

    let keyboardSteer = 0;
    if (this.keys.has('left')) keyboardSteer -= 1;
    if (this.keys.has('right')) keyboardSteer += 1;

    this.steerInput = this.pointerSteer !== null ? this.pointerSteer : keyboardSteer;

    const targetVelX = this.steerInput * 16;
    this.skierVelX = THREE.MathUtils.lerp(this.skierVelX, targetVelX, Math.min(1, delta * 9));
    this.skierX = THREE.MathUtils.clamp(
      this.skierX + this.skierVelX * delta,
      -SLOPE_HALF_WIDTH + 1.1,
      SLOPE_HALF_WIDTH - 1.1,
    );

    this.speed = Math.min(MAX_SPEED, this.speed + delta * 0.45 * motionScale);
    const forwardStep = this.speed * delta * motionScale;
    this.distance += forwardStep;

    this.skier.position.x = this.skierX;
    this.skier.rotation.z = THREE.MathUtils.lerp(
      this.skier.rotation.z,
      -this.steerInput * 0.28,
      Math.min(1, delta * 10),
    );
    this.skier.rotation.y = THREE.MathUtils.lerp(
      this.skier.rotation.y,
      -this.steerInput * 0.22,
      Math.min(1, delta * 10),
    );

    // Smooth follow camera
    this.camera.position.x = THREE.MathUtils.lerp(
      this.camera.position.x,
      this.skierX * 0.55,
      Math.min(1, delta * 5),
    );
    this.camera.lookAt(this.skierX * 0.35, 1.2, -16);

    // Scroll trees and recycle past camera
    for (const tree of this.trees) {
      tree.position.z += forwardStep;
      if (tree.position.z > 14) {
        this.#placeTree(tree, -TRACK_LENGTH + randomRange(-12, 12));
      }
    }

    // Scroll slalom gates and count clean passes
    for (const gate of this.gates) {
      gate.position.z += forwardStep;
      if (!gate.userData.cleared && gate.position.z >= 0) {
        const withinGate = Math.abs(this.skierX - gate.position.x) <= gate.userData.halfGap;
        if (withinGate) {
          this.gatesCleared += 1;
        }
        gate.userData.cleared = true;
      }
      if (gate.position.z > 14) {
        this.#placeGate(gate, -TRACK_LENGTH + randomRange(-8, 8));
      }
    }
  }

  #emitTelemetry(force) {
    if (!this.onTelemetry) {
      return;
    }
    this.onTelemetry({
      speedKmh: Math.round(this.speed * 2.2),
      distanceMeters: Math.floor(this.distance),
      gatesCleared: this.gatesCleared,
      paused: this.paused,
      force,
    });
  }

  dispose() {
    this.disposed = true;
    this.running = false;
    window.cancelAnimationFrame(this.rafId);

    window.removeEventListener('keydown', this.#handleKeyDown);
    window.removeEventListener('keyup', this.#handleKeyUp);
    window.removeEventListener('resize', this.#handleResize);
    this.canvas.removeEventListener('pointerdown', this.#handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.#handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.#handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.#handlePointerUp);

    this.scene.traverse((node) => {
      if (node.isMesh) {
        node.geometry?.dispose();
        if (Array.isArray(node.material)) {
          node.material.forEach((mat) => mat.dispose());
        } else {
          node.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
  }
}
