// One entry point for all synthesised sounds, shared by the worker and the fallback without one.

import { bedSamples, type BedGenerator } from './beds';
import { callClips, type CallGenerator } from './calls';
import type { Material } from './material';

export type SynthJob = { sampleRate: number; seed: number; material: Material } & (
  | { bed: BedGenerator }
  | { call: CallGenerator }
);

/** One clip after another, each of one channel or two; a bed is a single one. */
export const samples = (job: SynthJob): Float32Array[][] =>
  'bed' in job
    ? [bedSamples(job.bed, job.sampleRate, job.seed, job.material)]
    : callClips(job.call, job.sampleRate, job.seed, job.material);
