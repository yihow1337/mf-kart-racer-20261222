// The minimap: the lap drawn as a closed outline (trackBuilder works it out from the circuit's own
// curves) with a dot for every kart, the start line marked, and the shortcut picked out in its own
// colour so you can see where it rejoins. The player's dot is always the largest and brightest.

import { UI, withAlpha } from './palette.js';
import { lapFractionOf } from './trackBuilder.js';
import { DISPLAY_FONT, paintPanel } from './hud.js';

/** Where a lap fraction (0..1) falls on the outline, in panel coordinates. */
function pointOnOutline(outline, fraction, x, y, size) {
  const index = Math.min(outline.length - 1, Math.max(0, Math.floor(fraction * outline.length)));
  const point = outline[index];
  return { x: x + point.x * size, y: y + point.y * size };
}

/** Draw the track outline as a thick dark road with a bright centre line. */
function paintOutlineRibbon(ctx, outline, x, y, size, theme) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(2, 5, 12, 0.85)';
  ctx.lineWidth = Math.max(4, size * 0.085);
  ctx.beginPath();
  outline.forEach((point, index) => {
    const px = x + point.x * size;
    const py = y + point.y * size;
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = withAlpha(theme.laneColor, 0.75);
  ctx.lineWidth = Math.max(1.2, size * 0.022);
  ctx.stroke();
}

/** The stretch of outline a shortcut covers, drawn in the shortcut's own surface colour. */
function paintShortcutSpur(ctx, track, outline, x, y, size) {
  for (const cut of track.shortcuts) {
    ctx.strokeStyle = withAlpha(cut.surface, 0.95);
    ctx.lineWidth = Math.max(2, size * 0.05);
    ctx.beginPath();
    for (let index = cut.startSegment; index <= cut.endSegment; index += 1) {
      const point = outline[index % outline.length];
      const px = x + point.x * size;
      const py = y + point.y * size;
      if (index === cut.startSegment) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
}

/** One kart's dot, with a ring around the player's. */
function paintKartDot(ctx, kart, position, radius, isPlayer) {
  ctx.fillStyle = kart.definition.body;
  ctx.beginPath();
  ctx.arc(position.x, position.y, radius * (isPlayer ? 1.45 : 1), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = isPlayer ? '#ffffff' : 'rgba(0, 0, 0, 0.6)';
  ctx.lineWidth = isPlayer ? radius * 0.55 : radius * 0.3;
  ctx.stroke();
}

/**
 * Paint the minimap panel in the top-right corner. `size` is its side in design pixels; `s` scales
 * the whole thing to the canvas.
 */
export function paintMinimap(ctx, view, race, s) {
  const panel = 168 * s;
  const panelX = ctx.canvas.width - panel - 24 * s;
  const panelY = 16 * s;
  paintPanel(ctx, panelX, panelY, panel, panel, 14 * s, { fill: 'rgba(8, 12, 26, 0.6)' });
  const inset = 18 * s;
  const size = panel - inset * 2;
  const x = panelX + inset;
  const y = panelY + inset;
  const track = race.track;
  const outline = track.minimapOutline;

  paintOutlineRibbon(ctx, outline, x, y, size, track.theme);
  paintShortcutSpur(ctx, track, outline, x, y, size);

  // Start line marker.
  const start = pointOnOutline(outline, 0, x, y, size);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, size * 0.035);
  ctx.beginPath();
  ctx.moveTo(start.x - size * 0.035, start.y - size * 0.035);
  ctx.lineTo(start.x + size * 0.035, start.y + size * 0.035);
  ctx.stroke();

  const radius = Math.max(2.5, size * 0.045);
  for (const kart of race.karts) {
    if (kart.isPlayer) continue;
    paintKartDot(ctx, kart, pointOnOutline(outline, lapFractionOf(track, kart.z), x, y, size), radius, false);
  }
  paintKartDot(ctx, race.playerKart,
    pointOnOutline(outline, lapFractionOf(track, race.playerKart.z), x, y, size), radius, true);

  ctx.font = `700 ${11 * s}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = UI.inkDim;
  ctx.fillText(race.circuit.name, panelX + panel / 2, panelY + panel - 6 * s);
  ctx.textAlign = 'left';
}

/** A standalone outline of a circuit, for the select screen's card. */
export function paintCircuitOutline(ctx, track, x, y, size, color) {
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.lineWidth = Math.max(5, size * 0.1);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.minimapOutline.forEach((point, index) => {
    const px = x + point.x * size;
    const py = y + point.y * size;
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.035);
  ctx.stroke();
}
