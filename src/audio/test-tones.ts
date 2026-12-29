// Generated stand-ins for recordings, used while `files` in the manifest is empty.
// Sample generation is pure (plain Float32Arrays) so it can be tested without Web Audio.

import type { BedStub, CallStub } from '../data/sounds';
import type { Rng } from './scheduler';

export const STUB_BED_SECONDS = 20;
export const STUB_CLIPS_PER_SPECIES = 4;

/** Small deterministic generator so stand-ins sound the same on every load. */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Makes a buffer loop seamlessly: `data` must be `length + fade` samples long.
 * The extra tail is crossfaded into the start, and the result is `length` samples.
 */
export function crossfadeLoop(data: Float32Array, length: number): Float32Array {
  const fade = data.length - length;
  const out = data.slice(0, length);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    // Equal-power crossfade suits uncorrelated noise.
    out[i] = data[i] * Math.sin((k * Math.PI) / 2) + data[length + i] * Math.cos((k * Math.PI) / 2);
  }
  return out;
}

function noise(colour: BedStub['colour'], n: number, rng: Rng): Float32Array {
  const out = new Float32Array(n);
  if (colour === 'brown') {
    let v = 0;
    for (let i = 0; i < n; i++) {
      v = (v + 0.02 * (rng() * 2 - 1)) / 1.02;
      out[i] = v * 3.5;
    }
  } else {
    // Paul Kellet's economy pink noise filter.
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) {
      const w = rng() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      out[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11;
    }
  }
  return out;
}

/** Stereo bed: noise with a slow swell that completes whole cycles, so the loop is seamless. */
export function bedSamples(id: string, stub: BedStub, sampleRate: number): Float32Array[] {
  const length = STUB_BED_SECONDS * sampleRate;
  const fade = Math.floor(0.5 * sampleRate);
  const rng = seededRng(hash(id));
  const cycles = 2;
  return [0, 1].map((ch) => {
    const raw = noise(stub.colour, length + fade, rng);
    const phase = ch * 0.7;
    for (let i = 0; i < raw.length; i++) {
      const swell = Math.sin((2 * Math.PI * cycles * i) / length + phase);
      raw[i] *= 1 - stub.swell * 0.5 * (1 + swell);
    }
    return crossfadeLoop(raw, length);
  });
}

/** Mono call clips, a few per species, each a little different. */
export function callClips(id: string, stub: CallStub, sampleRate: number): Float32Array[] {
  return Array.from({ length: STUB_CLIPS_PER_SPECIES }, (_, clip) => {
    const rng = seededRng(hash(`${id}:${clip}`));
    return stub.kind === 'chirp' ? chirp(stub.baseFreq, rng, sampleRate) : croak(stub.baseFreq, rng, sampleRate);
  });
}

function chirp(baseFreq: number, rng: Rng, sr: number): Float32Array {
  const notes = 1 + Math.floor(rng() * 4);
  const noteLength = 0.06 + rng() * 0.06;
  const spacing = noteLength + 0.03 + rng() * 0.05;
  const sweep = 1.1 + rng() * 0.4;
  const out = new Float32Array(Math.ceil((notes * spacing + 0.05) * sr));
  for (let n = 0; n < notes; n++) {
    const f0 = baseFreq * (0.85 + rng() * 0.3);
    const start = Math.floor(n * spacing * sr);
    const len = Math.floor(noteLength * sr);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const k = i / len;
      phase += (2 * Math.PI * f0 * sweep ** k) / sr;
      const env = Math.sin(Math.PI * k) ** 2;
      out[start + i] += 0.5 * env * Math.sin(phase);
    }
  }
  return out;
}

function croak(baseFreq: number, rng: Rng, sr: number): Float32Array {
  const pulses = 2 + Math.floor(rng() * 3);
  const pulseLength = 0.07 + rng() * 0.04;
  const spacing = pulseLength + 0.04;
  const f = baseFreq * (0.9 + rng() * 0.2);
  const out = new Float32Array(Math.ceil((pulses * spacing + 0.05) * sr));
  for (let p = 0; p < pulses; p++) {
    const start = Math.floor(p * spacing * sr);
    const len = Math.floor(pulseLength * sr);
    for (let i = 0; i < len; i++) {
      const k = i / len;
      const t = i / sr;
      const env = Math.sin(Math.PI * k) ** 1.5;
      // A few odd harmonics for a buzzy, frog-like tone.
      const tone = Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(6 * Math.PI * f * t) + 0.2 * Math.sin(10 * Math.PI * f * t);
      out[start + i] += 0.35 * env * tone;
    }
  }
  return out;
}

/** Copies channel data into an AudioBuffer. */
export function toBuffer(ctx: BaseAudioContext, channels: Float32Array[]): AudioBuffer {
  const buffer = ctx.createBuffer(channels.length, channels[0].length, ctx.sampleRate);
  channels.forEach((data, ch) => buffer.copyToChannel(data as Float32Array<ArrayBuffer>, ch));
  return buffer;
}
