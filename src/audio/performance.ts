// Pure log of the choices made at random while playing that cannot be worked out again:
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

  clear() {
    this.beds.clear();
  }
}
