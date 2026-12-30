import { describe, expect, it } from 'vitest';
import { seededRng } from '../synth/util';
import { DriftQueue } from './modulation';
import { PerformanceLog, since } from './performance';

describe('since', () => {
  const items = [{ time: 1 }, { time: 4 }, { time: 9 }];

  it('starts with the item in force', () => {
    expect(since(items, 5)).toEqual([{ time: 4 }, { time: 9 }]);
    expect(since(items, 4)).toEqual([{ time: 4 }, { time: 9 }]);
    expect(since(items, 0)).toEqual(items);
    expect(since(items, 99)).toEqual([{ time: 9 }]);
    expect(since([], 5)).toEqual([]);
  });
});

describe('PerformanceLog', () => {
  const spec = { range: [200, 800] as [number, number], seconds: [2, 6] as [number, number], log: true };

  it('reads back the drift that was played, through restarts and more planning', () => {
    const log = new PerformanceLog();
    const q = new DriftQueue(spec, seededRng(1));
    const heard = new Map<number, number>();
    log.restart('a', 'frequency', q.start(0));
    for (let now = 0; now <= 200; now += 5) {
      if (now % 50 === 25) log.restart('a', 'frequency', q.restart(now));
      log.glide('a', 'frequency', q.refill(now));
      heard.set(now, q.valueAt(now));
    }
    const points = log.since(0)[0].frequency;
    expect(points.every((p, i) => i === 0 || p.time > points[i - 1].time)).toBe(true);
    for (const [time, value] of heard) {
      const next = points.findIndex((p) => p.time > time);
      const [a, b] = [points[next - 1], points[next]];
      expect(a.value * (b.value / a.value) ** ((time - a.time) / (b.time - a.time))).toBeCloseTo(value, 6);
    }
  });

  it('keeps one loop mark per moment, the latest', () => {
    const log = new PerformanceLog();
    log.loop('a', { time: 0, offset: 3 });
    log.loop('a', { time: 0, offset: 4 });
    log.loop('a', { time: 10, offset: 20 });
    expect(log.since(0)[0].loops).toEqual([{ time: 0, offset: 4 }, { time: 10, offset: 20 }]);
    expect(log.since(12)[0].loops).toEqual([{ time: 10, offset: 20 }]);
    log.clear();
    expect(log.since(0)).toEqual([]);
  });
});
