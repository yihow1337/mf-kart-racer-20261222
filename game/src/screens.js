// The two screens that are not a race: the circuit-and-kart select that the game opens on, and the
// results board that follows the chequered flag. Both are painted over a live render of the chosen
// circuit (sceneRenderer draws the track first, these draw on top), so even the menu is the game.

import { RACE } from './config.js';
import { clamp, lerp } from './mathx.js';
import { UI, withAlpha } from './palette.js';
import { KART_ROSTER, statBarsFor } from './karts.js';
import { CIRCUITS } from './circuits.js';
import { DISPLAY_FONT, formatLapTime, ordinalOf, paintPanel } from './hud.js';
import { paintKartPortrait } from './kartPainter.js';
import { paintCircuitOutline } from './minimap.js';

/** Text helper shared by both screens. */
function paintText(ctx, text, x, y, size, { color = UI.ink, align = 'left', weight = 700, outline = 4, alpha = 1 } = {}) {
  ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${size}px ${DISPLAY_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (outline > 0) {
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(3, 6, 12, 0.88)';
    ctx.lineWidth = outline;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.globalAlpha = 1;
}

/** The game's wordmark, drawn as type with a hot gradient and a chequered underline. */
export function paintTitleBanner(ctx, s, elapsed, width) {
  const cx = width / 2;
  const bob = Math.sin(elapsed * 1.6) * 2 * s;
  const gradient = ctx.createLinearGradient(cx - 300 * s, 0, cx + 300 * s, 0);
  gradient.addColorStop(0, '#ffd24a');
  gradient.addColorStop(0.45, '#ff7a1a');
  gradient.addColorStop(0.75, '#ff3e8a');
  gradient.addColorStop(1, '#8a4bff');
  ctx.font = `800 ${62 * s}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(3, 6, 14, 0.9)';
  ctx.lineWidth = 12 * s;
  ctx.strokeText('SOLARA KART GP', cx, 74 * s + bob);
  ctx.fillStyle = gradient;
  ctx.fillText('SOLARA KART GP', cx, 74 * s + bob);
  // Chequered rule.
  const squares = 26;
  const ruleWidth = 420 * s;
  for (let index = 0; index < squares; index += 1) {
    ctx.fillStyle = index % 2 === 0 ? '#ffffff' : '#14161d';
    ctx.fillRect(cx - ruleWidth / 2 + (index * ruleWidth) / squares, 86 * s + bob, ruleWidth / squares, 6 * s);
  }
  paintText(ctx, 'SIX KARTS · THREE CIRCUITS · THREE LAPS', cx, 112 * s + bob, 17 * s, {
    align: 'center', color: UI.inkDim, outline: 4 * s,
  });
}

/** Difficulty shown as filled pips. */
function paintDifficultyPips(ctx, x, y, size, level) {
  for (let pip = 0; pip < 3; pip += 1) {
    ctx.fillStyle = pip < level ? UI.accent : 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(x + pip * size * 1.6, y, size * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The three circuit cards down the left. Returns their hit rectangles for the mouse. */
export function paintCircuitCards(ctx, s, selection, previews, elapsed) {
  const cardWidth = 332 * s;
  const cardHeight = 118 * s;
  const x = 34 * s;
  const top = 168 * s;
  paintText(ctx, 'CIRCUIT', x + 4 * s, top - 12 * s, 19 * s, { color: UI.cool, outline: 4 * s });
  const areas = [];
  CIRCUITS.forEach((circuit, index) => {
    const y = top + index * (cardHeight + 14 * s);
    const chosen = index === selection.circuitIndex;
    paintPanel(ctx, x, y, cardWidth, cardHeight, 14 * s, {
      fill: chosen ? withAlpha(UI.accent, 0.2) : 'rgba(8, 12, 26, 0.66)',
      edge: chosen ? UI.accent : UI.panelEdge,
      lineWidth: chosen ? 3 * s : 2 * s,
    });
    const preview = previews[circuit.id];
    if (preview) paintCircuitOutline(ctx, preview, x + 18 * s, y + 20 * s, 78 * s, preview.theme.rumbleLight);
    paintText(ctx, circuit.name, x + 112 * s, y + 36 * s, 19 * s, {
      color: chosen ? UI.accent : UI.ink, outline: 4 * s,
    });
    paintText(ctx, circuit.subtitle, x + 112 * s, y + 60 * s, 13 * s, { color: UI.inkDim, outline: 3 * s });
    paintText(ctx, `LAP RECORD ${formatLapTime(circuit.recordSeconds / 3)}`, x + 112 * s, y + 84 * s, 13 * s, {
      color: UI.good, outline: 3 * s,
    });
    paintText(ctx, 'DIFFICULTY', x + 112 * s, y + 104 * s, 11 * s, { color: UI.inkDim, outline: 3 * s });
    paintDifficultyPips(ctx, x + 196 * s, y + 100 * s, 9 * s, circuit.difficulty);
    if (chosen) {
      paintText(ctx, '▶', x + cardWidth - 22 * s, y + 70 * s, 22 * s, {
        color: UI.accent, align: 'center', outline: 4 * s,
        alpha: 0.6 + 0.4 * Math.sin(elapsed * 5),
      });
    }
    areas.push({ x, y, width: cardWidth, height: cardHeight, circuitIndex: index });
  });
  return areas;
}

/** The kart chooser on the right: a big portrait, the driver, the stat bars and the colour chips. */
export function paintKartChooser(ctx, s, selection, elapsed, width) {
  const panelWidth = 420 * s;
  const x = width - panelWidth - 34 * s;
  const y = 168 * s;
  const panelHeight = 376 * s;
  const kart = KART_ROSTER[selection.kartIndex];
  paintText(ctx, 'KART', x + 4 * s, y - 12 * s, 19 * s, { color: UI.cool, outline: 4 * s });
  paintPanel(ctx, x, y, panelWidth, panelHeight, 16 * s, {
    fill: withAlpha(kart.body, 0.16), edge: withAlpha(kart.accent, 0.9), lineWidth: 3 * s,
  });
  paintKartPortrait(ctx, kart, x + panelWidth * 0.3, y + 168 * s, 196 * s, elapsed);
  paintText(ctx, kart.name, x + panelWidth * 0.3, y + 204 * s, 24 * s, {
    align: 'center', color: kart.accent, outline: 5 * s,
  });
  paintText(ctx, `#${kart.number} · ${kart.driver}`, x + panelWidth * 0.3, y + 228 * s, 14 * s, {
    align: 'center', color: UI.inkDim, outline: 3 * s,
  });
  // Stat bars.
  const bars = statBarsFor(kart);
  bars.forEach((bar, index) => {
    const barY = y + 58 * s + index * 34 * s;
    const barX = x + panelWidth * 0.56;
    const barWidth = panelWidth * 0.38;
    paintText(ctx, bar.label, barX, barY - 6 * s, 12 * s, { color: UI.inkDim, outline: 3 * s });
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barWidth, 11 * s, 5 * s);
    ctx.fill();
    ctx.fillStyle = kart.accent;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barWidth * clamp(bar.value, 0.08, 1), 11 * s, 5 * s);
    ctx.fill();
  });
  paintText(ctx, kart.blurb, x + 20 * s, y + 262 * s, 14 * s, { color: UI.ink, outline: 3 * s });
  // Colour chips for the six karts.
  const areas = [];
  KART_ROSTER.forEach((entry, index) => {
    const chip = 52 * s;
    const chipX = x + 20 * s + index * (chip + 10 * s);
    const chipY = y + panelHeight - 74 * s;
    const chosen = index === selection.kartIndex;
    ctx.fillStyle = entry.body;
    ctx.beginPath();
    ctx.roundRect(chipX, chipY, chip, chip, 10 * s);
    ctx.fill();
    ctx.strokeStyle = chosen ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = chosen ? 4 * s : 2 * s;
    ctx.stroke();
    paintText(ctx, String(entry.number), chipX + chip / 2, chipY + chip * 0.66, 20 * s, {
      align: 'center', color: '#12151d', outline: 0,
    });
    areas.push({ x: chipX, y: chipY, width: chip, height: chip, kartIndex: index });
  });
  return areas;
}

/** A button with a key hint; returns its rectangle so the caller can hit-test the mouse. */
export function paintButton(ctx, s, label, hint, cx, cy, width, height, { accent = UI.accent, hot = false } = {}) {
  const x = cx - width / 2;
  const y = cy - height / 2;
  paintPanel(ctx, x, y, width, height, height / 2, {
    fill: hot ? withAlpha(accent, 0.34) : 'rgba(8, 12, 26, 0.74)',
    edge: accent,
    lineWidth: hot ? 3.5 * s : 2.5 * s,
  });
  paintText(ctx, label, cx, cy + height * 0.1, height * 0.42, { align: 'center', color: UI.ink, outline: 4 * s });
  if (hint) {
    paintText(ctx, hint, cx, cy + height * 0.46, height * 0.26, {
      align: 'center', color: accent, outline: 3 * s,
    });
  }
  return { x, y, width, height };
}

/** The whole select screen, drawn over the live track preview. */
export function paintSelectScreen(ctx, canvas, selection, previews, elapsed, pointer) {
  const s = canvas.width / 1280;
  paintTitleBanner(ctx, s, elapsed, canvas.width);
  const circuitAreas = paintCircuitCards(ctx, s, selection, previews, elapsed);
  const kartAreas = paintKartChooser(ctx, s, selection, elapsed, canvas.width);
  // The item line-up, so the pickups read before the first race.
  const strip = 'HEX BOLT · BOOST CELL · AEGIS RING · SLICK POD · STATIC PULSE';
  paintText(ctx, strip, canvas.width / 2, canvas.height - 96 * s, 15 * s, {
    align: 'center', color: UI.cool, outline: 4 * s,
  });
  const start = paintButton(ctx, s, 'START RACE', 'ENTER', canvas.width / 2, canvas.height - 50 * s, 300 * s, 58 * s, {
    hot: pointer ? pointer.overStart : false,
  });
  paintText(ctx, 'ARROWS / CLICK TO CHOOSE  ·  Z THROTTLE  ·  SHIFT DRIFT  ·  SPACE ITEM  ·  M MUTE',
    canvas.width / 2, canvas.height - 14 * s, 13 * s, { align: 'center', color: UI.inkDim, outline: 3 * s });
  return { circuitAreas, kartAreas, start };
}

/** The podium: first, second and third on their blocks under a chequered banner. */
function paintPodium(ctx, s, results, elapsed, width, baseY) {
  const blocks = [
    { place: 2, x: -165, height: 86 },
    { place: 1, x: 0, height: 124 },
    { place: 3, x: 165, height: 62 },
  ];
  for (const block of blocks) {
    const entry = results[block.place - 1];
    if (!entry) continue;
    const x = width / 2 + block.x * s;
    const blockWidth = 142 * s;
    const blockHeight = block.height * s;
    paintPanel(ctx, x - blockWidth / 2, baseY - blockHeight, blockWidth, blockHeight, 8 * s, {
      fill: block.place === 1 ? withAlpha(UI.accent, 0.3) : 'rgba(10, 14, 28, 0.75)',
      edge: block.place === 1 ? UI.accent : UI.panelEdge,
      lineWidth: 2.5 * s,
    });
    paintText(ctx, ordinalOf(block.place), x, baseY - blockHeight / 2 + 12 * s, 34 * s, {
      align: 'center', color: block.place === 1 ? UI.accent : UI.ink, weight: 800, outline: 5 * s,
    });
    paintKartPortrait(ctx, entry.kart.definition, x, baseY - blockHeight - 8 * s, 104 * s, elapsed, {
      spin: Math.sin(elapsed * 1.2 + block.place) * 0.12,
    });
    paintText(ctx, entry.name, x, baseY - blockHeight - 82 * s, 13 * s, {
      align: 'center', color: entry.isPlayer ? UI.accent : UI.ink, outline: 4 * s,
    });
  }
}

/** The results table: place, kart, driver, total time, best lap and points. */
function paintResultsTable(ctx, s, results, width, top) {
  const tableWidth = 648 * s;
  const rowHeight = 34 * s;
  const x = width / 2 - tableWidth / 2;
  paintPanel(ctx, x, top, tableWidth, rowHeight * (results.length + 1) + 10 * s, 12 * s, {
    fill: 'rgba(6, 10, 22, 0.78)',
  });
  const columns = [
    { label: 'POS', at: 34 },
    { label: 'KART', at: 76 },
    { label: 'DRIVER', at: 236 },
    { label: 'TIME', at: 452 },
    { label: 'BEST LAP', at: 560 },
    { label: 'PTS', at: 628 },
  ];
  for (const column of columns) {
    paintText(ctx, column.label, x + column.at * s, top + 26 * s, 12 * s, {
      color: UI.inkDim, align: column.at > 300 ? 'right' : 'left', outline: 3 * s,
    });
  }
  results.forEach((entry, index) => {
    const y = top + 34 * s + (index + 1) * rowHeight - 10 * s;
    if (entry.isPlayer) {
      ctx.fillStyle = withAlpha(UI.accent, 0.16);
      ctx.beginPath();
      ctx.roundRect(x + 8 * s, y - rowHeight * 0.68, tableWidth - 16 * s, rowHeight - 6 * s, 6 * s);
      ctx.fill();
    }
    const color = entry.isPlayer ? UI.accent : UI.ink;
    paintText(ctx, ordinalOf(entry.place), x + 34 * s, y, 15 * s, { color, align: 'left', outline: 3 * s });
    ctx.fillStyle = entry.kart.definition.body;
    ctx.beginPath();
    ctx.roundRect(x + 76 * s, y - rowHeight * 0.5, 9 * s, rowHeight * 0.52, 3 * s);
    ctx.fill();
    paintText(ctx, entry.name, x + 94 * s, y, 15 * s, { color, outline: 3 * s });
    paintText(ctx, entry.driver, x + 236 * s, y, 12 * s, { color: UI.inkDim, outline: 3 * s });
    paintText(ctx, entry.totalSeconds === null ? 'DNF' : formatLapTime(entry.totalSeconds),
      x + 452 * s, y, 14 * s, { color, align: 'right', outline: 3 * s });
    paintText(ctx, formatLapTime(entry.bestLapSeconds), x + 560 * s, y, 14 * s, {
      color: UI.good, align: 'right', outline: 3 * s,
    });
    paintText(ctx, String(entry.points), x + 628 * s, y, 15 * s, { color, align: 'right', outline: 3 * s });
  });
}

/** A chequered ribbon across the top of the results screen. */
function paintChequeredBanner(ctx, s, width, y, height) {
  const squares = Math.ceil(width / (height / 2));
  for (let index = 0; index < squares; index += 1) {
    for (let row = 0; row < 2; row += 1) {
      ctx.fillStyle = (index + row) % 2 === 0 ? '#f7f9ff' : '#14161d';
      ctx.fillRect(index * (height / 2), y + row * (height / 2), height / 2, height / 2);
    }
  }
}

/** The results screen. Returns the button rectangles so the mouse can press them. */
export function paintResultsScreen(ctx, canvas, race, results, elapsed, pointer) {
  const s = canvas.width / 1280;
  const player = results.find((entry) => entry.isPlayer);
  paintChequeredBanner(ctx, s, canvas.width, 0, 22 * s);
  paintText(ctx, 'RACE COMPLETE', canvas.width / 2, 54 * s, 36 * s, {
    align: 'center', color: UI.ink, weight: 800, outline: 6 * s,
  });
  paintText(ctx, `${race.circuit.name} · ${race.laps} LAPS`, canvas.width / 2, 78 * s, 15 * s, {
    align: 'center', color: UI.inkDim, outline: 4 * s,
  });
  const verdict = player.place === 1 ? 'YOU WIN THE GRAND PRIX' : `YOU FINISHED ${ordinalOf(player.place)}`;
  paintText(ctx, verdict, canvas.width / 2, 100 * s, 25 * s, {
    align: 'center', color: player.place === 1 ? UI.accent : UI.cool, weight: 800, outline: 5 * s,
  });
  paintPodium(ctx, s, results, elapsed, canvas.width, 352 * s);
  paintResultsTable(ctx, s, results, canvas.width, 366 * s);
  const replay = paintButton(ctx, s, 'REPLAY RACE', 'ENTER', canvas.width / 2 - 170 * s, canvas.height - 44 * s,
    280 * s, 54 * s, { hot: pointer ? pointer.overReplay : false });
  const change = paintButton(ctx, s, 'CIRCUIT SELECT', 'ESC', canvas.width / 2 + 170 * s, canvas.height - 44 * s,
    280 * s, 54 * s, { accent: UI.cool, hot: pointer ? pointer.overChange : false });
  const best = results.reduce((lowest, entry) => (
    entry.bestLapSeconds !== null && (lowest === null || entry.bestLapSeconds < lowest.bestLapSeconds) ? entry : lowest
  ), null);
  if (best) {
    paintText(ctx, `FASTEST LAP  ${formatLapTime(best.bestLapSeconds)}  ${best.name}`,
      canvas.width / 2, canvas.height - 84 * s, 15 * s, { align: 'center', color: UI.good, outline: 4 * s });
  }
  return { replay, change };
}

/** Championship points, for the line under the table. */
export function pointsLineFor(results) {
  return results.map((entry) => `${ordinalOf(entry.place)} ${entry.name} ${RACE.points[entry.place - 1] ?? 0}`).join('   ');
}

/** A fade between screens, eased so it does not flash. */
export function screenFadeAlpha(seconds, duration = 0.45) {
  return clamp(lerp(1, 0, seconds / duration), 0, 1);
}
