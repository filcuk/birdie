// Pure call-timing logic. Randomness and time are passed in, so this has no
// Web Audio or timer dependencies and can be unit tested.

import { meanGapForSlider, type CallTiming } from './curves';

export type Rng = () => number;

export interface ScheduledCall {
  /** Start time on the audio clock, in seconds. */
  time: number;
  /** Index of the clip to play. */
  clip: number;
  /** Relative level for this call, multiplied with the species level. */
  gain: number;
  /** -1 (left) to 1 (right). */
  pan: number;
  /** Playback rate; small changes shift pitch slightly. */
  rate: number;
}

/** Seconds of calls kept queued ahead on the audio clock. */
export const LOOKAHEAD_SECONDS = 90;

const between = (rng: Rng, lo: number, hi: number) => lo + rng() * (hi - lo);

/** Shortest and longest gap, relative to the slider's mean; wide enough that calls never sound regular. */
const GAP_RANGE = [0.4, 1.6] as const;

/** Random gap around the slider's mean. */
export function nextGap(value: number, timing: CallTiming, rng: Rng): number {
  const mean = meanGapForSlider(value, timing);
  return mean * between(rng, ...GAP_RANGE);
}

/**
 * Wait before the first call, as if the voice had been going for a while already.
 * Starting every voice with a whole gap would leave a silence and then bring them
 * all in together.
 */
export function firstGap(value: number, timing: CallTiming, rng: Rng): number {
  const [lo, hi] = GAP_RANGE;
  // A random moment is more likely to fall in a long gap than in a short one…
  const gap = Math.sqrt(lo ** 2 + rng() * (hi ** 2 - lo ** 2));
  // …and anywhere within it.
  return meanGapForSlider(value, timing) * gap * rng();
}

/** Picks a clip index, never the same as the previous one when there is a choice. */
export function pickClip(count: number, previous: number, rng: Rng): number {
  if (count <= 1) return 0;
  if (previous < 0 || previous >= count) return Math.floor(rng() * count);
  const i = Math.floor(rng() * (count - 1));
  return i >= previous ? i + 1 : i;
}

/** Makes calls depend on something else, such as the gusts that make wood creak. */
export interface CallGate {
  /** How far ahead `chance` is known; nothing is planned after it. */
  until: number;
  /** Chance (0–1) that a call planned for `time` happens. */
  chance: (time: number) => number;
}

/**
 * The queue of upcoming calls for one species.
 * The engine calls `refill(now)` regularly and plays what it returns.
 * After a slider change it cancels what it queued and calls `reset(value, now)`.
 */
export class CallQueue {
  private value = 0;
  private density = 1;
  /**
   * When the next call is due. Kept between refills even when it is past the
   * lookahead: drawing it again each time would favour short gaps.
   */
  private nextTime = -Infinity;
  private lastClip = -1;

  constructor(
    private readonly clipCount: number,
    private readonly timing: CallTiming,
    private readonly rng: Rng,
    private readonly lookahead = LOOKAHEAD_SECONDS,
  ) {}

  /**
   * Changes the slider value and drops anything planned after `now`. A higher
   * `density` plans more calls, to make up for the ones a gate will drop.
   */
  reset(value: number, now: number, density = 1) {
    this.value = value;
    this.density = density;
    this.nextTime = now + this.firstGap();
  }

  private firstGap() {
    return firstGap(this.value, this.timing, this.rng) / this.density;
  }

  private gap() {
    return nextGap(this.value, this.timing, this.rng) / this.density;
  }

  /** Plans calls from the last queued one up to `now + lookahead`, leaving out those `gate` drops. */
  refill(now: number, gate?: CallGate): ScheduledCall[] {
    const out: ScheduledCall[] = [];
    if (this.value <= 0 || this.clipCount === 0) return out;
    const until = Math.min(now + this.lookahead, gate?.until ?? Infinity);
    // Refilled too late, for example after a long timer delay: start again from now.
    if (this.nextTime < now) this.nextTime = now + this.firstGap();
    while (this.nextTime <= until) {
      const t = this.nextTime;
      this.nextTime += this.gap();
      if (gate && this.rng() >= gate.chance(t)) continue;
      const clip = pickClip(this.clipCount, this.lastClip, this.rng);
      out.push({
        time: t,
        clip,
        gain: between(this.rng, 0.6, 1),
        pan: between(this.rng, -0.8, 0.8),
        rate: between(this.rng, 0.94, 1.06),
      });
      this.lastClip = clip;
    }
    return out;
  }
}
