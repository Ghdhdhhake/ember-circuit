// Keyboard and mouse, read fresh every frame. Keys are tracked by code so
// layouts do not matter; a click is reported once, with its canvas position,
// so the title screen can pick a car with the mouse.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'handbrake',
};

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let clicks = [];

  function onKeyDown(event) {
    if (event.code === 'Enter' || event.code === 'NumpadEnter') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    if (event.code === 'KeyR') actions |= ACTION_RESTART;
    if (event.code === 'KeyM') actions |= ACTION_MUTE;
    if (event.code === 'Space') event.preventDefault();
    const mapped = KEYMAP[event.code];
    if (mapped) {
      held.add(mapped);
      if (mapped === 'up' || mapped === 'down' || mapped === 'left' || mapped === 'right') event.preventDefault();
    }
    if (event.code === 'Digit1' || event.code === 'Digit2' || event.code === 'Digit3') {
      actions |= 16 << (Number(event.code.slice(-1)) - 1);
    }
  }

  function onKeyUp(event) {
    const mapped = KEYMAP[event.code];
    if (mapped) held.delete(mapped);
  }

  function onMouseDown(event) {
    actions |= ACTION_CONFIRM;
    const rect = canvas.getBoundingClientRect();
    clicks.push({
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    });
  }

  function onBlur() {
    held.clear();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousedown', onMouseDown);

  return {
    /** Driving controls for this frame: throttle, brake, steer, handbrake. */
    controls() {
      return {
        throttle: held.has('up') ? 1 : 0,
        brake: held.has('down') ? 1 : 0,
        steer: (held.has('left') ? -1 : 0) + (held.has('right') ? 1 : 0),
        handbrake: held.has('handbrake'),
      };
    },
    /** One-shot actions since the last call, plus clicks; both are cleared. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeClicks() {
      const taken = clicks;
      clicks = [];
      return taken;
    },
  };
}
