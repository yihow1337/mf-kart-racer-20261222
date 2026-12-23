// The deterministic scenes behind ?shot=drift|boost|select|podium. Each one stages the real game —
// the real track, the real karts, the real HUD, the real particle system — at a chosen moment, with
// a fixed seed, so a headless browser captures the same frame every time it is asked.
//
// Nothing here draws: a scene arranges state and main.js renders it with the ordinary renderer. The
// staging spots are found by scanning the built track for a corner with the right character rather
// than by hard-coded segment numbers, so they survive a change to a circuit script.

import { ROAD } from './config.js';
import { clamp, wrapIndex } from './mathx.js';
import { CIRCUITS, findCircuitById } from './circuits.js';
import { KART_ROSTER } from './karts.js';
import { buildResultsTable, createRace, updateRace, updateRacePositions } from './race.js';
import { giveItemToKart } from './items.js';
import { parkCameraOnTrack, updateChaseCamera } from './camera.js';
import { roadHeightAt } from './trackBuilder.js';
import { clearParticles, spawnBoostTrail, spawnDriftSparks, spawnPickupRing, updateParticles } from './particles.js';
import { driveRival } from './rivalDrivers.js';

/** The scenes this module can stage, by query value. */
export const SHOT_SCENES = {
  drift: stageDriftShowcase,
  boost: stageNeonBoostShowcase,
  select: stageCircuitSelect,
  podium: stageFinishPodium,
};

/**
 * Find a corner worth photographing: strongly banked, with a boost chevron and a row of crates just
 * up the road, so one frame shows the camber, the chevrons and the crates at once. Returns the
 * segment index to put the player on.
 */
function findDramaticStagingSegment(track, { minBank = 0.2, lookAhead = 80 } = {}) {
  let best = { index: Math.floor(track.segmentCount * 0.1), score: -Infinity };
  for (let index = 0; index < track.segmentCount; index += 1) {
    const segment = track.segments[index];
    if (Math.abs(segment.bank) < minBank) continue;
    let padScore = 0;
    let crateScore = 0;
    for (let step = 10; step < lookAhead; step += 1) {
      const ahead = wrapIndex(index + step, track.segmentCount);
      if (track.padsBySegment.has(ahead)) padScore += (lookAhead - step) / lookAhead;
      if (track.cratesBySegment.has(ahead)) crateScore += (lookAhead - step) / lookAhead;
    }
    const score = Math.abs(segment.curve) * 0.5 + Math.abs(segment.bank) * 6 + padScore * 3 + crateScore * 4;
    if (score > best.score) best = { index, score };
  }
  return best.index;
}

/** A segment on a long straight with chevrons on it — where a boost looks fastest. */
function findFastStraightSegment(track) {
  let best = { index: 0, score: -Infinity };
  for (const pad of track.boostPads) {
    const segment = track.segments[wrapIndex(pad.segment, track.segmentCount)];
    let flat = 0;
    for (let step = -20; step < 60; step += 1) {
      flat += 1 - Math.min(1, Math.abs(track.segments[wrapIndex(pad.segment + step, track.segmentCount)].curve) / 4);
    }
    if (flat > best.score) best = { index: wrapIndex(pad.segment - 26, track.segmentCount), score: flat };
  }
  return best.index;
}

/** Put a kart at a point on the ring, on a given lap, at a given speed. */
function placeKart(kart, track, segmentIndex, offset, speedFraction, lap = 1) {
  kart.z = lap * track.totalLength + segmentIndex * ROAD.segmentLength;
  kart.offset = offset;
  kart.speed = 12400 * speedFraction;
  kart.lap = lap;
  kart.airHeight = 0;
  kart.airborne = false;
  kart.spinTimer = 0;
}

/** Settle the chase camera on the player, then let the particle field build a real trail. */
function settleCameraAndEffects(game, { driftFrames = 0, boostFrames = 0, pullBack = 0, lift = 0 } = {}) {
  const race = game.race;
  clearParticles(game.particleField);
  for (let step = 0; step < 50; step += 1) updateChaseCamera(game.camera, race, 1 / 60);
  // A wider establishing framing for a cover: sit the camera further back and higher.
  if (pullBack > 0 || lift > 0) {
    game.camera.distance += pullBack;
    game.camera.height += lift;
    game.camera.z = race.playerKart.z - game.camera.distance;
    game.camera.y = roadHeightAt(race.track, game.camera.z) + game.camera.height;
  }
  for (let step = 0; step < Math.max(driftFrames, boostFrames); step += 1) {
    if (step < driftFrames) spawnDriftSparks(game.particleField, race.playerKart, 1 / 60);
    if (step < boostFrames) spawnBoostTrail(game.particleField, race.playerKart);
    for (const kart of race.karts) {
      if (kart !== race.playerKart && kart.boostTimer > 0) spawnBoostTrail(game.particleField, kart);
    }
    updateParticles(game.particleField, 1 / 60);
  }
  updateRacePositions(race);
}

/** Give the player believable lap times so the timing panels are not empty. */
function fillLapHistory(kart, race, lapSeconds) {
  kart.lapTimes = lapSeconds.slice();
  kart.bestLapSeconds = Math.min(...lapSeconds);
  kart.lapStartSeconds = race.elapsed - 14.62;
}

/**
 * The cover: mid-drift through the banked hairpin on Sunlit Coast Highway, violet sparks flying,
 * lapped traffic ahead, a chevron and a crate row up the road, leading the race.
 */
function stageDriftShowcase(game, seed) {
  const circuit = findCircuitById('coast');
  game.selection = { circuitIndex: 0, kartIndex: 0 };
  game.race = createRace({ circuit, circuitId: circuit.id, playerKartId: 'comet', seed, laps: 3 });
  const race = game.race;
  const track = race.track;
  race.state = 'racing';
  race.countdown = 0;
  race.elapsed = 62.4;
  const apex = findDramaticStagingSegment(track, { minBank: 0.3 });
  const player = race.playerKart;
  // The player leads on the final lap; the karts up the road are a lap down, being lapped. Keeping
  // the player a whole lap ahead in distance makes it P1 while still filling the road with traffic.
  placeKart(player, track, apex, -0.5, 1.02, 2);
  player.driftActive = true;
  player.driftDirection = 1;
  player.driftCharge = 3.3;
  player.driftTier = 2;
  player.steer = 0.95;
  player.yaw = 0.5;
  player.lean = 0.72;
  player.bodyRoll = -0.32;
  giveItemToKart(player, 'hexBolt');
  player.itemRouletteTimer = 0;
  fillLapHistory(player, race, [16.83, 15.91]);

  // Four lapped rivals strung out up the road, a fifth drifting just off the player's shoulder.
  const traffic = [
    { seg: 14, offset: -0.62, tier: -1, drift: true },
    { seg: 23, offset: 0.5, tier: 0, drift: true },
    { seg: 31, offset: -0.18, tier: -1, drift: false },
    { seg: 44, offset: 0.4, tier: -1, drift: false },
  ];
  const rivals = race.karts.filter((kart) => !kart.isPlayer);
  traffic.forEach((spot, order) => {
    const kart = rivals[order];
    placeKart(kart, track, apex + spot.seg, spot.offset, 0.9 - order * 0.015, 1);
    kart.steer = spot.offset < 0 ? 0.45 : -0.2;
    kart.yaw = spot.drift ? 0.3 : spot.offset < 0 ? 0.14 : -0.08;
    kart.driftActive = spot.drift;
    kart.driftDirection = 1;
    kart.driftCharge = spot.tier >= 0 ? 1.1 : 0.3;
    kart.driftTier = spot.tier;
  });
  // A fifth rival racing wheel-to-wheel just up the inside, boost lit — the overtake in progress that
  // makes the cover read as a race, not a parade.
  const shoulder = rivals[4];
  placeKart(shoulder, track, apex + 9, -0.32, 0.99, 2);
  shoulder.yaw = 0.3;
  shoulder.steer = 0.55;
  shoulder.driftActive = true;
  shoulder.driftDirection = 1;
  shoulder.driftCharge = 1.9;
  shoulder.driftTier = 1;
  shoulder.boostTimer = 0.5;
  shoulder.boostKind = 'drift';
  // Guarantee an item crate reads on the road ahead, whatever the circuit scatter did.
  track.crates.push({ segment: wrapIndex(apex + 6, track.segmentCount), offset: 0.26, active: true, respawnTimer: 0, spin: 0.6 });
  for (const kart of race.karts) kart.lapStartSeconds = race.elapsed - 14.6;
  updateRacePositions(race);
  settleCameraAndEffects(game, { driftFrames: 8, pullBack: 150, lift: 70 });
  spawnPickupRing(game.particleField, player.z + 320, player.offset, track.theme.boostGlow);
  game.screen = 'race';
  game.hintSeconds = 0;
  game.banner = null;
  game.elapsed = 62.4;
}

/**
 * Neon Cyber Speedway at full turbo: boost burning, speed lines up, two rivals being swallowed on
 * the run to the chevrons.
 */
function stageNeonBoostShowcase(game, seed) {
  const circuit = findCircuitById('neon');
  game.selection = { circuitIndex: 1, kartIndex: 1 };
  game.race = createRace({ circuit, circuitId: circuit.id, playerKartId: 'aqua', seed, laps: 3 });
  const race = game.race;
  const track = race.track;
  race.state = 'racing';
  race.countdown = 0;
  race.elapsed = 41.8;
  const straight = findFastStraightSegment(track);
  const player = race.playerKart;
  placeKart(player, track, straight, 0.1, 1.42, 1);
  player.boostTimer = 1.3;
  player.boostKind = 'drift';
  player.steer = 0.1;
  player.yaw = 0.06;
  giveItemToKart(player, 'tripleHex');
  player.itemCount = 3;
  player.itemRouletteTimer = 0;
  fillLapHistory(player, race, [15.44]);

  const ahead = [{ seg: 16, offset: -0.52 }, { seg: 27, offset: 0.46 }, { seg: 44, offset: -0.2 }];
  ahead.forEach((spot, order) => {
    const kart = race.karts[order === 0 ? 0 : order + 1];
    if (!kart || kart.isPlayer) return;
    placeKart(kart, track, straight + spot.seg, spot.offset, 0.95 - order * 0.02, 1);
    kart.yaw = 0.1 * (order % 2 === 0 ? 1 : -1);
    kart.shieldTimer = order === 1 ? 6 : 0;
  });
  const behind = race.karts.filter((kart) => !kart.isPlayer && kart.z < player.z);
  behind.forEach((kart, order) => {
    placeKart(kart, track, straight - 10 - order * 9, 0.6 - order * 0.6, 0.93, 1);
  });
  for (const kart of race.karts) kart.lapStartSeconds = race.elapsed - 12.2;
  updateRacePositions(race);
  settleCameraAndEffects(game, { boostFrames: 30, driftFrames: 6 });
  game.camera.rush = 1;
  game.screen = 'race';
  game.hintSeconds = 0;
  game.banner = { text: 'TURBO', subtitle: 'DRIFT BOOST CHAINED', color: '#ffcf4a', seconds: 2, pulse: 1.08 };
  game.elapsed = 41.8;
}

/** The title and select screen, over a live render of Sunset Canyon. */
function stageCircuitSelect(game, seed) {
  game.screen = 'select';
  game.selection = { circuitIndex: 2, kartIndex: 2 };
  const track = game.previews[CIRCUITS[2].id];
  game.camera.previewZ = findDramaticStagingSegment(track, { minBank: 0.25 }) * ROAD.segmentLength - 9000;
  parkCameraOnTrack(game.camera, track, game.camera.previewZ, 260);
  game.elapsed = 7.3;
  void seed;
}

/**
 * The chequered flag: a whole race really is simulated, lap by lap, with every kart driven by the
 * rival brain, so the podium, the finishing times and the fastest lap on the results board are real
 * numbers the game produced. The player's kart is given a 6% edge for the photograph.
 */
function stageFinishPodium(game, seed) {
  const circuit = findCircuitById('coast');
  game.selection = { circuitIndex: 0, kartIndex: 0 };
  game.race = createRace({ circuit, circuitId: circuit.id, playerKartId: 'comet', seed, laps: 3 });
  const race = game.race;
  race.state = 'racing';
  race.countdown = 0;
  race.elapsed = 0;
  for (const kart of race.karts) {
    kart.lapStartSeconds = 0;
    kart.speed = 2000;
  }
  race.playerKart.speedScale = 1.06;
  const step = 1 / 45;
  for (let frame = 0; frame < 45 * 150 && !race.playerKart.finished; frame += 1) {
    const controls = driveRival(race.playerKart, race.track, race, step);
    updateRace(race, controls, step);
  }
  // Anyone still out on the track is credited with the time their remaining distance implies.
  for (const kart of race.karts) {
    if (kart.finished) continue;
    const remaining = Math.max(0, race.laps * race.track.totalLength - kart.z);
    kart.finished = true;
    kart.finishSeconds = race.elapsed + remaining / Math.max(kart.speed, 6000);
    if (!Number.isFinite(kart.bestLapSeconds)) kart.bestLapSeconds = kart.finishSeconds / race.laps;
    race.finishOrder.push(kart);
  }
  race.state = 'finished';
  updateRacePositions(race);
  game.resultsTable = buildResultsTable(race);
  // The results sit behind a dark scrim, so park the camera on a clean stretch of track for the
  // backdrop rather than chasing a kart that has run far past the finish line.
  clearParticles(game.particleField);
  parkCameraOnTrack(game.camera, race.track, race.track.totalLength * 0.32, 200);
  game.screen = 'results';
  game.screenSeconds = 2;
  game.elapsed = race.elapsed;
  game.banner = null;
}

/** Stage the named scene on `game`. Unknown names fall back to the cover. */
export function applyShotScene(game, name, seed, canvas) {
  const scene = SHOT_SCENES[name] ?? stageDriftShowcase;
  scene(game, clamp(seed, 1, 1e6), canvas);
  return name;
}
