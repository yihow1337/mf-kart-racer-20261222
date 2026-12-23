// Every tunable number of SOLARA KART GP in one place: the view frustum, the shape of the road, the
// kart handling model, the drift-charge ladder and the race rules. Gameplay modules read these and
// never hard-code a constant, so the whole game can be re-tuned from this file.

/** The camera lens and where the horizon sits on the canvas. */
export const VIEW = {
  /** Focal length as a fraction of canvas width — 0.875 gives roughly a 60 degree field of view. */
  focalRatio: 0.875,
  /** The vanishing point's height, as a fraction of canvas height from the top. */
  horizonRatio: 0.44,
  /** Nothing nearer than this many world units is projected (it would fill the screen). */
  nearClip: 360,
  /** Design resolution the HUD is laid out against; everything scales from it. */
  designWidth: 1280,
  designHeight: 720,
};

/** The road's geometry, in world units (one kart is about 520 units wide). */
export const ROAD = {
  /** One segment of track: curve, elevation and bank are constant across it. */
  segmentLength: 200,
  /** Half the drivable surface. Kart offsets are normalised so 1.0 is exactly this far from centre. */
  halfWidth: 1300,
  /** Dirt shoulder beyond the asphalt, in offset units, before the barrier stops you. */
  shoulderWidth: 0.3,
  /** How far up the barrier wall stands from the road surface. */
  barrierHeight: 300,
  /** Width of the red-and-white rumble strip as a fraction of the half width. */
  rumbleFraction: 0.13,
  /** How many segments ahead are drawn; beyond this the haze takes over. */
  drawDistance: 240,
  /** Depth, in segments, over which a segment fades fully into the theme's haze. */
  hazeDepth: 170,
};

/** The handling model: all speeds are world units per second. */
export const PHYSICS = {
  topSpeed: 12400,
  /** Engine thrust at a standstill; it tapers to nothing as top speed is reached. */
  enginePower: 7600,
  brakePower: 11000,
  reverseSpeed: 2600,
  /** Drag when coasting with no throttle. */
  coastDrag: 2600,
  /** Speed the dirt shoulder drags a kart down to, and how hard it pulls. */
  offRoadSpeed: 4300,
  offRoadDrag: 9500,
  /** Barrier contact: speed kept, and the sideways kick back onto the track. */
  wallSpeedKept: 0.62,
  wallBounce: 0.55,
  /** Steering, in offset units per second, at full speed. */
  steerRate: 1.95,
  /** Extra steering authority while a drift is held. */
  driftSteerGain: 1.75,
  /** How hard a curve throws a kart to the outside, scaled by the square of speed. */
  centrifugal: 0.1,
  /** A banked corner pulls a kart down the camber toward the inside of the turn. */
  bankPull: 1.45,
  /** Boost: the speed it opens up and how fast it gets there. */
  boostSpeed: 18200,
  boostPower: 21000,
  /** A spin-out: how long control is lost and the speed it costs. */
  spinSeconds: 1.25,
  spinSpeedKept: 0.3,
  /** Kart-to-kart contact: the sideways shove and the speed traded. */
  bumpPush: 0.85,
  bumpSpeedLoss: 0.1,
  /** Reading on the dial per world unit per second: top speed reads about 215 km/h. */
  speedometerScale: 0.01735,
};

/** The drift-charge ladder: hold the drift, bank sparks, release for a boost whose tier you earned. */
export const DRIFT = {
  /** A drift only bites above this fraction of top speed. */
  minSpeedFraction: 0.42,
  /** Steering input needed to keep a drift alive. */
  minSteer: 0.22,
  /** Seconds of held drift that each spark tier needs, and the boost each one pays out. */
  tiers: [
    { seconds: 0.85, boostSeconds: 0.55, label: 'BLUE', spark: '#58d7ff', glow: '#bff4ff' },
    { seconds: 1.85, boostSeconds: 1.0, label: 'ORANGE', spark: '#ffa033', glow: '#ffe2a8' },
    { seconds: 3.1, boostSeconds: 1.65, label: 'VIOLET', spark: '#c77dff', glow: '#f2d9ff' },
  ],
  /** How far the kart body slides out of line at a full drift, in radians. */
  maxYaw: 0.52,
  /** The hop that starts a drift, in world units. */
  hopHeight: 95,
  hopSeconds: 0.28,
};

/** Track furniture a kart can run over. */
export const PICKUPS = {
  /** A boost chevron pad: how wide it is in offset units and how long the thrust lasts. */
  padHalfWidth: 0.3,
  padBoostSeconds: 1.1,
  /** An item crate: its catch radius, how high it floats and how long before it respawns. */
  crateHalfWidth: 0.26,
  crateFloat: 150,
  crateRespawnSeconds: 5,
  /** A dropped slick: catch radius and lifetime. */
  slickHalfWidth: 0.22,
  slickSeconds: 22,
};

/** Race rules: the field, the grid and the clock. */
export const RACE = {
  laps: 3,
  /** The player plus five rivals. */
  kartCount: 6,
  /** Starting grid: two karts per row, this far apart across and back down the road. */
  gridOffset: 0.42,
  gridRowSegments: 7,
  /** Seconds of "3 — 2 — 1 — GO" before the lights go out. */
  countdownSeconds: 3.4,
  /** Championship points for finishing 1st through 6th. */
  points: [10, 8, 6, 4, 2, 1],
  /** Seconds the results screen waits before it accepts a key. */
  resultsHoldSeconds: 0.6,
};

/** Rival behaviour: how sharp the field is and how hard it keeps the race close. */
export const RIVALS = {
  /** Fraction of the player's top speed the AI is tuned around. */
  baseSpeedFraction: 0.965,
  /** How far ahead, in segments, a rival reads the corner it is entering. */
  lookAheadSegments: 24,
  /** How strongly a rival steers back to its chosen racing line. */
  lineCorrection: 2.4,
  /** Rubber band: a rival this far behind gains, this far ahead eases off. */
  catchUpGain: 0.11,
  fallBackGain: 0.07,
  /** Seconds a rival waits, on average, before spending the item it is holding. */
  itemDelaySeconds: 1.6,
  /** Chance per crate that a rival bothers to line one up. */
  crateAppetite: 0.82,
};
