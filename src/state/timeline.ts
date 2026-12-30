// Pure helpers for the timeline: when beds played, notes, and the composition file
// that holds the timeline, its notes, the reports and the mix, so it can be shared
// for review and loaded back in.

import type { CallEvent } from '../audio/engine';
import type { Sound } from '../data/sounds';
import { isReport, makeReport, oneLine, sameClip, type ClipReport } from './activity';
import { groupOfKey, parseMix, voiceOfKey, type GroupState } from './mix';

/** Seconds of the timeline added to or taken off what is drawn at a time. */
const DRAW_STEP = 30;

/** A stretch of playing time during which a bed was heard. */
export interface BedSpan {
  key: string;
  start: number;
  end: number;
}

/** A stretch of playing time during which a voice was muted; `end` is Infinity while it still is. */
export interface MuteSpan {
  key: string;
  start: number;
  end: number;
}

/** A note or report pinned to a moment or section of playing time. */
export interface Note {
  id: number;
  time: number;
  /** End of the section; missing for a moment. */
  end?: number;
  text: string;
  /** Reported as something wrong, with or without text. */
  reported?: boolean;
}

/** Whether there is anything in a note worth keeping. */
export const isKept = (note: Note) => !!note.reported || !!note.text.trim();

/** The latest span of a bed, if it was still heard at `since`, the last time the beds were looked at. */
const openSpan = (spans: readonly BedSpan[], key: string, since: number) =>
  spans.findLast((s) => s.key === key && s.end >= since);

/** Whether any of these beds was not heard yet at `since`. */
export const hasNewBed = (spans: readonly BedSpan[], heard: readonly string[], since: number) =>
  heard.some((key) => !openSpan(spans, key, since));

/**
 * Extends the spans of beds heard at `now` and starts new ones. A bed heard both at `since` (the last look) and now
 * played on in between, however long that was: nobody looks while the page is hidden.
 * Spans are oldest first.
 */
export function extendSpans(spans: readonly BedSpan[], heard: Iterable<string>, now: number, since: number): BedSpan[] {
  const out = spans.map((s) => ({ ...s }));
  for (const key of heard) {
    const open = openSpan(out, key, since);
    if (open) open.end = Math.max(open.end, now);
    else out.push({ key, start: now, end: now });
  }
  return out;
}

/**
 * Notes which voices are muted from `now` on. Called when muting changes rather than
 * on a timer, as timers are slowed while the screen is locked.
 */
export function updateMutes(spans: readonly MuteSpan[], muted: ReadonlySet<string>, now: number): MuteSpan[] {
  const out: MuteSpan[] = [];
  const open = new Set<string>();
  for (const s of spans) {
    // One that ended this very moment (while paused, for example) carries on.
    const lasting = s.end >= now && muted.has(s.key);
    const end = lasting ? Infinity : Math.min(s.end, now);
    if (lasting) open.add(s.key);
    if (end > s.start) out.push({ ...s, end });
  }
  for (const key of muted) if (!open.has(key)) out.push({ key, start: now, end: Infinity });
  return out;
}

/** Forgets past mutes; voices muted now count as muted from `now`. */
export const restartMutes = (spans: readonly MuteSpan[], now: number): MuteSpan[] =>
  spans.filter((s) => s.end === Infinity).map((s) => ({ ...s, start: now }));

/** The parts of `start` to `end` during which a voice was muted, oldest first. */
export const mutedParts = (spans: readonly MuteSpan[], key: string, start: number, end: number) =>
  spans
    .filter((s) => s.key === key && s.start < end && s.end > start)
    .map((s) => ({ start: Math.max(s.start, start), end: Math.min(s.end, end) }));

/**
 * Where to start and stop drawing to show from `from` to `to`: some way outside it, and in
 * steps, so that what is drawn changes only now and then while the timeline moves.
 */
export const drawFrom = (from: number) => (Math.floor(from / DRAW_STEP) - 1) * DRAW_STEP;
export const drawTo = (to: number) => (Math.ceil(to / DRAW_STEP) + 1) * DRAW_STEP;

/** Playing time as m:ss. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** When a note is, "1:05" or "1:05–1:12". */
export const noteTime = (note: Pick<Note, 'time' | 'end'>) =>
  clockText(note.time) + (note.end === undefined ? '' : `–${clockText(note.end)}`);

/** Plain-text list of the notes on the timeline, in order, like `reportText`. */
export const notesText = (notes: readonly Note[]) =>
  notes
    .filter(isKept)
    .sort((a, b) => a.time - b.time)
    .map((n) => `Timeline ${noteTime(n)}${n.text.trim() ? `: ${oneLine(n.text)}` : ''}${n.reported ? ' [reported]' : ''}`)
    .join('\n');

export const COMPOSITION_KIND = 'birdie-composition';

export interface Composition {
  kind: typeof COMPOSITION_KIND;
  version: 1;
  /** When it was made, an ISO date. */
  made: string;
  browser: string;
  /** Seconds of playing time covered; every time below is from its start. */
  length: number;
  mix: { name: string; groups: GroupState[] };
  /** The timeline's rows, top to bottom. */
  rows: { group: string; label: string }[];
  calls: {
    group: string;
    label: string;
    sound: string;
    /** 1-based, matching the file name. */
    clip: number;
    file: string;
    time: number;
    duration: number;
    reported?: true;
    /** When it was muted, if it was. */
    muted?: { start: number; end: number }[];
  }[];
  beds: {
    group: string;
    label: string;
    sound: string;
    start: number;
    end: number;
    muted?: { start: number; end: number }[];
  }[];
  notes: { time: number; end?: number; text: string; reported?: true }[];
  /** Clips reported, with their notes. */
  reports: ClipReport[];
  /** Clips with a note alone. */
  clipNotes?: ClipReport[];
}

export interface CompositionInput {
  made: string;
  browser: string;
  mixName: string;
  groups: GroupState[];
  rows: { group: string; label: string }[];
  /** Calls that have started, in any order. */
  calls: readonly CallEvent[];
  beds: readonly BedSpan[];
  mutes: readonly MuteSpan[];
  notes: readonly Note[];
  reports: readonly ClipReport[];
  now: number;
  label: (key: string, sound: string) => string;
  soundOf: (id: string) => Sound | undefined;
}

const round = (x: number) => Math.round(x * 100) / 100;

/** The timeline as a composition, its times counted from the earliest thing on it. */
export function makeComposition(input: CompositionInput): Composition {
  const notes = input.notes.filter(isKept);
  // Not spread into Math.min: there can be more calls than a function takes arguments.
  const start = [
    ...input.calls.map((e) => e.time),
    ...input.beds.map((s) => s.start),
    ...notes.map((n) => n.time),
  ].reduce((a, b) => Math.min(a, b), input.now);
  const at = (t: number) => round(t - start);
  const muted = (key: string, from: number, to: number) => {
    const parts = mutedParts(input.mutes, key, from, to).map((p) => ({ start: at(p.start), end: at(p.end) }));
    return parts.length ? { muted: parts } : {};
  };
  return {
    kind: COMPOSITION_KIND,
    version: 1,
    made: input.made,
    browser: input.browser,
    length: at(input.now),
    mix: { name: input.mixName, groups: input.groups },
    rows: input.rows,
    calls: [...input.calls]
      .sort((a, b) => a.time - b.time)
      .map((e) => {
        const clip = makeReport(input.soundOf(e.sound), e, 0);
        return {
          group: groupOfKey(e.key),
          label: input.label(e.key, e.sound),
          sound: e.sound,
          clip: clip.clip,
          file: clip.file,
          time: at(e.time),
          duration: round(e.duration),
          ...(input.reports.some((r) => isReport(r) && sameClip(r, clip)) && { reported: true as const }),
          ...muted(e.key, e.time, e.time + e.duration),
        };
      }),
    beds: input.beds.map((s) => ({
      group: groupOfKey(s.key),
      label: input.label(s.key, voiceOfKey(s.key)),
      sound: voiceOfKey(s.key),
      start: at(s.start),
      end: at(s.end),
      ...muted(s.key, s.start, s.end),
    })),
    notes: [...notes].sort((a, b) => a.time - b.time).map((n) => ({
      time: at(n.time),
      ...(n.end !== undefined && { end: at(n.end) }),
      text: n.text.trim(),
      ...(n.reported && { reported: true as const }),
    })),
    reports: input.reports.filter(isReport),
    clipNotes: input.reports.filter((r) => !isReport(r)),
  };
}

/** The mix in a composition file, checked like a stored mix; null if it is not one. */
export function parseComposition(text: string): { name: string; groups: GroupState[] } | null {
  try {
    const data = JSON.parse(text) as Partial<Composition>;
    if (data?.kind !== COMPOSITION_KIND || !Array.isArray(data.mix?.groups)) return null;
    const groups = parseMix(JSON.stringify({ groups: data.mix.groups })).groups;
    const name = typeof data.mix.name === 'string' ? data.mix.name : '';
    return { name, groups };
  } catch {
    return null;
  }
}
