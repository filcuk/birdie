import { describe, expect, it } from 'vitest';
import feedbackFile from '../../feedback.json';
import { applyVerdict, needsYou, publicListing, roundsOnly, standing, type Candidate } from './verdicts';

// A copy of the listener's real feedback: the file itself is never written.
const copy = (): Record<string, unknown> => structuredClone(feedbackFile) as Record<string, unknown>;
const rounds = (all: Record<string, unknown>) => JSON.stringify(roundsOnly(all));

const clip = (voice: string, n: number) => ({ file: `${voice}/${n}.ogg`, start: n, length: 1, clear: 30, cleaned: `${voice}/${n}-clean.ogg`, cleanClear: 33 });
const bird = (voice: string): Candidate => ({
  voice, species: voice, origin: 'Europe', file: `${voice}.ogg`, recordist: 'R', url: 'u', licence: 'CC BY 4.0', recorded: '', shelfmark: '',
  listen: '', doubts: '', clips: [clip(voice, 1), clip(voice, 2)], bar: 25,
});
/** Not a bird: no cleaned clips and no bar. */
const thunder: Candidate = { ...bird('thunder'), origin: 'Storm', bar: null, cleanBand: null, clips: [{ file: 'thunder/1.ogg', start: 1, length: 9, clear: 5 }] };
const listing = { owl: bird('owl'), lark: bird('lark'), thunder };

describe('candidate verdicts', () => {
  it('keeps and rejects birds and clips without touching the rounds', () => {
    const all = copy();
    delete all.candidates;
    const before = rounds(all);
    applyVerdict(all, listing, { voice: 'owl', verdict: 'keep' });
    applyVerdict(all, listing, { voice: 'owl', clip: 'owl/1.ogg', verdict: 'reject' });
    applyVerdict(all, listing, { voice: 'owl', clip: 'owl/2.ogg', verdict: 'clean' });
    applyVerdict(all, listing, { voice: 'lark', note: '  a wren behind it  ' });
    expect(all.candidates).toEqual({
      owl: { verdict: 'keep', clips: { 'owl/1.ogg': 'reject', 'owl/2.ogg': 'clean' } },
      lark: { note: 'a wren behind it' },
    });
    expect(rounds(all)).toBe(before);
  });

  it('takes verdicts back and leaves no empty entries', () => {
    const all = copy();
    delete all.candidates;
    applyVerdict(all, listing, { voice: 'owl', verdict: 'reject' });
    applyVerdict(all, listing, { voice: 'owl', clip: 'owl/1.ogg', verdict: 'keep' });
    applyVerdict(all, listing, { voice: 'owl', clip: 'owl/1.ogg', verdict: null });
    expect(all.candidates).toEqual({ owl: { verdict: 'reject' } });
    applyVerdict(all, listing, { voice: 'owl', verdict: null });
    expect(all).not.toHaveProperty('candidates');
    applyVerdict(all, listing, { voice: 'lark', note: 'x' });
    applyVerdict(all, listing, { voice: 'lark', note: ' ' });
    expect(all).not.toHaveProperty('candidates');
  });

  it('keeps the verdicts already given on other birds', () => {
    const all = copy();
    const others = structuredClone(all.candidates ?? {});
    applyVerdict(all, listing, { voice: 'owl', verdict: 'keep' });
    expect(all.candidates).toEqual({ ...others, owl: { verdict: 'keep' } });
  });

  it('refuses unknown birds, clips and verdicts', () => {
    const all = copy();
    const before = JSON.stringify(all);
    expect(() => applyVerdict(all, listing, { voice: 'dodo', verdict: 'keep' })).toThrow('Unknown candidate');
    expect(() => applyVerdict(all, listing, { voice: 'constructor', verdict: 'keep' })).toThrow('Unknown candidate');
    expect(() => applyVerdict(all, listing, { voice: 'owl', clip: 'lark/1.ogg', verdict: 'keep' })).toThrow('Unknown clip');
    expect(() => applyVerdict(all, listing, { voice: 'owl', verdict: 'maybe' as 'keep' })).toThrow('Unknown verdict');
    // Cleaned is a choice between a clip's two versions, not a verdict on the bird.
    expect(() => applyVerdict(all, listing, { voice: 'owl', verdict: 'clean' })).toThrow('Unknown verdict');
    expect(JSON.stringify(all)).toBe(before);
  });

  it('keeps a sound that is not a bird, but never a cleaned clip it does not have', () => {
    const all = copy();
    delete all.candidates;
    applyVerdict(all, listing, { voice: 'thunder', verdict: 'keep' });
    applyVerdict(all, listing, { voice: 'thunder', clip: 'thunder/1.ogg', verdict: 'keep' });
    expect(() => applyVerdict(all, listing, { voice: 'thunder', clip: 'thunder/1.ogg', verdict: 'clean' })).toThrow('No cleaned clip');
    expect(all.candidates).toEqual({ thunder: { verdict: 'keep', clips: { 'thunder/1.ogg': 'keep' } } });
  });

  it('knows what still needs the listener', () => {
    expect(standing(listing.owl, undefined)).toBe('open');
    expect(standing(listing.owl, { note: 'clean it' })).toBe('open');
    expect(standing(listing.owl, { verdict: 'reject' })).toBe('rejected');
    // Kept, but not whether cleaned or as recorded.
    expect(standing(listing.owl, { verdict: 'keep' })).toBe('choose');
    expect(standing(listing.owl, { verdict: 'keep', clips: { 'owl/1.ogg': 'clean' } })).toBe('kept');
    expect(standing(thunder, { verdict: 'keep' })).toBe('kept');
    expect(standing({ ...listing.owl, clips: [] }, undefined)).toBe('empty');
    expect((['open', 'choose', 'kept', 'rejected', 'empty'] as const).filter(needsYou)).toEqual(['open', 'choose']);
  });

  it('gives the rest of the lab the rounds only', () => {
    const all = copy();
    applyVerdict(all, listing, { voice: 'owl', verdict: 'keep' });
    const only = roundsOnly(all);
    expect(only).not.toHaveProperty('candidates');
    expect(Object.keys(only).every((n) => /^\d+$/.test(n))).toBe(true);
  });

  it('leaves out what only the cutting needs', () => {
    const raw = { owl: { ...bird('owl'), cut: { signature: 'x', files: [], starts: [] } } };
    expect(publicListing(raw)).toEqual({ owl: bird('owl') });
  });
});

describe('the other lab pages with candidates in the feedback', () => {
  it('read the real rounds as before', async () => {
    const [{ default: roundsFile }, { default: questionsFile }, { default: scores }, { default: critic }] = await Promise.all([
      import('../../rounds.json'), import('../../questions.json'), import('../../scores.json'), import('../../critic.json'),
    ]);
    const { grid, roundStats, tally } = await import('./trends');
    const { openQuestions, pinsOf } = await import('./collab');
    const { roundFeedback } = await import('./model');
    const all = copy();
    applyVerdict(all, listing, { voice: 'owl', verdict: 'keep' });
    const data = (feedback: unknown) => ({
      ...(roundsFile as object), audio: {}, scores, critic, feedback, notes: '', references: {}, ranges: {}, compositions: [],
      questions: (questionsFile as { questions?: unknown[] }).questions ?? [], candidates: listing, verdicts: all.candidates,
    }) as unknown as import('./model').LabData;
    const plain = copy();
    delete plain.candidates;
    const withKey = data(roundsOnly(all));
    const without = data(plain);
    expect(grid(withKey)).toEqual(grid(without));
    expect(tally(withKey)).toEqual(tally(without));
    expect(roundStats(withKey)).toEqual(roundStats(without));
    expect(openQuestions(withKey)).toEqual(openQuestions(without));
    const ids = Object.keys((roundsFile as { sounds: object }).sounds);
    for (const id of ids) expect(pinsOf(withKey, id)).toEqual(pinsOf(without, id));
    const last = (roundsFile as { rounds: { n: number }[] }).rounds.at(-1)!.n;
    expect(roundFeedback(withKey, last)).toEqual(roundFeedback(without, last));
  });
});

describe('candidate clip addresses', () => {
  it('reach both versions of a clip', async () => {
    const { clipUrl } = await import('./clips');
    expect(clipUrl('candidates/birds-cuckoo-call/1.ogg')).toBe('/api/candidate/birds-cuckoo-call/1.ogg');
    expect(clipUrl('candidates/birds-cuckoo-call/1-clean.ogg')).toBe('/api/candidate/birds-cuckoo-call/1-clean.ogg');
    expect(clipUrl('candidates/birds-blackcap-song-2/3-clean.ogg')).toBe('/api/candidate/birds-blackcap-song-2/3-clean.ogg');
    expect(clipUrl('candidates/birds-cuckoo-call/../x.ogg')).toBeNull();
  });
});
