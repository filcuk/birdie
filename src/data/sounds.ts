// Sound manifest. Beds and frogs are synthesised. Birds use recordings once
// they are approved; until then a simple synthesised chirp stands in.

import type { CallTiming } from '../audio/curves';
import type { DriftSpec } from '../audio/modulation';
import type { BedGenerator } from '../synth/beds';
import type { CallGenerator } from '../synth/calls';

export interface Credit {
  author: string;
  /** Page the recording came from. */
  source: string;
  /** For example "CC0 1.0" or "CC BY 4.0". */
  licence: string;
}

export interface BedSound {
  id: string;
  name: string;
  type: 'bed';
  generator: BedGenerator;
  /** Filter the texture passes through; its frequency drifts within `drift.frequency.range`. */
  filter: BiquadFilterType;
  q: number;
  drift: { frequency: DriftSpec; level: DriftSpec };
}

export interface CallSound {
  id: string;
  name: string;
  type: 'call';
  timing: CallTiming;
  /** Paths under `public/`, one per clip. When empty, `generator` is used. */
  files: string[];
  credits: Credit[];
  generator: CallGenerator;
}

export type Sound = BedSound | CallSound;

export const SOUNDS: Sound[] = [
  {
    id: 'wind',
    name: 'Wind',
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
    id: 'leaves',
    name: 'Leaves',
    type: 'bed',
    generator: 'leaves',
    filter: 'bandpass',
    q: 0.5,
    drift: {
      frequency: { range: [2500, 6500], seconds: [4, 12], log: true },
      level: { range: [0.2, 1], seconds: [2, 8] },
    },
  },
  {
    id: 'water',
    name: 'Water',
    type: 'bed',
    generator: 'water',
    filter: 'lowpass',
    q: 0.5,
    drift: {
      frequency: { range: [1800, 5000], seconds: [5, 15], log: true },
      level: { range: [0.7, 1], seconds: [4, 12] },
    },
  },
  {
    id: 'bird-high',
    name: 'Bird (high, stand-in)',
    type: 'call',
    timing: { busiestGap: 3, quietestGap: 60 },
    files: [],
    credits: [],
    generator: { kind: 'chirp', baseFreq: 3800 },
  },
  {
    id: 'bird-low',
    name: 'Bird (low, stand-in)',
    type: 'call',
    timing: { busiestGap: 5, quietestGap: 90 },
    files: [],
    credits: [],
    generator: { kind: 'chirp', baseFreq: 1800 },
  },
  {
    id: 'frog',
    name: 'Frogs',
    type: 'call',
    timing: { busiestGap: 2, quietestGap: 45 },
    files: [],
    credits: [],
    generator: { kind: 'frog' },
  },
];
