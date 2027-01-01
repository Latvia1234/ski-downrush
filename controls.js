/**
 * Unified iPad-first touch & desktop keyboard controls for Ski Downrush.
 *
 * Touch (iPad / Mobile):
 *   - Left half of screen: smooth horizontal drag (or touch left/right side) to steer.
 *   - Right half of screen: tap anywhere to jump; swipe down or hold down to brake.
 *
 * Keyboard (Desktop):
 *   - A / D (or ArrowLeft / ArrowRight): steer
 *   - S (or ArrowDown): brake
 *   - Space: jump
 *   - R: quick restart
 */

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function isInteractiveUiTarget(target) {
  return (
    target instanceof Element &&
    Boolean(
      target.closest(
        'button, a, input, label, .control-dock, .intro-overlay, .settings-drawer, .modal-backdrop, .crash-overlay',
      ),
    )
  );
}

export function createControls(domElement, { onRestart } = {}) {
  const keys = new Set();

  // Buffered jump timestamp so taps slightly before landing/crest feel responsive
  let jumpBufferUntil = 0;

  // Multi-touch pointer tracking (independent left-half steer & right-half jump/brake)
  let steerPointerId = null;
  let steerOriginX = 0;
  let steerCurrentX = 0;
  let steerDragged = false;
  let touchSteer = 0;

  let actionPointerId = null;
  let actionStartY = 0;
  let actionStartTime = 0;
  let actionDidSwipeDown = false;
  let actionJumpedOnSwipeUp = false;
  let touchBrake = 0;

  // Smoothed outputs
  let smoothedSteer = 0;
  let smoothedBrake = 0;

  function triggerJump() {
    jumpBufferUntil = performance.now() + 170;
  }

  function handleKeyDown(event) {
    if (
      document.activeElement instanceof HTMLInputElement ||
      document.activeElement instanceof HTMLTextAreaElement
    ) {
      return;
    }
    if (event.code === 'KeyA' || event.code === 'ArrowLeft') {
      keys.add('left');
    } else if (event.code === 'KeyD' || event.code === 'ArrowRight') {
      keys.add('right');
    } else if (event.code === 'KeyS' || event.code === 'ArrowDown') {
      keys.add('brake');
    } else if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) {
        triggerJump();
      }
    } else if (event.code === 'KeyR') {
      if (!event.repeat) {
        onRestart?.();
      }
    }
  }

  function handleKeyUp(event) {
    if (event.code === 'KeyA' || event.code === 'ArrowLeft') {
      keys.delete('left');
    } else if (event.code === 'KeyD' || event.code === 'ArrowRight') {
      keys.delete('right');
    } else if (event.code === 'KeyS' || event.code === 'ArrowDown') {
      keys.delete('brake');
    }
  }

  function handleBlur() {
    keys.clear();
    steerPointerId = null;
    actionPointerId = null;
    touchSteer = 0;
    touchBrake = 0;
  }

  function updateLeftHalfSteer(clientX) {
    const dx = clientX - steerOriginX;
    if (Math.abs(dx) > 8) {
      steerDragged = true;
    }

    if (steerDragged) {
      // Smooth analog drag steering centered on where the thumb touched down
      touchSteer = clamp(dx / 68, -1, 1);
    } else {
      // Direct touch left/right of the left-half midpoint for instant tap-steering
      const halfWidth = Math.max(window.innerWidth * 0.5, 1);
      const zoneNormalized = (clientX / halfWidth) * 2 - 1;
      touchSteer = clamp(zoneNormalized * 1.15, -1, 1);
    }
  }

  function handlePointerDown(event) {
    if (isInteractiveUiTarget(event.target)) {
      return;
    }

    const screenMidX = window.innerWidth * 0.5;

    if (event.clientX < screenMidX && steerPointerId === null) {
      steerPointerId = event.pointerId;
      steerOriginX = event.clientX;
      steerCurrentX = event.clientX;
      steerDragged = false;
      updateLeftHalfSteer(event.clientX);
      domElement.setPointerCapture?.(event.pointerId);
    } else if (event.clientX >= screenMidX && actionPointerId === null) {
      actionPointerId = event.pointerId;
      actionStartY = event.clientY;
      actionStartTime = performance.now();
      actionDidSwipeDown = false;
      actionJumpedOnSwipeUp = false;
      domElement.setPointerCapture?.(event.pointerId);
    }
  }

  function handlePointerMove(event) {
    if (event.pointerId === steerPointerId) {
      steerCurrentX = event.clientX;
      updateLeftHalfSteer(steerCurrentX);
    } else if (event.pointerId === actionPointerId) {
      const dy = event.clientY - actionStartY;
      if (dy > 22) {
        // Swiping down engages smooth proportional braking
        actionDidSwipeDown = true;
        touchBrake = clamp((dy - 14) / 72, 0.35, 1.0);
      } else if (dy < -26 && !actionDidSwipeDown && !actionJumpedOnSwipeUp) {
        // Optional crisp upward flick also triggers jump immediately
        actionJumpedOnSwipeUp = true;
        triggerJump();
      } else if (actionDidSwipeDown) {
        touchBrake = clamp(dy / 72, 0, 1);
      }
    }
  }

  function handlePointerEnd(event) {
    if (event.pointerId === steerPointerId) {
      steerPointerId = null;
      steerDragged = false;
      touchSteer = 0;
    } else if (event.pointerId === actionPointerId) {
      const holdDuration = performance.now() - actionStartTime;
      const dy = event.clientY - actionStartY;

      // Quick tap anywhere on the right half triggers jump
      if (!actionDidSwipeDown && !actionJumpedOnSwipeUp && holdDuration < 250 && dy < 24) {
        triggerJump();
      }

      actionPointerId = null;
      actionDidSwipeDown = false;
      actionJumpedOnSwipeUp = false;
      touchBrake = 0;
    }
  }

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', handleBlur);
  domElement.addEventListener('pointerdown', handlePointerDown);
  domElement.addEventListener('pointermove', handlePointerMove);
  domElement.addEventListener('pointerup', handlePointerEnd);
  domElement.addEventListener('pointercancel', handlePointerEnd);

  function update(delta) {
    const dt = Math.min(Math.max(delta, 0.001), 0.05);

    // Hold down on right half (>240ms) smoothly engages braking even without swiping
    if (actionPointerId !== null && !actionDidSwipeDown && !actionJumpedOnSwipeUp) {
      const holdMs = performance.now() - actionStartTime;
      if (holdMs >= 240) {
        touchBrake = clamp((holdMs - 240) / 140, 0.45, 1.0);
      }
    }

    let kbSteer = 0;
    if (keys.has('left')) kbSteer -= 1;
    if (keys.has('right')) kbSteer += 1;

    const rawSteer = steerPointerId !== null ? touchSteer : kbSteer;
    const rawBrake = Math.max(keys.has('brake') ? 1 : 0, touchBrake);

    // Crisp, responsive exponential smoothing for carving edges & braking
    const steerLerp = 1 - Math.exp(-dt * 12.5);
    const brakeLerp = 1 - Math.exp(-dt * 14.0);
    smoothedSteer += (rawSteer - smoothedSteer) * steerLerp;
    smoothedBrake += (rawBrake - smoothedBrake) * brakeLerp;

    return {
      steer: smoothedSteer,
      rawSteer,
      brake: smoothedBrake,
      consumeJump() {
        if (performance.now() <= jumpBufferUntil) {
          jumpBufferUntil = 0;
          return true;
        }
        return false;
      },
    };
  }

  function reset() {
    jumpBufferUntil = 0;
    smoothedSteer = 0;
    smoothedBrake = 0;
    touchSteer = 0;
    touchBrake = 0;
  }

  function dispose() {
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('blur', handleBlur);
    domElement.removeEventListener('pointerdown', handlePointerDown);
    domElement.removeEventListener('pointermove', handlePointerMove);
    domElement.removeEventListener('pointerup', handlePointerEnd);
    domElement.removeEventListener('pointercancel', handlePointerEnd);
  }

  return {
    update,
    reset,
    triggerJump,
    dispose,
  };
}
