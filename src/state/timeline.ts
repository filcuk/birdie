// Pure helpers for the timeline: when beds played, notes, and the composition file
// that holds the timeline, its notes, the reports and the mix, so it can be shared
// for review and loaded back in.

import type { CallEvent, Replay, VoiceStep } from '../audio/engine';
import { since, type BedLog } from '../audio/performance';
import { ENGINE_SOUNDS, type Sound } from '../data/sounds';
import { isReport, makeReport, oneLine, sameClip, type ClipReport } from './activity';
import { currentVoice, engineVoices, groupKeys, groupOfKey, isOn, parseMix, voiceKey, voiceOfKey, type GroupState } from './mix';

/** Seconds of the timeline added to or taken off what is drawn at a time. */
const DRAW_STEP = 30;

/**
 * Voices on the timeline that are no longer in use: their group has left the mix, or
 * they are switched off in it. Clear unused takes these off and keeps the rest.
 */
export function unusedKeys(keys: Iterable<string>, groups: readonly GroupState[]): Set<string> {
  const out = new Set<string>();
  for (const key of keys) {
    const group = groups.find((g) => g.id === groupOfKey(key));
    if (!group || !isOn(group.channels[voiceOfKey(key)])) out.add(key);
  }
  return out;
}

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

/** The mix as it was from a moment on, with the voices isolated then. */
export interface MixSnapshot {
  time: number;
  groups: GroupState[];
  solo: string[];
}

/** Changes closer together than this, such as a slider on the move, count as one. */
const MIX_STEP = 0.25;

/** Notes the mix as it is from `now` on, if it changed. Copies it, as it may be live state. */
export function addMix(
  mixes: readonly MixSnapshot[],
  groups: readonly GroupState[],
  solo: readonly string[],
  now: number,
): MixSnapshot[] {
  const mix = JSON.stringify({ groups, solo });
  const last = mixes.at(-1);
  if (last && JSON.stringify({ groups: last.groups, solo: last.solo }) === mix) return [...mixes];
  const merge = last && now - last.time < MIX_STEP;
  return [...(merge ? mixes.slice(0, -1) : mixes), { time: merge ? last.time : now, ...JSON.parse(mix) }];
}

/** Forgets earlier mixes; the present one counts from `now`. */
export const restartMixes = (mixes: readonly MixSnapshot[], now: number): MixSnapshot[] =>
  mixes.slice(-1).map((m) => ({ ...m, time: now }));

/** The mix at `time`. */
export const mixAt = (mixes: readonly MixSnapshot[], time: number): MixSnapshot =>
  mixes.findLast((m) => m.time <= time) ?? mixes[0];

/** Mutes these groups and isolates these voices from `from` on, in place of what each mix has. */
export function overrideMutes(
  mixes: readonly MixSnapshot[],
  from: number,
  muted: ReadonlySet<string>,
  solo: readonly string[],
): MixSnapshot[] {
  const change = (m: MixSnapshot): MixSnapshot => ({
    time: Math.max(from, m.time),
    groups: m.groups.map(({ muted: _, ...g }) => ({ ...g, ...(muted.has(g.id) && { muted: true }) })),
    solo: [...solo],
  });
  return [...mixes.filter((m) => m.time < from), change(mixAt(mixes, from)), ...mixes.filter((m) => m.time > from).map(change)];
}

const mutedVoices = (m: MixSnapshot) => new Set(engineVoices(m.groups, m.solo).filter((v) => v.mix.muted).map((v) => v.key));

/** When each voice was muted, by its group or by isolating others, over these mixes. */
export const mutesOf = (mixes: readonly MixSnapshot[]): MuteSpan[] =>
  mixes.reduce<MuteSpan[]>((spans, m) => updateMutes(spans, mutedVoices(m), m.time), []);

/** Every group these mixes have, each as it last was. */
export const allGroups = (mixes: readonly MixSnapshot[]): GroupState[] => [
  ...new Map(mixes.flatMap((m) => m.groups).map((g) => [g.id, g])).values(),
];

/** The parts of `start` to `end` during which a voice was muted, oldest first. */
export const mutedParts = (spans: readonly MuteSpan[], key: string, start: number, end: number) =>
  spans
    .filter((s) => s.key === key && s.start < end && s.end > start)
    .map((s) => ({ start: Math.max(s.start, start), end: Math.min(s.end, end) }));

/** A stretch of a call or bed, heard or muted. */
export interface MuteSegment {
  start: number;
  end: number;
  muted: boolean;
}

/**
 * `from` to `to` cut into stretches heard and muted, in order and without gaps, from the
 * muted parts (as `mutedParts` gives them). Touching or overlapping parts become one.
 */
export function muteSegments(parts: readonly { start: number; end: number }[], from: number, to: number): MuteSegment[] {
  const out: MuteSegment[] = [];
  let at = from;
  for (const p of [...parts].sort((a, b) => a.start - b.start)) {
    const start = Math.max(p.start, from);
    const end = Math.min(p.end, to);
    if (end <= start) continue;
    const last = out.at(-1);
    if (last?.muted && start <= last.end) {
      last.end = Math.max(last.end, end);
      at = last.end;
      continue;
    }
    if (start > at) out.push({ start: at, end: start, muted: false });
    out.push({ start, end, muted: true });
    at = end;
  }
  if (at < to) out.push({ start: at, end: to, muted: false });
  return out;
}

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

/** A moment and a value, short as there are many. */
type Point = [time: number, value: number];

/**
 * What, besides the calls, it takes to play a composition again as it was: how each bed ran
 * and the mix over time. A bed's first entries can be from before the start (below 0), and
 * its last drift from after the end. The speed and main volume are left out, as they
 * are the listener's own.
 */
export interface Performance {
  sampleRate: number;
  /** Fingerprint of the sounds; with another one, generated sounds differ. */
  soundVersion: string;
  beds: {
    key: string;
    /** Seconds into its loop, which runs on from there. */
    loops: Point[];
    /** Filter frequency (Hz, gliding evenly in pitch) and level to glide between. */
    frequency: Point[];
    level: Point[];
  }[];
  mixes: MixSnapshot[];
}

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
    /** Voice key; for an event in a bed, the bed's. */
    key?: string;
    group: string;
    label: string;
    sound: string;
    /** 1-based, matching the file name. */
    clip: number;
    file: string;
    time: number;
    duration: number;
    /** Playback rate, level before the group's volume, and place from -1 (left) to 1 (right). */
    rate?: number;
    gain?: number;
    pan?: number;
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
  /** Missing in files from before sessions could be played again. */
  performance?: Performance;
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
  mixes: readonly MixSnapshot[];
  /** How the beds ran from a moment on; null if nothing has played. */
  performance: (from: number) => { sampleRate: number; beds: BedLog[] } | null;
  soundVersion: string;
  now: number;
  label: (key: string, sound: string) => string;
  soundOf: (id: string) => Sound | undefined;
}

/** To a tenth of a millisecond, so that a replay keeps time. */
const round = (x: number) => Math.round(x * 10_000) / 10_000;
/** Six digits are plenty for a level or a frequency. */
const precise = (x: number) => Number(x.toPrecision(6));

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
  const performance = input.performance(start);
  // The mix in force at the start counts from there.
  const mixes = since(input.mixes, start).map((m) => ({ ...m, time: Math.max(0, at(m.time)) }));
  // Beds that were gone before the start have nothing to say.
  const present = new Set(mixes.flatMap((m) => m.groups.flatMap((g) => groupKeys(m.groups, g.id))));
  const points = (list: BedLog['level']): Point[] => list.map((p) => [at(p.time), precise(p.value)]);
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
          key: e.key,
          group: groupOfKey(e.key),
          label: input.label(e.key, e.sound),
          sound: e.sound,
          clip: clip.clip,
          file: clip.file,
          time: at(e.time),
          duration: round(e.duration),
          rate: precise(e.rate),
          gain: precise(e.gain),
          pan: precise(e.pan),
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
    ...(performance && {
      performance: {
        sampleRate: performance.sampleRate,
        soundVersion: input.soundVersion,
        beds: performance.beds
          .filter((b) => present.has(b.key))
          .map((b) => ({
            key: b.key,
            loops: b.loops.map((m): Point => [at(m.time), round(m.offset)]),
            frequency: points(b.frequency),
            level: points(b.level),
          })),
        mixes,
      },
    }),
  };
}

/** A session read from a composition, checked and ready to play again. */
export interface Score {
  length: number;
  sampleRate: number;
  soundVersion: string;
  calls: CallEvent[];
  beds: BedLog[];
  /** At least one, the first from the start. */
  mixes: MixSnapshot[];
  /** When each bed was heard, and the notes, for the timeline. */
  spans: BedSpan[];
  notes: Omit<Note, 'id'>[];
  /** Calls left out, as their clips are gone or they make no sense. */
  skipped: number;
}

/** A bed heard this close to the end was heard to the end; the timeline is only looked at now and then. */
const END_SLACK = 0.5;

const SOUNDS_BY_ID = new Map(ENGINE_SOUNDS.map((s) => [s.id, s]));

const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const between = (x: unknown, lo: number, hi: number): x is number => isNumber(x) && x >= lo && x <= hi;
const list = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((e) => e && typeof e === 'object') : []);

/** A voice key with the voice's present name; null if it is not one. */
function currentKey(key: unknown): string | null {
  const [group, voice, ...rest] = typeof key === 'string' ? key.split('/') : [];
  return group && voice && !rest.length ? voiceKey(group, currentVoice(voice)) : null;
}

/** Pairs of time and value within a range, dropping any out of order. */
function parsePoints(points: unknown, lo: number, hi: number): { time: number; value: number }[] {
  const out: { time: number; value: number }[] = [];
  for (const p of Array.isArray(points) ? points : []) {
    if (!Array.isArray(p) || !isNumber(p[0]) || !between(p[1], lo, hi)) continue;
    if (p[0] >= (out.at(-1)?.time ?? -Infinity)) out.push({ time: p[0], value: p[1] });
  }
  return out;
}

const parseGroups = (groups: unknown) => parseMix(JSON.stringify({ groups: Array.isArray(groups) ? groups : [] })).groups;

/** The session in a composition; null if it was made before they could be played again, or is damaged. */
function parseScore(data: Partial<Composition>): Score | null {
  const p = data.performance;
  if (!p || !between(p.sampleRate, 8000, 192_000) || !between(data.length, 0, Number.MAX_SAFE_INTEGER)) return null;
  const { length } = data;
  const mixes = list(p.mixes)
    .filter((m) => between(m.time, 0, length))
    .map((m) => ({
      time: m.time as number,
      groups: parseGroups(m.groups),
      solo: (Array.isArray(m.solo) ? m.solo : []).map(currentKey).filter((k) => k !== null),
    }))
    .sort((a, b) => a.time - b.time);
  if (!mixes.length) return null;
  mixes[0].time = 0;
  const calls = list(data.calls).flatMap((e): CallEvent[] => {
    const key = currentKey(e.key);
    const id = currentVoice(String(e.sound));
    const sound = SOUNDS_BY_ID.get(id);
    if (!key || sound?.type !== 'call' || !between(e.time, 0, length) || !between(e.duration, 0, 3600)) return [];
    if (!between(e.rate, 0.1, 10) || !between(e.gain, 0, 4) || !between(e.pan, -1, 1)) return [];
    // A recorded clip by its file, as its number could have moved; it may be gone.
    const clip = sound.files.length ? sound.files.indexOf(String(e.file)) : Number(e.clip) - 1;
    if (!Number.isInteger(clip) || clip < 0) return [];
    return [{ key, sound: id, clip, time: e.time, duration: e.duration, rate: e.rate, gain: e.gain, pan: e.pan }];
  });
  const beds = list(p.beds).flatMap((b): BedLog[] => {
    const key = currentKey(b.key);
    if (!key) return [];
    return [
      {
        key,
        loops: parsePoints(b.loops, -1e9, 1e9).map(({ time, value }) => ({ time, offset: value })),
        frequency: parsePoints(b.frequency, 1, 24_000),
        level: parsePoints(b.level, 0, 10),
      },
    ];
  });
  const spans = list(data.beds).flatMap((b): BedSpan[] => {
    const key = currentKey(`${b.group}/${b.sound}`);
    if (!key || !between(b.start, 0, length) || !between(b.end, b.start, length)) return [];
    return [{ key, start: b.start, end: length - b.end < END_SLACK ? length : b.end }];
  });
  const notes = list(data.notes).flatMap((n) => {
    if (!between(n.time, 0, Number.MAX_SAFE_INTEGER)) return [];
    const note = {
      time: n.time,
      ...(isNumber(n.end) && n.end > n.time && { end: n.end }),
      text: typeof n.text === 'string' ? n.text : '',
      ...(n.reported === true && { reported: true }),
    };
    return isKept({ id: 0, ...note }) ? [note] : [];
  });
  return {
    length,
    sampleRate: p.sampleRate,
    soundVersion: String(p.soundVersion ?? ''),
    calls: calls.sort((a, b) => a.time - b.time),
    beds,
    mixes,
    spans,
    notes,
    skipped: list(data.calls).length - calls.length,
  };
}

/** A session as the engine plays it, its mixes turned into voices the way a live mix is. */
export const toReplay = ({ length, sampleRate, calls, beds, mixes }: Score): Replay => ({
  length,
  sampleRate,
  calls,
  beds,
  voices: toVoices(mixes),
});

/** The voices the engine is to play over time. */
export const toVoices = (mixes: readonly MixSnapshot[]): VoiceStep[] =>
  mixes.map((m) => ({ time: m.time, voices: engineVoices(m.groups, m.solo) }));

/** The mix in a composition file, checked like a stored mix, and its session; null if it is not one. */
export function parseComposition(text: string): { name: string; groups: GroupState[]; score: Score | null } | null {
  try {
    const data = JSON.parse(text) as Partial<Composition>;
    if (data?.kind !== COMPOSITION_KIND || !Array.isArray(data.mix?.groups)) return null;
    const name = typeof data.mix.name === 'string' ? data.mix.name : '';
    return { name, groups: parseGroups(data.mix.groups), score: parseScore(data) };
  } catch {
    return null;
  }
}

/** Whether a file's text is a composition. */
export const isComposition = (text: string) => parseComposition(text) !== null;
