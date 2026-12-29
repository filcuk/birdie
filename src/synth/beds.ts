// Seamless stereo textures for the beds. The engine adds slow random drift
// (filter and level) on top, so the loop itself does not need to vary much.

import { between, brownNoise, crossfadeLoop, pinkNoise, seededRng, whiteNoise, type Rng } from './util';

export const BED_GENERATORS = [
  'wind',
  'whistle',
  'leaves',
  'branches',
  'water',
  'trickle',
  'brook',
  'waves',
  'waterfall',
  'rain',
  'rain-leaves',
  'fire',
] as const;
export type BedGenerator = (typeof BED_GENERATORS)[number];

/** Loop length. Textures with slow swells baked in get longer, so the pattern is not noticed. */
export const bedSeconds = (generator: BedGenerator) => (generator === 'waves' || generator === 'branches' ? 60 : 30);
const FADE_SECONDS = 1;

type Make = (n: number, rng: Rng) => Float32Array;

/** Builds `seconds + fade` of audio per channel, then crossfades it into a loop. */
function loop(sr: number, seconds: number, rng: Rng, make: Make): Float32Array[] {
  const length = seconds * sr;
  const n = length + FADE_SECONDS * sr;
  const channels = [make(n, rng), make(n, rng)].map((ch) => crossfadeLoop(ch, length));
  return normalizeTogether(channels, 0.8);
}

function normalizeTogether(channels: Float32Array[], peak: number): Float32Array[] {
  let max = 0;
  for (const ch of channels) for (const x of ch) max = Math.max(max, Math.abs(x));
  const k = max > 0 ? peak / max : 1;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= k;
  return channels;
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

function scale(data: Float32Array, k: number): Float32Array {
  for (let i = 0; i < data.length; i++) data[i] *= k;
  return data;
}

/** Adds a short burst of noise that dies away: a crackle, or a drop landing. */
function burst(out: Float32Array, sr: number, rng: Rng, at: number, amp: number, decaySeconds: number) {
  const len = Math.min(Math.floor(decaySeconds * 6 * sr), out.length - at);
  const k = Math.exp(-1 / (decaySeconds * sr));
  let env = amp;
  for (let i = 0; i < len; i++, env *= k) out[at + i] += env * (rng() * 2 - 1);
}

interface Bubbles {
  perSecond: number;
  /** Lowest pitch in Hz, and how many octaves above it they reach. */
  lowest: number;
  octaves: number;
  /** Quietest level, and how much louder the rare big ones get. */
  quietest: number;
  extra: number;
}

/** Adds bubbles: short, rising, quickly fading tones at random times. */
function bubbles(out: Float32Array, sr: number, rng: Rng, spec: Bubbles) {
  const n = out.length;
  for (let b = Math.floor((n / sr) * spec.perSecond); b > 0; b--) {
    const at = Math.floor(rng() * n);
    const f0 = spec.lowest * 2 ** (rng() * spec.octaves);
    const decay = 0.043 * f0 + 0.0014 * f0 ** 1.5;
    const len = Math.min(Math.floor((5 / decay) * sr), n - at);
    const amp = spec.quietest + rng() ** 3 * spec.extra;
    const rise = between(rng, 0.1, 0.3);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      phase += (2 * Math.PI * f0 * (1 + rise * decay * t)) / sr;
      const attack = Math.min(1, i / (0.002 * sr));
      out[at + i] += amp * attack * Math.exp(-decay * t) * Math.sin(phase);
    }
  }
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

/** Pink and white mixed, so a narrow filter finds something to ring on at any pitch. */
function whistle(n: number, rng: Rng): Float32Array {
  const out = pinkNoise(n, rng);
  const white = whiteNoise(n, rng);
  for (let i = 0; i < n; i++) out[i] += 0.15 * white[i];
  return out;
}

/** Plain pink noise, as in the first demo; the engine's slow level drift does the rest. */
function leaves(n: number, rng: Rng): Float32Array {
  return pinkNoise(n, rng);
}

/** Boughs moving: a low whoosh that swells and settles, with a little leaf noise riding on it. */
function branches(sr: number, rng: Rng): Make {
  const seconds = bedSeconds('branches');
  // Planned once, so both ears hear the same bough move.
  const swells = planSwells(seconds, rng, [2.5, 6], [1, 2.5], [1.5, 4]);
  return (n, rng) => {
    const out = brownNoise(n, rng);
    const twigs = pinkNoise(n, rng);
    const env = swellEnvelope(n, sr, seconds, swells);
    for (let i = 0; i < n; i++) out[i] = out[i] * (0.25 + 0.75 * env[i]) + 0.3 * twigs[i] * env[i] ** 2;
    return out;
  };
}

/** Mostly an open rush of water, with a few quiet bubbles on top. */
function water(sr: number) {
  return (n: number, rng: Rng): Float32Array => {
    const out = pinkNoise(n, rng);
    // Soften the very top of the rush slightly (one-pole low-pass, around 3 kHz).
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp += 0.33 * (out[i] - lp);
      out[i] = lp;
    }
    // Small, high, short bubbles only; big low ones sounded too much like a drink being blown into.
    bubbles(out, sr, rng, { perSecond: 10, lowest: 900, octaves: 1.6, quietest: 0.01, extra: 0.04 });
    return out;
  };
}

/** A thin thread of water: little rush, many small high bubbles. */
function trickle(sr: number): Make {
  return (n, rng) => {
    const out = scale(soften(pinkNoise(n, rng), sr, 4000), 0.2);
    bubbles(out, sr, rng, { perSecond: 28, lowest: 1100, octaves: 1.5, quietest: 0.01, extra: 0.09 });
    return out;
  };
}

/** Shallow water over stones: a moderate rush with a dense babble of mixed bubbles. */
function brook(sr: number): Make {
  return (n, rng) => {
    const out = scale(soften(pinkNoise(n, rng), sr, 2500), 0.5);
    bubbles(out, sr, rng, { perSecond: 45, lowest: 700, octaves: 1.9, quietest: 0.01, extra: 0.07 });
    return out;
  };
}

/** Small waves on a lake shore: each one swells, then washes back with a brighter hiss. */
function waves(sr: number, rng: Rng): Make {
  const seconds = bedSeconds('waves');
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

/** Falling water: dense, bright and steady. */
function waterfall(n: number, rng: Rng): Float32Array {
  const out = pinkNoise(n, rng);
  const brown = brownNoise(n, rng);
  const white = whiteNoise(n, rng);
  for (let i = 0; i < n; i++) out[i] += 0.5 * brown[i] + 0.08 * white[i];
  return out;
}

/** Rain: a quiet hiss for the far drops, with near ones landing on top one by one. */
function rain(sr: number, hiss: number, dropsPerSecond: number, decay: [number, number]): Make {
  return (n, rng) => {
    const out = scale(pinkNoise(n, rng), hiss);
    for (let d = Math.floor((n / sr) * dropsPerSecond); d > 0; d--) {
      const at = Math.floor(rng() * n);
      burst(out, sr, rng, at, 0.02 + rng() ** 4 * 0.2, between(rng, ...decay));
    }
    return out;
  };
}

/**
 * Campfire: a soft low roar with crackles on top. Crackles come in little
 * clusters (a log splitting), mostly tiny with the odd loud one, plus a few
 * deeper pops from sap. Each channel gets its own, so they land around the fire.
 */
function fire(sr: number) {
  return (n: number, rng: Rng): Float32Array => {
    const out = brownNoise(n, rng);
    // Quiet, dark roar under the crackles.
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp += 0.05 * (out[i] - lp);
      out[i] = 0.12 * lp;
    }
    const seconds = n / sr;
    // Clusters of crackles.
    for (let c = Math.floor(seconds * 5); c > 0; c--) {
      const start = Math.floor(rng() * n);
      const count = 1 + Math.floor(rng() ** 2 * 6);
      const loud = 0.05 + rng() ** 4 * 0.6;
      for (let k = 0; k < count; k++) {
        const at = start + Math.floor(rng() * 0.04 * sr);
        if (at < n) burst(out, sr, rng, at, loud * between(rng, 0.3, 1), between(rng, 0.0004, 0.002));
      }
    }
    // Deeper pops: a short low thump under a crack.
    for (let p = Math.floor(seconds * 0.4); p > 0; p--) {
      const at = Math.floor(rng() * n);
      const amp = between(rng, 0.2, 0.5);
      const f = between(rng, 150, 400);
      const len = Math.min(Math.floor(0.03 * sr), n - at);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        out[at + i] += amp * 0.6 * Math.exp(-t / 0.006) * Math.sin(2 * Math.PI * f * t);
      }
      burst(out, sr, rng, at, amp, between(rng, 0.002, 0.005));
    }
    return out;
  };
}

function maker(generator: BedGenerator, sr: number, rng: Rng): Make {
  switch (generator) {
    case 'wind':
      return wind;
    case 'whistle':
      return whistle;
    case 'leaves':
      return leaves;
    case 'branches':
      return branches(sr, rng);
    case 'water':
      return water(sr);
    case 'trickle':
      return trickle(sr);
    case 'brook':
      return brook(sr);
    case 'waves':
      return waves(sr, rng);
    case 'waterfall':
      return waterfall;
    case 'rain':
      return rain(sr, 0.12, 70, [0.0005, 0.002]);
    case 'rain-leaves':
      // Leaves blunt the drops: more of them, each a softer and longer pat.
      return rain(sr, 0.15, 140, [0.002, 0.006]);
    case 'fire':
      return fire(sr);
  }
}

export function bedSamples(generator: BedGenerator, sampleRate: number, seed: number): Float32Array[] {
  const rng = seededRng(seed);
  return loop(sampleRate, bedSeconds(generator), rng, maker(generator, sampleRate, rng));
}
