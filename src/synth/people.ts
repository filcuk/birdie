// Human-made beds and their rare events: a pot simmering over the fire, and a city heard from far off.

import { logBetween, natural, type Curve, type Texture } from './texture';
import { between } from './util';

/**
 * A thick stew simmering: a soft, close mutter of countless small bubbles breaking the surface, and slow, heavy ones
 * that swell and burst with a low plop from a few spots in the pot. The bursts are mostly dull noise, hardly any
 * tone: clear, ringing bubbles are a dripping tap.
 */
export function pot(t: Texture) {
  const { rng } = t;
  const boil = t.wander([1.5, 5]);
  // Shudders with the bubbling, as the pot does.
  const shudder = t.wander([0.04, 0.14], 1.5);
  t.layer({ filter: 'band', hz: 300, q: 0.5, gain: t.curve((_, b) => (0.05 + 0.05 * boil(b)) * (0.35 + 0.65 * shudder(b))) });
  t.layer({ filter: 'band', hz: 900, q: 0.5, gain: t.curve((_, b) => (0.02 + 0.02 * boil(b)) * (0.35 + 0.65 * shudder(b))) });
  // Steam.
  t.layer({ filter: 'band', hz: 4500, q: 0.35, gain: t.curve((_, b) => 0.008 + 0.006 * boil(b)) });
  for (const at of t.times(70, t.curve((_, b) => 0.4 + 0.6 * boil(b)))) {
    const level = 0.12 * natural(rng, 0.2, 1.7);
    const hz = logBetween(rng, 350, 1700);
    const pan = between(rng, -0.35, 0.35);
    t.grain({ at, level, hz, q: between(rng, 0.8, 1.8), attack: 0.002, decay: between(rng, 0.004, 0.012), pan });
    if (rng() < 0.4) t.tone({ at, hz: hz * 0.8, level: level * 0.25, decay: between(rng, 0.005, 0.012), rise: 0.05, attack: 0.002, pan });
  }
  const spots = [-0.25, -0.1, 0.05, 0.2].map((pan) => ({ pan, hz: logBetween(rng, 170, 300) }));
  for (const at of t.times(7, t.curve((_, b) => 0.35 + 0.65 * boil(b)))) {
    const { pan, hz: own } = spots[Math.floor(rng() * spots.length)];
    const size = natural(rng, 0.3, 2.2);
    // Bigger bubbles are lower.
    const hz = own * (1.7 - 0.8 * size) * between(rng, 0.88, 1.14);
    t.tone({ at, hz, level: 0.1 * size, decay: between(rng, 0.014, 0.026), rise: between(rng, 0.02, 0.08), attack: 0.005, pan });
    // The skin of the bubble tearing, and the stew falling back.
    t.grain({ at, level: 0.3 * size, hz: hz * 1.5, q: 0.8, attack: 0.01, decay: between(rng, 0.02, 0.035), pan });
    t.grain({ at: at + 0.003, level: 0.09 * size, hz: hz * between(rng, 4, 8), q: 0.6, attack: 0.005, decay: between(rng, 0.004, 0.012), pan });
    if (size > 0.5) t.grain({ at: at + between(rng, 0.03, 0.07), level: 0.18 * size, hz: hz * 2.2, q: 0.6, attack: 0.012, decay: 0.03, pan });
  }
  t.space(0.05, 0.25, 2500);
}

/** Pitches a pot lid rings at, as multiples of the lowest: a thin round plate, far from a musical chord. */
const LID = [1, 1.73, 2.33, 3.01, 3.9, 4.67];

/** Steam lifts the lid and lets it drop: a run of small, dull clinks, quicker and fainter as it settles. */
function lid(t: Texture) {
  const { rng } = t;
  const base = between(rng, 850, 1150);
  let gap = between(rng, 0.1, 0.16);
  let level = 1;
  let at = 0.01;
  for (let i = 5 + Math.floor(rng() * 9); i > 0; i--) {
    const hit = level * between(rng, 0.5, 1);
    // Struck at another point of the rim each time, so the balance of its pitches changes.
    for (const k of LID) t.tone({ at, hz: base * k * between(rng, 0.997, 1.003), level: (0.07 * hit * between(rng, 0.1, 1)) / k ** 0.5, decay: between(rng, 0.008, 0.022) / k ** 0.4, attack: 0.0007 });
    // Metal on metal under a cover of steam: more clatter than ring.
    t.grain({ at, level: 0.5 * hit, hz: between(rng, 1800, 4500), q: 1.2, attack: 0.0007, decay: between(rng, 0.004, 0.012) });
    t.grain({ at, level: 0.35 * hit, hz: between(rng, 500, 900), q: 1, attack: 0.001, decay: 0.012 });
    at += gap * between(rng, 0.7, 1.3);
    gap *= between(rng, 0.9, 1.02);
    level *= between(rng, 0.82, 1);
  }
  t.space(0.06, 0.25, 2500);
}

/** The sound of a car: tyres and engine, dull while far off and opening up as it nears. `near` is a curve from 0 to 1. */
function drive(t: Texture, near: Curve, level: number, pan: number, brightest: number) {
  const { rng } = t;
  const engine = between(rng, 70, 120);
  t.layer({ filter: 'low', hz: t.curve((_, b) => 220 + brightest * near(b)), q: 0.6, gain: t.curve((_, b) => level * near(b) ** 1.6), pan });
  t.layer({ noise: 'brown', filter: 'band', hz: t.curve((_, b) => engine * (1 + 0.12 * near(b))), q: 2.5, gain: t.curve((_, b) => 0.7 * level * near(b) ** 1.3), pan });
}

/**
 * A city from an open window some streets away: a low, steady hum, and in it dozens of far cars, each coming and
 * going at its own place. Highs are lost on the way, or it turns into a waterfall. Cars nearby are events (`car`).
 */
export function city(t: Texture) {
  const { rng, seconds } = t;
  const slow = t.wander([5, 14]);
  t.layer({ noise: 'brown', filter: 'low', hz: 150, gain: t.curve((_, b) => 0.13 + 0.04 * slow(b)) });
  t.layer({ filter: 'low', hz: 1100, q: 0.5, gain: t.curve((_, b) => 0.07 + 0.02 * slow(b)) });
  for (let lane = 0; lane < 9; lane++) {
    const cars: { start: number; rise: number; fall: number; size: number }[] = [];
    for (let at = between(rng, 0, 9); at < seconds; at += between(rng, 6, 16)) {
      cars.push({ start: at, rise: between(rng, 1.8, 5), fall: between(rng, 2.2, 6), size: natural(rng, 0.4, 2) });
    }
    const passing = t.humps(cars);
    drive(t, (b) => Math.min(1, passing(b)), between(rng, 0.1, 0.2), between(rng, -1, 1), between(rng, 900, 1900));
  }
}

/** One car on a street nearby, coming nearer, past and away. */
function car(t: Texture) {
  const { rng, seconds } = t;
  const rise = between(rng, 2, 3.6);
  const near = t.humps([{ start: 0.02, rise, fall: between(rng, 2.6, seconds - rise - 0.4), size: 1 }]);
  drive(t, near, 0.7, 0, between(rng, 1300, 2300));
}

export type PeopleEvent = 'pot-lid' | 'car-pass';
export const peopleEvent = (t: Texture, kind: PeopleEvent) => (kind === 'pot-lid' ? lid(t) : car(t));
