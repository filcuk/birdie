// Pure helpers for the visualiser.

/** Quietest level shown, in dB below full scale. */
export const FLOOR_DB = -54;

/** RMS (0–1) to a 0–1 display height on a dB scale, so quiet sounds still show. */
export function displayLevel(rms: number): number {
  if (rms <= 0) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB));
}

/** Rises quickly and falls slowly, so short calls read as bumps rather than flicker. */
export function smooth(previous: number, target: number, attack = 0.6, release = 0.12): number {
  const k = target > previous ? attack : release;
  return previous + (target - previous) * k;
}

/**
 * Shades of a category colour, one per channel: mixed towards black (below 0) or
 * white (above 0). Ordered so channels stacked next to each other differ clearly;
 * checked against both chart backgrounds and the other categories.
 */
export const SHADES = [0, -0.35, 0.3, -0.18];

/** A shade of a `#rrggbb` colour. */
export function shade(hex: string, slot: number): string {
  const m = SHADES[slot % SHADES.length];
  const channels = [1, 3, 5].map((i) => {
    const x = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(m > 0 ? x + (255 - x) * m : x * (1 + m));
  });
  return `#${channels.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/** Lowest slot not in use, so a channel keeps its shade while others come and go. */
export function freeSlot(used: readonly number[]): number {
  let slot = 0;
  while (used.includes(slot)) slot++;
  return slot;
}

/** Index of the band containing `value` in a stack of heights (bottom to top), or -1. */
export function bandAt(heights: readonly number[], value: number): number {
  let top = 0;
  for (let i = 0; i < heights.length; i++) {
    top += heights[i];
    if (heights[i] > 0 && value <= top) return i;
  }
  return -1;
}
