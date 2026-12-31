// Insect choruses, arranged from single real chirps of one named species each. Every insect sits in its own
// place and keeps its own pitch and beat, as measured in the recordings; none of them is ever a loop.

import { piece, type Material, type Piece } from './material';
import type { Texture } from './texture';
import { between } from './util';

interface Singer {
  pan: number;
  level: number;
  /** Speed of its chirps: a smaller insect is higher and quicker. */
  rate: number;
  /** Seconds from one chirp to the next. */
  beat: number;
  /** How uneven the beat is, as a fraction. */
  sway: number;
  /** Seconds it sings, and rests, at a time. */
  song: [number, number];
  rest: [number, number];
}

/** One insect over the whole loop: songs that swell in and die down, with rests between them. */
function sing(t: Texture, from: Piece, s: Singer) {
  const { rng, seconds } = t;
  const end = seconds + between(rng, 0, 4);
  let at = end - seconds;
  while (at < end) {
    const stop = Math.min(end, at + between(rng, ...s.song));
    const start = at;
    for (; at < stop; at += s.beat * between(rng, 1 - s.sway, 1 + s.sway)) {
      const swell = Math.min(1, 0.3 + (at - start) / 1.2, 0.2 + (stop - at) / 0.8);
      t.hit(from, { at, which: rng(), level: s.level * swell * between(rng, 0.85, 1), rate: s.rate * between(rng, 0.995, 1.005), pan: s.pan });
    }
    at = Math.max(at, stop) + between(rng, ...s.rest);
  }
}

/**
 * Field crickets (Gryllus campestris) on a warm evening. A chirp is four quick syllables, 0.12 s long, one every
 * 0.2 to 0.38 s at 25 °C and about 0.44 s at 21 °C (NHM recordings 656r1 and 638r19): a few near ones to follow by
 * ear, and others further off that melt together.
 */
export function crickets(t: Texture, material: Material) {
  const { rng } = t;
  const chirps = piece(material, 'cricket-chirps');
  t.layer({ filter: 'band', hz: 500, q: 0.4, gain: 0.004 });
  const near = [[-0.6, 0.5], [0.25, 0.34], [0.8, 0.22]];
  for (const [pan, level] of near) {
    sing(t, chirps, { pan, level, rate: between(rng, 0.95, 1.04), beat: between(rng, 0.26, 0.36), sway: 0.12, song: [5, 18], rest: [0.8, 5] });
  }
  for (let i = 0; i < 9; i++) {
    sing(t, chirps, { pan: between(rng, -1, 1), level: between(rng, 0.03, 0.1), rate: between(rng, 0.93, 1.05), beat: between(rng, 0.27, 0.42), sway: 0.12, song: [6, 25], rest: [0.5, 4] });
  }
  t.space(0.05, 0.5, 6000);
}

/**
 * Cicadas (Cicada orni) in the heat: a dry, scraping pulse about every 0.146 s, kept up for half a minute at a
 * time. Each one starts and stops on its own, so the chorus thins and thickens.
 */
export function cicadas(t: Texture, material: Material) {
  const { rng } = t;
  const pulses = piece(material, 'cicada-pulses');
  for (const [pan, level] of [[-0.55, 0.42], [0.45, 0.3], [0.95, 0.2], [-0.95, 0.15], [0.05, 0.12]]) {
    sing(t, pulses, { pan, level, rate: between(rng, 0.95, 1.05), beat: 0.146 * between(rng, 0.93, 1.1), sway: 0.03, song: [12, 40], rest: [2, 9] });
  }
  t.space(0.06, 0.4, 6000);
}
