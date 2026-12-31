// Pure mappings from slider values (0–100) to audio parameters.

export const SLIDER_MAX = 100;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Slider to linear gain. Squared so the lower half of the slider stays usable. */
export function gainForSlider(value: number): number {
  const v = clamp01(value / SLIDER_MAX);
  return v * v;
}

/**
 * How calls are spread over time. `scattered`: each on its own. `bouts`: a bird sings a run of
 * songs from one perch, then rests, and a neighbour sometimes answers. `runs`: a few calls in
 * quick succession from one place, then a pause, as alarm calls and frogs do. `phrases`: someone
 * playing a few notes to themselves, then resting; the clips are the notes of a scale, low to high.
 */
export type CallPattern = 'scattered' | 'bouts' | 'runs' | 'phrases';

export interface CallTiming {
  /** Average seconds between calls with the slider at 100. */
  busiestGap: number;
  /** Average seconds between calls with the slider just above 0. */
  quietestGap: number;
  pattern?: CallPattern;
  /**
   * How a bird uses its clips in `bouts`. `varied` (default): a different song each time, as
   * blackbird and robin sing. `repeats`: one song type over and over, then another, as the great tit does.
   */
  repertoire?: 'varied' | 'repeats';
  /** With `repeats`: how many songs of one type, at least and at most, before the next. */
  runSongs?: [number, number];
  /** Seconds of silence after a song within a bout, at least and at most; without it, a share of the mean gap. */
  songPause?: [number, number];
  /**
   * How far a bird's own pitch and speed sit from the clip, as a fraction (0.015 is ±1.5 %).
   * Defaults to 0.05 for `bouts` and `runs` and 0.06 for scattered calls.
   */
  pitchSpread?: number;
  /** With `phrases`: the clips of the notes a phrase can come to rest on. */
  home?: number[];
  /** Whether a neighbour sometimes answers in a bout of songs (default true). */
  answers?: boolean;
}

/**
 * Average seconds between calls for a species slider, or Infinity when off.
 * Interpolated on a log scale so each step of the slider feels similar.
 */
export function meanGapForSlider(value: number, timing: CallTiming): number {
  const v = clamp01(value / SLIDER_MAX);
  if (v === 0) return Infinity;
  return timing.quietestGap * (timing.busiestGap / timing.quietestGap) ** v;
}

/** Settings that turn a compressor node into a limiter. */
export const LIMITER = { threshold: -6, ratio: 20 };

/** Boost a DynamicsCompressorNode always adds with the LIMITER settings (from the Web Audio spec). */
export function limiterMakeup(): number {
  const fullRangeDb = LIMITER.threshold - LIMITER.threshold / LIMITER.ratio;
  return 10 ** ((-fullRangeDb * 0.6) / 20);
}

const GUARD_START = 0.8;

/** Leaves levels up to 0.8 alone and rounds off anything above, never reaching 1. */
export function softPeak(x: number): number {
  const a = Math.abs(x);
  if (a <= GUARD_START) return x;
  const room = 1 - GUARD_START;
  return Math.sign(x) * (GUARD_START + room * Math.tanh((a - GUARD_START) / room));
}

/** softPeak() for inputs of ±2, as a wave shaper curve. It acts on each sample alone, so it cannot pump. */
export function peakGuardCurve(points = 4097): Float32Array<ArrayBuffer> {
  return Float32Array.from({ length: points }, (_, i) => softPeak((i / (points - 1)) * 4 - 2));
}
