// How birds and frogs react to someone walking past: silence, perhaps an alarm call, then they come
// back one by one. Pure: randomness and time are passed in.

import type { CallGate, Rng } from './scheduler';

/** Someone passing, in playing time (seconds). */
export interface Walk {
  time: number;
  duration: number;
}

/**
 * Longest wait after the walker has gone before a voice is back. Bird and frog counts let the animals settle for
 * about a minute after the observer arrives (Saskatchewan Breeding Bird Atlas, instructions for point counts, 2017).
 */
const SETTLE_SECONDS: [number, number] = [10, 60];
/**
 * How likely a voice is to react at all. Not every species does (Gutzwiller et al. 1994, Auk 111: 28–37), and where
 * people often pass birds mind them less. The figures themselves are ours: all of `most` after a stretch of `rested`
 * seconds without anyone, down to `least` when they come one after another.
 */
const REACTS = { least: 0.25, most: 0.9, rested: 240 };
/** Share of the reactions in which a voice with a real alarm call gives it. Ours too: often, not each time. */
const ALARM_CHANCE = 0.5;

interface Reaction {
  /** Silent from here… */
  from: number;
  /** …to here. */
  to: number;
  /** For an alarm voice: when it starts calling. */
  alarm?: number;
}

/** One voice's reactions. Each walk is judged once, however often the calls are planned further. */
export class Startle {
  private readonly seen = new Map<number, Reaction | null>();

  /** `alarm`: the voice is an alarm call, given at the walker, rather than a song that stops. */
  constructor(
    private readonly rng: Rng,
    private readonly alarm = false,
  ) {}

  /** Takes in the walks known so far, and returns when alarm calls start that are still to come. */
  notice(walks: readonly Walk[], now: number): number[] {
    const alarms: number[] = [];
    let before = -Infinity;
    for (const walk of [...walks].sort((a, b) => a.time - b.time)) {
      if (!this.seen.has(walk.time)) {
        const reaction = this.react(walk, walk.time - before);
        this.seen.set(walk.time, reaction);
        if (reaction?.alarm !== undefined && reaction.alarm > now) alarms.push(reaction.alarm);
      }
      before = Math.max(before, walk.time + walk.duration);
    }
    return alarms;
  }

  /** Lets calls through except while the voice is silent. `until`: how far ahead the walks are known. */
  gate(until: number): CallGate {
    return { until, chance: (t) => ([...this.seen.values()].some((r) => r && t >= r.from && t < r.to) ? 0 : 1) };
  }

  /** Forgets what is long over. */
  forget(before: number) {
    for (const time of this.seen.keys()) if (time < before) this.seen.delete(time);
  }

  private react({ time, duration }: Walk, rest: number): Reaction | null {
    const { rng } = this;
    const chance = Math.min(REACTS.most, REACTS.least + (REACTS.most - REACTS.least) * Math.max(0, rest / REACTS.rested));
    if (rng() >= chance) return null;
    const between = (lo: number, hi: number) => lo + rng() * (hi - lo);
    // Some notice sooner than others, all before the walker is nearest, halfway through.
    const from = time + duration * between(0.15, 0.45);
    const to = time + duration + between(...SETTLE_SECONDS);
    return { from, to, ...(this.alarm && rng() < ALARM_CHANCE && { alarm: from + duration * between(0.02, 0.15) }) };
  }
}
