// All the sound, synthesised with the Web Audio API — no audio file ships with this game. The
// engine is two detuned sawtooths through a low-pass whose cutoff and pitch follow road speed; the
// drift is filtered noise; every effect is a short envelope on an oscillator or on that same noise.
//
// A browser will not start an audio context before the player touches something, so everything here
// is tolerant of there being no context at all: a headless screenshot run simply makes no sound.

/** Master level, kept low: a kart racer that blasts you is a kart racer you mute. */
const MASTER_GAIN = 0.3;

/** One second of white noise, generated once and reused by the drift hiss and the impacts. */
function createNoiseBuffer(context) {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  return buffer;
}

/** Build the mixer: a master gain, the looping engine voice and the looping drift voice. */
export function createAudioEngine() {
  const engine = { context: null, ready: false, muted: false, nodes: null };
  try {
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) return engine;
    engine.context = new AudioContextClass();
  } catch {
    return engine;
  }
  const context = engine.context;
  const master = context.createGain();
  master.gain.value = MASTER_GAIN;
  master.connect(context.destination);

  // Engine: two sawtooths a few cents apart, through a resonant low-pass.
  const engineGain = context.createGain();
  engineGain.gain.value = 0;
  const engineFilter = context.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 600;
  engineFilter.Q.value = 5;
  const oscA = context.createOscillator();
  const oscB = context.createOscillator();
  oscA.type = 'sawtooth';
  oscB.type = 'square';
  oscA.frequency.value = 70;
  oscB.frequency.value = 70 * 1.01;
  oscA.connect(engineFilter);
  oscB.connect(engineFilter);
  engineFilter.connect(engineGain);
  engineGain.connect(master);
  oscA.start();
  oscB.start();

  // Drift: looping noise through a band-pass that opens as the charge builds.
  const noise = context.createBufferSource();
  noise.buffer = createNoiseBuffer(context);
  noise.loop = true;
  const driftFilter = context.createBiquadFilter();
  driftFilter.type = 'bandpass';
  driftFilter.frequency.value = 1800;
  driftFilter.Q.value = 1.2;
  const driftGain = context.createGain();
  driftGain.gain.value = 0;
  noise.connect(driftFilter);
  driftFilter.connect(driftGain);
  driftGain.connect(master);
  noise.start();

  engine.nodes = { master, engineGain, engineFilter, oscA, oscB, driftGain, driftFilter, noiseBuffer: noise.buffer };
  engine.ready = true;
  return engine;
}

/** Browsers suspend a context until a gesture; call this from the first key press or click. */
export function resumeAudio(engine) {
  if (engine.context && engine.context.state === 'suspended') engine.context.resume().catch(() => {});
}

/** Mute or unmute everything. */
export function toggleMute(engine) {
  engine.muted = !engine.muted;
  if (engine.nodes) engine.nodes.master.gain.value = engine.muted ? 0 : MASTER_GAIN;
  return engine.muted;
}

/**
 * Follow the player's kart: revs rise with speed, the filter opens under boost, and the drift hiss
 * tracks the charge. Called once a frame.
 */
export function updateEngineSound(engine, kart, speedFraction) {
  if (!engine.ready || engine.muted) return;
  const { oscA, oscB, engineFilter, engineGain, driftGain, driftFilter } = engine.nodes;
  const now = engine.context.currentTime;
  const boosting = kart.boostTimer > 0;
  const revs = 58 + speedFraction * 150 + (boosting ? 38 : 0);
  oscA.frequency.setTargetAtTime(revs, now, 0.05);
  oscB.frequency.setTargetAtTime(revs * 1.012, now, 0.05);
  engineFilter.frequency.setTargetAtTime(380 + speedFraction * 1900 + (boosting ? 900 : 0), now, 0.08);
  engineGain.gain.setTargetAtTime(0.1 + speedFraction * 0.14, now, 0.1);
  const driftLevel = kart.driftActive ? 0.06 + Math.min(0.1, kart.driftCharge * 0.05) : (kart.offRoad ? 0.07 : 0);
  driftGain.gain.setTargetAtTime(driftLevel, now, 0.06);
  driftFilter.frequency.setTargetAtTime(kart.offRoad ? 900 : 1500 + kart.driftCharge * 900, now, 0.1);
}

/** A short tone: the building block of most of the effects. */
function playTone(engine, { type = 'square', from, to, seconds, gain = 0.2, delay = 0, curve = 'exp' }) {
  if (!engine.ready || engine.muted) return;
  const context = engine.context;
  const now = context.currentTime + delay;
  const osc = context.createOscillator();
  const amp = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, now);
  if (curve === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), now + seconds);
  else osc.frequency.linearRampToValueAtTime(Math.max(1, to), now + seconds);
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.exponentialRampToValueAtTime(gain, now + Math.min(0.02, seconds * 0.2));
  amp.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
  osc.connect(amp);
  amp.connect(engine.nodes.master);
  osc.start(now);
  osc.stop(now + seconds + 0.02);
}

/** A burst of filtered noise: dirt, impacts, the chequered flag. */
function playNoiseBurst(engine, { seconds = 0.3, gain = 0.25, from = 2400, to = 300, type = 'bandpass' } = {}) {
  if (!engine.ready || engine.muted) return;
  const context = engine.context;
  const now = context.currentTime;
  const source = context.createBufferSource();
  source.buffer = engine.nodes.noiseBuffer;
  const filter = context.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(from, now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), now + seconds);
  const amp = context.createGain();
  amp.gain.setValueAtTime(gain, now);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
  source.connect(filter);
  filter.connect(amp);
  amp.connect(engine.nodes.master);
  source.start(now);
  source.stop(now + seconds + 0.02);
}

/** One of the three red lights before the start. */
export function playCountdownBeep(engine, light) {
  playTone(engine, { type: 'square', from: 440 + (3 - light) * 60, to: 440 + (3 - light) * 60, seconds: 0.18, gain: 0.22 });
}

/** The lights going out. */
export function playStartChime(engine) {
  playTone(engine, { type: 'square', from: 780, to: 1180, seconds: 0.3, gain: 0.26 });
  playTone(engine, { type: 'triangle', from: 1180, to: 1560, seconds: 0.4, gain: 0.18, delay: 0.1 });
}

/** A drift tier locking in: higher and brighter each time. */
export function playDriftTierChime(engine, tier) {
  playTone(engine, { type: 'triangle', from: 620 + tier * 240, to: 980 + tier * 320, seconds: 0.16, gain: 0.2 });
}

/** The whoosh when a boost lights up. */
export function playBoostWhoosh(engine) {
  playNoiseBurst(engine, { seconds: 0.45, gain: 0.3, from: 500, to: 3600, type: 'bandpass' });
  playTone(engine, { type: 'sawtooth', from: 180, to: 760, seconds: 0.35, gain: 0.16 });
}

/** A crate opening. */
export function playCratePickup(engine) {
  playTone(engine, { type: 'triangle', from: 880, to: 1320, seconds: 0.12, gain: 0.2 });
  playTone(engine, { type: 'triangle', from: 1320, to: 1760, seconds: 0.14, gain: 0.16, delay: 0.09 });
}

/** The roulette settling on an item. */
export function playItemLock(engine) {
  playTone(engine, { type: 'square', from: 1200, to: 700, seconds: 0.1, gain: 0.14 });
}

/** A Hex Bolt leaving the kart. */
export function playBoltLaunch(engine) {
  playTone(engine, { type: 'sawtooth', from: 900, to: 220, seconds: 0.28, gain: 0.2 });
  playNoiseBurst(engine, { seconds: 0.2, gain: 0.14, from: 3000, to: 800 });
}

/** Something hitting something. */
export function playImpactThud(engine) {
  playTone(engine, { type: 'square', from: 160, to: 48, seconds: 0.3, gain: 0.3 });
  playNoiseBurst(engine, { seconds: 0.26, gain: 0.26, from: 1600, to: 180, type: 'lowpass' });
}

/** The spin-out warble. */
export function playSpinOut(engine) {
  playTone(engine, { type: 'triangle', from: 740, to: 160, seconds: 0.55, gain: 0.22, curve: 'linear' });
}

/** A shield eating a hit. */
export function playShieldBlock(engine) {
  playTone(engine, { type: 'sine', from: 1400, to: 420, seconds: 0.3, gain: 0.24 });
}

/** Scraping along a barrier. */
export function playWallScrape(engine) {
  playNoiseBurst(engine, { seconds: 0.18, gain: 0.2, from: 1200, to: 400, type: 'highpass' });
}

/** Crossing the line, one lap down. */
export function playLapChime(engine) {
  playTone(engine, { type: 'triangle', from: 660, to: 990, seconds: 0.22, gain: 0.2 });
}

/** The chequered flag: a four-note original fanfare. */
export function playFinishFanfare(engine, won) {
  const notes = won ? [523, 659, 784, 1046] : [440, 523, 587, 659];
  notes.forEach((note, index) => {
    playTone(engine, { type: 'square', from: note, to: note, seconds: 0.28, gain: 0.2, delay: index * 0.16 });
    playTone(engine, { type: 'triangle', from: note * 2, to: note * 2, seconds: 0.22, gain: 0.1, delay: index * 0.16 });
  });
}

/** Moving the cursor in a menu. */
export function playMenuBlip(engine) {
  playTone(engine, { type: 'square', from: 520, to: 760, seconds: 0.07, gain: 0.14 });
}

/** The Static Pulse going off. */
export function playStaticPulse(engine) {
  playNoiseBurst(engine, { seconds: 0.6, gain: 0.3, from: 220, to: 4200, type: 'bandpass' });
  playTone(engine, { type: 'sawtooth', from: 120, to: 1200, seconds: 0.5, gain: 0.16 });
}
