// Building blocks for the beds: slow control curves, filtered noise layers and
// single events (bubbles, drops, crackles), all written into a stereo loop.
// Everything wraps around the end of the loop, so there is no seam to hide.

import type { Piece } from './material';
import { between, brownNoise, crossfadeLoop, pinkNoise, whiteNoise, type Rng } from './util';

/** Control curves are worked out once per block of samples. */
const BLOCK = 64;
/** Filters run this long before the loop starts, so they have settled by then. */
const SETTLE_SECONDS = 0.1;
/** Sound reaches the far ear up to this much later. */
const EAR_DELAY_SECONDS = 0.0004;

/** A value over the loop, by block. It repeats with the loop. */
export type Curve = (block: number) => number;

type NoiseColour = 'pink' | 'white' | 'brown';

interface LayerSpec {
  noise?: NoiseColour;
  filter: 'low' | 'band' | 'high';
  /** Filter frequency in Hz; a curve makes it move. */
  hz: number | Curve;
  /** Higher rings more; 0.7 is neutral. */
  q?: number;
  gain: number | Curve;
  /** -1 (left) to 1 (right). Without it the layer is wide: each ear gets its own noise. */
  pan?: number;
}

export interface GrainSpec {
  /** Seconds from the start of the loop. */
  at: number;
  level: number;
  /** Centre of its colour, Hz. */
  hz: number;
  /** Seconds to die away to about a third. */
  decay: number;
  /** Seconds to rise; 0 starts with a click. */
  attack?: number;
  q?: number;
  pan?: number;
}

export interface ToneSpec {
  at: number;
  level: number;
  hz: number;
  /** Seconds to die away; bubbles without one get the decay physics gives them. */
  decay?: number;
  /** How much the pitch climbs while it fades; negative falls. */
  rise?: number;
  attack?: number;
  pan?: number;
}

const constant = (x: number | Curve): Curve => (typeof x === 'number' ? () => x : x);

/** How quickly a bubble of this pitch fades, per second (van den Doel, 2005). */
const bubbleDamping = (hz: number) => 0.043 * hz + 0.0014 * hz ** 1.5;

export class Texture {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly length: number;
  private readonly blocks: number;
  private readonly noises = new Map<NoiseColour, Float32Array>();

  constructor(
    readonly sr: number,
    readonly seconds: number,
    readonly rng: Rng,
  ) {
    this.length = Math.round(seconds * sr);
    this.blocks = Math.ceil(this.length / BLOCK);
    this.left = new Float32Array(this.length);
    this.right = new Float32Array(this.length);
  }

  /** One seamless loop of noise per colour. Layers read it from different places, which is as good as separate noise. */
  private noise(colour: NoiseColour): Float32Array {
    let loop = this.noises.get(colour);
    if (!loop) {
      const make = { pink: pinkNoise, white: whiteNoise, brown: brownNoise }[colour];
      loop = crossfadeLoop(make(this.length + this.sr, this.rng), this.length);
      this.noises.set(colour, loop);
    }
    return loop;
  }

  private safeHz(hz: number) {
    return Math.min(Math.max(hz, 20), this.sr * 0.45);
  }

  /** Wanders smoothly between random values from 0 to 1, a new one every `gap` seconds. */
  wander(gap: [number, number], shape = 1): Curve {
    const times: number[] = [];
    let t = 0;
    while (t < this.seconds) {
      times.push(t);
      t += between(this.rng, ...gap);
    }
    const values = times.map(() => this.rng() ** shape);
    const out = new Float32Array(this.blocks);
    const k = this.blocks / t;
    for (let p = 0; p < times.length; p++) {
      const from = times[p] * k;
      const to = (times[p + 1] ?? t) * k;
      const [a, b] = [values[p], values[(p + 1) % values.length]];
      for (let i = Math.ceil(from); i < to && i < this.blocks; i++) {
        const x = (i - from) / (to - from);
        out[i] = a + (b - a) * x * x * (3 - 2 * x);
      }
    }
    return (block) => out[block];
  }

  /** A curve from values worked out once per block; `t` is in seconds. */
  curve(value: (t: number, block: number) => number): Curve {
    const out = Float32Array.from({ length: this.blocks }, (_, i) => value((i * BLOCK) / this.sr, i));
    return (block) => out[block];
  }

  /** Adds up humps that rise and fall, given as start, rise, fall (seconds) and size. */
  humps(list: { start: number; rise: number; fall: number; size: number }[]): Curve {
    const out = new Float32Array(this.blocks);
    const perSecond = this.sr / BLOCK;
    for (const h of list) {
      const from = Math.floor(h.start * perSecond);
      for (let i = 0; i < (h.rise + h.fall) * perSecond; i++) {
        const t = i / perSecond;
        const k = t < h.rise ? t / h.rise : 1 - (t - h.rise) / h.fall;
        out[(((from + i) % this.blocks) + this.blocks) % this.blocks] += h.size * k * k * (3 - 2 * k);
      }
    }
    return (block) => out[block];
  }

  /** Value of a curve at a time in seconds. */
  at(curve: Curve, seconds: number): number {
    return curve(Math.floor((((seconds % this.seconds) + this.seconds) % this.seconds) * (this.sr / BLOCK)) % this.blocks);
  }

  /** Random times, `perSecond` on average, thinned by a curve from 0 to 1. */
  times(perSecond: number, chance?: Curve): number[] {
    const out: number[] = [];
    for (let i = Math.round(perSecond * this.seconds); i > 0; i--) {
      const t = this.rng() * this.seconds;
      if (!chance || this.rng() < this.at(chance, t)) out.push(t);
    }
    return out;
  }

  /** Adds a layer of filtered noise. */
  layer(spec: LayerSpec) {
    if (spec.pan === undefined) {
      this.filtered(spec, [[this.left, 1]]);
      this.filtered(spec, [[this.right, 1]]);
    } else {
      const [l, r] = panGains(spec.pan);
      this.filtered(spec, [
        [this.left, l],
        [this.right, r],
      ]);
    }
  }

  private filtered(spec: LayerSpec, outs: [Float32Array, number][]) {
    const source = this.noise(spec.noise ?? 'pink');
    const { length, blocks } = this;
    const offset = Math.floor(this.rng() * length);
    const hz = constant(spec.hz);
    const gain = constant(spec.gain);
    const damping = 1 / (spec.q ?? 0.7);
    const [low, band, high] = (['low', 'band', 'high'] as const).map((f) => (f === spec.filter ? 1 : 0));
    let ic1 = 0;
    let ic2 = 0;
    const settle = Math.ceil((SETTLE_SECONDS * this.sr) / BLOCK);
    for (let block = -settle; block < blocks; block++) {
      const b = (block + blocks) % blocks;
      const g = Math.tan((Math.PI * this.safeHz(hz(b))) / this.sr);
      const a1 = 1 / (1 + g * (g + damping));
      const a2 = g * a1;
      const a3 = g * a2;
      const from = gain(b);
      const step = (gain((b + 1) % blocks) - from) / BLOCK;
      const start = block * BLOCK;
      const end = Math.min(BLOCK, length - start);
      for (let i = 0; i < end; i++) {
        const at = start + i;
        let s = at + offset;
        if (s >= length) s -= length;
        else if (s < 0) s += length;
        const v0 = source[s];
        const v3 = v0 - ic2;
        const v1 = a1 * ic1 + a2 * v3;
        const v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2 * v1 - ic1;
        ic2 = 2 * v2 - ic2;
        if (at < 0) continue;
        const y = (from + step * i) * (low * v2 + band * damping * v1 + high * (v0 - damping * v1 - v2));
        for (let o = 0; o < outs.length; o++) outs[o][0][at] += outs[o][1] * y;
      }
    }
  }

  /** Where an event lands in each ear: start sample and gain. */
  private ears(at: number, pan: number): [number, number, number, number] {
    const start = Math.floor(at * this.sr);
    const delay = Math.round(Math.abs(pan) * EAR_DELAY_SECONDS * this.sr);
    const [l, r] = panGains(pan);
    const wrap = (i: number) => ((i % this.length) + this.length) % this.length;
    return [wrap(start + (pan > 0 ? delay : 0)), l, wrap(start + (pan < 0 ? delay : 0)), r];
  }

  /** Adds a short burst of coloured noise: a drop landing, a crackle, a splash. */
  grain(spec: GrainSpec) {
    const { sr, length, left, right, rng } = this;
    let [li, l, ri, r] = this.ears(spec.at, spec.pan ?? 0);
    const attack = (spec.attack ?? 0) * sr;
    const damping = 1 / (spec.q ?? 0.8);
    const g = Math.tan((Math.PI * this.safeHz(spec.hz)) / sr);
    const a1 = 1 / (1 + g * (g + damping));
    const a2 = g * a1;
    const a3 = g * a2;
    const fade = Math.exp(-1 / (spec.decay * sr));
    const n = Math.min(Math.ceil(attack + spec.decay * 7 * sr), length);
    let env = spec.level;
    let ic1 = 0;
    let ic2 = 0;
    for (let i = 0; i < n; i++) {
      const up = i < attack ? i / attack : 1;
      const v3 = (rng() * 2 - 1) * up * env - ic2;
      if (i >= attack) env *= fade;
      const v1 = a1 * ic1 + a2 * v3;
      const v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1;
      ic2 = 2 * v2 - ic2;
      left[li] += l * v1;
      right[ri] += r * v1;
      if (++li === length) li = 0;
      if (++ri === length) ri = 0;
    }
  }

  /** Adds a fading tone: a bubble, or the ring of something struck. */
  tone(spec: ToneSpec) {
    const { sr, length, left, right } = this;
    let [li, l, ri, r] = this.ears(spec.at, spec.pan ?? 0);
    const damping = spec.decay ? 1 / spec.decay : bubbleDamping(spec.hz);
    const n = Math.min(Math.ceil((7 / damping) * sr), length);
    const attack = (spec.attack ?? 0.0015) * sr;
    const fade = Math.exp(-damping / sr);
    let step = (2 * Math.PI * this.safeHz(spec.hz)) / sr;
    const climb = (step * (spec.rise ?? 0) * damping) / sr;
    let phase = 0;
    let env = spec.level;
    for (let i = 0; i < n; i++, env *= fade) {
      phase += step;
      step += climb;
      const y = (i < attack ? i / attack : 1) * env * Math.sin(phase);
      left[li] += l * y;
      right[ri] += r * y;
      if (++li === length) li = 0;
      if (++ri === length) ri = 0;
    }
  }

  /** Adds one of the single hits in a recording. `which` runs from 0 to 1 through them. */
  hit(from: Piece, spec: { at: number; which: number; level: number; rate?: number; pan?: number }) {
    const { length, left, right } = this;
    const size = Math.floor(from.slot * this.sr);
    const count = Math.floor(from.data.length / size + 0.01);
    const start = Math.min(count - 1, Math.floor(spec.which * count)) * size;
    const rate = spec.rate ?? 1;
    let [li, l, ri, r] = this.ears(spec.at, spec.pan ?? 0);
    for (let p = 0; p < size - 1; p += rate) {
      const i = start + Math.floor(p);
      const next = from.data[i + 1] ?? 0;
      const y = spec.level * (from.data[i] + (p % 1) * (next - from.data[i]));
      left[li] += l * y;
      right[ri] += r * y;
      if (++li === length) li = 0;
      if (++ri === length) ri = 0;
    }
  }

  /**
   * Weaves new texture from short pieces of a recording, picked at random and blended
   * into each other, separately per ear. `piece` is how long they are, `blend` how long one runs into the
   * next (seconds), `pitch` how far each is sped up or slowed down. `cross` is how loudly each ear also hears
   * the other's: 0 for two separate ears, 0.5 for a sound close around the head, where a drop reaches both.
   * With `pan` it is one sound at one place instead.
   */
  weave(from: Piece, gain: number | Curve, { piece = [0.2, 0.6] as [number, number], blend: overlap = 0.12, pitch = 0.08, cross = 0, pan = undefined as number | undefined } = {}) {
    const { sr, rng, length, blocks } = this;
    const level = constant(gain);
    const blend = Math.round(overlap * sr);
    // The last piece, up to twice as long as the others, still has to fit in the recording.
    const longest = Math.min(piece[1], (from.data.length / sr - overlap) / (2 * (1 + pitch)));
    const lengths: [number, number] = [Math.min(piece[0], longest / 2), longest];
    const [l, r] = panGains(pan ?? 0);
    const ways: [Float32Array, number, Float32Array, number][] = pan === undefined
      ? [[this.left, 1, this.right, cross], [this.right, 1, this.left, cross]]
      : [[this.left, l, this.right, r]];
    for (const [out, main, other, side] of ways) {
      const cuts = [0];
      while (cuts[cuts.length - 1] < length - 0.83 * longest * sr) cuts.push(cuts[cuts.length - 1] + Math.round(between(rng, ...lengths) * sr));
      cuts[cuts.length - 1] = length;
      for (let c = 0; c + 1 < cuts.length; c++) {
        const size = cuts[c + 1] - cuts[c] + blend;
        const rate = between(rng, 1 - pitch, 1 + pitch);
        const start = rng() * Math.max(0, from.data.length - size * rate - 2);
        for (let i = 0; i < size; i++) {
          const p = start + i * rate;
          const j = Math.floor(p);
          const x = from.data[j] + (p - j) * (from.data[j + 1] - from.data[j]);
          const edge = Math.min(1, i / blend, (size - i) / blend);
          const o = (cuts[c] + i) % length;
          const b = Math.floor(o / BLOCK);
          const g = level(b) + ((level((b + 1) % blocks) - level(b)) * (o % BLOCK)) / BLOCK;
          const y = g * Math.sin((edge * Math.PI) / 2) * x;
          out[o] += main * y;
          if (side) other[o] += side * y;
        }
      }
    }
  }

  /**
   * Places everything so far outdoors: faint, dull reflections from ground and trees that
   * die away within `seconds`. Without them single events sound dry and electronic.
   */
  space(wet: number, seconds: number, hz: number) {
    const { sr, length, left, right } = this;
    const lines = [0.0113, 0.0179, 0.0267, 0.0371].map((d) => new Float32Array(Math.max(1, Math.round(d * sr))));
    const feedback = lines.map((l) => 10 ** ((-3 * l.length) / sr / seconds) / 2);
    const damp = 1 - Math.exp((-2 * Math.PI * this.safeHz(hz)) / sr);
    const at = [0, 0, 0, 0];
    const dull = [0, 0, 0, 0];
    const [dryL, dryR] = [left.slice(), right.slice()];
    // Runs into the loop from its end, so the reflections wrap around too.
    for (let i = -Math.min(length, Math.round(seconds * sr)); i < length; i++) {
      const s = i < 0 ? i + length : i;
      for (let n = 0; n < 4; n++) dull[n] += damp * (lines[n][at[n]] - dull[n]);
      const [a, b, c, d] = dull;
      const l = dryL[s];
      const r = dryR[s];
      lines[0][at[0]] = l + feedback[0] * (a + b + c + d);
      lines[1][at[1]] = r + feedback[1] * (a - b + c - d);
      lines[2][at[2]] = l + feedback[2] * (a + b - c - d);
      lines[3][at[3]] = r + feedback[3] * (a - b - c + d);
      for (let n = 0; n < 4; n++) if (++at[n] === lines[n].length) at[n] = 0;
      if (i < 0) continue;
      left[i] += wet * (a + c);
      right[i] += wet * (b + d);
    }
  }
}

/** Equal-power gains, never quite silent on the far side, as sound bends around a head. */
function panGains(pan: number): [number, number] {
  const angle = ((pan * 0.8 + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

/** Random value whose logarithm is even over the range, which suits pitches. */
export const logBetween = (rng: Rng, lo: number, hi: number) => lo * (hi / lo) ** rng();

/** Sizes in nature: mostly small, now and then a big one. From `least` to 1; a higher `rarity` makes big ones rarer. */
export const natural = (rng: Rng, least: number, rarity: number) => Math.min(1, least * (1 - rng()) ** (-1 / rarity));
