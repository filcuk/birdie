// What the lab knows, as written by agents (rounds, scores, critic) and the listener (feedback),
// and the questions every page asks of it. Pure, so it can be tested.

import type { ClipNote } from './clip-notes';
import type { Candidate, CandidateVerdict } from './verdicts';

export const RATINGS: Record<number, string> = { 1: 'Bad', 2: 'Poor', 3: 'Getting there', 4: 'Good', 5: 'Perfect' };

export interface SoundInfo {
  name: string;
  group: string;
  /** Why it is no longer played, if it is not. */
  retired?: string;
  /** The kind of real recordings it is measured against (`input/reference/<kind>`). */
  reference?: string;
}

export interface SelfRating {
  rating: number;
  note: string;
}

export interface Round {
  n: number;
  commit: string | null;
  date: string;
  title: string;
  summary: string;
  /** What is different to the ear, by sound. */
  changes: Record<string, string>;
  /** The agent's own rating of its changes. */
  self?: Record<string, SelfRating>;
  /** A fresh start: the listener reviews every sound again, and finished marks from before no longer count. */
  review?: boolean;
  /** What each rating means, from this round on. */
  scale?: Record<string, string>;
}

export interface SoundFeedback {
  rating?: number;
  note?: string;
  done?: boolean;
}

export interface RoundFeedback {
  note: string;
  sounds: Record<string, SoundFeedback>;
  /** Notes pinned to a moment or stretch of one version. */
  pins?: Pin[];
  /** Answers to the agent's questions, by question. */
  answers?: Record<string, Answer>;
}

/** A note on a moment, or a stretch, of one version of a sound or a real recording. */
export interface Pin {
  id: string;
  sound: string;
  /** The source pinned, as in the viewer's address: 7, or stream~187293.wav. */
  source: string;
  at: number;
  end?: number;
  note: string;
}

export interface Answer {
  /** An option's key, `same` or `unsure`. */
  choice?: string;
  note?: string;
}

/** Something the agent asks the listener, written by agents to `lab/questions.json`. */
export interface Question {
  id: string;
  /** The round it is asked in; the answer is kept with that round's feedback. */
  round: number;
  sound: string;
  ask: string;
  /** Why it matters, or what the agent will do with the answer. */
  why?: string;
  /** Versions or recordings to choose between, by source as in the viewer's address. */
  options: { key: string; source: string }[];
  /** A stretch to listen to, in seconds. */
  stretch?: [number, number];
  /** Options are shuffled and their names hidden until answered. */
  blind?: boolean;
}

/** Scores from `scripts/judge_sounds.py`. */
export interface Score {
  want: number;
  bad: number;
  'closest unwanted': string;
  margin: number;
  ref?: number;
  spec?: number;
  spikes?: number;
  'highest spike'?: number;
}

/** One lesson check from `scripts/critic.py`. */
export interface Check {
  value: number;
  range: [number, number];
  state: 'ok' | 'low' | 'high';
}

export interface LabData {
  sounds: Record<string, SoundInfo>;
  rounds: Round[];
  /** Sounds with audio on this computer, by round. */
  audio: Record<string, string[]>;
  scores: Record<string, Record<string, Score>>;
  critic: Record<string, Record<string, { checks: Record<string, Check> }>>;
  feedback: Record<string, RoundFeedback>;
  notes: string;
  /** Real recordings on this computer, by kind. */
  references: Record<string, string[]>;
  /** The critic's 10th to 90th percentile of the real recordings, by kind and check. */
  ranges: Record<string, Record<string, [number, number]>>;
  questions: Question[];
  /** Compositions downloaded from the app, put in `input/compositions/`, as text. */
  compositions: { name: string; text: string }[];
  /** Recordings proposed for the app, by voice ID (`input/candidates/`). */
  candidates: Record<string, Candidate>;
  /** The listener's verdicts on them, kept in feedback.json under `candidates`. */
  verdicts: Record<string, CandidateVerdict>;
  /** The listener's reports and notes on the app's recorded clips, by voice, kept in feedback.json under `clips`. */
  clipNotes: Record<string, ClipNote[]>;
}

export const latestRound = (data: LabData) => data.rounds.at(-1)!.n;

export const roundOf = (data: LabData, n: number) => data.rounds.find((r) => r.n === n);

export const entryOf = (data: LabData, n: number, id: string): SoundFeedback | undefined => data.feedback[n]?.sounds?.[id];

export const hasAudio = (data: LabData, n: number, id: string) => data.audio[n]?.includes(id) ?? false;

/** The round whose version of a sound was playing in round n. */
export function versionAt(data: LabData, n: number, id: string): number | undefined {
  return data.rounds.findLast((r) => r.n <= n && (r.n === 0 ? hasAudio(data, 0, id) : Boolean(r.changes[id])))?.n;
}

/** The last round before n where the listener said something about a sound. */
export const lastSaid = (data: LabData, n: number, id: string) => data.rounds.findLast((r) => r.n < n && entryOf(data, r.n, id))?.n;

/** The latest round up to n that started a fresh review of every sound; 0 if none did. */
export const reviewStart = (data: LabData, n: number) => data.rounds.findLast((r) => r.n <= n && r.review)?.n ?? 0;

/** What each rating means in round n, if it was ever written down. */
export const scaleAt = (data: LabData, n: number) => data.rounds.findLast((r) => r.n <= n && r.scale)?.scale;

/** The listener has rated a sound in round n itself. */
export const ratedIn = (data: LabData, n: number, id: string) => entryOf(data, n, id)?.rating !== undefined;

/**
 * The latest finished mark up to round n, and whether it still stands for the version playing then.
 * Marks from before a fresh review do not count.
 */
export function finished(data: LabData, n: number, id: string): { stands: boolean } | null {
  const since = reviewStart(data, n);
  const marked = data.rounds.findLast((r) => r.n >= since && r.n <= n && entryOf(data, r.n, id)?.done !== undefined);
  if (!marked || !entryOf(data, marked.n, id)!.done) return null;
  return { stands: marked.n >= (versionAt(data, n, id) ?? 0) };
}

export type SoundState = { kind: 'finished' | 'open' | 'waiting' | 'retired'; label: string; attention: boolean };

/** Where a sound stands now: finished, open, or waiting for the listener. */
export function stateOf(data: LabData, id: string): SoundState {
  const retired = data.sounds[id].retired;
  if (retired) return { kind: 'retired', label: retired, attention: false };
  const latest = latestRound(data);
  const version = versionAt(data, latest, id) ?? 0;
  const review = reviewStart(data, latest);
  const mark = finished(data, latest, id);
  if (mark?.stands) return { kind: 'finished', label: 'Finished', attention: false };
  if (mark) return { kind: 'waiting', label: `Changed in round ${version}, after you marked it finished`, attention: true };
  if (data.rounds.some((r) => r.n >= Math.max(version, review) && entryOf(data, r.n, id))) return { kind: 'open', label: 'Open', attention: false };
  if (review && review >= version) return { kind: 'waiting', label: 'Waiting for your review', attention: true };
  return { kind: 'waiting', label: `No feedback since it changed in round ${version}`, attention: true };
}

/** The version of a sound playing in round n, if it could be heard then. */
export const heardIn = (data: LabData, n: number, id: string) => (data.sounds[id].retired && n > 0 ? undefined : versionAt(data, n, id));

/** Sounds that can be heard in round n: changed ones first, then the rest. */
export function soundsIn(data: LabData, n: number): { changed: string[]; unchanged: string[] } {
  const round = roundOf(data, n);
  const playable = Object.keys(data.sounds).filter((id) => versionAt(data, n, id) !== undefined && !(data.sounds[id].retired && n > 0));
  const changed = n === 0 ? playable : playable.filter((id) => round?.changes[id]);
  return { changed, unchanged: playable.filter((id) => !changed.includes(id)) };
}

/**
 * Sounds in round n that still need the listener's rating: changed in it (or all, in a fresh
 * review), not rated or finished since, and not replaced by a newer version or retired.
 */
export function toReview(data: LabData, n: number): string[] {
  if (n === 0) return [];
  const { changed, unchanged } = soundsIn(data, n);
  const latest = latestRound(data);
  return (roundOf(data, n)?.review ? [...changed, ...unchanged] : changed).filter(
    (id) =>
      !data.sounds[id].retired &&
      versionAt(data, latest, id) === versionAt(data, n, id) &&
      !finished(data, latest, id)?.stands &&
      !data.rounds.some((r) => r.n >= n && ratedIn(data, r.n, id)),
  );
}

/** Lesson checks that failed for a sound in a round. */
export function failedChecks(data: LabData, n: number, id: string): string[] {
  return Object.entries(data.critic[n]?.[id]?.checks ?? {})
    .filter(([, c]) => c.state !== 'ok')
    .map(([name, c]) => `${name} ${c.state}`);
}

/** The listener's feedback for a round, created when first written to. */
export function roundFeedback(data: LabData, n: number): RoundFeedback {
  return (data.feedback[n] ??= { note: '', sounds: {} });
}

// What the viewer can show: a version from a round, or a real recording.

export type Source = { round: number } | { kind: string; file: string };

export const MAX_SOURCES = 4;

/** A short name for the address: 7, or stream~187293.wav. */
export const sourceKey = (s: Source) => ('round' in s ? String(s.round) : `${s.kind}~${s.file}`);

export function parseSource(token: string): Source | null {
  if (/^\d+$/.test(token)) return { round: Number(token) };
  const [kind, file, ...rest] = token.split('~');
  return kind && file && !rest.length ? { kind, file } : null;
}

export const sourceUrl = (s: Source, id: string) =>
  'round' in s ? `/api/audio/${s.round}/${id}.ogg` : `/api/reference/${encodeURIComponent(s.kind)}/${encodeURIComponent(s.file)}`;

export const sourceLabel = (s: Source) => ('round' in s ? (s.round === 0 ? 'Start' : `Round ${s.round}`) : `Real ${s.kind} ${s.file.replace(/\.\w+$/, '')}`);

/** Rounds with their own version of a sound, and audio of it on this computer. */
export const versionsOf = (data: LabData, id: string) => data.rounds.filter((r) => versionAt(data, r.n, id) === r.n && hasAudio(data, r.n, id)).map((r) => r.n);

/** The sources that can be shown: known versions and recordings, each once, at most four. */
export function usableSources(data: LabData, id: string, sources: Source[]): Source[] {
  const versions = versionsOf(data, id);
  const seen = new Set<string>();
  return sources
    .filter((s) => ('round' in s ? versions.includes(s.round) : (data.references[s.kind] ?? []).includes(s.file)))
    .filter((s) => !seen.has(sourceKey(s)) && seen.add(sourceKey(s)))
    .slice(0, MAX_SOURCES);
}

/**
 * Colour slots that follow each source: one already shown keeps its slot, a new one takes the
 * lowest free slot, and removing one repaints no other.
 */
export function assignSlots(previous: Map<string, number>, keys: string[]): Map<string, number> {
  const next = new Map([...previous].filter(([key]) => keys.includes(key)));
  for (const key of keys) {
    if (next.has(key)) continue;
    const used = new Set(next.values());
    let slot = 0;
    while (used.has(slot)) slot++;
    next.set(key, slot);
  }
  return next;
}
