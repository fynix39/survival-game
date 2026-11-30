// Emberwood — Survive the Long Night: the browser loop.
// Owns the canvas, the frame clock, the screen stack (title / play / pause /
// over / win), the craft menu, and the wiring between input, rules, particles,
// audio and render. The rules themselves live in survival.js and never touch
// the DOM, so this file is thin: read input, step the game, drain events,
// draw the frame.
import { VIEW_W, VIEW_H, STEP, RECIPES, SLOT_ORDER } from './config.js';
import { createGame, startGame, stepGame, craft, useSelected, attack } from './survival.js';
import { createCamera, updateCamera, render, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSE, SCREEN_OVER, SCREEN_WIN } from './render.js';
import { createInput, attachInput, pollInput, consumePresses } from './input.js';
import { createAudio, resumeAudio, setMuted, playSfx, updateAmbience } from './audio.js';
import { createParticles, resetParticles, burst, floatText, updateParticles, shakeOffset, addTrauma } from './particles.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const lightCanvas = document.createElement('canvas');
lightCanvas.width = VIEW_W;
lightCanvas.height = VIEW_H;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '1') || 1;

const game = createGame(seed);
const cam = createCamera();
const input = attachInput(createInput(), canvas);
const audio = createAudio();
const fx = createParticles(seed);

const ui = {
  cam,
  fx,
  craftOpen: false,
  craftSel: 0,
  time: 0,
};

let stagedScreen = null;
if (shotName) {
  // A screenshot scene: stage it synchronously on load, then hold the frame.
  const staged = stageShot(shotName, game);
  stagedScreen = staged.screen;
  game.screen = stagedScreen === SCREEN_TITLE ? 'title' : stagedScreen === SCREEN_WIN ? 'win' : stagedScreen === SCREEN_OVER ? 'over' : 'play';
  // Freeze the player mid-stride: the autopilot leaves a residual velocity,
  // and the camera's look-ahead would drift the frame for ~2 s after load,
  // moving the staged subject out of the composed shot.
  game.player.vx = 0;
  game.player.vy = 0;
  game.player.moving = false;
  resetParticles(fx, seed);
  cam.focusX = game.player.x;
  cam.focusY = game.player.y;
  updateCamera(cam, game.player.x, game.player.y, 0, 0, 1);
} else {
  game.screen = 'title';
}

function screenToWorld(sx, sy) {
  return { x: sx + cam.x + cam.shakeX, y: sy + cam.y + cam.shakeY };
}

/** Turn a drained game event into feedback: particles, sound, shake. */
function handleEvent(ev) {
  switch (ev.type) {
    case 'pickup':
      burst(fx, ev.x, ev.y, '#ffd23c', 8, 70, 0.5, 3);
      floatText(fx, ev.x, ev.y, '+1', '#ffd23c');
      playSfx(audio, 'pickup');
      break;
    case 'hit':
      burst(fx, ev.x, ev.y, '#ff6b5e', 10, 120, 0.4, 3.5);
      addTrauma(fx, 0.3);
      playSfx(audio, 'hit');
      break;
    case 'swing':
      break;
    case 'hurt':
      addTrauma(fx, 0.45);
      playSfx(audio, 'hurt');
      break;
    case 'kill':
      burst(fx, ev.x, ev.y, ev.kind === 'ashwolf' ? '#9aa3ad' : '#c98a4b', 22, 150, 0.8, 4);
      addTrauma(fx, 0.5);
      playSfx(audio, 'hit');
      break;
    case 'craft':
      burst(fx, ev.x, ev.y - 20, '#7ddc7d', 12, 90, 0.6, 3);
      playSfx(audio, 'craft');
      break;
    case 'build':
      burst(fx, ev.x, ev.y, '#f2b04e', 16, 110, 0.7, 3.5);
      playSfx(audio, 'build');
      break;
    case 'eat':
      floatText(fx, ev.x, ev.y, 'yum', '#9fdc9f');
      playSfx(audio, 'eat');
      break;
    case 'contract':
      playSfx(audio, 'contract');
      break;
    case 'howl':
      playSfx(audio, 'howl');
      break;
    case 'trap':
      burst(fx, ev.x, ev.y, '#e8e0c8', 10, 100, 0.5, 3);
      playSfx(audio, 'hit');
      break;
    case 'upgrade':
      burst(fx, ev.x, ev.y - 20, '#ff9a3c', 20, 130, 0.9, 4);
      playSfx(audio, 'contract');
      break;
    case 'win':
      playSfx(audio, 'win');
      break;
    case 'over':
      playSfx(audio, 'over');
      break;
    default:
      break;
  }
}

function drainEvents() {
  for (const ev of game.events) handleEvent(ev);
  game.events.length = 0;
}

function handlePresses(pressed) {
  if (pressed.has('Enter')) {
    if (game.screen === 'title') {
      startGame(game);
      resumeAudio(audio);
      playSfx(audio, 'click');
    } else if (ui.craftOpen) {
      const recipe = RECIPES[ui.craftSel];
      if (recipe) craft(game, recipe.id);
    }
  }
  if (pressed.has('KeyR') && (game.screen === 'over' || game.screen === 'win')) {
    const fresh = createGame(seed);
    Object.assign(game, fresh);
    game.screen = 'title';
    resetParticles(fx, seed);
  }
  if (pressed.has('KeyP')) {
    if (game.screen === 'play') game.screen = 'pause';
    else if (game.screen === 'pause') game.screen = 'play';
  }
  if (pressed.has('KeyM')) setMuted(audio, !audio.muted);
  if (pressed.has('KeyQ') && game.screen === 'play') {
    ui.craftOpen = !ui.craftOpen;
    ui.craftSel = 0;
    playSfx(audio, 'click');
  }
  if (pressed.has('KeyB') && game.screen === 'play') {
    ui.craftOpen = true;
    ui.craftSel = RECIPES.findIndex((r) => r.output.kind === 'build');
    if (ui.craftSel < 0) ui.craftSel = 0;
  }
  if (ui.craftOpen) {
    if (pressed.has('ArrowDown')) ui.craftSel = Math.min(RECIPES.length - 1, ui.craftSel + 1);
    if (pressed.has('ArrowUp')) ui.craftSel = Math.max(0, ui.craftSel - 1);
  }
  for (let i = 0; i < 8; i += 1) {
    if (pressed.has(`Digit${i + 1}`)) game.player.selected = i;
  }
  if (pressed.has('KeyF') && game.screen === 'play') useSelected(game);
  if (pressed.has('Space') && game.screen === 'play' && !ui.craftOpen) attack(game);
  if (pressed.has('Escape') && ui.craftOpen) ui.craftOpen = false;
}

function handleClick() {
  if (!input.clicked) return;
  input.clicked = false;
  resumeAudio(audio);
  if (ui.craftOpen) {
    // Click a recipe row to craft it.
    const w = 560;
    const h = 64 + RECIPES.length * 34 + 16;
    const x0 = (VIEW_W - w) / 2;
    const y0 = (VIEW_H - h) / 2;
    const row = Math.floor((input.mouseY - (y0 + 56 - 15)) / 34);
    if (row >= 0 && row < RECIPES.length && input.mouseX > x0 + 8 && input.mouseX < x0 + w - 8) {
      ui.craftSel = row;
      craft(game, RECIPES[row].id);
      return;
    }
    if (input.mouseY < y0 || input.mouseY > y0 + h || input.mouseX < x0 || input.mouseX > x0 + w) {
      ui.craftOpen = false;
    }
    return;
  }
  if (game.screen === 'title') {
    startGame(game);
    return;
  }
  if (game.screen !== 'play') return;
  // Click-to-move: walk to the clicked point; clicking a nearby creature or
  // node attacks / gathers instead.
  const world = screenToWorld(input.mouseX, input.mouseY);
  let target = null;
  let bestD = 70 * 70;
  for (const c of game.creatures) {
    if (c.dead) continue;
    const dx = c.x - world.x;
    const dy = c.y - world.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; target = c; }
  }
  if (target && Math.hypot(target.x - game.player.x, target.y - game.player.y) < 90) {
    attack(game);
    return;
  }
  input.moveTarget = world;
}

let last = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  ui.time += dt;
  pollInput(input);
  const pressed = consumePresses(input);
  handlePresses(pressed);
  handleClick();

  if (game.screen === 'play' && !ui.craftOpen && !shotName) {
    acc += dt;
    while (acc >= STEP) {
      acc -= STEP;
      const stepInput = {
        mx: input.mx, my: input.my,
        interact: input.interact, attack: false,
        sprint: input.sprint, use: false,
        moveTarget: input.moveTarget,
      };
      stepGame(game, stepInput, STEP);
      if (game.screen !== 'play') { acc = 0; break; }
    }
    drainEvents();
    updateAmbience(audio, game.weather.kind, !!game.campfire);
  } else if (shotName) {
    // A staged scene holds still: no simulation, just the frame.
    drainEvents();
  } else if (game.screen === 'title') {
    // Attract mode: the valley lives behind the title. Step the world with
    // the screen briefly set to play, then put the title back on top.
    acc += dt;
    game.screen = 'play';
    while (acc >= STEP) {
      acc -= STEP;
      stepGame(game, { mx: 0, my: 0, interact: false, attack: false, sprint: false, use: false }, STEP);
      if (game.screen !== 'play') { acc = 0; break; }
    }
    if (game.screen === 'play') game.screen = 'title';
    drainEvents();
  }

  const shake = shakeOffset(fx, dt);
  cam.shakeX = shake.x;
  cam.shakeY = shake.y;
  updateCamera(cam, game.player.x, game.player.y, game.player.vx, game.player.vy, dt);
  updateParticles(fx, dt);
  render(ctx, game, ui, lightCanvas);
  requestAnimationFrame(frame);
}

// The title screen shows a living valley behind it: run the world in
// attract mode until the player presses Enter.
if (!shotName) {
  startGame(game);
  game.screen = 'title';
}
requestAnimationFrame(frame);
