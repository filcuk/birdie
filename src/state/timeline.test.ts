import { describe, expect, it } from 'vitest';
import type { CallEvent } from '../audio/engine';
import { SOUNDS } from '../data/sounds';
import { PerformanceLog } from '../audio/performance';
import { makeReport } from './activity';
import { addGroup, groupKeys, setGroupLevel, serializeMix, DEFAULT_MIX, type GroupState } from './mix';
import {
  addMix,
  clockText,
  drawFrom,
  drawTo,
  extendSpans,
  hasNewBed,
  mutedParts,
  muteSegments,
  notesText,
  restartMixes,
  restartMutes,
  updateMutes,
  allGroups,
  makeComposition,
  mixAt,
  mutesOf,
  overrideMutes,
  parseComposition,
  toReplay,
  unusedKeys,
  type CompositionInput,
} from './timeline';

const playable = new Set(SOUNDS.map((s) => s.id));
const canPlay = (id: string) => playable.has(id);

describe('unused voices', () => {
  it('finds voices whose group left the mix or that are switched off', () => {
    const groups: GroupState[] = [
      { id: 'wind#1', group: 'wind', level: 60, position: 0, channels: { 'wind-breeze': 'moderate', 'wind-gusts': 'off' } },
    ];
    const keys = ['wind#1/wind-breeze', 'wind#1/wind-gusts', 'wind#1/wind-howling', 'birds-robin#1/birds-robin-song'];
    expect([...unusedKeys(keys, groups)]).toEqual(keys.slice(1));
  });
});

describe('bed spans', () => {
  it('grow while a bed is heard and start again after it stopped', () => {
    let spans = extendSpans([], ['w#1/breeze'], 10, 0);
    spans = extendSpans(spans, ['w#1/breeze', 'r#1/rain'], 10.1, 10);
    spans = extendSpans(spans, ['w#1/breeze'], 10.2, 10.1);
    expect(spans).toEqual([
      { key: 'w#1/breeze', start: 10, end: 10.2 },
      { key: 'r#1/rain', start: 10.1, end: 10.1 },
    ]);
    spans = extendSpans(spans, ['r#1/rain'], 10.3, 10.2);
    expect(spans.at(-1)).toEqual({ key: 'r#1/rain', start: 10.3, end: 10.3 });
  });

  it('carry on over a stretch nobody looked, however long', () => {
    const spans = extendSpans([{ key: 'a', start: 0, end: 5 }], ['a', 'b'], 700, 5);
    expect(spans).toEqual([
      { key: 'a', start: 0, end: 700 },
      { key: 'b', start: 700, end: 700 },
    ]);
  });

  it('tell when a bed has started since the last look', () => {
    const spans = [{ key: 'a', start: 0, end: 5 }, { key: 'b', start: 0, end: 3 }];
    expect(hasNewBed(spans, ['a'], 5)).toBe(false);
    expect(hasNewBed(spans, ['a', 'b'], 5)).toBe(true);
  });

  it('are kept however long ago they ended', () => {
    const spans = [{ key: 'a', start: 0, end: 5 }];
    expect(extendSpans(spans, [], 36_000, 35_999)).toEqual(spans);
  });

  it('do not change the spans given', () => {
    const before = [{ key: 'a', start: 0, end: 1 }];
    extendSpans(before, ['a'], 1.2, 1);
    expect(before[0].end).toBe(1);
  });
});

describe('timeline', () => {
  it('draws a little more than is in view, in steps', () => {
    expect([drawFrom(95), drawTo(160)]).toEqual([60, 210]);
    expect([drawFrom(119), drawTo(179)]).toEqual([60, 210]);
  });

  it('writes playing time as m:ss', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(125.7)).toBe('2:05');
  });
});

describe('mutes', () => {
  const song = 'r#1/song';
  it('run from muting to unmuting, whatever else is muted', () => {
    let spans = updateMutes([], new Set([song]), 10);
    expect(spans).toEqual([{ key: song, start: 10, end: Infinity }]);
    spans = updateMutes(spans, new Set([song, 'w#1/breeze']), 12);
    spans = updateMutes(spans, new Set(['w#1/breeze']), 20);
    expect(spans).toEqual([
      { key: song, start: 10, end: 20 },
      { key: 'w#1/breeze', start: 12, end: Infinity },
    ]);
  });

  it('leave nothing behind when undone at the same moment, and carry on when redone', () => {
    const muted = updateMutes([], new Set([song]), 10);
    expect(updateMutes(muted, new Set(), 10)).toEqual([]);
    const ended = updateMutes(muted, new Set(), 15);
    expect(updateMutes(ended, new Set([song]), 15)).toEqual([{ key: song, start: 10, end: Infinity }]);
  });

  it('are kept however long ago they ended', () => {
    const spans = [{ key: song, start: 10, end: 20 }];
    expect(updateMutes(spans, new Set(), 36_000)).toEqual(spans);
  });

  it('start again when the timeline is cleared', () => {
    const spans = [{ key: song, start: 10, end: 20 }, { key: song, start: 30, end: Infinity }];
    expect(restartMutes(spans, 50)).toEqual([{ key: song, start: 50, end: Infinity }]);
  });

  it('give the muted parts of a call', () => {
    const spans = [{ key: song, start: 0, end: 11 }, { key: 'other', start: 0, end: 99 }, { key: song, start: 14, end: Infinity }];
    expect(mutedParts(spans, song, 10, 15)).toEqual([{ start: 10, end: 11 }, { start: 14, end: 15 }]);
    expect(mutedParts(spans, song, 11, 14)).toEqual([]);
  });

  it('cut a call into heard and muted stretches', () => {
    const heard = (start: number, end: number) => ({ start, end, muted: false });
    const muted = (start: number, end: number) => ({ start, end, muted: true });
    expect(muteSegments([], 0, 10)).toEqual([heard(0, 10)]);
    expect(muteSegments([{ start: 0, end: 10 }], 0, 10)).toEqual([muted(0, 10)]);
    expect(muteSegments([{ start: 6, end: 8 }, { start: 2, end: 4 }], 0, 10)).toEqual([
      heard(0, 2),
      muted(2, 4),
      heard(4, 6),
      muted(6, 8),
      heard(8, 10),
    ]);
    // Touching and overlapping parts are one stretch; parts outside are left out.
    expect(muteSegments([{ start: 2, end: 4 }, { start: 4, end: 5 }, { start: 3, end: 6 }, { start: 12, end: 14 }], 0, 10)).toEqual([
      heard(0, 2),
      muted(2, 6),
      heard(6, 10),
    ]);
  });
});

describe('mixes over time', () => {
  const groups = addGroup([], 'birds-robin', canPlay, () => 0.5);
  const at = (level: number) => setGroupLevel(groups, 'birds-robin#1', level);

  it('notes changes only, and a slider on the move now and then', () => {
    let mixes = addMix([], groups, [], 0);
    mixes = addMix(mixes, groups, [], 5);
    expect(mixes).toEqual([{ time: 0, groups, solo: [] }]);
    for (let i = 0; i < 60; i++) mixes = addMix(mixes, at(i), [], 10 + i / 60);
    expect(mixes.length).toBeLessThanOrEqual(6);
    expect(mixes.at(-1)!.groups).toEqual(at(59));
    expect(mixes[1].time).toBe(10);
  });

  it('keeps a copy', () => {
    const live = structuredClone(groups);
    const mixes = addMix([], live, [], 0);
    live[0].level = 1;
    expect(mixes[0].groups).toEqual(groups);
  });

  it('takes other mutes from a moment on, leaving the rest as it was', () => {
    const song = groupKeys(groups, 'birds-robin#1')[0];
    const mutedMix = groups.map((g) => ({ ...g, muted: true }));
    const mixes = [{ time: 0, groups: at(10), solo: [] }, { time: 5, groups: mutedMix, solo: [] }, { time: 9, groups: at(30), solo: [song] }];
    expect(mixAt(mixes, 7)).toBe(mixes[1]);
    expect(mutesOf(mixes)).toEqual([{ key: song, start: 5, end: 9 }]);
    const own = overrideMutes(mixes, 7, new Set(), []);
    expect(own.map((m) => m.time)).toEqual([0, 5, 7, 9]);
    expect(own.slice(0, 2)).toEqual(mixes.slice(0, 2));
    expect(own[2]).toEqual({ time: 7, groups, solo: [] });
    expect(own[3]).toEqual({ time: 9, groups: at(30), solo: [] });
    expect(mutesOf(own)).toEqual([{ key: song, start: 5, end: 7 }]);
    // At the time of a change, there is one mix and not two.
    expect(overrideMutes(mixes, 5, new Set(['birds-robin#1']), []).map((m) => m.time)).toEqual([0, 5, 9]);
    expect(allGroups(mixes)).toEqual(at(30));
  });

  it('starts again from the present mix', () => {
    const mixes = addMix(addMix([], at(10), [], 0), at(20), [], 5);
    expect(restartMixes(mixes, 8)).toEqual([{ time: 8, groups: at(20), solo: [] }]);
  });
});

describe('compositions', () => {
  const groups = addGroup([], 'birds-robin', canPlay, () => 0.5);
  const call: CallEvent = { key: 'birds-robin#1/birds-robin-song', sound: 'birds-robin-song', clip: 1, time: 30, duration: 2.345, rate: 1.02, gain: 0.8, pan: -0.25 };
  const input = (extra: Partial<CompositionInput> = {}): CompositionInput => ({
    made: '2026-12-29',
    browser: 'Test',
    mixName: 'Mine',
    groups,
    rows: [{ group: 'birds-robin#1', label: 'Robin' }],
    calls: [call],
    beds: [{ key: 'wind#1/wind-breeze', start: 20, end: 50 }],
    mutes: [],
    notes: [
      { id: 1, time: 40, text: ' too busy here ' },
      { id: 2, time: 41, text: '  ' },
    ],
    reports: [],
    mixes: [],
    performance: () => null,
    soundVersion: 'abc',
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
        key: 'birds-robin#1/birds-robin-song',
        group: 'birds-robin#1',
        label: 'birds-robin#1/birds-robin-song|birds-robin-song',
        sound: 'birds-robin-song',
        clip: 2,
        file: '(synthesised)',
        time: 10,
        duration: 2.345,
        rate: 1.02,
        gain: 0.8,
        pan: -0.25,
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

  it('tells when calls and beds were muted', () => {
    const mutes = [
      { key: call.key, start: 31, end: Infinity },
      { key: 'wind#1/wind-breeze', start: 25, end: 30 },
    ];
    const c = makeComposition(input({ mutes }));
    expect(c.calls[0].muted).toEqual([{ start: 11, end: 12.345 }]);
    expect(c.beds[0].muted).toEqual([{ start: 5, end: 10 }]);
  });

  it('tells sections, reports without text and notes on clips apart', () => {
    const notes = [
      { id: 1, time: 30, end: 35, text: 'odd' },
      { id: 2, time: 25, text: '', reported: true },
      { id: 3, time: 26, text: '' },
    ];
    const reports = [{ ...makeReport(undefined, call, 1), note: 'nice', reported: false as const }];
    const c = makeComposition(input({ notes, reports }));
    expect(c.notes).toEqual([{ time: 5, text: '', reported: true }, { time: 10, end: 15, text: 'odd' }]);
    expect(c.reports).toEqual([]);
    expect(c.clipNotes).toEqual(reports);
    expect(c.calls[0].reported).toBeUndefined();
    expect(notesText(notes)).toBe('Timeline 0:25 [reported]\nTimeline 0:30–0:35: odd');
  });

  it('hold how the beds ran and the mix over time, from the start on', () => {
    const wind = addGroup(groups, 'wind', canPlay, () => 0.5);
    const breeze = groupKeys(wind, 'wind#1')[0];
    const log = new PerformanceLog();
    log.loop(breeze, { time: 5, offset: 12 });
    log.restart(breeze, 'frequency', { time: 5, value: 400 });
    log.glide(breeze, 'frequency', [{ time: 18, value: 500 }, { time: 25, value: 600.123456 }, { time: 70, value: 300 }]);
    log.restart(breeze, 'level', { time: 5, value: 0.5 });
    log.loop('trees#1/gone', { time: 1, offset: 0 });
    const mixes = addMix(addMix([], wind, [], 0), wind, [breeze], 45);
    const performance = (from: number) => ({ sampleRate: 48000, beds: log.since(from) });
    const c = makeComposition(input({ mixes, performance }));
    expect(c.performance).toEqual({
      sampleRate: 48000,
      soundVersion: 'abc',
      beds: [
        {
          key: breeze,
          // What was in force at the start, at 20 s, is kept with its own time.
          loops: [[-15, 12]],
          frequency: [[-2, 500], [5, 600.123], [50, 300]],
          level: [[-15, 0.5]],
        },
      ],
      mixes: [{ time: 0, groups: wind, solo: [] }, { time: 25, groups: wind, solo: [breeze] }],
    });
    expect(makeComposition(input()).performance).toBeUndefined();
  });

  it('load back as the same mix', () => {
    const c = makeComposition(input());
    const loaded = parseComposition(JSON.stringify(c));
    expect(loaded?.name).toBe('Mine');
    expect(loaded?.groups).toEqual(groups);
  });

  describe('with a session', () => {
    const mix = addGroup(addGroup([], 'birds-robin', canPlay, () => 0.5), 'wind', canPlay, () => 0.5);
    const breeze = groupKeys(mix, 'wind#1')[0];
    const robin = SOUNDS.find((s) => s.id === 'birds-robin-song')!;
    const log = new PerformanceLog();
    log.loop(breeze, { time: 0, offset: 12.5 });
    log.restart(breeze, 'frequency', { time: 0, value: 400 });
    log.glide(breeze, 'frequency', [{ time: 70, value: 300 }]);
    log.restart(breeze, 'level', { time: 0, value: 0.5 });
    const full = makeComposition(
      input({
        groups: mix,
        beds: [{ key: breeze, start: 0, end: 60 }],
        mixes: addMix(addMix([], mix, [], 0), setGroupLevel(mix, 'wind#1', 20), [breeze], 45),
        performance: (from) => ({ sampleRate: 44100, beds: log.since(from) }),
        soundOf: (id) => SOUNDS.find((s) => s.id === id),
      }),
    );
    const read = (c: object) => parseComposition(JSON.stringify(c))!.score;

    it('read back exactly', () => {
      const score = read(full)!;
      expect(score).toMatchObject({ length: 60, sampleRate: 44100, soundVersion: 'abc', calls: [call], beds: log.since(0) });
      expect(score.mixes).toEqual(full.performance!.mixes);
      expect(score.spans).toEqual([{ key: breeze, start: 0, end: 60 }]);
      expect(score.notes).toEqual([{ time: 40, text: 'too busy here' }]);
      expect(score.skipped).toBe(0);
    });

    it('play the mixes as live ones do', () => {
      const { voices } = toReplay(read(full)!);
      expect(voices.map((v) => v.time)).toEqual([0, 45]);
      expect(voices[1].voices.find((v) => v.key === breeze)?.mix).toMatchObject({ level: 20 });
      expect(voices[1].voices.find((v) => v.key !== breeze)?.mix.muted).toBe(true);
    });

    it('find a clip by its file, and leave out one that is gone', () => {
      const file = robin.type === 'call' ? robin.files[3] : '';
      expect(read({ ...full, calls: [{ ...full.calls[0], clip: 1, file }] })!.calls[0].clip).toBe(3);
      expect(read({ ...full, calls: [{ ...full.calls[0], file: 'sounds/gone.ogg' }] })!.calls).toEqual([]);
    });

    it('have none when made before it was recorded, or damaged', () => {
      const p = full.performance!;
      expect(read({ ...full, performance: undefined })).toBe(null);
      expect(read({ ...full, performance: { ...p, sampleRate: 'x' } })).toBe(null);
      expect(read({ ...full, performance: { ...p, mixes: [] } })).toBe(null);
      expect(read({ ...full, length: -1 })).toBe(null);
      const odd = read({
        ...full,
        calls: [null, 5, { ...full.calls[0], rate: 0 }, { ...full.calls[0], time: '1' }, { ...full.calls[0], key: 'x' }],
        performance: { ...p, beds: [null, { key: breeze, loops: 'x', frequency: [[5, 400], [2, 300], [6, -1], 'x'], level: null }] },
      })!;
      expect(odd.calls).toEqual([]);
      expect(odd.skipped).toBe(3);
      expect(odd.beds).toEqual([{ key: breeze, loops: [], frequency: [{ time: 5, value: 400 }], level: [] }]);
    });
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
