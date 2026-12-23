// The chase camera and the one projection every painter shares. Points are projected with a plain
// pinhole lens: a world point's screen position is the vanishing point plus its offset from the
// camera, divided by its depth. Because each corner of the road is projected on its own, a banked
// corner really does lean and a crest really does hide the dip behind it.

import { ROAD, VIEW } from './config.js';
import { clamp, damp, lerp } from './mathx.js';
import { roadHeightAt } from './trackBuilder.js';

/** How far behind the kart the camera sits, and how high above the road. */
const CHASE_DISTANCE = 2600;
const CHASE_HEIGHT = 840;
/** The lens pulls in and the camera drops back while a boost is burning. */
const BOOST_ZOOM = 0.1;
const BOOST_DOLLY = 220;

/** A camera parked behind the grid. */
export function createChaseCamera() {
  return {
    z: -CHASE_DISTANCE,
    x: 0,
    y: CHASE_HEIGHT,
    distance: CHASE_DISTANCE,
    height: CHASE_HEIGHT,
    zoom: 1,
    shakeX: 0,
    shakeY: 0,
    lookBack: false,
    /** 0..1 — how much speed blur and how many speed lines the painters should lay on. */
    rush: 0,
  };
}

/**
 * Follow the player's kart. The lateral follow is deliberately lagged, so turning in swings the
 * camera wide and the kart slides visibly across the screen during a drift.
 */
export function updateChaseCamera(camera, race, dt) {
  const kart = race.playerKart;
  const boosting = kart.boostTimer > 0 ? 1 : 0;
  camera.distance = damp(camera.distance, CHASE_DISTANCE + boosting * BOOST_DOLLY, 3.5, dt);
  camera.height = damp(camera.height, CHASE_HEIGHT + kart.airHeight * 0.45, 4, dt);
  camera.zoom = damp(camera.zoom, 1 + boosting * BOOST_ZOOM, 3.2, dt);
  camera.z = kart.z - camera.distance;
  const wanted = kart.offset * ROAD.halfWidth * 0.82 + kart.yaw * 180;
  camera.x = damp(camera.x, wanted, 6.5, dt);
  camera.y = roadHeightAt(race.track, camera.z) + camera.height;
  const shake = Math.min(1, race.screenShake) * 26 + (kart.offRoad ? 7 : 0);
  camera.shakeX = Math.sin(race.elapsed * 61) * shake;
  camera.shakeY = Math.cos(race.elapsed * 47) * shake * 0.7;
  const speedFraction = clamp(kart.speed / 12400, 0, 1.5);
  camera.rush = damp(camera.rush, clamp((speedFraction - 0.72) / 0.6 + boosting * 0.55, 0, 1), 5, dt);
}

/** Point a camera at a stretch of track with no kart in it — the select screen's slow fly-by. */
export function parkCameraOnTrack(camera, track, z, lateral = 0) {
  camera.z = z;
  camera.x = lateral;
  camera.distance = CHASE_DISTANCE;
  camera.height = CHASE_HEIGHT + 120;
  camera.y = roadHeightAt(track, z) + camera.height;
  camera.zoom = 1;
  camera.shakeX = 0;
  camera.shakeY = 0;
  camera.rush = 0.2;
}

/** The per-frame screen numbers every painter needs: focal length, centre, horizon. */
export function createViewport(canvas, camera) {
  const focal = canvas.width * VIEW.focalRatio * camera.zoom;
  return {
    width: canvas.width,
    height: canvas.height,
    centerX: canvas.width / 2 + camera.shakeX,
    horizon: canvas.height * VIEW.horizonRatio + camera.shakeY,
    focal,
    nearClip: VIEW.nearClip,
    scaleToDesign: canvas.width / VIEW.designWidth,
  };
}

/**
 * Project a world point. Returns null when it is behind the near clip plane, otherwise its screen
 * position and the scale (screen pixels per world unit) to draw sprites at that depth.
 */
export function projectPoint(camera, view, worldX, worldY, worldZ) {
  const depth = worldZ - camera.z;
  if (depth <= view.nearClip) return null;
  const scale = view.focal / depth;
  return {
    x: view.centerX + (worldX - camera.x) * scale,
    y: view.horizon - (worldY - camera.y) * scale,
    scale,
    depth,
  };
}

/** 0 near the camera, 1 at the draw distance — how far a segment has sunk into the theme's haze. */
export function hazeAmountFor(depth) {
  const segments = depth / ROAD.segmentLength;
  return clamp(Math.pow(clamp(segments / ROAD.hazeDepth, 0, 1), 1.45), 0, 1);
}

/** A gentle up-and-down on the lens, so even a stationary grid shot is not dead still. */
export function idleCameraBob(seconds) {
  return lerp(-6, 6, (Math.sin(seconds * 1.7) + 1) / 2);
}
