// The two named threats of Emberwood Vale, as small finite state machines.
// Perceive (one sensor pass, on a timer) -> decide (a state) -> steer.
//   Ashwolf: patrols the dark, chases anything warm inside the firelight,
//     and is held off by a lit torch — unless rain has put it out.
//   Thornboar: grazes by day, charges anything that comes too close, and
//     drops the ember shards a Beacon fire needs.
// States live on the creature: idle | patrol | chase | charge | attack |
// flee | stunned | dead. Hysteresis on every threshold so nothing flickers.
import { CREATURES, WORLD_W, WORLD_H } from './config.js';
import { makeRng, childSeed } from './random.js';

export function spawnCreature(game, kind, x, y) {
  const tune = CREATURES[kind];
  // The id comes from the game's own counter, never a module global, so two
  // games with one seed always spawn the same creatures in the same order.
  const id = (game.creatureSeq = (game.creatureSeq || 0) + 1);
  return {
    id,
    kind,
    name: tune.name,
    x, y,
    vx: 0, vy: 0,
    hp: tune.hp,
    maxHp: tune.hp,
    radius: tune.radius,
    state: 'idle',
    stateTime: 0,
    targetX: x, targetY: y,
    attackIn: 0,
    chargeIn: 0,
    senseIn: 0,
    lastKnownX: x, lastKnownY: y,
    wanderSeed: makeRng(childSeed(game.seed, `creature-${id}`)),
    flash: 0,
    dead: false,
  };
}

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function moveToward(c, tx, ty, speed, dt) {
  const dx = tx - c.x;
  const dy = ty - c.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return;
  c.vx = (dx / d) * speed;
  c.vy = (dy / d) * speed;
  c.x += c.vx * dt;
  c.y += c.vy * dt;
  c.x = Math.max(30, Math.min(WORLD_W - 30, c.x));
  c.y = Math.max(30, Math.min(WORLD_H - 30, c.y));
}

function setState(c, state) {
  if (c.state === state) return;
  c.state = state;
  c.stateTime = 0;
}

/** One perception tick: what does this creature know about the player? */
function perceive(c, game) {
  const tune = CREATURES[c.kind];
  const p = game.player;
  const d2 = dist2(c.x, c.y, p.x, p.y);
  const fire = game.campfire;
  const nearFire = fire ? dist2(c.x, c.y, fire.x, fire.y) < 260 * 260 : false;
  const sense = tune.senseRange * (game.weatherFx.wolfAggression || 1);
  return { d2, nearFire, canSense: d2 < sense * sense || (c.kind === 'ashwolf' && nearFire) };
}

/** Ashwolf: patrol the dark, chase warmth, attack in range, break off when
 *  the player escapes far or a lit torch is shoved in its face. */
function updateAshwolf(c, game, dt) {
  const tune = CREATURES.ashwolf;
  const p = game.player;
  c.stateTime += dt;
  c.attackIn -= dt;
  c.senseIn -= dt;
  if (c.senseIn <= 0) {
    c.senseIn = 0.2;
    const seen = perceive(c, game);
    if (seen.canSense) {
      c.lastKnownX = p.x;
      c.lastKnownY = p.y;
      if (c.state !== 'chase' && c.state !== 'attack') setState(c, 'chase');
    }
  }
  const d = Math.hypot(p.x - c.x, p.y - c.y);
  const torchLit = p.torch && !game.weatherFx.torchOut;
  if (c.state === 'chase') {
    if (d > tune.giveUpRange && c.stateTime > 2) { setState(c, 'patrol'); return; }
    if (torchLit && d < 130 && c.hp >= tune.hp) { setState(c, 'flee'); return; }
    if (d < tune.attackRange + p.radius) { setState(c, 'attack'); return; }
    moveToward(c, c.lastKnownX, c.lastKnownY, tune.chaseSpeed, dt);
    if (d < 60) { c.lastKnownX = p.x; c.lastKnownY = p.y; }
  } else if (c.state === 'attack') {
    if (d > tune.attackRange + p.radius + 26) { setState(c, 'chase'); return; }
    if (c.attackIn <= 0) {
      c.attackIn = tune.attackCooldown;
      game.hurtPlayer(tune.damage, c, 'Ashwolf bite');
    }
  } else if (c.state === 'flee') {
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    c.x += (dx / len) * tune.speed * dt;
    c.y += (dy / len) * tune.speed * dt;
    if (c.stateTime > 2.2 || d > 320) setState(c, 'patrol');
  } else {
    // idle / patrol: drift to a nearby wander point, slow and unhurried.
    if (c.stateTime > 3 || Math.hypot(c.targetX - c.x, c.targetY - c.y) < 24) {
      const r = c.wanderSeed;
      c.targetX = Math.max(60, Math.min(WORLD_W - 60, c.x + r.range(-260, 260)));
      c.targetY = Math.max(60, Math.min(WORLD_H - 60, c.y + r.range(-260, 260)));
      c.stateTime = 0;
      setState(c, 'patrol');
    }
    moveToward(c, c.targetX, c.targetY, tune.speed * 0.45, dt);
  }
}

/** Thornboar: graze, then charge anything that wanders too close; after a
 *  charge it needs a breath before it can charge again. */
function updateThornboar(c, game, dt) {
  const tune = CREATURES.thornboar;
  const p = game.player;
  c.stateTime += dt;
  c.attackIn -= dt;
  c.chargeIn -= dt;
  const d = Math.hypot(p.x - c.x, p.y - c.y);
  if (c.state === 'charge') {
    moveToward(c, c.lastKnownX, c.lastKnownY, tune.chargeSpeed, dt);
    if (d < tune.attackRange + p.radius) {
      if (c.attackIn <= 0) {
        c.attackIn = tune.attackCooldown;
        game.hurtPlayer(tune.damage, c, 'Thornboar charge');
      }
      setState(c, 'stunned');
      c.stateTime = 0;
      return;
    }
    if (c.stateTime > 1.6 || Math.hypot(c.lastKnownX - c.x, c.lastKnownY - c.y) < 20) {
      setState(c, 'stunned');
      c.stateTime = 0;
    }
  } else if (c.state === 'stunned') {
    if (c.stateTime > 1.1) { setState(c, 'idle'); c.chargeIn = 2.5; }
  } else if (c.state === 'attack') {
    if (c.attackIn <= 0) {
      c.attackIn = tune.attackCooldown;
      game.hurtPlayer(tune.damage, c, 'Thornboar gore');
    }
    if (d > tune.attackRange + p.radius + 30) setState(c, 'idle');
  } else {
    if (d < tune.senseRange && c.chargeIn <= 0 && game.clock.isNight === false) {
      c.lastKnownX = p.x;
      c.lastKnownY = p.y;
      setState(c, 'charge');
      return;
    }
    if (d < tune.attackRange + p.radius) { setState(c, 'attack'); return; }
    // Graze: slow drift, head down.
    if (c.stateTime > 4 || Math.hypot(c.targetX - c.x, c.targetY - c.y) < 20) {
      const r = c.wanderSeed;
      c.targetX = Math.max(60, Math.min(WORLD_W - 60, c.x + r.range(-160, 160)));
      c.targetY = Math.max(60, Math.min(WORLD_H - 60, c.y + r.range(-160, 160)));
      c.stateTime = 0;
    }
    moveToward(c, c.targetX, c.targetY, tune.speed * 0.4, dt);
  }
}

/** Damage a creature; returns true when it dies. Knockback + a hit flash. */
export function damageCreature(game, c, amount, fromX, fromY) {
  if (c.dead) return false;
  c.hp -= amount;
  c.flash = 0.18;
  const dx = c.x - fromX;
  const dy = c.y - fromY;
  const len = Math.hypot(dx, dy) || 1;
  c.x += (dx / len) * 26;
  c.y += (dy / len) * 26;
  if (c.hp <= 0) {
    c.dead = true;
    c.state = 'dead';
    return true;
  }
  // A wounded wolf backs off for a breath; a wounded boar gets angry.
  if (c.kind === 'ashwolf') setState(c, 'flee');
  else if (c.kind === 'thornboar' && c.state !== 'charge') {
    c.lastKnownX = game.player.x;
    c.lastKnownY = game.player.y;
    setState(c, 'charge');
  }
  return false;
}

export function updateCreatures(game, dt) {
  for (const c of game.creatures) {
    if (c.dead) continue;
    c.flash = Math.max(0, c.flash - dt);
    if (c.kind === 'ashwolf') updateAshwolf(c, game, dt);
    else updateThornboar(c, game, dt);
  }
  game.creatures = game.creatures.filter((c) => !c.dead || c.deathIn > 0);
}
