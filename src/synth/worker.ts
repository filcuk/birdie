// Generates sounds off the main thread, so the page stays responsive meanwhile.

import { samples, type SynthJob } from './samples';

self.onmessage = ({ data }: MessageEvent<SynthJob>) => {
  const clips = samples(data);
  (self as unknown as Worker).postMessage(
    clips,
    clips.flat().map((c) => c.buffer),
  );
};
