// Mono call clips: synthesised frogs, and simple chirps that stand in for
// birds until their recordings are added.

import { between, normalize, seededRng, type Rng } from './util';

export type CallGenerator = { kind: 'frog' } | { kind: 'chirp'; baseFreq: number };

export const CLIPS_PER_SPECIES = 8;

/**
 * A frog croak as a voice rather than a drum: a low buzzing tone (many harmonics
 * of a fundamental around 100 Hz) shaped by two throat-like resonances, split
 * into one to three smooth syllables ("rib-bit") with a slight roughness.
 */
function frog(rng: Rng, sr: number): Float32Array {
  const f0 = between(rng, 85, 130);
  const formants = [
    { freq: between(rng, 450, 650), width: 180, gain: 1 },
    { freq: between(rng, 1200, 1600), width: 300, gain: 0.45 },
  ];
  const harmonics: { n: number; amp: number }[] = [];
  for (let n = 1; n * f0 < 4000; n++) {
    const f = n * f0;
    let amp = 0;
    for (const fm of formants) amp += fm.gain * Math.exp(-(((f - fm.freq) / fm.width) ** 2));
    harmonics.push({ n, amp: amp + 0.02 });
  }

  const syllables = 1 + Math.floor(rng() * 3);
  const parts: { start: number; length: number }[] = [];
  let t = 0.01;
  for (let i = 0; i < syllables; i++) {
    const length = between(rng, 0.08, 0.18);
    parts.push({ start: t, length });
    t += length + between(rng, 0.04, 0.09);
  }
  const roughRate = between(rng, 25, 40);
  const glide = between(rng, -0.15, 0.05);

  const out = new Float32Array(Math.ceil((t + 0.05) * sr));
  for (const part of parts) {
    const start = Math.floor(part.start * sr);
    const len = Math.floor(part.length * sr);
    let phase = 0;
    for (let i = 0; i < len && start + i < out.length; i++) {
      const k = i / len;
      // Smooth attack and release, a little louder early on.
      const env = Math.min(1, k / 0.15) * Math.min(1, (1 - k) / 0.3) * (1 - 0.3 * k);
      const rough = 1 - 0.35 * (0.5 + 0.5 * Math.sin((2 * Math.PI * roughRate * i) / sr));
      phase += (2 * Math.PI * f0 * (1 + glide * k)) / sr;
      let v = 0;
      for (const h of harmonics) v += h.amp * Math.sin(h.n * phase);
      out[start + i] += env * rough * v;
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
