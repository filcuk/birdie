import { describe, expect, it, vi } from 'vitest';
import { parseMarkdown } from './markdown';
import { failedChecks, finished, lastSaid, soundsIn, stateOf, versionAt, type LabData } from './model';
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
    expect(stateOf(data, 'a')).toEqual({ label: 'Finished', attention: false });
    expect(stateOf(data, 'b').attention).toBe(true);
    expect(stateOf(data, 'old').label).toBe('Gone');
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
    expect(parseRoute('#view/1/a', [0, 1], ['a'])).toEqual({ page: 'view', n: 1, id: 'a' });
    expect(parseRoute('#view/5/a', [0, 1], ['a'])).toEqual({ page: 'round', n: 1 });
    expect(href({ page: 'view', n: 1, id: 'a' })).toBe('#view/1/a');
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
