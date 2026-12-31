import { describe, expect, it } from 'vitest';
import { DriftQueue } from '../audio/modulation';
import { LOOKAHEAD_SECONDS } from '../audio/scheduler';
import { BED_GENERATORS, bedSamples, bedSeconds } from './beds';
import { callClips, CLIPS_PER_SPECIES } from './calls';
import type { Material } from './material';
import { GROUNDS, STEP_COUNT, stepsClip, walk } from './steps';
import { crossfadeLoop, limit, seededRng } from './util';

const sr = 8000;
/** Stands in for the real recordings: quiet noise, and single hits that fade. */
const noise = seededRng(9);
const air = { data: Float32Array.from({ length: 4 * sr }, () => 0.2 * (noise() - 0.5)), slot: 0 };
const hits = { data: Float32Array.from({ length: sr }, (_, i) => (noise() - 0.5) * Math.exp(-(i % 800) / 80)), slot: 0.1 };
const material: Material = { 'rain-air': air, 'leaf-rain-air': air, 'leaf-drops': hits, 'roof-drops': hits,
  'steps-gravel': hits, 'steps-snow': hits, 'steps-road': hits, 'steps-dry-leaves': hits, 'steps-sand': hits, 'steps-forest': hits, 'stick-snaps': hits,
  'cricket-chirps': hits, 'cicada-pulses': hits, 'tent-air': air, 'storm-rain-air': air,
  'leaves-air': air, 'leaves-even': air, 'stream-air': air, 'trickle-air': air, 'pot-air': air,
  'log-knocks': hits, 'log-shifts': hits, 'twig-snaps': hits };
const peak = (data: Float32Array) => data.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

describe('crossfadeLoop', () => {
  it('blends the tail into the start so the end flows into the start', () => {
    const data = new Float32Array(150).map((_, i) => i);
    const out = crossfadeLoop(data, 100);
    expect(out.length).toBe(100);
    // At the very start the tail dominates, so sample 0 continues from sample 99.
    expect(out[0]).toBe(100);
    expect(out[99]).toBe(99);
  });
});

describe('limit', () => {
  it('turns loud moments down without flattening them, and leaves the rest alone', () => {
    const wave = Float32Array.from({ length: 6400 }, (_, i) => (i > 3000 && i < 3400 ? 2 : 0.2) * Math.sin(i / 5));
    const [out] = limit([wave.slice()], 0.8);
    expect(peak(out)).toBeLessThanOrEqual(0.8 + 1e-6);
    expect(out.slice(0, 1500)).toEqual(wave.slice(0, 1500));
    // Flattened peaks would sit at the ceiling for several samples in a row.
    expect(out.filter((x) => Math.abs(x) > 0.799).length).toBeLessThan(30);
  });
});

describe('beds', () => {
  for (const generator of BED_GENERATORS) {
    it(`${generator}: stereo, full length, not silent, not clipping`, () => {
      const channels = bedSamples(generator, sr, 1, material);
      expect(channels).toHaveLength(2);
      for (const ch of channels) {
        expect(ch.length).toBe(bedSeconds(generator) * sr);
        expect(ch.every(Number.isFinite)).toBe(true);
        expect(peak(ch)).toBeGreaterThan(0.1);
        expect(peak(ch)).toBeLessThanOrEqual(0.8 + 1e-6);
        // No jump where the loop restarts: no bigger than the steps inside it.
        let step = 0;
        for (let i = 1; i < ch.length; i++) step = Math.max(step, Math.abs(ch[i] - ch[i - 1]));
        expect(Math.abs(ch[0] - ch[ch.length - 1])).toBeLessThanOrEqual(step);
      }
      // The two channels differ, which gives the bed some width.
      expect(channels[0][1000]).not.toBe(channels[1][1000]);
    });
  }

  it('is the same for the same seed', () => {
    for (const generator of ['wind', 'brook', 'fire'] as const) {
      const [a, b] = [bedSamples(generator, sr, 5, material), bedSamples(generator, sr, 5, material)];
      expect(a[0].slice(0, 500)).toEqual(b[0].slice(0, 500));
    }
  });

  // Steady noise has a normal spread (kurtosis 3); drops, bubbles and crackles stand out of it.
  const kurtosis = (data: Float32Array) => {
    let [m2, m4] = [0, 0];
    for (const x of data) [m2, m4] = [m2 + x ** 2, m4 + x ** 4];
    return (m4 * data.length) / m2 ** 2;
  };
  for (const [generator, least] of [['brook', 4], ['fire', 4]] as const) {
    it(`${generator}: has events that stand out, not just hiss`, () => {
      expect(kurtosis(bedSamples(generator, sr, 1, material)[0])).toBeGreaterThan(least);
    });
  }

  it('lets the leaves fall nearly silent between stirs, rather than hush at one level', () => {
    const [left] = bedSamples('leaves', sr, 1, material);
    const levels = Array.from({ length: bedSeconds('leaves') }, (_, i) => {
      const part = left.slice(i * sr, (i + 1) * sr);
      return 10 * Math.log10(part.reduce((sum, x) => sum + x * x, 0) / part.length);
    }).sort((a, b) => a - b);
    expect(levels.at(-6)! - levels[5]).toBeGreaterThan(8);
  });

  it('swells both channels of the waves together', () => {
    const [left, right] = bedSamples('waves', sr, 1).map((ch) =>
      Array.from({ length: 120 }, (_, i) => {
        const part = ch.slice((i * sr) / 2, ((i + 1) * sr) / 2);
        return Math.sqrt(part.reduce((sum, x) => sum + x * x, 0) / part.length);
      }),
    );
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const [ml, mr] = [mean(left), mean(right)];
    const cov = mean(left.map((x, i) => (x - ml) * (right[i] - mr)));
    const sd = (xs: number[], m: number) => Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
    expect(cov / (sd(left, ml) * sd(right, mr))).toBeGreaterThan(0.8);
  });
});

describe('calls', () => {
  for (const kind of ['drips'] as const) {
    it(`${kind}: distinct clips, a few seconds long, within level and ending quietly`, () => {
      const clips = callClips({ kind }, sr, 3, material).map(([c]) => c);
      expect(new Set(clips.map((c) => c.length)).size).toBe(CLIPS_PER_SPECIES);
      for (const c of clips) {
        expect(c.every(Number.isFinite)).toBe(true);
        expect(c.length).toBeGreaterThan(1.5 * sr);
        expect(c.length).toBeLessThan(9 * sr);
        expect(peak(c)).toBeGreaterThan(0.1);
        // Below the limiter: turning drops down sounds clipped.
        expect(peak(c)).toBeLessThanOrEqual(0.85 + 1e-6);
        expect(peak(c.slice(-50))).toBeLessThan(0.02);
      }
    });
  }


  for (const kind of ['fire-pops', 'fire-logs', 'fire-bang'] as const) {
    it(`${kind}: distinct clips that start at once, fit their length and end quietly`, () => {
      const clips = callClips({ kind }, sr, 3, material);
      expect(new Set(clips.map(([c]) => c.length)).size).toBeGreaterThan(CLIPS_PER_SPECIES / 2);
      for (const [left, right] of clips) {
        // As wide as the fire: the two ears differ.
        expect(right.length).toBe(left.length);
        expect(right).not.toEqual(left);
        const c = left.map((x, i) => (Math.abs(x) > Math.abs(right[i]) ? x : right[i]));
        expect(c.every(Number.isFinite)).toBe(true);
        expect(c.length).toBeGreaterThan(0.5 * sr);
        // One that filled its room would have wrapped round into its own start.
        expect(c.length).toBeLessThan((kind === 'fire-bang' ? 3 : kind === 'fire-logs' ? 7 : 6) * sr);
        expect(peak(c)).toBeGreaterThan(0.35);
        expect(peak(c.slice(-20))).toBeLessThan(0.02);
      }
    });
  }

  it('walks 6 to 20 steps at an even but never exact pace, left and right in turn, nearest in the middle', () => {
    const counts = new Set<number>();
    for (let seed = 0; seed < 300; seed++) {
      const steps = walk(seededRng(seed * 7919), [0.6, 0.72]);
      counts.add(steps.length);
      expect(steps.length).toBeGreaterThanOrEqual(STEP_COUNT[0]);
      expect(steps.length).toBeLessThanOrEqual(STEP_COUNT[1]);
      const gaps = steps.slice(1).map((s, i) => s.at - steps[i].at);
      expect(Math.min(...gaps)).toBeGreaterThan(0.6 * 0.9);
      expect(Math.max(...gaps)).toBeLessThan(0.72 * 1.1);
      expect(new Set(gaps.map((g) => g.toFixed(3))).size).toBeGreaterThan(1);
      steps.forEach((s, i) => expect(s.foot).toBe(i % 2));
      expect([steps[0].near, steps.at(-1)!.near]).toEqual([0, 0]);
      expect(Math.max(...steps.map((s) => s.near))).toBeGreaterThan(0.7);
    }
    expect(counts.size).toBe(STEP_COUNT[1] - STEP_COUNT[0] + 1);
  });

  for (const ground of GROUNDS) {
    it(`${ground}: comes nearer, passes and fades away, shorter than the gap to the next`, () => {
      const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
      for (let seed = 1; seed < 9; seed++) {
        const c = stepsClip(ground, seededRng(seed * 7919), sr, material);
        const fifth = Math.floor(c.length / 5);
        const middle = rms(c.slice(2 * fifth, 3 * fifth));
        expect(c.every(Number.isFinite)).toBe(true);
        expect(middle).toBeGreaterThan(1.5 * rms(c.slice(0, fifth)));
        expect(middle).toBeGreaterThan(1.5 * rms(c.slice(4 * fifth)));
        expect(peak(c.slice(-20))).toBeLessThan(0.01);
        expect(c.length / sr).toBeLessThan(17.6);
      }
    });
  }

  it('makes distinct chirp stand-ins within level', () => {
    const clips = callClips({ kind: 'chirp', baseFreq: 3000 }, sr, 3).map(([c]) => c);
    expect(clips).toHaveLength(CLIPS_PER_SPECIES);
    expect(new Set(clips.map((c) => c.length)).size).toBeGreaterThan(1);
    for (const c of clips) {
      expect(c.length).toBeGreaterThan(0.1 * sr);
      expect(peak(c)).toBeGreaterThan(0);
      expect(peak(c)).toBeLessThanOrEqual(0.7 + 1e-6);
    }
  });
});

describe('DriftQueue', () => {
  const spec = { range: [200, 800] as [number, number], seconds: [2, 6] as [number, number], log: true };

  it('stays in range, in order and within the lookahead', () => {
    const q = new DriftQueue(spec, seededRng(1));
    const first = q.start(0);
    expect(first.value).toBeGreaterThanOrEqual(200);
    let last = 0;
    for (let now = 0; now < 600; now += 5) {
      for (const p of q.refill(now)) {
        expect(p.time).toBeGreaterThan(last);
        expect(p.time - last).toBeGreaterThanOrEqual(2);
        expect(p.time).toBeLessThanOrEqual(now + LOOKAHEAD_SECONDS);
        expect(p.value).toBeGreaterThanOrEqual(200);
        expect(p.value).toBeLessThanOrEqual(800);
        last = p.time;
      }
    }
  });

  it('leans towards the bottom of the range when asked, still within it', () => {
    const mean = (lean?: number) => {
      const q = new DriftQueue({ ...spec, log: false, lean }, seededRng(8), 2000);
      q.start(0);
      const values = q.refill(0).map((p) => p.value);
      expect(Math.min(...values)).toBeGreaterThanOrEqual(200);
      expect(Math.max(...values)).toBeLessThanOrEqual(800);
      return values.reduce((a, b) => a + b, 0) / values.length;
    };
    expect(mean()).toBeGreaterThan(450);
    expect(mean(2)).toBeLessThan(430);
  });

  it('reads back the planned value, and carries on from it after a restart', () => {
    const q = new DriftQueue(spec, seededRng(3));
    const first = q.start(0);
    const [next] = q.refill(0);
    expect(q.valueAt(0)).toBe(first.value);
    // Halfway along an exponential ramp is the geometric mean.
    expect(q.valueAt(next.time / 2)).toBeCloseTo(Math.sqrt(first.value * next.value));
    const from = q.restart(next.time / 2);
    expect(from.value).toBeCloseTo(Math.sqrt(first.value * next.value));
    expect(q.refill(from.time)[0].time).toBeGreaterThan(from.time);
  });

  it('follows a leader: same swells, later, in its own range, across refills', () => {
    const leader = new DriftQueue({ range: [0, 1], seconds: [1.5, 5] }, seededRng(4));
    const follower = new DriftQueue(spec, seededRng(5));
    leader.start(0);
    follower.start(0);
    let last = 0;
    for (let now = 0; now < 300; now += 5) {
      leader.refill(now);
      for (const p of follower.follow(leader, 0.5, now)) {
        expect(p.time).toBeGreaterThan(last);
        last = p.time;
      }
      for (let t = now + 1; t < now + 80; t += 0.7) {
        expect(follower.positionAt(t + 0.5)).toBeCloseTo(leader.positionAt(t));
      }
    }
    expect(last).toBeGreaterThan(350);
  });

  it('joins a leader part way without a jump', () => {
    const leader = new DriftQueue({ range: [0, 1], seconds: [1.5, 5] }, seededRng(6));
    const follower = new DriftQueue(spec, seededRng(7));
    leader.start(0);
    leader.refill(0);
    follower.start(0);
    follower.refill(0);
    follower.restart(20);
    const points = follower.follow(leader, 0.5, 20, [100, 1000]);
    expect(points.length).toBeGreaterThan(5);
    expect(points[0].time).toBeGreaterThan(20.3);
    for (const p of points) {
      expect(p.value).toBeGreaterThanOrEqual(100);
      expect(p.value).toBeLessThanOrEqual(1000);
    }
  });

  it('keeps moving rather than settling', () => {
    const q = new DriftQueue(spec, seededRng(2));
    q.start(0);
    const values = q.refill(0).map((p) => p.value);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(200);
  });
});
