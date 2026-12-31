import { APP_CONFIG } from './config/env.js';
import { SkiScene } from './game/SkiScene.js';

function showFallback(message) {
  const panel = document.getElementById('fallback-panel');
  const text = document.getElementById('fallback-message');
  if (!panel || !text) {
    return;
  }
  text.textContent = message;
  panel.hidden = false;
}

function bootstrap() {
  const titleEl = document.getElementById('app-title');
  const statusEl = document.getElementById('status-badge');
  const speedEl = document.getElementById('metric-speed');
  const distanceEl = document.getElementById('metric-distance');
  const gatesEl = document.getElementById('metric-gates');
  const pauseBtn = document.getElementById('toggle-pause-btn');
  const restartBtn = document.getElementById('restart-btn');
  const canvas = document.getElementById('game-canvas');

  if (titleEl) {
    titleEl.textContent = APP_CONFIG.appName;
  }

  if (!(canvas instanceof HTMLCanvasElement)) {
    showFallback('Game canvas element is missing.');
    return;
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let scene;
  try {
    scene = new SkiScene(canvas, {
      reducedMotion,
      onTelemetry: ({ speedKmh, distanceMeters, gatesCleared, paused }) => {
        if (speedEl) speedEl.textContent = `${speedKmh} km/h`;
        if (distanceEl) distanceEl.textContent = `${distanceMeters} m`;
        if (gatesEl) gatesEl.textContent = String(gatesCleared);
        if (statusEl) {
          statusEl.textContent = paused ? 'Paused' : 'Skiing';
          statusEl.dataset.state = paused ? 'paused' : 'active';
        }
        if (pauseBtn) {
          pauseBtn.textContent = paused ? 'Resume' : 'Pause';
          pauseBtn.setAttribute('aria-pressed', String(paused));
        }
      },
    });
  } catch {
    showFallback(
      'WebGL2 is unavailable in this browser or device. Enable hardware acceleration and reload to play.',
    );
    return;
  }

  pauseBtn?.addEventListener('click', () => {
    scene.togglePause();
  });

  restartBtn?.addEventListener('click', () => {
    scene.reset();
  });

  window.addEventListener('pagehide', () => {
    scene.dispose();
  });

  scene.start();
}

bootstrap();
