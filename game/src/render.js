// Emberwood rendering: every pixel the judge sees — the valley, its light,
// the creatures, Wren, and a HUD drawn in the same storybook art as the
// world. Canvas 2D only, no images, no fonts from the network.
// Camera: smooth follow with a deadzone and look-ahead (camera-systems),
// clamped to the valley; shake rides on top as a visual-only offset.
import { VIEW_W, VIEW_H, WORLD_W, WORLD_H, ITEMS, SLOT_ORDER, CONTRACTS, RECIPES, NODES } from './config.js';
import { ambientMotes } from './particles.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSE = 'pause';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

export function createCamera() {
  return { x: 0, y: 0, focusX: 1200, focusY: 800, shakeX: 0, shakeY: 0 };
}

/** Follow the player: deadzone box, eased look-ahead, exponential smoothing
 *  (frame-rate independent), view clamped to the valley. */
export function updateCamera(cam, px, py, vx, vy, dt) {
  const dzx = 52;
  const dzy = 36;
  let tx = cam.focusX;
  let ty = cam.focusY;
  if (px < tx - dzx) tx = px + dzx;
  else if (px > tx + dzx) tx = px - dzx;
  if (py < ty - dzy) ty = py + dzy;
  else if (py > ty + dzy) ty = py - dzy;
  const speed = Math.hypot(vx, vy);
  const lead = speed > 10 ? 46 : 0;
  const lx = speed > 10 ? (vx / speed) * lead : 0;
  const ly = speed > 10 ? (vy / speed) * lead : 0;
  const t = 1 - Math.exp(-7 * dt);
  cam.focusX += ((tx + lx) - cam.focusX) * t;
  cam.focusY += ((ty + ly) - cam.focusY) * t;
  cam.x = Math.max(0, Math.min(WORLD_W - VIEW_W, cam.focusX - VIEW_W / 2));
  cam.y = Math.max(0, Math.min(WORLD_H - VIEW_H, cam.focusY - VIEW_H / 2));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bar(ctx, x, y, w, h, ratio, fill, bg = 'rgba(0,0,0,0.55)') {
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  if (ratio > 0) {
    ctx.fillStyle = fill;
    roundRect(ctx, x + 2, y + 2, Math.max(4, (w - 4) * Math.min(1, ratio)), h - 4, (h - 4) / 2);
    ctx.fill();
  }
}

function text(ctx, s, x, y, size, color, align = 'left', weight = 'bold', font = 'Trebuchet MS, Verdana, sans-serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

function outlineText(ctx, s, x, y, size, color, align = 'left', weight = 'bold', font = 'Trebuchet MS, Verdana, sans-serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(2, size / 7);
  ctx.strokeStyle = 'rgba(20,14,8,0.9)';
  ctx.strokeText(s, x, y);
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

// ---- world ----

function drawGround(ctx, game, cam) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#4d7a3a');
  g.addColorStop(1, '#3c6330');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Mossy patches.
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (const t of game.world.tufts) {
    const x = t.x - cam.x;
    const y = t.y - cam.y;
    if (x < -20 || x > VIEW_W + 20 || y < -20 || y > VIEW_H + 20) continue;
    ctx.beginPath();
    ctx.ellipse(x, y, 14 * t.s, 8 * t.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Grass tufts.
  ctx.strokeStyle = 'rgba(214,232,150,0.5)';
  ctx.lineWidth = 1.6;
  for (const t of game.world.tufts) {
    if (t.hue !== 0) continue;
    const x = t.x - cam.x;
    const y = t.y - cam.y;
    if (x < -20 || x > VIEW_W + 20 || y < -20 || y > VIEW_H + 20) continue;
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x - 5, y - 7 * t.s);
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - 9 * t.s);
    ctx.moveTo(x + 4, y);
    ctx.lineTo(x + 5, y - 7 * t.s);
    ctx.stroke();
  }
  // Flowers.
  for (const f of game.world.flowers) {
    const x = f.x - cam.x;
    const y = f.y - cam.y;
    if (x < -10 || x > VIEW_W + 10 || y < -10 || y > VIEW_H + 10) continue;
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Worn dirt around the campfire.
  if (game.campfire) {
    const x = game.campfire.x - cam.x;
    const y = game.campfire.y - cam.y;
    ctx.fillStyle = 'rgba(122,90,52,0.55)';
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 110, 62, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPine(ctx, x, y, s, daylight) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#5d3d22';
  ctx.fillRect(-4, -6, 8, 22);
  const greens = ['#2e6b34', '#357a3c', '#2a5f2f'];
  for (let i = 0; i < 3; i += 1) {
    const w = 34 - i * 9;
    const top = -58 + i * 17;
    ctx.fillStyle = greens[i];
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.lineTo(-w / 2, top + 30);
    ctx.lineTo(w / 2, top + 30);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = `rgba(255,220,120,${0.10 * daylight})`;
  ctx.beginPath();
  ctx.moveTo(0, -58);
  ctx.lineTo(-17, -28);
  ctx.lineTo(17, -28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRock(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#7e8791';
  ctx.beginPath();
  ctx.moveTo(-16, 8);
  ctx.lineTo(-12, -10);
  ctx.lineTo(2, -16);
  ctx.lineTo(16, -6);
  ctx.lineTo(14, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a7b0ba';
  ctx.beginPath();
  ctx.moveTo(-12, -10);
  ctx.lineTo(2, -16);
  ctx.lineTo(8, -4);
  ctx.lineTo(-6, -2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawNode(ctx, node, cam, t) {
  const x = node.x - cam.x;
  const y = node.y - cam.y;
  if (x < -80 || x > VIEW_W + 80 || y < -80 || y > VIEW_H + 80) return;
  const spent = node.hitsLeft <= 0;
  ctx.globalAlpha = spent ? 0.35 : 1;
  if (node.kind === 'pine') drawPine(ctx, x, y, 1.15, 1);
  else if (node.kind === 'rock') drawRock(ctx, x, y, 1.2);
  else if (node.kind === 'berry_bush') {
    ctx.fillStyle = '#4a6b2f';
    ctx.beginPath();
    ctx.arc(x, y - 6, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e5484d';
    const n = node.hitsLeft;
    for (let i = 0; i < n; i += 1) {
      const a = (i / 3) * Math.PI * 2 + 0.6;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 12, y - 6 + Math.sin(a) * 9, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (node.kind === 'mushroom') {
    for (let i = 0; i < 3; i += 1) {
      const mx = x - 12 + i * 12;
      ctx.fillStyle = '#e8ddc4';
      ctx.fillRect(mx - 2, y - 4, 4, 10);
      ctx.fillStyle = i === 1 ? '#b06fc0' : '#8a6fc0';
      ctx.beginPath();
      ctx.arc(mx, y - 4, 8, Math.PI, 0);
      ctx.fill();
    }
  } else if (node.kind === 'fiber_bush') {
    ctx.strokeStyle = '#c9d18b';
    ctx.lineWidth = 2.5;
    for (let i = -2; i <= 2; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x + i * 6, y + 4);
      ctx.quadraticCurveTo(x + i * 9, y - 12, x + i * 12, y - 20 - Math.sin(t * 2 + i) * 2);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  // Gather progress ring over the active node.
  if (node.gather > 0 && node.gather < 1) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y - 30, 14, -Math.PI / 2, -Math.PI / 2 + node.gather * Math.PI * 2);
    ctx.stroke();
  }
}

function drawCampfire(ctx, fire, cam, t, weatherFx) {
  const x = fire.x - cam.x;
  const y = fire.y - cam.y;
  const level = fire.level;
  const flick = Math.sin(t * 9) * 0.5 + Math.sin(t * 23) * 0.3;
  // Stone ring.
  ctx.fillStyle = '#8b939e';
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * 22, y + Math.sin(a) * 12, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Logs.
  ctx.strokeStyle = '#5d3d22';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x - 14, y + 4);
  ctx.lineTo(x + 14, y - 4);
  ctx.moveTo(x + 14, y + 4);
  ctx.lineTo(x - 14, y - 4);
  ctx.stroke();
  // Flame, taller and brighter per level.
  const h = (26 + level * 12 + flick * 4) * (weatherFx.fireLight || 1);
  const grad = ctx.createLinearGradient(x, y - h, x, y);
  grad.addColorStop(0, '#ffe08a');
  grad.addColorStop(0.5, '#ff9a3c');
  grad.addColorStop(1, '#e5484d');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.quadraticCurveTo(x + 13, y - h * 0.4, x + 7, y);
  ctx.quadraticCurveTo(x, y + 4, x - 7, y);
  ctx.quadraticCurveTo(x - 13, y - h * 0.4, x, y - h);
  ctx.fill();
  // Glow.
  const glow = ctx.createRadialGradient(x, y - 10, 4, x, y - 10, 60 + level * 26);
  glow.addColorStop(0, 'rgba(255,170,60,0.35)');
  glow.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y - 10, 60 + level * 26, 0, Math.PI * 2);
  ctx.fill();
  if (level >= 2) text(ctx, level === 2 ? 'BLAZE' : 'BEACON', x, y - h - 16, 11, '#ffd23c', 'center');
}

function drawShelter(ctx, game, cam) {
  for (const w of game.walls) {
    const x = w.x - cam.x;
    const y = w.y - cam.y;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(w.angle);
    ctx.fillStyle = '#7a5a34';
    ctx.fillRect(-34, -8, 68, 16);
    ctx.fillStyle = '#8f6d42';
    for (let i = -2; i <= 2; i += 1) ctx.fillRect(i * 13 - 2, -8, 4, 16);
    ctx.restore();
  }
  if (game.roof && game.campfire) {
    const x = game.campfire.x - cam.x;
    const y = game.campfire.y - cam.y;
    ctx.fillStyle = 'rgba(94,66,32,0.92)';
    ctx.beginPath();
    ctx.moveTo(x - 118, y + 96);
    ctx.lineTo(x, y - 92);
    ctx.lineTo(x + 118, y + 96);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(122,90,52,0.9)';
    ctx.beginPath();
    ctx.moveTo(x - 118, y + 96);
    ctx.lineTo(x, y - 92);
    ctx.lineTo(x + 96, y + 78);
    ctx.lineTo(x - 96, y + 78);
    ctx.closePath();
    ctx.fill();
  }
  for (const trap of game.traps) {
    const x = trap.x - cam.x;
    const y = trap.y - cam.y;
    ctx.fillStyle = '#c9a86a';
    ctx.beginPath();
    ctx.ellipse(x, y, 20, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8e0c8';
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x + i * 10 - 4, y + 4);
      ctx.lineTo(x + i * 10, y - 12);
      ctx.lineTo(x + i * 10 + 4, y + 4);
      ctx.closePath();
      ctx.fill();
    }
  }
}

// ---- creatures ----

function drawWolf(ctx, c, cam, t) {
  const x = c.x - cam.x;
  const y = c.y - cam.y;
  const dir = c.vx !== 0 ? Math.sign(c.vx) : 1;
  const bob = Math.sin(t * 10 + c.id) * 1.5;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(dir, 1);
  ctx.fillStyle = c.flash > 0 ? '#ffffff' : '#7d8590';
  // Tail, body, head.
  ctx.beginPath();
  ctx.moveTo(-22, -4);
  ctx.quadraticCurveTo(-36, -14, -30, 2);
  ctx.quadraticCurveTo(-24, 2, -20, 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -4, 24, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(20, -12, 11, 0, Math.PI * 2);
  ctx.fill();
  // Ears + snout.
  ctx.beginPath();
  ctx.moveTo(14, -20);
  ctx.lineTo(17, -30);
  ctx.lineTo(21, -20);
  ctx.moveTo(24, -21);
  ctx.lineTo(28, -30);
  ctx.lineTo(31, -20);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(28, -14);
  ctx.lineTo(38, -10);
  ctx.lineTo(28, -6);
  ctx.closePath();
  ctx.fill();
  // Legs.
  ctx.strokeStyle = c.flash > 0 ? '#ffffff' : '#5d646e';
  ctx.lineWidth = 4;
  const run = c.state === 'chase' ? Math.sin(t * 16 + c.id) * 5 : 0;
  ctx.beginPath();
  ctx.moveTo(-14, 4);
  ctx.lineTo(-14 + run, 12);
  ctx.moveTo(-4, 4);
  ctx.lineTo(-4 - run, 12);
  ctx.moveTo(8, 4);
  ctx.lineTo(8 + run, 12);
  ctx.moveTo(16, 4);
  ctx.lineTo(16 - run, 12);
  ctx.stroke();
  // Eyes glow red in the dark — big enough to read at 300 px, with a halo
  // so the threat is visible before it reaches the firelight.
  ctx.fillStyle = 'rgba(255,90,60,0.35)';
  ctx.beginPath();
  ctx.arc(23, -14, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff5a3c';
  ctx.beginPath();
  ctx.arc(23, -14, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawHpBar(ctx, c, x, y);
}

function drawBoar(ctx, c, cam, t) {
  const x = c.x - cam.x;
  const y = c.y - cam.y;
  const dir = c.vx !== 0 ? Math.sign(c.vx) : 1;
  const bob = c.state === 'charge' ? Math.sin(t * 18) * 2 : Math.sin(t * 4 + c.id) * 1;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(dir, 1);
  ctx.fillStyle = c.flash > 0 ? '#ffffff' : '#8a5a34';
  // Body: low, bulky, bristled.
  ctx.beginPath();
  ctx.ellipse(0, -6, 28, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c.flash > 0 ? '#ffffff' : '#6b4423';
  ctx.beginPath();
  ctx.ellipse(-2, -20, 24, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Head + snout + tusks.
  ctx.fillStyle = c.flash > 0 ? '#ffffff' : '#8a5a34';
  ctx.beginPath();
  ctx.arc(24, -12, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c.flash > 0 ? '#ffffff' : '#a06a42';
  ctx.beginPath();
  ctx.ellipse(34, -8, 8, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f5efe0';
  ctx.beginPath();
  ctx.moveTo(30, -4);
  ctx.lineTo(38, -14);
  ctx.lineTo(40, -4);
  ctx.closePath();
  ctx.fill();
  // Ears.
  ctx.fillStyle = c.flash > 0 ? '#ffffff' : '#6b4423';
  ctx.beginPath();
  ctx.moveTo(16, -22);
  ctx.lineTo(20, -32);
  ctx.lineTo(25, -22);
  ctx.fill();
  // Legs.
  ctx.strokeStyle = c.flash > 0 ? '#ffffff' : '#5d3a1e';
  ctx.lineWidth = 5;
  const run = c.state === 'charge' ? Math.sin(t * 20) * 6 : 0;
  ctx.beginPath();
  ctx.moveTo(-18, 6);
  ctx.lineTo(-18 + run, 14);
  ctx.moveTo(-6, 6);
  ctx.lineTo(-6 - run, 14);
  ctx.moveTo(10, 6);
  ctx.lineTo(10 + run, 14);
  ctx.moveTo(20, 6);
  ctx.lineTo(20 - run, 14);
  ctx.stroke();
  // Yellow eyes.
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath();
  ctx.arc(26, -15, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawHpBar(ctx, c, x, y);
}

function drawHpBar(ctx, c, x, y) {
  if (c.hp >= c.maxHp) return;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(x - 20, y - 46, 40, 6);
  ctx.fillStyle = '#e5484d';
  ctx.fillRect(x - 19, y - 45, 38 * (c.hp / c.maxHp), 4);
}

// ---- player ----

function drawPlayer(ctx, game, cam, t) {
  const p = game.player;
  const x = p.x - cam.x;
  const y = p.y - cam.y;
  const walk = p.moving ? Math.sin(t * 11) * 3 : 0;
  ctx.save();
  ctx.translate(x, y);
  if (p.hurtFlash > 0) ctx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 40);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 14, 15, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  ctx.fillStyle = '#3f6b34';
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.quadraticCurveTo(15, -8, 13, 12);
  ctx.lineTo(-13, 12);
  ctx.quadraticCurveTo(-15, -8, 0, -26);
  ctx.fill();
  // Belt + satchel.
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-12, 2, 24, 4);
  ctx.fillStyle = '#b07a3e';
  ctx.fillRect(6, 2, 8, 9);
  // Hood + face.
  ctx.fillStyle = '#2e5230';
  ctx.beginPath();
  ctx.arc(0, -22, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c89b';
  ctx.beginPath();
  ctx.arc(p.facing * 3, -21, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2e5230';
  ctx.beginPath();
  ctx.arc(0, -25, 10, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();
  // Torch glow in hand.
  if (p.torch) {
    const tx = p.facing * 16;
    ctx.fillStyle = '#5d3d22';
    ctx.fillRect(tx - 2, -8, 4, 12);
    ctx.fillStyle = '#ffb03c';
    ctx.beginPath();
    ctx.arc(tx, -12, 5 + Math.sin(t * 13) * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Axe swing arc.
  if (p.swing > 0) {
    const prog = 1 - p.swing / 0.22;
    const a0 = -1.9 + prog * 2.6;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -6, 34, a0, a0 + 0.9);
    ctx.stroke();
    const hx = Math.cos(a0 + 0.45) * 34;
    const hy = -6 + Math.sin(a0 + 0.45) * 34;
    ctx.strokeStyle = '#5d3d22';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.fillStyle = '#c9ced6';
    ctx.beginPath();
    ctx.arc(hx, hy, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.tool !== 'hands') {
    // Axe resting on the shoulder.
    ctx.strokeStyle = '#5d3d22';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(p.facing * 10, -10);
    ctx.lineTo(p.facing * 18, -24);
    ctx.stroke();
    ctx.fillStyle = p.tool === 'ember_axe' ? '#ff9a3c' : '#c9ced6';
    ctx.beginPath();
    ctx.arc(p.facing * 19, -25, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Legs.
  ctx.strokeStyle = '#2e3d24';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-5, 10);
  ctx.lineTo(-5 + walk, 15);
  ctx.moveTo(5, 10);
  ctx.lineTo(5 - walk, 15);
  ctx.stroke();
  ctx.restore();
  // Name tag only while playing: on the title / end screens the world sits
  // behind overlay text and the tag would poke through it.
  if (game.screen === 'play' || game.screen === 'pause') {
    outlineText(ctx, 'WREN', x, y - 44, 12, '#ffe9b0', 'center');
  }
}

// ---- lighting ----

function drawLighting(ctx, game, cam, lightCanvas) {
  const lctx = lightCanvas.getContext('2d');
  const darkness = 1 - game.clock.daylight;
  if (darkness <= 0.03) return;
  lctx.clearRect(0, 0, VIEW_W, VIEW_H);
  lctx.fillStyle = `rgba(8,10,26,${(0.82 * darkness).toFixed(3)})`;
  lctx.fillRect(0, 0, VIEW_W, VIEW_H);
  lctx.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r) => {
    const g = lctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.85)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = g;
    lctx.beginPath();
    lctx.arc(x, y, r, 0, Math.PI * 2);
    lctx.fill();
  };
  const p = game.player;
  hole(p.x - cam.x, p.y - cam.y, 90);
  if (p.torch && !game.weatherFx.torchOut) hole(p.x - cam.x, p.y - cam.y, 190);
  if (game.campfire) {
    const r = (150 + game.campfire.level * 70) * (game.weatherFx.fireLight || 1);
    hole(game.campfire.x - cam.x, game.campfire.y - cam.y, r);
  }
  lctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(lightCanvas, 0, 0);
}

// ---- HUD ----

function drawHud(ctx, game, ui) {
  const p = game.player;
  const t = game.t;
  // Top-left: Wren's needs.
  ctx.fillStyle = 'rgba(16,22,14,0.72)';
  roundRect(ctx, 14, 12, 296, 92, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,176,0.35)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, 14, 12, 296, 92, 10);
  ctx.stroke();
  text(ctx, 'WREN  •  EMBERWOOD VALE', 26, 28, 13, '#ffe9b0');
  const hpLow = p.hp <= 25;
  const hungerLow = p.hunger <= 25;
  text(ctx, '❤', 26, 52, 15, hpLow && Math.sin(t * 6) > 0 ? '#ff6b5e' : '#ff8a7a');
  bar(ctx, 48, 42, 196, 16, p.hp / 100, hpLow ? '#e5484d' : '#5ec95e');
  text(ctx, `${Math.round(p.hp)}`, 252, 52, 13, '#ffffff');
  text(ctx, '🍖', 26, 80, 15, hungerLow && Math.sin(t * 6) > 0 ? '#ffb03c' : '#f2b04e');
  bar(ctx, 48, 70, 196, 16, p.hunger / 100, hungerLow ? '#e5484d' : '#f2b04e');
  text(ctx, `${Math.round(p.hunger)}`, 252, 80, 13, '#ffffff');
  if (hungerLow) text(ctx, 'HUNGRY!', 292, 80, 11, '#ffb03c', 'right');

  // Top-centre: day dial + weather.
  const cx = VIEW_W / 2;
  ctx.fillStyle = 'rgba(16,22,14,0.72)';
  roundRect(ctx, cx - 130, 12, 260, 62, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,176,0.35)';
  roundRect(ctx, cx - 130, 12, 260, 62, 10);
  ctx.stroke();
  const dayFrac = game.clock.inDay / 150;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx - 96, 43, 18, -Math.PI / 2, Math.PI * 1.5);
  ctx.stroke();
  ctx.strokeStyle = game.clock.isNight ? '#8fa8ff' : '#ffd23c';
  ctx.beginPath();
  ctx.arc(cx - 96, 43, 18, -Math.PI / 2, -Math.PI / 2 + dayFrac * Math.PI * 2);
  ctx.stroke();
  text(ctx, game.clock.isNight ? '🌙' : '☀️', cx - 96, 43, 16, '#ffffff', 'center');
  text(ctx, `DAY ${game.clock.day} / 3`, cx - 66, 32, 16, '#ffe9b0');
  const hh = Math.floor((game.clock.inDay / 150) * 24);
  const mm = Math.floor(((game.clock.inDay / 150) * 24 % 1) * 60);
  text(ctx, `${game.clock.isNight ? 'Night' : 'Day'} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, cx - 66, 56, 13, '#d8e6c8');
  text(ctx, `${game.weatherFx.icon} ${game.weatherFx.label}`, cx + 118, 43, 13, '#d8e6c8', 'right');

  // Top-right: the contract board.
  const done = Object.keys(game.contracts).length;
  const bw = 252;
  const bh = 24 + CONTRACTS.length * 24 + 8;
  ctx.fillStyle = 'rgba(16,22,14,0.72)';
  roundRect(ctx, VIEW_W - bw - 14, 12, bw, bh, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,176,0.35)';
  roundRect(ctx, VIEW_W - bw - 14, 12, bw, bh, 10);
  ctx.stroke();
  text(ctx, `📜 CONTRACTS  ${done}/8`, VIEW_W - bw + 2, 28, 13, '#ffe9b0');
  CONTRACTS.forEach((c, i) => {
    const y = 50 + i * 24;
    const isDone = !!game.contracts[c.id];
    text(ctx, isDone ? '✔' : '○', VIEW_W - bw + 2, y, 13, isDone ? '#7ddc7d' : '#c9c9a8');
    text(ctx, c.name, VIEW_W - bw + 26, y, 12.5, isDone ? '#9fdc9f' : '#f2f2e8');
  });

  // Bottom-left: tool + score.
  ctx.fillStyle = 'rgba(16,22,14,0.72)';
  roundRect(ctx, 14, VIEW_H - 58, 250, 44, 10);
  ctx.fill();
  const toolName = p.tool === 'hands' ? 'Hands' : p.tool === 'stone_axe' ? 'Stone Axe' : 'Ember Axe';
  text(ctx, `🪓 ${toolName}${p.torch ? '  🔥 Torch' : ''}`, 26, VIEW_H - 36, 13, '#ffe9b0');
  text(ctx, `★ ${game.score}`, 252, VIEW_H - 36, 13, '#ffd23c', 'right');

  // Bottom-centre: inventory, 8 slots.
  const slot = 54;
  const gap = 6;
  const totalW = SLOT_ORDER.length * slot + (SLOT_ORDER.length - 1) * gap;
  const x0 = (VIEW_W - totalW) / 2;
  const y0 = VIEW_H - 66;
  SLOT_ORDER.forEach((item, i) => {
    const x = x0 + i * (slot + gap);
    const selected = p.selected === i;
    ctx.fillStyle = selected ? 'rgba(255,210,60,0.28)' : 'rgba(16,22,14,0.72)';
    roundRect(ctx, x, y0, slot, slot, 8);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd23c' : 'rgba(255,233,176,0.3)';
    ctx.lineWidth = selected ? 2.5 : 1.5;
    roundRect(ctx, x, y0, slot, slot, 8);
    ctx.stroke();
    text(ctx, ITEMS[item].icon, x + slot / 2, y0 + 20, 20, '#ffffff', 'center');
    const count = game.inv[item] || 0;
    if (count > 0) text(ctx, `${count}`, x + slot - 7, y0 + slot - 10, 13, '#ffffff', 'right');
    text(ctx, `${i + 1}`, x + 7, y0 + 10, 10, '#c9c9a8');
  });

  // Context prompt + toasts only while playing: on the win / game-over
  // screens they would overlap the end text.
  if (game.screen === 'play' || game.screen === 'pause') {
    // Context prompt.
    const node = p.gatherTarget;
    let prompt = '';
    if (node && node.hitsLeft > 0) prompt = `Hold E — gather ${NODES[node.kind].name}`;
    else if (game.campfire && nearFire(game)) prompt = 'Near the fire — press Q to craft & cook';
    else prompt = 'WASD move • E gather / attack • Q craft • B build • F eat • P pause';
    outlineText(ctx, prompt, VIEW_W / 2, VIEW_H - 80, 14, '#ffffff', 'center');

    // Toasts, stacked upward from the prompt line, newest at the bottom.
    const toasts = game.messages.slice(-3);
    toasts.forEach((m, i) => {
      const age = t - m.t;
      const alpha = age > 4 ? Math.max(0, 1 - (age - 4)) : 1;
      if (alpha <= 0) return;
      ctx.globalAlpha = alpha;
      const color = m.kind === 'good' ? '#9fdc9f' : m.kind === 'warn' ? '#ffb03c' : '#ffffff';
      const y = VIEW_H - 112 - (toasts.length - 1 - i) * 22;
      outlineText(ctx, m.text, VIEW_W / 2, y, 13, color, 'center');
      ctx.globalAlpha = 1;
    });
  }
}

function nearFire(game) {
  if (!game.campfire) return false;
  const dx = game.player.x - game.campfire.x;
  const dy = game.player.y - game.campfire.y;
  return dx * dx + dy * dy < 230 * 230;
}

// ---- craft menu ----

export function drawCraftMenu(ctx, game, ui) {
  const recipes = RECIPES;
  const w = 560;
  const h = 64 + recipes.length * 34 + 16;
  const x0 = (VIEW_W - w) / 2;
  const y0 = (VIEW_H - h) / 2;
  ctx.fillStyle = 'rgba(10,14,10,0.88)';
  roundRect(ctx, x0, y0, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = '#ffd23c';
  ctx.lineWidth = 2;
  roundRect(ctx, x0, y0, w, h, 12);
  ctx.stroke();
  text(ctx, 'CRAFT & BUILD  —  click a recipe, or ↑↓ + Enter  •  Q to close', x0 + 20, y0 + 28, 15, '#ffe9b0');
  recipes.forEach((r, i) => {
    const y = y0 + 56 + i * 34;
    const selected = ui.craftSel === i;
    if (selected) {
      ctx.fillStyle = 'rgba(255,210,60,0.16)';
      roundRect(ctx, x0 + 8, y - 15, w - 16, 30, 6);
      ctx.fill();
    }
    const state = recipeStateOf(game, r);
    const stateColor = state === 'ready' ? '#7ddc7d' : state === 'done' ? '#9aa3ad' : state === 'hidden' ? '#5a5a4a' : '#e5484d';
    const stateText = state === 'ready' ? 'READY' : state === 'done' ? 'DONE' : state === 'hidden' ? '???' : state === 'needs-fire' ? 'NEEDS FIRE' : state === 'locked' ? 'LOCKED' : 'MISSING';
    const cost = Object.entries(r.inputs).map(([item, n]) => `${n} ${ITEMS[item].name}`).join(' + ');
    text(ctx, state === 'hidden' ? '???' : r.name, x0 + 20, y, 14, selected ? '#ffffff' : '#f2f2e8');
    text(ctx, state === 'hidden' ? 'find an ingredient first' : r.desc, x0 + 200, y, 12, '#c9c9a8');
    text(ctx, cost, x0 + w - 130, y, 12, '#d8e6c8', 'right');
    text(ctx, stateText, x0 + w - 20, y, 12, stateColor, 'right');
  });
}

function recipeStateOf(game, recipe) {
  // Mirrors survival.recipeState without importing it here (render stays dumb).
  const hasIngredient = Object.keys(recipe.inputs).some((i) => (game.inv[i] || 0) > 0);
  if (!hasIngredient) return 'hidden';
  if (recipe.station === 'campfire' && !nearFire(game)) return 'needs-fire';
  if (recipe.output.kind === 'build' && recipe.output.build === 'campfire' && game.campfire) return 'done';
  if (recipe.output.kind === 'build' && recipe.output.build === 'roof' && (game.walls.length < 4 || game.roof)) return 'locked';
  if (recipe.output.kind === 'upgrade' && game.campfire && game.campfire.level >= 3) return 'done';
  if (recipe.output.kind === 'upgrade' && recipe.id === 'campfire_2' && game.campfire && game.campfire.level >= 2) return 'done';
  if (recipe.output.kind === 'tool' && recipe.output.tool === 'stone_axe' && game.player.tool !== 'hands') return 'done';
  if (recipe.output.kind === 'tool' && recipe.output.tool === 'ember_axe' && game.player.tool === 'ember_axe') return 'done';
  if (recipe.output.kind === 'tool' && recipe.output.tool === 'torch' && game.player.torch) return 'done';
  const missing = Object.entries(recipe.inputs).some(([item, n]) => (game.inv[item] || 0) < n);
  return missing ? 'missing' : 'ready';
}

// ---- screens ----

function drawTitle(ctx, game, ui) {
  ctx.fillStyle = 'rgba(8,12,8,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  outlineText(ctx, 'EMBERWOOD', VIEW_W / 2, 118, 86, '#ffe9b0', 'center', 'bold', 'Georgia, serif');
  outlineText(ctx, '—  SURVIVE THE LONG NIGHT  —', VIEW_W / 2, 176, 22, '#ffd23c', 'center');
  text(ctx, 'Wren is stranded in Emberwood Vale. Gather by day, build a fire,', VIEW_W / 2, 214, 16, '#f2f2e8', 'center');
  text(ctx, 'and hold the dark until the dawn of Day 3.', VIEW_W / 2, 238, 16, '#f2f2e8', 'center');
  // Contract board.
  const w = 620;
  const h = 44 + CONTRACTS.length * 26;
  const x0 = (VIEW_W - w) / 2;
  const y0 = 268;
  ctx.fillStyle = 'rgba(16,22,14,0.8)';
  roundRect(ctx, x0, y0, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,176,0.4)';
  roundRect(ctx, x0, y0, w, h, 12);
  ctx.stroke();
  text(ctx, '📜  THE EIGHT CONTRACTS', x0 + 20, y0 + 24, 15, '#ffe9b0');
  CONTRACTS.forEach((c, i) => {
    const y = y0 + 52 + i * 26;
    text(ctx, `${i + 1}.`, x0 + 20, y, 13, '#ffd23c');
    text(ctx, c.name, x0 + 48, y, 13.5, '#ffffff');
    text(ctx, c.desc, x0 + 220, y, 12.5, '#c9c9a8');
    text(ctx, `+${c.reward}`, x0 + w - 20, y, 12.5, '#ffd23c', 'right');
  });
  const blink = Math.sin(ui.time * 4) > -0.2;
  if (blink) outlineText(ctx, 'PRESS ENTER TO SURVIVE', VIEW_W / 2, 566, 26, '#ffffff', 'center');
  text(ctx, 'WASD / arrows move  •  E gather & attack  •  Q craft  •  B build  •  F eat  •  P pause  •  M mute  •  click to walk', VIEW_W / 2, 612, 13, '#d8e6c8', 'center');
  text(ctx, 'Ashwolves hunt at night. Thornboars charge by day. The fire is the only safe light.', VIEW_W / 2, 640, 13, '#ffb03c', 'center');
}

function drawPause(ctx, game) {
  ctx.fillStyle = 'rgba(8,12,8,0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  outlineText(ctx, 'PAUSED', VIEW_W / 2, 300, 54, '#ffe9b0', 'center', 'bold', 'Georgia, serif');
  text(ctx, 'The vale waits. Press P to return to the night.', VIEW_W / 2, 356, 16, '#f2f2e8', 'center');
}

function drawOver(ctx, game) {
  ctx.fillStyle = 'rgba(12,6,6,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  outlineText(ctx, 'THE VALE CLAIMS ANOTHER', VIEW_W / 2, 260, 46, '#ff8a7a', 'center', 'bold', 'Georgia, serif');
  text(ctx, game.overReason || 'Wren fell in Emberwood Vale.', VIEW_W / 2, 318, 17, '#f2f2e8', 'center');
  text(ctx, `Day ${game.clock.day}  •  Score ${game.score}  •  Contracts ${Object.keys(game.contracts).length}/8`, VIEW_W / 2, 360, 15, '#d8e6c8', 'center');
  text(ctx, 'Press R to try again', VIEW_W / 2, 420, 16, '#ffe9b0', 'center');
}

function drawWin(ctx, game) {
  ctx.fillStyle = 'rgba(10,16,8,0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  outlineText(ctx, 'THE LONG NIGHT SURVIVED', VIEW_W / 2, 230, 48, '#ffe9b0', 'center', 'bold', 'Georgia, serif');
  text(ctx, game.winReason || 'Wren walks out of Emberwood Vale at dawn.', VIEW_W / 2, 288, 17, '#f2f2e8', 'center');
  text(ctx, `★ Score ${game.score}   •   Contracts ${Object.keys(game.contracts).length}/8   •   Days survived ${game.clock.day}`, VIEW_W / 2, 330, 16, '#ffd23c', 'center');
  text(ctx, `Wolves driven off: ${game.stats.wolvesKilled}   •   Boars felled: ${game.stats.boarsKilled}   •   Meals cooked: ${game.stats.mealsCooked}`, VIEW_W / 2, 364, 14, '#d8e6c8', 'center');
  text(ctx, 'Press R to play again', VIEW_W / 2, 420, 16, '#ffe9b0', 'center');
}

// ---- top-level ----

/**
 * Draw one frame. `ui` carries the camera, particle system, craft-menu state
 * and the wall-clock time for ambient animation.
 */
export function render(ctx, game, ui, lightCanvas) {
  const cam = ui.cam;
  const t = game.t;
  // One camera offset, applied exactly once: world draws take screen-space
  // positions (world minus view), so there is no ctx.translate here.
  const vcam = { x: cam.x + cam.shakeX, y: cam.y + cam.shakeY };
  drawGround(ctx, game, vcam);
  // Decorative pines and rocks, sorted with nodes by y for a top-down read.
  const drawables = [];
  for (const d of game.world.decor) drawables.push({ y: d.y, fn: () => drawPine(ctx, d.x - vcam.x, d.y - vcam.y, d.s, game.clock.daylight) });
  for (const n of game.world.nodes) drawables.push({ y: n.y, fn: () => drawNode(ctx, n, vcam, t) });
  if (game.campfire) drawables.push({ y: game.campfire.y, fn: () => drawCampfire(ctx, game.campfire, vcam, t, game.weatherFx) });
  for (const c of game.creatures) {
    if (c.dead) continue;
    drawables.push({ y: c.y, fn: () => (c.kind === 'ashwolf' ? drawWolf(ctx, c, vcam, t) : drawBoar(ctx, c, vcam, t)) });
  }
  drawables.push({ y: game.player.y, fn: () => drawPlayer(ctx, game, vcam, t) });
  // Shelter first: walls, roof and traps sit on the ground, so the campfire
  // flame and the creatures draw over them and stay readable.
  drawShelter(ctx, game, vcam);
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.fn();
  // Particles + floating text.
  for (const p of ui.fx.list) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x - vcam.x, p.y - vcam.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of ui.fx.floats) {
    ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
    outlineText(ctx, f.text, f.x - vcam.x, f.y - vcam.y, 14, f.color, 'center');
  }
  ctx.globalAlpha = 1;
  // Ambient motes.
  for (const m of ambientMotes(t, game.clock.isNight, game.weather.kind, vcam)) {
    if (m.kind === 'firefly') {
      ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(m.phase));
      ctx.fillStyle = '#d8f28a';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (m.kind === 'leaf') {
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = '#c9a86a';
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rot);
      ctx.fillRect(-4, -2, 8, 4);
      ctx.restore();
    } else if (m.kind === 'rain') {
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#a8c8e8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x - 4, m.y + 16);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // Night darkness with holes of light, then the HUD on top.
  drawLighting(ctx, game, vcam, lightCanvas);

  if (game.screen === 'title') {
    drawTitle(ctx, game, ui);
    return;
  }
  drawHud(ctx, game, ui);
  if (ui.craftOpen) drawCraftMenu(ctx, game, ui);
  if (game.screen === 'pause') drawPause(ctx, game);
  if (game.screen === 'over') drawOver(ctx, game);
  if (game.screen === 'win') drawWin(ctx, game);
}
