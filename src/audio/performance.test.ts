import { describe, expect, it } from 'vitest';
import { seededRng } from '../synth/util';
import { DriftQueue } from './modulation';
import { envelopes, glideValue, PerformanceLog, Reader, since } from './performance';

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

describe('Reader', () => {
  const items = [1, 4, 9, 20].map((time) => ({ time }));
  const times = (list: { time: number }[]) => list.map((x) => x.time);

  it('hands out each item once, from the one in force', () => {
    const r = new Reader(items, 5);
    expect(times(r.take(8))).toEqual([4]);
    expect(times(r.take(9))).toEqual([9]);
    expect(times(r.take(10))).toEqual([]);
    expect(times(r.take(Infinity))).toEqual([20]);
  });

  it('gives a glide the point to aim at', () => {
    const r = new Reader(items, 5);
    expect(times(r.takePast(5))).toEqual([4, 9]);
    expect(times(r.takePast(8))).toEqual([]);
    expect(times(r.takePast(9))).toEqual([20]);
    expect(times(r.takePast(Infinity))).toEqual([]);
  });
});

describe('envelopes', () => {
  const fades = { add: 1, remove: 0.5, change: 0.1 };
  const step = (time: number, gains: Record<string, number>) => ({ time, gains: new Map(Object.entries(gains)) });

  it('starts at once, then fades voices in, out and to new volumes', () => {
    const out = envelopes([step(0, { a: 0.5 }), step(10, { a: 0.8, b: 1 }), step(20, { b: 1 })], fades);
    const a = out.get('a')!;
    const b = out.get('b')!;
    expect([0, 10, 10.1, 15, 20, 20.25, 21].map((t) => glideValue(a, t))).toEqual([0.5, 0.5, 0.8, 0.8, 0.8, expect.closeTo(0.4), 0]);
    expect([5, 10, 10.5, 11, 30].map((t) => glideValue(b, t))).toEqual([0, 0, expect.closeTo(0.5), 1, 1]);
  });

  it('waits for a voice that is heard later', () => {
    const heardFrom = (_: string, time: number) => time + 2;
    // Changed while it was still silent, and one that is there from the start.
    const out = envelopes([step(0, { a: 1 }), step(10, { a: 1, b: 1 }), step(11, { a: 1, b: 0.5 }), step(20, { a: 1 })], fades, heardFrom);
    expect([0, 2, 2.5, 3].map((t) => glideValue(out.get('a')!, t))).toEqual([0, 0, 0.5, 1]);
    expect([10, 11.5, 12, 12.5, 13, 20, 20.5].map((t) => glideValue(out.get('b')!, t))).toEqual([0, 0, 0, 0.25, 0.5, 0.5, 0]);
  });

  it('turns round in the middle of a fade without a jump', () => {
    const b = envelopes([step(0, {}), step(10, { b: 1 }), step(10.4, {})], fades).get('b')!;
    expect(glideValue(b, 10.4)).toBeCloseTo(0.4);
    expect(glideValue(b, 10.399)).toBeCloseTo(0.4, 1);
    expect(glideValue(b, 10.9)).toBe(0);
    expect(b.every((p, i) => i === 0 || p.time >= b[i - 1].time)).toBe(true);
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

  it('is loaded and cut short', () => {
    const point = (time: number) => ({ time, value: time });
    const beds = [{ key: 'a', loops: [{ time: 0, offset: 1 }, { time: 9, offset: 2 }], frequency: [point(0), point(8)], level: [point(0), point(4)] }];
    const log = new PerformanceLog();
    log.load(beds);
    expect(log.since(0)).toEqual(beds);
    log.truncate(5);
    expect(log.since(0)).toEqual([{ key: 'a', loops: [{ time: 0, offset: 1 }], frequency: [point(0)], level: [point(0), point(4)] }]);
    expect(beds[0].frequency).toHaveLength(2);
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
