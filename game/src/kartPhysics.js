// How a kart moves. One function — `updateKartPhysics` — advances any kart, the player's and a
// rival's alike, from a set of controls, so the AI cannot cheat the handling model.
//
// The model, in order: spin-outs take control away, the engine chases a speed ceiling, the dirt
// drags, steering is scaled by speed and grip, the corner throws you out while the camber pulls you
// in, a held drift trades steering for charge, barriers scrub speed, and ramps put you in the air.
// Every state change a painter or the mixer needs to react to comes back in the returned events.

import { DRIFT, PHYSICS, ROAD } from './config.js';
import { clamp, damp, lerp, progress } from './mathx.js';
import { bankLiftAt, roadHeightAt, segmentAt, shortcutAt } from './trackBuilder.js';

/** Gravity on an airborne kart, in world units per second squared. */
const GRAVITY = 9200;

/** A fresh kart on the grid. `definition` is a KART_ROSTER entry. */
export function createKart(definition, { isPlayer = false, gridIndex = 0, z = 0, offset = 0 } = {}) {
  return {
    definition,
    isPlayer,
    gridIndex,
    z,
    offset,
    speed: 0,
    steer: 0,
    yaw: 0,
    lean: 0,
    bodyRoll: 0,
    driftActive: false,
    driftDirection: 0,
    driftCharge: 0,
    driftTier: -1,
    hopTimer: 0,
    airHeight: 0,
    airVelocity: 0,
    airborne: false,
    boostTimer: 0,
    boostKind: 'none',
    spinTimer: 0,
    shieldTimer: 0,
    slowTimer: 0,
    offRoad: false,
    onShortcut: null,
    shortcutClaimed: false,
    item: null,
    itemCount: 0,
    itemRouletteTimer: 0,
    lap: 0,
    place: gridIndex + 1,
    lapTimes: [],
    bestLapSeconds: Infinity,
    lapStartSeconds: 0,
    finished: false,
    finishSeconds: 0,
    aiTargetOffset: offset,
    aiItemTimer: 0,
    /** Rubber-band multiplier on the speed ceiling; rivalDrivers.js owns it, the player's stays 1. */
    speedScale: 1,
    wobblePhase: gridIndex * 1.7,
  };
}

/** Top speed this kart can reach right now, with its stats, a boost and any slow effect applied. */
export function kartSpeedCeiling(kart) {
  const stat = kart.definition.stats.speed * (kart.speedScale ?? 1);
  const ceiling = (kart.boostTimer > 0 ? PHYSICS.boostSpeed : PHYSICS.topSpeed) * stat;
  return kart.slowTimer > 0 ? ceiling * 0.68 : ceiling;
}

/** Give this kart a boost of `seconds`; a longer boost already running is never shortened. */
export function startBoost(kart, seconds, kind = 'pad') {
  kart.boostTimer = Math.max(kart.boostTimer, seconds);
  kart.boostKind = kind;
}

/** Spin this kart out, unless its Aegis Ring eats the hit (which it then spends). */
export function spinOutKart(kart) {
  if (kart.shieldTimer > 0) {
    kart.shieldTimer = 0;
    return false;
  }
  if (kart.spinTimer > 0) return false;
  kart.spinTimer = PHYSICS.spinSeconds;
  kart.speed *= PHYSICS.spinSpeedKept;
  kart.driftActive = false;
  kart.driftCharge = 0;
  kart.driftTier = -1;
  kart.boostTimer = 0;
  return true;
}

/** Which spark tier the current drift charge has earned (-1 for none yet). */
export function driftTierOf(charge) {
  let tier = -1;
  for (let index = 0; index < DRIFT.tiers.length; index += 1) {
    if (charge >= DRIFT.tiers[index].seconds) tier = index;
  }
  return tier;
}

/** Fraction 0..1 toward the next spark tier, for the HUD's charge bar. */
export function driftChargeFraction(charge) {
  const tier = driftTierOf(charge);
  const from = tier < 0 ? 0 : DRIFT.tiers[tier].seconds;
  const to = DRIFT.tiers[Math.min(tier + 1, DRIFT.tiers.length - 1)].seconds;
  return tier >= DRIFT.tiers.length - 1 ? 1 : progress(from, to, charge);
}

/** The lateral push a corner applies, before grip: positive curve (a right-hander) throws you left. */
function centrifugalPush(segment, speedFraction, grip) {
  return -segment.curve * PHYSICS.centrifugal * speedFraction * speedFraction / grip;
}

/** The pull of the camber: a banked corner tips a kart down the slope, toward the inside. */
function camberPull(segment, speedFraction) {
  return segment.bank * PHYSICS.bankPull * lerp(0.45, 1, speedFraction);
}

/** Begin a drift in the direction the kart is already turning, with its hop. */
function beginDrift(kart, steerInput, events) {
  kart.driftActive = true;
  kart.driftDirection = Math.sign(steerInput);
  kart.driftCharge = 0;
  kart.driftTier = -1;
  kart.hopTimer = DRIFT.hopSeconds;
  events.driftStarted = true;
}

/** End the drift and pay out the boost its charge earned. */
function releaseDrift(kart, events) {
  const tier = driftTierOf(kart.driftCharge);
  if (tier >= 0) {
    startBoost(kart, DRIFT.tiers[tier].boostSeconds, 'drift');
    events.driftBoostTier = tier;
  }
  kart.driftActive = false;
  kart.driftDirection = 0;
  kart.driftCharge = 0;
  kart.driftTier = -1;
}

/**
 * Advance one kart by `dt` seconds under `controls`
 * ({ throttle, brake, steer, drift }), and report what happened.
 */
export function updateKartPhysics(kart, controls, track, dt) {
  const events = {
    hitWall: false,
    driftStarted: false,
    driftBoostTier: -1,
    driftTierUp: -1,
    landed: false,
    tookOff: false,
    crossedLine: false,
    enteredDirt: false,
  };
  if (kart.finished) controls = { throttle: 0.55, brake: 0, steer: 0, drift: false };

  const segment = segmentAt(track, kart.z);
  const speedFraction = clamp(kart.speed / PHYSICS.topSpeed, 0, 1.6);
  const stats = kart.definition.stats;
  const spinning = kart.spinTimer > 0;

  // --- timers -------------------------------------------------------------------------------
  kart.boostTimer = Math.max(0, kart.boostTimer - dt);
  kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  kart.slowTimer = Math.max(0, kart.slowTimer - dt);
  kart.hopTimer = Math.max(0, kart.hopTimer - dt);
  if (spinning) kart.spinTimer = Math.max(0, kart.spinTimer - dt);
  if (kart.boostTimer === 0 && kart.boostKind !== 'none') kart.boostKind = 'none';

  // --- surface ------------------------------------------------------------------------------
  const shortcut = shortcutAt(segment, kart.offset);
  const roadEdge = 1 + ROAD.shoulderWidth * 0.18;
  const wasOffRoad = kart.offRoad;
  kart.onShortcut = shortcut;
  kart.offRoad = !shortcut && !kart.airborne && Math.abs(kart.offset) > roadEdge;
  if (kart.offRoad && !wasOffRoad) events.enteredDirt = true;
  if (shortcut && !kart.shortcutClaimed) {
    kart.shortcutClaimed = true;
    startBoost(kart, shortcut.boostSeconds, 'shortcut');
  } else if (!shortcut && kart.shortcutClaimed && !segment.shortcut) {
    kart.shortcutClaimed = false;
  }

  // --- engine -------------------------------------------------------------------------------
  const ceiling = kartSpeedCeiling(kart);
  if (spinning) {
    kart.speed = damp(kart.speed, PHYSICS.topSpeed * 0.12, 3.4, dt);
  } else if (kart.boostTimer > 0) {
    kart.speed = damp(kart.speed, ceiling, PHYSICS.boostPower / 6200, dt);
  } else if (controls.brake > 0 && kart.speed > 0) {
    kart.speed = Math.max(-PHYSICS.reverseSpeed, kart.speed - PHYSICS.brakePower * controls.brake * dt);
  } else if (controls.throttle > 0) {
    const headroom = clamp(1 - kart.speed / ceiling, 0, 1);
    const drifting = kart.driftActive ? 0.86 : 1;
    kart.speed += PHYSICS.enginePower * stats.accel * controls.throttle * headroom * drifting * dt;
  } else {
    kart.speed = Math.max(0, kart.speed - PHYSICS.coastDrag * dt);
  }
  if (kart.offRoad) {
    const dirtCeiling = PHYSICS.offRoadSpeed * (kart.boostTimer > 0 ? 2.4 : 1);
    if (kart.speed > dirtCeiling) kart.speed = Math.max(dirtCeiling, kart.speed - PHYSICS.offRoadDrag * dt);
  }
  kart.speed = Math.min(kart.speed, ceiling * 1.02);

  // --- steering and drift -------------------------------------------------------------------
  const steerInput = spinning ? 0 : clamp(controls.steer, -1, 1);
  kart.steer = damp(kart.steer, steerInput, 11, dt);
  if (!spinning && !kart.driftActive && controls.drift && Math.abs(steerInput) > DRIFT.minSteer &&
      kart.speed > PHYSICS.topSpeed * DRIFT.minSpeedFraction) {
    beginDrift(kart, steerInput, events);
  }
  if (kart.driftActive) {
    const holding = controls.drift && kart.speed > PHYSICS.topSpeed * 0.3 && !spinning;
    if (!holding) {
      releaseDrift(kart, events);
    } else {
      const previousTier = kart.driftTier;
      kart.driftCharge += dt * lerp(0.7, 1.15, clamp(Math.abs(kart.steer), 0, 1));
      kart.driftTier = driftTierOf(kart.driftCharge);
      if (kart.driftTier > previousTier) events.driftTierUp = kart.driftTier;
    }
  }

  const grip = stats.grip * (kart.offRoad ? 0.62 : 1) * (kart.airborne ? 0.22 : 1);
  const steerAuthority = PHYSICS.steerRate * grip * lerp(0.35, 1, Math.min(1, speedFraction * 1.5));
  let lateral = kart.steer * steerAuthority;
  if (kart.driftActive) {
    // A drift bends the kart hard toward its chosen side and resists straightening out of it.
    const bias = kart.driftDirection * 0.55 + kart.steer * 0.45;
    lateral = bias * steerAuthority * DRIFT.driftSteerGain;
  }
  if (spinning) lateral = 0;
  kart.offset += lateral * dt;
  kart.offset += centrifugalPush(segment, speedFraction, stats.grip) * dt;
  kart.offset += camberPull(segment, speedFraction) * dt;

  // --- barriers -----------------------------------------------------------------------------
  const wallLimit = 1 + ROAD.shoulderWidth;
  if (Math.abs(kart.offset) > wallLimit) {
    kart.offset = Math.sign(kart.offset) * wallLimit;
    kart.speed *= PHYSICS.wallSpeedKept;
    kart.offset -= Math.sign(kart.offset) * PHYSICS.wallBounce * 0.12;
    if (kart.driftActive) releaseDrift(kart, events);
    events.hitWall = true;
  }

  // --- the air ------------------------------------------------------------------------------
  if (kart.airborne) {
    kart.airVelocity -= GRAVITY * dt;
    kart.airHeight += kart.airVelocity * dt;
    if (kart.airHeight <= 0) {
      kart.airHeight = 0;
      kart.airVelocity = 0;
      kart.airborne = false;
      events.landed = true;
    }
  }

  // --- pose ---------------------------------------------------------------------------------
  const yawTarget = kart.driftActive
    ? kart.driftDirection * DRIFT.maxYaw * lerp(0.6, 1, clamp(kart.driftCharge, 0, 1))
    : kart.steer * 0.2;
  kart.yaw = spinning ? kart.yaw + dt * 13 : damp(kart.yaw, yawTarget, 9, dt);
  kart.lean = damp(kart.lean, kart.steer * (kart.driftActive ? 0.7 : 0.35), 7, dt);
  kart.bodyRoll = damp(kart.bodyRoll, -segment.bank * 0.8, 5, dt);
  kart.wobblePhase += dt * (6 + speedFraction * 22);

  // --- distance -----------------------------------------------------------------------------
  const previousZ = kart.z;
  kart.z += kart.speed * dt;
  if (Math.floor(kart.z / track.totalLength) > Math.floor(previousZ / track.totalLength)) {
    events.crossedLine = true;
  }
  return events;
}

/** Launch a kart off a ramp. */
export function launchKartOffRamp(kart, lift) {
  kart.airborne = true;
  kart.airVelocity = lift * clamp(kart.speed / PHYSICS.topSpeed, 0.35, 1.2);
  kart.driftActive = false;
}

/** The world-space height of a kart's wheels, camber and air included. */
export function kartGroundHeight(track, kart) {
  const segment = segmentAt(track, kart.z);
  return roadHeightAt(track, kart.z) + bankLiftAt(segment, kart.offset) + kart.airHeight +
    (kart.hopTimer > 0 ? Math.sin((1 - kart.hopTimer / DRIFT.hopSeconds) * Math.PI) * DRIFT.hopHeight : 0);
}

/** The speed the HUD shows, in km/h (top speed reads about 215, a drift boost about 315). */
export function kartSpeedKmh(kart) {
  return Math.max(0, kart.speed) * PHYSICS.speedometerScale;
}
