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
 * Countless tiny touches of leaf on leaf, too many and too small to tell apart: the fine sizzle
 * of real foliage. Soft-edged, or they tick like rain; in bursts, they flap like plastic.
 */
function contacts(t: Texture, wind: Curve, perSecond: number, level: number, pan: number) {
  const { rng } = t;
  for (const at of t.times(perSecond, t.curve((_, b) => wind(b) ** 1.5))) {
    t.grain({ at, level: level * between(rng, 0.3, 1), hz: logBetween(rng, 2500, 7000), q: 0.7, attack: between(rng, 0.003, 0.008), decay: between(rng, 0.004, 0.012), pan: pan + between(rng, -0.3, 0.3) });
  }
}

/**
 * Leaves close by: a soft, airy rustle that shifts from side to side. The leaves brush
 * past each other rather than tick; sharp little clicks turn it into a plastic bag.
 * Countless small, alike swishes blur into one sound: a few big ones are heard one by one.
 */
export function leaves(t: Texture) {
  const breeze = t.wander([2, 6]);
  // The air itself moves with the breeze; a steady layer under it reads as white noise.
  t.layer({ filter: 'low', hz: 5000, gain: t.curve((_, b) => 0.1 + 0.25 * breeze(b)) });
  // A little depth: the air moving through the whole crown, low down.
  t.layer({ noise: 'brown', filter: 'low', hz: 220, gain: t.curve((_, b) => 0.05 + 0.12 * breeze(b)) });
  for (const pan of [-0.8, -0.4, 0, 0.4, 0.8]) {
    const own = t.wander([1, 3.5]);
    const wind = t.curve((_, b) => 0.55 * breeze(b) + 0.45 * own(b));
    const shake = t.wander([0.12, 0.45]);
    const strength = t.curve((_, b) => (0.4 + 0.6 * wind(b)) * (0.9 + 0.2 * shake(b)));
    // Brighter as the wind picks up, as more and smaller leaves move.
    t.layer({ filter: 'band', hz: t.curve((_, b) => 1300 + 1900 * wind(b) ** 1.3), q: 0.35, gain: t.curve((_, b) => 0.3 * strength(b)), pan });
    brush(t, wind, 30, 0.09, [1300, 4000], pan);
    contacts(t, wind, 140, 0.12, pan);
  }
  t.space(0.15, 0.3, 3000);
}

/**
 * A whole wood moving: a deep, wide roar that rolls from tree to tree, leaves far off on top.
 * No single swishes: at this distance they blur, and alone they sound out of place.
 */
export function canopy(t: Texture) {
  const gust = t.wander([2.5, 7], 1.3);
  // The bass of trunks and big crowns moving, wide and slow.
  t.layer({ noise: 'brown', filter: 'low', hz: t.curve((_, b) => 140 + 80 * gust(b)), gain: t.curve((_, b) => 0.2 + 0.4 * gust(b)) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 90 + 60 * gust(b)), q: 0.7, gain: t.curve((_, b) => 0.25 + 0.45 * gust(b)) });
  for (const [i, pan] of [-0.8, -0.3, 0.3, 0.8].entries()) {
    const own = t.wander([0.8, 3], 1.3);
    const shake = t.wander([0.5, 1.5]);
    // The gust reaches each tree a little later.
    const late = t.curve((s) => t.at(gust, s - i * 0.7));
    const wind = t.curve((_, b) => 0.6 * late(b) + 0.4 * own(b));
    t.layer({ filter: 'band', hz: t.curve((_, b) => 230 + 420 * wind(b)), q: 0.6, gain: t.curve((_, b) => 0.42 * (0.08 + 0.92 * wind(b) ** 1.6) * (0.85 + 0.3 * shake(b))), pan });
    t.layer({ filter: 'band', hz: t.curve((_, b) => 900 + 1000 * wind(b)), q: 0.5, gain: t.curve((_, b) => 0.13 * (0.08 + 0.92 * wind(b) ** 1.8) * (0.85 + 0.3 * shake(b))), pan });
  }
  t.space(0.12, 0.5, 1500);
}

/**
 * Boughs of one tree swaying in the same wind. A gust crosses the tree, each bough answers in
 * turn, then rocks on by itself, slower for the big ones and less each time. Mostly the low
 * breath of air through wood; leaves only follow as a dull hush. A second tree stands further back.
 */
export function branches(t: Texture) {
  const { rng, seconds } = t;
  const gusts: { at: number; size: number }[] = [];
  for (let at = between(rng, 0, 2); at < seconds - 5; at += between(rng, 7, 13)) gusts.push({ at, size: between(rng, 0.45, 1) });

  const bough = (pan: number, lag: number, rock: number, depth: number, level: number) => {
    const sweeps = gusts.flatMap(({ at, size }) => {
      const start = at + lag + between(rng, 0, 0.5);
      const strength = size * between(rng, 0.7, 1);
      // The push, then two or three swings back and forth.
      return Array.from({ length: 4 }, (_, n) => ({
        start: start + n * rock * between(rng, 0.92, 1.08),
        rise: rock * (n ? 0.55 : 0.75),
        fall: rock * 0.95,
        size: strength * 0.55 ** n,
      }));
    });
    const swing = t.humps(sweeps);
    const own = t.wander([1.5, 5]);
    const shake = t.wander([0.3, 1]);
    const move = t.curve((_, b) => Math.min(1.2, 0.06 + 0.14 * own(b) + 0.85 * swing(b)));
    // Air through the wood: deeper for the thick boughs.
    t.layer({ filter: 'band', hz: t.curve((_, b) => depth * (0.7 + 0.9 * move(b))), q: 0.8, gain: t.curve((_, b) => level * 0.42 * move(b) ** 1.6), pan });
    t.layer({ filter: 'band', hz: t.curve((_, b) => depth * (1.8 + 1.7 * move(b))), q: 0.6, gain: t.curve((_, b) => level * 0.3 * move(b) ** 1.7 * (0.8 + 0.4 * shake(b))), pan });
    // Its leaves trail a little behind: a dull, smooth hush. Single swishes up high slap like plastic.
    const trail = t.curve((s) => t.at(move, s - 0.25));
    t.layer({ filter: 'band', hz: t.curve((_, b) => 1000 + 500 * trail(b)), q: 0.4, gain: t.curve((_, b) => level * 0.24 * trail(b) ** 1.5 * (0.9 + 0.2 * shake(b))), pan });
  };

  // The tree behind: duller, blurred by distance.
  bough(-0.85, 1.4, 2.6, 260, 0.5);
  bough(0.85, 2.2, 2.9, 230, 0.5);
  // Distance makes it duller, not more echoing: strong short echoes buzz when it swells.
  t.space(0.12, 0.5, 1200);
  bough(-0.55, 0, 1.9, 380, 0.8);
  bough(0.1, 0.5, 2.4, 290, 1);
  bough(0.35, 0.7, 1.3, 560, 0.55);
  bough(0.7, 1, 1.6, 450, 0.7);
  t.layer({ filter: 'low', hz: 700, gain: 0.05 });
  t.space(0.06, 0.4, 2200);
}
