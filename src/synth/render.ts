// Runs synthesis jobs in workers, a few at a time.

import { samples, type SynthJob } from './samples';

/** Each job holds some tens of megabytes, so phones get by with a few. */
const MOST_WORKERS = 3;

let running = 0;
const waiting: (() => void)[] = [];

function inWorker(job: SynthJob): Promise<Float32Array[][]> {
  return new Promise((resolve, reject) => {
    // One worker per job: its memory is freed as soon as it is done.
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Float32Array[][]>) => {
      worker.terminate();
      resolve(data);
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || 'The sound worker failed'));
    };
    worker.postMessage(job);
  });
}

export async function renderSamples(job: SynthJob): Promise<Float32Array[][]> {
  const most = Math.max(1, Math.min(MOST_WORKERS, (navigator.hardwareConcurrency || 2) - 1));
  if (running >= most) await new Promise<void>((next) => waiting.push(next));
  else running++;
  try {
    return await inWorker(job);
  } catch {
    // No module workers in this browser: slower, but it still plays.
    return samples(job);
  } finally {
    // Hand the place on, or give it back.
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}
