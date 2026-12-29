// Pure mappings from slider values (0–100) to audio parameters.

export const SLIDER_MAX = 100;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Slider to linear gain. Squared so the lower half of the slider stays usable. */
export function gainForSlider(value: number): number {
  const v = clamp01(value / SLIDER_MAX);
  return v * v;
}

export interface CallTiming {
  /** Average seconds between calls with the slider at 100. */
  busiestGap: number;
  /** Average seconds between calls with the slider just above 0. */
  quietestGap: number;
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
