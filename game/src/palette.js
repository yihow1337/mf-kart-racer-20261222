// Colour. Two things live here: a handful of helpers for mixing hex colours at runtime (the haze
// fade, lighting a kart's flank, pulsing a neon barrier), and the three circuit themes — every
// colour of sky, sea, asphalt, rumble strip, barrier and roadside prop that makes Sunlit Coast
// Highway, Neon Cyber Speedway and Sunset Canyon Rally read as three different places.

/** "#rrggbb" split into its three channels. */
export function hexToRgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

/** Three channels back to "#rrggbb". */
export function rgbToHex(r, g, b) {
  const channel = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/** `a` blended toward `b`; t = 0 is all `a`, t = 1 is all `b`. */
export function mixColors(a, b, t) {
  const first = hexToRgb(a);
  const second = hexToRgb(b);
  return rgbToHex(
    first.r + (second.r - first.r) * t,
    first.g + (second.g - first.g) * t,
    first.b + (second.b - first.b) * t,
  );
}

/** `hex` brightened (amount > 0) or darkened (amount < 0) — the shading on a kart's panels. */
export function shadeColor(hex, amount) {
  return mixColors(hex, amount >= 0 ? '#ffffff' : '#000000', Math.abs(amount));
}

/** `hex` as a CSS rgba() string with the given alpha. */
export function withAlpha(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * The three circuit themes. `backdrop` names the parallax band scenery.js paints behind the road
 * (a shimmering sea, a neon skyline, layered mesas) and `props` lists the roadside objects it
 * scatters along the verges.
 */
export const THEMES = {
  coast: {
    id: 'coast',
    skyTop: '#0e6fd0',
    skyMid: '#49b4ef',
    skyLow: '#bfe9ff',
    sunColor: '#fff6c8',
    sunGlow: '#ffd978',
    sunX: 0.68,
    sunHeight: 0.3,
    haze: '#cfeeff',
    cloud: '#ffffff',
    cloudAlpha: 0.72,
    backdrop: 'sea',
    backdropFar: '#1f7fc0',
    backdropNear: '#2ea8dd',
    groundLight: '#52b84a',
    groundDark: '#3f9c3b',
    vergeLight: '#f2dfa4',
    vergeDark: '#e3cb8c',
    roadLight: '#4f5668',
    roadDark: '#464c5d',
    rumbleLight: '#f5f7fb',
    rumbleDark: '#e03c4a',
    laneColor: '#f7f3e3',
    barrierLight: '#fdfdfd',
    barrierDark: '#1f6fb8',
    barrierGlow: '#9fd8ff',
    boostColor: '#ffb33c',
    boostGlow: '#fff0bd',
    props: ['palm', 'buoy', 'stand', 'sign'],
  },
  neon: {
    id: 'neon',
    skyTop: '#06021a',
    skyMid: '#1b0a3f',
    skyLow: '#49146b',
    sunColor: '#ff5ec4',
    sunGlow: '#7b2bd4',
    sunX: 0.5,
    sunHeight: 0.2,
    haze: '#2a0d52',
    cloud: '#6a2aa8',
    cloudAlpha: 0.34,
    backdrop: 'city',
    backdropFar: '#120733',
    backdropNear: '#1e0b47',
    groundLight: '#190b36',
    groundDark: '#140829',
    vergeLight: '#2b1156',
    vergeDark: '#1f0b40',
    roadLight: '#211b33',
    roadDark: '#1a1529',
    rumbleLight: '#28e8ff',
    rumbleDark: '#ff2fa0',
    laneColor: '#8df4ff',
    barrierLight: '#33f2ff',
    barrierDark: '#15123a',
    barrierGlow: '#b6f8ff',
    boostColor: '#ff3ea5',
    boostGlow: '#ffd5f0',
    props: ['pylon', 'hologram', 'arch', 'sign'],
  },
  canyon: {
    id: 'canyon',
    skyTop: '#2c1b63',
    skyMid: '#ef5a52',
    skyLow: '#ffc55e',
    sunColor: '#fff0b0',
    sunGlow: '#ff8a3c',
    sunX: 0.42,
    sunHeight: 0.14,
    haze: '#ffb574',
    cloud: '#ff9f7a',
    cloudAlpha: 0.55,
    backdrop: 'mesa',
    backdropFar: '#8a4a63',
    backdropNear: '#b35a4e',
    groundLight: '#c77a42',
    groundDark: '#b06636',
    vergeLight: '#e8ab62',
    vergeDark: '#d1924f',
    roadLight: '#9a6440',
    roadDark: '#8a5736',
    rumbleLight: '#fff1d2',
    rumbleDark: '#c4472c',
    laneColor: '#ffe7b8',
    barrierLight: '#f0c088',
    barrierDark: '#7a4226',
    barrierGlow: '#ffd79a',
    boostColor: '#45e0a8',
    boostGlow: '#d4fff0',
    props: ['cactus', 'rock', 'arch', 'stand'],
  },
};

/** The HUD's own colours, shared by hud.js, minimap.js and screens.js. */
export const UI = {
  ink: '#ffffff',
  inkDim: 'rgba(255, 255, 255, 0.68)',
  panel: 'rgba(8, 12, 26, 0.62)',
  panelEdge: 'rgba(255, 255, 255, 0.28)',
  accent: '#ffcf4a',
  accentDeep: '#ff7a1a',
  cool: '#4ad8ff',
  good: '#5cf2a8',
  bad: '#ff5470',
  shadow: 'rgba(0, 0, 0, 0.55)',
};
