// Emberwood Vale: the world itself — seeded generation of the pine valley,
// its gathering nodes, the day/night clock and the weather strip.
// Pure data in, pure data out: no DOM, no canvas, testable in plain Node.
import { DAY_LENGTH, DAYLIGHT, WORLD_W, WORLD_H, WEATHER } from './config.js';
import { makeRng, childSeed } from './random.js';

export const SPAWN = { x: 1200, y: 800 };

/** Seconds since dawn of day 1 -> { day (1-based), inDay (0..150), isNight, daylight (0..1) }. */
export function clockAt(t) {
  const day = Math.floor(t / DAY_LENGTH) + 1;
  const inDay = t - (day - 1) * DAY_LENGTH;
  const isNight = inDay >= DAYLIGHT;
  // Daylight ramps down across the last 10 s of day and back up at dawn.
  let daylight = 1;
  if (isNight) daylight = 0.12;
  else if (inDay > DAYLIGHT - 10) daylight = 1 - 0.88 * ((inDay - (DAYLIGHT - 10)) / 10);
  else if (inDay < 8) daylight = 0.12 + 0.88 * (inDay / 8);
  return { day, inDay, isNight, daylight };
}

/** Deterministic weather for a moment: the schedule strip of that day. */
export function weatherAt(t) {
  const { day, inDay } = clockAt(t);
  const strip = WEATHER.schedule[day] || [{ from: 0, kind: WEATHER.defaultKind }];
  let kind = strip[0].kind;
  for (const entry of strip) if (inDay >= entry.from) kind = entry.kind;
  return { kind, day, inDay };
}

/** Rain puts torches out, weakens the campfire's light and makes wolves bolder. */
export function weatherEffects(weather) {
  if (weather.kind === 'rain') return { torchOut: true, fireLight: 0.75, wolfAggression: 1.35, label: 'Rain', icon: '🌧' };
  if (weather.kind === 'fog') return { torchOut: false, fireLight: 1, wolfAggression: 1, label: 'Dawn Fog', icon: '☁' };
  if (weather.kind === 'wind') return { torchOut: false, fireLight: 0.9, wolfAggression: 1, label: 'Wind', icon: '🍃' };
  return { torchOut: false, fireLight: 1, wolfAggression: 1, label: 'Clear', icon: '☀' };
}

function farFromSpawn(x, y, min) {
  const dx = x - SPAWN.x;
  const dy = y - SPAWN.y;
  return dx * dx + dy * dy > min * min;
}

function scatter(rng, kind, count, minGap) {
  const placed = [];
  let guard = 0;
  while (placed.length < count && guard < count * 60) {
    guard += 1;
    const x = rng.range(90, WORLD_W - 90);
    const y = rng.range(90, WORLD_H - 90);
    if (!farFromSpawn(x, y, 170) && kind !== 'pine') continue;
    let ok = true;
    for (const p of placed) {
      const dx = p.x - x;
      const dy = p.y - y;
      if (dx * dx + dy * dy < minGap * minGap) { ok = false; break; }
    }
    if (ok) placed.push({ x, y });
  }
  return placed;
}

/**
 * Build the valley for a seed: gathering nodes, decorative pines and rocks,
 * grass tufts and flowers. Nodes near spawn are guaranteed so the first
 * minutes always have something to gather.
 */
export function generateWorld(seed) {
  const rng = makeRng(childSeed(seed, 'world'));
  const nodes = [];
  let id = 0;
  const addNodes = (kind, count, gap) => {
    for (const p of scatter(rng, kind, count, gap)) {
      nodes.push({ id: id++, kind, x: p.x, y: p.y, hitsLeft: nodeHits(kind), maxHits: nodeHits(kind), respawnIn: 0, gather: 0 });
    }
  };
  addNodes('pine', 30, 130);
  addNodes('rock', 16, 120);
  addNodes('berry_bush', 13, 110);
  addNodes('mushroom', 11, 110);
  addNodes('fiber_bush', 13, 110);
  // Guaranteed starter cluster around spawn so day 1 never strands the player.
  const starter = [
    { kind: 'pine', x: SPAWN.x - 190, y: SPAWN.y - 130 },
    { kind: 'pine', x: SPAWN.x + 210, y: SPAWN.y - 90 },
    { kind: 'pine', x: SPAWN.x - 120, y: SPAWN.y + 190 },
    { kind: 'rock', x: SPAWN.x + 150, y: SPAWN.y + 150 },
    { kind: 'rock', x: SPAWN.x - 240, y: SPAWN.y + 60 },
    { kind: 'berry_bush', x: SPAWN.x + 90, y: SPAWN.y - 210 },
    { kind: 'berry_bush', x: SPAWN.x - 70, y: SPAWN.y + 240 },
    { kind: 'fiber_bush', x: SPAWN.x + 250, y: SPAWN.y + 40 },
    { kind: 'mushroom', x: SPAWN.x - 260, y: SPAWN.y - 60 },
  ];
  for (const s of starter) nodes.push({ id: id++, kind: s.kind, x: s.x, y: s.y, hitsLeft: nodeHits(s.kind), maxHits: nodeHits(s.kind), respawnIn: 0, gather: 0 });

  const decor = [];
  for (const p of scatter(rng, 'pine', 90, 70)) decor.push({ kind: 'pine', x: p.x, y: p.y, s: rng.range(0.7, 1.25) });
  for (const p of scatter(rng, 'rock', 40, 60)) decor.push({ kind: 'rock', x: p.x, y: p.y, s: rng.range(0.6, 1.3) });
  const tufts = [];
  for (let i = 0; i < 260; i += 1) tufts.push({ x: rng.range(40, WORLD_W - 40), y: rng.range(40, WORLD_H - 40), s: rng.range(0.6, 1.4), hue: rng.pick([0, 1, 2]) });
  const flowers = [];
  for (let i = 0; i < 70; i += 1) flowers.push({ x: rng.range(60, WORLD_W - 60), y: rng.range(60, WORLD_H - 60), color: rng.pick(['#e8a0b4', '#f2d06b', '#c9a0f2', '#f2f2f2']) });

  return { seed, nodes, decor, tufts, flowers, spawn: { ...SPAWN } };
}

export function nodeHits(kind) {
  if (kind === 'pine') return 4;
  if (kind === 'rock') return 3;
  if (kind === 'berry_bush') return 3;
  if (kind === 'mushroom') return 2;
  return 3;
}

/** A spent node regrows once the player has been far away for a while — the
 *  map is never stripped bare, and exploration stays the answer. */
export function updateNodeRespawns(world, player, dt) {
  for (const node of world.nodes) {
    if (node.hitsLeft > 0) continue;
    const dx = node.x - player.x;
    const dy = node.y - player.y;
    if (dx * dx + dy * dy > 600 * 600) {
      node.respawnIn -= dt;
      if (node.respawnIn <= 0) {
        node.hitsLeft = node.maxHits;
        node.respawnIn = 0;
      }
    } else {
      node.respawnIn = 30;
    }
  }
}

export function nearestNode(world, x, y, kinds, maxDist) {
  let best = null;
  let bestD = maxDist * maxDist;
  for (const node of world.nodes) {
    if (node.hitsLeft <= 0) continue;
    if (kinds && !kinds.includes(node.kind)) continue;
    const dx = node.x - x;
    const dy = node.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = node; }
  }
  return best;
}
