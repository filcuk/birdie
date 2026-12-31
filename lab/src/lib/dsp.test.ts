import { describe, expect, it } from 'vitest';
import {
  bandFilters,
  columns,
  db,
  fft,
  formatHz,
  formatTime,
  frequencyAt,
  frequencyTicks,
  heightOf,
  kWeighting,
  levelAt,
  loudness,
  matchGains,
  octaveBands,
  averageSpectrum,
  rowFrequencies,
  smoothSpectrum,
  levelTop,
  MIN_DB,
  MIN_SPAN,
  mono,
  paint,
  pan,
  ramp,
  spectrogram,
  summary,
  timeTicks,
  within,
  zoom,
} from './dsp';

const RATE = 48000;

function sine(frequency: number, amplitude: number, seconds: number) {
  return Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / RATE));
}

describe('levels and the waveform', () => {
  it('reads decibels with a floor', () => {
    expect(db(1)).toBe(0);
    expect(db(0.5)).toBeCloseTo(-6.02, 2);
    expect(db(0)).toBe(MIN_DB);
  });

  it('mixes channels to one', () => {
    expect([...mono([Float32Array.of(1, 0), Float32Array.of(0, 1)])]).toEqual([0.5, 0.5]);
  });

  it('finds the lowest, highest and RMS sample of each column', () => {
    const samples = Float32Array.of(0.5, -0.5, 0.5, -0.5, 0, 0, 1, 0);
    const col = columns(samples, 0, 8, 2);
    expect([col[0], col[1], col[2]]).toEqual([-0.5, 0.5, 0.5]);
    expect([col[3], col[4]]).toEqual([0, 1]);
    expect(col[5]).toBeCloseTo(0.5);
  });

  it('gives each column at least one sample when zoomed in past them, and nothing beyond the end', () => {
    const col = columns(Float32Array.of(0.25, 0.75), 0.5, 3, 4);
    expect(col[1]).toBe(0.25);
    expect(col[3 * 3 + 1]).toBe(0);
  });

  it('summarises the peak and its moment', () => {
    const samples = new Float32Array(RATE);
    samples[RATE / 2] = -0.8;
    const s = summary(samples, RATE);
    expect(s.seconds).toBe(1);
    expect(s.peak).toBeCloseTo(0.8);
    expect(s.peakAt).toBe(0.5);
  });
});

describe('spectrogram', () => {
  it('puts a sine in its FFT bin', () => {
    const n = 64;
    const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / n));
    const im = new Float64Array(n);
    fft(re, im);
    const magnitude = Array.from(re, (r, k) => Math.hypot(r, im[k]));
    expect(magnitude[5]).toBeCloseTo(n / 2, 6);
    expect(magnitude[6]).toBeCloseTo(0, 6);
  });

  it('maps heights to frequencies and back on both scales', () => {
    for (const scale of ['log', 'linear'] as const) {
      const fMin = scale === 'log' ? 20 : 0;
      expect(frequencyAt(heightOf(1000, scale, fMin, 24000), scale, fMin, 24000)).toBeCloseTo(1000, 6);
      expect(frequencyAt(1, scale, fMin, 24000)).toBeCloseTo(24000, 6);
    }
    expect(heightOf(20, 'log', 20, 20480)).toBe(0);
    expect(heightOf(640, 'log', 20, 20480)).toBeCloseTo(0.5, 6);
  });

  it('reads a sine within a few dB of its level, and quiet elsewhere', () => {
    const spec = spectrogram(sine(1000, 0.5, 1), RATE, 'log');
    const at = heightOf(1000, 'log', spec.fMin, spec.fMax);
    // Rows average the bins they span, and a tone between bins loses a little more.
    expect(levelAt(spec, 0.5, at)).toBeGreaterThan(-6 - 4.5);
    expect(levelAt(spec, 0.5, at)).toBeLessThan(-6 + 1);
    expect(levelAt(spec, 0.5, heightOf(8000, 'log', spec.fMin, spec.fMax))).toBeLessThan(-80);
    expect(spec.top).toBeLessThan(-5);
    expect(levelTop(spec)).toBe(0);
  });

  it('frames the whole sound, with fewer frames for long sounds', () => {
    const short = spectrogram(new Float32Array(RATE), RATE, 'linear');
    expect(short.frames * short.hop).toBeGreaterThanOrEqual(1);
    expect(short.data.length).toBe(short.frames * short.rows);
    const long = spectrogram(new Float32Array(RATE * 10), RATE, 'linear', { size: 256, rows: 16, fMin: 20, maxFrames: 100 });
    expect(long.frames).toBeLessThanOrEqual(100);
    expect(long.frames * long.hop).toBeGreaterThanOrEqual(10);
  });

  it('reads noise at the same level low and high on the octave scale', () => {
    let seed = 1;
    const noise = Float32Array.from({ length: RATE * 2 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.2);
    const spec = spectrogram(noise, RATE, 'log');
    const mean = (fraction: number) => {
      let sum = 0;
      for (let f = 0; f < spec.frames; f++) sum += levelAt(spec, f * spec.hop, fraction);
      return sum / spec.frames;
    };
    expect(Math.abs(mean(heightOf(300, 'log', 20, 24000)) - mean(heightOf(10000, 'log', 20, 24000)))).toBeLessThan(3);
  });

  it('paints quiet to loud along the ramp, lowest row at the bottom', () => {
    const lut = ramp(['#ffffff', '#000000']);
    expect([...lut.slice(0, 4)]).toEqual([255, 255, 255, 255]);
    expect([...lut.slice(255 * 4, 256 * 4)]).toEqual([0, 0, 0, 255]);
    const spec = { frames: 1, rows: 2, hop: 1, scale: 'log' as const, fMin: 20, fMax: 24000, data: Float32Array.of(0, -100), top: 0 };
    const pixels = paint(spec, lut, -100, 0);
    expect(pixels[0]).toBe(255);
    expect(pixels[4]).toBe(0);
  });
});

describe('listening bands', () => {
  it('lets everything through, or one band at 24 dB an octave', () => {
    expect(bandFilters('all')).toEqual([]);
    expect(bandFilters('lows').map((f) => [f.type, f.frequency])).toEqual([
      ['lowpass', 200],
      ['lowpass', 200],
    ]);
    expect(bandFilters('mids').map((f) => f.type)).toEqual(['highpass', 'highpass', 'lowpass', 'lowpass']);
    expect(bandFilters('highs').every((f) => f.type === 'highpass' && f.frequency === 2000)).toBe(true);
  });
});

describe('the visible stretch', () => {
  it('zooms round an anchor and stays inside the sound', () => {
    const zoomed = zoom({ start: 0, end: 40 }, 0.5, 10, 40);
    expect(zoomed).toEqual({ start: 5, end: 25 });
    expect(zoom({ start: 0, end: 40 }, 4, 10, 40)).toEqual({ start: 0, end: 40 });
    const tight = zoom({ start: 10, end: 10.03 }, 0.1, 10, 40);
    expect(tight.end - tight.start).toBeCloseTo(MIN_SPAN);
  });

  it('pans without leaving the sound', () => {
    expect(pan({ start: 30, end: 38 }, 5, 40)).toEqual({ start: 32, end: 40 });
    expect(pan({ start: 2, end: 10 }, -5, 40)).toEqual({ start: 0, end: 8 });
    expect(within({ start: -1, end: 50 }, 40)).toEqual({ start: 0, end: 40 });
  });

  it('labels time at readable steps', () => {
    const whole = timeTicks({ start: 0, end: 40 }, 800);
    expect(whole.ticks).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40]);
    expect(whole.decimals).toBe(0);
    const close = timeTicks({ start: 1.23, end: 1.31 }, 800);
    expect(close.ticks[0]).toBe(1.23);
    expect(close.decimals).toBe(2);
  });

  it('labels frequencies without crowding', () => {
    const ticks = frequencyTicks('log', 20, 24000, 260);
    expect(ticks).toContain(1000);
    expect(ticks.at(-1)).toBe(20000);
    expect(frequencyTicks('log', 20, 24000, 60).length).toBeLessThan(ticks.length);
  });

  it('formats times and frequencies', () => {
    expect(formatTime(12.345)).toBe('12.35 s');
    expect(formatTime(65.25, 1)).toBe('1:05.3');
    expect(formatTime(65, 0)).toBe('1:05');
    expect(formatHz(250)).toBe('250 Hz');
    expect(formatHz(1500)).toBe('1.5 kHz');
    expect(formatHz(12000)).toBe('12 kHz');
  });
});

describe('loudness', () => {
  it('has the standard K-weighting at 48 kHz', () => {
    const [shelf, highPass] = kWeighting(48000);
    expect(shelf.b.map((v) => v.toFixed(8))).toEqual(['1.53512486', '-2.69169619', '1.19839281']);
    expect(shelf.a.map((v) => v.toFixed(8))).toEqual(['-1.69065929', '0.73248077']);
    expect(highPass.a.map((v) => v.toFixed(8))).toEqual(['-1.99004745', '0.99007225']);
  });

  it('reads a full-scale 997 Hz sine at -3.01 LUFS, 20 dB quieter at -23', () => {
    expect(loudness([sine(997, 1, 5)], RATE)).toBeCloseTo(-3.01, 1);
    expect(loudness([sine(997, 0.1, 5)], RATE)).toBeCloseTo(-23.01, 1);
    expect(loudness([sine(997, 0.1, 5), sine(997, 0.1, 5)], RATE)).toBeCloseTo(-20, 1);
  });

  it('leaves out the silence round a sound, all but its edges, and calls silence silent', () => {
    const padded = new Float32Array(RATE * 10);
    padded.set(sine(997, 0.1, 5), RATE * 2);
    expect(loudness([padded], RATE)).toBeCloseTo(-23, 0);
    expect(loudness([new Float32Array(RATE)], RATE)).toBeNull();
  });

  it('turns quiet sounds up to the loudest one, as far as their peaks allow', () => {
    expect(matchGains([-20, -45, null], [-3, -30, 0])).toEqual([0, 25, 0]);
    // The second can only rise by 4 dB, so the first comes down to meet it.
    expect(matchGains([-20, -26], [-3, -5])).toEqual([-2, 4]);
    // No room at all: everything comes down to it.
    expect(matchGains([-20, -26, null, -23], [0, 0, 0, 0])).toEqual([-6, 0, 0, -3]);
    expect(matchGains([null], [0])).toEqual([0]);
  });
});

describe('long-term spectrum', () => {
  it('averages power over a stretch, finding a tone where it plays', () => {
    const tone = new Float32Array(RATE * 2);
    tone.set(sine(1000, 0.5, 1), RATE);
    const spec = spectrogram(tone, RATE, 'log');
    const freqs = rowFrequencies(spec);
    const row = freqs.findIndex((f) => f >= 1000);
    const late = averageSpectrum(spec, 1, 2);
    const early = averageSpectrum(spec, 0, 0.9);
    expect(late[row]).toBeGreaterThan(-12);
    expect(early[row]).toBeLessThan(-80);
    const whole = averageSpectrum(spec);
    expect(whole[row]).toBeCloseTo(late[row] - 3, 0);
  });

  it('smooths without moving the level of a flat spectrum, and reads octave bands', () => {
    const spec = spectrogram(new Float32Array(1024), RATE, 'log');
    const freqs = rowFrequencies(spec);
    const flat = new Float32Array(spec.rows).fill(-40);
    expect([...smoothSpectrum(flat, freqs)].every((v) => Math.abs(v + 40) < 1e-4)).toBe(true);
    const bands = octaveBands(flat, freqs);
    expect(bands.every((v) => v !== null && Math.abs(v + 40) < 1e-4)).toBe(true);
    expect(octaveBands(flat, freqs.map((f) => f / 4)).at(-1)).toBeNull();
  });
});
