// The critic of `scripts/critic.py`, measured in the browser: the same eight lesson checks, on any
// version, real recording or stretch of one, and the measurements the viewer draws over time.
// Pure, so it can be tested; it runs in the worker. Constants mirror the Python ones, and a test
// keeps them the same.

import { fft, kWeighting } from './dsp';

/** The critic's sample rate; sounds at other rates are resampled before checking. */
export const SR = 48000;

export const CHECKS = ['spikes', 'flat', 'wobble', 'ring', 'echo', 'lows', 'hiss', 'swing'] as const;
export type CheckName = (typeof CHECKS)[number];

/** Checks that say nothing about clips with silence between them. */
export const BED_ONLY = new Set<CheckName>(['wobble', 'swing', 'spikes']);

/** How much wider than the recordings' range a sound may be before it fails, per check. */
export const SLACK: Record<CheckName, number> = { spikes: 0.15, flat: 0.01, wobble: 0.12, ring: 2.0, echo: 0.04, lows: 4.0, hiss: 0.04, swing: 1.0 };

/** Sounds made of single calls, checked with a quiet air noise under them, as `judge_sounds.py` does. */
export const CALLS = new Set([
  'trees-creaking-wood', 'water-rain-dripping', 'human-walking-gravel', 'human-walking-snow', 'human-walking-sand',
  'human-walking-road', 'human-walking-dry-leaves', 'human-walking-snapping-sticks',
]);

/** What each check measures, and what the listener heard when it was off. */
export const ABOUT: Record<CheckName, { name: string; measures: string; unit: string }> = {
  spikes: { name: 'Spikes', measures: 'single hits over 18 dB above the half second around them (pops, jitter)', unit: 'a second' },
  flat: { name: 'Flat tops', measures: 'share of loud peaks with flattened tops (square, clipped, electronic)', unit: '' },
  wobble: { name: 'Wobble', measures: 'how far the brightness swings within a few seconds (oscillating, too bright)', unit: 'octaves' },
  ring: { name: 'Ring', measures: 'strongest narrow peak in the long-term spectrum (vowels, hollow wood, a synthesizer)', unit: 'dB' },
  echo: { name: 'Echo', measures: 'strongest short echo, 2 to 40 ms (vibrating reverb, a boxy room)', unit: '' },
  lows: { name: 'Lows', measures: 'share of energy below 200 Hz (missing depth, or rumble)', unit: 'dB' },
  hiss: { name: 'Hiss', measures: 'how noise-like it is, 1 being white noise (a radio, "too much river")', unit: '' },
  swing: { name: 'Swing', measures: 'spread of loudness from second to second (samey when low, wild when high)', unit: 'dB' },
};

export type Measures = Partial<Record<CheckName, number>>;

export interface CheckResult {
  value: number;
  range: [number, number];
  state: 'ok' | 'low' | 'high';
}

type Biquad = { b: [number, number, number]; a: [number, number] };

/** `scipy.signal.butter(2, f, 'high')`: Butterworth, the cutoff prewarped for the bilinear transform. */
export function butterHighpass(f: number, rate = SR): Biquad {
  const K = Math.tan((Math.PI * f) / rate);
  const n = 1 / (1 + Math.SQRT2 * K + K * K);
  return { b: [n, -2 * n, n], a: [2 * (K * K - 1) * n, (1 - Math.SQRT2 * K + K * K) * n] };
}

/** `scipy.signal.butter(1, f, 'low')`. */
export function butterLowpass1(f: number, rate = SR): Biquad {
  const K = Math.tan((Math.PI * f) / rate);
  return { b: [K / (1 + K), K / (1 + K), 0], a: [(K - 1) / (K + 1), 0] };
}

export function filter(x: Float32Array | Float64Array, { b, a }: Biquad): Float64Array {
  const y = new Float64Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/** `numpy.percentile` with linear interpolation. */
export function percentile(values: ArrayLike<number>, q: number): number {
  const sorted = Float64Array.from(values).sort();
  if (!sorted.length) return NaN;
  const at = (q / 100) * (sorted.length - 1);
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
}

const mean = (v: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i];
  return s / v.length;
};

const std = (v: ArrayLike<number>) => {
  const m = mean(v);
  let s = 0;
  for (let i = 0; i < v.length; i++) s += (v[i] - m) ** 2;
  return Math.sqrt(s / v.length);
};

/** `numpy.hanning`: symmetric. */
function hanning(n: number): Float64Array {
  return Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
}

const isPow2 = (n: number) => (n & (n - 1)) === 0;

const chirps = new Map<number, { m: number; wr: Float64Array; wi: Float64Array; br: Float64Array; bi: Float64Array }>();

/** In-place FFT of any length: radix 2 when it can, Bluestein's chirp otherwise. */
export function fftAny(re: Float64Array, im: Float64Array) {
  const n = re.length;
  if (isPow2(n)) return fft(re, im);
  let c = chirps.get(n);
  if (!c) {
    let m = 1;
    while (m < 2 * n - 1) m <<= 1;
    const wr = new Float64Array(n);
    const wi = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      // k² mod 2n keeps the angle exact for long transforms.
      const angle = (Math.PI * ((k * k) % (2 * n))) / n;
      wr[k] = Math.cos(angle);
      wi[k] = -Math.sin(angle);
    }
    const br = new Float64Array(m);
    const bi = new Float64Array(m);
    br[0] = wr[0];
    bi[0] = -wi[0];
    for (let k = 1; k < n; k++) {
      br[k] = br[m - k] = wr[k];
      bi[k] = bi[m - k] = -wi[k];
    }
    fft(br, bi);
    c = { m, wr, wi, br, bi };
    chirps.set(n, c);
  }
  const { m, wr, wi, br, bi } = c;
  const ar = new Float64Array(m);
  const ai = new Float64Array(m);
  for (let k = 0; k < n; k++) {
    ar[k] = re[k] * wr[k] - im[k] * wi[k];
    ai[k] = re[k] * wi[k] + im[k] * wr[k];
  }
  fft(ar, ai);
  for (let k = 0; k < m; k++) {
    const r = ar[k] * br[k] - ai[k] * bi[k];
    const i = ar[k] * bi[k] + ai[k] * br[k];
    // Conjugated, so the forward transform below works as the inverse.
    ar[k] = r;
    ai[k] = -i;
  }
  fft(ar, ai);
  for (let k = 0; k < n; k++) {
    const r = ar[k] / m;
    const i = -ai[k] / m;
    re[k] = r * wr[k] - i * wi[k];
    im[k] = r * wi[k] + i * wr[k];
  }
}

/** Power spectrum (bins 0 to n/2) of each whole frame of `size` samples, Hann windowed. */
function framePowers(x: Float32Array | Float64Array, size: number, each: (power: Float64Array, frame: number) => void) {
  const window = hanning(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const power = new Float64Array(size / 2 + 1);
  const count = Math.floor(x.length / size);
  for (let f = 0; f < count; f++) {
    for (let i = 0; i < size; i++) {
      re[i] = x[f * size + i] * window[i];
      im[i] = 0;
    }
    fftAny(re, im);
    for (let k = 0; k <= size / 2; k++) power[k] = re[k] * re[k] + im[k] * im[k];
    each(power, f);
  }
  return count;
}

/** The first 40 s, with digital silence cut from both ends, as `read` in judge_sounds.py. */
export function prepare(samples: Float32Array, seconds = 40): Float32Array {
  const x = samples.subarray(0, Math.floor(seconds * SR));
  let first = 0;
  let last = x.length - 1;
  while (first < x.length && Math.abs(x[first]) <= 1e-4) first++;
  while (last > first && Math.abs(x[last]) <= 1e-4) last--;
  return first < x.length ? x.slice(first, last + 1) : x.slice();
}

/** A quiet, dull air noise under calls, as `outdoors` in judge_sounds.py (with another random sequence). */
export function outdoors(x: Float32Array): Float32Array {
  let seed = 1;
  const white = Float64Array.from({ length: x.length }, () => {
    // Box–Muller from a Park–Miller sequence.
    seed = (seed * 16807) % 2147483647;
    const u = seed / 2147483647;
    seed = (seed * 16807) % 2147483647;
    const v = seed / 2147483647;
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  });
  const noise = filter(white, butterLowpass1(400));
  const squares = Float64Array.from(x, (v) => v * v);
  const loud = Math.sqrt(percentile(squares, 99));
  const scale = (loud * 0.03) / (std(noise) || 1);
  return Float32Array.from(x, (v, i) => v + noise[i] * scale);
}

/** Single hits per second over 18 dB above the half second around them, the highest, and when each starts. */
export function spikes(x: Float32Array | Float64Array): { rate: number; highest: number; times: number[]; over: number[] } {
  const y = filter(x, butterHighpass(150));
  const slots = Math.floor(y.length / 96);
  const power = new Float64Array(slots);
  const peak = new Float64Array(slots);
  for (let s = 0; s < slots; s++) {
    let sq = 0;
    let top = 0;
    for (let i = s * 96; i < (s + 1) * 96; i++) {
      sq += y[i] * y[i];
      top = Math.max(top, Math.abs(y[i]));
    }
    power[s] = sq / 96;
    peak[s] = top;
  }
  // numpy.convolve(..., ones(250) / 250, 'same'): the mean of slots s - 125 to s + 124, zeros outside.
  const sums = new Float64Array(slots + 1);
  for (let s = 0; s < slots; s++) sums[s + 1] = sums[s] + power[s];
  const times: number[] = [];
  const over: number[] = [];
  let highest = -Infinity;
  let before = 0;
  for (let s = 0; s < slots; s++) {
    const around = Math.sqrt((sums[Math.min(slots, s + 125)] - sums[Math.max(0, s - 125)]) / 250) + 1e-6;
    const o = 20 * Math.log10(peak[s] / around + 1e-9);
    highest = Math.max(highest, o);
    if (o > 18 && before <= 18) {
      times.push((s * 96) / SR);
      over.push(o);
    }
    before = o;
  }
  return { rate: slots ? times.length / (slots / 500) : 0, highest, times, over };
}

export function flatTops(x: Float32Array | Float64Array): number {
  const a = Float64Array.from(x, Math.abs);
  const top = percentile(a, 99.99);
  const peaks: number[] = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i] > 0.7 * top && a[i] >= (i ? a[i - 1] : 0) && a[i] >= (i + 1 < a.length ? a[i + 1] : 0)) peaks.push(i);
  }
  if (!peaks.length) return 0;
  let flat = 0;
  for (const p of peaks.slice(0, 2000)) {
    if (p + 4 >= a.length) continue;
    let all = true;
    for (let i = p; i < p + 4; i++) if (!(a[i] > a[p] * 0.995)) all = false;
    if (all) flat++;
  }
  return flat / Math.min(peaks.length, 2000);
}

/** Wobble and hiss share their 0.1 s frames. */
function wobbleAndHiss(x: Float32Array | Float64Array): { wobble: number; hiss: number } {
  const size = 4800;
  const binHz = SR / size;
  const centroids: number[] = [];
  const flatness: number[] = [];
  framePowers(x, size, (power) => {
    let weighted = 0;
    let total = 0;
    let logs = 0;
    let sum = 0;
    let n = 0;
    for (let k = 0; k <= size / 2; k++) {
      const f = k * binHz;
      if (f > 100 && f < 12000) {
        weighted += power[k] * f;
        total += power[k];
      }
      if (f > 200 && f < 10000) {
        const s = power[k] + 1e-12;
        logs += Math.log(s);
        sum += s;
        n++;
      }
    }
    centroids.push(Math.log2(weighted / (total + 1e-12) + 1));
    flatness.push(Math.exp(logs / n) / (sum / n));
  });
  // Slow drift taken out: a 61-frame mean, the ends padded with their own value.
  const k = 61;
  const half = Math.floor(k / 2);
  const padded = [...Array(half).fill(centroids[0]), ...centroids, ...Array(half).fill(centroids.at(-1))];
  const residual = centroids.map((c, i) => c - mean(padded.slice(i, i + k)));
  const sorted = [...flatness].sort((p, q) => p - q);
  const mid = sorted.length / 2;
  const median = sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { wobble: centroids.length ? std(residual) : NaN, hiss: median };
}

export function ring(x: Float32Array | Float64Array): number {
  const size = 16384;
  const p = new Float64Array(size / 2 + 1);
  const count = framePowers(x, size, (power) => {
    for (let k = 0; k < p.length; k++) p[k] += power[k];
  });
  for (let k = 0; k < p.length; k++) p[k] /= count;
  const binHz = SR / size;
  const band = (lo: number, hi: number) => {
    let s = 0;
    let n = 0;
    for (let k = Math.ceil(lo / binHz); k * binHz < hi && k < p.length; k++) if (k * binHz >= lo) (s += p[k]), n++;
    return s / n;
  };
  let best = -Infinity;
  for (let j = 0; j < Math.log2(5000 / 150) * 24; j++) {
    const c = 150 * 2 ** (j / 24);
    const narrow = band(c * 2 ** (-1 / 48), c * 2 ** (1 / 48));
    const wide = band(c * 2 ** (-1 / 6), c * 2 ** (1 / 6));
    best = Math.max(best, 10 * Math.log10((narrow + 1e-12) / (wide + 1e-12)));
  }
  return best;
}

export function echo(x: Float32Array | Float64Array): number {
  const size = 8192;
  const cep = new Float64Array(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const count = framePowers(x, size, (power) => {
    // The real cepstrum: the inverse transform of the log magnitude, which is real and symmetric.
    for (let k = 0; k <= size / 2; k++) {
      const l = Math.log(Math.sqrt(power[k]) + 1e-9);
      re[k] = l;
      if (k && k < size / 2) re[size - k] = l;
      im[k] = 0;
      if (k && k < size / 2) im[size - k] = 0;
    }
    fft(re, im);
    for (let i = 0; i < size; i++) cep[i] += re[i] / size;
  });
  let best = 0;
  for (let i = Math.floor(0.002 * SR); i < Math.floor(0.04 * SR); i++) best = Math.max(best, Math.abs(cep[i] / count));
  return best;
}

/** Share of energy from 20 to 200 Hz, dB; from Hann frames overlapping by half, close to the critic's one long transform. */
export function lows(x: Float32Array | Float64Array): number {
  const size = 65536;
  const step = size / 2;
  const window = hanning(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const binHz = SR / size;
  let low = 0;
  let all = 0;
  const starts = x.length >= size ? Math.floor((x.length - size) / step) + 1 : 1;
  for (let f = 0; f < starts; f++) {
    for (let i = 0; i < size; i++) {
      const j = f * step + i;
      re[i] = j < x.length ? x[j] * window[i] : 0;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k <= size / 2; k++) {
      const freq = k * binHz;
      const p = re[k] * re[k] + im[k] * im[k];
      if (freq > 20) all += p;
      if (freq > 20 && freq < 200) low += p;
    }
  }
  return 10 * Math.log10(low / (all + 1e-12) + 1e-9);
}

export function swing(x: Float32Array | Float64Array): number {
  const y = filter(x, butterHighpass(100));
  const seconds = Math.floor(y.length / SR);
  const levels = Array.from({ length: seconds }, (_, s) => {
    let sq = 0;
    for (let i = s * SR; i < (s + 1) * SR; i++) sq += y[i] * y[i];
    return 10 * Math.log10(sq / SR + 1e-12);
  });
  return std(levels);
}

/** The critic's measurements of a sound at 48 kHz; calls get the air noise and skip the bed-only checks. */
export function measure(samples: Float32Array, call = false): Measures {
  const x = call ? outdoors(samples) : samples;
  const { wobble, hiss } = wobbleAndHiss(x);
  const out: Measures = { flat: flatTops(x), ring: ring(x), echo: echo(x), lows: lows(x), hiss };
  if (!call) Object.assign(out, { spikes: spikes(x).rate, wobble, swing: swing(x) });
  return out;
}

/** Pass or fail per check against the real recordings' 10th to 90th percentile, as `judge` in critic.py. */
export function judge(values: Measures, ranges: Partial<Record<CheckName, [number, number]>>): Partial<Record<CheckName, CheckResult>> {
  const out: Partial<Record<CheckName, CheckResult>> = {};
  for (const check of CHECKS) {
    const value = values[check];
    const range = ranges[check];
    if (value === undefined || !range || !Number.isFinite(value)) continue;
    const [lo, hi] = range;
    let state: CheckResult['state'] = value < lo - SLACK[check] ? 'low' : value > hi + SLACK[check] ? 'high' : 'ok';
    // Fewer spikes, flat tops or echoes than real recordings is never a fault.
    if ((check === 'spikes' || check === 'flat' || check === 'echo') && state === 'low') state = 'ok';
    out[check] = { value, range, state };
  }
  return out;
}

/** The real recordings' range per check: their 10th to 90th percentile. */
export function rangesOf(all: Measures[]): Partial<Record<CheckName, [number, number]>> {
  const out: Partial<Record<CheckName, [number, number]>> = {};
  for (const check of CHECKS) {
    const values = all.map((m) => m[check]).filter((v): v is number => v !== undefined && Number.isFinite(v));
    if (values.length) out[check] = [percentile(values, 10), percentile(values, 90)];
  }
  return out;
}

// Over time, for the viewer's charts: one value per step of the sound as it is, not trimmed.

export interface Series {
  /** Seconds between values; value i is at (i + 0.5) · step. */
  step: number;
  /** Momentary loudness, 400 ms windows, LUFS. */
  loudness: Float32Array;
  /** The quietest 10 % of 10 ms levels in the second around each step, dB: the bed under the events. */
  floor: Float32Array;
  /** Spectral centroid, 100 Hz to 12 kHz, Hz. */
  brightness: Float32Array;
}

export function series(samples: Float32Array, rate: number, step = 0.1): Series {
  const hop = Math.round(step * rate);
  const count = Math.max(1, Math.floor(samples.length / hop));
  const [shelf, highPass] = kWeighting(rate);
  const k = filter(filter(samples, shelf), highPass);
  const block = Math.round(0.4 * rate);
  const sums = new Float64Array(k.length + 1);
  for (let i = 0; i < k.length; i++) sums[i + 1] = sums[i] + k[i] * k[i];
  const loudness = Float32Array.from({ length: count }, (_, i) => {
    const centre = Math.round((i + 0.5) * hop);
    const a = Math.max(0, centre - block / 2);
    const b = Math.min(k.length, centre + block / 2);
    const p = (sums[b] - sums[a]) / Math.max(1, b - a);
    return p > 0 ? -0.691 + 10 * Math.log10(p) : -120;
  });
  const tiny = Math.round(0.01 * rate);
  const levels = Float64Array.from({ length: Math.floor(samples.length / tiny) }, (_, t) => {
    let sq = 0;
    for (let i = t * tiny; i < (t + 1) * tiny; i++) sq += samples[i] * samples[i];
    return Math.max(-120, 10 * Math.log10(sq / tiny + 1e-12));
  });
  const floor = Float32Array.from({ length: count }, (_, i) => {
    const centre = Math.round(((i + 0.5) * hop) / tiny);
    const around = levels.subarray(Math.max(0, centre - 50), Math.min(levels.length, centre + 50));
    return around.length ? percentile(around, 10) : -120;
  });
  const size = 4096;
  const window = hanning(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const binHz = rate / size;
  const brightness = Float32Array.from({ length: count }, (_, i) => {
    const start = Math.round((i + 0.5) * hop) - size / 2;
    for (let j = 0; j < size; j++) {
      const s = start + j;
      re[j] = s >= 0 && s < samples.length ? samples[s] * window[j] : 0;
      im[j] = 0;
    }
    fft(re, im);
    let weighted = 0;
    let total = 0;
    for (let b = 1; b <= size / 2; b++) {
      const f = b * binHz;
      if (f <= 100 || f >= 12000) continue;
      const p = re[b] * re[b] + im[b] * im[b];
      weighted += p * f;
      total += p;
    }
    return total > 1e-14 ? weighted / total : NaN;
  });
  return { step: hop / rate, loudness, floor, brightness };
}

/** Everything the viewer shows about a sound: the checks, its spikes and its measurements over time. */
export interface Analysis {
  measures: Measures;
  spikes: { rate: number; highest: number; times: number[]; over: number[] };
  series: Series | null;
}

/** `checked` is the sound at 48 kHz for the checks; `samples` at its own rate for the series. */
export function analyse(checked: Float32Array, call: boolean, samples: Float32Array | null, rate: number): Analysis {
  const x = prepare(checked);
  const found = spikes(checked);
  return { measures: measure(x, call), spikes: found, series: samples ? series(samples, rate) : null };
}
