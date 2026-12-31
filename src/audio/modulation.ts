// Pure planning of slow random drift for bed parameters (filter frequency, level).
// Like calls, drift is queued ahead in playing time so it keeps going with the screen locked.

import { LOOKAHEAD_SECONDS, type Rng } from './scheduler';

export interface DriftSpec {
  /** Lowest and highest value the parameter wanders between. */
  range: [number, number];
  /** Shortest and longest time to glide to the next value. */
  seconds: [number, number];
  /** Pick values on a log scale, which suits frequencies. */
  log?: boolean;
  /** Above 1, values lean towards the bottom of the range and the top is reached only now and then. */
  lean?: number;
}

export interface DriftPoint {
  time: number;
  value: number;
}

/** Played points are kept this long, so a follower trailing behind can still read them. */
const KEEP_SECONDS = 10;
/** Shortest glide to a followed point, so switching a link on cannot click. */
const SHORTEST_GLIDE = 0.3;

const interpolate = (lo: number, hi: number, k: number, log = false) =>
  log ? lo * (hi / lo) ** k : lo + k * (hi - lo);

export class DriftQueue {
  /** Planned points in time order, including the last few already played. */
  private points: DriftPoint[] = [];

  constructor(
    private readonly spec: DriftSpec,
    private readonly rng: Rng,
    private readonly lookahead = LOOKAHEAD_SECONDS,
  ) {}

  /** A random value in range. */
  pick(): number {
    return interpolate(...this.spec.range, this.rng() ** (this.spec.lean ?? 1), this.spec.log);
  }

  /** Time of the last planned point. */
  get plannedUntil(): number {
    return this.points.at(-1)?.time ?? 0;
  }

  /** Planned points still to come at `now`. */
  after(now: number): DriftPoint[] {
    return this.points.filter((p) => p.time > now);
  }

  /** Takes over a plan made before, such as a recorded one; refill() and follow() carry on after it. */
  load(points: readonly DriftPoint[]) {
    this.points = [...points];
  }

  /** Adds points planned elsewhere. */
  extend(points: DriftPoint[], now: number): DriftPoint[] {
    return this.add(points, now);
  }

  /** Starts the drift at `now` and returns the starting point. */
  start(now: number): DriftPoint {
    this.points = [{ time: now, value: this.pick() }];
    return this.points[0];
  }

  /** Drops everything planned after `now` and returns the value reached there, to carry on from. */
  restart(now: number): DriftPoint {
    this.points = [{ time: now, value: this.valueAt(now) }];
    return this.points[0];
  }

  /** Value at `time`, gliding between points the way the engine's ramps do. */
  valueAt(time: number): number {
    const next = this.points.findIndex((p) => p.time > time);
    if (next < 0) return this.points.at(-1)?.value ?? this.spec.range[0];
    if (next === 0) return this.points[0].value;
    const a = this.points[next - 1];
    const b = this.points[next];
    return interpolate(a.value, b.value, (time - a.time) / (b.time - a.time), this.spec.log);
  }

  /** Where the value at `time` sits in the range: 0 at the bottom, 1 at the top. */
  positionAt(time: number): number {
    const [lo, hi] = this.spec.range;
    const v = this.valueAt(time);
    const k = this.spec.log ? Math.log(v / lo) / Math.log(hi / lo) : (v - lo) / (hi - lo);
    return Math.min(1, Math.max(0, k));
  }

  /** Points to glide to, from the last planned one up to `now + lookahead`. */
  refill(now: number, lookahead = this.lookahead): DriftPoint[] {
    const [shortest, longest] = this.spec.seconds;
    const out: DriftPoint[] = [];
    const until = now + lookahead;
    let t = Math.max(this.plannedUntil, now);
    for (;;) {
      t += shortest + this.rng() * (longest - shortest);
      if (t > until) break;
      out.push({ time: t, value: this.pick() });
    }
    return this.add(out, now);
  }

  /**
   * Like refill(), but moves with `leader` instead of at random: each of its points
   * is repeated `lag` seconds later at the same position within `range`.
   * Refill the leader first.
   */
  follow(leader: DriftQueue, lag: number, now: number, range = this.spec.range): DriftPoint[] {
    const after = Math.max(this.plannedUntil, now) + SHORTEST_GLIDE;
    const out = leader.points
      .filter((p) => p.time + lag > after)
      .map((p) => ({
        time: p.time + lag,
        value: interpolate(...range, leader.positionAt(p.time), this.spec.log),
      }));
    return this.add(out, now);
  }

  /** Appends points and forgets the ones played long ago, keeping one to glide from. */
  private add(points: DriftPoint[], now: number): DriftPoint[] {
    this.points.push(...points);
    while (this.points.length > 1 && this.points[1].time < now - KEEP_SECONDS) this.points.shift();
    return points;
  }
}
