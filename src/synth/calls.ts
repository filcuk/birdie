// Mono call clips: water dripping off a roof, and simple chirps
// that stand in for birds until their recordings are added.

import { logBetween, natural, Texture } from './texture';
import { between, limit, seededRng, type Rng } from './util';

export type CallGenerator = { kind: 'chirp'; baseFreq: number } | { kind: 'drips' };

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

/**
 * Water off the edge of a roof: a few spots along the eaves, each dripping at its own uneven
 * pace onto soft wet ground. Each drop is a deep pat with a few droplets hopping off it.
 */
function drips(rng: Rng, sr: number): Float32Array {
  const seconds = between(rng, 3, 5.5);
  const t = new Texture(sr, seconds + 0.9, rng);
  for (let spot = 2 + Math.floor(rng() * 2); spot > 0; spot--) {
    const gap = logBetween(rng, 0.5, 1.7);
    const level = between(rng, 0.4, 1);
    const puddle = rng() < 0.5;
    for (let at = between(rng, 0.02, gap); at < seconds; at += gap * between(rng, 0.75, 1.3)) {
      const force = level * between(rng, 0.5, 1);
      // Low, middle and top of the splat; no two drops land quite alike.
      t.pat(at, force * 0.6, logBetween(rng, 260, 450), 0, 1.5);
      t.pat(at + 0.0008, force, logBetween(rng, 600, 1300), 0, between(rng, 2.5, 5));
      t.pat(at, force, logBetween(rng, 1800, 3500), 0, between(rng, 2, 5));
      t.pat(at, force * 0.7, logBetween(rng, 4000, 7500), 0, 3);
      if (puddle) t.tone({ at: at + between(rng, 0.012, 0.03), level: force * between(rng, 0.03, 0.12), hz: logBetween(rng, 480, 1200), rise: 0.03, attack: 0.004 });
      for (let i = Math.floor(between(rng, 6, 18)); i > 0; i--) {
        t.pat(at + 0.02 + 0.16 * rng() ** 1.3, force * 0.4 * natural(rng, 0.2, 2), logBetween(rng, 900, 6500), 0, 2);
      }
    }
  }
  t.space(0.16, 0.3, 2800);
  return t.left;
}

/** Sets the loudness (RMS, dB) over the parts that sound, then turns down the peaks. */
function setLevel(clip: Float32Array, level: number): Float32Array {
  const top = clip.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  let [sum, count] = [0, 0];
  for (const x of clip) if (Math.abs(x) > top * 0.01) [sum, count] = [sum + x * x, count + 1];
  const k = count ? 10 ** (level / 20) / Math.sqrt(sum / count) : 1;
  return limit([clip.map((x) => x * k)], 0.9)[0];
}

export function callClips(generator: CallGenerator, sampleRate: number, seed: number): Float32Array[] {
  return Array.from({ length: CLIPS_PER_SPECIES }, (_, clip) => {
    const rng = seededRng(seed + clip * 7919);
    switch (generator.kind) {
      case 'chirp':
        return chirp(generator.baseFreq, rng, sampleRate);
      case 'drips':
        return setLevel(drips(rng, sampleRate), -20);
    }
  });
}
