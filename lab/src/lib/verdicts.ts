// The listener's verdicts on candidate recordings: proposed for the app, cut by
// `scripts/prepare_clips.py --candidates` into input/candidates/. They are kept in feedback.json under
// `candidates`, beside the rounds, so everything that walks the rounds must leave that key out.

export type Verdict = 'keep' | 'reject';
/** On a clip, `clean` keeps its noise-reduced version. */
export type ClipVerdict = Verdict | 'clean';

export interface CandidateClip {
  /** Under input/candidates/, as `<voice>/<n>.ogg`. */
  file: string;
  /** Start in the source recording, in seconds. */
  start: number;
  length: number;
  /** dB above the recording's background. */
  clear: number;
  /** The same clip with the steady background noise reduced, as `<voice>/<n>-clean.ogg`. Birds only. */
  cleaned?: string;
  /** dB above the background once cleaned. */
  cleanClear?: number;
}

/** A candidate as listed in input/candidates/candidates.json. */
export interface Candidate {
  voice: string;
  /** The species, or what the sound is. */
  species: string;
  /** Where the bird is from, or the catalogue group another sound would join. */
  origin: string;
  file: string;
  recordist: string;
  url: string;
  licence: string;
  recorded: string;
  shelfmark: string;
  /** What a species sounds like, from a published description, or what to judge in another sound. */
  listen: string;
  doubts: string;
  /** Every clip found, the noisy ones included. */
  clips: CandidateClip[];
  /** dB above the background a clip needs for the app; those under it are marked, not hidden. `null` for sounds that are not birds: rain or a murmur has no quiet to stand above. */
  bar: number | null;
  /** The band the cleaning keeps (Hz); frequencies well outside it are turned down. */
  cleanBand?: [number, number] | null;
}

export interface CandidateVerdict {
  verdict?: Verdict;
  note?: string;
  /** By clip file. */
  clips?: Record<string, ClipVerdict>;
}

/** One change from the page: the verdict or note on a candidate, or the verdict on one of its clips. `null` clears a verdict. */
export interface CandidateChange {
  voice: string;
  clip?: string;
  verdict?: ClipVerdict | null;
  note?: string;
}

/**
 * Where a candidate stands. `open`: no verdict yet. `choose`: kept, but it has cleaned clips and no clip says which
 * version to use (a cleaned version made after the verdict, for example). `empty`: no clips to judge.
 */
export type Standing = 'open' | 'choose' | 'kept' | 'rejected' | 'empty';

export function standing(c: Candidate, v: CandidateVerdict | undefined): Standing {
  if (v?.verdict === 'reject') return 'rejected';
  if (!c.clips.length) return 'empty';
  if (v?.verdict !== 'keep') return 'open';
  return c.clips.some((clip) => clip.cleaned) && !Object.keys(v.clips ?? {}).length ? 'choose' : 'kept';
}

/** Whether the listener still has something to decide. */
export const needsYou = (s: Standing) => s === 'open' || s === 'choose';

const VERDICTS: readonly unknown[] = ['keep', 'reject'];
const CLIP_VERDICTS: readonly unknown[] = [...VERDICTS, 'clean'];

/** The feedback without its `candidates` and `clips` (see clip-notes.ts) keys: the rounds only, as the rest of the lab reads it. */
export function roundsOnly<T>(all: Record<string, T>): Record<string, T> {
  const { candidates: _, clips: __, ...rounds } = all;
  return rounds;
}

/** Applies a change to the whole feedback (`all`, as in feedback.json), checked against the listing. Leaves the rounds alone. */
export function applyVerdict(all: Record<string, unknown>, listing: Record<string, Candidate>, change: CandidateChange): void {
  const candidate = Object.hasOwn(listing, change?.voice ?? '') ? listing[change.voice] : undefined;
  if (!candidate) throw new Error('Unknown candidate');
  const allowed = change.clip === undefined ? VERDICTS : CLIP_VERDICTS;
  if (change.verdict !== undefined && change.verdict !== null && !allowed.includes(change.verdict)) throw new Error('Unknown verdict');
  if (change.clip !== undefined && !candidate.clips.some((c) => c.file === change.clip)) throw new Error('Unknown clip');
  if (change.verdict === 'clean' && !candidate.clips.find((c) => c.file === change.clip)?.cleaned) throw new Error('No cleaned clip');
  const verdicts = (all.candidates ??= {}) as Record<string, CandidateVerdict>;
  const entry: CandidateVerdict = { ...verdicts[change.voice] };
  if (change.clip !== undefined) {
    const clips = { ...entry.clips };
    if (change.verdict) clips[change.clip] = change.verdict;
    else delete clips[change.clip];
    if (Object.keys(clips).length) entry.clips = clips;
    else delete entry.clips;
  } else {
    if (change.verdict) entry.verdict = change.verdict as Verdict;
    else if (change.verdict === null) delete entry.verdict;
    if (change.note !== undefined) {
      const note = String(change.note).trim().slice(0, 10_000);
      if (note) entry.note = note;
      else delete entry.note;
    }
  }
  if (Object.keys(entry).length) verdicts[change.voice] = entry;
  else delete verdicts[change.voice];
  if (!Object.keys(verdicts).length) delete all.candidates;
}

/** The listing as the page gets it: what the cutting needs to run again (`cut`) left out. */
export function publicListing(raw: Record<string, Candidate & { cut?: unknown }>): Record<string, Candidate> {
  return Object.fromEntries(Object.entries(raw).map(([voice, { cut: _, ...c }]) => [voice, c]));
}
