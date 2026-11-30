// Emberwood rules: the whole survival simulation, pure and DOM-free.
// createGame(seed) -> state; stepGame(state, input, dt) advances it.
// The browser (main.js) and the Node tests drive the exact same code.
import {
  PLAYER, NEEDS, ITEMS, SLOT_ORDER, MAX_STACK, NODES, RECIPES, CONTRACTS,
  CREATURES, DAY_LENGTH, DAYS_TO_WIN, WORLD_W, WORLD_H,
} from './config.js';
import { generateWorld, clockAt, weatherAt, weatherEffects, nearestNode, updateNodeRespawns, nodeHits } from './world.js';
import { spawnCreature, updateCreatures, damageCreature } from './creatures.js';
import { makeRng, childSeed } from './random.js';

export { CONTRACTS, RECIPES, ITEMS, SLOT_ORDER };

export function createGame(seed = 1) {
  const world = generateWorld(seed);
  const game = {
    seed,
    world,
    rng: makeRng(childSeed(seed, 'events')),
    t: 0,
    clock: clockAt(0),
    weather: weatherAt(0),
    weatherFx: weatherEffects(weatherAt(0)),
    player: {
      x: world.spawn.x, y: world.spawn.y,
      vx: 0, vy: 0, facing: 1,
      hp: NEEDS.maxHealth, hunger: NEEDS.maxHunger,
      tool: 'hands', torch: false,
      selected: 0, // index into SLOT_ORDER
      attackIn: 0, swing: 0, swingDir: 1,
      gatherTarget: null, gatherProgress: 0,
      moving: false, sprinting: false,
      starveIn: NEEDS.starveEvery,
      hurtFlash: 0,
    },
    inv: {},
    campfire: null, // { x, y, level, lit }
    walls: [], // { x, y, angle }
    roof: false,
    traps: [], // { x, y, armed }
    creatures: [],
    stats: {
      woodGathered: 0, stoneGathered: 0, mealsCooked: 0, wolvesKilled: 0,
      boarsKilled: 0, shardsGot: 0, crafted: {}, built: 0, eaten: 0,
    },
    contracts: {}, // id -> true when done
    score: 0,
    screen: 'title', // title | play | pause | over | win
    winReason: '',
    overReason: '',
    events: [], // { type, ... } drained by the renderer/audio each frame
    messages: [], // { text, t, kind } toast log
    wolfSpawnIn: 20,
    boarSpawnIn: 12,
    dayAnnounced: 0,
    nightAnnounced: false,
    elapsed: 0,
  };
  for (const item of SLOT_ORDER) game.inv[item] = 0;
  return game;
}

export function startGame(game) {
  // A fresh run in the same valley: same seed, same world, clean slate.
  const fresh = createGame(game.seed);
  for (const key of Object.keys(fresh)) game[key] = fresh[key];
  game.screen = 'play';
  pushMessage(game, 'Day 1 — gather wood and stone before dark.', 'info');
}

export function invCount(game, item) { return game.inv[item] || 0; }

/** Add items, respecting the 99 stack cap; returns how many actually fit. */
export function addItem(game, item, count) {
  const room = MAX_STACK - invCount(game, item);
  const n = Math.max(0, Math.min(count, room));
  if (n > 0) game.inv[item] += n;
  return n;
}

export function removeItem(game, item, count) {
  const have = invCount(game, item);
  const n = Math.min(count, have);
  game.inv[item] -= n;
  return n;
}

export function pushMessage(game, text, kind = 'info') {
  game.messages.push({ text, t: game.t, kind });
  if (game.messages.length > 5) game.messages.shift();
}

export function emit(game, event) { game.events.push(event); }

export function completeContract(game, id) {
  if (game.contracts[id]) return;
  const def = CONTRACTS.find((c) => c.id === id);
  game.contracts[id] = true;
  game.score += def.reward;
  pushMessage(game, `Contract done: ${def.name} (+${def.reward})`, 'good');
  emit(game, { type: 'contract', id, name: def.name });
  if (Object.keys(game.contracts).length >= CONTRACTS.length) winGame(game, 'All 8 contracts complete — the Long Night is survived.');
}

export function winGame(game, reason) {
  if (game.screen !== 'play') return;
  game.screen = 'win';
  game.winReason = reason;
  emit(game, { type: 'win' });
}

export function loseGame(game, reason) {
  if (game.screen !== 'play') return;
  game.screen = 'over';
  game.overReason = reason;
  emit(game, { type: 'over' });
}

/** Damage the player, with a hurt flash and a shake event. */
export function hurtPlayer(game, amount, source, label) {
  const p = game.player;
  if (game.screen !== 'play') return;
  p.hp = Math.max(0, p.hp - amount);
  p.hurtFlash = 0.35;
  emit(game, { type: 'hurt', amount, label });
  if (p.hp <= 0) loseGame(game, label || 'The wilds of Emberwood claimed Wren.');
}

// Attach the hurt hook creatures call: game.hurtPlayer is bound at creation.
function bindHooks(game) {
  game.hurtPlayer = (amount, source, label) => hurtPlayer(game, amount, source, label);
}

export function toolDamage(game) {
  const tool = game.player.tool;
  if (tool === 'ember_axe') return 3;
  if (tool === 'stone_axe') return 2;
  return 1;
}

export function toolGatherTime(game, kind) {
  const def = NODES[kind];
  const axe = game.player.tool !== 'hands';
  return axe ? def.gatherAxe : def.gatherHands;
}

/** The player's axe swing: hits the nearest creature in range, else gathers. */
export function attack(game) {
  const p = game.player;
  if (p.attackIn > 0 || game.screen !== 'play') return false;
  p.attackIn = PLAYER.attackCooldown;
  p.swing = 0.22;
  p.swingDir = p.facing;
  let hit = null;
  let bestD = PLAYER.attackRange * PLAYER.attackRange;
  for (const c of game.creatures) {
    if (c.dead) continue;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; hit = c; }
  }
  if (hit) {
    const died = damageCreature(game, hit, toolDamage(game), p.x, p.y);
    emit(game, { type: 'hit', x: hit.x, y: hit.y, kind: hit.kind });
    if (died) onCreatureKilled(game, hit);
    return true;
  }
  emit(game, { type: 'swing', x: p.x + p.facing * 30, y: p.y });
  return false;
}

function onCreatureKilled(game, c) {
  emit(game, { type: 'kill', kind: c.kind, x: c.x, y: c.y });
  if (c.kind === 'ashwolf') {
    game.stats.wolvesKilled += 1;
    pushMessage(game, 'Ashwolf driven off! The night feels a little safer.', 'good');
    if (game.stats.wolvesKilled >= 3) completeContract(game, 'wolf_pelt');
  } else if (c.kind === 'thornboar') {
    game.stats.boarsKilled += 1;
    const got = addItem(game, 'ember_shard', 2);
    game.stats.shardsGot += got;
    pushMessage(game, `Thornboar down — +${got} Ember Shards.`, 'good');
  }
}

/** Eat or use the selected inventory slot (berry / meal / bandage). */
export function useSelected(game) {
  const p = game.player;
  const item = SLOT_ORDER[p.selected];
  const def = ITEMS[item];
  if (!def.edible || invCount(game, item) <= 0) return false;
  removeItem(game, item, 1);
  if (def.food) p.hunger = Math.min(NEEDS.maxHunger, p.hunger + def.food);
  if (def.heal) p.hp = Math.min(NEEDS.maxHealth, p.hp + def.heal);
  game.stats.eaten += 1;
  emit(game, { type: 'eat', item, x: p.x, y: p.y - 24 });
  pushMessage(game, `Ate ${def.name}.`, 'info');
  return true;
}

/** Is the recipe unlocked (player holds one ingredient) and craftable now? */
export function recipeState(game, recipe) {
  const hasIngredient = Object.keys(recipe.inputs).some((i) => invCount(game, i) > 0);
  if (!hasIngredient) return 'hidden';
  if (recipe.station === 'campfire' && !nearCampfire(game, 230)) return 'needs-fire';
  if (recipe.output.kind === 'build' && recipe.output.build === 'campfire' && game.campfire) return 'done';
  if (recipe.output.kind === 'build' && recipe.output.build === 'roof' && (game.walls.length < 4 || game.roof)) return 'locked';
  if (recipe.output.kind === 'upgrade' && game.campfire && game.campfire.level >= 3) return 'done';
  if (recipe.output.kind === 'upgrade' && recipe.id === 'campfire_2' && game.campfire && game.campfire.level >= 2) return 'done';
  if (recipe.output.kind === 'tool' && recipe.output.tool === 'stone_axe' && game.player.tool !== 'hands') return 'done';
  if (recipe.output.kind === 'tool' && recipe.output.tool === 'ember_axe' && game.player.tool === 'ember_axe') return 'done';
  if (recipe.output.kind === 'tool' && recipe.output.tool === 'torch' && game.player.torch) return 'done';
  const missing = Object.entries(recipe.inputs).some(([item, n]) => invCount(game, item) < n);
  return missing ? 'missing' : 'ready';
}

export function nearCampfire(game, range = 230) {
  if (!game.campfire) return false;
  const dx = game.player.x - game.campfire.x;
  const dy = game.player.y - game.campfire.y;
  return dx * dx + dy * dy < range * range;
}

function shelterCentre(game) {
  return game.campfire ? { x: game.campfire.x, y: game.campfire.y } : null;
}

/** Atomic craft: validate everything, then consume and add in one step. */
export function craft(game, recipeId) {
  const recipe = RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return 'unknown';
  const state = recipeState(game, recipe);
  if (state !== 'ready') return state;
  // Output must fit: count the slots the inputs free first.
  if (recipe.output.kind === 'item') {
    const freed = Object.keys(recipe.inputs).includes(recipe.output.item) ? 1 : 0;
    if (invCount(game, recipe.output.item) + recipe.output.count > MAX_STACK + freed * 0) {
      if (invCount(game, recipe.output.item) >= MAX_STACK) return 'no-room';
    }
  }
  for (const [item, n] of Object.entries(recipe.inputs)) removeItem(game, item, n);
  const out = recipe.output;
  if (out.kind === 'tool') {
    if (out.tool === 'torch') game.player.torch = true;
    else game.player.tool = out.tool;
    pushMessage(game, `Crafted ${recipe.name}.`, 'good');
  } else if (out.kind === 'item') {
    addItem(game, out.item, out.count);
    if (out.item === 'cooked_meal') {
      game.stats.mealsCooked += 1;
      if (game.stats.mealsCooked >= 3) completeContract(game, 'feed_yourself');
    }
    pushMessage(game, `Cooked a ${ITEMS[out.item].name}.`, 'good');
  } else if (out.kind === 'build') {
    buildStructure(game, out.build);
  } else if (out.kind === 'upgrade') {
    if (game.campfire) {
      game.campfire.level += 1;
      pushMessage(game, `Campfire rises to level ${game.campfire.level}.`, 'good');
      emit(game, { type: 'upgrade', x: game.campfire.x, y: game.campfire.y });
    }
  }
  game.stats.crafted[recipeId] = (game.stats.crafted[recipeId] || 0) + 1;
  emit(game, { type: 'craft', id: recipeId, x: game.player.x, y: game.player.y });
  return 'ok';
}

function buildStructure(game, kind) {
  const p = game.player;
  if (kind === 'campfire') {
    game.campfire = { x: p.x + p.facing * 46, y: p.y, level: 1, lit: true };
    pushMessage(game, 'Campfire built — a circle of safety.', 'good');
    emit(game, { type: 'build', kind, x: game.campfire.x, y: game.campfire.y });
    completeContract(game, 'home_fire');
  } else if (kind === 'wall') {
    const centre = shelterCentre(game);
    if (!centre) return;
    const angles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    const angle = angles[game.walls.length % 4];
    const x = centre.x + Math.cos(angle) * 96;
    const y = centre.y + Math.sin(angle) * 96;
    game.walls.push({ x, y, angle });
    emit(game, { type: 'build', kind, x, y });
  } else if (kind === 'roof') {
    game.roof = true;
    pushMessage(game, 'Roof raised — the shelter is complete.', 'good');
    emit(game, { type: 'build', kind, x: p.x, y: p.y });
    completeContract(game, 'four_walls');
  } else if (kind === 'spike_trap') {
    game.traps.push({ x: p.x + p.facing * 40, y: p.y, armed: true });
    emit(game, { type: 'build', kind, x: p.x, y: p.y });
  }
  game.stats.built += 1;
}

/** Gathering: hold interact near a node; each completed bar yields one item. */
function updateGathering(game, input, dt) {
  const p = game.player;
  const node = nearestNode(game.world, p.x, p.y, null, PLAYER.gatherRange);
  if (!node) { p.gatherTarget = null; p.gatherProgress = 0; return; }
  p.gatherTarget = node;
  if (!input.interact) { p.gatherProgress = 0; return; }
  const need = toolGatherTime(game, node.kind);
  p.gatherProgress += dt / need;
  if (p.gatherProgress >= 1) {
    p.gatherProgress = 0;
    node.hitsLeft -= 1;
    if (node.hitsLeft <= 0) node.respawnIn = 30;
    const def = NODES[node.kind];
    const got = addItem(game, def.yields, 1);
    if (got > 0) {
      emit(game, { type: 'pickup', item: def.yields, x: node.x, y: node.y - 20 });
      if (def.yields === 'wood') {
        game.stats.woodGathered += 1;
        if (game.stats.woodGathered >= 5) completeContract(game, 'first_light');
      }
      if (def.yields === 'stone') game.stats.stoneGathered += 1;
    } else {
      pushMessage(game, 'Inventory full — that stack is capped at 99.', 'warn');
    }
  }
}

function updateNeeds(game, dt) {
  const p = game.player;
  const drain = game.clock.isNight ? NEEDS.hungerDrainNight : (p.sprinting ? NEEDS.hungerDrainSprint : NEEDS.hungerDrainIdle);
  p.hunger = Math.max(0, p.hunger - drain * dt);
  if (p.hunger <= 0) {
    p.starveIn -= dt;
    if (p.starveIn <= 0) {
      p.starveIn = NEEDS.starveEvery;
      hurtPlayer(game, NEEDS.starveDamage, null, 'Wren starved in the dark.');
    }
  } else {
    p.starveIn = NEEDS.starveEvery;
  }
  // Rest: idle inside a finished shelter mends wounds; the fire warms.
  const centre = shelterCentre(game);
  const nearFire = nearCampfire(game, 150);
  if (centre && game.roof && game.walls.length >= 4) {
    const dx = p.x - centre.x;
    const dy = p.y - centre.y;
    if (dx * dx + dy * dy < 130 * 130 && !p.moving) p.hp = Math.min(NEEDS.maxHealth, p.hp + NEEDS.shelterRegen * dt);
  } else if (nearFire && !p.moving) {
    p.hp = Math.min(NEEDS.maxHealth, p.hp + NEEDS.campfireRegen * dt);
  }
}

function spawnWolves(game) {
  if (!game.clock.isNight) return;
  const maxWolves = game.clock.day === 1 ? 2 : 3;
  const alive = game.creatures.filter((c) => c.kind === 'ashwolf' && !c.dead).length;
  game.wolfSpawnIn -= 1 / 30;
  if (alive < maxWolves && game.wolfSpawnIn <= 0) {
    game.wolfSpawnIn = game.rng.range(14, 22);
    const angle = game.rng.range(0, Math.PI * 2);
    const dist = game.rng.range(560, 720);
    const x = Math.max(60, Math.min(WORLD_W - 60, game.player.x + Math.cos(angle) * dist));
    const y = Math.max(60, Math.min(WORLD_H - 60, game.player.y + Math.sin(angle) * dist));
    game.creatures.push(spawnCreature(game, 'ashwolf', x, y));
    emit(game, { type: 'howl', x, y });
    if (game.clock.day === 1 && !game.nightAnnounced) {
      game.nightAnnounced = true;
      pushMessage(game, 'Something howls in the dark… stay near the fire!', 'warn');
    }
  }
}

function spawnBoars(game) {
  if (game.clock.isNight) return;
  const alive = game.creatures.filter((c) => c.kind === 'thornboar' && !c.dead).length;
  game.boarSpawnIn -= 1 / 30;
  if (alive < 2 && game.boarSpawnIn <= 0) {
    game.boarSpawnIn = game.rng.range(18, 28);
    const angle = game.rng.range(0, Math.PI * 2);
    const dist = game.rng.range(420, 620);
    const x = Math.max(60, Math.min(WORLD_W - 60, game.player.x + Math.cos(angle) * dist));
    const y = Math.max(60, Math.min(WORLD_H - 60, game.player.y + Math.sin(angle) * dist));
    game.creatures.push(spawnCreature(game, 'thornboar', x, y));
  }
}

function updateTraps(game) {
  for (const trap of game.traps) {
    if (!trap.armed) continue;
    for (const c of game.creatures) {
      if (c.dead) continue;
      const dx = c.x - trap.x;
      const dy = c.y - trap.y;
      if (dx * dx + dy * dy < 46 * 46) {
        trap.armed = false;
        const died = damageCreature(game, c, 2, trap.x, trap.y);
        emit(game, { type: 'trap', x: trap.x, y: trap.y });
        if (died) onCreatureKilled(game, c);
      }
    }
  }
  game.traps = game.traps.filter((t) => t.armed);
}

function checkContracts(game) {
  if (game.stats.crafted.stone_axe) completeContract(game, 'stone_tools');
  if (game.campfire) completeContract(game, 'home_fire');
  if (game.clock.day >= 2) completeContract(game, 'night_one');
  if (game.clock.day >= 3 && game.campfire && game.campfire.level >= 3) {
    completeContract(game, 'long_night');
  }
}

/** Advance the simulation one fixed step. Input: {mx, my, interact, attack,
 *  sprint, clickX, clickY, use}. Movement is clamped to the valley. */
export function stepGame(game, input, dt) {
  bindHooks(game);
  if (game.screen !== 'play') return game;
  const p = game.player;
  game.t += dt;
  game.elapsed = game.t;
  const prevClock = game.clock;
  game.clock = clockAt(game.t);
  game.weather = weatherAt(game.t);
  game.weatherFx = weatherEffects(game.weather);
  if (game.clock.day !== prevClock.day) {
    pushMessage(game, `Day ${game.clock.day} — ${game.clock.day >= 3 ? 'the last dawn' : 'a new dawn in Emberwood Vale'}.`, 'info');
    if (game.clock.day > DAYS_TO_WIN) {
      winGame(game, `Three days survived in Emberwood Vale. Wren walks out at dawn.`);
      return game;
    }
  }
  if (game.clock.isNight && !prevClock.isNight) pushMessage(game, 'Night falls. The Ashwolves are waking.', 'warn');
  if (!game.clock.isNight && prevClock.isNight) pushMessage(game, 'Dawn breaks over Emberwood Vale.', 'good');

  // Movement (keyboard direction, or click-to-move target).
  let mx = input.mx || 0;
  let my = input.my || 0;
  if (input.moveTarget) {
    const dx = input.moveTarget.x - p.x;
    const dy = input.moveTarget.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > 12) { mx = dx / d; my = dy / d; }
    else input.moveTarget = null;
  }
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  p.sprinting = !!input.sprint && len > 0;
  const speed = p.sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
  p.vx = mx * speed;
  p.vy = my * speed;
  p.x = Math.max(24, Math.min(WORLD_W - 24, p.x + p.vx * dt));
  p.y = Math.max(24, Math.min(WORLD_H - 24, p.y + p.vy * dt));
  p.moving = len > 0.05;
  if (mx !== 0) p.facing = mx > 0 ? 1 : -1;

  p.attackIn = Math.max(0, p.attackIn - dt);
  p.swing = Math.max(0, p.swing - dt);
  p.hurtFlash = Math.max(0, p.hurtFlash - dt);
  if (input.attack) attack(game);
  if (input.use) useSelected(game);

  updateGathering(game, input, dt);
  updateNeeds(game, dt);
  updateNodeRespawns(game.world, p, dt);
  spawnWolves(game);
  spawnBoars(game);
  updateCreatures(game, dt);
  updateTraps(game);
  checkContracts(game);

  // Rain puts the torch out; the fire burns lower.
  if (game.weatherFx.torchOut && p.torch) {
    p.torch = false;
    pushMessage(game, 'The rain has put your torch out.', 'warn');
  }
  return game;
}

/** A snapshot the HUD and the tests can read without touching internals. */
export function gameSummary(game) {
  return {
    screen: game.screen,
    day: game.clock.day,
    timeOfDay: game.clock.inDay,
    isNight: game.clock.isNight,
    weather: game.weather.kind,
    hp: Math.round(game.player.hp),
    hunger: Math.round(game.player.hunger),
    score: game.score,
    contractsDone: Object.keys(game.contracts).length,
    contracts: game.contracts,
    inv: { ...game.inv },
    tool: game.player.tool,
    torch: game.player.torch,
    campfireLevel: game.campfire ? game.campfire.level : 0,
    walls: game.walls.length,
    roof: game.roof,
    wolvesKilled: game.stats.wolvesKilled,
    boarsKilled: game.stats.boarsKilled,
    mealsCooked: game.stats.mealsCooked,
    woodGathered: game.stats.woodGathered,
  };
}
