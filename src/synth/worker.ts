// Generates sounds off the main thread, so the page stays responsive meanwhile.

import { samples, type SynthJob } from './samples';

self.onmessage = ({ data }: MessageEvent<SynthJob>) => {
  const channels = samples(data);
  (self as unknown as Worker).postMessage(
    channels,
    channels.map((c) => c.buffer),
  );
};
