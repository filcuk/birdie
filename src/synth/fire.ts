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

/** A spark or splinter: only the bright edge of a crack. */
function spark(t: Texture, at: number, level: number, pan: number) {
  const { rng } = t;
  t.grain({ at, level, hz: logBetween(rng, 7000, 14000), q: 0.7, decay: between(rng, 0.0003, 0.0012), pan });
}

/**
 * Flames burn steadily low down, embers sizzle, and the wood crackles in
 * flurries with quiet spells between: single snaps, and splits that run along the grain.
 * It has depth: the back of the fire is duller and blurred by the ground, the front crisp and dry.
 */
export function fire(t: Texture) {
  const { rng } = t;
  const heat = t.wander([2, 7]);
  const flap = t.wander([0.08, 0.3], 1.4);
  const breath = t.wander([0.8, 2.5]);
  const busy = t.wander([0.6, 3.5], 2);

  // The back of the fire: knocks and snaps deep between the logs, then the air around them.
  for (const at of t.times(9, t.curve((_, b) => 0.2 + 0.8 * busy(b)))) {
    const level = 0.5 * natural(rng, 0.06, 1.3);
    const pan = between(rng, -0.9, 0.9);
    t.grain({ at, level, hz: logBetween(rng, 350, 2600), q: between(rng, 0.7, 1.4), attack: 0.0008, decay: between(rng, 0.002, 0.008), pan });
  }
  t.space(0.3, 0.4, 2200);

  // A steady burn that only flutters a little; a strong, quick flutter sounds like a wavering flame.
  const flame = t.curve((_, b) => (0.65 + 0.35 * heat(b)) * (0.8 + 0.12 * flap(b) + 0.15 * breath(b)));
  t.layer({ noise: 'brown', filter: 'low', hz: t.curve((_, b) => 150 + 50 * breath(b)), gain: t.curve((_, b) => 0.24 * flame(b)) });
  t.layer({ filter: 'band', hz: t.curve((_, b) => 380 + 120 * breath(b)), q: 0.5, gain: t.curve((_, b) => 0.065 * flame(b)) });
  t.layer({ filter: 'band', hz: 4500, q: 0.4, gain: t.curve((_, b) => 0.007 + 0.012 * heat(b) * breath(b)) });

  // Embers ticking all the time, very small, and brighter sparks among them.
  for (const at of t.times(45, t.curve((_, b) => 0.25 + 0.75 * busy(b)))) crack(t, at, 0.035 * natural(rng, 0.2, 1.6), between(rng, -0.5, 0.5));
  for (const at of t.times(26, t.curve((_, b) => 0.2 + 0.8 * busy(b)))) spark(t, at, 0.42 * natural(rng, 0.1, 1.2), between(rng, -0.7, 0.7));
  for (const at of t.times(13, t.curve((_, b) => 0.08 + 0.92 * busy(b)))) crack(t, at, natural(rng, 0.05, 1.15), between(rng, -0.55, 0.55));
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
  // Wood bursting: a few a minute, each of another kind and size.
  for (const at of t.times(0.07)) pop(t, at, natural(rng, 0.3, 1), between(rng, -0.6, 0.6));
  // Steam escaping from damp wood, now and then, never twice alike.
  for (const at of t.times(0.035)) {
    t.grain({ at, level: between(rng, 0.012, 0.04), hz: logBetween(rng, 2500, 8000), q: between(rng, 0.4, 1.2), attack: between(rng, 0.08, 0.5), decay: between(rng, 0.1, 0.9), pan: between(rng, -0.4, 0.4) });
  }
}

/** Sap or water trapped in a log bursting: louder and fuller than a crack. No two alike: dry snaps, hollow thumps, doubles. */
function pop(t: Texture, at: number, size: number, pan: number) {
  const { rng } = t;
  // From 0, a dry bright snap, to 1, a deep thump from inside the log.
  const deep = rng();
  t.grain({ at, level: (2.6 - 1.4 * deep) * size, hz: 6500 * 0.3 ** deep * between(rng, 0.8, 1.25), q: 0.5, decay: between(rng, 0.001, 0.002) * (1 + deep), pan });
  t.grain({ at, level: (1 + deep) * size, hz: logBetween(rng, 500, 1600), q: 0.7, decay: between(rng, 0.004, 0.007) * (1 + deep), pan });
  t.tone({ at, level: (0.3 + 0.8 * deep) * size, hz: between(rng, 70, 150), decay: 0.02 + 0.025 * deep, rise: -0.2, attack: 0.001, pan });
  // Some burst twice.
  if (rng() < 0.3) crack(t, at + between(rng, 0.03, 0.12), size * between(rng, 0.4, 0.9), pan);
  // Sparks and bits of bark landing after it; the dry ones throw more.
  for (let i = Math.floor(between(rng, 2, 12 - 6 * deep)); i > 0; i--) {
    const later = at + 0.02 + 0.7 * rng() ** 2;
    (rng() < 0.5 ? spark : crack)(t, later, 0.25 * size * rng(), pan + between(rng, -0.4, 0.4));
  }
}
