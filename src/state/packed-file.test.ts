import { describe, expect, it } from 'vitest';
import { MIX_EXTENSION, packText, unpackText } from './packed-file';
import { mixFile, mixFileName, parseMixFile } from './mix';

const text = JSON.stringify({
  kind: 'birdie-composition',
  notes: Array.from({ length: 100 }, (_, time) => ({ time, text: 'příliš hlasitý kos 🐦' })),
});

describe('packed files', () => {
  it('read back as they were, and are compressed', async () => {
    const packed = await packText(text);
    expect([...new Uint8Array(await packed.arrayBuffer())].slice(0, 2)).toEqual([0x1f, 0x8b]);
    expect(packed.type).toBe('application/octet-stream');
    expect(packed.size).toBeLessThan(new Blob([text]).size / 5);
    expect(await unpackText(packed)).toBe(text);
  });

  it('read uncompressed ones from earlier versions', async () => {
    expect(await unpackText(new Blob([text]))).toBe(text);
    expect(await unpackText(new Blob([]))).toBe('');
  });

  it('refuse damaged ones', async () => {
    const packed = await packText(text);
    expect(await unpackText(packed.slice(0, packed.size - 20))).toBe(null);
  });
});

describe('mix files', () => {
  it('pack and read back as the same mix, and old plain ones still read', async () => {
    const groups = [{ id: 'wind#1', group: 'wind', level: 40, position: 0, channels: { 'wind-breeze': 'moderate' as const } }];
    const text = mixFile('Evening', groups);
    expect(mixFileName('Evening').endsWith(MIX_EXTENSION)).toBe(true);
    expect(parseMixFile((await unpackText(await packText(text)))!)).toEqual({ name: 'Evening', groups });
    expect(parseMixFile((await unpackText(new Blob([text])))!)).toEqual({ name: 'Evening', groups });
  });
});
