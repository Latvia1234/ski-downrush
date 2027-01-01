import { createScene, DEFAULT_CAMERA_CONFIG } from './scene.js';
import { createTerrain, getDailySeed } from './terrain.js';
import { createDailyGame, formatTimeMs, formatDelta } from './game.js';

const CAMERA_STORAGE_KEY = 'ski-downrush:camera-config';

const CAMERA_PRESETS = Object.freeze({
  close: { distBack: 2.8, heightAbove: 1.4, lookOffsetY: 0.05, baseFov: 56 },
  balanced: { ...DEFAULT_CAMERA_CONFIG },
  wide: { distBack: 5.2, heightAbove: 2.35, lookOffsetY: 0.22, baseFov: 64 },
});

function showFallback(message) {
  const panel = document.getElementById('webgl-fallback');
  const text = document.getElementById('fallback-text');
  if (text) text.textContent = message;
  if (panel) panel.hidden = false;
}

function loadSavedCameraConfig() {
  try {
    const raw = window.localStorage.getItem(CAMERA_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CAMERA_CONFIG };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        distBack: typeof parsed.distBack === 'number' ? parsed.distBack : DEFAULT_CAMERA_CONFIG.distBack,
        heightAbove:
          typeof parsed.heightAbove === 'number' ? parsed.heightAbove : DEFAULT_CAMERA_CONFIG.heightAbove,
        lookOffsetY:
          typeof parsed.lookOffsetY === 'number' ? parsed.lookOffsetY : DEFAULT_CAMERA_CONFIG.lookOffsetY,
        baseFov: typeof parsed.baseFov === 'number' ? parsed.baseFov : DEFAULT_CAMERA_CONFIG.baseFov,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return { ...DEFAULT_CAMERA_CONFIG };
}

function saveCameraConfig(cfg) {
  try {
    window.localStorage.setItem(CAMERA_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

function isCloseNumber(a, b, eps = 0.04) {
  return Math.abs(a - b) <= eps;
}

function init() {
  const canvas = document.getElementById('viewport');
  if (!(canvas instanceof HTMLCanvasElement)) {
    showFallback('Viewport canvas element was not found.');
    return;
  }

  // Intro & Settings UI elements
  const introScreen = document.getElementById('intro-screen');
  const introSeedEl = document.getElementById('intro-daily-seed');
  const btnIntroPlay = document.getElementById('btn-intro-play');
  const btnIntroLeaderboard = document.getElementById('btn-intro-leaderboard');
  const btnIntroSettings = document.getElementById('btn-intro-settings');

  const settingsPanel = document.getElementById('settings-panel');
  const btnCloseSettings = document.getElementById('btn-close-settings');
  const btnResetCamera = document.getElementById('btn-reset-camera');
  const btnSettingsDone = document.getElementById('btn-settings-done');
  const presetButtons = Array.from(document.querySelectorAll('[data-cam-preset]'));

  const camDistSlider = document.getElementById('cam-dist-slider');
  const camDistVal = document.getElementById('cam-dist-val');
  const camHeightSlider = document.getElementById('cam-height-slider');
  const camHeightVal = document.getElementById('cam-height-val');
  const camPitchSlider = document.getElementById('cam-pitch-slider');
  const camPitchVal = document.getElementById('cam-pitch-val');
  const camFovSlider = document.getElementById('cam-fov-slider');
  const camFovVal = document.getElementById('cam-fov-val');

  const toggleGhostInput = document.getElementById('toggle-ghost-input');
  const modalGhostToggle = document.getElementById('modal-ghost-toggle');

  // Gameplay HUD elements
  const hudTop = document.getElementById('hud-top');
  const hudBottom = document.getElementById('hud-bottom');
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
  const btnGhostQuick = document.getElementById('btn-ghost-quick');
  const btnLeaderboard = document.getElementById('btn-leaderboard');
  const btnHudSettings = document.getElementById('btn-hud-settings');
  const finishModalEl = document.getElementById('finish-modal');

  const crashOverlay = document.getElementById('crash-overlay');
  const crashBadgeEl = document.getElementById('crash-badge');
  const btnCrashRestart = document.getElementById('btn-crash-restart');
  const btnCrashHome = document.getElementById('btn-crash-home');

  const { date } = getDailySeed();
  if (seedEl) seedEl.textContent = date;
  if (introSeedEl) introSeedEl.textContent = date;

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
    obstacles,
    skier,
    updateSunTarget,
    updateChaseCamera,
    setCameraConfig,
    getCameraConfig,
    snapChaseCamera,
    updateAtmosphere,
    renderFrame,
    resize,
    dispose: disposeScene,
  } = sceneContext;

  const terrain = createTerrain(sunDirection);
  scene.add(terrain.mesh);

  // Start paused at the summit so the Intro screen opens over a live 3D mountain view
  let hasStartedGame = false;
  let settingsOpen = false;
  let settingsOpenedFromIntro = false;
  let settingsPrevPaused = false;
  let leaderboardOpenedFromIntro = false;

  skier.setPaused(true);

  function syncPauseButton(isPaused = skier.isPaused()) {
    if (btnPause) {
      btnPause.textContent = isPaused ? 'Resume' : 'Pause';
      btnPause.setAttribute('aria-pressed', String(isPaused));
    }
  }

  function syncGhostControls(enabled) {
    if (toggleGhostInput instanceof HTMLInputElement) {
      toggleGhostInput.checked = enabled;
    }
    if (modalGhostToggle instanceof HTMLInputElement) {
      modalGhostToggle.checked = enabled;
    }
    if (btnGhostQuick) {
      btnGhostQuick.textContent = enabled ? 'Ghost: On' : 'Ghost: Off';
      btnGhostQuick.setAttribute('aria-pressed', String(enabled));
      btnGhostQuick.dataset.off = enabled ? 'false' : 'true';
    }
  }

  function syncCameraUI(cfg) {
    if (camDistSlider instanceof HTMLInputElement) camDistSlider.value = String(cfg.distBack);
    if (camDistVal) camDistVal.textContent = `${cfg.distBack.toFixed(1)} m`;

    if (camHeightSlider instanceof HTMLInputElement) camHeightSlider.value = String(cfg.heightAbove);
    if (camHeightVal) camHeightVal.textContent = `${cfg.heightAbove.toFixed(2)} m`;

    if (camPitchSlider instanceof HTMLInputElement) camPitchSlider.value = String(cfg.lookOffsetY);
    if (camPitchVal) {
      const sign = cfg.lookOffsetY >= 0 ? '+' : '';
      camPitchVal.textContent = `${sign}${cfg.lookOffsetY.toFixed(2)} m`;
    }

    if (camFovSlider instanceof HTMLInputElement) camFovSlider.value = String(Math.round(cfg.baseFov));
    if (camFovVal) camFovVal.textContent = `${Math.round(cfg.baseFov)}\u00b0`;

    for (const btn of presetButtons) {
      const key = btn.getAttribute('data-cam-preset');
      const preset = key ? CAMERA_PRESETS[key] : null;
      const matches =
        Boolean(preset) &&
        isCloseNumber(cfg.distBack, preset.distBack, 0.08) &&
        isCloseNumber(cfg.heightAbove, preset.heightAbove, 0.06) &&
        isCloseNumber(cfg.lookOffsetY, preset.lookOffsetY, 0.05) &&
        isCloseNumber(cfg.baseFov, preset.baseFov, 1.0);
      btn.dataset.active = matches ? 'true' : 'false';
      btn.setAttribute('aria-pressed', String(matches));
    }
  }

  function applyCameraChange(partial) {
    setCameraConfig(partial);
    const updated = getCameraConfig();
    saveCameraConfig(updated);
    syncCameraUI(updated);
  }

  // Restore saved camera position before first frame
  const initialCamCfg = loadSavedCameraConfig();
  setCameraConfig(initialCamCfg);
  snapChaseCamera();
  syncCameraUI(getCameraConfig());

  function hideCrashOverlay() {
    if (crashOverlay) crashOverlay.hidden = true;
  }

  function showCrashOverlay(hit) {
    if (crashBadgeEl) {
      crashBadgeEl.textContent = hit?.type === 'tree' ? 'PINE TREE IMPACT' : 'ROCK OBSTACLE IMPACT';
    }
    if (crashOverlay) crashOverlay.hidden = false;
    syncPauseButton(true);
  }

  function returnToMenu() {
    hideCrashOverlay();
    dailyGame.closeLeaderboard();
    settingsOpen = false;
    leaderboardOpenedFromIntro = false;
    hasStartedGame = false;
    if (settingsPanel) settingsPanel.hidden = true;
    if (hudTop) hudTop.hidden = true;
    if (hudBottom) hudBottom.hidden = true;
    skier.reset();
    skier.setPaused(true);
    syncPauseButton(true);
    if (introScreen) introScreen.hidden = false;
  }

  function showGameplayChrome() {
    hasStartedGame = true;
    leaderboardOpenedFromIntro = false;
    settingsOpen = false;
    hideCrashOverlay();
    if (introScreen) introScreen.hidden = true;
    if (settingsPanel) settingsPanel.hidden = true;
    if (hudTop) hudTop.hidden = false;
    if (hudBottom) hudBottom.hidden = false;
  }

  function openSettings(fromIntro) {
    settingsOpen = true;
    settingsOpenedFromIntro = Boolean(fromIntro);
    settingsPrevPaused = skier.isPaused();
    skier.setPaused(true);
    syncPauseButton(true);

    if (introScreen) introScreen.hidden = true;
    if (hudTop) hudTop.hidden = true;
    if (hudBottom) hudBottom.hidden = true;
    if (settingsPanel) settingsPanel.hidden = false;

    syncCameraUI(getCameraConfig());
    syncGhostControls(dailyGame.isGhostEnabled());
  }

  function closeSettings() {
    if (!settingsOpen) return;
    settingsOpen = false;
    if (settingsPanel) settingsPanel.hidden = true;

    if (settingsOpenedFromIntro && !hasStartedGame) {
      if (introScreen) introScreen.hidden = false;
      skier.setPaused(true);
      syncPauseButton(true);
    } else {
      if (hudTop) hudTop.hidden = false;
      if (hudBottom) hudBottom.hidden = false;
      skier.setPaused(settingsPrevPaused);
      syncPauseButton(settingsPrevPaused);
    }
  }

  const dailyGame = createDailyGame({
    scene,
    skier,
    obstacles,
    ui: {
      ghostBadgeEl,
      splitEls,
      splitToastEl: document.getElementById('split-toast'),
      splitToastTitleEl: document.getElementById('split-toast-title'),
      splitToastDeltaEl: document.getElementById('split-toast-delta'),
      modalEl: finishModalEl,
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
      onGhostToggleChange: syncGhostControls,
      onStartRun: showGameplayChrome,
      onModalClose: ({ finishHandled }) => {
        if (leaderboardOpenedFromIntro && !hasStartedGame) {
          leaderboardOpenedFromIntro = false;
          if (introScreen) introScreen.hidden = false;
          skier.setPaused(true);
          syncPauseButton(true);
          return;
        }
        if (!finishHandled && !skier.isCrashed()) {
          skier.setPaused(false);
          syncPauseButton(false);
        }
      },
    },
  });

  // Show semi-red obstacle impact overlay whenever skier hits a rock or side pine tree
  skier.setOnCrash(showCrashOverlay);

  btnCrashRestart?.addEventListener('click', () => {
    hideCrashOverlay();
    dailyGame.resetRun();
  });

  btnCrashHome?.addEventListener('click', () => {
    returnToMenu();
  });

  // Sync ghost toggle UI on startup
  syncGhostControls(dailyGame.isGhostEnabled());

  // Wire Menu screen buttons
  btnIntroPlay?.addEventListener('click', () => {
    showGameplayChrome();
    dailyGame.resetRun();
  });

  btnIntroLeaderboard?.addEventListener('click', () => {
    leaderboardOpenedFromIntro = true;
    if (introScreen) introScreen.hidden = true;
    dailyGame.openLeaderboard();
  });

  btnIntroSettings?.addEventListener('click', () => {
    openSettings(true);
  });

  // Wire Settings drawer live camera preview sliders & presets
  camDistSlider?.addEventListener('input', () => {
    applyCameraChange({ distBack: Number(camDistSlider.value) });
  });

  camHeightSlider?.addEventListener('input', () => {
    applyCameraChange({ heightAbove: Number(camHeightSlider.value) });
  });

  camPitchSlider?.addEventListener('input', () => {
    applyCameraChange({ lookOffsetY: Number(camPitchSlider.value) });
  });

  camFovSlider?.addEventListener('input', () => {
    applyCameraChange({ baseFov: Number(camFovSlider.value) });
  });

  for (const btn of presetButtons) {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-cam-preset');
      if (key && CAMERA_PRESETS[key]) {
        applyCameraChange(CAMERA_PRESETS[key]);
      }
    });
  }

  btnResetCamera?.addEventListener('click', () => {
    applyCameraChange(DEFAULT_CAMERA_CONFIG);
  });

  btnSettingsDone?.addEventListener('click', closeSettings);
  btnCloseSettings?.addEventListener('click', closeSettings);

  // Wire Ghost visibility toggles (Settings switch, HUD quick toggle, Leaderboard modal checkbox)
  toggleGhostInput?.addEventListener('change', () => {
    if (toggleGhostInput instanceof HTMLInputElement) {
      dailyGame.setGhostEnabled(toggleGhostInput.checked);
    }
  });

  modalGhostToggle?.addEventListener('change', () => {
    if (modalGhostToggle instanceof HTMLInputElement) {
      dailyGame.setGhostEnabled(modalGhostToggle.checked);
    }
  });

  btnGhostQuick?.addEventListener('click', () => {
    dailyGame.setGhostEnabled(!dailyGame.isGhostEnabled());
  });

  // Wire gameplay HUD buttons
  btnHudSettings?.addEventListener('click', () => {
    openSettings(false);
  });

  btnPause?.addEventListener('click', () => {
    if (skier.isCrashed()) return;
    skier.togglePause();
    syncPauseButton();
  });

  btnReset?.addEventListener('click', () => {
    hideCrashOverlay();
    dailyGame.resetRun();
  });

  window.addEventListener('keydown', (event) => {
    const activeEl = document.activeElement;
    const isTyping =
      activeEl instanceof HTMLInputElement &&
      activeEl.type !== 'range' &&
      activeEl.type !== 'checkbox';

    if (event.code === 'Escape') {
      if (settingsOpen) {
        closeSettings();
        return;
      }
      if (finishModalEl && !finishModalEl.hidden) {
        document.getElementById('btn-close-modal')?.click();
        return;
      }
      if (hasStartedGame && !skier.isCrashed()) {
        skier.togglePause();
        syncPauseButton();
      }
      return;
    }

    if (isTyping || !hasStartedGame || settingsOpen) {
      return;
    }

    if (event.code === 'KeyP') {
      if ((!finishModalEl || finishModalEl.hidden) && !skier.isCrashed()) {
        skier.togglePause();
        syncPauseButton();
      }
    } else if (event.code === 'KeyR') {
      hideCrashOverlay();
      dailyGame.resetRun();
    }
  });

  window.addEventListener('resize', resize);
  syncPauseButton(true);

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

    updateChaseCamera(delta, telemetry, skier.isPaused());
    updateSunTarget(telemetry.focusPoint);
    updateAtmosphere(elapsedSec);
    forest.update(elapsedSec, telemetry.z);

    renderFrame();

    if (hasStartedGame && now - lastHudUpdate >= 45) {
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
        if (telemetry.crashed) {
          modeEl.textContent = 'Daily Time-Trial • Impact!';
        } else if (skier.isPaused()) {
          modeEl.textContent = 'Daily Time-Trial • Paused';
        } else if (telemetry.finished) {
          modeEl.textContent = `Finished! ${formatTimeMs(telemetry.runTime)}`;
        } else if (telemetry.bigAir) {
          modeEl.textContent = 'Daily Time-Trial • Big Air!';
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
