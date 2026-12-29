// Pure helpers for the activity log, card highlights and clip reports.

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

export interface ClipReport {
  /** Sound (voice) ID; the same clip reported from two robins is one report. */
  voice: string;
  /** 1-based, matching the file name. */
  clip: number;
  file: string;
  /** Source recording and where the clip starts in it, when the clip is recorded. */
  source?: string;
  sourceStart?: number;
  reportedAt: number;
}

export function makeReport(sound: Sound | undefined, event: CallEvent, reportedAt: number): ClipReport {
  const clip = event.clip + 1;
  if (!sound || sound.type !== 'call' || !sound.files.length) {
    return { voice: event.sound, clip, file: '(synthesised)', reportedAt };
  }
  return {
    voice: event.sound,
    clip,
    file: sound.files[event.clip] ?? '?',
    source: sound.origin?.file,
    sourceStart: sound.origin?.starts[event.clip],
    reportedAt,
  };
}

export const sameClip = (a: Pick<ClipReport, 'voice' | 'clip'>, b: Pick<ClipReport, 'voice' | 'clip'>) =>
  a.voice === b.voice && a.clip === b.clip;

/** Plain-text list for pasting into a chat or issue. */
export function reportText(reports: readonly ClipReport[]): string {
  return reports
    .map((r) => {
      const where = r.source !== undefined ? ` — ${r.source} at ${r.sourceStart} s` : '';
      return `${r.voice} clip ${r.clip} (${r.file})${where}`;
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

/** The latest calls in fixed places, so one can be pressed without it moving away. */
export interface RecentCalls {
  slots: readonly (CallEvent | null)[];
  /** Slot the next call goes into. */
  next: number;
  /** Start of the newest call placed so far. */
  since: number;
}

export const emptyRecent = (count: number): RecentCalls => ({
  slots: Array<null>(count).fill(null),
  next: 0,
  since: -Infinity,
});

/**
 * Puts calls that started since last time into the slots, one after the other,
 * starting over at the first when full. `log` is newest first. The call with ID
 * `held` (being replayed) keeps its place.
 */
export function fillRecent(recent: RecentCalls, log: readonly CallEvent[], held: string | null): RecentCalls {
  const fresh = log.filter((e) => e.time > recent.since).reverse();
  if (!fresh.length) return recent;
  const slots = [...recent.slots];
  let next = recent.next;
  for (const e of fresh) {
    const there = slots[next];
    if (there && eventId(there) === held) next = (next + 1) % slots.length;
    slots[next] = e;
    next = (next + 1) % slots.length;
  }
  return { slots, next, since: fresh.at(-1)!.time };
}

export interface LogDetails {
  /** When it was made, for example an ISO date. */
  made: string;
  /** Name of the playing mix. */
  mix: string;
  /** The mix itself, to recreate it. */
  groups: unknown;
  /** Browser and device. */
  browser: string;
  /** Audio clock time, for how long ago each call was. */
  now: number;
}

/** The activity log as a text file: details of the mix and browser, reported clips, and calls newest first. */
export function logText(
  details: LogDetails,
  reports: readonly ClipReport[],
  calls: readonly CallEvent[],
  label: (e: CallEvent) => string,
  soundOf: (id: string) => Sound | undefined,
): string {
  const lines = calls.map((e) => {
    const clip = makeReport(soundOf(e.sound), e, 0);
    const flag = reports.some((r) => sameClip(r, clip)) ? ' [reported]' : '';
    return `${Math.round(details.now - e.time)} s ago: ${label(e)}, ${reportText([clip])}${flag}`;
  });
  return [
    'Birdie activity log',
    `Made: ${details.made}`,
    `Browser: ${details.browser}`,
    `Mix: ${details.mix}`,
    '',
    `Reported clips (${reports.length})`,
    reportText(reports) || 'None',
    '',
    `Calls (${calls.length}, newest first, in seconds of playing time)`,
    lines.join('\n') || 'None',
    '',
    'Mix settings',
    JSON.stringify(details.groups),
    '',
  ].join('\n');
}
