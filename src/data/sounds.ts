// Engine definitions for the voices that can play today. IDs match `VOICES`
// in catalogue.ts. Beds are synthesised. Calls use approved recordings
// (recordings.json); some birds without one get a synthesised chirp.

import type { CallTiming } from '../audio/curves';
import type { DriftSpec } from '../audio/modulation';
import type { BedGenerator } from '../synth/beds';
import type { CallGenerator } from '../synth/calls';
import { VOICES_BY_ID, type CategoryId } from './catalogue';
import recordings from './recordings.json';

export interface Credit {
  author: string;
  /** Page the recording came from. */
  source: string;
  /** For example "CC0 1.0" or "CC BY 4.0". */
  licence: string;
}

export interface BedSound {
  id: string;
  category: CategoryId;
  type: 'bed';
  generator: BedGenerator;
  /** Filter the texture passes through; its frequency drifts within `drift.frequency.range`. */
  filter: BiquadFilterType;
  q: number;
  drift: { frequency: DriftSpec; level: DriftSpec };
}

export interface CallSound {
  id: string;
  category: CategoryId;
  type: 'call';
  timing: CallTiming;
  /** Paths under `public/`, one per clip. When empty, `generator` is used. */
  files: string[];
  credits: Credit[];
  /** Where each recorded clip came from, for reporting bad clips. */
  origin?: { file: string; starts: number[] };
  generator: CallGenerator;
}

export type Sound = BedSound | CallSound;

/** Average gaps between calls (slider at full / just above zero) by kind of sound. */
const TIMING: Record<string, CallTiming> = {
  chirp: { busiestGap: 4, quietestGap: 60 },
  song: { busiestGap: 6, quietestGap: 90 },
  drumming: { busiestGap: 10, quietestGap: 120 },
  'frogs-croak': { busiestGap: 5, quietestGap: 60 },
  'frogs-chirp': { busiestGap: 2.5, quietestGap: 45 },
  'frogs-squeak': { busiestGap: 1.5, quietestGap: 30 },
  'frogs-bellow': { busiestGap: 5, quietestGap: 75 },
  'trees-creaking-wood': { busiestGap: 12, quietestGap: 150 },
  'water-rain-dripping': { busiestGap: 1.5, quietestGap: 30 },
  'insects-grasshopper': { busiestGap: 6, quietestGap: 75 },
  'insects-bumblebee': { busiestGap: 15, quietestGap: 180 },
};

/** By voice ID first, then by its last word (song, chirp, drumming). */
const timingFor = (id: string) => TIMING[id] ?? TIMING[id.split('-').at(-1)!] ?? TIMING.chirp;

/** Voices with approved recordings, written by `scripts/prepare_clips.py`. */
interface Recording {
  files: string[];
  starts: number[];
  source: string;
  credits: Credit[];
}

const recorded: CallSound[] = Object.entries(recordings as Record<string, Recording>).map(
  ([id, r]) => ({
    id,
    category: VOICES_BY_ID.get(id)!.category,
    type: 'call',
    timing: timingFor(id),
    files: r.files,
    credits: r.credits,
    origin: { file: r.source, starts: r.starts },
    generator: { kind: 'chirp', baseFreq: 3000 },
  }),
);

/** Synthesised chirp for bird voices that have no recording yet. */
const birdStandIn = (id: string, baseFreq: number): CallSound => ({
  id,
  category: 'birds',
  type: 'call',
  timing: TIMING.chirp,
  files: [],
  credits: [],
  generator: { kind: 'chirp', baseFreq },
});

export const SOUNDS: Sound[] = [
  {
    id: 'wind-breeze',
    category: 'wind',
    type: 'bed',
    generator: 'wind',
    filter: 'bandpass',
    q: 0.8,
    drift: {
      frequency: { range: [220, 900], seconds: [3, 10], log: true },
      level: { range: [0.3, 1], seconds: [2, 7] },
    },
  },
  {
    id: 'trees-rustling-leaves',
    category: 'trees',
    type: 'bed',
    generator: 'leaves',
    // Nearly open filter and a gentle swell, close to the first demo.
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [5000, 12000], seconds: [6, 15], log: true },
      level: { range: [0.55, 1], seconds: [3, 9] },
    },
  },
  {
    id: 'water-running-rushing-stream',
    category: 'water',
    type: 'bed',
    generator: 'water',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [2500, 6000], seconds: [5, 15], log: true },
      level: { range: [0.8, 1], seconds: [4, 12] },
    },
  },
  {
    id: 'human-camping-campfire',
    category: 'human',
    type: 'bed',
    generator: 'fire',
    // The filter mostly breathes: a fire flaring up gets brighter and louder.
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [3500, 10000], seconds: [4, 12], log: true },
      level: { range: [0.6, 1], seconds: [3, 10] },
    },
  },
  ...recorded,
  birdStandIn('birds-great-tit-chirp', 4600),
  birdStandIn('birds-chaffinch-chirp', 3000),
];

export const PLAYABLE = new Set(SOUNDS.map((s) => s.id));
