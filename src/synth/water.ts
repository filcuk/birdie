// Water beds built from single events. Running water is heard through its bubbles:
// each drop over a stone traps air, and the air rings. A steady hiss alone sounds like a radio.

import { logBetween, natural, type Curve, type Texture } from './texture';
import { between } from './util';

interface Spot {
  pan: number;
  /** Lowest and highest pitch of its bubbles, Hz. */
  hz: [number, number];
  /** Bubbles per second while it is babbling. */
  perSecond: number;
  level: number;
  /** Seconds between changes of mood; short makes it chatter. */
  gap: [number, number];
  /** Above 1 it pauses more often between gurgles. */
  shape: number;
  /** Lower gives more loud bubbles among the small ones. */
  rarity?: number;
}

/** One place where water tumbles: its bubbles come in runs, and the pitch wanders within each run. */
function babble(t: Texture, spot: Spot) {
  const { rng } = t;
  const busy = t.wander(spot.gap, spot.shape);
  const pitch = t.wander([spot.gap[0] * 0.6, spot.gap[1] * 0.8]);
  const [lo, hi] = spot.hz;
  for (const at of t.times(spot.perSecond, busy)) {
    const centre = lo * (hi / lo) ** t.at(pitch, at);
    const hz = Math.min(hi * 1.3, Math.max(lo * 0.8, centre * 2 ** between(rng, -0.45, 0.45)));
    t.tone({
      at,
      hz,
      level: spot.level * natural(rng, 0.12, spot.rarity ?? 1.5) * (0.4 + 0.6 * t.at(busy, at)),
      rise: rng() ** 3 * 0.12,
      attack: between(rng, 0.001, 0.004),
      pan: spot.pan + between(rng, -0.1, 0.1),
    });
  }
}

/** Water slapping down: a soft burst, a gulp of air under it and a few droplets after. */
function splash(t: Texture, at: number, level: number, hz: number, pan: number) {
  const { rng } = t;
  t.grain({ at, level, hz, q: 0.5, attack: between(rng, 0.008, 0.03), decay: between(rng, 0.03, 0.11), pan });
  t.grain({ at: at + between(rng, 0.005, 0.03), level: level * 0.5, hz: hz * between(rng, 0.35, 0.6), q: 1.5, attack: 0.008, decay: between(rng, 0.02, 0.05), pan });
  for (let i = Math.floor(between(rng, 3, 10)); i > 0; i--) {
    const later = at + between(rng, 0.03, 0.25);
    t.tone({ at: later, level: level * between(rng, 0.04, 0.18), hz: logBetween(rng, 900, 4500), rise: 0.03, pan: pan + between(rng, -0.2, 0.2) });
  }
}

/**
 * The finest bubbles and droplets, far more than can be told apart. They give water its
 * sparkle, and unlike noise they never blend into a hiss.
 */
function sparkle(t: Texture, perSecond: number, level: number, hz: [number, number], gap: [number, number] = [0.1, 0.6]) {
  const { rng } = t;
  for (const side of [-0.5, 0.5]) {
    const busy = t.wander(gap);
    const chance = t.curve((_, b) => 0.3 + 0.7 * busy(b));
    for (const at of t.times(perSecond / 2, chance)) {
      const pan = side + between(rng, -0.5, 0.5);
      const f = logBetween(rng, ...hz);
      const size = level * natural(rng, 0.15, 1.5);
      if (rng() < 0.6) t.tone({ at, level: size, hz: f, rise: 0.02, attack: 0.0007, pan });
      else t.grain({ at, level: size * 1.4, hz: f, q: 1.2, attack: 0.001, decay: between(rng, 0.002, 0.007), pan });
    }
  }
}

/** A flickering rush of water at one place, never quite steady. */
function rush(t: Texture, hz: number, level: number, pan: number, q = 0.6, depth = 0.6): Curve {
  const surge = t.wander([0.25, 1.3], 1.3);
  const flicker = t.wander([0.03, 0.12]);
  const strength = t.curve((_, b) => level * (1 - depth + depth * surge(b)) * (0.65 + 0.7 * flicker(b)));
  t.layer({ filter: 'band', hz: t.curve((_, b) => hz * (0.75 + 0.6 * surge(b))), q, gain: strength, pan });
  return surge;
}

/** A river: a broad rush that gushes here and there, with splashes and deep gulps. */
export function river(t: Texture) {
  const { rng } = t;
  t.layer({ filter: 'low', hz: 1100, gain: 0.14 });
  for (const [hz, pan] of [[420, -0.5], [700, 0.45], [1100, -0.15], [1900, 0.7], [3200, -0.75]]) {
    const surge = rush(t, hz, 0.36, pan, 0.5, 0.75);
    for (const at of t.times(5, surge)) splash(t, at, 0.7 * natural(rng, 0.15, 1.6), hz * between(rng, 0.9, 1.8), pan + between(rng, -0.2, 0.2));
  }
  for (const pan of [-0.6, 0, 0.6]) {
    babble(t, { pan, hz: [280, 800], perSecond: 26, level: 0.16, gap: [0.2, 1], shape: 1.4 });
    babble(t, { pan: -pan * 0.7, hz: [700, 2400], perSecond: 70, level: 0.14, gap: [0.15, 0.8], shape: 1 });
  }
  sparkle(t, 500, 0.16, [1800, 7000]);
}

/** A gentle stream: smooth water slipping past, a soft murmur of small bubbles close by. */
export function stream(t: Texture) {
  t.layer({ filter: 'band', hz: 1300, q: 0.35, gain: 0.03 });
  rush(t, 700, 0.05, -0.4);
  rush(t, 1700, 0.05, 0.5);
  for (const [lo, hi, pan, level] of [[430, 950, -0.55, 0.1], [600, 1500, 0.35, 0.11], [900, 2300, -0.1, 0.1], [1300, 3300, 0.7, 0.1]]) {
    babble(t, { pan, hz: [lo, hi], perSecond: 75, level, gap: [0.3, 1.4], shape: 0.8, rarity: 2 });
  }
  sparkle(t, 420, 0.07, [1500, 7000], [0.2, 1]);
}

/**
 * A thread of water running into a small pool. The bubbles follow so closely that
 * it tinkles on without a break; single loud ones would make it drip.
 */
export function trickle(t: Texture) {
  rush(t, 2600, 0.03, 0.1, 0.5, 0.3);
  for (const [lo, hi, pan, level, perSecond] of [[900, 2300, -0.2, 0.09, 110], [1500, 3800, 0.25, 0.1, 140], [520, 1100, 0.05, 0.04, 70]]) {
    babble(t, { pan, hz: [lo, hi], perSecond, level, gap: [0.12, 0.6], shape: 0.5, rarity: 2.6 });
  }
  sparkle(t, 320, 0.06, [2500, 8000]);
}

/** Shallow water chattering over stones: many small falls, each with its own voice and rhythm. */
export function brook(t: Texture) {
  const { rng } = t;
  t.layer({ filter: 'band', hz: 1500, q: 0.35, gain: 0.03 });
  rush(t, 900, 0.06, -0.5);
  rush(t, 2200, 0.06, 0.5);
  for (const [lo, hi, pan, level] of [
    [380, 800, -0.35, 0.17],
    [480, 1100, 0.5, 0.17],
    [600, 1500, -0.75, 0.18],
    [800, 2000, 0.1, 0.18],
    [1100, 2900, 0.75, 0.17],
    [1500, 4000, -0.15, 0.16],
  ]) {
    babble(t, { pan, hz: [lo, hi], perSecond: 110, level, gap: [0.08, 0.45], shape: 1.5, rarity: 1.7 });
  }
  sparkle(t, 500, 0.1, [1800, 8000], [0.06, 0.4]);
  for (const at of t.times(2.5)) splash(t, at, between(rng, 0.08, 0.3), logBetween(rng, 900, 2800), between(rng, -0.8, 0.8));
}

/** Water stepping down over many small falls, each at its own place, pitch and strength. */
export function cascades(t: Texture) {
  const { rng } = t;
  t.layer({ filter: 'band', hz: 1600, q: 0.35, gain: 0.07 });
  sparkle(t, 500, 0.12, [1800, 8000]);
  for (const [hz, pan, level] of [[520, -0.7, 0.22], [850, 0.6, 0.26], [1300, -0.25, 0.22], [2100, 0.85, 0.18], [3200, 0.2, 0.15], [4600, -0.9, 0.12]]) {
    const surge = rush(t, hz, level, pan, 0.8, 0.6);
    // The pool under each fall: small, high falls have small pools.
    babble(t, { pan, hz: [Math.max(360, hz * 0.45), hz * 1.1], perSecond: 45, level: level * 0.5, gap: [0.1, 0.5], shape: 1.2 });
    for (const at of t.times(3, surge)) splash(t, at, level * natural(rng, 0.25, 1.8), hz * between(rng, 1, 1.8), pan);
  }
}

/** Waves breaking on rocks: a heave, a crash in several places, spray falling back and water draining out of the cracks. */
export function rockWaves(t: Texture) {
  const { rng, seconds } = t;
  const starts: number[] = [];
  for (let at = 0; at < seconds - 4; at += between(rng, 4.5, 9)) starts.push(at);
  const waves = starts.map((start) => ({ start, rise: between(rng, 1.3, 2.4), size: natural(rng, 0.4, 1.5) }));
  const heave = t.humps(waves.map((w) => ({ ...w, fall: 1.6 })));
  const wash = t.humps(waves.map((w) => ({ start: w.start + w.rise * 0.8, rise: 0.5, fall: between(rng, 2.5, 4.5), size: w.size })));
  t.layer({ noise: 'brown', filter: 'low', hz: 260, gain: t.curve((_, b) => 0.1 + 0.32 * heave(b)) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 450 + 900 * heave(b)), q: 0.5, gain: t.curve((_, b) => 0.07 + 0.4 * heave(b) ** 2) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 500 + 700 * wash(b)), q: 0.5, gain: t.curve((_, b) => 0.06 + 0.55 * wash(b)) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 1500 + 2600 * wash(b)), q: 0.4, gain: t.curve((_, b) => 0.03 + 0.36 * wash(b)) });
  sparkle(t, 220, 0.09, [1200, 6000]);

  // Between waves the water sloshes about in the gaps.
  for (const pan of [-0.6, 0.5]) babble(t, { pan, hz: [380, 1500], perSecond: 45, level: 0.09, gap: [0.3, 1.5], shape: 1.6 });

  for (const w of waves) {
    const hit = w.start + w.rise;
    const side = between(rng, -0.6, 0.6);
    for (let i = 0; i < 2 + Math.floor(rng() * 4); i++) {
      const at = hit + (i ? between(rng, 0.05, 0.75) : 0);
      const pan = side + between(rng, -0.4, 0.4);
      const level = w.size * (i ? between(rng, 0.25, 0.7) : 1);
      t.grain({ at, level: level * 1.5, hz: between(rng, 130, 260), q: 0.7, attack: 0.02, decay: between(rng, 0.1, 0.2), pan });
      t.grain({ at, level: level * 1.1, hz: between(rng, 600, 1400), q: 0.5, attack: 0.03, decay: between(rng, 0.2, 0.45), pan });
      t.grain({ at: at + 0.03, level: level * 0.6, hz: between(rng, 2600, 5000), q: 0.5, attack: 0.06, decay: between(rng, 0.25, 0.6), pan });
    }
    // Spray pattering back, thinning out.
    for (let i = Math.floor(w.size * 320); i > 0; i--) {
      const at = hit + 0.2 + 1.8 * rng() ** 1.6;
      t.grain({ at, level: 0.16 * w.size * natural(rng, 0.2, 2), hz: logBetween(rng, 1400, 6500), q: 1, decay: between(rng, 0.002, 0.008), pan: side + between(rng, -0.6, 0.6) });
    }
    // Draining: gurgles that slow down.
    for (let i = Math.floor(w.size * 260); i > 0; i--) {
      const at = hit + 0.6 + 4 * rng() ** 1.5;
      t.tone({ at, level: 0.11 * w.size * natural(rng, 0.2, 2), hz: logBetween(rng, 420, 3200), rise: rng() ** 3 * 0.12, attack: 0.003, pan: side + between(rng, -0.5, 0.5) });
    }
  }
}

/** Light rain in the open: nothing but drops, from a haze of far ones to single near ones. */
export function lightRain(t: Texture) {
  const { rng } = t;
  const density = t.wander([2, 7]);
  // Far drops are so many that they blend by themselves.
  for (const at of t.times(1100)) {
    t.grain({ at, level: 0.07 * natural(rng, 0.25, 2), hz: logBetween(rng, 1500, 8000), q: 0.6, decay: between(rng, 0.0008, 0.003), pan: between(rng, -1, 1) });
  }
  t.layer({ filter: 'low', hz: 1500, gain: t.curve((_, b) => 0.03 + 0.03 * density(b)) });
  for (const at of t.times(150, t.curve((_, b) => 0.4 + 0.6 * density(b)))) {
    t.grain({ at, level: 0.2 * natural(rng, 0.2, 2.2), hz: logBetween(rng, 600, 6000), q: 0.6, attack: 0.0005, decay: between(rng, 0.002, 0.007), pan: between(rng, -0.9, 0.9) });
  }
  for (const at of t.times(9)) {
    const pan = between(rng, -0.8, 0.8);
    const level = 0.32 * natural(rng, 0.3, 2.2);
    t.grain({ at, level, hz: logBetween(rng, 900, 3800), q: 0.5, attack: 0.0006, decay: between(rng, 0.003, 0.009), pan });
    // Some land in a puddle.
    if (rng() < 0.4) t.tone({ at: at + between(rng, 0.004, 0.02), level: level * 0.12, hz: logBetween(rng, 1100, 3400), rise: 0.03, pan });
  }
}

/** One drop on a leaf: a tick, the leaf's hollow knock, then what rolls off lands lower down. */
function leafDrop(t: Texture, at: number, level: number, pan: number) {
  const { rng } = t;
  const leaf = logBetween(rng, 450, 1300);
  t.grain({ at, level: level * 0.9, hz: logBetween(rng, 2200, 6000), q: 0.6, decay: between(rng, 0.001, 0.003), pan });
  t.grain({ at, level, hz: leaf * 1.8, q: 0.8, decay: between(rng, 0.003, 0.008), pan });
  t.tone({ at, level: level * 0.1, hz: leaf, decay: between(rng, 0.005, 0.011), rise: -0.05, attack: 0.0008, pan });
  if (rng() < 0.55) {
    const later = at + between(rng, 0.05, 0.16);
    const low = pan + between(rng, -0.15, 0.15);
    t.grain({ at: later, level: level * 0.45, hz: logBetween(rng, 700, 2000), q: 0.7, attack: 0.001, decay: between(rng, 0.005, 0.013), pan: low });
    t.grain({ at: later + 0.012, level: level * 0.2, hz: logBetween(rng, 2000, 4000), q: 0.8, attack: 0.002, decay: 0.006, pan: low });
  }
}

/** Rain on leaves: a dull patter further off, single drops knocking on leaves close by. */
export function leafRain(t: Texture) {
  const { rng } = t;
  const density = t.wander([1.5, 6]);
  t.layer({ filter: 'low', hz: 700, gain: t.curve((_, b) => 0.03 + 0.03 * density(b)) });
  t.layer({ filter: 'band', hz: 1700, q: 0.3, gain: t.curve((_, b) => 0.01 + 0.012 * density(b)) });
  for (const at of t.times(700)) {
    t.grain({ at, level: 0.1 * natural(rng, 0.25, 2), hz: logBetween(rng, 900, 5000), q: 0.6, decay: between(rng, 0.0015, 0.005), pan: between(rng, -1, 1) });
  }
  for (const at of t.times(110, t.curve((_, b) => 0.35 + 0.65 * density(b)))) {
    t.grain({ at, level: 0.32 * natural(rng, 0.15, 1.8), hz: logBetween(rng, 600, 3200), q: 1, decay: between(rng, 0.003, 0.009), pan: between(rng, -0.9, 0.9) });
  }
  for (const at of t.times(16, t.curve((_, b) => 0.4 + 0.6 * density(b)))) {
    leafDrop(t, at, 0.75 * natural(rng, 0.25, 1.7), between(rng, -0.85, 0.85));
  }
}
