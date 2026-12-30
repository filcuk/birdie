import { describe, expect, it } from 'vitest';
import type { CallEvent } from '../audio/engine';
import type { CallSound } from '../data/sounds';
import {
  bedAt,
  eventAt,
  eventId,
  makeReport,
  markClip,
  reportText,
  sameClip,
  sounding,
  started,
} from './activity';

const ev = (sound: string, time: number, duration = 1, clip = 0): CallEvent => ({
  key: `g#1/${sound}`,
  sound,
  clip,
  time,
  duration,
  rate: 1,
  gain: 1,
  pan: 0,
});

describe('sounding', () => {
  const events = [ev('a', 0, 2), ev('b', 1, 0.5), ev('c', 5, 1)];

  it('lists voices mid-clip', () => {
    expect(sounding(events, 1.2)).toEqual(new Set(['g#1/a', 'g#1/b']));
    expect(sounding(events, 1.6)).toEqual(new Set(['g#1/a']));
    expect(sounding(events, 3)).toEqual(new Set());
  });

  it('ignores calls queued for later', () => {
    expect(sounding(events, 4.9).has('g#1/c')).toBe(false);
  });
});

describe('started', () => {
  it('returns started calls newest first, up to the limit', () => {
    const events = [ev('a', 0), ev('b', 1), ev('c', 2), ev('d', 10)];
    expect(started(events, 2.5, 2).map((e) => e.sound)).toEqual(['c', 'b']);
    expect(started(events, 2.5, 10).map((e) => e.sound)).toEqual(['c', 'b', 'a']);
  });
});

describe('marking clips', () => {
  const blank = makeReport(undefined, { sound: 'frogs-croak', clip: 0 }, 1);

  it('keeps a note, a report or both, and drops a clip with neither', () => {
    const noted = markClip([], blank, { note: 'too loud' });
    expect(noted).toEqual([{ ...blank, note: 'too loud', reported: false }]);
    const both = markClip(noted, blank, { reported: true });
    expect(both).toEqual([{ ...blank, note: 'too loud' }]);
    const reported = markClip(both, blank, { note: ' ' });
    expect(reported).toEqual([blank]);
    expect(markClip(reported, blank, { reported: false })).toEqual([]);
  });

  it('leaves other clips alone, and lists notes in one line', () => {
    const other = makeReport(undefined, { sound: 'frogs-croak', clip: 1 }, 2);
    const list = markClip([blank, other], blank, { reported: false, note: 'nice\none' });
    expect(list[1]).toBe(other);
    expect(reportText(list)).toBe('frogs-croak clip 1 ((synthesised)): nice one [note only]\nfrogs-croak clip 2 ((synthesised))');
  });
});

describe('reports', () => {
  const sound: CallSound = {
    id: 'birds-robin-song',
    category: 'birds',
    type: 'call',
    timing: { busiestGap: 6, quietestGap: 90 },
    files: ['sounds/birds-robin-song/1.ogg', 'sounds/birds-robin-song/2.ogg'],
    credits: [],
    origin: { file: 'robin.wav', starts: [3.5, 12.25] },
    generator: { kind: 'chirp', baseFreq: 3000 },
  };

  it('points at the clip file and its start in the source', () => {
    const r = makeReport(sound, ev('birds-robin-song', 0, 1, 1), 123);
    expect(r).toEqual({
      voice: 'birds-robin-song',
      clip: 2,
      file: 'sounds/birds-robin-song/2.ogg',
      source: 'robin.wav',
      sourceStart: 12.25,
      reportedAt: 123,
    });
    expect(reportText([r])).toBe('birds-robin-song clip 2 (sounds/birds-robin-song/2.ogg) — robin.wav at 12.25 s');
  });

  it('marks synthesised clips', () => {
    expect(makeReport(undefined, ev('frogs-croak', 0), 1).file).toBe('(synthesised)');
  });

  it('matches by voice and clip', () => {
    expect(sameClip({ voice: 'a', clip: 1 }, { voice: 'a', clip: 1 })).toBe(true);
    expect(sameClip({ voice: 'a', clip: 1 }, { voice: 'a', clip: 2 })).toBe(false);
  });
});

describe('eventAt', () => {
  const events = [ev('a', 0, 2), ev('b', 1, 1), ev('a', 5, 1), ev('a', 20, 1)];

  it('finds the call of that voice sounding at the time', () => {
    expect(eventAt(events, 'g#1/a', 1, 10)).toBe(events[0]);
    expect(eventAt(events, 'g#1/a', 5.5, 10)).toBe(events[2]);
  });

  it('falls back to the nearest call within the tolerance', () => {
    expect(eventAt(events, 'g#1/a', 3, 10)).toBe(events[0]);
    expect(eventAt(events, 'g#1/a', 4.5, 10)).toBe(events[2]);
    expect(eventAt(events, 'g#1/a', 12, 10)).toBeUndefined();
  });

  it('ignores other voices and calls not started yet', () => {
    expect(eventAt(events, 'g#1/b', 5, 10)).toBeUndefined();
    expect(eventAt(events, 'g#1/a', 19.5, 10)).toBeUndefined();
  });
});

describe('bedAt', () => {
  const spans = [
    { key: 'wind#1/wind-breeze', start: 0, end: 10 },
    { key: 'wind#1/wind-breeze', start: 20, end: 30 },
    { key: 'trees#1/trees-deep-canopy', start: 0, end: 30 },
  ];

  it('finds the span heard then, or one ending just before', () => {
    expect(bedAt(spans, 'wind#1/wind-breeze', 5)).toBe(spans[0]);
    expect(bedAt(spans, 'wind#1/wind-breeze', 25)).toBe(spans[1]);
    expect(bedAt(spans, 'wind#1/wind-breeze', 11)).toBe(spans[0]);
  });

  it('finds nothing far from any span of that bed', () => {
    expect(bedAt(spans, 'wind#1/wind-breeze', 15)).toBeUndefined();
    expect(bedAt(spans, 'nope', 5)).toBeUndefined();
  });
});
