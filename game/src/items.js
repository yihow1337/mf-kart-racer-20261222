// The five pickups and what they do. Everything here is original to SOLARA KART GP: the Hex Bolt
// hunts the kart in front, the Boost Cell is raw thrust, the Aegis Ring eats one hit, the Slick Pod
// is left behind as a trap, and the Static Pulse punishes everyone ahead of you at once.
//
// The roulette is the comeback mechanic: `rollItemForPlace` weights the crate by where you sit in
// the field, so the leader draws traps and shields and last place draws thrust and the Pulse.

import { PICKUPS } from './config.js';
import { clamp, shortestLoopDelta } from './mathx.js';
import { randomWeighted } from './rng.js';
import { spinOutKart, startBoost } from './kartPhysics.js';

/** Every pickup, by id: what it is called, how it reads on the HUD and how long it lasts. */
export const ITEMS = {
  boostCell: {
    id: 'boostCell',
    name: 'BOOST CELL',
    hint: 'Instant thrust',
    color: '#2fd0ff',
    glow: '#c9f6ff',
    boostSeconds: 1.45,
  },
  hexBolt: {
    id: 'hexBolt',
    name: 'HEX BOLT',
    hint: 'Homes on the kart ahead',
    color: '#ff8a1e',
    glow: '#ffe3ab',
    count: 1,
  },
  tripleHex: {
    id: 'tripleHex',
    name: 'TRIPLE HEX',
    hint: 'Three bolts, fired one by one',
    color: '#ff5a2e',
    glow: '#ffd2a8',
    count: 3,
  },
  aegisRing: {
    id: 'aegisRing',
    name: 'AEGIS RING',
    hint: 'Blocks the next hit',
    color: '#4bf2a2',
    glow: '#d6ffe9',
    shieldSeconds: 9,
  },
  slickPod: {
    id: 'slickPod',
    name: 'SLICK POD',
    hint: 'Dropped behind you',
    color: '#b45cff',
    glow: '#eed4ff',
  },
  staticPulse: {
    id: 'staticPulse',
    name: 'STATIC PULSE',
    hint: 'Slows every kart ahead',
    color: '#ffe94a',
    glow: '#fffbd1',
    slowSeconds: 3.6,
  },
};

/** How fast a bolt closes on its target, as a multiple of the firing kart's speed. */
const BOLT_SPEED_GAIN = 1.5;
const BOLT_MIN_SPEED = 9000;
const BOLT_LIFE_SECONDS = 7;
const BOLT_HIT_RANGE = 460;

/**
 * The crate's draw for a kart in `place` of `fieldSize`. The front of the field gets defensive and
 * disruptive items; the back gets what it needs to close a gap.
 */
export function rollItemForPlace(random, place, fieldSize) {
  const back = (place - 1) / Math.max(1, fieldSize - 1);
  return randomWeighted(random, [
    { weight: 10 + back * 26, value: 'boostCell' },
    { weight: 26 - back * 12, value: 'hexBolt' },
    { weight: 1 + back * 24, value: 'tripleHex' },
    { weight: 14 + Math.abs(0.5 - back) * 10, value: 'aegisRing' },
    { weight: 20 - back * 13, value: 'slickPod' },
    { weight: back > 0.45 ? 4 + back * 16 : 0, value: 'staticPulse' },
  ]);
}

/** The projectiles and traps currently on the track. */
export function createItemField() {
  return { bolts: [], slicks: [], flashes: [] };
}

/** Hand `kart` a pickup, with its charges. */
export function giveItemToKart(kart, itemId) {
  kart.item = itemId;
  kart.itemCount = ITEMS[itemId].count ?? 1;
  kart.itemRouletteTimer = 0.55;
}

/** The kart a bolt from `kart` should hunt: the next one up the road, if it is within reach. */
function nextKartAhead(kart, karts, track) {
  let best = null;
  let bestGap = Infinity;
  for (const other of karts) {
    if (other === kart) continue;
    const gap = shortestLoopDelta(kart.z, other.z, track.totalLength);
    if (gap > 120 && gap < bestGap) {
      bestGap = gap;
      best = other;
    }
  }
  return bestGap < track.totalLength * 0.35 ? best : null;
}

/**
 * Spend the item `kart` is holding. Returns the id used, or null when it had nothing — race.js
 * turns that into a sound and a burst of particles.
 */
export function fireHeldItem(kart, karts, track, field) {
  const itemId = kart.item;
  if (!itemId || kart.spinTimer > 0) return null;
  const item = ITEMS[itemId];
  if (itemId === 'boostCell') {
    startBoost(kart, item.boostSeconds, 'item');
  } else if (itemId === 'aegisRing') {
    kart.shieldTimer = item.shieldSeconds;
  } else if (itemId === 'slickPod') {
    field.slicks.push({
      z: kart.z - 900,
      offset: kart.offset,
      life: PICKUPS.slickSeconds,
      owner: kart,
      spin: 0,
    });
  } else if (itemId === 'staticPulse') {
    for (const other of karts) {
      if (other === kart || other.place >= kart.place) continue;
      other.slowTimer = Math.max(other.slowTimer, item.slowSeconds);
      if (other.shieldTimer > 0) other.shieldTimer = 0;
      else other.boostTimer = 0;
    }
    field.flashes.push({ life: 0.6, kind: 'pulse' });
  } else if (itemId === 'hexBolt' || itemId === 'tripleHex') {
    const target = nextKartAhead(kart, karts, track);
    field.bolts.push({
      z: kart.z + 420,
      offset: kart.offset,
      speed: Math.max(BOLT_MIN_SPEED, kart.speed * BOLT_SPEED_GAIN),
      owner: kart,
      target,
      life: BOLT_LIFE_SECONDS,
      spin: 0,
    });
  }
  kart.itemCount -= 1;
  if (kart.itemCount <= 0) kart.item = null;
  return itemId;
}

/**
 * Move every bolt, let it chase its target, and spin whatever it reaches. Returns the karts hit so
 * the caller can shake the camera and bang the drum.
 */
export function updateBolts(field, karts, track, dt) {
  const hits = [];
  for (let index = field.bolts.length - 1; index >= 0; index -= 1) {
    const bolt = field.bolts[index];
    bolt.life -= dt;
    bolt.spin += dt * 14;
    bolt.z += bolt.speed * dt;
    if (bolt.target && !bolt.target.finished) {
      const lateral = clamp(bolt.target.offset - bolt.offset, -1.9, 1.9);
      bolt.offset += clamp(lateral, -1, 1) * 2.6 * dt;
    }
    let struck = null;
    for (const kart of karts) {
      if (kart === bolt.owner) continue;
      const gap = shortestLoopDelta(bolt.z, kart.z, track.totalLength);
      if (Math.abs(gap) < BOLT_HIT_RANGE && Math.abs(kart.offset - bolt.offset) < 0.42) {
        struck = kart;
        break;
      }
    }
    if (struck) {
      const spun = spinOutKart(struck);
      hits.push({ kart: struck, blocked: !spun, z: bolt.z, offset: bolt.offset });
      field.bolts.splice(index, 1);
    } else if (bolt.life <= 0) {
      field.bolts.splice(index, 1);
    }
  }
  return hits;
}

/** Age the dropped slicks and spin out anyone who drives through one. */
export function updateSlicks(field, karts, track, dt) {
  const hits = [];
  for (let index = field.slicks.length - 1; index >= 0; index -= 1) {
    const slick = field.slicks[index];
    slick.life -= dt;
    slick.spin += dt * 1.6;
    if (slick.life <= 0) {
      field.slicks.splice(index, 1);
      continue;
    }
    for (const kart of karts) {
      if (kart.spinTimer > 0 || kart.airborne) continue;
      const gap = shortestLoopDelta(slick.z, kart.z, track.totalLength);
      if (Math.abs(gap) < 320 && Math.abs(kart.offset - slick.offset) < PICKUPS.slickHalfWidth + 0.14) {
        const spun = spinOutKart(kart);
        hits.push({ kart, blocked: !spun, z: slick.z, offset: slick.offset });
        field.slicks.splice(index, 1);
        break;
      }
    }
  }
  return hits;
}

/** Fade the screen flashes a Static Pulse leaves behind. */
export function updateItemFlashes(field, dt) {
  for (let index = field.flashes.length - 1; index >= 0; index -= 1) {
    field.flashes[index].life -= dt;
    if (field.flashes[index].life <= 0) field.flashes.splice(index, 1);
  }
}
