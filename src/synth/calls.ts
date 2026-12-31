// Call clips: water dripping off a roof, someone walking past (steps.ts), and simple chirps
// that stand in for birds until their recordings are added.

import { fireEvent, type FireEvent } from './fire';
import { piece, type Material } from './material';
import { stepsClip, type Ground } from './steps';
import { logBetween, Texture } from './texture';
import { between, limit, seededRng, type Rng } from './util';

/** Rare events that a bed drops in (see `ACCENTS` in `src/data/sounds.ts`). */
export type AccentKind = FireEvent;
export type CallGenerator = { kind: 'chirp'; baseFreq: number } | { kind: 'drips' } | { kind: Ground } | { kind: AccentKind };

/** Longest an event can last, with its echo, and how loud it peaks: their size is in the
 * peak, not the average. The bang goes above 1: played at a call's level and place it ends up just below.
 * Logs run from a small settling to a heavy fall, so theirs is the most; see `LOG_FORCE`. */
const EVENTS = { 'fire-pops': { seconds: 6, peak: 0.8 }, 'fire-logs': { seconds: 7, peak: 1.4 }, 'fire-bang': { seconds: 3, peak: 1.4 } } as const;

/** How hard the logs fall, clip by clip, as a share of their highest peak: mostly moderate, one or two heavy. */
const LOG_FORCE = [0.55, 1, 0.45, 0.7, 0.5, 0.85, 0.4, 0.6];

/** In stereo, as a fire is as wide as its bed. */
function eventClip(kind: AccentKind, clip: number, rng: Rng, sr: number, material: Material): Float32Array[] {
  const { seconds } = EVENTS[kind];
  const peak = EVENTS[kind].peak * (kind === 'fire-logs' ? LOG_FORCE[clip % LOG_FORCE.length] : 1);
  const t = new Texture(sr, seconds, rng);
  fireEvent(t, kind, material);
  const ears = [t.left, t.right];
  // Ends where the last of it has died away.
  const top = Math.max(...ears.map((ear) => ear.reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
  let end = t.length;
  while (end > 1 && ears.every((ear) => Math.abs(ear[end - 1]) < top * 0.002)) end--;
  const fade = Math.min(end, 0.05 * sr);
  // A mono clip in the middle reaches each ear at this share of its level.
  const level = (peak * Math.SQRT1_2) / top;
  return ears.map((ear) => ear.slice(0, end).map((x, i) => x * level * Math.min(1, (end - 1 - i) / fade)));
}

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

/** Kinds of drip off one roof: seconds between drops, how hard they land, and how fast it is played. All
 * splash at nearly the speed they were recorded: slowed down, large drops sound like gel. What makes them large is their force and what they throw up. */
const DRIPS = {
  small: { gap: [0.16, 0.42], force: [0.14, 0.32], rate: [1.05, 1.2], splashes: [0, 2] },
  middling: { gap: [0.5, 1.1], force: [0.35, 0.6], rate: [0.95, 1.1], splashes: [1, 4] },
  large: { gap: [1.1, 2.4], force: [0.8, 1], rate: [0.95, 1.05], splashes: [4, 9] },
} satisfies Record<string, Record<string, [number, number]>>;

/**
 * Water off the edge of a roof: several spots along the eaves at once, each dripping at its own
 * uneven pace onto soft, wet ground. Small drips patter quickly, large ones land now and then among
 * them. The drops are real ones; each spot keeps to a few that sound alike.
 * Drops that ring long, and short close echoes, sound like a hollow wooden box.
 */
function drips(rng: Rng, sr: number, material: Material): Float32Array {
  const seconds = between(rng, 4, 7);
  const t = new Texture(sr, seconds + 0.9, rng);
  const drops = piece(material, 'roof-drops');
  const spatter = piece(material, 'leaf-drops');
  const spots: (keyof typeof DRIPS)[] = ['small', 'large'];
  if (rng() < 0.6) spots.push('small');
  if (rng() < 0.7) spots.push('middling');
  for (const spot of spots) {
    const { gap: gaps, force: forces, rate: rates, splashes } = DRIPS[spot];
    const gap = logBetween(rng, ...gaps);
    const level = between(rng, ...forces);
    // Only drops that land flat are in the material; those ringing the gutter sounded like hollow wood.
    const kind = between(rng, 0, 0.8);
    const rate = between(rng, ...rates);
    for (let at = between(rng, 0.02, gap); at < seconds; at += gap * between(rng, 0.7, 1.35)) {
      const force = level * between(rng, 0.6, 1);
      t.hit(drops, { at, which: kind + between(rng, 0, 0.1), level: force, rate: rate * between(rng, 0.94, 1.06) });
      for (let i = Math.floor(between(rng, ...splashes)); i > 0; i--) {
        t.hit(spatter, { at: at + between(rng, 0.02, 0.15), which: rng(), level: force * between(rng, 0.05, 0.16), rate: between(rng, 1, 1.6) });
      }
    }
  }
  // Open air: faint and late, with no short, boxy echoes.
  t.space(0.05, 0.5, 2000);
  return t.left;
}

/**
 * Sets the loudness (RMS, dB) over the parts that sound, but never so loud that the peaks need
 * turning down: on sharp drops the limiter dips right where the splash follows, which sounds clipped.
 */
function setLevel(clip: Float32Array, level: number): Float32Array {
  const top = clip.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  let [sum, count] = [0, 0];
  for (const x of clip) if (Math.abs(x) > top * 0.01) [sum, count] = [sum + x * x, count + 1];
  const k = count ? Math.min(10 ** (level / 20) / Math.sqrt(sum / count), PEAK / top) : 1;
  return limit([clip.map((x) => x * k)], 0.9)[0];
}

/** Highest peak of a levelled clip, below where the limiter starts. */
const PEAK = 0.85;

/** Clips of one channel, or two. */
export function callClips(generator: CallGenerator, sampleRate: number, seed: number, material: Material = {}): Float32Array[][] {
  return Array.from({ length: CLIPS_PER_SPECIES }, (_, clip) => {
    const rng = seededRng(seed + clip * 7919);
    switch (generator.kind) {
      case 'chirp':
        return [chirp(generator.baseFreq, rng, sampleRate)];
      case 'drips':
        return [setLevel(drips(rng, sampleRate, material), -20)];
      case 'steps-gravel':
      case 'steps-snow':
      case 'steps-road':
      case 'steps-dry-leaves':
      case 'steps-sand':
      case 'steps-forest':
        return [setLevel(stepsClip(generator.kind, rng, sampleRate, material), -20)];
      default:
        return eventClip(generator.kind, clip, rng, sampleRate, material);
    }
  });
}
