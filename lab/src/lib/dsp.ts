// Signal maths for the viewer: waveform columns, the spectrogram, listening bands, the visible
// stretch of time and the axes. Pure, so it can be tested.

export const MIN_DB = -120;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Decibels of an amplitude, where 1 is full scale. */
export const db = (amplitude: number) => (amplitude > 0 ? Math.max(MIN_DB, 20 * Math.log10(amplitude)) : MIN_DB);

/** One channel, the average of all of them. */
export function mono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const out = new Float32Array(channels[0].length);
  for (const channel of channels) for (let i = 0; i < out.length; i++) out[i] += channel[i] / channels.length;
  return out;
}

/** Lowest, highest and RMS sample of each of `count` equal slices of samples [from, to): min, max, rms, min, … */
export function columns(samples: Float32Array, from: number, to: number, count: number): Float32Array {
  const out = new Float32Array(count * 3);
  const span = (to - from) / count;
  for (let c = 0; c < count; c++) {
    const a = clamp(Math.floor(from + c * span), 0, samples.length);
    const b = clamp(Math.max(Math.floor(from + (c + 1) * span), a + 1), 0, samples.length);
    if (a >= b) continue;
    let lo = Infinity;
    let hi = -Infinity;
    let sq = 0;
    for (let i = a; i < b; i++) {
      const v = samples[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
      sq += v * v;
    }
    out[c * 3] = lo;
    out[c * 3 + 1] = hi;
    out[c * 3 + 2] = Math.sqrt(sq / (b - a));
  }
  return out;
}

export interface Summary {
  seconds: number;
  peak: number;
  /** When the peak is. */
  peakAt: number;
  rms: number;
}

export function summary(samples: Float32Array, sampleRate: number): Summary {
  let peak = 0;
  let at = 0;
  let sq = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i]);
    if (v > peak) [peak, at] = [v, i];
    sq += v * v;
  }
  return { seconds: samples.length / sampleRate, peak, peakAt: at / sampleRate, rms: Math.sqrt(sq / Math.max(1, samples.length)) };
}

// Spectrogram

const twiddles = new Map<number, { cos: Float64Array; sin: Float64Array }>();

/** In-place radix-2 FFT; the length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  let table = twiddles.get(n);
  if (!table) {
    table = { cos: new Float64Array(n / 2), sin: new Float64Array(n / 2) };
    for (let k = 0; k < n / 2; k++) {
      table.cos[k] = Math.cos((-2 * Math.PI * k) / n);
      table.sin[k] = Math.sin((-2 * Math.PI * k) / n);
    }
    twiddles.set(n, table);
  }
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const wr = table.cos[k * step];
        const wi = table.sin[k * step];
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

export type FreqScale = 'log' | 'linear';

/** How the waveform is drawn: amplitude, or decibels down to -60 so quiet noise shows. */
export type WaveScale = 'linear' | 'db';

export const SPECTRUM = { size: 4096, rows: 320, fMin: 20, maxFrames: 4000 };

/** The frequency at a height on the spectrogram, 0 at the bottom and 1 at the top. */
export function frequencyAt(fraction: number, scale: FreqScale, fMin: number, fMax: number) {
  return scale === 'log' ? fMin * (fMax / fMin) ** fraction : fraction * fMax;
}

/** Where a frequency sits on the spectrogram, 0 at the bottom and 1 at the top. */
export function heightOf(frequency: number, scale: FreqScale, fMin: number, fMax: number) {
  const f = clamp(frequency, scale === 'log' ? fMin : 0, fMax);
  return scale === 'log' ? Math.log(f / fMin) / Math.log(fMax / fMin) : f / fMax;
}

export interface Spectrogram {
  frames: number;
  rows: number;
  /** Seconds per frame. */
  hop: number;
  scale: FreqScale;
  fMin: number;
  fMax: number;
  /** Level in dB of each row of each frame, frame after frame, the lowest row first. A full-scale sine reads 0 dB. */
  data: Float32Array;
  /** The loudest level anywhere. */
  top: number;
}

/**
 * Short-time spectrum with a Hann window. Frame f covers samples [f·hop, (f+1)·hop), centred.
 * Each row is the mean power of the FFT bins it spans, so noise reads the same height at any row.
 */
export function spectrogram(samples: Float32Array, sampleRate: number, scale: FreqScale, options = SPECTRUM): Spectrogram {
  const { size, rows, fMin, maxFrames } = options;
  const fMax = sampleRate / 2;
  const hopSamples = Math.max(size / 4, Math.ceil(samples.length / maxFrames));
  const frames = Math.max(1, Math.ceil(samples.length / hopSamples));
  const window = new Float64Array(size);
  let sum = 0;
  for (let i = 0; i < size; i++) sum += window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  // A sine of amplitude A peaks at A·sum/2 in its bin.
  const norm = (2 / sum) ** 2;
  const binHz = sampleRate / size;
  const edges = Array.from({ length: rows + 1 }, (_, r) => frequencyAt(r / rows, scale, scale === 'log' ? fMin : 0, fMax) / binHz);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const power = new Float64Array(size / 2 + 1);
  const data = new Float32Array(frames * rows);
  let top = MIN_DB;
  for (let f = 0; f < frames; f++) {
    const start = f * hopSamples + Math.floor(hopSamples / 2) - size / 2;
    for (let i = 0; i < size; i++) {
      const j = start + i;
      re[i] = j >= 0 && j < samples.length ? samples[j] * window[i] : 0;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k <= size / 2; k++) power[k] = (re[k] * re[k] + im[k] * im[k]) * norm;
    for (let r = 0; r < rows; r++) {
      const lo = edges[r];
      const hi = edges[r + 1];
      let p: number;
      if (hi - lo < 1) {
        // Narrower than a bin: read between the two nearest.
        const c = clamp((lo + hi) / 2, 0, size / 2);
        const k = Math.min(Math.floor(c), size / 2 - 1);
        p = power[k] + (power[k + 1] - power[k]) * (c - k);
      } else {
        const a = Math.round(lo);
        const b = Math.min(Math.max(Math.round(hi), a + 1), size / 2 + 1);
        p = 0;
        for (let k = a; k < b; k++) p += power[k];
        p /= b - a;
      }
      const level = p > 0 ? Math.max(MIN_DB, 10 * Math.log10(p)) : MIN_DB;
      data[f * rows + r] = level;
      if (level > top) top = level;
    }
  }
  return { frames, rows, hop: hopSamples / sampleRate, scale, fMin: scale === 'log' ? fMin : 0, fMax, data, top };
}

/** The level at a time and height on a spectrogram. */
export function levelAt(spec: Spectrogram, seconds: number, fraction: number) {
  const f = clamp(Math.floor(seconds / spec.hop), 0, spec.frames - 1);
  const r = clamp(Math.floor(fraction * spec.rows), 0, spec.rows - 1);
  return spec.data[f * spec.rows + r];
}

// Colour

export function rgb(hex: string): [number, number, number] {
  const v = parseInt(hex.replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** 256 colours, RGBA, through evenly spaced stops: quiet to loud. */
export function ramp(stops: string[]): Uint8ClampedArray<ArrayBuffer> {
  const lut = new Uint8ClampedArray(256 * 4);
  const colours = stops.map(rgb);
  for (let i = 0; i < 256; i++) {
    const x = (i / 255) * (colours.length - 1);
    const k = Math.min(Math.floor(x), colours.length - 2);
    const t = x - k;
    for (let c = 0; c < 3; c++) lut[i * 4 + c] = Math.round(colours[k][c] + (colours[k + 1][c] - colours[k][c]) * t);
    lut[i * 4 + 3] = 255;
  }
  return lut;
}

/** The spectrogram as pixels, one column per frame and the lowest row at the bottom; levels from `floor` to `top` span the ramp. */
export function paint(spec: Spectrogram, lut: Uint8ClampedArray, floor: number, top: number): Uint8ClampedArray<ArrayBuffer> {
  const { frames, rows, data } = spec;
  const pixels = new Uint8ClampedArray(frames * rows * 4);
  const scale = 255 / Math.max(1, top - floor);
  for (let f = 0; f < frames; f++) {
    for (let r = 0; r < rows; r++) {
      const i = clamp(Math.round((data[f * rows + r] - floor) * scale), 0, 255) * 4;
      const o = ((rows - 1 - r) * frames + f) * 4;
      pixels[o] = lut[i];
      pixels[o + 1] = lut[i + 1];
      pixels[o + 2] = lut[i + 2];
      pixels[o + 3] = 255;
    }
  }
  return pixels;
}

// Listening bands

export type Band = 'all' | 'lows' | 'mids' | 'highs';

/** Lows end where the critic's lows check does. */
export const BANDS: Record<Band, { label: string; from?: number; to?: number }> = {
  all: { label: 'Everything' },
  lows: { label: 'Lows', to: 200 },
  mids: { label: 'Mids', from: 200, to: 2000 },
  highs: { label: 'Highs', from: 2000 },
};

/** Filters that let one band through: two Butterworth stages per edge, 24 dB an octave. */
export function bandFilters(band: Band): { type: 'highpass' | 'lowpass'; frequency: number; Q: number }[] {
  const { from, to } = BANDS[band];
  const stage = (type: 'highpass' | 'lowpass', frequency: number) => [1, 2].map(() => ({ type, frequency, Q: Math.SQRT1_2 }));
  return [...(from ? stage('highpass', from) : []), ...(to ? stage('lowpass', to) : [])];
}

// The visible stretch of time

export interface Span {
  start: number;
  end: number;
}

export const MIN_SPAN = 0.02;

/** Moves a span to lie within [0, duration], keeping its length where it can. */
export function within(span: Span, duration: number): Span {
  const length = Math.min(span.end - span.start, duration);
  const start = clamp(span.start, 0, duration - length);
  return { start, end: start + length };
}

/** Zooms by a factor (below 1 zooms in), keeping `anchor` at the same place on screen. */
export function zoom(span: Span, factor: number, anchor: number, duration: number): Span {
  const length = clamp((span.end - span.start) * factor, Math.min(MIN_SPAN, duration), duration);
  const ratio = (anchor - span.start) / (span.end - span.start);
  const start = anchor - ratio * length;
  return within({ start, end: start + length }, duration);
}

export const pan = (span: Span, seconds: number, duration: number) => within({ start: span.start + seconds, end: span.end + seconds }, duration);

export const timeAt = (span: Span, x: number, width: number) => span.start + (x / width) * (span.end - span.start);

export const xOf = (span: Span, seconds: number, width: number) => ((seconds - span.start) / (span.end - span.start)) * width;

const STEPS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

/** Times to label along a span at least `gap` pixels apart, and how many decimals they need. */
export function timeTicks(span: Span, width: number, gap = 80): { ticks: number[]; decimals: number } {
  const length = span.end - span.start;
  const step = STEPS.find((s) => (s / length) * width >= gap) ?? STEPS.at(-1)!;
  const ticks: number[] = [];
  for (let t = Math.ceil(span.start / step - 1e-9) * step; t <= span.end + 1e-9; t += step) ticks.push(Number(t.toFixed(3)));
  return { ticks, decimals: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
}

const FREQUENCIES = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

/** Frequencies to label on the spectrogram, at least `gap` pixels apart. */
export function frequencyTicks(scale: FreqScale, fMin: number, fMax: number, height: number, gap = 22): number[] {
  const candidates = scale === 'log' ? FREQUENCIES : Array.from({ length: Math.floor(fMax / 1000) }, (_, i) => (i + 1) * 1000);
  const out: number[] = [];
  for (const f of candidates) {
    if (f < fMin || f > fMax) continue;
    const y = heightOf(f, scale, fMin, fMax) * height;
    if (!out.length || y - heightOf(out.at(-1)!, scale, fMin, fMax) * height >= gap) out.push(f);
  }
  return out;
}

export const formatHz = (f: number) => (f >= 1000 ? `${Number((f / 1000).toFixed(f >= 10000 ? 0 : 1))} kHz` : `${Math.round(f)} Hz`);

/** 12.34 s, or 1:05.2 past a minute. */
export function formatTime(seconds: number, decimals = 2): string {
  if (seconds < 60) return `${seconds.toFixed(decimals)} s`;
  const m = Math.floor(seconds / 60);
  const s = (seconds - m * 60).toFixed(decimals).padStart(decimals ? decimals + 3 : 2, '0');
  return `${m}:${s}`;
}

/** −12.3 dB, with a real minus sign. */
export const formatDb = (level: number, decimals = 1) => (level <= MIN_DB ? 'silent' : `${level.toFixed(decimals).replace('-', '\u2212')} dB`);

/** The top of the spectrogram's colour scale: its loudest level, rounded up to 10 dB. */
export const levelTop = (spec: Spectrogram) => Math.ceil(spec.top / 10) * 10 || 0;

// Loudness, ITU-R BS.1770

type Biquad = { b: [number, number, number]; a: [number, number] };

/** The two K-weighting stages (a high shelf for the head, a high-pass) at any sample rate. */
export function kWeighting(rate: number): [Biquad, Biquad] {
  let K = Math.tan((Math.PI * 1681.974450955533) / rate);
  const Vh = 10 ** (3.999843853973347 / 20);
  const Vb = Vh ** 0.4996667741545416;
  let Q = 0.7071752369554196;
  let a0 = 1 + K / Q + K * K;
  const shelf: Biquad = {
    b: [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0],
    a: [(2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0],
  };
  K = Math.tan((Math.PI * 38.13547087602444) / rate);
  Q = 0.5003270373238773;
  a0 = 1 + K / Q + K * K;
  const highPass: Biquad = { b: [1, -2, 1], a: [(2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  return [shelf, highPass];
}

function filter(x: Float32Array, { b, a }: Biquad): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
    [x2, x1, y2, y1] = [x1, x[i], y1, v];
    y[i] = v;
  }
  return y;
}

/** Integrated loudness in LUFS, gated as in BS.1770-4; null when it is all silence. */
export function loudness(channels: Float32Array[], rate: number): number | null {
  const [shelf, highPass] = kWeighting(rate);
  const weighted = channels.map((c) => filter(filter(c, shelf), highPass));
  const length = channels[0].length;
  const block = Math.min(length, Math.round(0.4 * rate));
  const step = Math.max(1, Math.round(0.1 * rate));
  if (!block) return null;
  const powers: number[] = [];
  for (let start = 0; start + block <= length; start += step) {
    let sum = 0;
    for (const w of weighted) for (let i = start; i < start + block; i++) sum += w[i] * w[i];
    powers.push(sum / block);
  }
  const lufs = (p: number) => -0.691 + 10 * Math.log10(p);
  const mean = (ps: number[]) => ps.reduce((s, p) => s + p, 0) / ps.length;
  const loud = powers.filter((p) => p > 0 && lufs(p) > -70);
  if (!loud.length) return null;
  const gate = lufs(mean(loud)) - 10;
  return lufs(mean(loud.filter((p) => lufs(p) > gate)));
}

// Long-term spectrum, from a spectrogram on the octave scale

/** The centre frequency of each row. */
export const rowFrequencies = (spec: Spectrogram) => Float32Array.from({ length: spec.rows }, (_, r) => frequencyAt((r + 0.5) / spec.rows, spec.scale, spec.fMin, spec.fMax));

/** Mean power of each row over the frames between two moments, in dB. */
export function averageSpectrum(spec: Spectrogram, from = 0, to = Infinity): Float32Array {
  const first = clamp(Math.floor(from / spec.hop), 0, spec.frames - 1);
  const last = clamp(Math.ceil(to / spec.hop), first + 1, spec.frames);
  const out = new Float32Array(spec.rows);
  for (let r = 0; r < spec.rows; r++) {
    let sum = 0;
    for (let f = first; f < last; f++) sum += 10 ** (spec.data[f * spec.rows + r] / 10);
    const p = sum / (last - first);
    out[r] = p > 0 ? Math.max(MIN_DB, 10 * Math.log10(p)) : MIN_DB;
  }
  return out;
}

/** Averages power over a window `octaves` wide round each row, so the lines read as shapes. */
export function smoothSpectrum(levels: Float32Array, freqs: Float32Array, octaves = 1 / 6): Float32Array {
  const out = new Float32Array(levels.length);
  const half = 2 ** (octaves / 2);
  for (let r = 0; r < levels.length; r++) {
    let sum = 0;
    let n = 0;
    for (let k = r; k >= 0 && freqs[k] >= freqs[r] / half; k--) (sum += 10 ** (levels[k] / 10)), n++;
    for (let k = r + 1; k < levels.length && freqs[k] <= freqs[r] * half; k++) (sum += 10 ** (levels[k] / 10)), n++;
    out[r] = Math.max(MIN_DB, 10 * Math.log10(sum / n));
  }
  return out;
}

export const OCTAVES = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

/** The level of each octave band, its rows' power averaged; null for a band beyond the sound's range. */
export function octaveBands(levels: Float32Array, freqs: Float32Array): (number | null)[] {
  return OCTAVES.map((centre) => {
    let sum = 0;
    let n = 0;
    for (let r = 0; r < levels.length; r++) {
      if (freqs[r] >= centre / Math.SQRT2 && freqs[r] < centre * Math.SQRT2) (sum += 10 ** (levels[r] / 10)), n++;
    }
    return n ? Math.max(MIN_DB, 10 * Math.log10(sum / n)) : null;
  });
}

/** Matching leaves this much room above the highest peak, dB. */
const MATCH_ROOM = 1;

/**
 * Gains that make every sound equally loud: as loud as the loudest one, or as far as the peaks (dB, one per
 * sound) let the quiet ones be turned up. A faint recording would otherwise pull all the others down to where
 * little can be heard. 0 for sounds of unknown loudness.
 */
export function matchGains(levels: (number | null)[], peaks: number[]): number[] {
  const limits = levels.flatMap((l, i) => (l === null ? [] : [l + Math.max(0, -MATCH_ROOM - peaks[i])]));
  const loudest = Math.max(...levels.filter((l) => l !== null));
  const target = Math.min(loudest, ...limits);
  return levels.map((l) => (l === null ? 0 : target - l));
}

/**
 * How far a call stands above the noise around it: the level of its loud moments (the 95th
 * percentile of 20 ms frames) and of the background (the 10th), in dB. A small gap means the
 * clip carries a lot of background: wind, traffic or hiss.
 */
export function background(samples: Float32Array, rate: number): { call: number; floor: number; gap: number } {
  const size = Math.max(1, Math.round(rate * 0.02));
  const levels: number[] = [];
  for (let i = 0; i + size <= samples.length; i += size) {
    let sum = 0;
    for (let j = i; j < i + size; j++) sum += samples[j] * samples[j];
    levels.push(db(Math.sqrt(sum / size)));
  }
  if (!levels.length) return { call: -Infinity, floor: -Infinity, gap: 0 };
  levels.sort((a, b) => a - b);
  const at = (p: number) => levels[Math.min(levels.length - 1, Math.floor(p * levels.length))];
  const call = at(0.95);
  const floor = at(0.1);
  return { call, floor, gap: call - floor };
}
