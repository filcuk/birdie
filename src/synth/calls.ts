// Mono call clips: synthesised frogs, and simple chirps that stand in for
// birds until their recordings are added.

import { between, normalize, seededRng, type Rng } from './util';

export type CallGenerator = { kind: 'frog' } | { kind: 'chirp'; baseFreq: number };

export const CLIPS_PER_SPECIES = 8;

/**
 * A frog croak: a short train of pulses, each a quickly decaying burst at two
 * resonances, under an envelope that swells and fades.
 */
function frog(rng: Rng, sr: number): Float32Array {
  const length = between(rng, 0.25, 0.7);
  const pulseRate = between(rng, 14, 24);
  const low = between(rng, 380, 520);
  const high = low * between(rng, 2.6, 3.2);
  const out = new Float32Array(Math.ceil((length + 0.1) * sr));
  const pulses = Math.floor(length * pulseRate);
  for (let p = 0; p < pulses; p++) {
    // Swell up then down across the call, with a little jitter per pulse.
    const k = p / Math.max(1, pulses - 1);
    const env = Math.sin(Math.PI * (0.15 + 0.85 * k)) * between(rng, 0.75, 1);
    const at = Math.floor(((p + between(rng, -0.1, 0.1)) / pulseRate + 0.01) * sr);
    const len = Math.floor(0.03 * sr);
    for (let i = 0; i < len && at + i < out.length; i++) {
      const t = i / sr;
      const burst = Math.exp(-t / 0.006);
      out[at + i] += env * burst * (Math.sin(2 * Math.PI * low * t) + 0.5 * Math.sin(2 * Math.PI * high * t));
    }
  }
  return normalize(out, 0.7);
}

/** Bird stand-in: one to four quick rising notes. */
function chirp(baseFreq: number, rng: Rng, sr: number): Float32Array {
  const notes = 1 + Math.floor(rng() * 4);
  const noteLength = between(rng, 0.06, 0.12);
  const spacing = noteLength + between(rng, 0.03, 0.08);
  const sweep = between(rng, 1.1, 1.5);
  const out = new Float32Array(Math.ceil((notes * spacing + 0.05) * sr));
  for (let n = 0; n < notes; n++) {
    const f0 = baseFreq * between(rng, 0.85, 1.15);
    const start = Math.floor(n * spacing * sr);
    const len = Math.floor(noteLength * sr);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const k = i / len;
      phase += (2 * Math.PI * f0 * sweep ** k) / sr;
      out[start + i] += 0.5 * Math.sin(Math.PI * k) ** 2 * Math.sin(phase);
    }
  }
  return out;
}

export function callClips(generator: CallGenerator, sampleRate: number, seed: number): Float32Array[] {
  return Array.from({ length: CLIPS_PER_SPECIES }, (_, clip) => {
    const rng = seededRng(seed + clip * 7919);
    return generator.kind === 'frog' ? frog(rng, sampleRate) : chirp(generator.baseFreq, rng, sampleRate);
  });
}
