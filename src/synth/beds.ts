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

/** Many tiny bright noise bursts, bunched into clusters like leaves moving in a breeze. */
function leaves(sr: number) {
  return (n: number, rng: Rng): Float32Array => {
    const out = new Float32Array(n);
    // A slowly wandering density between quiet patches and busy rustles.
    let density = 0.5;
    let target = rng();
    const step = Math.floor(sr / 20);
    for (let start = 0; start < n; start += step) {
      if (rng() < 0.05) target = rng();
      density += (target - density) * 0.1;
      const grains = Math.round((40 + 260 * density) / 20);
      for (let g = 0; g < grains; g++) {
        const at = start + Math.floor(rng() * step);
        const len = Math.floor(between(rng, 0.003, 0.025) * sr);
        const amp = rng() ** 2 * (0.3 + 0.7 * density);
        const tau = len / 3;
        let prev = 0;
        for (let i = 0; i < len && at + i < n; i++) {
          const w = rng() * 2 - 1;
          // First difference brightens the noise like dry leaves.
          out[at + i] += amp * Math.exp(-i / tau) * (w - prev);
          prev = w;
        }
      }
    }
    return out;
  };
}

/** A soft rush plus many small bubbles: decaying sine tones that rise slightly in pitch. */
function water(sr: number) {
  return (n: number, rng: Rng): Float32Array => {
    const out = pinkNoise(n, rng);
    // Low-pass the rush so it sits under the bubbles.
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp += 0.08 * (out[i] - lp);
      out[i] = lp * 0.6;
    }
    const bubblesPerSecond = 70;
    const count = Math.floor((n / sr) * bubblesPerSecond);
    for (let b = 0; b < count; b++) {
      const at = Math.floor(rng() * n);
      // Smaller bubbles are higher, shorter and more common.
      const f0 = 350 * 2 ** (rng() * 2.4);
      const decay = 0.043 * f0 + 0.0014 * f0 ** 1.5;
      const len = Math.min(Math.floor((5 / decay) * sr), n - at);
      const amp = 0.05 + rng() ** 3 * 0.25;
      const rise = between(rng, 0.1, 0.5);
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        phase += (2 * Math.PI * f0 * (1 + rise * decay * t)) / sr;
        const attack = Math.min(1, i / (0.001 * sr));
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
      return loop(sampleRate, rng, leaves(sampleRate));
    case 'water':
      return loop(sampleRate, rng, water(sampleRate));
  }
}
