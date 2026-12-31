import { createScene } from './scene.js';
import {
  createTerrain,
  createSlopeCameraController,
  getDailySeed,
} from './terrain.js';

function showFallback(message) {
  const panel = document.getElementById('webgl-fallback');
  const text = document.getElementById('fallback-text');
  if (text) text.textContent = message;
  if (panel) panel.hidden = false;
}

function init() {
  const canvas = document.getElementById('viewport');
  if (!(canvas instanceof HTMLCanvasElement)) {
    showFallback('Viewport canvas element was not found.');
    return;
  }

  const seedEl = document.getElementById('daily-seed');
  const modeEl = document.getElementById('mode-label');
  const altitudeEl = document.getElementById('hud-altitude');
  const distanceEl = document.getElementById('hud-distance');
  const slopeEl = document.getElementById('hud-slope');
  const progressEl = document.getElementById('hud-progress');

  const btnPause = document.getElementById('btn-pause');
  const btnSpeed = document.getElementById('btn-speed');
  const btnView = document.getElementById('btn-view');
  const btnReset = document.getElementById('btn-reset');

  const { date } = getDailySeed();
  if (seedEl) {
    seedEl.textContent = date;
  }

  let sceneContext;
  try {
    sceneContext = createScene(canvas);
  } catch {
    showFallback(
      'Unable to initialize WebGL2 rendering. Please ensure hardware acceleration is enabled and reload.',
    );
    return;
  }

  const {
    renderer,
    scene,
    camera,
    sunDirection,
    forest,
    updateSunTarget,
    resize,
    dispose: disposeScene,
  } = sceneContext;

  const terrain = createTerrain(sunDirection);
  scene.add(terrain.mesh);

  const cameraController = createSlopeCameraController(camera, canvas);

  function syncButtons() {
    const { paused, speedLabel, viewLabel } = cameraController.getState();
    if (btnPause) {
      btnPause.textContent = paused ? 'Resume' : 'Pause';
      btnPause.setAttribute('aria-pressed', String(paused));
    }
    if (btnSpeed) {
      btnSpeed.textContent = `Speed: ${speedLabel}`;
    }
    if (btnView) {
      btnView.textContent = `View: ${viewLabel}`;
    }
    if (modeEl) {
      modeEl.textContent = paused
        ? 'Daily Course • Paused'
        : `Daily Course • ${viewLabel} Glide (Drag to peek)`;
    }
  }

  btnPause?.addEventListener('click', () => {
    cameraController.togglePause();
    syncButtons();
  });

  btnSpeed?.addEventListener('click', () => {
    cameraController.cycleSpeed();
    syncButtons();
  });

  btnView?.addEventListener('click', () => {
    cameraController.cycleView();
    syncButtons();
  });

  btnReset?.addEventListener('click', () => {
    cameraController.reset();
  });

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space') {
      event.preventDefault();
      cameraController.togglePause();
      syncButtons();
    } else if (event.code === 'KeyR') {
      cameraController.reset();
    } else if (event.code === 'KeyV') {
      cameraController.cycleView();
      syncButtons();
    } else if (event.code === 'KeyS') {
      cameraController.cycleSpeed();
      syncButtons();
    }
  });

  window.addEventListener('resize', resize);

  syncButtons();

  let rafId = 0;
  let lastTime = performance.now();
  let lastHudUpdate = 0;

  function animate(now) {
    rafId = window.requestAnimationFrame(animate);

    const delta = (now - lastTime) / 1000;
    lastTime = now;

    const telemetry = cameraController.update(delta);
    updateSunTarget(telemetry.focusPoint);
    forest.update(now * 0.001);

    renderer.render(scene, camera);

    if (now - lastHudUpdate >= 100) {
      if (altitudeEl) altitudeEl.textContent = `${telemetry.altitudeMeters} m`;
      if (distanceEl) distanceEl.textContent = `${telemetry.distanceMeters} m`;
      if (slopeEl) slopeEl.textContent = `${telemetry.slopeDegrees.toFixed(1)}°`;
      if (progressEl) progressEl.textContent = `${telemetry.progressPct}%`;
      lastHudUpdate = now;
    }
  }

  rafId = window.requestAnimationFrame(animate);

  window.addEventListener('pagehide', () => {
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    cameraController.dispose();
    terrain.dispose();
    disposeScene();
  });
}

init();
