// Works out spectrograms away from the page, so it stays responsive.

import { spectrogram, type FreqScale } from './dsp';

export interface SpectrumRequest {
  id: number;
  samples: Float32Array;
  sampleRate: number;
  scale: FreqScale;
}

const scope = self as unknown as {
  onmessage: (e: MessageEvent<SpectrumRequest>) => void;
  postMessage: (message: unknown, transfer: Transferable[]) => void;
};

scope.onmessage = ({ data: { id, samples, sampleRate, scale } }) => {
  const spec = spectrogram(samples, sampleRate, scale);
  scope.postMessage({ id, spec }, [spec.data.buffer]);
};
