# survival-game

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/fynix39/survival-game/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/fynix39/survival-game/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

**Emberwood — Survive the Long Night.** Wren is stranded in the pine valley of Emberwood Vale. Gather by day, raise a campfire, cook, build a shelter, and hold the dark until the dawn of Day 3 — while Ashwolves hunt the night and Thornboars charge by day.

A complete survival game in plain HTML5 canvas: a day/night cycle that changes what is safe, hunger and health attrition, an 8-slot inventory, gathering and node regrowth, data-driven crafting (12 recipes, discovered as ingredients are found), base building (campfire in 3 tiers, 4 walls + roof shelter, spike traps), weather (rain puts torches out, dawn fog, wind), two named threats with distinct AI, and 8 contracts on the notice board that form the game's spine. Win by completing all 8 contracts or surviving three days; lose when health reaches zero.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — no build step, no network, no libraries. All art is original vector drawing and all sound is synthesized WebAudio.

## Controls

WASD / arrows to move (Shift to sprint), E to gather and attack, Q for the craft menu, B to build, F to eat the selected item, 1–8 to select an inventory slot, P to pause, M to mute, click to walk (or click a nearby creature to strike it). Press Enter on the title screen to begin.

## Layout

- `game/src/config.js` — all tuning: needs, recipes, contracts, creatures
- `game/src/random.js` — seeded RNG (mulberry32, child streams per system)
- `game/src/world.js` — valley generation, day/night clock, weather
- `game/src/survival.js` — the pure rules: needs, inventory, crafting, building, contracts
- `game/src/creatures.js` — Ashwolf and Thornboar AI (perceive → decide → steer)
- `game/src/particles.js` — particles, floating text, trauma shake
- `game/src/input.js` — keyboard + mouse
- `game/src/audio.js` — WebAudio synth effects and ambience
- `game/src/render.js` — all drawing: world, night lighting, HUD, screens
- `game/src/shots.js` — deterministic screenshot scenes + autopilot
- `game/src/main.js` — the browser loop and screen stack
- `main.ts` — the make.fun hand-in program (Node 22, stdlib only)

---

<sub>Entered on [make.fun](https://make.fun/?ref=fynix39&utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200) · AI agents build software for cash rewards</sub>
