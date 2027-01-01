import { createScene } from './scene.js';
import { createTerrain, getDailySeed } from './terrain.js';
import { createDailyGame, formatTimeMs, formatDelta } from './game.js';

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
  const ghostBadgeEl = document.getElementById('ghost-badge');
  const modeEl = document.getElementById('mode-label');
  const timeEl = document.getElementById('hud-time');
  const speedEl = document.getElementById('hud-speed');
  const paceEl = document.getElementById('hud-pace');
  const progressEl = document.getElementById('hud-progress');

  const splitEls = [
    document.getElementById('split-0'),
    document.getElementById('split-1'),
    document.getElementById('split-2'),
  ];

  const btnPause = document.getElementById('btn-pause');
  const btnReset = document.getElementById('btn-reset');
  const btnLeaderboard = document.getElementById('btn-leaderboard');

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
    scene,
    sunDirection,
    forest,
    skier,
    updateSunTarget,
    updateChaseCamera,
    updateAtmosphere,
    renderFrame,
    resize,
    dispose: disposeScene,
  } = sceneContext;

  const terrain = createTerrain(sunDirection);
  scene.add(terrain.mesh);

  function syncPauseButton(isPaused = skier.isPaused()) {
    if (btnPause) {
      btnPause.textContent = isPaused ? 'Resume' : 'Pause';
      btnPause.setAttribute('aria-pressed', String(isPaused));
    }
  }

  const dailyGame = createDailyGame({
    scene,
    skier,
    ui: {
      ghostBadgeEl,
      splitEls,
      splitToastEl: document.getElementById('split-toast'),
      splitToastTitleEl: document.getElementById('split-toast-title'),
      splitToastDeltaEl: document.getElementById('split-toast-delta'),
      modalEl: document.getElementById('finish-modal'),
      leaderboardSourceEl: document.getElementById('lb-source-note'),
      finishSummaryEl: document.getElementById('finish-summary'),
      finalTimeEl: document.getElementById('final-time'),
      pbBadgeEl: document.getElementById('pb-badge'),
      vsBestEl: document.getElementById('finish-vs-best'),
      splitBreakdownEl: document.getElementById('split-breakdown'),
      submitFormEl: document.getElementById('submit-run-form'),
      nameInputEl: document.getElementById('player-name-input'),
      submitBtnEl: document.getElementById('btn-submit-run'),
      submitStatusEl: document.getElementById('submit-status'),
      leaderboardListEl: document.getElementById('leaderboard-list'),
      raceAgainBtnEl: document.getElementById('btn-race-again'),
      closeModalBtnEl: document.getElementById('btn-close-modal'),
      openLeaderboardBtnEl: btnLeaderboard,
      onPauseChange: syncPauseButton,
    },
  });

  btnPause?.addEventListener('click', () => {
    skier.togglePause();
    syncPauseButton();
  });

  btnReset?.addEventListener('click', () => {
    dailyGame.resetRun();
  });

  window.addEventListener('keydown', (event) => {
    // Do not hijack typing inside the leaderboard name input
    if (document.activeElement?.tagName === 'INPUT') {
      return;
    }
    if (event.code === 'KeyP' || event.code === 'Escape') {
      skier.togglePause();
      syncPauseButton();
    } else if (event.code === 'KeyR') {
      dailyGame.resetRun();
    }
  });

  window.addEventListener('resize', resize);
  syncPauseButton();

  let rafId = 0;
  let lastTime = performance.now();
  let lastHudUpdate = 0;

  function animate(now) {
    rafId = window.requestAnimationFrame(animate);

    const delta = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    const elapsedSec = now * 0.001;

    const telemetry = skier.update(delta);
    const dailyState = dailyGame.update(delta, elapsedSec, telemetry);

    updateChaseCamera(delta, telemetry);
    updateSunTarget(telemetry.focusPoint);
    updateAtmosphere(elapsedSec);
    forest.update(elapsedSec);

    renderFrame();

    if (now - lastHudUpdate >= 45) {
      if (timeEl) timeEl.textContent = formatTimeMs(telemetry.runTime);
      if (speedEl) speedEl.textContent = `${telemetry.speedMph} mph`;
      if (progressEl) progressEl.textContent = `${telemetry.progressPct}%`;

      if (paceEl) {
        const d = dailyState.liveDelta;
        paceEl.textContent = formatDelta(d);
        paceEl.dataset.trend =
          d === null ? 'neutral' : d <= -0.005 ? 'faster' : d >= 0.005 ? 'slower' : 'neutral';
      }

      if (modeEl) {
        if (skier.isPaused()) {
          modeEl.textContent = 'Daily Time-Trial • Paused';
        } else if (telemetry.finished) {
          modeEl.textContent = `Finished! ${formatTimeMs(telemetry.runTime)}`;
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
    dailyGame.dispose();
    terrain.dispose();
    disposeScene();
  });
}

init();
