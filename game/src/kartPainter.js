// Draws a kart. Every kart is the same vector rig — rear wheels, a wedge chassis, side pods, a rear
// wing with the racing number, a driver and a helmet — painted in the livery colours from karts.js,
// so six karts read as six teams at a glance and nothing is an image file.
//
// The rig is drawn in "kart units": 1.0 across is the kart's width, so one scale factor from the
// projection sizes it for any depth.

import { DRIFT } from './config.js';
import { clamp, lerp } from './mathx.js';
import { shadeColor, withAlpha } from './palette.js';
import { hazedColor, paintGroundShadow } from './roadPainter.js';

/** A kart is this wide and this tall in world units. */
export const KART_WIDTH = 620;
export const KART_HEIGHT = 470;

/** Rear wheels, splayed slightly, with a bright hub so they read when small. */
function paintWheels(ctx, definition, lean) {
  const wheelWidth = 0.26;
  const wheelHeight = 0.3;
  for (const side of [-1, 1]) {
    const x = side * (0.5 - wheelWidth / 2) + lean * 0.04 * side;
    ctx.fillStyle = '#16181f';
    ctx.beginPath();
    ctx.roundRect(x - wheelWidth / 2, -wheelHeight, wheelWidth, wheelHeight, wheelWidth * 0.26);
    ctx.fill();
    ctx.fillStyle = shadeColor(definition.accent, -0.1);
    ctx.beginPath();
    ctx.roundRect(x - wheelWidth * 0.24, -wheelHeight * 0.62, wheelWidth * 0.48, wheelHeight * 0.3, wheelWidth * 0.1);
    ctx.fill();
  }
}

/** The chassis wedge, its floor shadow and the engine cover. */
function paintChassis(ctx, definition) {
  const body = ctx.createLinearGradient(0, -0.62, 0, -0.04);
  body.addColorStop(0, shadeColor(definition.body, 0.26));
  body.addColorStop(0.55, definition.body);
  body.addColorStop(1, definition.bodyDark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-0.34, -0.06);
  ctx.lineTo(-0.42, -0.34);
  ctx.lineTo(-0.3, -0.56);
  ctx.lineTo(0.3, -0.56);
  ctx.lineTo(0.42, -0.34);
  ctx.lineTo(0.34, -0.06);
  ctx.closePath();
  ctx.fill();
  // Side pods.
  ctx.fillStyle = definition.bodyDark;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(side * 0.3 - 0.1, -0.33, 0.2, 0.26, 0.04);
    ctx.fill();
  }
  // Engine cover stripe.
  ctx.fillStyle = definition.trim;
  ctx.beginPath();
  ctx.moveTo(-0.1, -0.56);
  ctx.lineTo(0.1, -0.56);
  ctx.lineTo(0.07, -0.12);
  ctx.lineTo(-0.07, -0.12);
  ctx.closePath();
  ctx.fill();
  // Diffuser.
  ctx.fillStyle = '#1b1d26';
  ctx.fillRect(-0.26, -0.1, 0.52, 0.06);
}

/** The driver: shoulders, helmet and a flash of visor. */
function paintDriver(ctx, definition, lean) {
  ctx.fillStyle = shadeColor(definition.trim, -0.22);
  ctx.beginPath();
  ctx.roundRect(-0.17 + lean * 0.03, -0.72, 0.34, 0.2, 0.07);
  ctx.fill();
  ctx.fillStyle = definition.helmet;
  ctx.beginPath();
  ctx.arc(lean * 0.04, -0.79, 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = definition.visor;
  ctx.beginPath();
  ctx.ellipse(lean * 0.04, -0.8, 0.125, 0.05, 0, Math.PI * 0.08, Math.PI * 0.92, true);
  ctx.fill();
  ctx.fillStyle = withAlpha('#ffffff', 0.5);
  ctx.beginPath();
  ctx.ellipse(lean * 0.04 - 0.05, -0.845, 0.035, 0.016, -0.3, 0, Math.PI * 2);
  ctx.fill();
}

/** The rear wing with the racing number, which is how you tell who you just passed. */
function paintRearWing(ctx, definition, showNumber) {
  ctx.fillStyle = shadeColor(definition.accent, -0.05);
  ctx.beginPath();
  ctx.roundRect(-0.46, -0.66, 0.92, 0.14, 0.035);
  ctx.fill();
  ctx.fillStyle = definition.bodyDark;
  for (const side of [-1, 1]) {
    ctx.fillRect(side * 0.32 - 0.025, -0.58, 0.05, 0.1);
  }
  if (showNumber) {
    ctx.fillStyle = '#12151d';
    ctx.font = '700 0.13px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(definition.number), 0, -0.587);
  }
}

/** Exhaust flame, drawn only while a boost burns. */
function paintBoostFlame(ctx, kart, elapsed) {
  const strength = clamp(kart.boostTimer / 1.2, 0.25, 1);
  const flicker = 0.75 + 0.25 * Math.sin(elapsed * 42 + kart.gridIndex);
  for (const side of [-1, 1]) {
    const x = side * 0.17;
    const length = 0.42 * strength * flicker;
    const flame = ctx.createLinearGradient(x, -0.16, x, -0.16 + length);
    flame.addColorStop(0, '#ffffff');
    flame.addColorStop(0.35, '#ffd24a');
    flame.addColorStop(0.75, '#ff6a1a');
    flame.addColorStop(1, 'rgba(255, 60, 20, 0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(x - 0.075, -0.18);
    ctx.quadraticCurveTo(x, -0.18 + length * 1.25, x + 0.075, -0.18);
    ctx.closePath();
    ctx.fill();
  }
}

/** The Aegis Ring: a translucent bubble with a bright equator. */
function paintAegisBubble(ctx, kart, elapsed) {
  const pulse = 0.78 + 0.22 * Math.sin(elapsed * 6);
  const radius = 0.62 * pulse;
  const bubble = ctx.createRadialGradient(0, -0.4, radius * 0.3, 0, -0.4, radius);
  bubble.addColorStop(0, 'rgba(75, 242, 162, 0.05)');
  bubble.addColorStop(0.72, 'rgba(75, 242, 162, 0.22)');
  bubble.addColorStop(1, 'rgba(214, 255, 233, 0.6)');
  ctx.fillStyle = bubble;
  ctx.beginPath();
  ctx.arc(0, -0.4, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 255, 233, 0.85)';
  ctx.lineWidth = 0.022;
  ctx.beginPath();
  ctx.ellipse(0, -0.4, radius, radius * 0.3, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/** Yellow crackle around a kart the Static Pulse has caught. */
function paintStaticCrackle(ctx, kart, elapsed) {
  ctx.strokeStyle = 'rgba(255, 233, 74, 0.9)';
  ctx.lineWidth = 0.02;
  for (let arc = 0; arc < 4; arc += 1) {
    const phase = elapsed * 9 + arc * 1.7 + kart.gridIndex;
    ctx.beginPath();
    for (let step = 0; step <= 5; step += 1) {
      const t = step / 5;
      const angle = phase + t * 2.4;
      const radius = 0.5 + Math.sin(phase * 3 + step) * 0.07;
      const x = Math.cos(angle) * radius;
      const y = -0.4 + Math.sin(angle) * radius * 0.45;
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

/**
 * Paint `kart` at a projected point. `options.showNumber` turns off the number plate when the sprite
 * is too small to carry it, and `options.haze` sinks a distant kart into the theme's air.
 */
export function paintKart(ctx, view, kart, point, theme, elapsed, options = {}) {
  const size = KART_WIDTH * point.scale * (options.sizeScale ?? 1);
  if (size < 3) return;
  const definition = kart.definition;
  const haze = options.haze ?? 0;
  // Distance fade: a kart far up the road sinks into the same air the road does.
  ctx.globalAlpha = clamp(1 - haze * 0.6, 0.25, 1);
  paintGroundShadow(ctx, point.x, point.y, size * (kart.airborne ? 0.7 : 1), 0.4 * (1 - haze) * (kart.airborne ? 0.5 : 1));
  ctx.save();
  ctx.translate(point.x, point.y);
  ctx.scale(size, size);
  const spinning = kart.spinTimer > 0;
  const yaw = spinning ? kart.yaw : clamp(kart.yaw, -DRIFT.maxYaw, DRIFT.maxYaw);
  // A drifting kart is seen from the side: squash it across and tip it into the slide.
  ctx.rotate(kart.bodyRoll * 0.25 + (spinning ? 0 : yaw * 0.1));
  ctx.scale(lerp(1, 0.78, Math.min(1, Math.abs(yaw) / 1.2)) * (spinning ? Math.cos(kart.yaw) || 0.3 : 1), 1);
  const lean = kart.lean;
  if (kart.shieldTimer > 0) paintAegisBubble(ctx, kart, elapsed);
  if (kart.boostTimer > 0) paintBoostFlame(ctx, kart, elapsed);
  paintWheels(ctx, definition, lean);
  paintChassis(ctx, definition);
  paintRearWing(ctx, definition, options.showNumber !== false && size > 56);
  paintDriver(ctx, definition, lean);
  if (kart.slowTimer > 0) paintStaticCrackle(ctx, kart, elapsed);
  ctx.restore();
  ctx.globalAlpha = 1;
  if (options.nameTag && size > 40) paintKartNameTag(ctx, kart, point, size);
}

/** A small floating tag over a rival, so the field is legible even in a pack. */
function paintKartNameTag(ctx, kart, point, size) {
  const label = `${kart.place}`;
  const radius = size * 0.13;
  const y = point.y - size * 1.08;
  ctx.fillStyle = 'rgba(10, 14, 24, 0.72)';
  ctx.beginPath();
  ctx.arc(point.x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = kart.definition.body;
  ctx.lineWidth = Math.max(1, radius * 0.22);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${radius * 1.25}px "Trebuchet MS", "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, point.x, y + radius * 0.06);
}

/**
 * Paint a kart on a plain screen position rather than on the road — the select screen's showcase
 * and the podium both use this.
 */
export function paintKartPortrait(ctx, definition, x, y, size, elapsed, { spin = 0 } = {}) {
  const stand = {
    definition,
    gridIndex: 0,
    yaw: Math.sin(elapsed * 0.9) * 0.1 + spin,
    lean: Math.sin(elapsed * 0.9) * 0.35,
    bodyRoll: 0,
    boostTimer: 0,
    shieldTimer: 0,
    slowTimer: 0,
    spinTimer: 0,
    airborne: false,
    place: 1,
  };
  paintKart(ctx, null, stand, { x, y, scale: size / KART_WIDTH }, { haze: '#000000' }, elapsed, {
    showNumber: true,
  });
}
