// Deterministic pseudo-randomness. Every scatter of scenery, every item roulette spin and every
// rival's wobble draws from a seeded stream, so `?seed=` reproduces a race exactly and the
// screenshot scenes land on the same frame every time they are captured.

/** A fast 32-bit stream (mulberry32): the same seed always yields the same sequence of 0..1 floats. */
export function createSeededRandom(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A float in [low, high). */
export function randomRange(random, low, high) {
  return low + random() * (high - low);
}

/** An integer in [low, high]. */
export function randomInt(random, low, high) {
  return Math.floor(low + random() * (high - low + 1));
}

/** One member of `list`. */
export function randomPick(random, list) {
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

/** True with probability `chance` (0..1). */
export function randomChance(random, chance) {
  return random() < chance;
}

/**
 * One entry of `[{ weight, value }]`, drawn in proportion to the weights — how the item roulette in
 * items.js turns a kart's race position into the pickup it deserves.
 */
export function randomWeighted(random, entries) {
  let total = 0;
  for (const entry of entries) total += entry.weight;
  let roll = random() * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll <= 0) return entry.value;
  }
  return entries[entries.length - 1].value;
}
