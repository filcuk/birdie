import { describe, expect, it, vi } from 'vitest';
import { parseMarkdown } from './markdown';
import {
  assignSlots,
  failedChecks,
  finished,
  lastSaid,
  ratedIn,
  parseSource,
  scaleAt,
  soundsIn,
  sourceKey,
  sourceLabel,
  sourceUrl,
  stateOf,
  toReview,
  usableSources,
  versionAt,
  versionsOf,
  type LabData,
} from './model';
import { href, parseRoute } from './route';
import { Saver } from './saver';

function lab(): LabData {
  return {
    sounds: { a: { name: 'A', group: 'G' }, b: { name: 'B', group: 'G' }, old: { name: 'Old', group: 'G', retired: 'Gone' } },
    rounds: [
      { n: 0, commit: 'c0', date: '', title: 'Start', summary: '', changes: {} },
      { n: 1, commit: 'c1', date: '', title: 'One', summary: '', changes: { a: 'softer' } },
      { n: 2, commit: null, date: '', title: 'Two', summary: '', changes: { b: 'new' } },
    ],
    audio: { 0: ['a', 'old'], 1: ['a'], 2: ['b'] },
    scores: {},
    critic: { 2: { b: { checks: { hiss: { value: 1, range: [0, 0.5], state: 'high' }, lows: { value: 0, range: [-1, 1], state: 'ok' } } } } },
    feedback: { 0: { note: '', sounds: { a: { rating: 2, note: 'harsh' } } }, 1: { note: '', sounds: { a: { done: true } } } },
    notes: '',
    references: { stream: ['1.wav', '2.wav'] },
    ranges: {},
    questions: [],
    compositions: [],
    candidates: {},
    verdicts: {}, clipNotes: {},
  };
}

describe('lab model', () => {
  it('finds the version of a sound heard in each round', () => {
    const data = lab();
    expect(versionAt(data, 0, 'a')).toBe(0);
    expect(versionAt(data, 2, 'a')).toBe(1);
    expect(versionAt(data, 1, 'b')).toBeUndefined();
    expect(versionAt(data, 2, 'b')).toBe(2);
  });

  it('knows what was said last and what is finished', () => {
    const data = lab();
    expect(lastSaid(data, 1, 'a')).toBe(0);
    expect(finished(data, 2, 'a')).toEqual({ stands: true });
    expect(stateOf(data, 'a')).toEqual({ kind: 'finished', label: 'Finished', attention: false });
    expect(stateOf(data, 'b').attention).toBe(true);
    expect(stateOf(data, 'old')).toMatchObject({ kind: 'retired', label: 'Gone' });
  });

  it('flags a finished sound that changed afterwards', () => {
    const data = lab();
    data.rounds[2].changes.a = 'changed again';
    expect(finished(data, 2, 'a')).toEqual({ stands: false });
    expect(stateOf(data, 'a').label).toMatch(/after you marked it finished/);
  });

  it('lists changed sounds first, without retired ones after the start', () => {
    const data = lab();
    expect(soundsIn(data, 0)).toEqual({ changed: ['a', 'old'], unchanged: [] });
    expect(soundsIn(data, 2)).toEqual({ changed: ['b'], unchanged: ['a'] });
    expect(failedChecks(data, 2, 'b')).toEqual(['hiss high']);
  });

  it('starts afresh at a review round, leaving earlier rounds as they were', () => {
    const data = lab();
    data.rounds.push({ n: 3, commit: null, date: '', title: 'Review', summary: '', changes: {}, review: true, scale: { 5: 'real' } });
    expect(finished(data, 2, 'a')).toEqual({ stands: true });
    expect(finished(data, 3, 'a')).toBeNull();
    expect(stateOf(data, 'a')).toEqual({ kind: 'waiting', label: 'Waiting for your review', attention: true });
    // The sound itself is still the old version.
    expect(versionAt(data, 3, 'a')).toBe(1);
    expect([scaleAt(data, 2), scaleAt(data, 3)]).toEqual([undefined, { 5: 'real' }]);

    data.feedback[3] = { note: '', sounds: { a: { rating: 4 } } };
    expect([ratedIn(data, 3, 'a'), ratedIn(data, 3, 'b')]).toEqual([true, false]);
    expect(stateOf(data, 'a').kind).toBe('open');
    data.feedback[3].sounds.a.done = true;
    expect(stateOf(data, 'a').kind).toBe('finished');

    // The review and its scale hold for the rounds after it.
    data.rounds.push({ n: 4, commit: null, date: '', title: 'Four', summary: '', changes: { b: 'softer' } });
    expect(finished(data, 4, 'a')).toEqual({ stands: true });
    expect(stateOf(data, 'b').label).toBe('No feedback since it changed in round 4');
    expect(scaleAt(data, 4)).toEqual({ 5: 'real' });
  });
});

describe('sounds to review', () => {
  it('counts the changed sounds without a rating', () => {
    const data = lab();
    expect(toReview(data, 0)).toEqual([]);
    expect(toReview(data, 2)).toEqual(['b']);
    data.feedback[2] = { note: '', sounds: { b: { note: 'only a note' } } };
    expect(toReview(data, 2)).toEqual(['b']);
    data.feedback[2].sounds.b.rating = 4;
    expect(toReview(data, 2)).toEqual([]);
  });

  it('leaves out finished sounds, older versions and those rated later', () => {
    const data = lab();
    expect(toReview(data, 1)).toEqual([]);
    data.feedback = {};
    expect(toReview(data, 1)).toEqual(['a']);
    data.feedback = { 2: { note: '', sounds: { a: { rating: 3 } } } };
    expect(toReview(data, 1)).toEqual([]);
    data.feedback = {};
    data.rounds[2].changes.a = 'again';
    expect(toReview(data, 1)).toEqual([]);
    expect(toReview(data, 2)).toEqual(['a', 'b']);
  });

  it('counts every sound in a fresh review', () => {
    const data = lab();
    data.rounds[2].review = true;
    expect(toReview(data, 2).sort()).toEqual(['a', 'b']);
  });
});

describe('routes', () => {
  it('reads and writes addresses, falling back to the latest round', () => {
    expect(parseRoute('#round/1', [0, 1, 2], ['a'])).toEqual({ page: 'round', n: 1 });
    expect(parseRoute('#round/9', [0, 1, 2], ['a'])).toEqual({ page: 'round', n: 2 });
    expect(parseRoute('', [0, 1, 2], ['a'])).toEqual({ page: 'round', n: 2 });
    expect(parseRoute('#sound/a', [0], ['a'])).toEqual({ page: 'sound', id: 'a' });
    expect(parseRoute('#sound/zz', [0], ['a'])).toEqual({ page: 'round', n: 0 });
    expect(href({ page: 'sound', id: 'a' })).toBe('#sound/a');
    expect(href({ page: 'notes' })).toBe('#notes');
    expect(parseRoute('#view/a/1+0+stream~1.wav', [0, 1], ['a'])).toEqual({ page: 'view', id: 'a', sources: [{ round: 1 }, { round: 0 }, { kind: 'stream', file: '1.wav' }] });
    expect(parseRoute('#view/a/1+bad~x~y', [0, 1], ['a'])).toEqual({ page: 'view', id: 'a', sources: [{ round: 1 }] });
    // The viewer's first addresses still open.
    expect(parseRoute('#view/1/a', [0, 1], ['a'])).toEqual({ page: 'view', id: 'a', sources: [{ round: 1 }] });
    expect(parseRoute('#view/5/a', [0, 1], ['a'])).toEqual({ page: 'round', n: 1 });
    const route = { page: 'view' as const, id: 'a', sources: [{ round: 1 }, { kind: 'stream', file: 'a b.wav' }] };
    expect(href(route)).toBe('#view/a/1+stream~a%20b.wav');
    expect(parseRoute(href(route), [0, 1], ['a'])).toEqual(route);
  });
});

describe('sources in the viewer', () => {
  it('names, addresses and labels versions and real recordings', () => {
    expect(parseSource('7')).toEqual({ round: 7 });
    expect(parseSource('stream~1.wav')).toEqual({ kind: 'stream', file: '1.wav' });
    expect(parseSource('stream')).toBeNull();
    expect(sourceKey({ kind: 'stream', file: '1.wav' })).toBe('stream~1.wav');
    expect(sourceUrl({ round: 2 }, 'b')).toBe('/api/audio/2/b.ogg');
    expect(sourceUrl({ kind: 'stream', file: 'a b.wav' }, 'b')).toBe('/api/reference/stream/a%20b.wav');
    expect([sourceLabel({ round: 0 }), sourceLabel({ round: 3 }), sourceLabel({ kind: 'stream', file: '1.wav' })]).toEqual(['Start', 'Round 3', 'Real stream 1']);
  });

  it('keeps only versions and recordings that exist, each once, at most four', () => {
    const data = lab();
    expect(versionsOf(data, 'a')).toEqual([0, 1]);
    const asked = [{ round: 1 }, { round: 2 }, { round: 1 }, { kind: 'stream', file: '1.wav' }, { kind: 'stream', file: 'x.wav' }, { round: 0 }, { kind: 'stream', file: '2.wav' }];
    expect(usableSources(data, 'a', asked).map(sourceKey)).toEqual(['1', 'stream~1.wav', '0', 'stream~2.wav']);
  });

  it('keeps each colour with its sound when others come and go', () => {
    let slots = assignSlots(new Map(), ['7', '6', 'ref']);
    expect([...slots]).toEqual([['7', 0], ['6', 1], ['ref', 2]]);
    slots = assignSlots(slots, ['7', 'ref']);
    expect(slots.get('ref')).toBe(2);
    slots = assignSlots(slots, ['7', 'ref', '5']);
    expect(slots.get('5')).toBe(1);
  });
});

describe('markdown', () => {
  it('reads headings, lists, wrapped items, code and bold, never HTML', () => {
    const blocks = parseMarkdown('# Title\n\nSome `code` and **bold**.\n\n- one\n  more\n- <b>two</b>\n\n1. first\n\n```\nx = 1\n```');
    expect(blocks.map((b) => b.kind)).toEqual(['heading', 'paragraph', 'list', 'list', 'code']);
    expect(blocks[1]).toEqual({
      kind: 'paragraph',
      inline: [
        { kind: 'text', text: 'Some ' },
        { kind: 'code', text: 'code' },
        { kind: 'text', text: ' and ' },
        { kind: 'bold', text: 'bold' },
        { kind: 'text', text: '.' },
      ],
    });
    const list = blocks[2] as Extract<(typeof blocks)[number], { kind: 'list' }>;
    expect(list.items.map((item) => item.map((p) => p.text).join(''))).toEqual(['one more', '<b>two</b>']);
    expect(blocks[3]).toMatchObject({ kind: 'list', ordered: true });
    expect(blocks[4]).toEqual({ kind: 'code', text: 'x = 1' });
  });
});

describe('saver', () => {
  it('sends the latest state once, and retries what failed with the next change', async () => {
    vi.useFakeTimers();
    const sent: unknown[] = [];
    let fail = true;
    const saver = new Saver(async (body) => {
      if (fail) throw new Error('down');
      sent.push(body);
    }, () => {});
    let value = 1;
    saver.save('x', () => ({ value }));
    value = 2;
    saver.save('x', () => ({ value }));
    await vi.advanceTimersByTimeAsync(700);
    expect(sent).toEqual([]);
    fail = false;
    saver.save('y', () => ({ other: true }));
    await vi.advanceTimersByTimeAsync(700);
    expect(sent).toEqual(expect.arrayContaining([{ value: 2 }, { other: true }]));
    expect(sent).toHaveLength(2);
    vi.useRealTimers();
  });
});
