import { describe, expect, it } from 'vitest';
import { KEEP_ALIVE, keepAliveWav } from './keep-alive';

describe('keep-alive tone', () => {
  const wav = new DataView(keepAliveWav());
  const count = (wav.byteLength - 44) / 2;
  const at = (i: number) => wav.getInt16(44 + i * 2, true) / 32768;

  it('is long and loud enough to count as media, and still too quiet to hear', () => {
    expect(count / wav.getUint32(24, true)).toBeGreaterThan(5);
    const peak = Math.max(...Array.from({ length: count }, (_, i) => Math.abs(at(i))));
    const decibels = 20 * Math.log10(peak);
    expect(decibels).toBeGreaterThan(-66);
    expect(decibels).toBeLessThan(-54);
  });

  it('loops without a jump', () => {
    expect((KEEP_ALIVE.hertz * KEEP_ALIVE.seconds) % 1).toBe(0);
    expect(at(0)).toBe(0);
    expect(Math.abs(at(count - 1) - at(0))).toBeLessThan(0.0001);
  });
});
