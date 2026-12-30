import { describe, expect, it } from 'vitest';
import critic from '../../../scripts/critic.py?raw';
import judge from '../../../scripts/judge_sounds.py?raw';
import {
  BED_ONLY,
  butterHighpass,
  butterLowpass1,
  CALLS,
  CHECKS,
  fftAny,
  judge as judgeChecks,
  measure,
  percentile,
  prepare,
  rangesOf,
  series,
  SLACK,
  spikes,
  SR,
} from './critic';
import { fft } from './dsp';

/** The test signal of the comparison with the Python critic: noise, a swelling 220 Hz, a faint 1234 Hz, three clicks and a 10 ms echo. */
function signal(seconds = 10): Float32Array {
  const n = SR * seconds;
  let seed = 1;
  let y = 0;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    seed = (seed * 16807) % 2147483647;
    y += 0.1 * ((seed / 2147483647 - 0.5) * 0.8 - y);
    const t = i / SR;
    x[i] = y + 0.15 * (1 + 0.5 * Math.sin(2 * Math.PI * 0.3 * t)) * Math.sin(2 * Math.PI * 220 * t) + 0.02 * Math.sin(2 * Math.PI * 1234 * t);
  }
  for (const at of [1.5, 4.25, 7.8]) {
    const s = Math.floor(at * SR);
    for (let k = 0; k < 30; k++) x[s + k] += 1.8 * Math.exp(-k / 5) * (-1) ** k;
  }
  const out = Float32Array.from(x);
  for (let i = 480; i < n; i++) out[i] += 0.3 * x[i - 480];
  return out;
}

// Measured with scripts/critic.py (numpy 2.6, scipy 1.18) on the same signal.
const PYTHON = { flat: 0.0105, ring: 8.194967967722286, echo: 0.14432410100708404, lows: -16.962421417236328, hiss: 0.027174985704989163, spikes: 0.3, wobble: 0.48879880607755916, swing: 2.1591965260595414, highest: 22.98210375950191 };

describe('the critic in the browser', () => {
  const x = signal();
  const m = measure(x);

  it('measures what scripts/critic.py measures', () => {
    expect(m.flat).toBeCloseTo(PYTHON.flat, 4);
    expect(m.ring).toBeCloseTo(PYTHON.ring, 2);
    expect(m.echo).toBeCloseTo(PYTHON.echo, 3);
    expect(m.hiss).toBeCloseTo(PYTHON.hiss, 4);
    expect(m.spikes).toBeCloseTo(PYTHON.spikes, 6);
    expect(m.wobble).toBeCloseTo(PYTHON.wobble, 3);
    expect(m.swing).toBeCloseTo(PYTHON.swing, 3);
    expect(spikes(x).highest).toBeCloseTo(PYTHON.highest, 2);
    // One long transform there, overlapping frames here.
    expect(Math.abs(m.lows! - PYTHON.lows)).toBeLessThan(0.5);
  });

  it('finds the three clicks where they are', () => {
    const { times } = spikes(x);
    expect(times.map((t) => Math.round(t * 100) / 100)).toEqual([1.5, 4.25, 7.8]);
  });

  it('skips the bed-only checks for calls', () => {
    const call = measure(x.subarray(0, SR * 2), true);
    for (const check of BED_ONLY) expect(call[check]).toBeUndefined();
    expect(call.hiss).toBeGreaterThan(0);
  });

  it('keeps the constants of the Python critic', () => {
    const slack = Object.fromEntries([...critic.match(/^SLACK = \{(.*)\}$/m)![1].matchAll(/"(\w+)": ([\d.]+)/g)].map((g) => [g[1], Number(g[2])]));
    expect(slack).toEqual(SLACK);
    expect([...critic.match(/^CHECKS = \[(.*)\]$/m)![1].matchAll(/"(\w+)"/g)].map((g) => g[1])).toEqual([...CHECKS]);
    expect(new Set([...critic.match(/^BED_ONLY = \{(.*)\}$/m)![1].matchAll(/"(\w+)"/g)].map((g) => g[1]))).toEqual(BED_ONLY);
    expect(new Set([...judge.match(/^CALLS = \{(.*)\}$/m)![1].matchAll(/"([\w-]+)"/g)].map((g) => g[1]))).toEqual(CALLS);
    expect(judge).toMatch(/^SR = 48000$/m);
  });
});

describe('critic helpers', () => {
  it('transforms any length as the radix-2 FFT does powers of two', () => {
    const n = 12;
    const re = Float64Array.from({ length: n }, (_, i) => Math.sin(i) + i / 7);
    const im = new Float64Array(n);
    fftAny(re, im);
    for (let k = 0; k < n; k++) {
      let r = 0;
      let i = 0;
      for (let t = 0; t < n; t++) {
        const v = Math.sin(t) + t / 7;
        r += v * Math.cos((-2 * Math.PI * k * t) / n);
        i += v * Math.sin((-2 * Math.PI * k * t) / n);
      }
      expect(re[k]).toBeCloseTo(r, 9);
      expect(im[k]).toBeCloseTo(i, 9);
    }
    const a = Float64Array.from({ length: 16 }, (_, i) => i % 3);
    const b = a.slice();
    const [ai, bi] = [new Float64Array(16), new Float64Array(16)];
    fftAny(a, ai);
    fft(b, bi);
    expect([...a]).toEqual([...b]);
  });

  it('has scipy’s Butterworth filters', () => {
    // scipy.signal.butter(2, 100, 'high', fs=48000) and butter(1, 400, 'low', fs=48000)
    const high = butterHighpass(100);
    expect(high.b[0]).toBeCloseTo(0.9907866979404267, 12);
    expect(high.a[0]).toBeCloseTo(-1.9814885091445735, 12);
    expect(high.a[1]).toBeCloseTo(0.9816582826171344, 12);
    const low = butterLowpass1(400);
    expect(low.b[0]).toBeCloseTo(0.025517716642560112, 12);
    expect(low.a[0]).toBeCloseTo(-0.9489645667148797, 12);
  });

  it('interpolates percentiles as numpy does', () => {
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(percentile([5, 1, 3], 10)).toBeCloseTo(1.4);
  });

  it('cuts digital silence from the ends and keeps 40 seconds', () => {
    const x = new Float32Array(SR * 50);
    x[100] = 0.5;
    x[SR * 39] = 0.25;
    x[SR * 45] = 0.5;
    const cut = prepare(x);
    expect(cut[0]).toBe(0.5);
    expect(cut.at(-1)).toBe(0.25);
    expect(cut.length).toBe(SR * 39 - 100 + 1);
  });

  it('judges as the critic does: fewer spikes than real recordings is never a fault', () => {
    const ranges = rangesOf([{ hiss: 0.1, spikes: 1 }, { hiss: 0.2, spikes: 2 }, { hiss: 0.3, spikes: 3 }]);
    expect(ranges.hiss![0]).toBeCloseTo(0.12);
    expect(ranges.hiss![1]).toBeCloseTo(0.28);
    const result = judgeChecks({ hiss: 0.5, spikes: 0 }, ranges);
    expect(result.hiss!.state).toBe('high');
    expect(result.spikes!.state).toBe('ok');
    expect(judgeChecks({ hiss: 0.3 }, ranges).hiss!.state).toBe('ok');
  });

  it('follows loudness, floor and brightness over time', () => {
    const x = new Float32Array(SR * 4);
    for (let i = SR * 2; i < SR * 4; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / SR);
    const s = series(x, SR);
    expect(s.loudness.length).toBe(40);
    expect(s.loudness[5]).toBeLessThan(-100);
    expect(s.loudness[35]).toBeCloseTo(-9, 0);
    expect(s.floor[35]).toBeCloseTo(-9, 0);
    expect(s.brightness[35]).toBeCloseTo(1000, -1);
  });
});
