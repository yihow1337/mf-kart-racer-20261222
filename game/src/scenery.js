// Everything beside the road. Two jobs: the parallax backdrop that sits on the horizon (a glittering
// sea for Coast Highway, a neon skyline for Cyber Speedway, layered mesas for Sunset Canyon), and
// the roadside props the ribbon walk hands over segment by segment, so they sort with the hills.
//
// Every prop is drawn by code — there is not one image file in this game.

import { withAlpha } from './palette.js';
import { projectOnRecord } from './roadPainter.js';
import { hazedColor } from './roadPainter.js';

/** How tall each prop stands, in world units, before its own scale multiplier. */
const PROP_HEIGHT = {
  palm: 2100,
  buoy: 520,
  stand: 1500,
  sign: 1150,
  pylon: 2300,
  hologram: 1800,
  arch: 2600,
  cactus: 1450,
  rock: 1700,
};

/** The horizon band: sea, skyline or mesas, drifting sideways with the camera. */
export function paintBackdrop(ctx, view, theme, driftX, elapsed) {
  const horizon = view.horizon;
  if (theme.backdrop === 'sea') {
    paintShimmeringSea(ctx, view, theme, driftX, elapsed);
  } else if (theme.backdrop === 'city') {
    paintNeonSkyline(ctx, view, theme, driftX, elapsed);
  } else {
    paintLayeredMesas(ctx, view, theme, driftX);
  }
  // A thin bright line right on the horizon ties the backdrop to the road.
  ctx.fillStyle = withAlpha(theme.haze, 0.85);
  ctx.fillRect(0, horizon - 2, view.width, 4);
}

/** Coast Highway: the sea, with a sun track of glitter rolling on it. */
function paintShimmeringSea(ctx, view, theme, driftX, elapsed) {
  const top = view.horizon - view.height * 0.012;
  const depth = view.height * 0.1;
  const water = ctx.createLinearGradient(0, top - depth, 0, top + depth);
  water.addColorStop(0, theme.backdropFar);
  water.addColorStop(1, theme.backdropNear);
  ctx.fillStyle = water;
  ctx.fillRect(0, top - depth, view.width, depth * 2);
  ctx.strokeStyle = withAlpha('#ffffff', 0.5);
  for (let index = 0; index < 26; index += 1) {
    const y = top - depth * 0.85 + ((index * 7.3 + elapsed * 5) % (depth * 1.7));
    const spread = 0.5 + (y - (top - depth)) / (depth * 2);
    const x = (theme.sunX * view.width - driftX * 0.08) + Math.sin(index * 2.3 + elapsed) * view.width * 0.1 * spread;
    const width = view.width * 0.035 * spread;
    ctx.lineWidth = 1 + spread;
    ctx.globalAlpha = 0.28 * (1 - Math.abs(y - top) / depth);
    ctx.beginPath();
    ctx.moveTo(x - width, y);
    ctx.lineTo(x + width, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Cyber Speedway: towers with lit windows, two parallax layers deep. */
function paintNeonSkyline(ctx, view, theme, driftX, elapsed) {
  for (const layer of [{ depth: 0.04, color: theme.backdropFar, height: 0.3, step: 74 },
                       { depth: 0.09, color: theme.backdropNear, height: 0.21, step: 52 }]) {
    const base = view.horizon + 2;
    for (let index = -2; index < Math.ceil(view.width / layer.step) + 2; index += 1) {
      const seed = ((index * 2654435761) >>> 0) / 4294967296;
      const x = index * layer.step - ((driftX * layer.depth) % layer.step);
      const height = view.height * layer.height * (0.35 + seed * 0.75);
      const width = layer.step * (0.52 + seed * 0.4);
      ctx.fillStyle = layer.color;
      ctx.fillRect(x, base - height, width, height);
      ctx.fillStyle = withAlpha(index % 3 === 0 ? theme.rumbleLight : theme.rumbleDark, 0.75);
      for (let row = 0; row < Math.floor(height / 13); row += 1) {
        if ((row * 7 + index * 3) % 5 === 0) continue;
        const lit = 0.3 + 0.7 * Math.abs(Math.sin(row + index + elapsed * 0.6));
        ctx.globalAlpha = 0.18 + lit * 0.5;
        ctx.fillRect(x + width * 0.22, base - height + 7 + row * 13, width * 0.56, 4);
      }
      ctx.globalAlpha = 1;
      // An aerial light on the tallest towers.
      if (seed > 0.72) {
        ctx.fillStyle = withAlpha('#ff4d6d', 0.6 + 0.4 * Math.sin(elapsed * 4 + index));
        ctx.fillRect(x + width * 0.45, base - height - 6, 3, 6);
      }
    }
  }
}

/** Sunset Canyon: three bands of mesa silhouettes stepping back into the haze. */
function paintLayeredMesas(ctx, view, theme, driftX) {
  const bands = [
    { depth: 0.03, color: theme.backdropFar, height: 0.2, width: 230 },
    { depth: 0.06, color: theme.backdropNear, height: 0.14, width: 170 },
    { depth: 0.1, color: theme.groundDark, height: 0.09, width: 120 },
  ];
  for (const band of bands) {
    ctx.fillStyle = band.color;
    ctx.beginPath();
    ctx.moveTo(-50, view.horizon + 3);
    for (let index = -1; index < Math.ceil(view.width / band.width) + 2; index += 1) {
      const seed = ((index * 1103515245 + 12345) >>> 0) / 4294967296;
      const x = index * band.width - ((driftX * band.depth) % band.width);
      const height = view.height * band.height * (0.45 + seed * 0.8);
      ctx.lineTo(x, view.horizon + 3 - height * 0.72);
      ctx.lineTo(x + band.width * 0.2, view.horizon + 3 - height);
      ctx.lineTo(x + band.width * 0.78, view.horizon + 3 - height * 0.95);
      ctx.lineTo(x + band.width, view.horizon + 3 - height * 0.5);
    }
    ctx.lineTo(view.width + 50, view.horizon + 3);
    ctx.closePath();
    ctx.fill();
  }
}

/** One roadside prop, standing on the segment currently being painted. */
export function paintRoadsideProp(ctx, view, camera, record, prop, theme, elapsed) {
  const point = projectOnRecord(camera, view, record, prop.offset);
  if (!point || point.x < -400 || point.x > view.width + 400) return;
  const height = (PROP_HEIGHT[prop.kind] ?? 1200) * prop.scale * point.scale;
  if (height < 2) return;
  const fade = 1 - record.haze * 0.9;
  ctx.globalAlpha = Math.max(0, fade);
  const paint = PROP_PAINTERS[prop.kind] ?? paintTrackSign;
  paint(ctx, point.x, point.y, height, theme, prop, elapsed, record.haze);
  ctx.globalAlpha = 1;
}

/** A palm: a leaning trunk and a crown of fronds. */
function paintPalmTree(ctx, x, baseY, height, theme, prop, elapsed, haze) {
  const sway = Math.sin(elapsed * 1.3 + prop.phase) * height * 0.015;
  const trunkTop = baseY - height * 0.78;
  ctx.strokeStyle = hazedColor('#7a5230', haze, theme);
  ctx.lineWidth = Math.max(1.2, height * 0.045);
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.quadraticCurveTo(x + sway * 2, baseY - height * 0.45, x + sway * 3, trunkTop);
  ctx.stroke();
  ctx.fillStyle = hazedColor('#2f9c4a', haze, theme);
  for (let frond = 0; frond < 7; frond += 1) {
    const angle = (frond / 7) * Math.PI * 2 + prop.phase * 0.2;
    const length = height * 0.3;
    ctx.beginPath();
    ctx.moveTo(x + sway * 3, trunkTop);
    ctx.quadraticCurveTo(
      x + sway * 3 + Math.cos(angle) * length * 0.7,
      trunkTop + Math.sin(angle) * length * 0.42 - length * 0.3,
      x + sway * 3 + Math.cos(angle) * length,
      trunkTop + Math.sin(angle) * length * 0.55,
    );
    ctx.quadraticCurveTo(
      x + sway * 3 + Math.cos(angle) * length * 0.6,
      trunkTop + Math.sin(angle) * length * 0.3,
      x + sway * 3, trunkTop,
    );
    ctx.fill();
  }
  ctx.fillStyle = hazedColor('#c68a3a', haze, theme);
  ctx.beginPath();
  ctx.arc(x + sway * 3, trunkTop + height * 0.03, Math.max(1, height * 0.035), 0, Math.PI * 2);
  ctx.fill();
}

/** A channel marker bobbing in the sea beyond the barrier. */
function paintBuoy(ctx, x, baseY, height, theme, prop, elapsed, haze) {
  const bob = Math.sin(elapsed * 2.2 + prop.phase) * height * 0.09;
  ctx.fillStyle = hazedColor('#ff3b45', haze, theme);
  ctx.beginPath();
  ctx.moveTo(x, baseY - height + bob);
  ctx.lineTo(x + height * 0.3, baseY + bob);
  ctx.lineTo(x - height * 0.3, baseY + bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = hazedColor('#ffffff', haze, theme);
  ctx.fillRect(x - height * 0.2, baseY - height * 0.45 + bob, height * 0.4, height * 0.16);
}

/** A grandstand packed with flickering spectators. */
function paintGrandstand(ctx, x, baseY, height, theme, prop, elapsed, haze) {
  const width = height * 1.5;
  ctx.fillStyle = hazedColor('#30374a', haze, theme);
  ctx.beginPath();
  ctx.moveTo(x - width / 2, baseY);
  ctx.lineTo(x + width / 2, baseY);
  ctx.lineTo(x + width / 2, baseY - height * 0.42);
  ctx.lineTo(x - width / 2, baseY - height * 0.68);
  ctx.closePath();
  ctx.fill();
  const crowdColors = ['#ffd24a', '#4ad8ff', '#ff5470', '#5cf2a8', '#ffffff'];
  for (let row = 0; row < 4; row += 1) {
    for (let seat = 0; seat < 9; seat += 1) {
      const t = seat / 8;
      const y = baseY - height * (0.46 + row * 0.055) + t * height * 0.24;
      const flicker = Math.sin(elapsed * 6 + row * 2 + seat * 1.7 + prop.phase) > 0.1 ? 1 : 0.55;
      ctx.globalAlpha = ctx.globalAlpha * 0 + flicker;
      ctx.fillStyle = hazedColor(crowdColors[(row * 3 + seat) % crowdColors.length], haze, theme);
      ctx.fillRect(x - width / 2 + t * width, y, Math.max(1, width * 0.07), Math.max(1, height * 0.07));
    }
  }
  ctx.globalAlpha = 1;
  // Roof canopy.
  ctx.fillStyle = hazedColor(theme.barrierDark, haze, theme);
  ctx.fillRect(x - width / 2, baseY - height * 0.78, width, Math.max(1.5, height * 0.1));
}

/** A circuit sign board carrying the SOLARA GP mark. */
function paintTrackSign(ctx, x, baseY, height, theme, prop, elapsed, haze) {
  const width = height * 0.95;
  ctx.fillStyle = hazedColor('#45506a', haze, theme);
  ctx.fillRect(x - Math.max(1, width * 0.04), baseY - height * 0.6, Math.max(1.5, width * 0.08), height * 0.6);
  ctx.fillStyle = hazedColor(theme.barrierDark, haze, theme);
  ctx.fillRect(x - width / 2, baseY - height, width, height * 0.42);
  ctx.fillStyle = hazedColor(theme.boostColor, haze, theme);
  ctx.fillRect(x - width * 0.42, baseY - height * 0.93, width * 0.84, height * 0.1);
  ctx.fillStyle = hazedColor(theme.barrierGlow, haze, theme);
  ctx.fillRect(x - width * 0.42, baseY - height * 0.74, width * 0.56, height * 0.07);
}

/** A neon pylon with a pulsing core — Cyber Speedway's lamp post. */
function paintNeonPylon(ctx, x, baseY, height, theme, prop, elapsed, haze) {
  const pulse = 0.55 + 0.45 * Math.sin(elapsed * 3.4 + prop.phase);
  const width = Math.max(1.5, height * 0.055);
  ctx.fillStyle = hazedColor('#241a44', haze, theme);
  ctx.fillRect(x - width / 2, baseY - height, width, height);
  ctx.globalAlpha = ctx.globalAlpha * pulse;
  ctx.fillStyle = theme.rumbleLight;
  ctx.fillRect(x - width * 0.3, baseY - height * 0.98, width * 0.6, height * 0.96);
  ctx.fillStyle = theme.rumbleDark;
  ctx.fillRect(x - width * 1.6, baseY - height, width * 3.2, Math.max(1.5, height * 0.05));
  ctx.globalAlpha = 1;
}

/** A floating holographic banner for one of the six teams. */
function paintHologramBanner(ctx, x, baseY, height, theme, prop, elapsed, haze) {
  const float = Math.sin(elapsed * 1.6 + prop.phase) * height * 0.04;
  const width = height * 0.8;
  const top = baseY - height + float;
  ctx.globalAlpha = ctx.globalAlpha * 0.72;
  const colors = ['#2fd0ff', '#ff5ec4', '#8ef23a', '#ffdc1f'];
  ctx.fillStyle = colors[Math.floor(prop.phase * 4) % colors.length];
  ctx.fillRect(x - width / 2, top, width, height * 0.36);
  ctx.globalAlpha = ctx.globalAlpha / 0.72;
  ctx.strokeStyle = theme.barrierGlow;
  ctx.lineWidth = Math.max(1, height * 0.02);
  ctx.strokeRect(x - width / 2, top, width, height * 0.36);
  for (let line = 0; line < 4; line += 1) {
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - width * 0.4, top + height * (0.07 + line * 0.07), width * 0.8, Math.max(1, height * 0.018));
  }
  ctx.globalAlpha = 1;
}

/** A gantry arch spanning the verge. */
function paintArchGantry(ctx, x, baseY, height, theme, prop, elapsed, haze) {
  const width = height * 0.62;
  ctx.strokeStyle = hazedColor(theme.barrierLight, haze, theme);
  ctx.lineWidth = Math.max(1.5, height * 0.055);
  ctx.beginPath();
  ctx.moveTo(x - width / 2, baseY);
  ctx.lineTo(x - width / 2, baseY - height * 0.72);
  ctx.quadraticCurveTo(x, baseY - height * 1.05, x + width / 2, baseY - height * 0.72);
  ctx.lineTo(x + width / 2, baseY);
  ctx.stroke();
  ctx.fillStyle = hazedColor(theme.boostColor, haze, theme);
  ctx.beginPath();
  ctx.arc(x, baseY - height * 0.95, Math.max(1, height * 0.06), 0, Math.PI * 2);
  ctx.fill();
}

/** A saguaro cactus. */
function paintCactus(ctx, x, baseY, height, theme, prop, elapsed, haze) {
  const width = Math.max(1.5, height * 0.14);
  ctx.fillStyle = hazedColor('#3f7f42', haze, theme);
  ctx.fillRect(x - width / 2, baseY - height, width, height);
  ctx.fillRect(x - width * 1.9, baseY - height * 0.62, width * 1.6, width * 0.9);
  ctx.fillRect(x - width * 1.9, baseY - height * 0.62, width * 0.9, height * 0.3);
  ctx.fillRect(x + width * 0.4, baseY - height * 0.75, width * 1.5, width * 0.9);
  ctx.fillRect(x + width * 1.2, baseY - height * 0.75, width * 0.9, height * 0.36);
  ctx.fillStyle = hazedColor('#ff7ab0', haze, theme);
  ctx.beginPath();
  ctx.arc(x, baseY - height, width * 0.5, 0, Math.PI * 2);
  ctx.fill();
}

/** A weathered boulder stack. */
function paintCanyonRock(ctx, x, baseY, height, theme, prop, elapsed, haze) {
  ctx.fillStyle = hazedColor('#8a4a2e', haze, theme);
  ctx.beginPath();
  ctx.moveTo(x - height * 0.5, baseY);
  ctx.lineTo(x - height * 0.3, baseY - height * 0.72);
  ctx.lineTo(x + height * 0.08, baseY - height);
  ctx.lineTo(x + height * 0.42, baseY - height * 0.55);
  ctx.lineTo(x + height * 0.55, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = hazedColor('#b86a3e', haze, theme);
  ctx.beginPath();
  ctx.moveTo(x + height * 0.08, baseY - height);
  ctx.lineTo(x + height * 0.42, baseY - height * 0.55);
  ctx.lineTo(x + height * 0.55, baseY);
  ctx.lineTo(x + height * 0.2, baseY);
  ctx.closePath();
  ctx.fill();
}

/** Prop kind to painter. */
const PROP_PAINTERS = {
  palm: paintPalmTree,
  buoy: paintBuoy,
  stand: paintGrandstand,
  sign: paintTrackSign,
  pylon: paintNeonPylon,
  hologram: paintHologramBanner,
  arch: paintArchGantry,
  cactus: paintCactus,
  rock: paintCanyonRock,
};

/** The start/finish gantry, drawn over the line with the circuit's name on its banner. */
export function paintFinishGantry(ctx, view, camera, record, theme, track) {
  const left = projectOnRecord(camera, view, record, -1.35);
  const right = projectOnRecord(camera, view, record, 1.35);
  if (!left || !right) return;
  const height = 2400 * left.scale;
  if (height < 6) return;
  const top = left.y - height;
  ctx.fillStyle = hazedColor(theme.barrierDark, record.haze, theme);
  const postWidth = Math.max(2, height * 0.06);
  ctx.fillRect(left.x - postWidth / 2, left.y - height, postWidth, height);
  ctx.fillRect(right.x - postWidth / 2, right.y - height, postWidth, height);
  const bannerHeight = height * 0.26;
  ctx.fillStyle = hazedColor('#12151f', record.haze, theme);
  ctx.fillRect(left.x, top, right.x - left.x, bannerHeight);
  ctx.fillStyle = hazedColor(theme.boostColor, record.haze, theme);
  ctx.fillRect(left.x, top, right.x - left.x, Math.max(1.5, bannerHeight * 0.16));
  const label = 'SOLARA KART GP';
  const fontSize = bannerHeight * 0.52;
  if (fontSize > 5) {
    ctx.fillStyle = hazedColor('#ffffff', record.haze * 0.6, theme);
    ctx.font = `700 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, (left.x + right.x) / 2, top + bannerHeight * 0.58);
  }
  // Chequered trim under the banner.
  const squares = 20;
  const spanWidth = (right.x - left.x) / squares;
  for (let index = 0; index < squares; index += 1) {
    ctx.fillStyle = index % 2 === 0 ? '#f7f9ff' : '#14161d';
    ctx.fillRect(left.x + index * spanWidth, top + bannerHeight, spanWidth, Math.max(1.5, bannerHeight * 0.2));
  }
}
