// Each sound's story over the rounds, and how the listener's ratings line up with the judge's
// scores and the agent's own ratings. Pure, so it can be tested.

import { entryOf, failedChecks, finished, heardIn, roundOf, stateOf, type LabData, type Score, type SelfRating, type SoundFeedback, type SoundState } from './model';

/** One sound in one round. */
export interface Moment {
  n: number;
  /** The round whose version was playing, if the sound could be heard. */
  version?: number;
  /** This round made a new version (round 0 made the first). */
  changed: boolean;
  /** What the listener said in this round. */
  said?: SoundFeedback;
  /** The agent's rating of the version playing, given when it made it. */
  self?: SelfRating;
  /** The judge's scores of the version playing. */
  score?: Score;
  /** Lesson checks the version playing failed. */
  failed: string[];
  /** A finished mark stands for the version playing. */
  finished: boolean;
}

export function timelineOf(data: LabData, id: string): Moment[] {
  return data.rounds.map(({ n }) => {
    const version = heardIn(data, n, id);
    const of = version ?? -1;
    return {
      n,
      version,
      changed: version === n,
      said: entryOf(data, n, id),
      self: roundOf(data, of)?.self?.[id],
      score: data.scores[of]?.[id],
      failed: version === undefined ? [] : failedChecks(data, version, id),
      finished: version !== undefined && Boolean(finished(data, n, id)?.stands),
    };
  });
}

export interface SoundRow {
  id: string;
  name: string;
  group: string;
  state: SoundState;
  moments: Moment[];
}

/** Every sound with its rounds, by group, the retired ones last. */
export function grid(data: LabData): SoundRow[] {
  const rows = Object.entries(data.sounds).map(([id, sound]) => ({ id, name: sound.name, group: sound.group, state: stateOf(data, id), moments: timelineOf(data, id) }));
  return [...rows.filter((r) => r.state.kind !== 'retired'), ...rows.filter((r) => r.state.kind === 'retired')];
}

/** How many sounds stand in each state now. */
export function tally(data: LabData): Record<SoundState['kind'], number> {
  const counts = { finished: 0, open: 0, waiting: 0, retired: 0 };
  for (const id of Object.keys(data.sounds)) counts[stateOf(data, id).kind]++;
  return counts;
}

export interface RoundStats {
  n: number;
  /** The listener's ratings in this round. */
  ratings: number[];
  mean: number | null;
  /** Sounds that could be heard, and of those, how many stood finished. */
  playing: number;
  finished: number;
}

export function roundStats(data: LabData): RoundStats[] {
  const ids = Object.keys(data.sounds);
  return data.rounds.map(({ n }) => {
    const ratings = ids.map((id) => entryOf(data, n, id)?.rating).filter((r): r is number => typeof r === 'number');
    const playing = ids.filter((id) => heardIn(data, n, id) !== undefined);
    return {
      n,
      ratings,
      mean: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      playing: playing.length,
      finished: playing.filter((id) => finished(data, n, id)?.stands).length,
    };
  });
}

/** What a listener's rating can be set against. */
export type Measure = 'margin' | 'ref' | 'spec' | 'spikes' | 'self';

export const MEASURES: Record<Measure, { label: string; about: string }> = {
  margin: { label: "Judge's margin", about: 'how much closer the audio model hears it to its description than to the nearest unwanted one' },
  ref: { label: 'Like real recordings', about: 'closeness to the real recordings, where 1 is as close as they are to each other' },
  spec: { label: 'Spectrum distance, dB', about: 'average distance of its third-octave spectrum from the real recordings; lower is closer' },
  spikes: { label: 'Spikes per second', about: 'hits more than 18 dB above their surroundings' },
  self: { label: "Agent's own rating", about: 'what the agent rated the version when it made it' },
};

/** One rating of the listener's, beside the measure of the version they rated. */
export interface Pair {
  id: string;
  /** The round they rated it in, and the round of the version they heard. */
  n: number;
  version: number;
  x: number;
  rating: number;
}

export function pairs(data: LabData, measure: Measure): Pair[] {
  const out: Pair[] = [];
  for (const id of Object.keys(data.sounds)) {
    for (const m of timelineOf(data, id)) {
      const rating = m.said?.rating;
      if (rating === undefined || m.version === undefined) continue;
      const x = measure === 'self' ? m.self?.rating : m.score?.[measure];
      if (typeof x === 'number' && Number.isFinite(x)) out.push({ id, n: m.n, version: m.version, x, rating });
    }
  }
  return out;
}

/** Pearson's correlation, or null for fewer than three pairs or no spread. */
export function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const my = ys.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}

/** A plain reading of a correlation. */
export function strength(r: number): string {
  const a = Math.abs(r);
  const how = a < 0.2 ? 'no clear' : a < 0.4 ? 'a weak' : a < 0.7 ? 'a moderate' : 'a strong';
  return a < 0.2 ? 'no clear link' : `${how} ${r > 0 ? 'positive' : 'negative'} link`;
}

/** A note cut to its first words. */
export function snippet(text: string | undefined, max = 90): string {
  const flat = (text ?? '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 15))}…`;
}
