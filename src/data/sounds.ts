// Sound manifest. Until recordings are approved (plan step 3), every sound
// uses a generated stand-in described by `stub` and `files` stays empty.

import type { CallTiming } from '../audio/curves';

export interface Credit {
  author: string;
  /** Page the recording came from. */
  source: string;
  /** For example "CC0 1.0" or "CC BY 4.0". */
  licence: string;
}

export type BedStub = { kind: 'noise'; colour: 'brown' | 'pink'; swell: number };
export type CallStub = { kind: 'chirp' | 'croak'; baseFreq: number };

interface SoundBase {
  id: string;
  name: string;
  /** Paths under `public/`, one per clip. Empty means use the stand-in. */
  files: string[];
  credits: Credit[];
}

export interface BedSound extends SoundBase {
  type: 'bed';
  stub: BedStub;
}

export interface CallSound extends SoundBase {
  type: 'call';
  timing: CallTiming;
  stub: CallStub;
}

export type Sound = BedSound | CallSound;

export const SOUNDS: Sound[] = [
  {
    id: 'wind',
    name: 'Wind',
    type: 'bed',
    files: [],
    credits: [],
    stub: { kind: 'noise', colour: 'brown', swell: 0.5 },
  },
  {
    id: 'rustle',
    name: 'Leaves',
    type: 'bed',
    files: [],
    credits: [],
    stub: { kind: 'noise', colour: 'pink', swell: 0.3 },
  },
  {
    id: 'water',
    name: 'Water',
    type: 'bed',
    files: [],
    credits: [],
    stub: { kind: 'noise', colour: 'pink', swell: 0.05 },
  },
  {
    id: 'bird-high',
    name: 'Bird (high, stand-in)',
    type: 'call',
    files: [],
    credits: [],
    timing: { busiestGap: 3, quietestGap: 60 },
    stub: { kind: 'chirp', baseFreq: 3800 },
  },
  {
    id: 'bird-low',
    name: 'Bird (low, stand-in)',
    type: 'call',
    files: [],
    credits: [],
    timing: { busiestGap: 5, quietestGap: 90 },
    stub: { kind: 'chirp', baseFreq: 1800 },
  },
  {
    id: 'frog',
    name: 'Frog (stand-in)',
    type: 'call',
    files: [],
    credits: [],
    timing: { busiestGap: 2, quietestGap: 45 },
    stub: { kind: 'croak', baseFreq: 220 },
  },
];
