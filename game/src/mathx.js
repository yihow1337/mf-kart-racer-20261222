// Scalar maths shared by the physics, the camera and the painters. Nothing here touches the canvas
// or the game state: every function is pure, so the deterministic screenshot scenes in shots.js and
// a live race run the exact same numbers.

/** `value` held inside [low, high]. */
export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

/** Linear blend: t = 0 gives `a`, t = 1 gives `b`. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Inverse lerp: where `value` sits between `a` and `b`, clamped to 0..1. */
export function progress(a, b, value) {
  return b === a ? 0 : clamp((value - a) / (b - a), 0, 1);
}

/** Move `current` toward `target` by at most `step`, so a change never overshoots. */
export function approach(current, target, step) {
  if (current < target) return Math.min(current + step, target);
  return Math.max(current - step, target);
}

/** Frame-rate independent exponential smoothing: `rate` is how much of the gap closes per second. */
export function damp(current, target, rate, dt) {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

/** Hermite ease, 0..1, flat at both ends — used for hill crests and camera settling. */
export function smoothStep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** Cubic ease in and out, 0..1 — the shape of every elevation change in a circuit script. */
export function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Ease that starts fast and settles — the shape of a boost's thrust curve. */
export function easeOutQuad(t) {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) * (1 - x);
}

/** `index` wrapped into 0..count-1, for walking a looped track's segment ring. */
export function wrapIndex(index, count) {
  return ((index % count) + count) % count;
}

/** The shortest signed distance from `from` to `to` around a loop of length `span`. */
export function shortestLoopDelta(from, to, span) {
  let delta = (to - from) % span;
  if (delta > span / 2) delta -= span;
  if (delta < -span / 2) delta += span;
  return delta;
}

/** Hypotenuse of a 2D offset. */
export function distance2d(dx, dy) {
  return Math.sqrt(dx * dx + dy * dy);
}

/** A rounded, fixed-width number string, e.g. padNumber(7, 2) -> "07". */
export function padNumber(value, width) {
  return String(Math.floor(value)).padStart(width, '0');
}
