// Someone walking past on foot, put together from single real steps: they come nearer, pass and
// fade away. In the forest a dry stick snaps under a foot now and then.

import { piece, type Material, type MaterialName } from './material';
import { Texture } from './texture';
import { between, type Rng } from './util';

/** Seconds from one step to the next, as measured in each recording (around the median). */
const PACE = {
  'steps-gravel': [0.6, 0.72],
  'steps-snow': [0.62, 0.78],
  'steps-road': [0.57, 0.62],
  'steps-dry-leaves': [0.58, 0.72],
  'steps-sand': [0.89, 1.04],
  'steps-forest': [0.78, 1.02],
} satisfies Partial<Record<MaterialName, [number, number]>>;

export type Ground = keyof typeof PACE;
export const GROUNDS = Object.keys(PACE) as Ground[];

/** Where in its piece each step is loudest, in seconds (`STEP_PEAK` in scripts/prepare_clips.py). */
const STEP_PEAK = 0.25;
/** Fewest and most steps heard as someone passes. */
export const STEP_COUNT: [number, number] = [6, 20];
/** Nobody is heard for longer than this, in seconds, so slow walkers take fewer steps. */
const LONGEST = 15.7;

export interface Step {
  /** Seconds from the start of the clip to the step at its loudest. */
  at: number;
  foot: 0 | 1;
  /** How near the walker is: 1 as they pass, towards 0 far away. */
  near: number;
}

/** When each step of one walker falls: an even pace, never exact, slowing or quickening a little on the way. */
export function walk(rng: Rng, [quick, slow]: [number, number]): Step[] {
  const most = Math.min(STEP_COUNT[1], Math.floor(LONGEST / slow));
  const count = STEP_COUNT[0] + Math.floor(rng() * (most - STEP_COUNT[0] + 1));
  const pace = between(rng, quick, slow);
  const drift = between(rng, -0.04, 0.04);
  // One foot lands a touch later than the other.
  const limp = between(rng, -0.015, 0.015);
  const passes = between(rng, 0.4, 0.6);
  const out: Step[] = [];
  let at = 0.3;
  for (let i = 0; i < count; i++) {
    const way = count > 1 ? i / (count - 1) : 0.5;
    const far = way < passes ? (passes - way) / passes : (way - passes) / (1 - passes);
    out.push({ at, foot: (i % 2) as 0 | 1, near: 1 - far });
    at += pace * (1 + drift * (way - 0.5)) + (i % 2 ? limp : -limp) + between(rng, -0.02, 0.02);
  }
  return out;
}

/** Level of a step by how near it is: from about 20 dB down at either end to full as the walker passes. */
const loudness = (near: number) => 0.1 + 0.9 * near ** 1.5;

/** Air and ground dull a sound from further off: a gentle low-pass that opens as the walker nears. */
function dull(x: Float32Array, sr: number, steps: Step[]) {
  let next = 0;
  let low = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    while (next < steps.length - 1 && steps[next].at < t) next++;
    const [a, b] = [steps[Math.max(0, next - 1)], steps[next]];
    const k = b.at > a.at ? Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at))) : 1;
    const hz = 2500 * 6 ** (a.near + (b.near - a.near) * k);
    low += (1 - Math.exp((-2 * Math.PI * hz) / sr)) * (x[i] - low);
    x[i] = low;
  }
}

/** Lets the end die away to nothing. */
function fadeOut(x: Float32Array, sr: number, seconds: number) {
  const n = Math.min(x.length, Math.round(seconds * sr));
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n;
}

export function stepsClip(ground: Ground, rng: Rng, sr: number, material: Material): Float32Array {
  const steps = walk(rng, PACE[ground]);
  const from = piece(material, ground);
  const t = new Texture(sr, steps[steps.length - 1].at + 1.1, rng);
  // One walker in one pair of shoes: their weight sets the pitch, and each foot differs a little.
  const weight = between(rng, 0.94, 1.05);
  const feet = [
    { rate: 1, level: 1 },
    { rate: between(rng, 0.97, 1.03), level: between(rng, 0.8, 0.95) },
  ];
  let last = -1;
  for (const { at, foot, near } of steps) {
    // Never the same step twice running.
    let which = rng();
    if (last >= 0 && Math.abs(which - last) < 0.08) which = (which + 0.3) % 1;
    last = which;
    const rate = weight * feet[foot].rate * between(rng, 0.98, 1.02);
    t.hit(from, { at: at - STEP_PEAK / rate, which, level: loudness(near) * feet[foot].level * between(rng, 0.8, 1), rate });
  }
  if (ground === 'steps-forest') snaps(t, steps, material);
  dull(t.left, sr, steps);
  t.space(0.04, 0.4, 2500);
  fadeOut(t.left, sr, 0.3);
  return t.left;
}

/** One to four dry sticks giving way as a foot comes down on them, the clearest of them near by. */
function snaps(t: Texture, steps: Step[], material: Material) {
  const { rng } = t;
  const from = piece(material, 'stick-snaps');
  const near = steps.filter((s) => s.near > 0.3);
  let which = rng();
  for (let i = Math.min(near.length, 1 + Math.floor(rng() * 4)); i > 0; i--) {
    const [step] = near.splice(Math.floor(rng() * near.length), 1);
    // Another stick each time, as the foot takes its weight.
    which = (which + between(rng, 0.15, 0.4)) % 1;
    t.hit(from, { at: step.at + between(rng, -0.12, 0.06), which, level: loudness(step.near) * between(rng, 0.5, 1), rate: between(rng, 0.85, 1.05) });
  }
}
