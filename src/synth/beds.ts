// Seamless stereo textures for the beds. The engine adds slow random drift
// (filter and level) on top, so the loop itself does not need to vary much.

import { between, brownNoise, crossfadeLoop, pinkNoise, seededRng, type Rng } from './util';

export type BedGenerator = 'wind' | 'leaves' | 'water';

export const BED_SECONDS = 30;
const FADE_SECONDS = 1;

/** Builds `seconds + fade` of audio per channel, then crossfades it into a loop. */
function loop(sr: number, rng: Rng, make: (n: number, rng: Rng) => Float32Array): Float32Array[] {
  const length = BED_SECONDS * sr;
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

/** Mostly brown noise with a little pink for air. The engine's band-pass drift makes it sound like wind. */
function wind(n: number, rng: Rng): Float32Array {
  const brown = brownNoise(n, rng);
  const pink = pinkNoise(n, rng);
  for (let i = 0; i < n; i++) brown[i] = 0.75 * brown[i] + 0.25 * pink[i];
  return brown;
}

/** Plain pink noise, as in the first demo; the engine's slow level drift does the rest. */
function leaves(n: number, rng: Rng): Float32Array {
  return pinkNoise(n, rng);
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
    const bubblesPerSecond = 10;
    const count = Math.floor((n / sr) * bubblesPerSecond);
    for (let b = 0; b < count; b++) {
      const at = Math.floor(rng() * n);
      // Small, high, short bubbles only; big low ones sounded too much like a drink being blown into.
      const f0 = 900 * 2 ** (rng() * 1.6);
      const decay = 0.043 * f0 + 0.0014 * f0 ** 1.5;
      const len = Math.min(Math.floor((5 / decay) * sr), n - at);
      const amp = 0.01 + rng() ** 3 * 0.04;
      const rise = between(rng, 0.1, 0.3);
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        phase += (2 * Math.PI * f0 * (1 + rise * decay * t)) / sr;
        const attack = Math.min(1, i / (0.002 * sr));
        out[at + i] += amp * attack * Math.exp(-decay * t) * Math.sin(phase);
      }
    }
    return out;
  };
}

export function bedSamples(generator: BedGenerator, sampleRate: number, seed: number): Float32Array[] {
  const rng = seededRng(seed);
  switch (generator) {
    case 'wind':
      return loop(sampleRate, rng, wind);
    case 'leaves':
      return loop(sampleRate, rng, leaves);
    case 'water':
      return loop(sampleRate, rng, water(sampleRate));
  }
}
