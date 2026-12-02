// Keyboard input. Held keys steer, throttle and brake; one-shot presses (start, restart, pause,
// camera) are queued as bit flags and taken once by the loop, so a press between two frames is
// never lost and never counted twice.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_CAMERA = 4;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const DRIFT = new Set(['Space']);
const CONFIRM = new Set(['Enter', 'KeyR']);
const PAUSE = new Set(['KeyP', 'Escape']);
const CAMERA = new Set(['KeyC']);

export function createInput() {
  const held = { left: false, right: false, up: false, down: false, drift: false };
  let actions = 0;

  function onKeyDown(event) {
    if (LEFT.has(event.code)) held.left = true;
    else if (RIGHT.has(event.code)) held.right = true;
    else if (UP.has(event.code)) held.up = true;
    else if (DOWN.has(event.code)) held.down = true;
    else if (DRIFT.has(event.code)) held.drift = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (CAMERA.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CAMERA;
    } else return;
    event.preventDefault();
  }

  function onKeyUp(event) {
    if (LEFT.has(event.code)) held.left = false;
    else if (RIGHT.has(event.code)) held.right = false;
    else if (UP.has(event.code)) held.up = false;
    else if (DOWN.has(event.code)) held.down = false;
    else if (DRIFT.has(event.code)) held.drift = false;
    else return;
    event.preventDefault();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.left = false;
    held.right = false;
    held.up = false;
    held.down = false;
    held.drift = false;
  });

  return {
    /** The player's controls for this step, in the shape the physics wants. */
    control() {
      const throttle = held.up ? 1 : 0;
      const brake = held.down ? 1 : 0;
      const steer = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      return { throttle, brake, steer, handbrake: held.drift, boost: held.up && !held.down };
    },
    /** Take the queued one-shot presses, clearing them. */
    take() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
