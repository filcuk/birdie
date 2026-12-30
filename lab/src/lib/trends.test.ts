import { describe, expect, it } from 'vitest';
import type { LabData } from './model';
import { grid, pairs, pearson, roundStats, snippet, strength, tally, timelineOf } from './trends';

const score = (margin: number, ref = 1) => ({ want: 0.3, bad: 0.3 - margin, 'closest unwanted': 'static', margin, ref, spec: 3, spikes: 0 });

function lab(): LabData {
  return {
    sounds: { a: { name: 'A', group: 'G' }, b: { name: 'B', group: 'G' }, old: { name: 'Old', group: 'G', retired: 'Gone' } },
    rounds: [
      { n: 0, commit: 'c0', date: '', title: 'Start', summary: '', changes: {} },
      { n: 1, commit: 'c1', date: '', title: 'One', summary: '', changes: { a: 'softer' }, self: { a: { rating: 4, note: 'better' } } },
      { n: 2, commit: null, date: '', title: 'Two', summary: '', changes: { b: 'new' } },
    ],
    audio: { 0: ['a', 'old'], 1: ['a'], 2: ['b'] },
    scores: { 0: { a: score(-0.1) }, 1: { a: score(0.1) }, 2: { b: score(0.2) } },
    critic: { 1: { a: { checks: { hiss: { value: 1, range: [0, 0.5], state: 'high' } } } } },
    feedback: {
      0: { note: '', sounds: { a: { rating: 2, note: 'harsh' }, old: { rating: 1 } } },
      1: { note: '', sounds: { a: { rating: 4, done: true } } },
      2: { note: '', sounds: { a: { rating: 5 }, b: { rating: 3 } } },
    },
    notes: '',
    references: {},
    ranges: {},
    questions: [],
    compositions: [],
    candidates: {},
    verdicts: {}, clipNotes: {},
  };
}

describe('trends', () => {
  it('follows a sound through the rounds', () => {
    const t = timelineOf(lab(), 'a');
    expect(t.map((m) => m.version)).toEqual([0, 1, 1]);
    expect(t.map((m) => m.changed)).toEqual([true, true, false]);
    expect(t.map((m) => m.finished)).toEqual([false, true, true]);
    expect(t[2].self?.rating).toBe(4);
    expect(t[2].score?.margin).toBe(0.1);
    expect(t[1].failed).toEqual(['hiss high']);
    expect(timelineOf(lab(), 'b')[0].version).toBeUndefined();
    expect(timelineOf(lab(), 'old').map((m) => m.version)).toEqual([0, undefined, undefined]);
  });

  it('lists retired sounds last and counts states', () => {
    const data = lab();
    expect(grid(data).map((r) => r.id)).toEqual(['a', 'b', 'old']);
    expect(tally(data)).toEqual({ finished: 1, open: 1, waiting: 0, retired: 1 });
  });

  it('sums up each round', () => {
    const stats = roundStats(lab());
    expect(stats.map((s) => s.mean)).toEqual([1.5, 4, 4]);
    expect(stats.map((s) => s.playing)).toEqual([2, 1, 2]);
    expect(stats.map((s) => s.finished)).toEqual([0, 1, 1]);
  });

  it('counts no finished marks from before a fresh review', () => {
    const data = lab();
    data.rounds.push({ n: 3, commit: null, date: '', title: 'Review', summary: '', changes: {}, review: true });
    expect(tally(data)).toEqual({ finished: 0, open: 0, waiting: 2, retired: 1 });
    expect(roundStats(data).map((s) => s.finished)).toEqual([0, 1, 1, 0]);
  });

  it('pairs ratings with the measures of the version heard', () => {
    const data = lab();
    expect(pairs(data, 'margin').map((p) => [p.id, p.n, p.version, p.x, p.rating])).toEqual([
      ['a', 0, 0, -0.1, 2],
      ['a', 1, 1, 0.1, 4],
      ['a', 2, 1, 0.1, 5],
      ['b', 2, 2, 0.2, 3],
    ]);
    expect(pairs(data, 'self').map((p) => [p.n, p.x])).toEqual([
      [1, 4],
      [2, 4],
    ]);
  });

  it('correlates', () => {
    expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
    expect(pearson([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1);
    expect(pearson([1, 2], [1, 2])).toBeNull();
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull();
    expect(strength(0.1)).toBe('no clear link');
    expect(strength(-0.5)).toBe('a moderate negative link');
  });

  it('cuts notes at a word', () => {
    expect(snippet('  short\n note ')).toBe('short note');
    expect(snippet('one two three four five', 12)).toBe('one two…');
  });
});
