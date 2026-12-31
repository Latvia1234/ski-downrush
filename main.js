import { createScene } from './scene.js';
import { createTerrain, getDailySeed } from './terrain.js';

function showFallback(message) {
  const panel = document.getElementById('webgl-fallback');
  const text = document.getElementById('fallback-text');
  if (text) text.textContent = message;
  if (panel) panel.hidden = false;
}

function formatRunTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins > 0) {
    return `${mins}:${secs.toFixed(2).padStart(5, '0')}`;
  }
  return `${secs.toFixed(2)}s`;
}

function init() {
  const canvas = document.getElementById('viewport');
  if (!(canvas instanceof HTMLCanvasElement)) {
    showFallback('Viewport canvas element was not found.');
    return;
  }

  const seedEl = document.getElementById('daily-seed');
  const modeEl = document.getElementById('mode-label');
  const speedEl = document.getElementById('hud-speed');
  const timeEl = document.getElementById('hud-time');
  const slopeEl = document.getElementById('hud-slope');
  const progressEl = document.getElementById('hud-progress');

  const btnPause = document.getElementById('btn-pause');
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
    skier,
    updateSunTarget,
    resize,
    dispose: disposeScene,
  } = sceneContext;

  const terrain = createTerrain(sunDirection);
  scene.add(terrain.mesh);

  function syncPauseButton() {
    const paused = skier.isPaused();
    if (btnPause) {
      btnPause.textContent = paused ? 'Resume' : 'Pause';
      btnPause.setAttribute('aria-pressed', String(paused));
    }
  }

  btnPause?.addEventListener('click', () => {
    skier.togglePause();
    syncPauseButton();
  });

  btnReset?.addEventListener('click', () => {
    skier.reset();
    syncPauseButton();
  });

  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyP' || event.code === 'Escape') {
      skier.togglePause();
      syncPauseButton();
    }
  });

  window.addEventListener('resize', resize);

  syncPauseButton();

  let rafId = 0;
  let lastTime = performance.now();
  let lastHudUpdate = 0;

  function animate(now) {
    rafId = window.requestAnimationFrame(animate);

    const delta = (now - lastTime) / 1000;
    lastTime = now;

    const telemetry = skier.update(delta);
    updateSunTarget(telemetry.focusPoint);
    forest.update(now * 0.001);

    renderer.render(scene, camera);

    if (now - lastHudUpdate >= 70) {
      if (speedEl) speedEl.textContent = `${telemetry.speedKmh} km/h`;
      if (timeEl) timeEl.textContent = formatRunTime(telemetry.runTime);
      if (slopeEl) slopeEl.textContent = `${telemetry.slopeDegrees.toFixed(1)}°`;
      if (progressEl) progressEl.textContent = `${telemetry.progressPct}%`;
      if (modeEl) {
        if (skier.isPaused()) {
          modeEl.textContent = 'Daily Time-Trial • Paused';
        } else if (telemetry.finished) {
          modeEl.textContent = `Finished! ${formatRunTime(telemetry.runTime)} • Top ${telemetry.maxSpeedKmh} km/h`;
        } else if (telemetry.airborne) {
          modeEl.textContent = 'Daily Time-Trial • Airborne!';
        } else if (telemetry.tucking) {
          modeEl.textContent = 'Daily Time-Trial • Speed Tuck';
        } else {
          modeEl.textContent = 'Daily Time-Trial • Carving';
        }
      }
      lastHudUpdate = now;
    }
  }

  rafId = window.requestAnimationFrame(animate);

  window.addEventListener('pagehide', () => {
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    terrain.dispose();
    disposeScene();
  });
}

init();
