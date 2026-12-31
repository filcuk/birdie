// Pure helpers for what is sounding, finding calls, card highlights and clip reports.

import type { CallEvent } from '../audio/engine';
import type { Sound } from '../data/sounds';

/** Keys of voices with a call sounding at `now`. */
export function sounding(events: readonly CallEvent[], now: number): Set<string> {
  const out = new Set<string>();
  for (const e of events) {
    if (e.time > now) break;
    if (now < e.time + e.duration) out.add(e.key);
  }
  return out;
}

/** Calls that have started by `now`, newest first, at most `limit`. */
export function started(events: readonly CallEvent[], now: number, limit: number): CallEvent[] {
  const out: CallEvent[] = [];
  for (let i = events.length - 1; i >= 0 && out.length < limit; i--) {
    if (events[i].time <= now) out.push(events[i]);
  }
  return out;
}

/** What the user marked on a clip: a report that something is wrong with it, a note, or both. */
export interface ClipReport {
  /** Sound (voice) ID; the same clip reported from two robins is one report. */
  voice: string;
  /** 1-based, matching the file name. */
  clip: number;
  file: string;
  /** Source recording and where the clip starts in it, when the clip is recorded. */
  source?: string;
  sourceStart?: number;
  /** When it was first marked. */
  reportedAt: number;
  note?: string;
  /** False for a note alone; missing means reported. */
  reported?: false;
}

/** A clip of a sound; `clip` counts from 0, as in the engine. */
export type ClipRef = Pick<CallEvent, 'sound' | 'clip'>;

export const isReport = (r: ClipReport) => r.reported !== false;

/**
 * Changes the note or the report flag of one clip. `blank` describes the clip, should it
 * not be marked yet. A clip left with neither goes from the list.
 */
export function markClip(
  list: readonly ClipReport[],
  blank: ClipReport,
  change: { note?: string; reported?: boolean },
): ClipReport[] {
  const old = list.find((r) => sameClip(r, blank));
  const note = change.note ?? old?.note ?? '';
  const reported = change.reported ?? (old ? isReport(old) : false);
  const { note: _, reported: __, ...clip } = old ?? blank;
  const next: ClipReport = { ...clip, ...(note.trim() && { note }), ...(!reported && { reported: false as const }) };
  if (!note.trim() && !reported) return list.filter((r) => r !== old);
  return old ? list.map((r) => (r === old ? next : r)) : [...list, next];
}

export function makeReport(sound: Sound | undefined, event: ClipRef, reportedAt: number): ClipReport {
  const clip = event.clip + 1;
  if (!sound || sound.type !== 'call' || !sound.files.length) {
    return { voice: event.sound, clip, file: '(synthesised)', reportedAt };
  }
  return {
    voice: event.sound,
    clip,
    file: sound.files[event.clip] ?? '?',
    source: sound.origin?.files?.[event.clip] ?? sound.origin?.file,
    sourceStart: sound.origin?.starts[event.clip],
    reportedAt,
  };
}

export const sameClip = (a: Pick<ClipReport, 'voice' | 'clip'>, b: Pick<ClipReport, 'voice' | 'clip'>) =>
  a.voice === b.voice && a.clip === b.clip;

/** Text on a single line, for lists. */
export const oneLine = (text: string) => text.trim().replace(/\s+/g, ' ');

/** Plain-text list for pasting into a chat or issue. */
export function reportText(reports: readonly ClipReport[]): string {
  return reports
    .map((r) => {
      const where = r.source !== undefined ? ` — ${r.source} at ${r.sourceStart} s` : '';
      const note = r.note ? `: ${oneLine(r.note)}` : '';
      return `${r.voice} clip ${r.clip} (${r.file})${where}${note}${isReport(r) ? '' : ' [note only]'}`;
    })
    .join('\n');
}

/**
 * The call of voice `key` heard at `time`: the one sounding then, or else the
 * one starting nearest to it within `tolerance` seconds (the chart lags and
 * smooths a little). Calls queued for after `now` are ignored.
 */
export function eventAt(
  events: readonly CallEvent[],
  key: string,
  time: number,
  now: number,
  tolerance = 2,
): CallEvent | undefined {
  let best: CallEvent | undefined;
  let bestGap = Infinity;
  for (const e of events) {
    if (e.key !== key || e.time > now) continue;
    const gap = time < e.time ? e.time - time : Math.max(0, time - (e.time + e.duration));
    if (gap < bestGap || (gap === bestGap && gap === 0)) {
      best = e;
      bestGap = gap;
    }
  }
  return bestGap <= tolerance ? best : undefined;
}

/** Log entry ID, unique per call. */
export const eventId = (e: CallEvent) => `${e.key}:${e.time}`;

/**
 * The span of bed `key` heard at `time`, or else the nearest one within `tolerance` seconds
 * (the chart lags and smooths a little).
 */
export function bedAt<S extends { key: string; start: number; end: number }>(
  spans: readonly S[],
  key: string,
  time: number,
  tolerance = 2,
): S | undefined {
  let best: S | undefined;
  let bestGap = Infinity;
  for (const s of spans) {
    if (s.key !== key) continue;
    const gap = time < s.start ? s.start - time : Math.max(0, time - s.end);
    if (gap < bestGap) {
      best = s;
      bestGap = gap;
    }
  }
  return bestGap <= tolerance ? best : undefined;
}

/** Timeline ID of a bed span, unique per span. */
export const bedId = (s: { key: string; start: number }) => `bed:${s.key}:${s.start}`;
