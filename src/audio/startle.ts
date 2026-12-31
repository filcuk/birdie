// How birds and frogs react to someone walking past, or to a bang: silence, perhaps an alarm call, then
// they come back one by one. Pure: randomness and time are passed in.

import type { CallGate, Rng } from './scheduler';

/** What startles them, in playing time (seconds): someone passing, or with `sudden` a bang, which nobody hears coming. */
export interface Fright {
  time: number;
  duration: number;
  sudden?: boolean;
}

/**
 * Longest wait after the walker has gone before a voice is back. Bird and frog counts let the animals settle for
 * about a minute after the observer arrives (Saskatchewan Breeding Bird Atlas, instructions for point counts, 2017).
 * No figure was found for a bang, so using the same wait after one is our choice.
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
/** Seconds from a bang to an alarm call. Ours as well. */
const ALARM_AFTER_BANG: [number, number] = [0.6, 3];

interface Reaction {
  /** Silent from here… */
  from: number;
  /** …to here. */
  to: number;
  /** For an alarm voice: when it starts calling. */
  alarm?: number;
}

/** One voice's reactions. Each fright is judged once, however often the calls are planned further. */
export class Startle {
  private readonly seen = new Map<number, Reaction | null>();

  /** `alarm`: the voice is an alarm call, given at the threat, rather than a song that stops. */
  constructor(
    private readonly rng: Rng,
    private readonly alarm = false,
  ) {}

  /** Takes in the frights known so far, and returns when alarm calls start that are still to come. */
  notice(frights: readonly Fright[], now: number): number[] {
    const alarms: number[] = [];
    let before = -Infinity;
    for (const fright of [...frights].sort((a, b) => a.time - b.time)) {
      if (!this.seen.has(fright.time)) {
        const reaction = this.react(fright, fright.time - before);
        this.seen.set(fright.time, reaction);
        if (reaction?.alarm !== undefined && reaction.alarm > now) alarms.push(reaction.alarm);
      }
      before = Math.max(before, fright.time + fright.duration);
    }
    return alarms;
  }

  /** Lets calls through except while the voice is silent. `until`: how far ahead the frights are known. */
  gate(until: number): CallGate {
    return { until, chance: (t) => ([...this.seen.values()].some((r) => r && t >= r.from && t < r.to) ? 0 : 1) };
  }

  /** Forgets what is long over. */
  forget(before: number) {
    for (const time of this.seen.keys()) if (time < before) this.seen.delete(time);
  }

  private react({ time, duration, sudden }: Fright, rest: number): Reaction | null {
    const { rng } = this;
    const chance = Math.min(REACTS.most, REACTS.least + (REACTS.most - REACTS.least) * Math.max(0, rest / REACTS.rested));
    if (rng() >= chance) return null;
    const between = (lo: number, hi: number) => lo + rng() * (hi - lo);
    // Some notice sooner than others, all before the walker is nearest, halfway through.
    const from = sudden ? time : time + duration * between(0.15, 0.45);
    const to = time + duration + between(...SETTLE_SECONDS);
    return { from, to, ...(this.alarm && rng() < ALARM_CHANCE && { alarm: from + (sudden ? between(...ALARM_AFTER_BANG) : duration * between(0.02, 0.15)) }) };
  }
}
