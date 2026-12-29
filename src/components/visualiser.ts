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
