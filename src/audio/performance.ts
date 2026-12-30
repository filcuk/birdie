// Pure helpers for playing a session again.
//
// The log keeps the choices made at random while playing that cannot be worked out again:
// where each bed's loop was and how it drifted. With the calls and the mix it is
// enough to play a session again. Everything is in playing time.

import type { DriftPoint } from './modulation';

/** Where a bed's loop was at a moment; it runs on from there with playing time. */
export interface LoopMark {
  time: number;
  /** Seconds into the loop; may be past its end, as it goes round. */
  offset: number;
}

export type DriftName = 'frequency' | 'level';

/** What a bed voice did, by its key. */
export interface BedLog extends Record<DriftName, DriftPoint[]> {
  key: string;
  loops: LoopMark[];
}

/** Items from the one in force at `time` onwards. They are in time order. */
export function since<T extends { time: number }>(items: readonly T[], time: number): T[] {
  return items.slice(Math.max(0, items.findLastIndex((x) => x.time <= time)));
}

/** Hands out items in time order, a stretch at a time, from the one in force at `from`. */
export class Reader<T extends { time: number }> {
  private next = 0;
  private readonly items: readonly T[];

  constructor(items: readonly T[], from: number) {
    this.items = since(items, from);
  }

  /** The items up to `until` not handed out yet. */
  take(until: number): T[] {
    const from = this.next;
    while (this.next < this.items.length && this.items[this.next].time <= until) this.next++;
    return this.items.slice(from, this.next);
  }

  /** Like take(), and the first item after `until` too, which a glide needs to aim at. */
  takePast(until: number): T[] {
    const from = this.next;
    while (this.next < this.items.length && (this.next === 0 || this.items[this.next - 1].time <= until)) this.next++;
    return this.items.slice(from, this.next);
  }
}

/** Seconds a voice takes to come in, to go, and to change its volume. */
export interface Fades {
  add: number;
  remove: number;
  change: number;
}

/**
 * Each voice's volume over time, as points to glide between evenly, from the volumes in
 * force from each step on. A voice missing from a step is not in the mix then. `heardFrom`
 * tells when one that joins at a time was first heard, as a bed takes a while to generate.
 */
export function envelopes(
  steps: readonly { time: number; gains: ReadonlyMap<string, number> }[],
  fades: Fades,
  heardFrom: (key: string, time: number) => number = (_, time) => time,
): Map<string, DriftPoint[]> {
  const out = new Map<string, DriftPoint[]>();
  for (const key of new Set(steps.flatMap((s) => [...s.gains.keys()]))) {
    let points: DriftPoint[] = [];
    let last: number | undefined;
    let heard = 0;
    steps.forEach(({ time, gains }, i) => {
      const gain = gains.get(key);
      if (last === undefined && gain !== undefined) heard = Math.max(time, heardFrom(key, time));
      if (i === 0 && (gain === undefined || heard === time)) points.push({ time, value: gain ?? 0 });
      else if (gain !== last) {
        const from = i === 0 ? 0 : glideValue(points, time);
        const waits = gain !== undefined && heard > time;
        const fade = gain === undefined ? fades.remove : waits || last === undefined ? fades.add : fades.change;
        const begin = waits ? heard : time;
        points = points.filter((p) => p.time < time);
        points.push({ time, value: from });
        if (waits) points.push({ time: begin, value: from });
        points.push({ time: begin + fade, value: gain ?? 0 });
      }
      last = gain;
    });
    out.set(key, points);
  }
  return out;
}

/** Value at `time`, gliding evenly between points. */
export function glideValue(points: readonly DriftPoint[], time: number): number {
  const next = points.findIndex((p) => p.time > time);
  if (next < 0) return points.at(-1)?.value ?? 0;
  if (next === 0) return points[0].value;
  const [a, b] = [points[next - 1], points[next]];
  return a.value + ((time - a.time) / (b.time - a.time)) * (b.value - a.value);
}

export class PerformanceLog {
  private beds = new Map<string, BedLog>();

  private bed(key: string): BedLog {
    let bed = this.beds.get(key);
    if (!bed) this.beds.set(key, (bed = { key, loops: [], frequency: [], level: [] }));
    return bed;
  }

  /** Notes where a bed's loop is, when it starts or did not run on evenly. */
  loop(key: string, mark: LoopMark) {
    const bed = this.bed(key);
    bed.loops = [...bed.loops.filter((m) => m.time < mark.time), mark];
  }

  /** Drift goes on from `point`; whatever was planned from then on is dropped. */
  restart(key: string, name: DriftName, point: DriftPoint) {
    const bed = this.bed(key);
    bed[name] = [...bed[name].filter((p) => p.time < point.time), point];
  }

  /** Adds drift planned after what is there. */
  glide(key: string, name: DriftName, points: readonly DriftPoint[]) {
    this.bed(key)[name].push(...points);
  }

  /** What is needed to play on from `time`, including what is planned but not played yet. */
  since(time: number): BedLog[] {
    return [...this.beds.values()].map((b) => ({
      key: b.key,
      loops: since(b.loops, time),
      frequency: since(b.frequency, time),
      level: since(b.level, time),
    }));
  }

  /** Replaces the log with one made before. */
  load(beds: readonly BedLog[]) {
    this.beds = new Map(
      beds.map((b) => [b.key, { key: b.key, loops: [...b.loops], frequency: [...b.frequency], level: [...b.level] }]),
    );
  }

  /** Drops everything after `time`. */
  truncate(time: number) {
    const before = <T extends { time: number }>(items: T[]) => items.filter((x) => x.time <= time);
    this.load([...this.beds.values()].map((b) => ({
      key: b.key,
      loops: before(b.loops),
      frequency: before(b.frequency),
      level: before(b.level),
    })));
  }

  clear() {
    this.beds.clear();
  }
}
