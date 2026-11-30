// The screenshot scenes behind ?shot=cover|start|night|end&seed=1.
// Each scene plays the REAL rules forward from a fresh world for a fixed
// number of steps, steered by a goal-driven autopilot that gathers, crafts,
// builds, cooks, fights and survives exactly as a player would — so every
// frame is what a short game really looks like, and the same seed always
// gives the same frame.
import { STEP, DAY_LENGTH, DAYLIGHT } from './config.js';
import { startGame, stepGame, craft, gameSummary } from './survival.js';
import { nearestNode } from './world.js';
import { spawnCreature } from './creatures.js';
import { SCREEN_TITLE, SCREEN_PLAY, SCREEN_OVER, SCREEN_WIN } from './render.js';

const SAMPLE = STEP;

/** What the autopilot wants right now, in priority order. */
function pickGoal(game) {
  const p = game.player;
  const inv = game.inv;
  const wolfNear = game.creatures.find((c) => c.kind === 'ashwolf' && !c.dead && Math.hypot(c.x - p.x, c.y - p.y) < 220);
  if (wolfNear) return { kind: 'fight', creature: wolfNear };
  const boarNear = game.creatures.find((c) => c.kind === 'thornboar' && !c.dead && Math.hypot(c.x - p.x, c.y - p.y) < 150);
  if (boarNear && p.tool !== 'hands' && game.clock.isNight === false) return { kind: 'fight', creature: boarNear };
  if (p.hp < 40 && (inv.bandage > 0 || inv.cooked_meal > 0)) return { kind: 'heal' };
  if (p.hunger < 45 && (inv.cooked_meal > 0 || inv.berry > 0 || inv.mushroom > 0)) return { kind: 'eat' };
  if (p.tool === 'hands' && inv.wood >= 3 && inv.stone >= 2) return { kind: 'craft', id: 'stone_axe' };
  if (!game.campfire && inv.wood >= 5 && inv.stone >= 3) return { kind: 'craft', id: 'campfire' };
  if (game.campfire && inv.berry + inv.mushroom > 0 && game.stats.mealsCooked < 3) {
    const nearFire = Math.hypot(p.x - game.campfire.x, p.y - game.campfire.y) < 200;
    if (!nearFire) return { kind: 'goto', x: game.campfire.x, y: game.campfire.y };
    return { kind: 'craft', id: inv.berry > 0 ? 'cooked_meal' : 'cooked_meal_shroom' };
  }
  if (game.campfire && game.campfire.level < 3 && inv.ember_shard >= (game.campfire.level === 1 ? 2 : 4)
    && inv.wood >= (game.campfire.level === 1 ? 5 : 8) && inv.stone >= (game.campfire.level === 1 ? 3 : 5)) {
    const nearFire = Math.hypot(p.x - game.campfire.x, p.y - game.campfire.y) < 200;
    if (!nearFire) return { kind: 'goto', x: game.campfire.x, y: game.campfire.y };
    return { kind: 'craft', id: game.campfire.level === 1 ? 'campfire_2' : 'campfire_3' };
  }
  if (game.campfire && game.walls.length < 4 && inv.wood >= 4 && inv.stone >= 2) {
    const nearFire = Math.hypot(p.x - game.campfire.x, p.y - game.campfire.y) < 200;
    if (!nearFire) return { kind: 'goto', x: game.campfire.x, y: game.campfire.y };
    return { kind: 'craft', id: 'wall' };
  }
  if (game.campfire && game.walls.length >= 4 && !game.roof && inv.wood >= 6 && inv.fiber >= 4) {
    const nearFire = Math.hypot(p.x - game.campfire.x, p.y - game.campfire.y) < 200;
    if (!nearFire) return { kind: 'goto', x: game.campfire.x, y: game.campfire.y };
    return { kind: 'craft', id: 'roof' };
  }
  if (game.campfire && game.campfire.level < 3 && game.stats.boarsKilled < 3 && game.clock.isNight === false) {
    const boar = game.creatures.find((c) => c.kind === 'thornboar' && !c.dead);
    if (boar && p.tool !== 'hands') return { kind: 'fight', creature: boar };
    if (boar) return { kind: 'goto', x: boar.x, y: boar.y };
  }
  if (p.tool === 'hands' && inv.wood < 3) return { kind: 'gather', kinds: ['pine'] };
  if (p.tool === 'hands' && inv.stone < 2) return { kind: 'gather', kinds: ['rock'] };
  if (!game.campfire && inv.wood < 5) return { kind: 'gather', kinds: ['pine'] };
  if (!game.campfire && inv.stone < 3) return { kind: 'gather', kinds: ['rock'] };
  if (game.campfire && game.stats.mealsCooked < 3) return { kind: 'gather', kinds: ['berry_bush', 'mushroom'] };
  if (game.campfire && game.walls.length < 4) {
    if (inv.wood < 4) return { kind: 'gather', kinds: ['pine'] };
    if (inv.stone < 2) return { kind: 'gather', kinds: ['rock'] };
  }
  if (game.campfire && game.walls.length >= 4 && !game.roof) {
    if (inv.wood < 6) return { kind: 'gather', kinds: ['pine'] };
    if (inv.fiber < 4) return { kind: 'gather', kinds: ['fiber_bush'] };
  }
  if (game.campfire && game.campfire.level < 3) {
    if (inv.wood < 8) return { kind: 'gather', kinds: ['pine'] };
    if (inv.stone < 5) return { kind: 'gather', kinds: ['rock'] };
  }
  if (game.clock.isNight) {
    // Night: hold the firelight, fight what comes.
    if (game.campfire) return { kind: 'goto', x: game.campfire.x, y: game.campfire.y - 40 };
    return { kind: 'idle' };
  }
  if (inv.fiber < 2 && !p.torch) return { kind: 'gather', kinds: ['fiber_bush'] };
  return { kind: 'gather', kinds: ['pine', 'berry_bush'] };
}

/** One autopilot decision per step: returns the input for stepGame. */
export function autopilotInput(game) {
  const p = game.player;
  const goal = pickGoal(game);
  const input = { mx: 0, my: 0, interact: false, attack: false, sprint: false, use: false, moveTarget: null };
  const moveTo = (x, y, arrive = 10) => {
    const dx = x - p.x;
    const dy = y - p.y;
    const d = Math.hypot(dx, dy);
    if (d <= arrive) return true;
    input.mx = dx / d;
    input.my = dy / d;
    input.sprint = d > 260;
    return false;
  };
  if (goal.kind === 'fight') {
    const c = goal.creature;
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d > 62) moveTo(c.x, c.y, 62);
    else input.attack = true;
    return input;
  }
  if (goal.kind === 'heal' || goal.kind === 'eat') {
    // Select the best edible in the slot order: meal, then bandage, then berry.
    const order = ['cooked_meal', 'bandage', 'berry', 'mushroom'];
    const want = order.find((item) => game.inv[item] > 0);
    if (want) {
      const slots = ['wood', 'stone', 'fiber', 'berry', 'mushroom', 'ember_shard', 'cooked_meal', 'bandage'];
      p.selected = slots.indexOf(want);
      input.use = true;
    }
    return input;
  }
  if (goal.kind === 'craft') {
    const result = craft(game, goal.id);
    if (result !== 'ok') {
      // Craft failed (moved away from fire, or a race): fall back to gathering.
      return autopilotInputFallback(game);
    }
    return input;
  }
  if (goal.kind === 'goto') {
    moveTo(goal.x, goal.y, 40);
    return input;
  }
  if (goal.kind === 'gather') {
    const node = nearestNode(game.world, p.x, p.y, goal.kinds, 4000);
    if (!node) return input;
    const d = Math.hypot(node.x - p.x, node.y - p.y);
    if (d > 62) moveTo(node.x, node.y, 62);
    else input.interact = true;
    return input;
  }
  return input;
}

function autopilotInputFallback(game) {
  const p = game.player;
  const input = { mx: 0, my: 0, interact: false, attack: false, sprint: false, use: false, moveTarget: null };
  const node = nearestNode(game.world, p.x, p.y, ['pine'], 4000);
  if (node) {
    const d = Math.hypot(node.x - p.x, node.y - p.y);
    if (d > 62) {
      input.mx = (node.x - p.x) / d;
      input.my = (node.y - p.y) / d;
    } else input.interact = true;
  }
  return input;
}

/** Run the autopilot for `seconds` of game time; returns the final summary. */
export function runAutopilot(game, seconds) {
  const steps = Math.round(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    if (game.screen !== 'play') break;
    stepGame(game, autopilotInput(game), SAMPLE);
  }
  return gameSummary(game);
}

/**
 * Stage a named scene and return the screen to draw over it.
 * cover — a day-1 afternoon: axe in hand, campfire burning, a pine being
 *   felled, a Thornboar at the edge of the frame, HUD complete.
 * start — the title screen over a living valley.
 * night — night 1 in the rain: torch lit, campfire glowing, an Ashwolf closing in.
 * end   — dawn of Day 3: shelter complete, Beacon fire, all 8 contracts done.
 */
export function stageShot(name, game) {
  if (name === 'start') {
    startGame(game);
    runAutopilot(game, 6);
    game.screen = 'title';
    return { screen: SCREEN_TITLE, summary: gameSummary(game) };
  }
  startGame(game);
  if (name === 'cover') {
    runAutopilot(game, 62);
    // Compose the cover: Wren mid-chop on a pine beside the campfire, the
    // gather ring half full, a Thornboar at the edge of the frame. The
    // earned state (contracts, axe, fire) is the autopilot's own; only the
    // subject is posed so one frame holds the whole game.
    const p = game.player;
    const fire = game.campfire;
    if (fire) {
      // A pine clear of the shelter walls (walls ring the fire at 96 px):
      // between 200 and 380 px from the fire so neither it nor the fire is
      // hidden behind a wall, and both stay in frame with Wren between them.
      let pine = null;
      let bestD = Infinity;
      for (const node of game.world.nodes) {
        if (node.kind !== 'pine' || node.hitsLeft <= 0) continue;
        const d = Math.hypot(node.x - fire.x, node.y - fire.y);
        if (d >= 200 && d <= 380 && d < bestD) { bestD = d; pine = node; }
      }
      if (!pine) pine = nearestNode(game.world, fire.x, fire.y, ['pine'], 420);
      if (pine && pine.hitsLeft > 0) {
        p.x = fire.x + (pine.x - fire.x) * 0.5;
        p.y = fire.y + (pine.y - fire.y) * 0.5 + 30;
        p.facing = pine.x >= p.x ? 1 : -1;
        p.gatherTarget = pine;
        pine.gather = 0.55;
      } else {
        p.x = fire.x;
        p.y = fire.y + 120;
      }
    }
    // A boar must be visible in the frame, not merely near the player:
    // below-right of Wren, clear of the contracts panel (top-right) and the
    // inventory bar (bottom). (The camera freeze moved the frame since the
    // first staging, when the boar sat at the right edge.)
    const boarInFrame = game.creatures.some((c) => c.kind === 'thornboar' && !c.dead
      && Math.abs(c.x - p.x) < 600 && Math.abs(c.y - p.y) < 330
      && !(c.x - p.x > 400 && c.y - p.y < -120));
    if (!boarInFrame) {
      game.creatures.push(makeBoarNear(game, p.x + 380, p.y + 160));
    }
    return { screen: SCREEN_PLAY, summary: gameSummary(game) };
  }
  if (name === 'night') {
    runAutopilot(game, DAYLIGHT + 24);
    // Compose the night: Wren in the firelight with the torch lit, the
    // shelter behind, an Ashwolf closing in. Same posing as the cover —
    // the state is the autopilot's, only the subject is framed.
    game.player.torch = true;
    const p = game.player;
    const fire = game.campfire;
    if (fire) {
      p.x = fire.x;
      p.y = fire.y + 130;
    }
    // An Ashwolf must be IN the firelight, not a dark smudge at the frame
    // edge: pull the nearest live wolf to ~275 px from Wren (inside the
    // Blaze glow, eyes readable), or stage one there if none is near.
    let wolf = null;
    let bestD = Infinity;
    for (const c of game.creatures) {
      if (c.kind !== 'ashwolf' || c.dead) continue;
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < bestD) { bestD = d; wolf = c; }
    }
    if (!wolf || bestD > 460) {
      game.creatures.push(makeWolfNear(game, p.x + 260, p.y - 90));
    } else {
      wolf.x = p.x + 260;
      wolf.y = p.y - 90;
      wolf.state = 'chase';
      wolf.lastKnownX = p.x;
      wolf.lastKnownY = p.y;
    }
    return { screen: SCREEN_PLAY, summary: gameSummary(game) };
  }
  // end: play the whole three days.
  runAutopilot(game, DAY_LENGTH * 3 + 5);
  if (game.screen !== 'win') {
    // The autopilot should have won; if it fell short, the summary says so
    // and the test run reports it instead of faking a win frame.
    return { screen: game.screen === 'over' ? SCREEN_OVER : SCREEN_PLAY, summary: gameSummary(game) };
  }
  return { screen: SCREEN_WIN, summary: gameSummary(game) };
}

// Staged creatures are built through the same constructor the game uses.
function makeBoarNear(game, x, y) {
  return spawnCreature(game, 'thornboar', x, y);
}
function makeWolfNear(game, x, y) {
  const wolf = spawnCreature(game, 'ashwolf', x, y);
  wolf.state = 'chase';
  wolf.lastKnownX = game.player.x;
  wolf.lastKnownY = game.player.y;
  return wolf;
}
