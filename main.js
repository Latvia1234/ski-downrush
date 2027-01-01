import { createScene, DEFAULT_CAMERA_CONFIG } from './scene.js';
import { createTerrain, getDailySeed } from './terrain.js';
import { createDailyGame, formatTimeMs, formatDelta } from './game.js';
import { JACKET_COLORS, getJacketColorEntry } from './skier.js';
import {
  createMultiplayerController,
  computeSlotLateralOffset,
  loadSavedJacketColor,
  loadSavedMultiplayerName,
  sanitizeRoomCode,
} from './multiplayer.js';

const CAMERA_STORAGE_KEY = 'ski-downrush:camera-config';

const CAMERA_PRESETS = Object.freeze({
  close: { distBack: 2.8, heightAbove: 1.4, lookOffsetY: 0.05, baseFov: 56 },
  balanced: { ...DEFAULT_CAMERA_CONFIG },
  wide: { distBack: 5.2, heightAbove: 2.35, lookOffsetY: 0.22, baseFov: 64 },
});

function formatOrdinal(n) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  const mod10 = n % 10;
  if (mod10 === 1) return `${n}st`;
  if (mod10 === 2) return `${n}nd`;
  if (mod10 === 3) return `${n}rd`;
  return `${n}th`;
}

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
  const btnIntroMultiplayer = document.getElementById('btn-intro-multiplayer');
  const btnIntroLeaderboard = document.getElementById('btn-intro-leaderboard');
  const btnIntroSettings = document.getElementById('btn-intro-settings');

  // Multiplayer UI elements
  const mpMenuModal = document.getElementById('mp-menu-modal');
  const btnMpMenuClose = document.getElementById('btn-mp-menu-close');
  const mpPlayerNameInput = document.getElementById('mp-player-name');
  const btnMpCreate = document.getElementById('btn-mp-create');
  const mpJoinForm = document.getElementById('mp-join-form');
  const mpRoomCodeInput = document.getElementById('mp-room-code-input');
  const btnMpJoin = document.getElementById('btn-mp-join');
  const mpMenuStatusEl = document.getElementById('mp-menu-status');

  const mpLobbyPanel = document.getElementById('mp-lobby-panel');
  const mpLobbyCodeEl = document.getElementById('mp-lobby-code');
  const btnMpCopyCode = document.getElementById('btn-mp-copy-code');
  const btnMpLeave = document.getElementById('btn-mp-leave');
  const mpPlayerCountEl = document.getElementById('mp-player-count');
  const mpRosterListEl = document.getElementById('mp-roster-list');
  const mpSelectedColorNameEl = document.getElementById('mp-selected-color-name');
  const mpJacketPaletteEl = document.getElementById('mp-jacket-palette');
  const mpLobbyStatusEl = document.getElementById('mp-lobby-status');
  const btnMpStartRace = document.getElementById('btn-mp-start-race');
  const mpGuestWaitNote = document.getElementById('mp-guest-wait-note');

  const mpCountdownOverlay = document.getElementById('mp-countdown-overlay');
  const mpCountdownText = document.getElementById('mp-countdown-text');
  const mpImpactFlash = document.getElementById('mp-impact-flash');
  const mpRecoveryToast = document.getElementById('mp-recovery-toast');

  const mpResultsModal = document.getElementById('mp-results-modal');
  const mpResultsHeading = document.getElementById('mp-results-heading');
  const mpResultsSubtitle = document.getElementById('mp-results-subtitle');
  const mpResultsList = document.getElementById('mp-results-list');
  const btnMpRematch = document.getElementById('btn-mp-rematch');
  const btnMpResultsLeave = document.getElementById('btn-mp-results-leave');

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
  const paceLabelEl = document.getElementById('hud-pace-label');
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
  const btnHudLeaveMp = document.getElementById('btn-hud-leave-mp');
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
    camera,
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

  // Restore saved jacket color on startup
  const initialJacketColor = loadSavedJacketColor();
  skier.setJacketColor(initialJacketColor);

  // Start paused at the summit so the Intro screen opens over a live 3D mountain view
  let hasStartedGame = false;
  let inMultiplayerMode = false;
  let settingsOpen = false;
  let settingsOpenedFromIntro = false;
  let settingsPrevPaused = false;
  let leaderboardOpenedFromIntro = false;
  let mpImpactFlashTimer = 0;
  let mpRecoveryToastTimer = 0;
  let mpGoHideTimer = 0;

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
    if (inMultiplayerMode) return;
    if (crashBadgeEl) {
      crashBadgeEl.textContent = hit?.type === 'tree' ? 'PINE TREE IMPACT' : 'ROCK OBSTACLE IMPACT';
    }
    if (crashOverlay) crashOverlay.hidden = false;
    syncPauseButton(true);
  }

  function configureHudChrome(isMultiplayer) {
    if (btnPause) btnPause.hidden = isMultiplayer;
    if (btnReset) btnReset.hidden = isMultiplayer;
    if (btnGhostQuick) btnGhostQuick.hidden = isMultiplayer;
    if (btnLeaderboard) btnLeaderboard.hidden = isMultiplayer;
    if (btnHudLeaveMp) btnHudLeaveMp.hidden = !isMultiplayer;
    if (paceLabelEl) paceLabelEl.textContent = isMultiplayer ? 'Position' : 'vs Best';
  }

  function hideMultiplayerOverlays() {
    if (mpMenuModal) mpMenuModal.hidden = true;
    if (mpLobbyPanel) mpLobbyPanel.hidden = true;
    if (mpResultsModal) mpResultsModal.hidden = true;
    if (mpCountdownOverlay) mpCountdownOverlay.hidden = true;
    if (mpImpactFlash) mpImpactFlash.hidden = true;
    if (mpRecoveryToast) mpRecoveryToast.hidden = true;
    mpImpactFlashTimer = 0;
    mpRecoveryToastTimer = 0;
    mpGoHideTimer = 0;
  }

  function setMpMenuStatus(msg, isError = false) {
    if (!mpMenuStatusEl) return;
    mpMenuStatusEl.textContent = msg || '';
    mpMenuStatusEl.dataset.error = isError ? 'true' : 'false';
  }

  function returnToMenu() {
    if (multiplayer.isActive()) {
      multiplayer.leaveRoom(false);
    }
    inMultiplayerMode = false;
    skier.setMultiplayerMode(false);
    dailyGame.setMultiplayerActive(false);
    configureHudChrome(false);
    hideCrashOverlay();
    hideMultiplayerOverlays();
    dailyGame.closeLeaderboard();
    settingsOpen = false;
    leaderboardOpenedFromIntro = false;
    hasStartedGame = false;
    if (settingsPanel) settingsPanel.hidden = true;
    if (hudTop) hudTop.hidden = true;
    if (hudBottom) hudBottom.hidden = true;
    skier.reset();
    skier.setPaused(true);
    snapChaseCamera();
    syncPauseButton(true);
    if (introScreen) introScreen.hidden = false;
  }

  function showGameplayChrome(isMultiplayer = false) {
    hasStartedGame = true;
    inMultiplayerMode = Boolean(isMultiplayer);
    skier.setMultiplayerMode(inMultiplayerMode);
    dailyGame.setMultiplayerActive(inMultiplayerMode);
    configureHudChrome(inMultiplayerMode);
    leaderboardOpenedFromIntro = false;
    settingsOpen = false;
    hideCrashOverlay();
    if (introScreen) introScreen.hidden = true;
    if (settingsPanel) settingsPanel.hidden = true;
    if (mpMenuModal) mpMenuModal.hidden = true;
    if (mpLobbyPanel) mpLobbyPanel.hidden = true;
    if (mpResultsModal) mpResultsModal.hidden = true;
    if (hudTop) hudTop.hidden = false;
    if (hudBottom) hudBottom.hidden = false;
  }

  function openSettings(fromIntro) {
    settingsOpen = true;
    settingsOpenedFromIntro = Boolean(fromIntro);
    settingsPrevPaused = skier.isPaused();
    if (!inMultiplayerMode) {
      skier.setPaused(true);
      syncPauseButton(true);
    }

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
      if (!inMultiplayerMode) {
        skier.setPaused(settingsPrevPaused);
        syncPauseButton(settingsPrevPaused);
      }
    }
  }

  // ==========================================================================
  // Build 14-Colour Jacket Swatch Picker (Safe DOM + Pure CSS Classes)
  // ==========================================================================

  const swatchButtons = new Map();

  function syncJacketSwatchUI(colorId) {
    const entry = getJacketColorEntry(colorId);
    if (mpSelectedColorNameEl) mpSelectedColorNameEl.textContent = entry.name;
    for (const [id, btn] of swatchButtons.entries()) {
      btn.setAttribute('aria-checked', String(id === entry.id));
    }
  }

  if (mpJacketPaletteEl) {
    for (const col of JACKET_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mp-color-swatch mp-swatch--${col.id}`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-label', col.name);
      btn.setAttribute('title', col.name);
      btn.setAttribute('aria-checked', String(col.id === initialJacketColor));
      btn.addEventListener('click', () => {
        skier.setJacketColor(col.id);
        multiplayer.setLocalJacketColor(col.id);
        syncJacketSwatchUI(col.id);
      });
      swatchButtons.set(col.id, btn);
      mpJacketPaletteEl.appendChild(btn);
    }
  }
  syncJacketSwatchUI(initialJacketColor);

  function renderMpRoster(state) {
    if (!mpRosterListEl) return;
    mpRosterListEl.textContent = '';

    const list = state.players || [];
    if (mpPlayerCountEl) mpPlayerCountEl.textContent = `${list.length} / 8`;

    for (const p of list) {
      const li = document.createElement('li');
      li.className = 'mp-roster-row';

      const colorEntry = getJacketColorEntry(p.jacketColor);
      const dot = document.createElement('span');
      dot.className = `mp-swatch-dot mp-swatch--${colorEntry.id}`;
      dot.setAttribute('title', colorEntry.name);

      const nameSpan = document.createElement('span');
      nameSpan.className = 'mp-roster-name';
      nameSpan.textContent = p.id === state.localPlayerId ? `${p.name} (You)` : p.name;

      li.append(dot, nameSpan);

      if (p.isHost) {
        const tag = document.createElement('span');
        tag.className = 'mp-roster-tag';
        tag.textContent = 'Host';
        li.appendChild(tag);
      }

      mpRosterListEl.appendChild(li);
    }
  }

  function renderMpResults(standings, winnerId, isHostFlag) {
    if (!mpResultsList) return;
    mpResultsList.textContent = '';

    const winner = standings.find((p) => p.id === winnerId) || standings[0];
    if (mpResultsHeading) {
      if (winner && winner.finished) {
        mpResultsHeading.textContent =
          winner.id === multiplayer.localPlayerId ? 'You Win the Race!' : `${winner.name} Wins!`;
      } else {
        mpResultsHeading.textContent = 'Finish Line Crossed!';
      }
    }
    if (mpResultsSubtitle) {
      const allDone = standings.every((p) => p.finished);
      mpResultsSubtitle.textContent = allDone
        ? 'Final 3,000m multiplayer race standings'
        : 'Waiting for remaining racers to cross the finish line...';
    }

    standings.forEach((p, idx) => {
      const li = document.createElement('li');
      li.className =
        idx === 0 && p.finished ? 'mp-result-row mp-result-row--winner' : 'mp-result-row';

      const rankEl = document.createElement('span');
      rankEl.className = 'lb-rank';
      rankEl.textContent = `#${idx + 1}`;

      const colorEntry = getJacketColorEntry(p.jacketColor);
      const dot = document.createElement('span');
      dot.className = `mp-swatch-dot mp-swatch--${colorEntry.id}`;

      const nameEl = document.createElement('span');
      nameEl.className = 'lb-name';
      nameEl.textContent = p.id === multiplayer.localPlayerId ? `${p.name} (You)` : p.name;

      const timeCell = document.createElement('span');
      timeCell.className = 'lb-time';
      timeCell.textContent = p.finished
        ? formatTimeMs(p.finishTime)
        : `Racing… ${Math.round(p.progress ?? 0)}%`;

      li.append(rankEl, dot, nameEl, timeCell);
      mpResultsList.appendChild(li);
    });

    if (btnMpRematch) {
      btnMpRematch.hidden = !isHostFlag;
    }
  }

  // ==========================================================================
  // Daily Solo Game Controller & Real-Time WebRTC Multiplayer Controller
  // ==========================================================================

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
      onStartRun: () => showGameplayChrome(false),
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

  const multiplayer = createMultiplayerController({
    scene,
    camera,
    sunDirection,
    callbacks: {
      onLobbyEntered() {
        inMultiplayerMode = true;
        hasStartedGame = false;
        skier.setMultiplayerMode(true);
        dailyGame.setMultiplayerActive(true);
        hideCrashOverlay();
        if (introScreen) introScreen.hidden = true;
        if (mpMenuModal) mpMenuModal.hidden = true;
        if (mpResultsModal) mpResultsModal.hidden = true;
        if (mpCountdownOverlay) mpCountdownOverlay.hidden = true;
        if (hudTop) hudTop.hidden = true;
        if (hudBottom) hudBottom.hidden = true;
        if (mpLobbyPanel) mpLobbyPanel.hidden = false;
        skier.setPaused(true);
      },
      onCountdownStart({ lateralOffset }) {
        dailyGame.resetStateOnly();
        showGameplayChrome(true);
        skier.reset({ lateralOffset, startSpeed: 10.5 });
        skier.setPaused(true);
        snapChaseCamera();
        if (mpCountdownText) mpCountdownText.textContent = '3';
        if (mpCountdownOverlay) mpCountdownOverlay.hidden = false;
      },
      onCountdownTick(num) {
        if (!mpCountdownOverlay || !mpCountdownText) return;
        mpCountdownOverlay.hidden = false;
        if (num > 0) {
          mpCountdownText.textContent = String(num);
        } else {
          mpCountdownText.textContent = 'GO!';
          mpGoHideTimer = 0.75;
        }
      },
      onRaceGo() {
        skier.setPaused(false);
      },
      onLocalFinished(standings, winnerId) {
        renderMpResults(standings, winnerId, multiplayer.isHost());
        if (mpResultsModal) mpResultsModal.hidden = false;
      },
      onRaceFinished(standings, winnerId) {
        renderMpResults(standings, winnerId, multiplayer.isHost());
        if (mpResultsModal) mpResultsModal.hidden = false;
      },
      onError(message) {
        setMpMenuStatus(message, true);
        if (mpLobbyStatusEl && mpLobbyPanel && !mpLobbyPanel.hidden) {
          mpLobbyStatusEl.textContent = message;
        }
      },
      onLeftRoom() {
        returnToMenu();
      },
      onStateChange(state) {
        if (mpLobbyCodeEl && state.roomCode) {
          mpLobbyCodeEl.textContent = state.roomCode;
        }
        renderMpRoster(state);
        syncJacketSwatchUI(state.localJacketColor);

        if (btnMpStartRace) btnMpStartRace.hidden = !state.isHost;
        if (mpGuestWaitNote) mpGuestWaitNote.hidden = state.isHost;

        // Keep local skier parked cleanly at their staggered start-gate slot in the live 3D lobby
        if (state.status === 'lobby') {
          const me = state.players.find((p) => p.id === state.localPlayerId);
          const total = Math.max(1, state.players.length);
          const myOffset = computeSlotLateralOffset(me?.slotIndex ?? 0, total);
          skier.reset({ lateralOffset: myOffset, startSpeed: 0 });
          skier.setPaused(true);
          snapChaseCamera();

          if (mpLobbyStatusEl) {
            mpLobbyStatusEl.textContent =
              total >= 2
                ? `${total} racers ready! Pick your jacket colour & start whenever ready.`
                : 'Share the 5-letter room code with friends, then pick your jacket colour.';
          }
        }

        // Live-update results modal as remaining players finish
        if (mpResultsModal && !mpResultsModal.hidden && state.standings?.length) {
          renderMpResults(state.standings, state.winnerId, state.isHost);
        }
      },
    },
  });

  // Solo obstacle crash -> semi-red restart overlay; Multiplayer crash -> uphill recovery + speed 0 km/h!
  skier.setOnCrash(showCrashOverlay);
  skier.setOnMultiplayerCrash((hit) => {
    mpImpactFlashTimer = 0.36;
    mpRecoveryToastTimer = 2.3;
    if (mpImpactFlash) mpImpactFlash.hidden = false;
    if (mpRecoveryToast) {
      const label = hit?.type === 'tree' ? 'Pine tree hit' : 'Boulder hit';
      mpRecoveryToast.textContent = `${label} — moved back uphill • Speed reset to 0 km/h`;
      mpRecoveryToast.hidden = false;
    }
    snapChaseCamera();
  });

  btnCrashRestart?.addEventListener('click', () => {
    hideCrashOverlay();
    dailyGame.resetRun();
  });

  btnCrashHome?.addEventListener('click', () => {
    returnToMenu();
  });

  // Sync ghost toggle UI on startup
  syncGhostControls(dailyGame.isGhostEnabled());

  // Wire Home Screen Menu buttons
  btnIntroPlay?.addEventListener('click', () => {
    showGameplayChrome(false);
    dailyGame.resetRun();
  });

  btnIntroMultiplayer?.addEventListener('click', () => {
    if (introScreen) introScreen.hidden = true;
    if (mpPlayerNameInput instanceof HTMLInputElement && !mpPlayerNameInput.value) {
      mpPlayerNameInput.value = loadSavedMultiplayerName() || '';
    }
    if (mpRoomCodeInput instanceof HTMLInputElement) {
      mpRoomCodeInput.value = '';
    }
    setMpMenuStatus('');
    if (mpMenuModal) mpMenuModal.hidden = false;
  });

  btnMpMenuClose?.addEventListener('click', () => {
    if (mpMenuModal) mpMenuModal.hidden = true;
    if (introScreen) introScreen.hidden = false;
  });

  btnMpCreate?.addEventListener('click', async () => {
    const name = mpPlayerNameInput instanceof HTMLInputElement ? mpPlayerNameInput.value : '';
    setMpMenuStatus('Creating multiplayer room...');
    if (btnMpCreate instanceof HTMLButtonElement) btnMpCreate.disabled = true;
    if (btnMpJoin instanceof HTMLButtonElement) btnMpJoin.disabled = true;
    try {
      await multiplayer.createRoom(name, skier.getJacketColor());
      setMpMenuStatus('');
    } catch (err) {
      setMpMenuStatus(err?.message || 'Could not create room.', true);
    } finally {
      if (btnMpCreate instanceof HTMLButtonElement) btnMpCreate.disabled = false;
      if (btnMpJoin instanceof HTMLButtonElement) btnMpJoin.disabled = false;
    }
  });

  mpJoinForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const rawCode = mpRoomCodeInput instanceof HTMLInputElement ? mpRoomCodeInput.value : '';
    const code = sanitizeRoomCode(rawCode);
    const name = mpPlayerNameInput instanceof HTMLInputElement ? mpPlayerNameInput.value : '';
    if (code.length < 4) {
      setMpMenuStatus('Please enter a valid 5-character room code.', true);
      return;
    }
    setMpMenuStatus(`Connecting to room ${code}...`);
    if (btnMpCreate instanceof HTMLButtonElement) btnMpCreate.disabled = true;
    if (btnMpJoin instanceof HTMLButtonElement) btnMpJoin.disabled = true;
    try {
      await multiplayer.joinRoom(code, name, skier.getJacketColor());
      setMpMenuStatus('');
    } catch (err) {
      setMpMenuStatus(err?.message || 'Could not join room.', true);
    } finally {
      if (btnMpCreate instanceof HTMLButtonElement) btnMpCreate.disabled = false;
      if (btnMpJoin instanceof HTMLButtonElement) btnMpJoin.disabled = false;
    }
  });

  btnMpCopyCode?.addEventListener('click', async () => {
    const code = multiplayer.getRoomCode();
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      btnMpCopyCode.textContent = 'Copied!';
      window.setTimeout(() => {
        btnMpCopyCode.textContent = 'Copy';
      }, 1500);
    } catch {
      btnMpCopyCode.textContent = code;
    }
  });

  btnMpStartRace?.addEventListener('click', () => {
    multiplayer.startRace();
  });

  btnMpLeave?.addEventListener('click', () => {
    returnToMenu();
  });

  btnHudLeaveMp?.addEventListener('click', () => {
    returnToMenu();
  });

  btnMpResultsLeave?.addEventListener('click', () => {
    returnToMenu();
  });

  btnMpRematch?.addEventListener('click', () => {
    if (multiplayer.isHost()) {
      multiplayer.returnToLobby();
    }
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
    if (inMultiplayerMode || skier.isCrashed()) return;
    skier.togglePause();
    syncPauseButton();
  });

  btnReset?.addEventListener('click', () => {
    if (inMultiplayerMode) return;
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
      if (mpMenuModal && !mpMenuModal.hidden) {
        mpMenuModal.hidden = true;
        if (introScreen) introScreen.hidden = false;
        return;
      }
      if (finishModalEl && !finishModalEl.hidden) {
        document.getElementById('btn-close-modal')?.click();
        return;
      }
      if (hasStartedGame && !inMultiplayerMode && !skier.isCrashed()) {
        skier.togglePause();
        syncPauseButton();
      }
      return;
    }

    if (isTyping || !hasStartedGame || settingsOpen || inMultiplayerMode) {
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

    // Fade transient multiplayer overlays cleanly
    if (mpImpactFlashTimer > 0) {
      mpImpactFlashTimer -= delta;
      if (mpImpactFlashTimer <= 0 && mpImpactFlash) mpImpactFlash.hidden = true;
    }
    if (mpRecoveryToastTimer > 0) {
      mpRecoveryToastTimer -= delta;
      if (mpRecoveryToastTimer <= 0 && mpRecoveryToast) mpRecoveryToast.hidden = true;
    }
    if (mpGoHideTimer > 0) {
      mpGoHideTimer -= delta;
      if (mpGoHideTimer <= 0 && mpCountdownOverlay) mpCountdownOverlay.hidden = true;
    }

    const telemetry = skier.update(delta);
    const dailyState = dailyGame.update(delta, elapsedSec, telemetry);
    const mpState = multiplayer.update(delta, telemetry);

    updateChaseCamera(delta, telemetry, skier.isPaused());
    updateSunTarget(telemetry.focusPoint);
    updateAtmosphere(elapsedSec);
    forest.update(elapsedSec, telemetry.z);

    const menuObscuresCanvas =
      (introScreen && !introScreen.hidden) || (mpMenuModal && !mpMenuModal.hidden);
    if (!menuObscuresCanvas) {
      renderFrame();
    }

    if (hasStartedGame && now - lastHudUpdate >= 45) {
      if (timeEl) timeEl.textContent = formatTimeMs(telemetry.runTime);
      if (speedEl) speedEl.textContent = `${telemetry.speedKmh} km/h`;
      if (progressEl) progressEl.textContent = `${telemetry.progressPct}%`;

      if (inMultiplayerMode && mpState) {
        if (ghostBadgeEl) {
          delete ghostBadgeEl.dataset.disabled;
          ghostBadgeEl.textContent = `Room ${mpState.roomCode} • ${mpState.playerCount} ${
            mpState.playerCount === 1 ? 'Racer' : 'Racers'
          }`;
        }
        if (paceEl) {
          const rankLabel = `${formatOrdinal(mpState.myRank)} / ${mpState.playerCount}`;
          if (mpState.playerCount > 1 && mpState.status === 'racing') {
            const gap = mpState.leadGapM;
            const gapStr = Math.abs(gap) < 2 ? '' : gap > 0 ? ` (+${gap}m)` : ` (${gap}m)`;
            paceEl.textContent = `${rankLabel}${gapStr}`;
            paceEl.dataset.trend = mpState.myRank === 1 ? 'faster' : 'slower';
          } else {
            paceEl.textContent = rankLabel;
            paceEl.dataset.trend = mpState.myRank === 1 ? 'faster' : 'neutral';
          }
        }
        if (modeEl) {
          if (mpState.status === 'countdown') {
            modeEl.textContent = 'Multiplayer Race • Get Ready!';
          } else if (telemetry.finished) {
            modeEl.textContent = `Finished ${formatOrdinal(mpState.myRank)} • ${formatTimeMs(telemetry.runTime)}`;
          } else if (telemetry.recovering) {
            modeEl.textContent = 'Multiplayer Race • Recovering (0 km/h)';
          } else if (telemetry.bigAir) {
            modeEl.textContent = 'Multiplayer Race • Big Air!';
          } else if (telemetry.airborne) {
            modeEl.textContent = 'Multiplayer Race • Airborne!';
          } else if (telemetry.tucking) {
            modeEl.textContent = 'Multiplayer Race • Speed Tuck';
          } else {
            modeEl.textContent = 'Multiplayer Race • Carving';
          }
        }
      } else {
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
      }
      lastHudUpdate = now;
    }
  }

  rafId = window.requestAnimationFrame(animate);

  window.addEventListener('pagehide', () => {
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    multiplayer.dispose();
    dailyGame.dispose();
    terrain.dispose();
    disposeScene();
  });
}

init();
