// One entry point for all synthesised sounds, shared by the worker and the fallback without one.

import { bedSamples, type BedGenerator } from './beds';
import { callClips, type CallGenerator } from './calls';

export type SynthJob = { sampleRate: number; seed: number } & ({ bed: BedGenerator } | { call: CallGenerator });

/** Left and right for a bed; one mono clip after another for a call. */
export const samples = (job: SynthJob): Float32Array[] =>
  'bed' in job ? bedSamples(job.bed, job.sampleRate, job.seed) : callClips(job.call, job.sampleRate, job.seed);
