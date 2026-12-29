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
