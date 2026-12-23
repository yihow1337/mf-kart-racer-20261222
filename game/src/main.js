// The entry point: it owns the canvas, the fixed-step loop and the three screens (select, race,
// results), and it is the only place that wires the parts together — input into the race, the race's
// events into sound and particles, and the whole lot into the renderer.
//
// The loop runs physics at a fixed 120 Hz and draws once per animation frame, so the handling feels
// the same on any monitor and a replay of the same seed plays out identically.

import { RACE } from './config.js';
import { clamp } from './mathx.js';
import { UI } from './palette.js';
import { CIRCUITS } from './circuits.js';
import { KART_ROSTER } from './karts.js';
import { buildTrack } from './trackBuilder.js';
import { buildResultsTable, createRace, updateRace } from './race.js';
import { createChaseCamera, parkCameraOnTrack, updateChaseCamera } from './camera.js';
import { createParticleField, clearParticles, spawnBoostTrail, spawnDirtPlume, spawnDriftSparks,
  spawnImpactBurst, spawnLandingDust, spawnPickupRing, updateParticles } from './particles.js';
import { renderRaceFrame, renderTrackPreview, paintScrim } from './sceneRenderer.js';
import { paintResultsScreen, paintSelectScreen } from './screens.js';
import { createInputState, endInputFrame, idleControls, isPointerInside, readRaceControls,
  wasActionPressed } from './input.js';
import * as sfx from './audio.js';
import { applyShotScene, SHOT_SCENES } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });

/**
 * Keep the canvas the size of the window, in CSS pixels, with no upscaling blur. Writing width or
 * height wipes the canvas, so it is only written when the size really changed.
 */
function resizeCanvasToWindow() {
  const width = Math.max(640, Math.floor(window.innerWidth));
  const height = Math.max(400, Math.floor(window.innerHeight));
  if (canvas.width === width && canvas.height === height) return false;
  canvas.width = width;
  canvas.height = height;
  return true;
}

/** Build every circuit once: the select screen shows all three outlines and races one of them. */
function buildCircuitPreviews(seed) {
  const previews = {};
  for (const circuit of CIRCUITS) previews[circuit.id] = buildTrack(circuit, seed);
  return previews;
}

/** The whole game in one object. */
function createGame(seed) {
  return {
    screen: 'select',
    selection: { circuitIndex: 0, kartIndex: 0 },
    previews: buildCircuitPreviews(seed),
    race: null,
    camera: createChaseCamera(),
    particleField: createParticleField(),
    audio: sfx.createAudioEngine(),
    input: createInputState(canvas),
    elapsed: 0,
    screenSeconds: 0,
    banner: null,
    hintSeconds: 5,
    seed,
    pointerAreas: null,
    resultsTable: null,
  };
}

/** Post a centre banner for a couple of seconds. */
function showBanner(game, text, subtitle, color, seconds = 1.6) {
  game.banner = { text, subtitle, color, seconds, pulse: 1 };
}

/** Leave the menu and drop the field onto the grid. */
function startSelectedRace(game) {
  const circuit = CIRCUITS[game.selection.circuitIndex];
  const kart = KART_ROSTER[game.selection.kartIndex];
  game.race = createRace({
    circuit,
    circuitId: circuit.id,
    playerKartId: kart.id,
    seed: game.seed,
    laps: RACE.laps,
  });
  clearParticles(game.particleField);
  game.camera = createChaseCamera();
  game.screen = 'race';
  game.screenSeconds = 0;
  game.hintSeconds = 5;
  game.banner = null;
  game.resultsTable = null;
  sfx.resumeAudio(game.audio);
}

/** Turn one frame of race events into sound, particles and banners. */
function reactToRaceEvents(game, events) {
  const race = game.race;
  const field = game.particleField;
  const theme = race.track.theme;
  for (const event of events) {
    const kart = event.kart;
    const isPlayer = kart && kart.isPlayer;
    switch (event.type) {
      case 'crate':
        spawnPickupRing(field, event.z, event.offset, theme.boostGlow);
        if (isPlayer) sfx.playCratePickup(game.audio);
        break;
      case 'pad':
        spawnPickupRing(field, event.z, event.offset, theme.boostColor);
        if (isPlayer) sfx.playBoostWhoosh(game.audio);
        break;
      case 'driftTier':
        if (isPlayer) sfx.playDriftTierChime(game.audio, event.tier);
        break;
      case 'driftBoost':
        if (isPlayer) sfx.playBoostWhoosh(game.audio);
        break;
      case 'wall':
        spawnImpactBurst(field, kart.z, kart.offset, '#ffd24a', 8);
        if (isPlayer) sfx.playWallScrape(game.audio);
        break;
      case 'spin':
        spawnImpactBurst(field, kart.z, kart.offset, event.cause === 'slick' ? '#b45cff' : '#ff8a1e');
        if (isPlayer) {
          sfx.playSpinOut(game.audio);
          showBanner(game, 'SPUN OUT', event.cause === 'slick' ? 'SLICK POD' : 'HEX BOLT', UI.bad, 1.1);
        } else {
          sfx.playImpactThud(game.audio);
        }
        break;
      case 'blocked':
        spawnImpactBurst(field, kart.z, kart.offset, '#4bf2a2', 10);
        sfx.playShieldBlock(game.audio);
        if (isPlayer) showBanner(game, 'AEGIS HELD', 'SHIELD SPENT', UI.good, 1);
        break;
      case 'itemUsed':
        if (event.itemId === 'hexBolt' || event.itemId === 'tripleHex') sfx.playBoltLaunch(game.audio);
        else if (event.itemId === 'staticPulse') {
          sfx.playStaticPulse(game.audio);
          if (isPlayer) showBanner(game, 'STATIC PULSE', 'EVERY KART AHEAD SLOWED', '#ffe94a', 1.3);
        } else if (event.itemId === 'boostCell') sfx.playBoostWhoosh(game.audio);
        else sfx.playItemLock(game.audio);
        break;
      case 'lap':
        if (isPlayer) {
          sfx.playLapChime(game.audio);
          const finalLap = event.lap === race.laps;
          showBanner(game, finalLap ? 'FINAL LAP' : `LAP ${event.lap}`,
            `LAST LAP ${event.seconds.toFixed(2)}s`, finalLap ? UI.bad : UI.accent, 1.5);
        }
        break;
      case 'land':
        spawnLandingDust(field, kart, theme.vergeDark);
        if (isPlayer) sfx.playImpactThud(game.audio);
        break;
      case 'launch':
        if (isPlayer) sfx.playBoostWhoosh(game.audio);
        break;
      case 'light':
        sfx.playCountdownBeep(game.audio, event.light);
        break;
      case 'go':
        sfx.playStartChime(game.audio);
        break;
      case 'launchBoost':
        showBanner(game, 'PERFECT LAUNCH', 'TURBO OFF THE LINE', UI.good, 1.4);
        break;
      case 'bogged':
        showBanner(game, 'BOGGED DOWN', 'TOO EARLY ON THE THROTTLE', UI.bad, 1.4);
        break;
      case 'finish':
        if (isPlayer) sfx.playFinishFanfare(game.audio, event.place === 1);
        break;
      case 'raceOver':
        game.resultsTable = buildResultsTable(race);
        break;
      default:
        break;
    }
  }
}

/** Sparks, flames and dust that depend on what a kart is doing right now, not on an event. */
function spawnContinuousEffects(game, dt) {
  const race = game.race;
  for (const kart of race.karts) {
    if (kart.driftActive && kart.speed > 3000) spawnDriftSparks(game.particleField, kart, dt);
    if (kart.boostTimer > 0) spawnBoostTrail(game.particleField, kart);
    if (kart.offRoad && kart.speed > 1500) spawnDirtPlume(game.particleField, kart, race.track.theme.vergeDark);
  }
}

/** Menu navigation, on the keyboard and with the mouse. */
function updateSelectScreen(game, dt) {
  const input = game.input;
  const selection = game.selection;
  let moved = false;
  if (wasActionPressed(input, 'down')) {
    selection.circuitIndex = (selection.circuitIndex + 1) % CIRCUITS.length;
    moved = true;
  }
  if (wasActionPressed(input, 'up')) {
    selection.circuitIndex = (selection.circuitIndex + CIRCUITS.length - 1) % CIRCUITS.length;
    moved = true;
  }
  if (wasActionPressed(input, 'right')) {
    selection.kartIndex = (selection.kartIndex + 1) % KART_ROSTER.length;
    moved = true;
  }
  if (wasActionPressed(input, 'left')) {
    selection.kartIndex = (selection.kartIndex + KART_ROSTER.length - 1) % KART_ROSTER.length;
    moved = true;
  }
  const areas = game.pointerAreas;
  if (areas && input.mouseClicked) {
    for (const area of areas.circuitAreas) {
      if (isPointerInside(input, area.x, area.y, area.width, area.height)) {
        selection.circuitIndex = area.circuitIndex;
        moved = true;
      }
    }
    for (const area of areas.kartAreas) {
      if (isPointerInside(input, area.x, area.y, area.width, area.height)) {
        selection.kartIndex = area.kartIndex;
        moved = true;
      }
    }
    if (isPointerInside(input, areas.start.x, areas.start.y, areas.start.width, areas.start.height)) {
      sfx.resumeAudio(game.audio);
      startSelectedRace(game);
      return;
    }
  }
  if (moved) {
    sfx.resumeAudio(game.audio);
    sfx.playMenuBlip(game.audio);
  }
  if (wasActionPressed(input, 'confirm') || wasActionPressed(input, 'throttle')) {
    startSelectedRace(game);
    return;
  }
  // Drift the preview camera slowly along the chosen circuit.
  const track = game.previews[CIRCUITS[selection.circuitIndex].id];
  game.camera.previewZ = (game.camera.previewZ ?? 0) + dt * 3400;
  parkCameraOnTrack(game.camera, track, game.camera.previewZ, Math.sin(game.elapsed * 0.3) * 420);
}

/** One fixed physics step of whatever screen is up. */
function stepGame(game, dt) {
  game.elapsed += dt;
  game.screenSeconds += dt;
  if (game.banner) {
    game.banner.seconds -= dt;
    if (game.banner.seconds <= 0) game.banner = null;
  }
  if (game.screen === 'select') {
    updateSelectScreen(game, dt);
    return;
  }
  const race = game.race;
  const controls = game.screen === 'race' ? readRaceControls(game.input) : idleControls();
  const events = updateRace(race, controls, dt);
  reactToRaceEvents(game, events);
  spawnContinuousEffects(game, dt);
  updateParticles(game.particleField, dt);
  updateChaseCamera(game.camera, race, dt);
  game.hintSeconds = Math.max(0, game.hintSeconds - dt);
  sfx.updateEngineSound(game.audio, race.playerKart, clamp(race.playerKart.speed / 12400, 0, 1.5));
  if (game.screen === 'race' && race.state === 'finished' && game.resultsTable) {
    game.screen = 'results';
    game.screenSeconds = 0;
  }
}

/** Draw whichever screen is up. */
function renderGame(game) {
  if (game.screen === 'select') {
    const track = game.previews[CIRCUITS[game.selection.circuitIndex].id];
    renderTrackPreview(ctx, canvas, track, game.camera, game.elapsed);
    paintScrim(ctx, canvas, 0.42);
    game.pointerAreas = paintSelectScreen(ctx, canvas, game.selection, game.previews, game.elapsed, {
      overStart: game.pointerAreas
        ? isPointerInside(game.input, game.pointerAreas.start.x, game.pointerAreas.start.y,
          game.pointerAreas.start.width, game.pointerAreas.start.height)
        : false,
    });
    return;
  }
  const showHud = game.screen === 'race';
  renderRaceFrame(ctx, canvas, game.race, game.camera, {
    elapsed: game.elapsed,
    particleField: game.particleField,
    banner: game.banner,
    showHud,
    controlHintAlpha: clamp(game.hintSeconds, 0, 1) * (game.race.state === 'racing' ? 1 : 0),
  });
  if (game.screen === 'results') {
    paintScrim(ctx, canvas, 0.55);
    const results = game.resultsTable ?? buildResultsTable(game.race);
    const pointer = game.pointerAreas ?? {};
    game.pointerAreas = paintResultsScreen(ctx, canvas, game.race, results, game.elapsed, {
      overReplay: pointer.replay
        ? isPointerInside(game.input, pointer.replay.x, pointer.replay.y, pointer.replay.width, pointer.replay.height)
        : false,
      overChange: pointer.change
        ? isPointerInside(game.input, pointer.change.x, pointer.change.y, pointer.change.width, pointer.change.height)
        : false,
    });
  }
}

/** The results screen's own keys and buttons. */
function updateResultsScreen(game) {
  const input = game.input;
  if (game.screenSeconds < RACE.resultsHoldSeconds) return;
  const areas = game.pointerAreas;
  const clickedReplay = areas && areas.replay && input.mouseClicked &&
    isPointerInside(input, areas.replay.x, areas.replay.y, areas.replay.width, areas.replay.height);
  const clickedChange = areas && areas.change && input.mouseClicked &&
    isPointerInside(input, areas.change.x, areas.change.y, areas.change.width, areas.change.height);
  if (wasActionPressed(input, 'confirm') || wasActionPressed(input, 'restart') || clickedReplay) {
    game.seed += 1;
    startSelectedRace(game);
  } else if (wasActionPressed(input, 'back') || clickedChange) {
    game.screen = 'select';
    game.screenSeconds = 0;
    game.pointerAreas = null;
  }
}

/** Keys that work on every screen. */
function updateGlobalKeys(game) {
  if (wasActionPressed(game.input, 'mute')) {
    sfx.resumeAudio(game.audio);
    sfx.toggleMute(game.audio);
  }
  if (game.screen === 'race') {
    if (wasActionPressed(game.input, 'restart')) startSelectedRace(game);
    if (wasActionPressed(game.input, 'back')) {
      game.screen = 'select';
      game.screenSeconds = 0;
      game.pointerAreas = null;
    }
  } else if (game.screen === 'results') {
    updateResultsScreen(game);
  }
}

const FIXED_STEP = 1 / 120;
const MAX_FRAME_SECONDS = 0.25;

/** The query string: ?shot=<scene>&seed=<n> renders one deterministic frame and stops. */
const query = new URLSearchParams(window.location.search);
const requestedShot = query.get('shot');
const requestedSeed = Number(query.get('seed')) || 1;

resizeCanvasToWindow();
window.addEventListener('resize', resizeCanvasToWindow);
const game = createGame(requestedSeed);

if (requestedShot && SHOT_SCENES[requestedShot]) {
  // A screenshot scene: shots.js stages the state once, and the frame is simply repainted — the
  // clock never advances, so whenever the capture is taken it sees the same frame. Repainting
  // matters because a late window resize wipes the canvas.
  applyShotScene(game, requestedShot, requestedSeed, canvas);
  const repaintFrozenFrame = () => {
    resizeCanvasToWindow();
    renderGame(game);
    document.body.dataset.shotReady = 'true';
    requestAnimationFrame(repaintFrozenFrame);
  };
  repaintFrozenFrame();
} else {
  let previous = performance.now();
  let accumulator = 0;
  const frame = (now) => {
    const seconds = Math.min(MAX_FRAME_SECONDS, (now - previous) / 1000);
    previous = now;
    accumulator += seconds;
    updateGlobalKeys(game);
    while (accumulator >= FIXED_STEP) {
      stepGame(game, FIXED_STEP);
      accumulator -= FIXED_STEP;
    }
    renderGame(game);
    endInputFrame(game.input);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
