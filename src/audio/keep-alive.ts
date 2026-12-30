// A looping tone nobody hears, played through an <audio> element beside the mix so that
// browsers treat the page as playing media. That gives it lock-screen controls and lets
// it carry on with the screen off, which Web Audio alone does not. A live stream from the
// audio graph will not do instead: Firefox leaves streams out of its media controls.

/**
 * Firefox wants a file of at least 3 seconds that is louder than -72 dB; Chrome wants
 * more than 5 seconds. 20 Hz at -60 dB is far below what people or cats can hear, and
 * phone speakers cannot play it anyway.
 */
export const KEEP_ALIVE = { seconds: 10, hertz: 20, decibels: -60, sampleRate: 8000 };

/** The tone as a WAV file (16-bit, mono). It is a whole number of waves, so it loops without a click. */
export function keepAliveWav(): ArrayBuffer {
  const { seconds, hertz, decibels, sampleRate } = KEEP_ALIVE;
  const samples = seconds * sampleRate;
  const out = new DataView(new ArrayBuffer(44 + samples * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  out.setUint32(4, 36 + samples * 2, true);
  text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, sampleRate, true);
  out.setUint32(28, sampleRate * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, 'data');
  out.setUint32(40, samples * 2, true);
  const peak = 32767 * 10 ** (decibels / 20);
  for (let i = 0; i < samples; i++) {
    out.setInt16(44 + i * 2, Math.round(peak * Math.sin((2 * Math.PI * hertz * i) / sampleRate)), true);
  }
  return out.buffer as ArrayBuffer;
}

/** The element that plays it. Call `play()` inside a tap, and `release()` when done with it. */
export function createKeepAlive(): { element: HTMLAudioElement; release: () => void } {
  const url = URL.createObjectURL(new Blob([keepAliveWav()], { type: 'audio/wav' }));
  const element = new Audio(url);
  element.loop = true;
  return {
    element,
    release: () => {
      element.pause();
      element.removeAttribute('src');
      URL.revokeObjectURL(url);
    },
  };
}
