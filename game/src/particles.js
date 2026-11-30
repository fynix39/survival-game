// Particles and floating text for Emberwood: chop chips, pickup sparkles,
// fire embers, hit bursts, rain streaks and drifting leaves.
// Visual only — the simulation never reads particles, so a burst can never
// change the game. Seeded, so a staged screenshot renders the same frame
// every time it is taken.
import { makeRng, childSeed } from './random.js';

export function createParticles(seed = 1) {
  return {
    rng: makeRng(childSeed(seed, 'particles')),
    list: [],
    floats: [],
    trauma: 0,
    time: 0,
  };
}

export function resetParticles(fx, seed) {
  fx.rng = makeRng(childSeed(seed, 'particles'));
  fx.list = [];
  fx.floats = [];
  fx.trauma = 0;
  fx.time = 0;
}

export function addTrauma(fx, amount) {
  fx.trauma = Math.min(1, fx.trauma + amount);
}

/** Trauma-squared shake offset, decaying in real time (game-feel pattern). */
export function shakeOffset(fx, dt) {
  fx.trauma = Math.max(0, fx.trauma - 1.4 * dt);
  const s = fx.trauma * fx.trauma;
  if (s <= 0) return { x: 0, y: 0 };
  fx.time += dt;
  return {
    x: 11 * s * Math.sin(fx.time * 47),
    y: 8 * s * Math.sin(fx.time * 61 + 1.3),
  };
}

export function burst(fx, x, y, color, count, speed = 90, life = 0.6, size = 3) {
  for (let i = 0; i < count; i += 1) {
    const a = fx.rng.range(0, Math.PI * 2);
    const v = fx.rng.range(speed * 0.3, speed);
    fx.list.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30,
      life: fx.rng.range(life * 0.5, life), maxLife: life,
      size: fx.rng.range(size * 0.6, size * 1.4), color, gravity: 220,
    });
  }
}

export function floatText(fx, x, y, text, color = '#ffffff') {
  fx.floats.push({ x, y, text, color, life: 1.1, maxLife: 1.1 });
}

export function updateParticles(fx, dt) {
  fx.time += dt;
  for (const p of fx.list) {
    p.life -= dt;
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  fx.list = fx.list.filter((p) => p.life > 0);
  for (const f of fx.floats) {
    f.life -= dt;
    f.y -= 34 * dt;
  }
  fx.floats = fx.floats.filter((f) => f.life > 0);
}

/** Deterministic ambient motes: fireflies at night, leaves in the wind,
 *  rain streaks — all pure functions of time, so the frame is stable. */
export function ambientMotes(t, isNight, weather, cam) {
  const motes = [];
  if (isNight) {
    for (let i = 0; i < 14; i += 1) {
      const bx = cam.x + ((i * 173.3 + t * 12) % 1280);
      const by = cam.y + ((i * 97.7 + Math.sin(t * 0.7 + i) * 30 + 720) % 720);
      motes.push({ kind: 'firefly', x: bx, y: by, phase: (t * 2 + i * 1.7) % (Math.PI * 2) });
    }
  }
  if (weather === 'wind') {
    for (let i = 0; i < 18; i += 1) {
      const bx = cam.x + ((i * 211.7 - t * 160) % 1400 + 1400) % 1400 - 60;
      const by = cam.y + ((i * 131.3 + Math.sin(t + i) * 40 + 900) % 900 - 90);
      motes.push({ kind: 'leaf', x: bx, y: by, rot: t * 2 + i });
    }
  }
  if (weather === 'rain') {
    for (let i = 0; i < 60; i += 1) {
      const bx = cam.x + ((i * 89.1 + t * 60) % 1280);
      const by = cam.y + ((i * 173.9 + t * 620) % 720);
      motes.push({ kind: 'rain', x: bx, y: by });
    }
  }
  return motes;
}
