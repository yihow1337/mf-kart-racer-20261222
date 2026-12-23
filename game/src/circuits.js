// The three circuits, written as a sequence of road pieces — the way a race engineer would note a
// lap. trackBuilder.js turns a script into segments; nothing here knows about pixels.
//
// A piece says how many segments long it is, how hard it curves (negative is left), how much it
// climbs or drops, and how far it is banked (positive leans into the corner). Features are placed at
// `at`, a fraction along the piece:
//   pads     — boost chevrons, at an offset across the road (-1 outside left .. +1 outside right)
//   crates   — a row of item crates, one per offset
//   shortcut — an alternative surface outside the asphalt that pays a boost for committing to it
//   ramp     — a launch ramp that throws a kart into the air
// Lines worth learning come from the bank and the pads disagreeing with the obvious line: the
// chevrons on Coast Highway's hairpin sit wide, so the fast way through is not the tightest.

const COAST_SHORTCUT = {
  halfWidth: 0.38,
  offset: -1.42,
  segments: 54,
  boostSeconds: 1.3,
  surface: '#e8cf92',
  label: 'SAND CUT',
};

const NEON_SHORTCUT = {
  halfWidth: 0.34,
  offset: 1.46,
  segments: 48,
  boostSeconds: 1.5,
  surface: '#2de0ff',
  label: 'DATA TUNNEL',
};

const CANYON_SHORTCUT = {
  halfWidth: 0.4,
  offset: -1.5,
  segments: 60,
  boostSeconds: 1.45,
  surface: '#d9a05e',
  label: 'DRY RIVERBED',
};

/** A piece of road with no curve. */
function straight(segments, features = {}) {
  return { segments, curve: 0, hill: 0, bank: 0, ...features };
}

/** A curve; `curve` is its strength, negative for left. */
function bend(segments, curve, features = {}) {
  return { segments, curve, hill: 0, bank: 0, ...features };
}

/** A curve with camber: `bank` lifts the outside edge, so the surface leans into the turn. */
function bankedBend(segments, curve, bank, features = {}) {
  return { segments, curve, hill: 0, bank, ...features };
}

/** A climb or a drop (`hill` in world units) on a straight. */
function roll(segments, hill, features = {}) {
  return { segments, curve: 0, hill, bank: 0, ...features };
}

/** A curve that climbs or drops at the same time — the hardest corners on every circuit. */
function rollingBend(segments, curve, hill, bank = 0, features = {}) {
  return { segments, curve, hill, bank, ...features };
}

/** A row of item crates spread evenly across the road. */
function crateRow(at, count = 5) {
  const offsets = [];
  for (let index = 0; index < count; index += 1) {
    offsets.push(count === 1 ? 0 : -0.72 + (1.44 * index) / (count - 1));
  }
  return { at, offsets };
}

/** Sunlit Coast Highway: wide, fast, sea on the left, one sand cut on the last hairpin. */
export const COAST_HIGHWAY = {
  id: 'coast',
  name: 'SUNLIT COAST HIGHWAY',
  subtitle: 'Wide, fast, forgiving — learn the lines here',
  theme: 'coast',
  difficulty: 1,
  recordSeconds: 71.4,
  script: [
    straight(58, { pads: [{ at: 0.62, offset: -0.34 }, { at: 0.62, offset: 0.34 }] }),
    bend(46, 2.2, { crates: [crateRow(0.45, 5)] }),
    roll(52, 1500),
    bankedBend(64, 4.2, 0.26, { pads: [{ at: 0.5, offset: 0.52 }] }),
    rollingBend(58, -3.4, -1700, 0.2),
    straight(40, { crates: [crateRow(0.5, 4)] }),
    bend(50, -5.4, { pads: [{ at: 0.4, offset: -0.46 }] }),
    roll(44, 1100),
    bankedBend(72, 6.6, 0.34, { pads: [{ at: 0.3, offset: 0.62 }, { at: 0.72, offset: 0.2 }] }),
    rollingBend(46, 1.8, -900),
    straight(74, { pads: [{ at: 0.3, offset: 0 }], crates: [crateRow(0.72, 5)] }),
    bend(54, -4.6, { pads: [{ at: 0.55, offset: -0.3 }] }),
    rollingBend(62, -2.4, 1400, 0.16),
    bankedBend(80, 8.4, 0.42, {
      shortcut: { at: 0.18, ...COAST_SHORTCUT },
      pads: [{ at: 0.6, offset: 0.7 }],
    }),
    roll(40, -1400, { crates: [crateRow(0.5, 3)] }),
    bend(52, -3.2),
    straight(58, { pads: [{ at: 0.5, offset: 0.28 }, { at: 0.5, offset: -0.28 }] }),
  ],
};

/** Neon Cyber Speedway: night, tight, heavily banked, a data tunnel that skips the chicane. */
export const NEON_SPEEDWAY = {
  id: 'neon',
  name: 'NEON CYBER SPEEDWAY',
  subtitle: 'Banked, narrow, lit like a circuit board',
  theme: 'neon',
  difficulty: 2,
  recordSeconds: 68.2,
  script: [
    straight(50, { pads: [{ at: 0.5, offset: -0.3 }, { at: 0.5, offset: 0.3 }] }),
    bankedBend(58, 5.6, 0.36, { crates: [crateRow(0.3, 5)] }),
    bend(34, -6.8),
    bend(34, 6.8, { pads: [{ at: 0.6, offset: 0.4 }] }),
    roll(46, 1800),
    bankedBend(70, -7.4, 0.44, { pads: [{ at: 0.35, offset: -0.6 }] }),
    rollingBend(52, 2.6, -1600),
    straight(46, { crates: [crateRow(0.5, 4)] }),
    bankedBend(64, 9.2, 0.5, {
      shortcut: { at: 0.22, ...NEON_SHORTCUT },
      pads: [{ at: 0.68, offset: 0.66 }],
    }),
    bend(40, -3.8, { pads: [{ at: 0.5, offset: -0.24 }] }),
    rollingBend(58, -5.2, 1300, 0.3),
    straight(62, { pads: [{ at: 0.28, offset: 0 }], crates: [crateRow(0.68, 5)] }),
    bend(36, 7.6),
    bend(36, -7.6, { pads: [{ at: 0.5, offset: -0.42 }] }),
    rollingBend(66, 4.4, -1500, 0.28),
    straight(52, { crates: [crateRow(0.4, 3)], pads: [{ at: 0.78, offset: 0.26 }, { at: 0.78, offset: -0.26 }] }),
  ],
};

/** Sunset Canyon Rally: blind crests, a jump over the gorge, and a dry riverbed for the brave. */
export const SUNSET_CANYON = {
  id: 'canyon',
  name: 'SUNSET CANYON RALLY',
  subtitle: 'Blind crests, a gorge jump, dust everywhere',
  theme: 'canyon',
  difficulty: 3,
  recordSeconds: 74.8,
  script: [
    straight(54, { pads: [{ at: 0.58, offset: -0.32 }, { at: 0.58, offset: 0.32 }] }),
    rollingBend(60, -4.4, 2200, 0.22, { crates: [crateRow(0.4, 5)] }),
    roll(38, -2400, { ramp: { at: 0.74, lift: 1500 } }),
    bend(56, 6.2, { pads: [{ at: 0.42, offset: 0.5 }] }),
    rollingBend(64, 3.0, 1800, 0.18),
    straight(42, { crates: [crateRow(0.5, 4)] }),
    bankedBend(78, -8.6, 0.46, {
      shortcut: { at: 0.2, ...CANYON_SHORTCUT },
      pads: [{ at: 0.64, offset: -0.68 }],
    }),
    roll(48, -1900),
    bend(44, 4.8, { pads: [{ at: 0.5, offset: 0.32 }] }),
    rollingBend(70, -2.6, 2600, 0.14, { crates: [crateRow(0.62, 5)] }),
    roll(44, -2800, { ramp: { at: 0.6, lift: 1750 } }),
    bankedBend(72, 7.2, 0.38, { pads: [{ at: 0.45, offset: 0.58 }] }),
    bend(40, -5.6),
    rollingBend(58, 2.2, -1100, 0.12, { crates: [crateRow(0.5, 3)] }),
    straight(66, { pads: [{ at: 0.34, offset: 0 }, { at: 0.72, offset: 0.3 }, { at: 0.72, offset: -0.3 }] }),
  ],
};

/** Every circuit, in the order the select screen shows them. */
export const CIRCUITS = [COAST_HIGHWAY, NEON_SPEEDWAY, SUNSET_CANYON];

/** The circuit with this id, falling back to the first. */
export function findCircuitById(id) {
  return CIRCUITS.find((circuit) => circuit.id === id) ?? CIRCUITS[0];
}
