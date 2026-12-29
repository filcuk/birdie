// Engine definitions for the voices that can play today. IDs match `VOICES`
// in catalogue.ts. Beds and frogs are synthesised; birds use recordings once
// approved, and until then a simple synthesised chirp stands in.

import type { CallTiming } from '../audio/curves';
import type { DriftSpec } from '../audio/modulation';
import type { BedGenerator } from '../synth/beds';
import type { CallGenerator } from '../synth/calls';
import type { CategoryId } from './catalogue';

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
  generator: CallGenerator;
}

export type Sound = BedSound | CallSound;

const birdStandIn = (id: string, baseFreq: number): CallSound => ({
  id,
  category: 'birds',
  type: 'call',
  timing: { busiestGap: 4, quietestGap: 60 },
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
    id: 'water-rushing-stream',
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
  birdStandIn('birds-blackbird-chirp', 2200),
  birdStandIn('birds-robin-chirp', 3400),
  birdStandIn('birds-great-tit-chirp', 4600),
  birdStandIn('birds-chaffinch-chirp', 3000),
  birdStandIn('birds-wren-chirp', 5200),
  {
    id: 'frogs-croak',
    category: 'frogs',
    type: 'call',
    timing: { busiestGap: 2, quietestGap: 45 },
    files: [],
    credits: [],
    generator: { kind: 'frog' },
  },
];

export const PLAYABLE = new Set(SOUNDS.map((s) => s.id));
