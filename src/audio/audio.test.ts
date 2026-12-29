import { describe, expect, it } from 'vitest';
import { gainForSlider, meanGapForSlider } from './curves';
import { CallQueue, LOOKAHEAD_SECONDS, pickClip } from './scheduler';
import { bedSamples, callClips, crossfadeLoop, seededRng, STUB_CLIPS_PER_SPECIES } from './test-tones';

const timing = { busiestGap: 3, quietestGap: 60 };

describe('curves', () => {
  it('maps the slider ends to silence and full level', () => {
    expect(gainForSlider(0)).toBe(0);
    expect(gainForSlider(100)).toBe(1);
    expect(gainForSlider(150)).toBe(1);
    expect(gainForSlider(-5)).toBe(0);
  });

  it('gets busier as the slider rises', () => {
    expect(meanGapForSlider(0, timing)).toBe(Infinity);
    expect(meanGapForSlider(100, timing)).toBeCloseTo(3);
    expect(meanGapForSlider(1, timing)).toBeLessThan(60);
    expect(meanGapForSlider(30, timing)).toBeGreaterThan(meanGapForSlider(70, timing));
  });
});

describe('pickClip', () => {
  it('never repeats the previous clip when there is a choice', () => {
    const rng = seededRng(7);
    let prev = -1;
    for (let i = 0; i < 500; i++) {
      const clip = pickClip(4, prev, rng);
      expect(clip).not.toBe(prev);
      expect(clip).toBeGreaterThanOrEqual(0);
      expect(clip).toBeLessThan(4);
      prev = clip;
    }
  });

  it('uses every clip', () => {
    const rng = seededRng(3);
    const seen = new Set<number>();
    let prev = -1;
    for (let i = 0; i < 100; i++) seen.add((prev = pickClip(4, prev, rng)));
    expect(seen.size).toBe(4);
  });

  it('returns the only clip when there is one', () => {
    expect(pickClip(1, 0, seededRng(1))).toBe(0);
  });
});

/** Runs a queue the way the engine does: refill every `step` seconds for `seconds`. */
function run(queue: CallQueue, seconds: number, step = 5, start = 0) {
  const calls = [];
  for (let now = start; now < start + seconds; now += step) calls.push(...queue.refill(now));
  return calls;
}

describe('CallQueue', () => {
  it('plays nothing when the slider is 0', () => {
    const q = new CallQueue(4, timing, seededRng(1));
    q.reset(0, 0);
    expect(run(q, 600)).toEqual([]);
  });

  it('plays more often as the slider rises', () => {
    const count = (value: number) => {
      const q = new CallQueue(4, timing, seededRng(2));
      q.reset(value, 0);
      return run(q, 3600).length;
    };
    const low = count(20);
    const mid = count(60);
    const high = count(100);
    expect(low).toBeGreaterThan(0);
    expect(mid).toBeGreaterThan(low);
    expect(high).toBeGreaterThan(mid);
    // Around the expected mean at full slider: 3600 s / 3 s.
    expect(high).toBeGreaterThan(900);
    expect(high).toBeLessThan(1500);
  });

  it('keeps calls in order, in the future and within the lookahead', () => {
    const q = new CallQueue(4, timing, seededRng(4));
    q.reset(80, 0);
    let last = 0;
    for (let now = 0; now < 600; now += 5) {
      for (const c of q.refill(now)) {
        expect(c.time).toBeGreaterThan(now);
        expect(c.time).toBeLessThanOrEqual(now + LOOKAHEAD_SECONDS);
        expect(c.time).toBeGreaterThan(last);
        last = c.time;
      }
    }
  });

  it('never schedules the same call twice across refills', () => {
    const q = new CallQueue(4, timing, seededRng(5));
    q.reset(100, 0);
    const times = run(q, 600).map((c) => c.time);
    expect(new Set(times).size).toBe(times.length);
  });

  it('survives refills that are far apart, as with throttled timers', () => {
    const q = new CallQueue(4, timing, seededRng(6));
    q.reset(100, 0);
    const calls = run(q, 3600, 60);
    // Every minute is covered because the lookahead is longer than the gap between refills.
    for (let minute = 1; minute < 59; minute++) {
      expect(calls.some((c) => c.time >= minute * 60 && c.time < (minute + 1) * 60)).toBe(true);
    }
  });

  it('varies gaps, pan, level and pitch', () => {
    const q = new CallQueue(4, timing, seededRng(8));
    q.reset(100, 0);
    const calls = run(q, 600);
    const gaps = calls.slice(1).map((c, i) => c.time - calls[i].time);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(1);
    expect(new Set(calls.map((c) => c.pan.toFixed(2))).size).toBeGreaterThan(10);
    for (const c of calls) {
      expect(Math.abs(c.pan)).toBeLessThanOrEqual(0.8);
      expect(c.gain).toBeGreaterThanOrEqual(0.6);
      expect(c.gain).toBeLessThanOrEqual(1);
      expect(c.rate).toBeGreaterThanOrEqual(0.94);
      expect(c.rate).toBeLessThanOrEqual(1.06);
    }
  });

  it('restarts from the current time after a slider change', () => {
    const q = new CallQueue(4, timing, seededRng(9));
    q.reset(100, 0);
    q.refill(0);
    q.reset(100, 30);
    const calls = q.refill(30);
    expect(calls[0].time).toBeGreaterThan(30);
    expect(calls.at(-1)!.time).toBeLessThanOrEqual(30 + LOOKAHEAD_SECONDS);
  });

  it('stops after the slider goes to 0', () => {
    const q = new CallQueue(4, timing, seededRng(10));
    q.reset(100, 0);
    q.refill(0);
    q.reset(0, 10);
    expect(run(q, 300, 5, 10)).toEqual([]);
  });
});

describe('test tones', () => {
  const sr = 8000;

  it('crossfades the loop so the end flows into the start', () => {
    const data = new Float32Array(150).map((_, i) => i);
    const out = crossfadeLoop(data, 100);
    expect(out.length).toBe(100);
    // At the very start the tail dominates, so sample 0 continues from sample 99.
    expect(out[0]).toBe(100);
    expect(out[99]).toBe(99);
  });

  it('makes stereo beds and several call clips', () => {
    const bed = bedSamples('wind', { kind: 'noise', colour: 'brown', swell: 0.5 }, sr);
    expect(bed).toHaveLength(2);
    expect(bed[0].some((x) => x !== 0)).toBe(true);
    const clips = callClips('frog', { kind: 'croak', baseFreq: 220 }, sr);
    expect(clips).toHaveLength(STUB_CLIPS_PER_SPECIES);
    for (const c of clips) {
      expect(c.length).toBeGreaterThan(0);
      expect(Math.max(...c.map(Math.abs))).toBeLessThanOrEqual(1);
    }
  });
});
