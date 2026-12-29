// Campfire.

import { logBetween, natural, type Texture } from './texture';
import { between } from './util';

/** Wood snapping: a sharp crack, the log's short knock under it, and the ground sending a little back. */
function crack(t: Texture, at: number, level: number, pan: number) {
  const { rng } = t;
  const hz = logBetween(rng, 2000, 8000);
  // Big cracks last longer and reach lower. A bright, very short edge keeps them crisp.
  t.grain({ at, level, hz, q: between(rng, 0.6, 1.3), decay: between(rng, 0.0005, 0.0016) * (1 + 1.5 * level), pan });
  t.grain({ at, level: level * 0.6, hz: between(rng, 7000, 10000), q: 0.5, decay: 0.0003, pan });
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
  // Damp wood bursting: a loud pop or bang, a deep thump under it, and sparks after. Rare.
  for (const at of t.times(0.07)) pop(t, at, natural(rng, 0.5, 1.2), between(rng, -0.5, 0.5));
  // Steam escaping from damp wood, now and then, never twice alike.
  for (const at of t.times(0.035)) {
    t.grain({ at, level: between(rng, 0.012, 0.04), hz: logBetween(rng, 2500, 8000), q: between(rng, 0.4, 1.2), attack: between(rng, 0.08, 0.5), decay: between(rng, 0.1, 0.9), pan: between(rng, -0.4, 0.4) });
  }
}

/** Sap or water trapped in a log bursting: louder and fuller than a crack. */
function pop(t: Texture, at: number, size: number, pan: number) {
  const { rng } = t;
  t.grain({ at, level: 2.2 * size, hz: between(rng, 2500, 5000), q: 0.5, decay: between(rng, 0.0015, 0.003), pan });
  t.grain({ at, level: 1.8 * size, hz: between(rng, 700, 1400), q: 0.7, decay: between(rng, 0.004, 0.008), pan });
  t.tone({ at, level: 0.9 * size, hz: between(rng, 70, 130), decay: 0.03, rise: -0.2, attack: 0.001, pan });
  // Sparks and bits of bark landing after it.
  for (let i = Math.floor(between(rng, 2, 7)); i > 0; i--) crack(t, at + between(rng, 0.02, 0.4), 0.25 * size * rng(), pan + between(rng, -0.3, 0.3));
}
