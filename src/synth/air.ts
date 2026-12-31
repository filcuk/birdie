// Wind, and beds moved by it: breeze, gusts, howling, leaves, branches and a whole canopy.

import { logBetween, natural, type Curve, type Texture } from './texture';
import { between } from './util';

/**
 * A light breeze: soft, low puffs of air that drift past from one side to the other over quiet, moving
 * air. Little bass and no roar, which is what makes wind sound strong; and no bright hiss that
 * swells and falls, which is a wave on a shore.
 */
export function breeze(t: Texture) {
  const { rng, seconds } = t;
  const still = t.wander([1.5, 6]);
  t.layer({ filter: 'band', hz: t.curve((_, b) => 260 + 120 * still(b)), q: 0.5, gain: t.curve((_, b) => 0.1 + 0.05 * still(b)) });
  const places = [-0.7, -0.25, 0.25, 0.7];
  const puffs: { start: number; rise: number; fall: number; size: number; from: number; to: number }[] = [];
  for (let at = between(rng, 0, 2); at < seconds - 2; at += logBetween(rng, 2, 9)) {
    puffs.push({ start: at, rise: between(rng, 0.7, 3), fall: between(rng, 1, 5), size: natural(rng, 0.3, 2.2), from: between(rng, -1, 1), to: between(rng, -1, 1) });
  }
  for (const pan of places) {
    // Each place hears a puff as it goes by, sooner or later and more or less of it.
    const air = t.humps(puffs.map((p) => {
      const along = Math.abs(p.to - p.from) < 0.1 ? 0.5 : Math.min(1, Math.max(0, (pan - p.from) / (p.to - p.from)));
      const near = p.from + along * (p.to - p.from);
      return { ...p, start: p.start + 1.2 * along, size: p.size * (1 - 0.45 * Math.min(1, Math.abs(pan - near))) };
    }));
    const flutter = t.wander([0.12, 0.7]);
    const force = t.curve((_, b) => Math.min(1.1, air(b)) * (0.55 + 0.9 * flutter(b)));
    t.layer({ filter: 'band', hz: t.curve((_, b) => 230 + 330 * force(b)), q: 0.7, gain: t.curve((_, b) => 0.03 + 0.24 * force(b)), pan });
    // The air itself, up high: a faint hush.
    t.layer({ filter: 'band', hz: t.curve((_, b) => 1100 + 600 * force(b)), q: 0.5, gain: t.curve((_, b) => 0.008 + 0.022 * force(b)), pan });
  }
}

/**
 * Gusty air: rough and torn rather than smooth. The engine brings the gusts themselves, as other
 * sounds follow them; this is the turbulence within one, never twice at the same pace.
 */
export function gusts(t: Texture) {
  const { rng } = t;
  t.layer({ noise: 'brown', filter: 'low', hz: 900, gain: 0.45 });
  for (const [pan, hz] of [[-0.7, 380], [-0.2, 700], [0.35, 520], [0.8, 1000]]) {
    const eddy = t.wander([0.12, 1.6], 1.8);
    const push = t.wander([0.7, 6], 1.5);
    const gain = t.curve((_, b) => 0.12 + 0.5 * push(b) * (0.35 + 0.65 * eddy(b)));
    t.layer({ filter: 'band', hz: t.curve((_, b) => hz * (0.65 + 0.8 * push(b) + 0.35 * eddy(b))), q: 0.55, gain, pan });
  }
  // Buffets: the air slamming into something, now single, now a few close together.
  for (const at of t.times(0.22)) {
    const pan = between(rng, -0.7, 0.7);
    for (let i = 1 + Math.floor(rng() * 3), late = 0; i > 0; i--, late += logBetween(rng, 0.12, 0.7)) {
      t.grain({ at: at + late, level: 0.7 * natural(rng, 0.25, 1.6), hz: logBetween(rng, 130, 420), q: 0.6, attack: between(rng, 0.05, 0.18), decay: between(rng, 0.08, 0.3), pan });
    }
  }
}

/**
 * Howling: wind over gaps and edges. Each gap sings around its own pitch, and all
 * of them rise and swell together with the wind, a little apart. The wind travels far: from a
 * low moan to a high wail and back over several seconds, and its bass thins out as it climbs.
 */
export function howl(t: Texture) {
  const near = t.wander([2, 7]);
  // Long moods: a spell of low moaning, then one that climbs right up.
  const mood = t.wander([7, 16]);
  const wind = t.curve((_, b) => {
    const x = Math.min(1, 0.62 * near(b) + 0.55 * mood(b) * (0.35 + 0.65 * near(b)));
    // Spends more time low and high than in the middle.
    return x * x * (3 - 2 * x);
  });
  const shiver = t.wander([0.2, 0.7]);
  t.layer({ noise: 'brown', filter: 'low', hz: 180, gain: t.curve((_, b) => 0.075 - 0.055 * wind(b)) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 240 + 620 * wind(b)), q: 0.9, gain: t.curve((_, b) => 0.02 + 0.09 * wind(b)) });
  // [lowest and highest pitch, sharpness, level, place]; the sharp ones are the voices in the wind.
  for (const [low, high, q, level, pan] of [
    [190, 980, 4, 0.55, -0.25],
    [210, 940, 20, 1.5, 0.2],
    [540, 2100, 24, 0.5, -0.1],
    [320, 1350, 17, 0.8, 0.6],
  ]) {
    const own = t.wander([0.8, 5]);
    const speed = t.curve((_, b) => 0.78 * wind(b) + 0.16 * own(b) + 0.06 * shiver(b));
    t.layer({
      filter: 'band',
      hz: t.curve((_, b) => low * (high / low) ** speed(b)),
      q,
      gain: t.curve((_, b) => level * (0.07 + speed(b) ** 1.5) * (0.25 + 0.75 * own(b)) * (0.8 + 0.4 * shiver(b))),
      pan,
    });
  }
}

interface Foliage {
  /** Leaves that flutter, per second, at the height of the wind. */
  perSecond: number;
  level: number;
  hz: [number, number];
  /** The blur of all the leaves too far to tell apart, beside the single ones. */
  hush: number;
}

/**
 * Leaves at one place. Each one taps its neighbours a few times at its own uneven pace and
 * comes to rest: these can be told apart, as in a real tree close by. They start softly (sharp ticks
 * are a plastic bag, or rain) and stay close to the hush of all the others, which rises with the wind.
 */
function foliage(t: Texture, wind: Curve, pan: number, { perSecond, level, hz, hush }: Foliage) {
  const { rng } = t;
  t.layer({ filter: 'band', hz: t.curve((_, b) => 2300 + 1500 * wind(b)), q: 0.45, gain: t.curve((_, b) => hush * wind(b) ** 1.5), pan });
  t.layer({ filter: 'band', hz: 750, q: 0.5, gain: t.curve((_, b) => 0.3 * hush * wind(b) ** 1.6), pan });
  for (const at of t.times(perSecond, t.curve((_, b) => Math.min(1, wind(b))))) {
    const force = level * natural(rng, 0.22, 1.9) * (0.35 + 0.65 * t.at(wind, at));
    const colour = logBetween(rng, ...hz);
    const place = pan + between(rng, -0.25, 0.25);
    let pace = logBetween(rng, 0.035, 0.13);
    let late = 0;
    for (let i = 1 + Math.floor(rng() * 6), n = 0; n < i; n++) {
      t.grain({
        at: at + late,
        level: force * between(rng, 0.45, 1) * 0.86 ** n,
        hz: colour * between(rng, 0.8, 1.25),
        q: 0.6,
        attack: between(rng, 0.005, 0.018),
        decay: between(rng, 0.008, 0.035),
        pan: place,
      });
      late += pace * between(rng, 0.55, 1.6);
      pace *= 1.08;
    }
  }
}

/**
 * Leaves close by, in a wind that comes and goes: from almost nothing the crown starts to rustle, then it
 * settles again. An even hush at one level sounds like rushing water. The rustle is countless soft, alike
 * swishes that blur into one sound: leaves that flutter one by one (`foliage`) are plastic bags up close.
 */
export function leaves(t: Texture) {
  const { rng, seconds } = t;
  const stirs: { start: number; rise: number; fall: number; size: number }[] = [];
  for (let at = between(rng, 0.5, 2); at < seconds - 3; at += logBetween(rng, 2.5, 10)) {
    stirs.push({ start: at, rise: between(rng, 0.8, 2.6), fall: between(rng, 1.8, 5.5), size: natural(rng, 0.35, 1.3) });
  }
  for (const pan of [-0.8, -0.4, 0, 0.4, 0.8]) {
    // The same stir, a little sooner or later and stronger or weaker in each part of the crown.
    const stir = t.humps(stirs.map((s) => ({ ...s, start: s.start + between(rng, 0, 0.9), size: s.size * between(rng, 0.55, 1.1) })));
    const shake = t.wander([0.12, 0.45]);
    const wind = t.curve((_, b) => Math.min(1, 0.05 + 0.95 * stir(b)) * (0.85 + 0.3 * shake(b)));
    t.layer({ filter: 'low', hz: 5000, gain: t.curve((_, b) => 0.13 * wind(b)), pan });
    t.layer({ filter: 'band', hz: t.curve((_, b) => 1600 + 1000 * wind(b)), q: 0.35, gain: t.curve((_, b) => 0.3 * wind(b)), pan });
    for (const at of t.times(45, t.curve((_, b) => Math.min(1, wind(b))))) {
      t.grain({
        at,
        level: 0.11 * between(rng, 0.4, 1) * (0.3 + 0.7 * t.at(wind, at)),
        hz: logBetween(rng, 1300, 4000),
        q: 0.6,
        attack: between(rng, 0.03, 0.09),
        decay: between(rng, 0.05, 0.14),
        pan: pan + between(rng, -0.3, 0.3),
      });
    }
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
 * turn, then rocks on by itself, slower for the big ones and less each time. What is heard is their
 * leaves and twigs, dragged one way and back: broad air that swells and falls is a wave on a shore.
 * A second tree stands further back.
 */
export function branches(t: Texture) {
  const { rng, seconds } = t;
  const pushes: { at: number; size: number }[] = [];
  for (let at = between(rng, 0, 2); at < seconds - 6; at += logBetween(rng, 5, 15)) pushes.push({ at, size: between(rng, 0.4, 1) });

  const bough = (pan: number, lag: number, rock: number, depth: number, level: number) => {
    const sweeps = pushes.flatMap(({ at, size }) => {
      const start = at + lag + between(rng, 0, 0.6);
      const strength = size * between(rng, 0.6, 1);
      // The push, then a few swings back and forth, each its own length. Quick to start, so nothing rolls in like surf.
      return Array.from({ length: 2 + Math.floor(rng() * 3) }, (_, n) => ({
        start: start + n * rock * between(rng, 0.85, 1.15),
        rise: rock * between(rng, 0.2, 0.4),
        fall: rock * between(rng, 0.45, 0.75),
        size: strength * 0.62 ** n,
      }));
    });
    const swing = t.humps(sweeps);
    const own = t.wander([1.5, 6]);
    const shake = t.wander([0.08, 0.45]);
    const move = t.curve((_, b) => Math.min(0.95, (0.03 + 0.1 * own(b) + 0.9 * swing(b)) * (0.65 + 0.7 * shake(b))));
    // A little air through the wood, deeper for the thick boughs.
    t.layer({ filter: 'band', hz: t.curve((_, b) => depth * (0.8 + 0.6 * move(b))), q: 0.8, gain: t.curve((_, b) => level * 0.1 * move(b) ** 1.5), pan });
    foliage(t, move, pan, { perSecond: 24 * level, level: 0.34 * level, hz: [1300, 5000], hush: 0.17 * level });
    // Twigs and thin branches knocking together while the bough is moving: dull and small.
    for (const at of t.times(1.6, t.curve((_, b) => Math.min(1, swing(b) ** 1.5)))) {
      const force = level * 0.5 * natural(rng, 0.15, 1.7);
      const hz = logBetween(rng, 420, 1300);
      t.grain({ at, level: force, hz, q: 1.6, attack: 0.002, decay: between(rng, 0.006, 0.016), pan });
      if (rng() < 0.4) t.grain({ at: at + between(rng, 0.05, 0.16), level: force * 0.5, hz: hz * between(rng, 0.85, 1.15), q: 1.6, attack: 0.002, decay: 0.009, pan });
    }
  };

  // The tree behind: duller, blurred by distance.
  bough(-0.85, 1.4, 2.6, 260, 0.45);
  bough(0.85, 2.2, 2.9, 230, 0.45);
  // Distance makes it duller, not more echoing: strong short echoes buzz when it swells.
  t.space(0.12, 0.5, 1200);
  bough(-0.55, 0, 1.9, 380, 0.8);
  bough(0.1, 0.5, 2.4, 290, 1);
  bough(0.35, 0.7, 1.3, 560, 0.55);
  bough(0.7, 1, 1.6, 450, 0.7);
  t.layer({ filter: 'low', hz: 700, gain: 0.02 });
  t.space(0.06, 0.4, 2600);
}
