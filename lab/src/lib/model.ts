// What the lab knows, as written by agents (rounds, scores, critic) and the listener (feedback),
// and the questions every page asks of it. Pure, so it can be tested.

export const RATINGS: Record<number, string> = { 1: 'Bad', 2: 'Poor', 3: 'Getting there', 4: 'Good', 5: 'Perfect' };

export interface SoundInfo {
  name: string;
  group: string;
  /** Why it is no longer played, if it is not. */
  retired?: string;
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
}

export interface SoundFeedback {
  rating?: number;
  note?: string;
  done?: boolean;
}

export interface RoundFeedback {
  note: string;
  sounds: Record<string, SoundFeedback>;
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

/** The latest finished mark up to round n, and whether it still stands for the version playing then. */
export function finished(data: LabData, n: number, id: string): { stands: boolean } | null {
  const marked = data.rounds.findLast((r) => r.n <= n && entryOf(data, r.n, id)?.done !== undefined);
  if (!marked || !entryOf(data, marked.n, id)!.done) return null;
  return { stands: marked.n >= (versionAt(data, n, id) ?? 0) };
}

export type SoundState = { label: string; attention: boolean };

/** Where a sound stands now: finished, open, or waiting for the listener. */
export function stateOf(data: LabData, id: string): SoundState {
  const retired = data.sounds[id].retired;
  if (retired) return { label: retired, attention: false };
  const latest = latestRound(data);
  const version = versionAt(data, latest, id) ?? 0;
  const mark = finished(data, latest, id);
  if (mark) return mark.stands ? { label: 'Finished', attention: false } : { label: `Changed in round ${version}, after you marked it finished`, attention: true };
  if (data.rounds.some((r) => r.n >= version && entryOf(data, r.n, id))) return { label: 'Open', attention: false };
  return { label: `No feedback since it changed in round ${version}`, attention: true };
}

/** Sounds that can be heard in round n: changed ones first, then the rest. */
export function soundsIn(data: LabData, n: number): { changed: string[]; unchanged: string[] } {
  const round = roundOf(data, n);
  const playable = Object.keys(data.sounds).filter((id) => versionAt(data, n, id) !== undefined && !(data.sounds[id].retired && n > 0));
  const changed = n === 0 ? playable : playable.filter((id) => round?.changes[id]);
  return { changed, unchanged: playable.filter((id) => !changed.includes(id)) };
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
