// Keyboard and mouse. Held keys drive the kart; a separate set records the keys pressed this frame
// so a menu choice or an item throw fires once per press rather than every frame. The mouse is kept
// for the menus: its position, and whether it was clicked since the last frame.

/** Every key the game listens for, mapped to the action it performs. */
export const KEY_BINDINGS = {
  steerLeft: ['ArrowLeft', 'KeyA'],
  steerRight: ['ArrowRight', 'KeyD'],
  throttle: ['KeyZ', 'ArrowUp', 'KeyW'],
  brake: ['KeyX', 'ArrowDown', 'KeyS'],
  drift: ['ShiftLeft', 'ShiftRight', 'Period'],
  item: ['Space', 'KeyC'],
  confirm: ['Enter', 'NumpadEnter'],
  back: ['Escape', 'Backspace'],
  restart: ['KeyR'],
  mute: ['KeyM'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
};

/** Keys the browser would otherwise use to scroll the page. */
const SWALLOWED = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'ShiftLeft', 'ShiftRight', 'Backspace',
]);

/** Start listening. The returned state is read once per frame and cleared by `endInputFrame`. */
export function createInputState(target) {
  const state = {
    held: new Set(),
    pressed: new Set(),
    mouseX: 0,
    mouseY: 0,
    mouseClicked: false,
    mouseDown: false,
    anyInputSeen: false,
  };
  const onKeyDown = (event) => {
    if (SWALLOWED.has(event.code)) event.preventDefault();
    if (!event.repeat) state.pressed.add(event.code);
    state.held.add(event.code);
    state.anyInputSeen = true;
  };
  const onKeyUp = (event) => {
    state.held.delete(event.code);
  };
  const onBlur = () => {
    state.held.clear();
  };
  const onMouseMove = (event) => {
    const bounds = target.getBoundingClientRect();
    state.mouseX = (event.clientX - bounds.left) * (target.width / bounds.width);
    state.mouseY = (event.clientY - bounds.top) * (target.height / bounds.height);
  };
  const onMouseDown = () => {
    state.mouseDown = true;
    state.mouseClicked = true;
    state.anyInputSeen = true;
  };
  const onMouseUp = () => {
    state.mouseDown = false;
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  target.addEventListener('mousemove', onMouseMove);
  target.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  return state;
}

/** Is any key bound to `action` held down? */
export function isActionHeld(input, action) {
  return KEY_BINDINGS[action].some((code) => input.held.has(code));
}

/** Was any key bound to `action` pressed during this frame? */
export function wasActionPressed(input, action) {
  return KEY_BINDINGS[action].some((code) => input.pressed.has(code));
}

/** The controls the physics wants, read from the keyboard. */
export function readRaceControls(input) {
  const left = isActionHeld(input, 'steerLeft');
  const right = isActionHeld(input, 'steerRight');
  return {
    throttle: isActionHeld(input, 'throttle') ? 1 : 0,
    brake: isActionHeld(input, 'brake') ? 1 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    drift: isActionHeld(input, 'drift'),
    useItem: wasActionPressed(input, 'item'),
  };
}

/** Controls for a kart nobody is driving (the attract-mode camera on the title screen). */
export function idleControls() {
  return { throttle: 0, brake: 0, steer: 0, drift: false, useItem: false };
}

/** Clear the once-per-frame flags. Call at the very end of a frame. */
export function endInputFrame(input) {
  input.pressed.clear();
  input.mouseClicked = false;
}

/** Whether the pointer is inside a rectangle, for the menus' mouse support. */
export function isPointerInside(input, x, y, width, height) {
  return input.mouseX >= x && input.mouseX <= x + width && input.mouseY >= y && input.mouseY <= y + height;
}
