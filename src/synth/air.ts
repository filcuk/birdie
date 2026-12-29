// Beds moved by the wind: howling, leaves, branches and a whole canopy.

import { logBetween, type Curve, type Texture } from './texture';
import { between } from './util';

/**
 * Howling: wind over gaps and edges. Each gap sings around its own pitch, and all
 * of them rise and swell together with the wind, a little apart.
 */
export function howl(t: Texture) {
  const wind = t.wander([1.8, 5]);
  const shiver = t.wander([0.2, 0.7]);
  t.layer({ noise: 'brown', filter: 'low', hz: 180, gain: t.curve((_, b) => 0.03 + 0.05 * wind(b)) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 260 + 380 * wind(b)), q: 0.9, gain: t.curve((_, b) => 0.02 + 0.09 * wind(b)) });
  // [lowest and highest pitch, sharpness, level, place]; the sharp ones are the voices in the wind.
  for (const [low, high, q, level, pan] of [
    [210, 640, 4, 0.4, -0.25],
    [230, 620, 22, 1.5, 0.2],
    [600, 1560, 26, 0.6, -0.1],
    [360, 900, 18, 0.9, 0.6],
  ]) {
    const own = t.wander([0.8, 3]);
    const speed = t.curve((_, b) => 0.7 * wind(b) + 0.2 * own(b) + 0.1 * shiver(b));
    t.layer({
      filter: 'band',
      hz: t.curve((_, b) => low * (high / low) ** speed(b)),
      q,
      gain: t.curve((_, b) => level * (0.04 + speed(b) ** 1.7) * (0.3 + 0.7 * own(b)) * (0.8 + 0.4 * shiver(b))),
      pan,
    });
  }
}

/** Leaves brushing past each other: soft swishes that come and go with `wind`. Short ticks sound like rain or plastic. */
function brush(t: Texture, wind: Curve, perSecond: number, level: number, hz: [number, number], pan: number) {
  const { rng } = t;
  for (const at of t.times(perSecond, wind)) {
    t.grain({
      at,
      level: level * between(rng, 0.4, 1) * (0.4 + 0.6 * t.at(wind, at)),
      hz: logBetween(rng, ...hz),
      q: 0.6,
      attack: between(rng, 0.03, 0.09),
      decay: between(rng, 0.05, 0.14),
      pan: pan + between(rng, -0.3, 0.3),
    });
  }
}

/**
 * Leaves close by: a soft, airy rustle that shifts from side to side. The leaves brush
 * past each other rather than tick; sharp little clicks turn it into a plastic bag.
 */
export function leaves(t: Texture) {
  t.layer({ filter: 'low', hz: 5000, gain: 0.3 });
  for (const pan of [-0.7, 0, 0.7]) {
    const wind = t.wander([0.8, 3]);
    const shake = t.wander([0.12, 0.45]);
    const strength = t.curve((_, b) => (0.3 + 0.7 * wind(b)) * (0.8 + 0.4 * shake(b)));
    t.layer({ filter: 'band', hz: t.curve((_, b) => 1500 + 1400 * wind(b)), q: 0.35, gain: t.curve((_, b) => 0.4 * strength(b)), pan });
    brush(t, wind, 18, 0.2, [1300, 4200], pan);
  }
  t.space(0.15, 0.3, 3000);
}

/** A whole wood moving: a deep, wide roar that rolls from tree to tree, leaves far off on top. */
export function canopy(t: Texture) {
  const gust = t.wander([2.5, 7], 1.3);
  t.layer({ noise: 'brown', filter: 'low', hz: 200, gain: t.curve((_, b) => 0.06 + 0.2 * gust(b)) });
  for (const [i, pan] of [-0.8, -0.3, 0.3, 0.8].entries()) {
    const own = t.wander([0.8, 3], 1.3);
    const shake = t.wander([0.2, 0.7]);
    // The gust reaches each tree a little later.
    const late = t.curve((s) => t.at(gust, s - i * 0.7));
    const wind = t.curve((_, b) => 0.6 * late(b) + 0.4 * own(b));
    t.layer({ filter: 'band', hz: t.curve((_, b) => 230 + 420 * wind(b)), q: 0.6, gain: t.curve((_, b) => 0.42 * (0.08 + 0.92 * wind(b) ** 1.6) * (0.8 + 0.4 * shake(b))), pan });
    t.layer({ filter: 'band', hz: t.curve((_, b) => 900 + 1300 * wind(b)), q: 0.5, gain: t.curve((_, b) => 0.17 * (0.06 + 0.94 * wind(b) ** 1.8) * (0.6 + 0.8 * shake(b))), pan });
    brush(t, wind, 14, 0.12, [700, 2600], pan);
  }
}

/** Boughs swinging: each sweep whooshes through the air, and its leaves swish along. */
export function branches(t: Texture) {
  const { rng, seconds } = t;
  for (const pan of [-0.65, 0.05, 0.7]) {
    const sweeps: { start: number; rise: number; fall: number; size: number }[] = [];
    // A bough swings back after each sweep, less far.
    for (let at = between(rng, 0, 3); at < seconds - 3; at += between(rng, 3.5, 8)) {
      const rise = between(rng, 0.7, 1.5);
      const fall = between(rng, 0.9, 2);
      const size = between(rng, 0.45, 1);
      sweeps.push({ start: at, rise, fall, size });
      sweeps.push({ start: at + rise + fall * 0.7, rise: rise * 0.8, fall: fall * 1.1, size: size * between(rng, 0.3, 0.6) });
    }
    const swing = t.humps(sweeps);
    const shake = t.wander([0.15, 0.5]);
    t.layer({ filter: 'band', hz: t.curve((_, b) => 450 + 900 * swing(b)), q: 0.7, gain: t.curve((_, b) => 0.03 + 0.3 * swing(b) ** 1.3), pan });
    t.layer({ filter: 'band', hz: t.curve((_, b) => 2200 + 1600 * swing(b)), q: 0.45, gain: t.curve((_, b) => (0.03 + 0.24 * swing(b)) * (0.75 + 0.5 * shake(b))), pan });
    brush(t, t.curve((_, b) => Math.min(1, 0.06 + swing(b))), 26, 0.28, [1300, 4500], pan);
  }
}
