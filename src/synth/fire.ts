// Campfire.

import { logBetween, natural, type Texture } from './texture';
import { between } from './util';

/** Wood snapping: a sharp crack, the log's short knock under it, and the ground sending a little back. */
function crack(t: Texture, at: number, level: number, pan: number) {
  const { rng } = t;
  const hz = logBetween(rng, 1300, 6500);
  // Big cracks last longer and reach lower.
  t.grain({ at, level, hz, q: between(rng, 0.7, 1.6), decay: between(rng, 0.0006, 0.002) * (1 + 1.5 * level), pan });
  if (level > 0.12) {
    t.grain({ at, level: level * 0.8, hz: logBetween(rng, 500, 1300), q: 1.2, decay: between(rng, 0.003, 0.007), pan });
    t.grain({ at: at + between(rng, 0.004, 0.012), level: level * 0.25, hz: hz * 0.5, q: 0.6, attack: 0.002, decay: 0.012, pan: -pan * 0.6 });
  }
  if (level > 0.4) t.tone({ at, level: level * 0.4, hz: between(rng, 110, 240), decay: 0.014, rise: -0.15, attack: 0.001, pan });
}

/**
 * Flames burn steadily low down, embers sizzle, and the wood crackles in
 * flurries with quiet spells between: single snaps, and splits that run along the grain.
 */
export function fire(t: Texture) {
  const { rng } = t;
  const heat = t.wander([2, 7]);
  const flap = t.wander([0.08, 0.3], 1.4);
  const breath = t.wander([0.8, 2.5]);
  // A steady burn that only flutters a little; a strong, quick flutter sounds like a wavering flame.
  const flame = t.curve((_, b) => (0.65 + 0.35 * heat(b)) * (0.8 + 0.12 * flap(b) + 0.15 * breath(b)));
  t.layer({ noise: 'brown', filter: 'low', hz: t.curve((_, b) => 150 + 50 * breath(b)), gain: t.curve((_, b) => 0.34 * flame(b)) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 380 + 120 * breath(b)), q: 0.5, gain: t.curve((_, b) => 0.09 * flame(b)) });
  t.layer({ filter: 'band', hz: 4500, q: 0.4, gain: t.curve((_, b) => 0.007 + 0.012 * heat(b) * breath(b)) });

  const busy = t.wander([0.6, 3.5], 2);
  // Embers ticking all the time, very small.
  for (const at of t.times(45, t.curve((_, b) => 0.25 + 0.75 * busy(b)))) crack(t, at, 0.035 * natural(rng, 0.2, 1.6), between(rng, -0.5, 0.5));
  for (const at of t.times(12, t.curve((_, b) => 0.08 + 0.92 * busy(b)))) crack(t, at, natural(rng, 0.05, 1.15), between(rng, -0.55, 0.55));
  // A split running along a log: snaps that come faster, then stop.
  for (const start of t.times(0.55)) {
    const pan = between(rng, -0.5, 0.5);
    const level = natural(rng, 0.1, 1.4);
    let gap = between(rng, 0.03, 0.09);
    let at = start;
    for (let i = 3 + Math.floor(rng() * 9); i > 0; i--) {
      crack(t, at, level * between(rng, 0.25, 1), pan);
      at += gap * between(rng, 0.4, 1.6);
      gap *= 0.88;
    }
  }
  // Steam escaping from damp wood.
  for (const at of t.times(0.12)) t.grain({ at, level: between(rng, 0.02, 0.05), hz: between(rng, 4000, 7500), q: 1.5, attack: 0.15, decay: between(rng, 0.15, 0.4), pan: between(rng, -0.4, 0.4) });
}
