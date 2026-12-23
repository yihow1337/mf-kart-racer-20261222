// The starting grid: six original karts, each with its own livery, driver and handling bias. Colour
// is the only thing a player can read at 200 km/h, so every kart gets a hue nothing else on screen
// uses, plus a racing number painted on its nose cone.
//
// `stats` are multipliers the physics applies: `speed` scales top speed, `accel` scales engine
// thrust, `grip` resists being thrown wide in a corner and `weight` decides who wins a door bump.

/** The six racers, player first. Each entry is pure data — kartPhysics.js reads it, never mutates it. */
export const KART_ROSTER = [
  {
    id: 'comet',
    name: 'SOLAR COMET',
    driver: 'Rae Solara',
    number: 7,
    body: '#ff7a1a',
    bodyDark: '#c24a06',
    trim: '#fff0cd',
    accent: '#ffd24a',
    helmet: '#ffffff',
    visor: '#2a3550',
    stats: { speed: 0.985, accel: 0.96, grip: 0.95, weight: 1 },
    blurb: 'Even-handed. Forgiving drift, no weak side.',
  },
  {
    id: 'aqua',
    name: 'AQUA DART',
    driver: 'Nilo Vance',
    number: 3,
    body: '#19c8ff',
    bodyDark: '#0a6e9c',
    trim: '#e8fbff',
    accent: '#8df4ff',
    helmet: '#0d4f72',
    visor: '#c9f4ff',
    stats: { speed: 1.07, accel: 0.84, grip: 0.88, weight: 0.95 },
    blurb: 'Highest top speed, slow out of a hairpin.',
  },
  {
    id: 'hex',
    name: 'VIOLET HEX',
    driver: 'Zuri Mox',
    number: 11,
    body: '#b057ff',
    bodyDark: '#6322a8',
    trim: '#f3e0ff',
    accent: '#ff8ae0',
    helmet: '#2d0f4a',
    visor: '#e4b7ff',
    stats: { speed: 0.96, accel: 0.98, grip: 1.12, weight: 0.98 },
    blurb: 'Glued to the camber. Holds the tightest line.',
  },
  {
    id: 'jolt',
    name: 'LIME JOLT',
    driver: 'Benn Quark',
    number: 24,
    body: '#8ef23a',
    bodyDark: '#4a8f12',
    trim: '#f2ffdc',
    accent: '#d9ff7a',
    helmet: '#1f3d08',
    visor: '#eaffc2',
    stats: { speed: 0.94, accel: 1.14, grip: 0.97, weight: 0.9 },
    blurb: 'Rockets off the line and out of every spin.',
  },
  {
    id: 'ember',
    name: 'CRIMSON EMBER',
    driver: 'Vex Marlow',
    number: 5,
    body: '#ff2f55',
    bodyDark: '#9c0b27',
    trim: '#ffe0e6',
    accent: '#ffb199',
    helmet: '#3a0510',
    visor: '#ffc9d2',
    stats: { speed: 1.01, accel: 0.9, grip: 0.9, weight: 1.22 },
    blurb: 'Heavy. Wins every door bump, hates the dirt.',
  },
  {
    id: 'citron',
    name: 'CITRON BOLT',
    driver: 'Ada Pell',
    number: 18,
    body: '#ffdc1f',
    bodyDark: '#c09000',
    trim: '#fffbe0',
    accent: '#fff39b',
    helmet: '#4a3a00',
    visor: '#fff6c2',
    stats: { speed: 0.99, accel: 1.05, grip: 1.02, weight: 0.82 },
    blurb: 'Feather-light: flicks between lines, bumps badly.',
  },
];

/** The kart with this id, falling back to the player's default. */
export function findKartById(id) {
  return KART_ROSTER.find((kart) => kart.id === id) ?? KART_ROSTER[0];
}

/** The five rivals that line up against the player's chosen kart, in grid order. */
export function rivalRosterFor(playerKartId) {
  return KART_ROSTER.filter((kart) => kart.id !== playerKartId);
}

/** A short rating bar (0..1) per stat, for the kart-select panel. */
export function statBarsFor(kart) {
  return [
    { label: 'SPEED', value: (kart.stats.speed - 0.9) / 0.22 },
    { label: 'ACCEL', value: (kart.stats.accel - 0.8) / 0.4 },
    { label: 'GRIP', value: (kart.stats.grip - 0.84) / 0.32 },
    { label: 'WEIGHT', value: (kart.stats.weight - 0.78) / 0.5 },
  ];
}
