import { describe, expect, it } from 'vitest';
import { seededRng } from '../synth/util';
import { CallQueue } from './scheduler';
import { Startle } from './startle';

const walk = (time: number) => ({ time, duration: 12 });

describe('Startle', () => {
  it('silences most voices while someone passes, and brings them back within a minute, at their own time', () => {
    const back: number[] = [];
    for (let seed = 1; seed <= 100; seed++) {
      const s = new Startle(seededRng(seed * 7919));
      s.notice([walk(100)], 0);
      const { chance } = s.gate(1000);
      expect(chance(100)).toBe(1);
      expect(chance(172.1)).toBe(1);
      if (chance(110) === 1) continue;
      let t = 110;
      while (chance(t) === 0) t += 0.5;
      expect(t).toBeGreaterThan(121);
      back.push(t);
    }
    expect(back.length).toBeGreaterThan(75);
    expect(back.length).toBeLessThan(100);
    expect(Math.max(...back) - Math.min(...back)).toBeGreaterThan(35);
  });

  it('falls silent at once at a bang, perhaps with an alarm just after it', () => {
    const bang = { time: 100, duration: 3, sudden: true };
    let [silent, alarms] = [0, 0];
    for (let seed = 1; seed <= 100; seed++) {
      const s = new Startle(seededRng(seed * 7919), true);
      const given = s.notice([bang], 0);
      const { chance } = s.gate(1000);
      expect(chance(99.9)).toBe(1);
      expect(chance(163.1)).toBe(1);
      if (chance(100) === 0) silent++;
      expect(chance(112)).toBe(chance(100));
      for (const at of given) {
        alarms++;
        expect(at).toBeGreaterThan(100.5);
        expect(at).toBeLessThan(103.1);
      }
    }
    expect(silent).toBeGreaterThan(75);
    expect(silent).toBeLessThan(100);
    expect(alarms).toBeGreaterThan(25);
    expect(alarms).toBeLessThan(65);
  });

  it('judges a walk once', () => {
    const s = new Startle(seededRng(3), true);
    let alarms = 0;
    for (let now = 0; now < 90; now += 5) alarms += s.notice([walk(100)], now).length;
    expect(alarms).toBeLessThanOrEqual(1);
    const before = [105, 115, 140, 160].map(s.gate(1000).chance);
    s.notice([walk(100), walk(900)], 95);
    expect([105, 115, 140, 160].map(s.gate(1000).chance)).toEqual(before);
  });

  it('minds people less where they keep passing', () => {
    const share = (gap: number) => {
      let [hushed, count] = [0, 0];
      for (let seed = 1; seed <= 30; seed++) {
        const s = new Startle(seededRng(seed * 7919));
        const walks = Array.from({ length: 10 }, (_, i) => walk(100 + i * gap));
        s.notice(walks, 0);
        const { chance } = s.gate(Infinity);
        for (const w of walks.slice(1)) [hushed, count] = [hushed + 1 - chance(w.time + 11), count + 1];
      }
      return hushed / count;
    };
    expect(share(300)).toBeGreaterThan(share(80) + 0.2);
  });

  it('raises the alarm at some walkers, as they come near, and only for alarm voices', () => {
    let alarms = 0;
    for (let seed = 1; seed <= 100; seed++) {
      expect(new Startle(seededRng(seed)).notice([walk(100)], 0)).toEqual([]);
      const s = new Startle(seededRng(seed * 7919), true);
      for (const at of s.notice([walk(100)], 0)) {
        alarms++;
        expect(at).toBeGreaterThan(100);
        expect(at).toBeLessThan(108);
      }
      // Too late to join in.
      expect(new Startle(seededRng(seed * 7919), true).notice([walk(100)], 112)).toEqual([]);
    }
    expect(alarms).toBeGreaterThan(25);
    expect(alarms).toBeLessThan(65);
  });
});

describe('CallQueue.run', () => {
  it('gives one run of calls from one bird, and leaves the plan as it was', () => {
    const timing = { busiestGap: 4, quietestGap: 60, pattern: 'runs' as const };
    const make = () => {
      const q = new CallQueue(5, timing, seededRng(4), undefined, [1, 1, 1, 1, 1]);
      q.reset(30, 0);
      return q;
    };
    const [first] = make().refill(0);
    const q = make();
    const run = q.run(200);
    expect(run.length).toBeGreaterThanOrEqual(3);
    expect(run[0].time).toBe(200);
    for (let i = 1; i < run.length; i++) {
      expect(run[i].time - run[i - 1].time).toBeGreaterThan(0.9);
      expect(run[i].time - run[i - 1].time).toBeLessThan(3);
      expect(Math.abs(run[i].pan - run[0].pan)).toBeLessThan(0.1);
    }
    expect(q.refill(0)[0]?.time).toBe(first?.time);
  });
});
