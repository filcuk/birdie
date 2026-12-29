// Seamless stereo textures for the beds. The engine adds slow random drift
// (filter and level) on top, so the loop itself does not need to vary much.

import { between, brownNoise, crossfadeLoop, pinkNoise, seededRng, type Rng } from './util';

export type BedGenerator = 'wind' | 'leaves' | 'water' | 'fire';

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
    const burst = (at: number, amp: number, decaySeconds: number) => {
      const len = Math.min(Math.floor(decaySeconds * 6 * sr), n - at);
      const k = Math.exp(-1 / (decaySeconds * sr));
      let env = amp;
      for (let i = 0; i < len; i++, env *= k) out[at + i] += env * (rng() * 2 - 1);
    };
    const seconds = n / sr;
    // Clusters of crackles.
    for (let c = Math.floor(seconds * 5); c > 0; c--) {
      const start = Math.floor(rng() * n);
      const count = 1 + Math.floor(rng() ** 2 * 6);
      const loud = 0.05 + rng() ** 4 * 0.6;
      for (let k = 0; k < count; k++) {
        const at = start + Math.floor(rng() * 0.04 * sr);
        if (at < n) burst(at, loud * between(rng, 0.3, 1), between(rng, 0.0004, 0.002));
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
      burst(at, amp, between(rng, 0.002, 0.005));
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
    case 'fire':
      return loop(sampleRate, rng, fire(sampleRate));
  }
}
