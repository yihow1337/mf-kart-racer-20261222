// Draws the pickups: the crates floating over the asphalt, the Hex Bolt hunting down the road, the
// Slick Pod left in a corner, and the icons the HUD slot and the roulette spin show. Each item has
// one silhouette and one colour and keeps them everywhere it appears, so a bolt coming at you reads
// the same as the bolt in your slot.

import { withAlpha } from './palette.js';
import { ITEMS } from './items.js';
import { paintGroundShadow } from './roadPainter.js';

/** A crate is this wide in world units. */
export const CRATE_SIZE = 430;

/** The floating item crate: a spinning glass cube with a glowing mark inside it. */
export function paintItemCrate(ctx, point, elapsed, theme, phase = 0) {
  const size = CRATE_SIZE * point.scale;
  if (size < 2) return;
  const spin = elapsed * 1.6 + phase;
  const squash = Math.abs(Math.cos(spin));
  paintGroundShadow(ctx, point.x, point.y, size * 0.8, 0.3);
  ctx.save();
  ctx.translate(point.x, point.y - size * 0.62 - Math.sin(elapsed * 2 + phase) * size * 0.12);
  const half = size * 0.44;
  const width = half * (0.42 + squash * 0.58);
  // Body.
  const glass = ctx.createLinearGradient(0, -half, 0, half);
  glass.addColorStop(0, withAlpha('#ffffff', 0.92));
  glass.addColorStop(0.5, withAlpha(theme.boostGlow, 0.7));
  glass.addColorStop(1, withAlpha(theme.boostColor, 0.8));
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.roundRect(-width, -half, width * 2, half * 2, half * 0.22);
  ctx.fill();
  ctx.strokeStyle = withAlpha('#ffffff', 0.95);
  ctx.lineWidth = Math.max(1, size * 0.035);
  ctx.stroke();
  // The mark.
  if (size > 18) {
    ctx.fillStyle = '#14161f';
    ctx.font = `800 ${half * 1.25}px "Trebuchet MS", "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = 0.65 + squash * 0.35;
    ctx.fillText('?', 0, half * 0.06);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  // Halo.
  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(point.x, point.y - size * 0.6, 0, point.x, point.y - size * 0.6, size);
  halo.addColorStop(0, withAlpha(theme.boostGlow, 0.3));
  halo.addColorStop(1, withAlpha(theme.boostGlow, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(point.x - size, point.y - size * 1.6, size * 2, size * 2);
  ctx.globalCompositeOperation = 'source-over';
}

/** The Hex Bolt in flight: a spinning orange hexagon with a hot core and a comet tail. */
export function paintHexBolt(ctx, point, bolt, elapsed) {
  const size = 320 * point.scale;
  if (size < 2) return;
  const y = point.y - size * 0.75;
  ctx.save();
  ctx.translate(point.x, y);
  ctx.globalCompositeOperation = 'lighter';
  const tail = ctx.createLinearGradient(0, 0, 0, size * 2.4);
  tail.addColorStop(0, withAlpha(ITEMS.hexBolt.glow, 0.75));
  tail.addColorStop(1, withAlpha(ITEMS.hexBolt.color, 0));
  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.moveTo(-size * 0.3, 0);
  ctx.lineTo(size * 0.3, 0);
  ctx.lineTo(0, size * 2.4);
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.rotate(bolt.spin);
  ctx.fillStyle = ITEMS.hexBolt.color;
  ctx.beginPath();
  for (let corner = 0; corner < 6; corner += 1) {
    const angle = (corner / 6) * Math.PI * 2;
    const x = Math.cos(angle) * size * 0.5;
    const py = Math.sin(angle) * size * 0.5;
    if (corner === 0) ctx.moveTo(x, py);
    else ctx.lineTo(x, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = ITEMS.hexBolt.glow;
  ctx.lineWidth = Math.max(1, size * 0.08);
  ctx.stroke();
  ctx.fillStyle = '#fffbe8';
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The Slick Pod: a violet puddle with a slow shimmer, flat on the road. */
export function paintSlickPod(ctx, point, slick, elapsed) {
  const size = 560 * point.scale;
  if (size < 2) return;
  const fade = Math.min(1, slick.life / 3);
  ctx.globalAlpha = 0.85 * fade;
  const pool = ctx.createRadialGradient(point.x, point.y, size * 0.05, point.x, point.y, size * 0.5);
  pool.addColorStop(0, withAlpha(ITEMS.slickPod.glow, 0.95));
  pool.addColorStop(0.5, ITEMS.slickPod.color);
  pool.addColorStop(1, withAlpha('#3b0a6b', 0.85));
  ctx.fillStyle = pool;
  ctx.beginPath();
  ctx.ellipse(point.x, point.y, size * 0.5, size * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = withAlpha('#ffffff', 0.5);
  ctx.lineWidth = Math.max(1, size * 0.02);
  ctx.beginPath();
  ctx.ellipse(point.x, point.y - size * 0.02, size * 0.33 * (0.9 + 0.1 * Math.sin(slick.spin * 3)), size * 0.1, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** The icon for an item, centred on (x, y) and `size` across: used by the HUD slot and the roulette. */
export function paintItemIcon(ctx, itemId, x, y, size, elapsed = 0) {
  const item = ITEMS[itemId];
  if (!item) return;
  ctx.save();
  ctx.translate(x, y);
  const r = size * 0.5;
  if (itemId === 'boostCell') {
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.roundRect(-r * 0.52, -r * 0.86, r * 1.04, r * 1.72, r * 0.42);
    ctx.fill();
    ctx.fillStyle = item.glow;
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, -r * 0.7);
    ctx.lineTo(r * 0.36, -r * 0.05);
    ctx.lineTo(r * 0.04, -r * 0.05);
    ctx.lineTo(r * 0.2, r * 0.74);
    ctx.lineTo(-r * 0.36, -r * 0.02);
    ctx.lineTo(-r * 0.02, -r * 0.02);
    ctx.closePath();
    ctx.fill();
  } else if (itemId === 'hexBolt' || itemId === 'tripleHex') {
    const copies = itemId === 'tripleHex' ? 3 : 1;
    for (let index = 0; index < copies; index += 1) {
      const spread = copies === 1 ? 0 : (index - 1) * r * 0.62;
      const scale = copies === 1 ? 1 : 0.62;
      ctx.save();
      ctx.translate(spread, copies === 1 ? 0 : Math.abs(index - 1) * r * 0.18);
      ctx.rotate(elapsed * 1.2 + index);
      ctx.fillStyle = item.color;
      ctx.beginPath();
      for (let corner = 0; corner < 6; corner += 1) {
        const angle = (corner / 6) * Math.PI * 2;
        const px = Math.cos(angle) * r * 0.82 * scale;
        const py = Math.sin(angle) * r * 0.82 * scale;
        if (corner === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = item.glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.26 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (itemId === 'aegisRing') {
    ctx.strokeStyle = item.color;
    ctx.lineWidth = r * 0.3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = item.glow;
    ctx.lineWidth = r * 0.1;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, -0.6, 1.1);
    ctx.stroke();
  } else if (itemId === 'slickPod') {
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.15, r * 0.82, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = item.glow;
    ctx.beginPath();
    ctx.ellipse(-r * 0.2, -r * 0.02, r * 0.28, r * 0.16, -0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemId === 'staticPulse') {
    ctx.fillStyle = item.color;
    ctx.beginPath();
    for (let spike = 0; spike < 12; spike += 1) {
      const angle = (spike / 12) * Math.PI * 2;
      const radius = spike % 2 === 0 ? r * 0.92 : r * 0.38;
      const px = Math.cos(angle) * radius;
      const py = Math.sin(angle) * radius;
      if (spike === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = item.glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** The white flash a Static Pulse throws over the whole frame. */
export function paintPulseFlash(ctx, view, strength) {
  ctx.fillStyle = `rgba(255, 250, 200, ${0.55 * strength})`;
  ctx.fillRect(0, 0, view.width, view.height);
}
