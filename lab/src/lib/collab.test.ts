import { describe, expect, it } from 'vitest';
import { answerOf, arrange, newPinId, openQuestions, pinsOf, usable } from './collab';
import type { LabData, Question } from './model';
import { href, momentText, parseMoment, parseRoute } from './route';
import questionsFile from '../../questions.json';
import rounds from '../../rounds.json';

const ask = (over: Partial<Question> = {}): Question => ({ id: 'q1', round: 2, sound: 'a', ask: 'Which?', options: [{ key: 'x', source: '1' }, { key: 'y', source: '0' }], ...over });

function lab(): LabData {
  return {
    sounds: { a: { name: 'A', group: 'G' } },
    rounds: [
      { n: 0, commit: '', date: '', title: '', summary: '', changes: {} },
      { n: 1, commit: '', date: '', title: '', summary: '', changes: { a: 'x' } },
      { n: 2, commit: '', date: '', title: '', summary: '', changes: {} },
    ],
    audio: { 0: ['a'], 1: ['a'] },
    scores: {},
    critic: {},
    feedback: {
      1: { note: '', sounds: {}, pins: [{ id: 'p2', sound: 'a', source: '1', at: 9, note: 'late' }, { id: 'p1', sound: 'a', source: '1', at: 2, end: 3, note: 'click' }] },
      2: { note: '', sounds: {}, pins: [{ id: 'p3', sound: 'a', source: '0', at: 1, note: 'hiss' }] },
    },
    notes: '',
    references: {},
    ranges: {},
    compositions: [],
    candidates: {},
    verdicts: {}, clipNotes: {},
    questions: [ask(), ask({ id: 'q2', round: 1 }), ask({ id: 'bad', options: [{ key: 'x', source: '7' }] })],
  };
}

describe('collaboration', () => {
  it('gathers the pins on a sound in order', () => {
    expect(pinsOf(lab(), 'a').map((p) => [p.id, p.round])).toEqual([['p1', 1], ['p2', 1], ['p3', 2]]);
    expect(newPinId(0, () => 0)).toBe('p00');
    expect(newPinId(1e12, () => 0.5)).toMatch(/^p[a-z0-9]+$/);
  });

  it('knows which questions are open', () => {
    const data = lab();
    expect(usable(data, data.questions[2])).toBe(false);
    expect(openQuestions(data).map((q) => q.id)).toEqual(['q1', 'q2']);
    data.feedback[2].answers = { q1: { choice: 'x' } };
    expect(answerOf(data, data.questions[0])).toEqual({ choice: 'x' });
    expect(openQuestions(data).map((q) => q.id)).toEqual(['q2']);
    data.feedback[2].answers = { q1: {} };
    expect(openQuestions(data).map((q) => q.id)).toEqual(['q1', 'q2']);
  });

  it('shuffles blind questions the same way every time', () => {
    const plain = arrange(ask());
    expect(plain.map((o) => [o.letter, o.key])).toEqual([['A', 'x'], ['B', 'y']]);
    const orders = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => arrange(ask({ id, blind: true })).map((o) => o.key).join()));
    expect(orders).toEqual(new Set(['x,y', 'y,x']));
    expect(arrange(ask({ id: 'a', blind: true }))).toEqual(arrange(ask({ id: 'a', blind: true })));
  });

  it('puts a moment in the viewer address', () => {
    expect(parseMoment('12.5')).toEqual({ at: 12.5 });
    expect(parseMoment('12.5-15')).toEqual({ at: 12.5, end: 15 });
    expect(parseMoment('15-12')).toEqual({ at: 15 });
    expect(parseMoment('x')).toBeUndefined();
    expect(momentText({ at: 1.23456, end: 2 })).toBe('1.23-2');
    const route = { page: 'view' as const, id: 'a', sources: [{ round: 1 }], moment: { at: 2, end: 3.5 } };
    expect(href(route)).toBe('#view/a/1/2-3.5');
    expect(parseRoute(href(route), [0, 1], ['a'])).toEqual(route);
    expect(parseRoute('#questions', [0], ['a'])).toEqual({ page: 'questions' });
    expect(parseRoute('#sessions', [0], ['a'])).toEqual({ page: 'sessions' });
    expect(href({ page: 'clips' })).toBe('#clips');
  });

  it("has agents' questions the lab can show", () => {
    const sounds = rounds.sounds as Record<string, unknown>;
    for (const q of questionsFile.questions as Question[]) {
      expect(sounds[q.sound], q.id).toBeTruthy();
      expect(rounds.rounds.some((r) => r.n === q.round), q.id).toBe(true);
      expect(new Set(q.options.map((o) => o.key)).size, q.id).toBe(q.options.length);
      expect(q.options.every((o) => !['same', 'unsure'].includes(o.key)), q.id).toBe(true);
    }
  });
});
