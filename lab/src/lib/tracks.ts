// Sounds decoded for the viewer, and their spectrograms, kept while they are likely to be used again.

import { loudness, mono, summary, type FreqScale, type Spectrogram, type Summary } from './dsp';
import type { SpectrumRequest } from './spectrum.worker';

export interface Track {
  url: string;
  buffer: AudioBuffer;
  /** All channels as one. */
  samples: Float32Array;
  sampleRate: number;
  duration: number;
  summary: Summary;
  /** Integrated loudness, LUFS; null for silence. */
  loudness: number | null;
}

let context: AudioContext | null = null;

/** The lab's one audio context, for decoding and playing. */
export const audioContext = () => (context ??= new AudioContext());

const KEEP = 8;
const tracks = new Map<string, Promise<Track>>();

async function decode(url: string): Promise<Track> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load ${url}`);
  const buffer = await audioContext().decodeAudioData(await res.arrayBuffer());
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const samples = mono(channels);
  return {
    url,
    buffer,
    samples,
    sampleRate: buffer.sampleRate,
    duration: buffer.duration,
    summary: summary(samples, buffer.sampleRate),
    loudness: loudness(channels, buffer.sampleRate),
  };
}

export function loadTrack(url: string): Promise<Track> {
  const track = tracks.get(url) ?? decode(url);
  // Most recently used last, so the oldest go first.
  tracks.delete(url);
  tracks.set(url, track);
  track.catch(() => tracks.delete(url));
  while (tracks.size > KEEP) tracks.delete(tracks.keys().next().value!);
  return track;
}

/** Agents rewrote audio: decode it again next time. */
export const forgetTracks = () => tracks.clear();

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (spec: Spectrogram) => void; reject: (error: Error) => void }>();
const spectra = new WeakMap<Track, Map<FreqScale, Promise<Spectrogram>>>();

function spectrumWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./spectrum.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<{ id: number; spec: Spectrogram }>) => {
    pending.get(data.id)?.resolve(data.spec);
    pending.delete(data.id);
  };
  worker.onerror = () => {
    for (const { reject } of pending.values()) reject(new Error('The spectrogram could not be worked out'));
    pending.clear();
    worker = null;
  };
  return worker;
}

export function spectrumOf(track: Track, scale: FreqScale): Promise<Spectrogram> {
  const byScale = spectra.get(track) ?? new Map<FreqScale, Promise<Spectrogram>>();
  spectra.set(track, byScale);
  let spec = byScale.get(scale);
  if (!spec) {
    const id = nextId++;
    spec = new Promise<Spectrogram>((resolve, reject) => pending.set(id, { resolve, reject }));
    spec.catch(() => byScale.delete(scale));
    byScale.set(scale, spec);
    const request: SpectrumRequest = { id, samples: track.samples, sampleRate: track.sampleRate, scale };
    spectrumWorker().postMessage(request);
  }
  return spec;
}
