// Paints the road. The ring of segments is walked once per frame, from the camera outward, and each
// segment's four corners are projected separately, so a banked corner leans and a crest hides the
// dip behind it. The walk is painted back to front, which sorts the hills correctly for free.
//
// Everything the frame needs from that walk — the screen position of each segment and the lateral
// offset of its centre line — is left on the segment, so the kart, item and particle painters can
// place a sprite on the road without projecting the road a second time.

import { ROAD, PICKUPS, VIEW } from './config.js';
import { clamp, lerp, wrapIndex } from './mathx.js';
import { mixColors, withAlpha } from './palette.js';
import { hazeAmountFor, projectPoint } from './camera.js';
import { bankLiftAt, roadHalfWidthOf, roadHeightAt, segmentAt } from './trackBuilder.js';

/** Colour mixing is memoised per (colour, theme, haze step): the walk asks for it a thousand times. */
const hazeCache = new Map();

/** `color` faded into the theme's haze by `haze` (0..1), quantised so the cache stays small. */
export function hazedColor(color, haze, theme) {
  const step = Math.round(clamp(haze, 0, 1) * 20);
  const key = `${color}|${theme.haze}|${step}`;
  let found = hazeCache.get(key);
  if (found === undefined) {
    found = mixColors(color, theme.haze, step / 20);
    hazeCache.set(key, found);
  }
  return found;
}

/** Fill the quad through four projected points. */
function fillQuad(ctx, a, b, c, d, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fill();
}

/**
 * Project a point on a segment's surface: `offset` across the road (1.0 is the white line), at the
 * near or far end of the record, with the camber lifting it.
 */
function projectSurfaceEdge(camera, view, record, offset, end) {
  const segment = end === 'near' ? record.segment : record.nextSegment;
  const centerX = end === 'near' ? record.centerX : record.nextCenterX;
  const z = end === 'near' ? record.nearZ : record.farZ;
  return projectPoint(
    camera,
    view,
    centerX + offset * roadHalfWidthOf(segment),
    segment.y + bankLiftAt(segment, offset),
    z,
  );
}

/**
 * Walk the segment ring outward from the camera and project it. Returns the visible records in
 * near-to-far order; the painters iterate it backwards.
 *
 * The centre line is accumulated the way a road integrates its own curvature: each segment's curve
 * bends the direction and the direction shifts the centre. That is what makes the road snake.
 */
export function projectTrackRibbon(track, camera, view) {
  const baseIndex = Math.floor(camera.z / ROAD.segmentLength);
  const basePercent = camera.z / ROAD.segmentLength - baseIndex;
  const baseSegment = track.segments[wrapIndex(baseIndex, track.segmentCount)];
  let centerX = 0;
  let drift = -baseSegment.curve * basePercent;
  const records = [];
  for (let step = 0; step < ROAD.drawDistance; step += 1) {
    const index = baseIndex + step;
    const segment = track.segments[wrapIndex(index, track.segmentCount)];
    const nextSegment = track.segments[wrapIndex(index + 1, track.segmentCount)];
    const nearZ = index * ROAD.segmentLength;
    const nextCenterX = centerX + drift + segment.curve;
    // Remember where this segment sits laterally, for every sprite standing on it.
    segment.viewX = centerX;
    segment.viewStamp = camera.z;
    const record = {
      segment,
      nextSegment,
      step,
      centerX,
      nextCenterX,
      nearZ,
      farZ: nearZ + ROAD.segmentLength,
    };
    record.nearLeft = projectSurfaceEdge(camera, view, record, -1, 'near');
    record.nearRight = projectSurfaceEdge(camera, view, record, 1, 'near');
    record.farLeft = projectSurfaceEdge(camera, view, record, -1, 'far');
    record.farRight = projectSurfaceEdge(camera, view, record, 1, 'far');
    record.nearCenter = projectPoint(camera, view, centerX, segment.y, nearZ);
    record.farCenter = projectPoint(camera, view, nextCenterX, nextSegment.y, record.farZ);
    record.haze = hazeAmountFor(record.farCenter ? record.farCenter.depth : record.farZ - camera.z);
    if (record.nearLeft && record.nearRight && record.farLeft && record.farRight) records.push(record);
    centerX = nextCenterX;
    drift += segment.curve;
  }
  return records;
}

/** The sky: a three-stop gradient, the theme's sun with its glow, and a drift of cloud. */
export function paintSky(ctx, view, theme, elapsed, driftX) {
  const skyBottom = view.horizon + view.height * 0.14;
  const gradient = ctx.createLinearGradient(0, 0, 0, skyBottom);
  gradient.addColorStop(0, theme.skyTop);
  gradient.addColorStop(0.58, theme.skyMid);
  gradient.addColorStop(1, theme.skyLow);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, view.width, skyBottom);

  const sunX = theme.sunX * view.width - (Number.isFinite(driftX) ? driftX : 0) * 0.05;
  const sunY = view.horizon - view.height * theme.sunHeight;
  const radius = view.height * (theme.id === 'canyon' ? 0.165 : 0.072);
  const glow = ctx.createRadialGradient(sunX, sunY, radius * 0.2, sunX, sunY, radius * 4.4);
  glow.addColorStop(0, withAlpha(theme.sunGlow, 0.9));
  glow.addColorStop(0.38, withAlpha(theme.sunGlow, 0.32));
  glow.addColorStop(1, withAlpha(theme.sunGlow, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - radius * 4.4, sunY - radius * 4.4, radius * 8.8, radius * 8.8);
  ctx.fillStyle = theme.sunColor;
  ctx.beginPath();
  ctx.arc(sunX, sunY, radius, 0, Math.PI * 2);
  ctx.fill();
  if (theme.id === 'canyon') {
    // Retro sun: dark bands cut across the low disc.
    ctx.fillStyle = withAlpha(theme.skyMid, 0.8);
    for (let band = 0; band < 5; band += 1) {
      ctx.fillRect(sunX - radius, sunY + radius * (0.08 + band * 0.21), radius * 2, radius * 0.06 + band * 1.4);
    }
  }

  ctx.globalAlpha = theme.cloudAlpha;
  ctx.fillStyle = theme.cloud;
  for (let index = 0; index < 8; index += 1) {
    const spread = view.width * 1.5;
    const x = ((index * 311 + elapsed * 7 - driftX * 0.025) % spread + spread) % spread - view.width * 0.25;
    const y = view.horizon - view.height * (0.13 + ((index * 37) % 21) / 95);
    const w = view.width * (0.07 + ((index * 53) % 11) / 95);
    const h = w * 0.18;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + w * 0.42, y - h * 0.72, w * 0.52, h * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** One segment of road: ground band, verge, asphalt, rumble strips, centre dashes and shortcut. */
function paintSegmentSurface(ctx, view, camera, record, theme, lightOn) {
  const { nearLeft, nearRight, farLeft, farRight, nearCenter, farCenter, haze } = record;
  if (nearCenter && farCenter && nearCenter.y > farCenter.y) {
    ctx.fillStyle = hazedColor(lightOn ? theme.groundLight : theme.groundDark, haze, theme);
    ctx.fillRect(0, farCenter.y, view.width, nearCenter.y - farCenter.y + 1.5);
  }

  const vergeSpan = 1 + ROAD.shoulderWidth;
  const nl = projectSurfaceEdge(camera, view, record, -vergeSpan, 'near');
  const nr = projectSurfaceEdge(camera, view, record, vergeSpan, 'near');
  const fl = projectSurfaceEdge(camera, view, record, -vergeSpan, 'far');
  const fr = projectSurfaceEdge(camera, view, record, vergeSpan, 'far');
  if (nl && nr && fl && fr) {
    fillQuad(ctx, nl, nr, fr, fl, hazedColor(lightOn ? theme.vergeLight : theme.vergeDark, haze, theme));
  }

  fillQuad(ctx, nearLeft, nearRight, farRight, farLeft,
    hazedColor(lightOn ? theme.roadLight : theme.roadDark, haze, theme));

  const rumbleColor = hazedColor(lightOn ? theme.rumbleLight : theme.rumbleDark, haze, theme);
  for (const side of [-1, 1]) {
    const inner = projectSurfaceEdge(camera, view, record, side * (1 - ROAD.rumbleFraction), 'near');
    const innerFar = projectSurfaceEdge(camera, view, record, side * (1 - ROAD.rumbleFraction), 'far');
    const outer = side < 0 ? nearLeft : nearRight;
    const outerFar = side < 0 ? farLeft : farRight;
    if (inner && innerFar) fillQuad(ctx, inner, outer, outerFar, innerFar, rumbleColor);
  }

  if (lightOn && record.step % 2 === 0) {
    const a = projectSurfaceEdge(camera, view, record, -0.024, 'near');
    const b = projectSurfaceEdge(camera, view, record, 0.024, 'near');
    const c = projectSurfaceEdge(camera, view, record, 0.024, 'far');
    const d = projectSurfaceEdge(camera, view, record, -0.024, 'far');
    if (a && b && c && d) fillQuad(ctx, a, b, c, d, hazedColor(theme.laneColor, haze * 0.8, theme));
  }

  const cut = record.segment.shortcut;
  if (cut) {
    const a = projectSurfaceEdge(camera, view, record, cut.offset - cut.halfWidth, 'near');
    const b = projectSurfaceEdge(camera, view, record, cut.offset + cut.halfWidth, 'near');
    const c = projectSurfaceEdge(camera, view, record, cut.offset + cut.halfWidth, 'far');
    const d = projectSurfaceEdge(camera, view, record, cut.offset - cut.halfWidth, 'far');
    if (a && b && c && d) {
      fillQuad(ctx, a, b, c, d, hazedColor(cut.surface, haze, theme));
      if (record.step % 4 === 0) {
        ctx.globalAlpha = 0.3 * (1 - haze);
        fillQuad(ctx, a, b, c, d, theme.boostGlow);
        ctx.globalAlpha = 1;
      }
    }
  }
}

/** The guard wall along both edges, extruded straight up from the asphalt. */
function paintBarriers(ctx, record, theme) {
  for (const side of [-1, 1]) {
    const baseNear = side < 0 ? record.nearLeft : record.nearRight;
    const baseFar = side < 0 ? record.farLeft : record.farRight;
    if (!baseNear || !baseFar) continue;
    const liftNear = ROAD.barrierHeight * baseNear.scale;
    const liftFar = ROAD.barrierHeight * baseFar.scale;
    ctx.fillStyle = hazedColor(record.step % 2 === 0 ? theme.barrierLight : theme.barrierDark, record.haze, theme);
    ctx.beginPath();
    ctx.moveTo(baseNear.x, baseNear.y);
    ctx.lineTo(baseFar.x, baseFar.y);
    ctx.lineTo(baseFar.x, baseFar.y - liftFar);
    ctx.lineTo(baseNear.x, baseNear.y - liftNear);
    ctx.closePath();
    ctx.fill();
    // A lit cap along the top reads as a glowing rail at night and a kerb by day.
    ctx.strokeStyle = hazedColor(theme.barrierGlow, record.haze * 0.9, theme);
    ctx.lineWidth = Math.max(1, liftNear * 0.16);
    ctx.beginPath();
    ctx.moveTo(baseNear.x, baseNear.y - liftNear);
    ctx.lineTo(baseFar.x, baseFar.y - liftFar);
    ctx.stroke();
  }
}

/** A boost chevron, drawn flat on the asphalt and pulsing. */
function paintBoostChevron(ctx, view, camera, record, pad, theme, elapsed) {
  const pulse = 0.5 + 0.5 * Math.sin(elapsed * 7 + pad.offset * 3 + record.segment.index);
  const half = PICKUPS.padHalfWidth;
  const a = projectSurfaceEdge(camera, view, record, pad.offset - half, 'near');
  const b = projectSurfaceEdge(camera, view, record, pad.offset + half, 'near');
  const c = projectSurfaceEdge(camera, view, record, pad.offset + half * 0.4, 'far');
  const d = projectSurfaceEdge(camera, view, record, pad.offset - half * 0.4, 'far');
  if (!a || !b || !c || !d) return;
  const visible = 1 - record.haze * 0.75;
  ctx.globalAlpha = (0.5 + pulse * 0.45) * visible;
  fillQuad(ctx, a, b, c, d, theme.boostColor);
  const inner = [
    projectSurfaceEdge(camera, view, record, pad.offset - half * 0.55, 'near'),
    projectSurfaceEdge(camera, view, record, pad.offset + half * 0.55, 'near'),
    projectSurfaceEdge(camera, view, record, pad.offset + half * 0.16, 'far'),
    projectSurfaceEdge(camera, view, record, pad.offset - half * 0.16, 'far'),
  ];
  if (inner.every(Boolean)) {
    ctx.globalAlpha = (0.45 + pulse * 0.55) * visible;
    fillQuad(ctx, inner[0], inner[1], inner[2], inner[3], theme.boostGlow);
  }
  ctx.globalAlpha = 1;
}

/** The chequered start/finish line, painted across the asphalt. */
function paintStartLine(ctx, view, camera, record) {
  const squares = 16;
  for (let index = 0; index < squares; index += 1) {
    const from = -1 + (2 * index) / squares;
    const to = -1 + (2 * (index + 1)) / squares;
    const a = projectSurfaceEdge(camera, view, record, from, 'near');
    const b = projectSurfaceEdge(camera, view, record, to, 'near');
    const c = projectSurfaceEdge(camera, view, record, to, 'far');
    const d = projectSurfaceEdge(camera, view, record, from, 'far');
    if (!a || !b || !c || !d) continue;
    fillQuad(ctx, a, b, c, d, (index + record.step) % 2 === 0 ? '#14161d' : '#f7f9ff');
  }
}

/**
 * Paint the whole ribbon back to front: ground, road, furniture and barriers, then hand each
 * segment to `paintPerSegment` so sprites standing on it are drawn in the same depth order.
 */
export function paintTrackRibbon(ctx, view, camera, track, ribbon, elapsed, paintPerSegment) {
  const theme = track.theme;
  for (let index = ribbon.length - 1; index >= 0; index -= 1) {
    const record = ribbon[index];
    const lightOn = Math.floor(record.segment.index / 3) % 2 === 0;
    paintSegmentSurface(ctx, view, camera, record, theme, lightOn);
    const pads = track.padsBySegment.get(record.segment.index);
    if (pads) for (const pad of pads) paintBoostChevron(ctx, view, camera, record, pad, theme, elapsed);
    if (record.segment.index <= 1) paintStartLine(ctx, view, camera, record);
    paintBarriers(ctx, record, theme);
    if (paintPerSegment) paintPerSegment(record);
  }
}

/** Streaks drawn over the frame at speed, and the vignette that frames every shot. */
export function paintSpeedRush(ctx, view, rush, theme) {
  if (rush > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const lines = Math.floor(16 + rush * 40);
    for (let index = 0; index < lines; index += 1) {
      const angle = (index / lines) * Math.PI * 2 + index * 0.37;
      const radius = view.width * (0.26 + ((index * 17) % 23) / 55);
      const length = view.width * 0.05 * (0.4 + rush);
      ctx.strokeStyle = withAlpha(theme.boostGlow, 0.06 + rush * 0.26);
      ctx.lineWidth = 2 + rush * 3;
      ctx.beginPath();
      ctx.moveTo(view.centerX + Math.cos(angle) * radius, view.horizon + Math.sin(angle) * radius * 0.62);
      ctx.lineTo(view.centerX + Math.cos(angle) * (radius + length), view.horizon + Math.sin(angle) * (radius + length) * 0.62);
      ctx.stroke();
    }
    ctx.restore();
  }
  const vignette = ctx.createRadialGradient(
    view.width / 2, view.height * 0.52, view.height * 0.34,
    view.width / 2, view.height * 0.52, view.height * 1,
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, `rgba(0,0,0,${0.32 + rush * 0.12})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, view.width, view.height);
}

/**
 * Project a sprite standing on the road at world distance `z`, `offset` across it and `lift` above
 * it. This is how every kart, crate, bolt and roadside prop finds its place on screen, reusing the
 * centre line the ribbon walk already worked out.
 */
export function projectOnTrack(camera, view, track, z, offset, lift = 0) {
  const segment = segmentAt(track, z);
  return projectPoint(
    camera,
    view,
    centerXAtDistance(track, z) + offset * roadHalfWidthOf(segment),
    roadHeightAt(track, z) + bankLiftAt(segment, offset) + lift,
    z,
  );
}

/** Project a point on the surface of a segment currently being painted, by offset across the road. */
export function projectOnRecord(camera, view, record, offset, lift = 0) {
  const point = projectSurfaceEdge(camera, view, record, offset, 'near');
  if (!point || lift === 0) return point;
  return { ...point, y: point.y - lift * point.scale };
}

/** The scale a sprite `depth` away is drawn at, matching the road's own perspective. */
export function spriteScaleAt(view, depth) {
  return view.focal / Math.max(depth, VIEW.nearClip);
}

/** A soft elliptical shadow under a sprite, sized to its footprint. */
export function paintGroundShadow(ctx, x, y, width, alpha) {
  ctx.fillStyle = `rgba(6, 10, 18, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, width * 0.5, width * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** How far into the haze a sprite at this depth has sunk. */
export function spriteHazeAt(depth) {
  return hazeAmountFor(depth) * 0.85;
}

/** The lateral centre of the road at a distance, interpolated between the two segments it spans. */
export function centerXAtDistance(track, z) {
  const whole = Math.floor(z / ROAD.segmentLength);
  const segment = track.segments[wrapIndex(whole, track.segmentCount)];
  const next = track.segments[wrapIndex(whole + 1, track.segmentCount)];
  if (segment.viewX === undefined || next.viewX === undefined) return 0;
  return lerp(segment.viewX, next.viewX, z / ROAD.segmentLength - whole);
}
