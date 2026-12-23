// The five rivals. Each one produces the same control object the keyboard produces — throttle,
// brake, steer, drift, item — and hands it to updateKartPhysics, so a rival is held to exactly the
// handling model the player is. No rival is given speed it has not earned, except through the
// rubber band in `updateRubberBand`, which is deliberate and bounded.
//
// A rival reads the road a fixed distance ahead, picks a line that goes wide on entry and clips the
// apex, diverts a little for a crate or a boost chevron, flinches away from a trap, and drifts
// through anything sharp enough to be worth the charge.

import { DRIFT, PHYSICS, PICKUPS, RIVALS, ROAD } from './config.js';
import { clamp, damp, lerp, shortestLoopDelta, wrapIndex } from './mathx.js';
import { segmentAt } from './trackBuilder.js';

/** Average curve over the next `lookAheadSegments`, which is how a driver "sees" the corner. */
function curveAhead(track, fromIndex, segments) {
  let total = 0;
  for (let step = 0; step < segments; step += 1) {
    total += track.segments[wrapIndex(fromIndex + step, track.segmentCount)].curve;
  }
  return total / segments;
}

/**
 * The line a rival wants: wide on the way in, tight at the apex, and a personal bias so the five
 * of them do not drive nose to tail down the same stripe of asphalt.
 */
export function chooseRacingLineOffset(kart, track) {
  const index = segmentAt(track, kart.z).index;
  const entry = curveAhead(track, index, RIVALS.lookAheadSegments);
  const apex = curveAhead(track, index + RIVALS.lookAheadSegments, RIVALS.lookAheadSegments);
  const bias = Math.sin(kart.wobblePhase * 0.22 + kart.gridIndex) * 0.16;
  // Entry curve pushes the line out, apex curve pulls it in.
  const line = clamp(apex * 0.1 - entry * 0.035, -0.82, 0.82);
  return clamp(line + bias, -0.9, 0.9);
}

/** An item crate worth a small detour, or null. */
function crateWorthTaking(kart, track, random) {
  if (kart.item || random() > RIVALS.crateAppetite) return null;
  let best = null;
  let bestGap = Infinity;
  for (const crate of track.crates) {
    if (!crate.active) continue;
    const gap = shortestLoopDelta(kart.z, crate.segment * ROAD.segmentLength, track.totalLength);
    if (gap > 200 && gap < 9000 && gap < bestGap && Math.abs(crate.offset - kart.offset) < 1.1) {
      bestGap = gap;
      best = crate;
    }
  }
  return best;
}

/** A boost chevron close enough to be worth lining up, or null. */
function padWorthTaking(kart, track) {
  let best = null;
  let bestGap = Infinity;
  for (const pad of track.boostPads) {
    const gap = shortestLoopDelta(kart.z, pad.segment * ROAD.segmentLength, track.totalLength);
    if (gap > 150 && gap < 7000 && gap < bestGap && Math.abs(pad.offset - kart.offset) < 0.95) {
      bestGap = gap;
      best = pad;
    }
  }
  return best;
}

/** How far sideways a rival should jink to miss a trap or an incoming bolt. */
function hazardDodgeOffset(kart, field, track) {
  let dodge = 0;
  for (const slick of field.slicks) {
    const gap = shortestLoopDelta(kart.z, slick.z, track.totalLength);
    if (gap > 0 && gap < 5200 && Math.abs(slick.offset - kart.offset) < 0.5) {
      dodge += Math.sign(kart.offset - slick.offset || 1) * 0.6;
    }
  }
  for (const bolt of field.bolts) {
    if (bolt.owner === kart) continue;
    const gap = shortestLoopDelta(bolt.z, kart.z, track.totalLength);
    if (gap > 0 && gap < 6000 && Math.abs(bolt.offset - kart.offset) < 0.5) {
      dodge += Math.sign(kart.offset - bolt.offset || 1) * 0.45;
    }
  }
  return clamp(dodge, -0.9, 0.9);
}

/** Whether this rival should spend what it is holding right now. */
function shouldSpendItem(kart, karts, track, dt, random) {
  if (!kart.item) return false;
  kart.aiItemTimer -= dt;
  if (kart.aiItemTimer > 0) return false;
  kart.aiItemTimer = RIVALS.itemDelaySeconds * lerp(0.6, 1.6, random());
  if (kart.item === 'aegisRing') return random() < 0.5;
  if (kart.item === 'slickPod') return random() < 0.7;
  if (kart.item === 'boostCell') {
    // Spend thrust on a straight, where it is worth the most.
    return Math.abs(segmentAt(track, kart.z).curve) < 1.6;
  }
  if (kart.item === 'hexBolt' || kart.item === 'tripleHex') {
    for (const other of karts) {
      if (other === kart) continue;
      const gap = shortestLoopDelta(kart.z, other.z, track.totalLength);
      if (gap > 300 && gap < 26000) return true;
    }
    return false;
  }
  return true;
}

/**
 * One rival's controls for this frame. `race` supplies the field, the traps and the shared random
 * stream, so a replay with the same seed drives the same race.
 */
export function driveRival(kart, track, race, dt) {
  const random = race.random;
  const segment = segmentAt(track, kart.z);
  const speedFraction = clamp(kart.speed / PHYSICS.topSpeed, 0, 1.4);

  let target = chooseRacingLineOffset(kart, track);
  const crate = crateWorthTaking(kart, track, random);
  if (crate) target = damp(target, crate.offset, 3, dt) * 0.35 + crate.offset * 0.65;
  const pad = padWorthTaking(kart, track);
  if (pad && !crate) target = target * 0.4 + pad.offset * 0.6;
  const shortcut = track.shortcuts.find((cut) => {
    const gap = shortestLoopDelta(kart.z, cut.startSegment * ROAD.segmentLength, track.totalLength);
    return gap > 0 && gap < 6000;
  });
  // The bravest two rivals take the shortcut; the rest never find it.
  if (shortcut && kart.gridIndex % 3 === 0) target = shortcut.offset * 0.92;
  target += hazardDodgeOffset(kart, race.field, track);
  kart.aiTargetOffset = damp(kart.aiTargetOffset, clamp(target, -1.52, 1.52), 6, dt);

  const error = kart.aiTargetOffset - kart.offset;
  const steer = clamp(error * RIVALS.lineCorrection, -1, 1);
  const sharp = Math.abs(segment.curve) > 3.6 || Math.abs(curveAhead(track, segment.index, 12)) > 4.2;
  const drift = sharp && speedFraction > DRIFT.minSpeedFraction + 0.08 && Math.abs(steer) > DRIFT.minSteer + 0.1;
  const tooFast = Math.abs(segment.curve) > 7 && speedFraction > 0.95;

  return {
    throttle: race.state === 'racing' ? 1 : 0,
    brake: tooFast ? 0.35 : 0,
    steer,
    drift: drift && !kart.offRoad,
    useItem: shouldSpendItem(kart, race.karts, track, dt, random),
  };
}

/**
 * The rubber band, applied to a rival's speed ceiling only: a kart well behind the leader gains a
 * little, one well ahead of the player eases off. Bounded to ±12%, so the field still rewards a
 * clean lap instead of handing the race back.
 */
export function updateRubberBand(kart, player, track, dt) {
  const gap = shortestLoopDelta(kart.z, player.z, track.totalLength);
  const ahead = gap < 0;
  const distance = Math.min(Math.abs(gap) / (track.totalLength * 0.2), 1);
  const wanted = ahead
    ? 1 - distance * RIVALS.fallBackGain
    : 1 + distance * RIVALS.catchUpGain;
  kart.speedScale = damp(kart.speedScale, clamp(wanted, 0.9, 1.12), 1.4, dt);
}

/** Whether a rival is close enough behind the player to be worth a mirror glance on the HUD. */
export function isRivalBreathingDown(kart, player, track) {
  const gap = shortestLoopDelta(kart.z, player.z, track.totalLength);
  return gap < 0 && gap > -2600 && Math.abs(kart.offset - player.offset) < 0.7;
}

/** A rival's lateral size for the bump test, a touch generous so contact feels solid. */
export const RIVAL_BUMP_OFFSET = PICKUPS.crateHalfWidth + 0.14;
