import { describe, expect, it } from 'vitest';
import recordingsFile from '../../../src/data/recordings.json';
import { applyClipNote, goneFrom, refsOf, sameClip, type ClipNote, type Recordings } from './clip-notes';
import { roundsOnly } from './verdicts';

const recordings: Recordings = {
  owl: { files: ['sounds/owl/1.ogg', 'sounds/owl/2.ogg'], starts: [3.5, 9], source: 'owl.wav', signature: 'x' },
  creak: { files: ['sounds/creak/1.ogg', 'sounds/creak/2.ogg'], starts: [0, 0], source: 'tree.wav', signature: 'v1', arranged: true },
};
const [owl1, owl2] = refsOf(recordings.owl);
const [creak1, creak2] = refsOf(recordings.creak);

describe('notes on recorded clips', () => {
  it('reports, notes and takes back, leaving everything else alone', () => {
    const all: Record<string, unknown> = { 1: { note: 'round', sounds: {} }, candidates: { lark: { verdict: 'keep' } } };
    const before = structuredClone(all);
    applyClipNote(all, recordings, { voice: 'owl', clip: owl1, reported: true });
    applyClipNote(all, recordings, { voice: 'owl', clip: owl1, reported: true, note: '  a car  ' });
    applyClipNote(all, recordings, { voice: 'owl', clip: owl2, note: 'lovely' });
    expect(all.clips).toEqual({ owl: [{ ...owl1, reported: true, note: 'a car' }, { ...owl2, note: 'lovely' }] });
    expect(roundsOnly(all)).toEqual({ 1: before[1] });
    applyClipNote(all, recordings, { voice: 'owl', clip: owl1 });
    applyClipNote(all, recordings, { voice: 'owl', clip: owl2, note: ' ' });
    expect(all).toEqual(before);
  });

  it('stays with its clip when the numbers change', () => {
    const all: Record<string, unknown> = {};
    applyClipNote(all, recordings, { voice: 'owl', clip: owl2, reported: true });
    const notes = (all.clips as Record<string, ClipNote[]>).owl;
    const renumbered = { ...recordings.owl, files: ['sounds/owl/1.ogg'], starts: [9] };
    expect(sameClip(notes[0], refsOf(renumbered)[0])).toBe(true);
    expect(goneFrom(notes, renumbered)).toEqual([]);
    // Dropped from the app: still listed, and can still be cleared.
    const dropped = { ...recordings.owl, files: ['sounds/owl/1.ogg'], starts: [3.5] };
    expect(goneFrom(notes, dropped)).toEqual(notes);
    applyClipNote(all, { owl: dropped }, { voice: 'owl', clip: notes[0] });
    expect(all).toEqual({});
  });

  it('tells arranged clips apart, and one arrangement from the next', () => {
    expect(sameClip(creak1, creak2)).toBe(false);
    const again = refsOf({ ...recordings.creak, signature: 'v2' });
    expect(sameClip(creak1, again[0])).toBe(false);
  });

  it('names the recording of each clip when a voice takes several', () => {
    const thunder = refsOf({ files: ['1.ogg', '2.ogg', '3.ogg'], starts: [1, 1, 1], source: 'a.wav', sources: ['a.wav', 'b.wav', 'b.wav'] });
    expect(thunder.map((c) => [c.source, c.nth])).toEqual([['a.wav', undefined], ['b.wav', undefined], ['b.wav', 2]]);
  });

  it('refuses clips the app does not have', () => {
    const all: Record<string, unknown> = {};
    for (const voice of ['dodo', 'constructor', 'creak']) expect(() => applyClipNote(all, recordings, { voice, clip: owl1, reported: true })).toThrow('Unknown clip');
    expect(() => applyClipNote(all, recordings, { voice: 'owl', clip: { ...owl1, start: 4 }, reported: true })).toThrow('Unknown clip');
    expect(() => applyClipNote(all, recordings, null as never)).toThrow('Unknown clip');
    expect(all).toEqual({});
  });

  it('can name every clip in the app', () => {
    for (const v of Object.values(recordingsFile as Recordings)) {
      const refs = refsOf(v);
      for (const a of refs) expect(refs.filter((b) => sameClip(a, b))).toEqual([a]);
    }
  });
});
