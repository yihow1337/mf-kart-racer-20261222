// The conductor for one frame of racing. It calls the painters in the only order that works: sky,
// backdrop, then the road walked back to front with every sprite standing on a segment painted as
// that segment is reached, then the particles, the speed rush, and the HUD on top.
//
// Sorting is the whole trick. Karts, crates, bolts, slicks and roadside props are bucketed by the
// segment they stand on, so the ribbon walk draws them in depth order for free — a rival two corners
// ahead is painted before the crest that should hide it.

import { ROAD } from './config.js';
import { clamp, wrapIndex } from './mathx.js';
import { createViewport, projectPoint } from './camera.js';
import {
  paintSky,
  paintSpeedRush,
  paintTrackRibbon,
  projectOnTrack,
  projectTrackRibbon,
  spriteHazeAt,
} from './roadPainter.js';
import { paintBackdrop, paintFinishGantry, paintRoadsideProp } from './scenery.js';
import { paintKart } from './kartPainter.js';
import { paintHexBolt, paintItemCrate, paintPulseFlash, paintSlickPod } from './itemPainter.js';
import { paintParticles } from './particles.js';
import { paintControlHint, paintRaceHud } from './hud.js';
import { paintMinimap } from './minimap.js';

/** Which segment of the ring a world distance stands on. */
function segmentIndexOf(track, z) {
  return wrapIndex(Math.floor(z / ROAD.segmentLength), track.segmentCount);
}

/** Bucket everything that stands on the road by segment index, ready for the ribbon walk. */
function bucketSpritesBySegment(race) {
  const track = race.track;
  const buckets = new Map();
  const push = (index, item) => {
    const list = buckets.get(index);
    if (list) list.push(item);
    else buckets.set(index, [item]);
  };
  for (const kart of race.karts) push(segmentIndexOf(track, kart.z), { kind: 'kart', kart });
  for (const crate of track.crates) {
    if (crate.active) push(wrapIndex(crate.segment, track.segmentCount), { kind: 'crate', crate });
  }
  for (const bolt of race.field.bolts) push(segmentIndexOf(track, bolt.z), { kind: 'bolt', bolt });
  for (const slick of race.field.slicks) push(segmentIndexOf(track, slick.z), { kind: 'slick', slick });
  return buckets;
}

/** Paint one sprite standing on the segment currently being drawn. */
function paintSpriteOnSegment(ctx, view, camera, race, item, elapsed) {
  const track = race.track;
  if (item.kind === 'kart') {
    const kart = item.kart;
    const lift = kart.airHeight + (kart.hopTimer > 0 ? Math.sin((1 - kart.hopTimer / 0.28) * Math.PI) * 95 : 0);
    const point = projectOnTrack(camera, view, track, kart.z, kart.offset, lift);
    if (!point) return;
    paintKart(ctx, view, kart, point, track.theme, elapsed, {
      haze: spriteHazeAt(point.depth),
      nameTag: !kart.isPlayer,
    });
    return;
  }
  if (item.kind === 'crate') {
    const crate = item.crate;
    const point = projectOnTrack(camera, view, track, crate.segment * ROAD.segmentLength, crate.offset, 0);
    if (point) paintItemCrate(ctx, point, elapsed, track.theme, crate.spin);
    return;
  }
  if (item.kind === 'bolt') {
    const bolt = item.bolt;
    const point = projectOnTrack(camera, view, track, bolt.z, bolt.offset, 120);
    if (point) paintHexBolt(ctx, point, bolt, elapsed);
    return;
  }
  const slick = item.slick;
  const point = projectOnTrack(camera, view, track, slick.z, slick.offset, 8);
  if (point) paintSlickPod(ctx, point, slick, elapsed);
}

/**
 * Draw one frame of the race. `visuals` carries the particle field, the elapsed clock the painters
 * animate against, and the optional centre banner.
 */
export function renderRaceFrame(ctx, canvas, race, camera, visuals) {
  const view = createViewport(canvas, camera);
  const track = race.track;
  const elapsed = visuals.elapsed;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  paintSky(ctx, view, track.theme, elapsed, camera.x);
  paintBackdrop(ctx, view, track.theme, camera.x, elapsed);

  const ribbon = projectTrackRibbon(track, camera, view);
  const sprites = bucketSpritesBySegment(race);
  paintTrackRibbon(ctx, view, camera, track, ribbon, elapsed, (record) => {
    const props = track.propsBySegment.get(record.segment.index);
    if (props) for (const prop of props) paintRoadsideProp(ctx, view, camera, record, prop, track.theme, elapsed);
    if (record.segment.index === track.startLineSegment) {
      paintFinishGantry(ctx, view, camera, record, track.theme, track);
    }
    const standing = sprites.get(record.segment.index);
    if (standing) for (const item of standing) paintSpriteOnSegment(ctx, view, camera, race, item, elapsed);
  });

  paintParticles(ctx, view, camera, track, visuals.particleField);
  paintSpeedRush(ctx, view, camera.rush, track.theme);
  for (const flash of race.field.flashes) paintPulseFlash(ctx, view, clamp(flash.life / 0.6, 0, 1));

  if (visuals.showHud !== false) {
    paintRaceHud(ctx, view, race, elapsed, visuals.banner);
    paintMinimap(ctx, view, race, view.scaleToDesign);
    paintControlHint(ctx, view, visuals.controlHintAlpha ?? 0);
  }
  return view;
}

/**
 * Draw the track alone, with no karts and no HUD — the live backdrop the title and select screens
 * sit over. The camera is already parked by `parkCameraOnTrack`.
 */
export function renderTrackPreview(ctx, canvas, track, camera, elapsed) {
  const view = createViewport(canvas, camera);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  paintSky(ctx, view, track.theme, elapsed, camera.x);
  paintBackdrop(ctx, view, track.theme, camera.x, elapsed);
  const ribbon = projectTrackRibbon(track, camera, view);
  paintTrackRibbon(ctx, view, camera, track, ribbon, elapsed, (record) => {
    const props = track.propsBySegment.get(record.segment.index);
    if (props) for (const prop of props) paintRoadsideProp(ctx, view, camera, record, prop, track.theme, elapsed);
    if (record.segment.index === track.startLineSegment) {
      paintFinishGantry(ctx, view, camera, record, track.theme, track);
    }
    const crates = track.cratesBySegment.get(record.segment.index);
    if (crates) {
      for (const crate of crates) {
        const point = projectOnTrack(camera, view, track, crate.segment * ROAD.segmentLength, crate.offset, 0);
        if (point) paintItemCrate(ctx, point, elapsed, track.theme, crate.spin);
      }
    }
  });
  paintSpeedRush(ctx, view, 0.12, track.theme);
  return view;
}

/** A darkening wash under a menu, so white text stays readable over a bright circuit. */
export function paintScrim(ctx, canvas, strength, tint = '6, 9, 20') {
  ctx.fillStyle = `rgba(${tint}, ${strength})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

/** Project a point for a caller outside the painters (the shots autopilot uses it for framing). */
export function projectForScene(camera, canvas, worldX, worldY, worldZ) {
  return projectPoint(camera, createViewport(canvas, camera), worldX, worldY, worldZ);
}
