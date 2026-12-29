// Works out spectrograms and the critic's measurements away from the page, so it stays responsive.

import { analyse } from './critic';
import { spectrogram, type FreqScale } from './dsp';

export type WorkerRequest =
  | { id: number; type: 'spectrum'; samples: Float32Array; sampleRate: number; scale: FreqScale }
  | { id: number; type: 'analysis'; checked: Float32Array; call: boolean; samples: Float32Array | null; sampleRate: number };

const scope = self as unknown as {
  onmessage: (e: MessageEvent<WorkerRequest>) => void;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

scope.onmessage = ({ data }) => {
  if (data.type === 'spectrum') {
    const spec = spectrogram(data.samples, data.sampleRate, data.scale);
    scope.postMessage({ id: data.id, result: spec }, [spec.data.buffer]);
  } else {
    scope.postMessage({ id: data.id, result: analyse(data.checked, data.call, data.samples, data.sampleRate) });
  }
};
