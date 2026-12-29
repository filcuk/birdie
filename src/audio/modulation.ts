// Pure planning of slow random drift for bed parameters (filter frequency, level).
// Like calls, drift is queued ahead on the audio clock so it keeps going with the screen locked.

import { LOOKAHEAD_SECONDS, type Rng } from './scheduler';

export interface DriftSpec {
  /** Lowest and highest value the parameter wanders between. */
  range: [number, number];
  /** Shortest and longest time to glide to the next value. */
  seconds: [number, number];
  /** Pick values on a log scale, which suits frequencies. */
  log?: boolean;
}

export interface DriftPoint {
  time: number;
  value: number;
}

export class DriftQueue {
  private lastTime = 0;

  constructor(
    private readonly spec: DriftSpec,
    private readonly rng: Rng,
    private readonly lookahead = LOOKAHEAD_SECONDS,
  ) {}

  /** A random value in range. */
  pick(): number {
    const [lo, hi] = this.spec.range;
    const k = this.rng();
    return this.spec.log ? lo * (hi / lo) ** k : lo + k * (hi - lo);
  }

  /** Starts the drift at `now` and returns the starting point. */
  start(now: number): DriftPoint {
    this.lastTime = now;
    return { time: now, value: this.pick() };
  }

  /** Points to glide to, from the last planned one up to `now + lookahead`. */
  refill(now: number): DriftPoint[] {
    const [shortest, longest] = this.spec.seconds;
    const out: DriftPoint[] = [];
    const until = now + this.lookahead;
    let t = Math.max(this.lastTime, now);
    for (;;) {
      t += shortest + this.rng() * (longest - shortest);
      if (t > until) break;
      out.push({ time: t, value: this.pick() });
      this.lastTime = t;
    }
    return out;
  }
}
