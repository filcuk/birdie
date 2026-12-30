import { describe, expect, it } from 'vitest';
import { packComposition, unpackComposition } from './composition-file';

const text = JSON.stringify({
  kind: 'birdie-composition',
  notes: Array.from({ length: 100 }, (_, time) => ({ time, text: 'příliš hlasitý kos 🐦' })),
});

describe('composition files', () => {
  it('read back as they were, and are compressed', async () => {
    const packed = await packComposition(text);
    expect([...new Uint8Array(await packed.arrayBuffer())].slice(0, 2)).toEqual([0x1f, 0x8b]);
    expect(packed.type).toBe('application/octet-stream');
    expect(packed.size).toBeLessThan(new Blob([text]).size / 5);
    expect(await unpackComposition(packed)).toBe(text);
  });

  it('read uncompressed ones from earlier versions', async () => {
    expect(await unpackComposition(new Blob([text]))).toBe(text);
    expect(await unpackComposition(new Blob([]))).toBe('');
  });

  it('refuse damaged ones', async () => {
    const packed = await packComposition(text);
    expect(await unpackComposition(packed.slice(0, packed.size - 20))).toBe(null);
  });
});
