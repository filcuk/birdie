// Sounds decoded for the viewer, with their spectrograms and the critic's measurements, kept while
// they are likely to be used again.

import { SR, type Analysis } from './critic';
import { loudness, mono, summary, type FreqScale, type Spectrogram, type Summary } from './dsp';
import type { WorkerRequest } from './analysis.worker';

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
  /** Highest peak in any channel, dB. */
  peak: number;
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
    peak: 20 * Math.log10(Math.max(1e-6, ...channels.map((c) => summary(c, buffer.sampleRate).peak))),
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
const pending = new Map<number, { resolve: (result: never) => void; reject: (error: Error) => void }>();

type Job = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;

function ask<T>(job: Job): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; result: never }>) => {
      pending.get(data.id)?.resolve(data.result);
      pending.delete(data.id);
    };
    worker.onerror = () => {
      for (const { reject } of pending.values()) reject(new Error('The worker failed'));
      pending.clear();
      worker = null;
    };
  }
  const id = nextId++;
  const promise = new Promise<T>((resolve, reject) => pending.set(id, { resolve: resolve as (result: never) => void, reject }));
  worker.postMessage({ id, ...job } as WorkerRequest);
  return promise;
}

const spectra = new WeakMap<Track, Map<FreqScale, Promise<Spectrogram>>>();

export function spectrumOf(track: Track, scale: FreqScale): Promise<Spectrogram> {
  const byScale = spectra.get(track) ?? new Map<FreqScale, Promise<Spectrogram>>();
  spectra.set(track, byScale);
  let spec = byScale.get(scale);
  if (!spec) {
    spec = ask<Spectrogram>({ type: 'spectrum', samples: track.samples, sampleRate: track.sampleRate, scale });
    spec.catch(() => byScale.delete(scale));
    byScale.set(scale, spec);
  }
  return spec;
}

/** The sound at the critic's 48 kHz. */
async function at48k(track: Track): Promise<Float32Array> {
  if (track.sampleRate === SR) return track.samples;
  const offline = new OfflineAudioContext(1, Math.ceil(track.duration * SR), SR);
  const source = new AudioBufferSourceNode(offline, { buffer: track.buffer });
  source.connect(offline.destination);
  source.start();
  return (await offline.startRendering()).getChannelData(0);
}

const analyses = new WeakMap<Track, Map<string, Promise<Analysis>>>();

/**
 * The critic's checks and the spikes of a sound, or of a stretch of it, and for the whole sound
 * its measurements over time. Calls get the quiet air noise the critic puts under them.
 */
export function analysisOf(track: Track, call: boolean, stretch: [number, number] | null = null, overTime = true): Promise<Analysis> {
  const byStretch = analyses.get(track) ?? new Map<string, Promise<Analysis>>();
  analyses.set(track, byStretch);
  const key = `${call}|${stretch?.join('-') ?? 'whole'}|${overTime}`;
  let analysis = byStretch.get(key);
  if (!analysis) {
    analysis = at48k(track).then((all) => {
      const checked = stretch ? all.slice(Math.floor(stretch[0] * SR), Math.ceil(stretch[1] * SR)) : all;
      return ask<Analysis>({ type: 'analysis', checked, call, samples: stretch || !overTime ? null : track.samples, sampleRate: track.sampleRate });
    });
    analysis.catch(() => byStretch.delete(key));
    byStretch.set(key, analysis);
  }
  return analysis;
}
