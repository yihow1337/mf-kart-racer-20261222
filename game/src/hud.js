// The heads-up display: position, lap counter, item slot, drift charge, lap times, the running
// order and the speedometer. It is laid out against a 1280x720 design box and scaled to whatever
// canvas it is given, so it stays readable shrunk down to a thumbnail.

import { DRIFT, RACE } from './config.js';
import { clamp, lerp, padNumber } from './mathx.js';
import { UI, withAlpha } from './palette.js';
import { driftChargeFraction, kartSpeedKmh } from './kartPhysics.js';
import { ITEMS } from './items.js';
import { paintItemIcon } from './itemPainter.js';
import { lapNumberOf } from './race.js';

/** No web fonts: a stack of faces a desktop browser already has. */
export const DISPLAY_FONT = '"Trebuchet MS", Verdana, "DejaVu Sans", Arial, sans-serif';

/** Seconds as m:ss.hh, the way a timing screen shows a lap. */
export function formatLapTime(seconds) {
  if (seconds === null || !Number.isFinite(seconds)) return '--:--.--';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${padNumber(rest, 2)}.${padNumber((rest % 1) * 100, 2)}`;
}

/** 1 -> "1ST", 2 -> "2ND", and so on. */
export function ordinalOf(place) {
  const suffix = place === 1 ? 'ST' : place === 2 ? 'ND' : place === 3 ? 'RD' : 'TH';
  return `${place}${suffix}`;
}

/** A rounded translucent panel, the base of every HUD element. */
export function paintPanel(ctx, x, y, width, height, radius, { fill = UI.panel, edge = UI.panelEdge, lineWidth = 2 } = {}) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fill();
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

/** Text with a dark outline, so it survives a bright sky behind it. */
function paintLabel(ctx, text, x, y, size, { color = UI.ink, align = 'left', weight = 700, outline = 4 } = {}) {
  ctx.font = `${weight} ${size}px ${DISPLAY_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (outline > 0) {
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(4, 7, 14, 0.85)';
    ctx.lineWidth = outline;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** The big position badge: where you are, out of how many. */
function paintPositionBadge(ctx, s, kart, fieldSize) {
  const x = 22 * s;
  const y = 18 * s;
  paintPanel(ctx, x, y, 188 * s, 104 * s, 16 * s, { fill: 'rgba(8, 12, 26, 0.68)' });
  const place = kart.place;
  const color = place === 1 ? UI.accent : place <= 3 ? UI.cool : UI.ink;
  paintLabel(ctx, 'POSITION', x + 18 * s, y + 28 * s, 15 * s, { color: UI.inkDim, outline: 3 * s });
  paintLabel(ctx, ordinalOf(place), x + 16 * s, y + 86 * s, 54 * s, { color, weight: 800, outline: 5 * s });
  paintLabel(ctx, `/ ${fieldSize}`, x + 128 * s, y + 86 * s, 26 * s, { color: UI.inkDim, outline: 4 * s });
}

/** The lap counter, with the circuit's name over it and a FINAL LAP warning. */
function paintLapPanel(ctx, s, race) {
  const x = 22 * s;
  const y = 132 * s;
  const lap = lapNumberOf(race, race.playerKart);
  const finalLap = lap === race.laps;
  paintPanel(ctx, x, y, 188 * s, 76 * s, 14 * s, {
    fill: finalLap ? 'rgba(60, 10, 20, 0.72)' : 'rgba(8, 12, 26, 0.62)',
    edge: finalLap ? withAlpha(UI.bad, 0.8) : UI.panelEdge,
  });
  paintLabel(ctx, finalLap ? 'FINAL LAP' : 'LAP', x + 18 * s, y + 26 * s, 15 * s, {
    color: finalLap ? UI.bad : UI.inkDim,
    outline: 3 * s,
  });
  paintLabel(ctx, `${lap}`, x + 16 * s, y + 64 * s, 36 * s, { color: UI.ink, weight: 800, outline: 4 * s });
  paintLabel(ctx, `/ ${race.laps}`, x + 52 * s, y + 64 * s, 22 * s, { color: UI.inkDim, outline: 3 * s });
  paintLabel(ctx, race.circuit.name.split(' ').slice(-2).join(' '), x + 174 * s, y + 64 * s, 13 * s, {
    color: UI.inkDim, align: 'right', outline: 3 * s,
  });
}

/** The item slot, dead centre at the top, with the roulette spin while a crate is still settling. */
function paintItemSlot(ctx, s, kart, elapsed) {
  const size = 104 * s;
  const x = ctx.canvas.width / 2 - size / 2;
  const y = 16 * s;
  const held = kart.item;
  paintPanel(ctx, x, y, size, size, 16 * s, {
    fill: held ? withAlpha(ITEMS[held].color, 0.22) : 'rgba(8, 12, 26, 0.55)',
    edge: held ? withAlpha(ITEMS[held].glow, 0.95) : UI.panelEdge,
    lineWidth: 3 * s,
  });
  if (held) {
    const spinning = kart.itemRouletteTimer > 0;
    const shown = spinning
      ? Object.keys(ITEMS)[Math.floor(elapsed * 22) % Object.keys(ITEMS).length]
      : held;
    paintItemIcon(ctx, shown, x + size / 2, y + size * 0.46, size * 0.62, elapsed);
    if (!spinning) {
      paintLabel(ctx, ITEMS[held].name, x + size / 2, y + size - 10 * s, 13 * s, {
        align: 'center', color: UI.ink, outline: 3 * s,
      });
    }
    if (kart.itemCount > 1) {
      paintLabel(ctx, `x${kart.itemCount}`, x + size - 10 * s, y + 26 * s, 17 * s, {
        align: 'right', color: UI.accent, outline: 3 * s,
      });
    }
  } else {
    paintLabel(ctx, 'ITEM', x + size / 2, y + size * 0.56, 17 * s, { align: 'center', color: UI.inkDim, outline: 3 * s });
    paintLabel(ctx, 'HIT A CRATE', x + size / 2, y + size - 12 * s, 11 * s, { align: 'center', color: UI.inkDim, outline: 3 * s });
  }
}

/** The drift charge ladder, under the item slot: blue, orange, violet. */
function paintDriftChargeMeter(ctx, s, kart) {
  if (!kart.driftActive && kart.driftCharge <= 0) return;
  const width = 190 * s;
  const height = 16 * s;
  const x = ctx.canvas.width / 2 - width / 2;
  const y = 132 * s;
  paintPanel(ctx, x, y, width, height, height / 2, { fill: 'rgba(6, 9, 18, 0.6)', edge: null });
  const tier = kart.driftTier;
  const color = tier < 0 ? '#ffffff' : DRIFT.tiers[tier].spark;
  const fill = tier < 0 ? driftChargeFraction(kart.driftCharge) : 1;
  const segments = DRIFT.tiers.length;
  for (let index = 0; index < segments; index += 1) {
    const slotWidth = (width - 8 * s) / segments;
    const slotX = x + 4 * s + index * slotWidth;
    const lit = index <= tier;
    const partial = index === tier + 1 ? driftChargeFraction(kart.driftCharge) : 0;
    ctx.fillStyle = lit ? DRIFT.tiers[index].spark : withAlpha(DRIFT.tiers[index].spark, 0.18);
    ctx.beginPath();
    ctx.roundRect(slotX, y + 4 * s, slotWidth - 4 * s, height - 8 * s, (height - 8 * s) / 2);
    ctx.fill();
    if (partial > 0) {
      ctx.fillStyle = withAlpha(DRIFT.tiers[index].spark, 0.75);
      ctx.beginPath();
      ctx.roundRect(slotX, y + 4 * s, (slotWidth - 4 * s) * partial, height - 8 * s, (height - 8 * s) / 2);
      ctx.fill();
    }
  }
  paintLabel(ctx, tier >= 0 ? `${DRIFT.tiers[tier].label} BOOST READY` : 'DRIFT CHARGING', ctx.canvas.width / 2, y + height + 18 * s, 13 * s, {
    align: 'center', color, outline: 3 * s,
  });
  void fill;
}

/** The speedometer: a dial with a needle, a digital readout and a boost light. */
function paintSpeedometer(ctx, s, kart) {
  const radius = 72 * s;
  const cx = ctx.canvas.width - radius - 34 * s;
  const cy = ctx.canvas.height - radius - 30 * s;
  const kmh = kartSpeedKmh(kart);
  const sweepStart = Math.PI * 0.78;
  const sweepEnd = Math.PI * 2.22;
  const maxReading = 320;
  ctx.fillStyle = 'rgba(8, 12, 26, 0.68)';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = UI.panelEdge;
  ctx.lineWidth = 2 * s;
  ctx.stroke();
  // Ticks.
  for (let tick = 0; tick <= 8; tick += 1) {
    const angle = lerp(sweepStart, sweepEnd, tick / 8);
    const inner = radius * (tick % 2 === 0 ? 0.68 : 0.78);
    ctx.strokeStyle = tick >= 6 ? withAlpha(UI.bad, 0.9) : withAlpha('#ffffff', 0.6);
    ctx.lineWidth = (tick % 2 === 0 ? 3 : 2) * s;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    ctx.lineTo(cx + Math.cos(angle) * radius * 0.9, cy + Math.sin(angle) * radius * 0.9);
    ctx.stroke();
  }
  // The arc that fills with speed.
  const fraction = clamp(kmh / maxReading, 0, 1);
  ctx.strokeStyle = kart.boostTimer > 0 ? UI.accent : UI.cool;
  ctx.lineWidth = 7 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.84, sweepStart, lerp(sweepStart, sweepEnd, fraction));
  ctx.stroke();
  ctx.lineCap = 'butt';
  // Needle.
  const needle = lerp(sweepStart, sweepEnd, fraction);
  ctx.strokeStyle = '#ff5470';
  ctx.lineWidth = 3.5 * s;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(needle) * radius * 0.14, cy - Math.sin(needle) * radius * 0.14);
  ctx.lineTo(cx + Math.cos(needle) * radius * 0.7, cy + Math.sin(needle) * radius * 0.7);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.07, 0, Math.PI * 2);
  ctx.fill();
  paintLabel(ctx, String(Math.round(kmh)), cx, cy + radius * 0.46, 34 * s, {
    align: 'center', color: kart.boostTimer > 0 ? UI.accent : UI.ink, weight: 800, outline: 4 * s,
  });
  paintLabel(ctx, 'KM/H', cx, cy + radius * 0.72, 13 * s, { align: 'center', color: UI.inkDim, outline: 3 * s });
  if (kart.boostTimer > 0) {
    paintLabel(ctx, 'TURBO', cx, cy - radius * 0.42, 16 * s, { align: 'center', color: UI.accentDeep, outline: 4 * s });
  }
}

/** The running order, bottom left: place, number, team, and the gap to the kart ahead. */
function paintStandingsBoard(ctx, s, race) {
  const rows = race.order ?? race.karts;
  const width = 252 * s;
  const rowHeight = 26 * s;
  const height = rowHeight * rows.length + 30 * s;
  const x = 22 * s;
  const y = ctx.canvas.height - height - 22 * s;
  paintPanel(ctx, x, y, width, height, 12 * s, { fill: 'rgba(8, 12, 26, 0.6)' });
  paintLabel(ctx, 'RUNNING ORDER', x + 14 * s, y + 20 * s, 13 * s, { color: UI.inkDim, outline: 3 * s });
  rows.forEach((kart, index) => {
    const rowY = y + 30 * s + index * rowHeight;
    if (kart.isPlayer) {
      ctx.fillStyle = withAlpha(UI.accent, 0.18);
      ctx.beginPath();
      ctx.roundRect(x + 6 * s, rowY + 2 * s, width - 12 * s, rowHeight - 4 * s, 6 * s);
      ctx.fill();
    }
    paintLabel(ctx, `${index + 1}`, x + 20 * s, rowY + rowHeight * 0.72, 15 * s, {
      color: index === 0 ? UI.accent : UI.ink, align: 'center', outline: 3 * s,
    });
    ctx.fillStyle = kart.definition.body;
    ctx.beginPath();
    ctx.roundRect(x + 32 * s, rowY + 6 * s, 10 * s, rowHeight - 12 * s, 3 * s);
    ctx.fill();
    paintLabel(ctx, kart.definition.name, x + 50 * s, rowY + rowHeight * 0.72, 14 * s, {
      color: kart.isPlayer ? UI.accent : UI.ink, outline: 3 * s,
    });
    const lapText = kart.finished ? 'FIN' : `L${lapNumberOf(race, kart)}`;
    paintLabel(ctx, lapText, x + width - 14 * s, rowY + rowHeight * 0.72, 12 * s, {
      color: UI.inkDim, align: 'right', outline: 3 * s,
    });
  });
}

/** Lap times, under the item slot: this lap running, and the best so far. */
function paintLapTimePanel(ctx, s, race) {
  const kart = race.playerKart;
  const width = 196 * s;
  const x = ctx.canvas.width / 2 - width / 2;
  const y = ctx.canvas.height - 64 * s;
  paintPanel(ctx, x, y, width, 48 * s, 10 * s, { fill: 'rgba(8, 12, 26, 0.55)' });
  const current = Math.max(0, race.elapsed - kart.lapStartSeconds);
  paintLabel(ctx, 'THIS LAP', x + 12 * s, y + 18 * s, 11 * s, { color: UI.inkDim, outline: 3 * s });
  paintLabel(ctx, formatLapTime(current), x + 12 * s, y + 39 * s, 20 * s, { color: UI.ink, outline: 3 * s });
  paintLabel(ctx, 'BEST', x + width - 12 * s, y + 18 * s, 11 * s, { color: UI.inkDim, align: 'right', outline: 3 * s });
  paintLabel(ctx, formatLapTime(Number.isFinite(kart.bestLapSeconds) ? kart.bestLapSeconds : null),
    x + width - 12 * s, y + 39 * s, 16 * s, { color: UI.good, align: 'right', outline: 3 * s });
}

/** Big centre text: the countdown lights, GO, a perfect launch, a new best lap. */
export function paintCentreMessage(ctx, s, text, subtitle, color, scalePulse = 1) {
  const cx = ctx.canvas.width / 2;
  const cy = ctx.canvas.height * 0.4;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scalePulse, scalePulse);
  paintLabel(ctx, text, 0, 0, 92 * s, { align: 'center', color, weight: 800, outline: 9 * s });
  if (subtitle) paintLabel(ctx, subtitle, 0, 42 * s, 22 * s, { align: 'center', color: UI.ink, outline: 5 * s });
  ctx.restore();
}

/** The whole race HUD. */
export function paintRaceHud(ctx, view, race, elapsed, banner) {
  const s = view.scaleToDesign;
  const kart = race.playerKart;
  paintPositionBadge(ctx, s, kart, race.karts.length);
  paintLapPanel(ctx, s, race);
  paintItemSlot(ctx, s, kart, elapsed);
  paintDriftChargeMeter(ctx, s, kart);
  paintSpeedometer(ctx, s, kart);
  paintStandingsBoard(ctx, s, race);
  paintLapTimePanel(ctx, s, race);
  if (race.state === 'countdown') {
    const light = Math.ceil(race.countdown / (RACE.countdownSeconds / 4));
    const text = light <= 1 ? 'GO!' : String(light - 1);
    const pulse = 1 + 0.18 * Math.sin(race.countdown * 14);
    paintCentreMessage(ctx, s, text, light <= 1 ? 'THROTTLE NOW' : 'HOLD THROTTLE ON THE LAST LIGHT',
      light <= 1 ? UI.good : UI.accent, pulse);
  } else if (banner) {
    paintCentreMessage(ctx, s, banner.text, banner.subtitle, banner.color ?? UI.accent, banner.pulse ?? 1);
  }
  if (kart.offRoad) {
    paintLabel(ctx, 'OFF TRACK', ctx.canvas.width / 2, ctx.canvas.height * 0.62, 26 * s, {
      align: 'center', color: UI.bad, outline: 5 * s,
    });
  }
  const shortcut = kart.onShortcut;
  if (shortcut) {
    paintLabel(ctx, `${shortcut.label} — HOLD IT`, ctx.canvas.width / 2, ctx.canvas.height * 0.66, 22 * s, {
      align: 'center', color: UI.good, outline: 5 * s,
    });
  }
}

/** The one-line control reminder shown for the first few seconds of a race. */
export function paintControlHint(ctx, view, alpha) {
  if (alpha <= 0.01) return;
  const s = view.scaleToDesign;
  ctx.globalAlpha = alpha;
  const text = 'ARROWS STEER  ·  Z THROTTLE  ·  X BRAKE  ·  SHIFT DRIFT  ·  SPACE ITEM';
  const width = 640 * s;
  const x = ctx.canvas.width / 2 - width / 2;
  const y = ctx.canvas.height - 128 * s;
  paintPanel(ctx, x, y, width, 34 * s, 8 * s, { fill: 'rgba(6, 9, 18, 0.6)', edge: null });
  paintLabel(ctx, text, ctx.canvas.width / 2, y + 23 * s, 15 * s, { align: 'center', color: UI.ink, outline: 3 * s });
  ctx.globalAlpha = 1;
}
