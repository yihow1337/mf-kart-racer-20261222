// The race itself: the starting grid, the lights, the lap counter, the live order, the pickups a
// kart drives over, kart-to-kart contact, and the finish. It owns the karts and the item field, and
// every frame it returns a list of events (a crate taken, a bolt landing, a lap set, a kart home)
// that main.js turns into particles and sound. Nothing in this file draws anything.

import { PHYSICS, PICKUPS, RACE, RIVALS, ROAD } from './config.js';
import { clamp, shortestLoopDelta, wrapIndex } from './mathx.js';
import { createSeededRandom } from './rng.js';
import { findKartById, KART_ROSTER } from './karts.js';
import { buildTrack, resetTrackPickups, segmentAt } from './trackBuilder.js';
import {
  createKart,
  kartSpeedCeiling,
  launchKartOffRamp,
  spinOutKart,
  startBoost,
  updateKartPhysics,
} from './kartPhysics.js';
import {
  createItemField,
  fireHeldItem,
  giveItemToKart,
  rollItemForPlace,
  updateBolts,
  updateItemFlashes,
  updateSlicks,
} from './items.js';
import { driveRival, updateRubberBand } from './rivalDrivers.js';

/** How long a perfectly timed launch holds the throttle before the lights go out. */
const LAUNCH_WINDOW = [0.12, 0.62];
/** Reward for nailing it, and the penalty for revving far too early. */
const LAUNCH_BOOST_SECONDS = 1.15;
const BOG_SECONDS = 1.1;

/**
 * Line the field up: two karts per row, the player in the fourth slot, every kart a little way
 * behind the start line so the first crossing is the end of lap one.
 */
function assembleStartingGrid(playerKartId, playerGridSlot) {
  const player = findKartById(playerKartId);
  const rivals = KART_ROSTER.filter((kart) => kart.id !== player.id);
  const karts = [];
  let rivalIndex = 0;
  for (let slot = 0; slot < RACE.kartCount; slot += 1) {
    const definition = slot === playerGridSlot ? player : rivals[rivalIndex++];
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    karts.push(
      createKart(definition, {
        isPlayer: slot === playerGridSlot,
        gridIndex: slot,
        z: -(row + 1) * RACE.gridRowSegments * ROAD.segmentLength,
        offset: side * RACE.gridOffset,
      }),
    );
  }
  return karts;
}

/** A race ready to start: the track built, the grid formed, the lights still red. */
export function createRace({ circuitId, playerKartId, seed = 1, laps = RACE.laps, circuit }) {
  const track = buildTrack(circuit, seed);
  track.laps = laps;
  resetTrackPickups(track);
  const karts = assembleStartingGrid(playerKartId, 3);
  const race = {
    track,
    circuit,
    karts,
    playerKart: karts.find((kart) => kart.isPlayer),
    field: createItemField(),
    random: createSeededRandom(seed * 7919 + 13),
    state: 'countdown',
    countdown: RACE.countdownSeconds,
    elapsed: 0,
    laps,
    finishOrder: [],
    launchHeldSeconds: 0,
    launchResult: 'none',
    lastLapMessage: null,
    screenShake: 0,
  };
  updateRacePositions(race);
  return race;
}

/** Sort the field: karts already home keep their finishing order, the rest go by distance covered. */
export function updateRacePositions(race) {
  const order = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishSeconds - b.finishSeconds;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.z - a.z;
  });
  for (let index = 0; index < order.length; index += 1) order[index].place = index + 1;
  race.order = order;
  return order;
}

/** The lap a kart is on, 1-based and never past the last. */
export function lapNumberOf(race, kart) {
  const laps = Math.max(0, Math.floor(kart.z / race.track.totalLength));
  return clamp(laps + 1, 1, race.laps);
}

/** Put crates back on the road once their timer runs out. */
function updateCrateRespawns(track, dt) {
  for (const crate of track.crates) {
    if (crate.active) continue;
    crate.respawnTimer -= dt;
    if (crate.respawnTimer <= 0) crate.active = true;
  }
}

/** Crates, boost chevrons and launch ramps this kart just drove over. */
function collectTrackFurniture(race, kart, previousZ, events) {
  const track = race.track;
  for (const crate of track.crates) {
    if (!crate.active || kart.item) continue;
    const crateZ = crate.segment * ROAD.segmentLength;
    const gap = shortestLoopDelta(kart.z, crateZ, track.totalLength);
    if (Math.abs(gap) < 300 && Math.abs(kart.offset - crate.offset) < PICKUPS.crateHalfWidth + 0.16) {
      crate.active = false;
      crate.respawnTimer = PICKUPS.crateRespawnSeconds;
      giveItemToKart(kart, rollItemForPlace(race.random, kart.place, race.karts.length));
      events.push({ type: 'crate', kart, offset: crate.offset, z: crateZ });
    }
  }
  for (const pad of track.boostPads) {
    const padZ = pad.segment * ROAD.segmentLength;
    const gap = shortestLoopDelta(kart.z, padZ, track.totalLength);
    if (Math.abs(gap) < 260 && Math.abs(kart.offset - pad.offset) < PICKUPS.padHalfWidth + 0.1 && !kart.airborne) {
      startBoost(kart, PICKUPS.padBoostSeconds, 'pad');
      events.push({ type: 'pad', kart, offset: pad.offset, z: padZ });
    }
  }
  for (const ramp of track.ramps) {
    const rampZ = ramp.segment * ROAD.segmentLength;
    const gap = shortestLoopDelta(kart.z, rampZ, track.totalLength);
    if (Math.abs(gap) < 300 && !kart.airborne && kart.speed > PHYSICS.topSpeed * 0.3) {
      launchKartOffRamp(kart, ramp.lift);
      events.push({ type: 'launch', kart });
    }
  }
}

/** Door-to-door contact: the heavier kart shoves, both lose a little speed. */
function resolveKartContact(race, events) {
  const karts = race.karts;
  for (let i = 0; i < karts.length; i += 1) {
    for (let j = i + 1; j < karts.length; j += 1) {
      const a = karts[i];
      const b = karts[j];
      if (a.airborne !== b.airborne) continue;
      const gap = shortestLoopDelta(a.z, b.z, race.track.totalLength);
      const side = b.offset - a.offset;
      if (Math.abs(gap) > 430 || Math.abs(side) > 0.38) continue;
      const push = Math.sign(side || (a.gridIndex < b.gridIndex ? 1 : -1));
      const massA = a.definition.stats.weight;
      const massB = b.definition.stats.weight;
      const total = massA + massB;
      a.offset -= push * PHYSICS.bumpPush * (massB / total) * 0.1;
      b.offset += push * PHYSICS.bumpPush * (massA / total) * 0.1;
      a.speed *= 1 - PHYSICS.bumpSpeedLoss * (massB / total);
      b.speed *= 1 - PHYSICS.bumpSpeedLoss * (massA / total);
      events.push({ type: 'bump', kart: a.isPlayer ? a : b, other: a.isPlayer ? b : a });
    }
  }
}

/** Record a lap, and send a kart home once it has done them all. */
function registerLapCrossing(race, kart, events) {
  const lapSeconds = race.elapsed - kart.lapStartSeconds;
  kart.lapStartSeconds = race.elapsed;
  // Only a plausible lap counts: the roll-out from the grid, and any back-and-forth across the line,
  // are far shorter than a real lap and must not become a best time.
  if (lapSeconds > 6) {
    kart.lapTimes.push(lapSeconds);
    kart.bestLapSeconds = Math.min(kart.bestLapSeconds, lapSeconds);
  }
  const lapsDone = Math.floor(kart.z / race.track.totalLength);
  if (lapsDone >= race.laps) {
    kart.finished = true;
    kart.finishSeconds = race.elapsed;
    race.finishOrder.push(kart);
    events.push({ type: 'finish', kart, place: race.finishOrder.length });
  } else {
    events.push({ type: 'lap', kart, lap: lapsDone + 1, seconds: lapSeconds });
  }
}

/** The player's controls during the lights, which is where a launch is won or lost. */
function resolveStandingStart(race, controls, dt, events) {
  race.countdown -= dt;
  if (controls.throttle > 0) race.launchHeldSeconds += dt;
  else race.launchHeldSeconds = 0;
  const previousLight = Math.ceil((race.countdown + dt) / (RACE.countdownSeconds / 4));
  const light = Math.ceil(race.countdown / (RACE.countdownSeconds / 4));
  if (light !== previousLight && light > 0) events.push({ type: 'light', light });
  if (race.countdown > 0) return;
  race.state = 'racing';
  race.countdown = 0;
  race.elapsed = 0;
  for (const kart of race.karts) kart.lapStartSeconds = 0;
  const held = race.launchHeldSeconds;
  if (held >= LAUNCH_WINDOW[0] && held <= LAUNCH_WINDOW[1]) {
    startBoost(race.playerKart, LAUNCH_BOOST_SECONDS, 'launch');
    race.launchResult = 'perfect';
    events.push({ type: 'launchBoost', kart: race.playerKart });
  } else if (held > LAUNCH_WINDOW[1] * 2.2) {
    race.playerKart.spinTimer = 0;
    race.playerKart.speed = 0;
    race.playerKart.slowTimer = BOG_SECONDS;
    race.launchResult = 'bogged';
    events.push({ type: 'bogged', kart: race.playerKart });
  } else {
    race.launchResult = 'clean';
  }
  events.push({ type: 'go' });
}

/**
 * Advance the whole race by `dt` seconds. `playerControls` is whatever input.js (or a screenshot
 * autopilot) produced. Returns this frame's events.
 */
export function updateRace(race, playerControls, dt) {
  const events = [];
  const track = race.track;
  if (race.state === 'countdown') {
    resolveStandingStart(race, playerControls, dt, events);
  }
  const racing = race.state !== 'countdown';
  if (racing) race.elapsed += dt;

  updateCrateRespawns(track, dt);
  race.screenShake = Math.max(0, race.screenShake - dt * 2.6);

  for (const kart of race.karts) {
    const controls = kart.isPlayer
      ? (racing ? playerControls : { ...playerControls, throttle: 0, brake: 0, steer: 0, drift: false })
      : driveRival(kart, track, race, dt);
    if (!kart.isPlayer && racing) updateRubberBand(kart, race.playerKart, track, dt);
    if (!racing) {
      // On the grid the engines rev but nobody moves.
      kart.wobblePhase += dt * 9;
      continue;
    }
    const previousZ = kart.z;
    const frame = updateKartPhysics(kart, controls, track, dt);
    if (kart.itemRouletteTimer > 0) kart.itemRouletteTimer = Math.max(0, kart.itemRouletteTimer - dt);
    if (controls.useItem && kart.item) {
      const used = fireHeldItem(kart, race.karts, track, race.field);
      if (used) events.push({ type: 'itemUsed', kart, itemId: used });
    }
    if (frame.hitWall) {
      events.push({ type: 'wall', kart });
      if (kart.isPlayer) race.screenShake = Math.max(race.screenShake, 0.5);
    }
    if (frame.driftStarted) events.push({ type: 'driftStart', kart });
    if (frame.driftTierUp >= 0) events.push({ type: 'driftTier', kart, tier: frame.driftTierUp });
    if (frame.driftBoostTier >= 0) events.push({ type: 'driftBoost', kart, tier: frame.driftBoostTier });
    if (frame.landed) events.push({ type: 'land', kart });
    if (frame.enteredDirt) events.push({ type: 'dirt', kart });
    if (!kart.finished && frame.crossedLine) registerLapCrossing(race, kart, events);
    collectTrackFurniture(race, kart, previousZ, events);
  }

  if (racing) {
    resolveKartContact(race, events);
    for (const hit of updateBolts(race.field, race.karts, track, dt)) {
      events.push({ type: hit.blocked ? 'blocked' : 'spin', kart: hit.kart, cause: 'bolt' });
      if (hit.kart.isPlayer && !hit.blocked) race.screenShake = 1;
    }
    for (const hit of updateSlicks(race.field, race.karts, track, dt)) {
      events.push({ type: hit.blocked ? 'blocked' : 'spin', kart: hit.kart, cause: 'slick' });
      if (hit.kart.isPlayer && !hit.blocked) race.screenShake = 0.8;
    }
    updateItemFlashes(race.field, dt);
    updateRacePositions(race);
  }

  if (race.state === 'racing' && race.playerKart.finished) {
    race.state = 'finished';
    events.push({ type: 'raceOver' });
  }
  return events;
}

/** The finishing table the results screen shows: place, kart, total time, best lap and points. */
export function buildResultsTable(race) {
  const order = updateRacePositions(race);
  return order.map((kart, index) => ({
    place: index + 1,
    kart,
    name: kart.definition.name,
    driver: kart.definition.driver,
    totalSeconds: kart.finished ? kart.finishSeconds : null,
    bestLapSeconds: Number.isFinite(kart.bestLapSeconds) ? kart.bestLapSeconds : null,
    points: RACE.points[index] ?? 0,
    isPlayer: kart.isPlayer,
  }));
}

/** Gap in seconds between a kart and the one ahead, estimated from speed — shown on the HUD. */
export function gapToKartAhead(race, kart) {
  const ahead = race.order?.[kart.place - 2];
  if (!ahead) return null;
  const metres = ahead.z - kart.z;
  const speed = Math.max(kartSpeedCeiling(kart) * 0.5, kart.speed, 1);
  return metres / speed;
}

/** The segment the player is on — handy for the camera and the painters. */
export function playerSegmentOf(race) {
  return segmentAt(race.track, race.playerKart.z);
}

/** Drop every kart onto the grid again for a rematch on the same circuit. */
export function restartRace(race) {
  const fresh = createRace({
    circuit: race.circuit,
    circuitId: race.circuit.id,
    playerKartId: race.playerKart.definition.id,
    seed: Math.floor(race.random() * 100000) + 1,
    laps: race.laps,
  });
  return fresh;
}

/** Index of the segment `distance` world units ahead of a kart, for AI and camera look-ahead. */
export function segmentIndexAhead(race, kart, distance) {
  return wrapIndex(Math.floor((kart.z + distance) / ROAD.segmentLength), race.track.segmentCount);
}
