import { describe, expect, it } from 'vitest';
import type { CallEvent } from '../audio/engine';
import { SOUNDS } from '../data/sounds';
import { makeReport } from './activity';
import { addGroup, serializeMix, DEFAULT_MIX } from './mix';
import {
  clockText,
  extendSpans,
  makeComposition,
  parseComposition,
  timelineStart,
  WINDOW,
  type CompositionInput,
} from './timeline';

const playable = new Set(SOUNDS.map((s) => s.id));
const canPlay = (id: string) => playable.has(id);

describe('bed spans', () => {
  it('grow while a bed is heard and start again after a pause', () => {
    let spans = extendSpans([], ['w#1/breeze'], 10);
    spans = extendSpans(spans, ['w#1/breeze', 'r#1/rain'], 10.1);
    spans = extendSpans(spans, ['w#1/breeze'], 10.2);
    expect(spans).toEqual([
      { key: 'w#1/breeze', start: 10, end: 10.2 },
      { key: 'r#1/rain', start: 10.1, end: 10.1 },
    ]);
    spans = extendSpans(spans, ['r#1/rain'], 12);
    expect(spans.at(-1)).toEqual({ key: 'r#1/rain', start: 12, end: 12 });
  });

  it('drop spans that ended before the window', () => {
    const spans = extendSpans([{ key: 'a', start: 0, end: 5 }], [], WINDOW + 6);
    expect(spans).toEqual([]);
  });

  it('do not change the spans given', () => {
    const before = [{ key: 'a', start: 0, end: 1 }];
    extendSpans(before, ['a'], 1.2);
    expect(before[0].end).toBe(1);
  });
});

describe('timeline start', () => {
  it('starts at zero, then follows the window on whole minutes', () => {
    expect(timelineStart(100, [])).toBe(0);
    expect(timelineStart(WINDOW + 130, [])).toBe(120);
  });

  it('reaches back for older notes', () => {
    expect(timelineStart(WINDOW + 130, [{ id: 1, time: 45, text: 'x' }])).toBe(0);
  });

  it('starts where it was cleared until the window moves past that', () => {
    expect(timelineStart(100, [], 75)).toBe(75);
    expect(timelineStart(WINDOW + 130, [], 75)).toBe(120);
  });

  it('writes playing time as m:ss', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(125.7)).toBe('2:05');
  });
});

describe('compositions', () => {
  const groups = addGroup([], 'birds-robin', canPlay, () => 0.5);
  const call: CallEvent = { key: 'birds-robin#1/birds-robin-song', sound: 'birds-robin-song', clip: 1, time: 30, duration: 2.345 };
  const input = (extra: Partial<CompositionInput> = {}): CompositionInput => ({
    made: '2026-12-29',
    browser: 'Test',
    mixName: 'Mine',
    groups,
    rows: [{ group: 'birds-robin#1', label: 'Robin' }],
    calls: [call],
    beds: [{ key: 'wind#1/wind-breeze', start: 20, end: 50 }],
    notes: [
      { id: 1, time: 40, text: ' too busy here ' },
      { id: 2, time: 41, text: '  ' },
    ],
    reports: [],
    now: 60,
    label: (key, sound) => `${key}|${sound}`,
    soundOf: () => undefined,
    ...extra,
  });

  it('counts times from the earliest thing on the timeline', () => {
    const c = makeComposition(input());
    expect(c.length).toBe(40);
    expect(c.calls).toEqual([
      {
        group: 'birds-robin#1',
        label: 'birds-robin#1/birds-robin-song|birds-robin-song',
        sound: 'birds-robin-song',
        clip: 2,
        file: '(synthesised)',
        time: 10,
        duration: 2.35,
      },
    ]);
    expect(c.beds).toEqual([
      { group: 'wind#1', label: 'wind#1/wind-breeze|wind-breeze', sound: 'wind-breeze', start: 0, end: 30 },
    ]);
  });

  it('keeps written notes only, trimmed', () => {
    expect(makeComposition(input()).notes).toEqual([{ time: 20, text: 'too busy here' }]);
  });

  it('marks reported calls and includes the reports', () => {
    const reports = [makeReport(undefined, call, 1)];
    const c = makeComposition(input({ reports }));
    expect(c.calls[0].reported).toBe(true);
    expect(c.reports).toEqual(reports);
  });

  it('load back as the same mix', () => {
    const c = makeComposition(input());
    const loaded = parseComposition(JSON.stringify(c));
    expect(loaded?.name).toBe('Mine');
    expect(loaded?.groups).toEqual(groups);
  });

  it('refuse other files', () => {
    expect(parseComposition('not json')).toBe(null);
    expect(parseComposition(serializeMix(DEFAULT_MIX))).toBe(null);
    expect(parseComposition(JSON.stringify({ kind: 'birdie-composition', mix: {} }))).toBe(null);
  });

  it('drop unknown groups when loading', () => {
    const c = makeComposition(input());
    const bad = { ...c, mix: { name: 'x', groups: [...c.mix.groups, { id: 'nope#1', group: 'nope' }] } };
    expect(parseComposition(JSON.stringify(bad))?.groups).toEqual(groups);
  });
});
