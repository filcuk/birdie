// Seamless stereo textures for the beds. The engine adds slow random drift
// (filter and level) on top. The plainest beds are shaped noise and live here;
// the rest are built from single events in air.ts, water.ts and fire.ts.

import { branches, canopy, howl, leaves } from './air';
import { fire } from './fire';
import type { Material } from './material';
import { Texture } from './texture';
import { between, brownNoise, crossfadeLoop, limit, pinkNoise, seededRng, whiteNoise, type Rng } from './util';
import { brook, cascades, leafRain, lightRain, river, rockWaves, stream, trickle, waterfall } from './water';

type Make = (n: number, rng: Rng) => Float32Array;

interface Recipe {
  /** Loop length. Beds with slow swells or events that stand out get longer, so the pattern is not noticed. */
  seconds: number;
  /** Loudness of the texture (RMS, dB); peaks above 0.8 are turned down. */
  level: number;
  /** Shaped noise, made per ear. */
  noise?: (sr: number, rng: Rng) => Make;
  /** Built from layers and events. */
  build?: (texture: Texture, material: Material) => void;
}

const RECIPES = {
  wind: { seconds: 30, level: -16.3, noise: () => wind },
  whistle: { seconds: 60, level: -15.6, noise: whistle },
  howl: { seconds: 60, level: -20, build: howl },
  leaves: { seconds: 40, level: -18, build: leaves },
  canopy: { seconds: 60, level: -18, build: canopy },
  branches: { seconds: 60, level: -22, build: branches },
  river: { seconds: 40, level: -17, build: river },
  stream: { seconds: 40, level: -20, build: stream },
  trickle: { seconds: 40, level: -23, build: trickle },
  brook: { seconds: 40, level: -19, build: brook },
  waves: { seconds: 60, level: -20.2, noise: waves },
  'rock-waves': { seconds: 60, level: -20, build: rockWaves },
  waterfall: { seconds: 60, level: -16, build: waterfall },
  cascades: { seconds: 40, level: -18, build: cascades },
  rain: { seconds: 60, level: -23, build: lightRain },
  'rain-leaves': { seconds: 60, level: -23, build: leafRain },
  fire: { seconds: 60, level: -27, build: fire },
} satisfies Record<string, Recipe>;

export type BedGenerator = keyof typeof RECIPES;
export const BED_GENERATORS = Object.keys(RECIPES) as BedGenerator[];
export const bedSeconds = (generator: BedGenerator) => RECIPES[generator].seconds;

const FADE_SECONDS = 1;

/** Sets the loudness, then turns down what sticks out above 0.8. */
function setLevel(channels: Float32Array[], level: number): Float32Array[] {
  let sum = 0;
  for (const ch of channels) for (const x of ch) sum += x * x;
  const rms = Math.sqrt(sum / (channels.length * channels[0].length));
  const k = rms > 0 ? 10 ** (level / 20) / rms : 1;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= k;
  return limit(channels, 0.8);
}

/** One-pole low-pass, in place. */
function soften(data: Float32Array, sr: number, hz: number): Float32Array {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / sr);
  let lp = 0;
  for (let i = 0; i < data.length; i++) {
    lp += k * (data[i] - lp);
    data[i] = lp;
  }
  return data;
}

interface Swell {
  /** Seconds from the start of the loop. */
  start: number;
  rise: number;
  fall: number;
  size: number;
}

/** Swells `gap` seconds apart on average, stretched to fill a loop of `seconds` exactly. */
function planSwells(seconds: number, rng: Rng, gap: [number, number], rise: [number, number], fall: [number, number]) {
  const starts: number[] = [];
  let t = 0;
  while (t < seconds) {
    starts.push(t);
    t += between(rng, ...gap);
  }
  return starts.map(
    (start): Swell => ({
      start: (start * seconds) / t,
      rise: between(rng, ...rise),
      fall: between(rng, ...fall),
      size: between(rng, 0.4, 1),
    }),
  );
}

/** Sum of the swells over time. It wraps around the loop, so one can run across the seam. */
function swellEnvelope(n: number, sr: number, seconds: number, swells: Swell[]): Float32Array {
  const out = new Float32Array(n);
  const length = seconds * sr;
  for (const s of swells) {
    const from = Math.floor(s.start * sr);
    const len = Math.floor((s.rise + s.fall) * sr);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const k = t < s.rise ? t / s.rise : 1 - (t - s.rise) / s.fall;
      out[(from + i) % length] += s.size * k * k * (3 - 2 * k);
    }
  }
  for (let i = length; i < n; i++) out[i] = out[i - length];
  return out;
}

/** Mostly brown noise with a little pink for air. The engine's band-pass drift makes it sound like wind. */
function wind(n: number, rng: Rng): Float32Array {
  const brown = brownNoise(n, rng);
  const pink = pinkNoise(n, rng);
  for (let i = 0; i < n; i++) brown[i] = 0.75 * brown[i] + 0.25 * pink[i];
  return brown;
}

/**
 * Pink and white mixed, so a narrow filter finds something to ring on at any pitch.
 * Now and then the wind drops and the whistle dies away for a few seconds.
 */
function whistle(sr: number, rng: Rng): Make {
  const seconds = RECIPES.whistle.seconds;
  // Two lulls of their own length, apart by an uneven stretch; none across the seam.
  // The wind eases off over several seconds and picks up again more slowly; a quick drop sounds cut.
  const first = between(rng, 3, 8);
  const lulls = [first, first + between(rng, 22, 26)].map((start) => ({ start, fade: between(rng, 4, 7), hold: between(rng, 1, 4), back: between(rng, 5, 9) }));
  const quiet = (t: number) => {
    let k = 1;
    for (const { start, fade, hold, back } of lulls) {
      const x = t - start;
      const down = x < 0 ? 0 : x < fade ? x / fade : x < fade + hold ? 1 : x < fade + hold + back ? 1 - (x - fade - hold) / back : 0;
      k = Math.min(k, 1 - 0.85 * down ** 3 * (10 - 15 * down + 6 * down ** 2));
    }
    return k;
  };
  return (n, rng) => {
    const out = pinkNoise(n, rng);
    const white = whiteNoise(n, rng);
    for (let i = 0; i < n; i++) out[i] = (out[i] + 0.15 * white[i]) * quiet((i / sr) % seconds);
    return out;
  };
}

/** Small waves on a lake shore: each one swells, then washes back with a brighter hiss. */
function waves(sr: number, rng: Rng): Make {
  const seconds = RECIPES.waves.seconds;
  // Planned once, so a wave reaches both ears together.
  const swells = planSwells(seconds, rng, [3, 8], [0.8, 1.8], [1.5, 3]);
  const wash = swells.map((s) => ({
    ...s,
    start: s.start + s.rise * 0.7,
    rise: s.rise * 0.5,
    fall: s.fall * 1.3,
  }));
  return (n, rng) => {
    const body = soften(pinkNoise(n, rng), sr, 500);
    const hiss = soften(pinkNoise(n, rng), sr, 5000);
    const bodyEnv = swellEnvelope(n, sr, seconds, swells);
    const washEnv = swellEnvelope(n, sr, seconds, wash);
    for (let i = 0; i < n; i++) body[i] = body[i] * (0.2 + bodyEnv[i]) + hiss[i] * (0.04 + 0.4 * washEnv[i]);
    return body;
  };
}

export function bedSamples(generator: BedGenerator, sampleRate: number, seed: number, material: Material = {}): Float32Array[] {
  const { seconds, level, noise, build }: Recipe = RECIPES[generator];
  const rng = seededRng(seed);
  if (build) {
    const texture = new Texture(sampleRate, seconds, rng);
    build(texture, material);
    return setLevel([texture.left, texture.right], level);
  }
  const make = noise!(sampleRate, rng);
  const length = seconds * sampleRate;
  // Each ear gets its own noise, with a tail that is crossfaded into the start.
  const channels = [0, 1].map(() => crossfadeLoop(make(length + FADE_SECONDS * sampleRate, rng), length));
  return setLevel(channels, level);
}
