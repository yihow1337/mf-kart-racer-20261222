// Sparks, flames, dust and impact stars. Particles live in world space (distance along the track,
// offset across it, height above it) rather than in screen space, so they stay stuck to the road as
// the camera swings, shrink with distance exactly as the karts do, and sort into the same depth
// order. A fixed ceiling keeps the field cheap: the oldest particle is recycled when it is full.

import { DRIFT } from './config.js';
import { clamp } from './mathx.js';
import { withAlpha } from './palette.js';
import { projectOnTrack } from './roadPainter.js';

/** Never more than this many live particles; drift sparks alone would happily eat a thousand. */
const MAX_PARTICLES = 460;

/** A new, empty particle field. */
export function createParticleField() {
  return { particles: [], seed: 1 };
}

/** A cheap repeatable wobble, so a replay with the same seed throws the same sparks. */
function nextNoise(field) {
  field.seed = (field.seed * 1664525 + 1013904223) >>> 0;
  return field.seed / 4294967296;
}

/** Push one particle, recycling the oldest when the field is full. */
function addParticle(field, particle) {
  if (field.particles.length >= MAX_PARTICLES) field.particles.shift();
  field.particles.push(particle);
}

/** Drift sparks off the inside rear wheel, coloured by the tier the charge has reached. */
export function spawnDriftSparks(field, kart, dt) {
  const tier = kart.driftTier;
  const colors = tier < 0
    ? ['#ffffff', '#d8e6ff']
    : [DRIFT.tiers[tier].spark, DRIFT.tiers[tier].glow];
  const count = tier < 0 ? 1 : 2 + tier;
  for (let index = 0; index < count; index += 1) {
    const sideways = -kart.driftDirection * (0.12 + nextNoise(field) * 0.14);
    addParticle(field, {
      kind: 'spark',
      z: kart.z - 90 - nextNoise(field) * 90,
      offset: kart.offset + sideways,
      height: 40 + nextNoise(field) * 50,
      vz: -500 - nextNoise(field) * 1100,
      voffset: sideways * 3 - kart.driftDirection * 0.4,
      vheight: 320 + nextNoise(field) * 640,
      gravity: 1700,
      life: 0.26 + nextNoise(field) * 0.26,
      maxLife: 0.52,
      size: 48 + nextNoise(field) * 60 + tier * 22,
      color: colors[index % colors.length],
    });
  }
}

/** Flame and heat haze out of the exhausts while a boost burns. */
export function spawnBoostTrail(field, kart) {
  for (const side of [-1, 1]) {
    addParticle(field, {
      kind: 'flame',
      z: kart.z - 160,
      offset: kart.offset + side * 0.07,
      height: 60 + nextNoise(field) * 30,
      vz: -1800 - nextNoise(field) * 900,
      voffset: side * 0.1,
      vheight: 120,
      gravity: -180,
      life: 0.22 + nextNoise(field) * 0.18,
      maxLife: 0.4,
      size: 150 + nextNoise(field) * 140,
      color: nextNoise(field) > 0.5 ? '#ffd24a' : '#ff7a1a',
    });
  }
}

/** A plume of dirt thrown up by a kart running wide onto the shoulder. */
export function spawnDirtPlume(field, kart, color = '#d9b67a') {
  for (let index = 0; index < 3; index += 1) {
    addParticle(field, {
      kind: 'dust',
      z: kart.z - 140,
      offset: kart.offset + (nextNoise(field) - 0.5) * 0.3,
      height: 20,
      vz: -500,
      voffset: (nextNoise(field) - 0.5) * 0.6,
      vheight: 300 + nextNoise(field) * 420,
      gravity: 900,
      life: 0.5 + nextNoise(field) * 0.5,
      maxLife: 1,
      size: 220 + nextNoise(field) * 260,
      color,
    });
  }
}

/** A burst of stars where something hit something: a bolt landing, a barrier, a hard bump. */
export function spawnImpactBurst(field, z, offset, color = '#ffd24a', count = 14) {
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    addParticle(field, {
      kind: 'star',
      z,
      offset,
      height: 120,
      vz: Math.cos(angle) * 1400,
      voffset: Math.sin(angle) * 1.1,
      vheight: 420 + nextNoise(field) * 700,
      gravity: 1500,
      life: 0.4 + nextNoise(field) * 0.4,
      maxLife: 0.8,
      size: 110 + nextNoise(field) * 150,
      color,
    });
  }
}

/** The ring of light a kart leaves when it takes a crate or a chevron. */
export function spawnPickupRing(field, z, offset, color) {
  addParticle(field, {
    kind: 'ring',
    z,
    offset,
    height: 120,
    vz: 0,
    voffset: 0,
    vheight: 260,
    gravity: 0,
    life: 0.45,
    maxLife: 0.45,
    size: 220,
    color,
  });
}

/** Dust where a kart lands after a jump. */
export function spawnLandingDust(field, kart, color = '#e0cba8') {
  for (let index = 0; index < 10; index += 1) {
    addParticle(field, {
      kind: 'dust',
      z: kart.z - 60 + (nextNoise(field) - 0.5) * 240,
      offset: kart.offset + (nextNoise(field) - 0.5) * 0.7,
      height: 10,
      vz: -200,
      voffset: (nextNoise(field) - 0.5) * 1.4,
      vheight: 180 + nextNoise(field) * 260,
      gravity: 700,
      life: 0.4 + nextNoise(field) * 0.5,
      maxLife: 0.9,
      size: 260 + nextNoise(field) * 300,
      color,
    });
  }
}

/** Move and age every particle. */
export function updateParticles(field, dt) {
  const live = field.particles;
  for (let index = live.length - 1; index >= 0; index -= 1) {
    const particle = live[index];
    particle.life -= dt;
    if (particle.life <= 0) {
      live.splice(index, 1);
      continue;
    }
    particle.vheight -= particle.gravity * dt;
    particle.z += particle.vz * dt;
    particle.offset += particle.voffset * dt;
    particle.height = Math.max(0, particle.height + particle.vheight * dt);
  }
}

/** Paint the field, farthest first so near sparks sit over far ones. */
export function paintParticles(ctx, view, camera, track, field) {
  const drawable = [];
  for (const particle of field.particles) {
    const point = projectOnTrack(camera, view, track, particle.z, particle.offset, particle.height);
    if (!point || point.x < -200 || point.x > view.width + 200) continue;
    drawable.push({ particle, point });
  }
  drawable.sort((a, b) => b.point.depth - a.point.depth);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const { particle, point } of drawable) {
    const fade = clamp(particle.life / particle.maxLife, 0, 1);
    const size = particle.size * point.scale;
    if (size < 0.4) continue;
    if (particle.kind === 'ring') {
      ctx.strokeStyle = withAlpha(particle.color, fade * 0.9);
      ctx.lineWidth = Math.max(1, size * 0.18 * fade);
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, size * (1.6 - fade), size * (1.6 - fade) * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    if (particle.kind === 'dust') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = withAlpha(particle.color, fade * 0.5);
      ctx.beginPath();
      ctx.arc(point.x, point.y, size * (1.4 - fade * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      continue;
    }
    if (particle.kind === 'star') {
      ctx.fillStyle = withAlpha(particle.color, fade);
      ctx.beginPath();
      for (let spike = 0; spike < 8; spike += 1) {
        const angle = (spike / 8) * Math.PI * 2;
        const radius = spike % 2 === 0 ? size * 0.6 : size * 0.22;
        const px = point.x + Math.cos(angle) * radius;
        const py = point.y + Math.sin(angle) * radius;
        if (spike === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      continue;
    }
    // Sparks and flames: a bright core inside a soft halo.
    const halo = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, size * 0.7);
    halo.addColorStop(0, withAlpha(particle.color, fade * (particle.kind === 'flame' ? 0.9 : 0.5)));
    halo.addColorStop(1, withAlpha(particle.color, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(point.x - size * 0.7, point.y - size * 0.7, size * 1.4, size * 1.4);
    ctx.fillStyle = withAlpha('#ffffff', fade * 0.6);
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(0.5, size * 0.12), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Clear every particle — used when a race restarts. */
export function clearParticles(field) {
  field.particles.length = 0;
}
