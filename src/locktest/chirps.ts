// Pure planning of synthetic "calls" for the lock-screen test.
// No Web Audio here so it can be unit tested.

export type Rng = () => number;

export interface Chirp {
  /** Start time on the audio clock, in seconds. */
  time: number;
  /** Start frequency in Hz. */
  freq: number;
  /** -1 (left) to 1 (right). */
  pan: number;
  /** Peak gain, 0–1. */
  gain: number;
  /** Number of quick notes in this call. */
  notes: number;
}

export interface ChirpOptions {
  minGap: number;
  maxGap: number;
}

export const DEFAULT_CHIRP_OPTIONS: ChirpOptions = { minGap: 2, maxGap: 8 };

const between = (rng: Rng, lo: number, hi: number) => lo + rng() * (hi - lo);

/**
 * Plans calls after `lastTime` up to and including `until`.
 * Returns the calls in time order; the caller keeps the last time for the next refill.
 */
export function planChirps(
  lastTime: number,
  until: number,
  rng: Rng,
  opts: ChirpOptions = DEFAULT_CHIRP_OPTIONS,
): Chirp[] {
  const out: Chirp[] = [];
  let t = lastTime;
  for (;;) {
    t += between(rng, opts.minGap, opts.maxGap);
    if (t > until) break;
    out.push({
      time: t,
      freq: between(rng, 2200, 4200),
      pan: between(rng, -0.9, 0.9),
      gain: between(rng, 0.08, 0.2),
      notes: 1 + Math.floor(rng() * 3),
    });
  }
  return out;
}
