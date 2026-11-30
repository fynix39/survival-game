// Keyboard + mouse for Emberwood. One object, read fresh every frame by the
// loop: keys held, edge-triggered presses, and the click-to-move target in
// world coordinates (the main loop converts from screen space).
export function createInput() {
  return {
    keys: new Set(),
    pressed: new Set(),
    mx: 0,
    my: 0,
    interact: false,
    attack: false,
    sprint: false,
    use: false,
    moveTarget: null, // { x, y } in world coordinates, or null
    mouseX: 0,
    mouseY: 0,
    clicked: false,
  };
}

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

export function attachInput(input, canvas) {
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) input.pressed.add(e.code);
    input.keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => {
    input.keys.delete(e.code);
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
  });
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = (e.clientX - rect.left) * (canvas.width / rect.width);
    input.mouseY = (e.clientY - rect.top) * (canvas.height / rect.height);
  });
  canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = (e.clientX - rect.left) * (canvas.width / rect.width);
    input.mouseY = (e.clientY - rect.top) * (canvas.height / rect.height);
    input.clicked = true;
  });
  return input;
}

/** Recompute the held-state snapshot for this frame from the key set. */
export function pollInput(input) {
  let mx = 0;
  let my = 0;
  for (const code of input.keys) {
    const dir = MOVE_KEYS[code];
    if (dir) { mx += dir[0]; my += dir[1]; }
  }
  input.mx = mx;
  input.my = my;
  input.interact = input.keys.has('KeyE');
  input.attack = input.pressed.has('KeyE') || input.pressed.has('Space');
  input.sprint = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight');
  input.use = input.pressed.has('KeyF');
  return input;
}

/** Edge-triggered presses are consumed once per frame by the loop. */
export function consumePresses(input) {
  const pressed = new Set(input.pressed);
  input.pressed.clear();
  return pressed;
}
