// Mono call clips: creaking wood, water dripping off a roof, and simple chirps
// that stand in for birds until their recordings are added.

import { softPeak } from '../audio/curves';
import { logBetween, natural, Texture } from './texture';
import { between, seededRng, type Rng } from './util';

export type CallGenerator = { kind: 'chirp'; baseFreq: number } | { kind: 'creak' } | { kind: 'drips' };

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

/** How a trunk rings: pitch relative to its size, strength, and how long each part lasts (seconds). */
const WOOD: [number, number, number][] = [
  [1, 0.35, 0.022],
  [1.62, 0.6, 0.018],
  [2.45, 0.9, 0.014],
  [3.7, 1, 0.01],
  [5.3, 0.9, 0.008],
  [7.9, 0.75, 0.006],
  [11.6, 0.55, 0.004],
  [17.3, 0.4, 0.003],
];

/**
 * One lean of the trunk. Wood sticks and slips as it bends, one click per slip:
 * slow at first, crowding together while it moves fastest, then slowing to a stop.
 */
function lean(t: Texture, start: number, seconds: number, fastest: number, size: number, level: number) {
  const { rng } = t;
  const slowest = between(rng, 2.5, 5);
  let at = start;
  while (at < start + seconds) {
    const speed = Math.sin((Math.PI * (at - start)) / seconds) ** 1.4;
    const force = level * (0.1 + 0.9 * speed) * between(rng, 0.35, 1);
    // The wood tightens as it bends, which lifts the pitch a little.
    const pitch = size * (1 + 0.15 * speed) * between(rng, 0.96, 1.04);
    // Fibres give way over a few milliseconds, not all at once.
    for (let part = 1 + Math.floor(rng() * 3); part > 0; part--) {
      const when = at + between(rng, 0, 0.007);
      const share = force * between(rng, 0.4, 1);
      for (const [ratio, strength, decay] of WOOD) {
        const hz = pitch * ratio * between(rng, 0.97, 1.03);
        const amount = share * strength * rng() ** 0.7;
        t.grain({ at: when, level: amount * 2.2, hz, q: 5, decay: decay * between(rng, 0.6, 1.2) });
        t.tone({ at: when, level: amount * 0.22, hz, decay: decay * between(rng, 0.7, 1.1), attack: 0.0006 });
      }
      t.grain({ at: when, level: share * 1.1, hz: logBetween(rng, 1800, 6000), q: 0.6, decay: between(rng, 0.0008, 0.003) });
    }
    at += between(rng, 0.7, 1.35) / (slowest + (fastest - slowest) * speed);
  }
}

/** A tree swaying: it leans with the gust, and usually creaks back again, more softly, as the gust lets go. */
function creak(rng: Rng, sr: number): Float32Array {
  const out = between(rng, 1.4, 3);
  const pause = between(rng, 0.35, 1.3);
  const back = rng() < 0.8 ? out * between(rng, 0.7, 1.15) : 0;
  const t = new Texture(sr, out + pause + back + 0.5, rng);
  const size = logBetween(rng, 130, 240);
  // Some trees tick, others groan.
  const fastest = logBetween(rng, 9, 30);
  lean(t, 0.02, out, fastest, size, 1);
  if (back) lean(t, out + pause, back, fastest * between(rng, 0.55, 0.85), size * between(rng, 0.9, 0.97), between(rng, 0.35, 0.65));
  return t.left;
}

/** Water off the edge of a roof: a few spots along the eaves, each dripping at its own uneven pace onto wet ground. */
function drips(rng: Rng, sr: number): Float32Array {
  const seconds = between(rng, 3, 5.5);
  const t = new Texture(sr, seconds + 0.6, rng);
  for (let spot = 2 + Math.floor(rng() * 3); spot > 0; spot--) {
    const gap = logBetween(rng, 0.45, 1.7);
    const level = between(rng, 0.35, 1);
    // Where it lands: bare ground is dull, stone is bright, a puddle plops.
    const ground = logBetween(rng, 520, 1500);
    const puddle = rng() < 0.5;
    for (let at = between(rng, 0.02, gap); at < seconds; at += gap * between(rng, 0.75, 1.3)) {
      const force = level * between(rng, 0.35, 1);
      t.grain({ at, level: force * 0.6, hz: ground * between(rng, 2, 4), q: 0.5, decay: between(rng, 0.0015, 0.004) });
      t.grain({ at, level: force, hz: ground * between(rng, 0.85, 1.15), q: 1.1, attack: 0.001, decay: between(rng, 0.016, 0.034) });
      t.grain({ at, level: force * 0.25, hz: between(rng, 280, 480), q: 0.8, attack: 0.002, decay: 0.012 });
      if (puddle) {
        const later = at + between(rng, 0.006, 0.022);
        t.tone({ at: later, level: force * between(rng, 0.03, 0.12), hz: logBetween(rng, 550, 1500), rise: 0.02, attack: 0.002 });
      }
      // Spatter falling back around it.
      for (let i = Math.floor(between(rng, 6, 20)); i > 0; i--) {
        const later = at + 0.012 + 0.16 * rng() ** 1.4;
        t.grain({ at: later, level: force * 0.22 * natural(rng, 0.2, 1.8), hz: logBetween(rng, 1500, 6500), q: 0.9, decay: between(rng, 0.001, 0.004) });
      }
    }
  }
  // Finer drops all along the edge, falling into the grass.
  for (const at of t.times(30)) {
    if (at < seconds) t.grain({ at, level: 0.09 * natural(rng, 0.2, 1.8), hz: logBetween(rng, 900, 7000), q: 0.8, attack: 0.0005, decay: between(rng, 0.002, 0.008) });
  }
  return t.left;
}

/** Sets the loudness (RMS, dB) over the parts that sound, then rounds off the peaks. */
function setLevel(clip: Float32Array, level: number): Float32Array {
  const top = clip.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  let [sum, count] = [0, 0];
  for (const x of clip) if (Math.abs(x) > top * 0.01) [sum, count] = [sum + x * x, count + 1];
  const k = count ? 10 ** (level / 20) / Math.sqrt(sum / count) : 1;
  return clip.map((x) => 0.9 * softPeak((x * k) / 0.9));
}

export function callClips(generator: CallGenerator, sampleRate: number, seed: number): Float32Array[] {
  return Array.from({ length: CLIPS_PER_SPECIES }, (_, clip) => {
    const rng = seededRng(seed + clip * 7919);
    switch (generator.kind) {
      case 'chirp':
        return chirp(generator.baseFreq, rng, sampleRate);
      case 'creak':
        return setLevel(creak(rng, sampleRate), -17);
      case 'drips':
        return setLevel(drips(rng, sampleRate), -20);
    }
  });
}
