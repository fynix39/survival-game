// Seeded randomness for Emberwood: one mulberry32 stream per system, derived
// from the world seed, so one seed always builds one world and one game.
// Nothing in the rules ever calls Math.random — determinism is a feature,
// not an accident (seed sweeps, shared seeds, replayable bugs).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A small RNG object with the helpers generation code actually needs. */
export function makeRng(seed) {
  const next = mulberry32(seed);
  return {
    next,
    /** Float in [min, max). */
    range(min, max) { return min + next() * (max - min); },
    /** Integer in [min, max] inclusive. */
    int(min, max) { return min + Math.floor(next() * (max - min + 1)); },
    /** One element of a non-empty array. */
    pick(items) { return items[Math.floor(next() * items.length)]; },
    /** True with probability p. */
    chance(p) { return next() < p; },
  };
}

/** Derive a child stream for one system so adding a roll in one place never
 *  reshuffles another system's sequence. */
export function childSeed(seed, salt) {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < salt.length; i += 1) {
    h = Math.imul(h ^ salt.charCodeAt(i), 2654435761) >>> 0;
    h ^= h >>> 13;
  }
  return h >>> 0;
}
