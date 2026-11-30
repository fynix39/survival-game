// Emberwood — Survive the Long Night: every tuning number, item, recipe and contract.
// One file holds the whole balance so a designer can retune the game without touching rules.
export const VIEW_W = 1280;
export const VIEW_H = 720;
export const WORLD_W = 2400;
export const WORLD_H = 1600;
export const STEP = 1 / 30;

// A day is 150 s: 90 s of daylight, then 60 s of night when the Ashwolves hunt.
export const DAY_LENGTH = 150;
export const DAYLIGHT = 90;
export const DAYS_TO_WIN = 3;

// The player: Wren, a survivor of Emberwood Vale.
export const PLAYER = {
  radius: 16,
  walkSpeed: 178,
  sprintSpeed: 252,
  attackRange: 78,
  attackCooldown: 0.45,
  gatherRange: 76,
  interactRange: 84,
};

// Needs, per the survival-crafting attrition model: a full hunger bar lasts about
// a day and a half of normal activity; warnings fire at 25%; an empty bar costs
// 1 HP every 4 s. Meals are few and large, never a chore of nibbles.
export const NEEDS = {
  maxHealth: 100,
  maxHunger: 100,
  hungerDrainIdle: 0.42,
  hungerDrainSprint: 0.95,
  hungerDrainNight: 0.55,
  warningAt: 25,
  starveEvery: 4,
  starveDamage: 1,
  berryFood: 12,
  mealFood: 30,
  mealHeal: 6,
  bandageHeal: 35,
  shelterRegen: 1.6,
  campfireRegen: 0.5,
};

// The eight inventory slots, one item type each, stacking to 99.
export const ITEMS = {
  wood: { name: 'Pine Wood', color: '#b07a3e', icon: '🪵', edible: false },
  stone: { name: 'Stone', color: '#9aa3ad', icon: '🪨', edible: false },
  fiber: { name: 'Fiber', color: '#c9d18b', icon: '🌿', edible: false },
  berry: { name: 'Ember Berry', color: '#e5484d', icon: '🫐', edible: true, food: 12 },
  mushroom: { name: 'Moon Mushroom', color: '#d9c7f0', icon: '🍄', edible: true, food: 8 },
  ember_shard: { name: 'Ember Shard', color: '#ff9a3c', icon: '🔶', edible: false },
  cooked_meal: { name: 'Cooked Meal', color: '#f2b04e', icon: '🍲', edible: true, food: 30, heal: 6 },
  bandage: { name: 'Bandage', color: '#f5efe0', icon: '🩹', edible: true, heal: 35 },
};
export const SLOT_ORDER = ['wood', 'stone', 'fiber', 'berry', 'mushroom', 'ember_shard', 'cooked_meal', 'bandage'];
export const MAX_STACK = 99;

// Gathering nodes: how long one yield takes (hands vs Stone Axe) and how many
// yields a node holds before it is spent and must regrow.
export const NODES = {
  pine: { name: 'Pine', yields: 'wood', hits: 4, gatherHands: 1.7, gatherAxe: 0.85, color: '#2e6b34' },
  rock: { name: 'Boulder', yields: 'stone', hits: 3, gatherHands: 2.1, gatherAxe: 1.05, color: '#8b939e' },
  berry_bush: { name: 'Berry Bush', yields: 'berry', hits: 3, gatherHands: 0.8, gatherAxe: 0.8, color: '#7a2e3d' },
  mushroom: { name: 'Mushroom Patch', yields: 'mushroom', hits: 2, gatherHands: 0.8, gatherAxe: 0.8, color: '#8a6fc0' },
  fiber_bush: { name: 'Fiber Shrub', yields: 'fiber', hits: 3, gatherHands: 0.8, gatherAxe: 0.8, color: '#7d8f4a' },
};

// Recipes are data: a recipe is discovered the moment the player holds one of
// its ingredients. Crafting is atomic — inputs are only consumed when the
// output fits, so a full bag can never eat materials.
export const RECIPES = [
  { id: 'stone_axe', name: 'Stone Axe', inputs: { wood: 3, stone: 2 }, output: { kind: 'tool', tool: 'stone_axe' }, station: null, desc: 'Chop & mine 2x faster, hit harder' },
  { id: 'torch', name: 'Torch', inputs: { wood: 1, fiber: 1 }, output: { kind: 'tool', tool: 'torch' }, station: null, desc: 'A ring of light; wolves keep their distance' },
  { id: 'campfire', name: 'Campfire', inputs: { wood: 5, stone: 3 }, output: { kind: 'build', build: 'campfire' }, station: null, desc: 'Safe light, warmth, and a place to cook' },
  { id: 'cooked_meal', name: 'Cooked Meal', inputs: { berry: 1 }, output: { kind: 'item', item: 'cooked_meal', count: 1 }, station: 'campfire', desc: 'Roast a berry at the campfire (+30 food)' },
  { id: 'cooked_meal_shroom', name: 'Mushroom Stew', inputs: { mushroom: 1 }, output: { kind: 'item', item: 'cooked_meal', count: 1 }, station: 'campfire', desc: 'A warm stew (+30 food)' },
  { id: 'bandage', name: 'Bandage', inputs: { fiber: 2 }, output: { kind: 'item', item: 'bandage', count: 1 }, station: null, desc: 'Woven fiber, restores 35 HP' },
  { id: 'spike_trap', name: 'Spike Trap', inputs: { wood: 3, stone: 2 }, output: { kind: 'build', build: 'spike_trap' }, station: null, desc: 'Wounds creatures that step on it' },
  { id: 'wall', name: 'Shelter Wall', inputs: { wood: 4, stone: 2 }, output: { kind: 'build', build: 'wall' }, station: 'campfire', desc: 'One of four walls around the fire' },
  { id: 'roof', name: 'Roof', inputs: { wood: 6, fiber: 4 }, output: { kind: 'build', build: 'roof' }, station: 'campfire', desc: 'Finish the shelter once all walls stand' },
  { id: 'campfire_2', name: 'Campfire: Blaze', inputs: { wood: 5, stone: 3, ember_shard: 2 }, output: { kind: 'upgrade', upgrade: 'campfire' }, station: 'campfire', desc: 'Bigger light, faster cooking' },
  { id: 'campfire_3', name: 'Campfire: Beacon', inputs: { wood: 8, stone: 5, ember_shard: 4 }, output: { kind: 'upgrade', upgrade: 'campfire' }, station: 'campfire', desc: 'A beacon against the long night' },
  { id: 'ember_axe', name: 'Ember Axe', inputs: { wood: 4, stone: 3, ember_shard: 3 }, output: { kind: 'tool', tool: 'ember_axe' }, station: 'campfire', desc: 'A shard-bound edge: 3x damage' },
];

// The eight contracts on the notice board: the game's spine, not a free run.
export const CONTRACTS = [
  { id: 'first_light', name: 'First Light', desc: 'Gather 5 Pine Wood', reward: 100 },
  { id: 'stone_tools', name: 'Stone Tools', desc: 'Craft a Stone Axe', reward: 150 },
  { id: 'home_fire', name: 'Home Fire', desc: 'Build a Campfire', reward: 200 },
  { id: 'feed_yourself', name: 'Feed Yourself', desc: 'Cook 3 Cooked Meals', reward: 200 },
  { id: 'four_walls', name: 'Four Walls', desc: 'Raise a full shelter (4 walls + roof)', reward: 300 },
  { id: 'night_one', name: 'Night One', desc: 'Survive the first night', reward: 250 },
  { id: 'wolf_pelt', name: 'Wolf Pelt', desc: 'Drive off 3 Ashwolves', reward: 300 },
  { id: 'long_night', name: 'The Long Night', desc: 'See the dawn of Day 3 with a Beacon fire', reward: 500 },
];

// Creature tuning: the two named threats, built to be told apart at a glance.
export const CREATURES = {
  ashwolf: {
    name: 'Ashwolf', hp: 3, speed: 148, chaseSpeed: 196, damage: 8, radius: 18,
    senseRange: 540, giveUpRange: 700, attackRange: 40, attackCooldown: 1.1,
    color: '#7d8590', darkColor: '#565d68', eye: '#ff5a3c',
  },
  thornboar: {
    name: 'Thornboar', hp: 5, speed: 62, chargeSpeed: 265, damage: 12, radius: 22,
    senseRange: 190, giveUpRange: 420, attackRange: 48, attackCooldown: 1.4,
    color: '#8a5a34', darkColor: '#6b4423', eye: '#ffd23c',
  },
};

export const WEATHER = {
  // One deterministic weather strip per day, keyed by day number.
  schedule: {
    1: [{ from: 0, kind: 'clear' }, { from: 90, kind: 'rain' }],
    2: [{ from: 0, kind: 'fog' }, { from: 30, kind: 'wind' }, { from: 90, kind: 'clear' }],
    3: [{ from: 0, kind: 'fog' }, { from: 25, kind: 'clear' }, { from: 90, kind: 'rain' }],
  },
  defaultKind: 'clear',
};
