// Human-made beds: a pot simmering over the fire, and a city heard from far off.

import { piece, type Material } from './material';
import { natural, type Curve, type Texture } from './texture';
import { between } from './util';

/**
 * A pot simmering, woven from a real one with its own bubbles left as they burst. It is one pot close by, so both
 * ears hear most of the same.
 */
export function pot(t: Texture, material: Material) {
  const boil = t.wander([3, 9]);
  t.weave(piece(material, 'pot-air'), t.curve((_, b) => 0.75 + 0.25 * boil(b)), { piece: [1.4, 3.6], blend: 0.3, pitch: 0.05, cross: 0.5 });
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
 * going at its own place. Highs are lost on the way, or it turns into a waterfall. Vehicles nearby are real
 * recordings, dropped in as events (`human-city-car-passing`).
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
