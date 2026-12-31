// The listener's reports and notes on the recorded clips the app plays, kept in feedback.json under
// `clips`, beside the rounds. Clips are numbered again whenever `scripts/prepare_clips.py` finds others,
// so an entry names its clip by the source recording and the start in it, as `exclude` does. Pure, so it
// can be tested.

/** A voice in src/data/recordings.json, as far as it matters here. */
export interface RecordedVoice {
  files: string[];
  starts: number[];
  source: string;
  /** The recording of each clip, when the voice takes several. */
  sources?: string[];
  signature?: string;
  /** Put together from pieces, so its clips have no start of their own. */
  arranged?: boolean;
}

export type Recordings = Record<string, RecordedVoice>;

export interface ClipRef {
  /** Path of the clip when it was heard; its number may change later. */
  file: string;
  source: string;
  /** Start in the source recording, in seconds. */
  start: number;
  /** Set on the second (2) and later clips cut from the same start, with other ends. */
  nth?: number;
  /** Which arrangement it is, for a clip put together from pieces. */
  signature?: string;
}

export interface ClipNote extends ClipRef {
  reported?: boolean;
  note?: string;
}

/** What the listener says about one clip now; neither a report nor a note removes the entry. */
export interface ClipNoteChange {
  voice: string;
  clip: ClipRef;
  reported?: boolean;
  note?: string;
}

/** The clips of a voice as they are now, in order. */
export const refsOf = (v: RecordedVoice): ClipRef[] =>
  v.files.map((file, i) => {
    const from = (j: number) => v.sources?.[j] ?? v.source;
    const nth = v.starts.slice(0, i + 1).filter((s, j) => s === v.starts[i] && from(j) === from(i)).length;
    return { file, source: from(i), start: v.starts[i], ...(nth > 1 && { nth }), ...(v.arranged && { signature: v.signature }) };
  });

/** The same piece of the same recording, whatever its number; for an arranged clip, of the same arrangement. */
export const sameClip = (a: ClipRef, b: ClipRef) =>
  a.source === b.source && a.start === b.start && a.nth === b.nth && a.signature === b.signature;

/** The entries of a voice with one clip's replaced, or taken out when nothing is said about it any more. */
export function withNote(entries: ClipNote[], { clip, reported, note }: ClipNoteChange): ClipNote[] {
  const { file, source, start, nth, signature } = clip;
  const next: ClipNote = { file, source, start, ...(nth !== undefined && { nth }), ...(signature !== undefined && { signature }), ...(reported && { reported: true }), ...(note && { note }) };
  const at = entries.findIndex((e) => sameClip(e, clip));
  if (!next.reported && !next.note) return entries.filter((_, i) => i !== at);
  return at < 0 ? [...entries, next] : entries.map((e, i) => (i === at ? next : e));
}

/** Applies a change to the whole feedback (`all`, as in feedback.json): only on a clip the app has, or one already noted. */
export function applyClipNote(all: Record<string, unknown>, recordings: Recordings, change: ClipNoteChange): void {
  const { voice, clip } = change ?? {};
  const notes = (all.clips ?? {}) as Record<string, ClipNote[]>;
  const mine = Object.hasOwn(notes, voice ?? '') ? notes[voice] : [];
  const current = Object.hasOwn(recordings, voice ?? '') ? refsOf(recordings[voice]) : [];
  const known = clip && [...current, ...mine].find((c) => sameClip(c, clip));
  if (!known) throw new Error('Unknown clip');
  const note = String(change.note ?? '').trim().slice(0, 10_000);
  const next = withNote(mine, { voice, clip: known, reported: change.reported === true, note });
  const { [voice]: _, ...others } = notes;
  const kept = next.length ? { ...notes, [voice]: next } : others;
  if (Object.keys(kept).length) all.clips = kept;
  else delete all.clips;
}

/** Entries on clips the app no longer has: dropped, or arranged anew. */
export const goneFrom = (entries: ClipNote[], v: RecordedVoice | undefined) => {
  const current = v ? refsOf(v) : [];
  return entries.filter((e) => !current.some((c) => sameClip(c, e)));
};
