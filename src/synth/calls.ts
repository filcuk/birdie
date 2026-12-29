// Mono call clips: simple chirps that stand in for birds until their
// recordings are added.

import { between, seededRng, type Rng } from './util';

export type CallGenerator = { kind: 'chirp'; baseFreq: number };

export const CLIPS_PER_SPECIES = 8;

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
    return chirp(generator.baseFreq, rng, sampleRate);
  });
}
