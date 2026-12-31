// How a mode's calls fall in time: played out with the app's own scheduler, or read from a
// composition downloaded from the app, then measured (how often each voice calls, the gaps,
// bouts, silences and overlaps). Pure, so it can be tested.

import { DriftQueue } from '../../../src/audio/modulation';
import { CallQueue, type CallGate, type Rng } from '../../../src/audio/scheduler';
import { Startle, type Fright } from '../../../src/audio/startle';
import { VOICES_BY_ID } from '../../../src/data/catalogue';
import { ACCENTS, SOUNDS, type Sound } from '../../../src/data/sounds';
import { engineVoices, groupLabels, groupOfKey, type GroupState } from '../../../src/state/mix';
import { COMPOSITION_KIND, parseComposition as parseInApp, type Composition, type Score } from '../../../src/state/timeline';
import { CLIPS_PER_SPECIES } from '../../../src/synth/calls';

export type { Composition };

const SOUNDS_BY_ID = new Map<string, Sound>(SOUNDS.map((s) => [s.id, s]));
/** The engine tops its queues up this often. */
const REFILL_SECONDS = 5;
/** Length shown for a synthesised call, whose clips are only made in the app. */
const SYNTH_SECONDS = 0.6;
/** And for someone walking past, on average. */
const WALK_SECONDS = 10;
/** And for a bang. */
const BANG_SECONDS = 3;

/** A small seeded generator (mulberry32), so a simulation can be run again exactly. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (x: number) => Math.round(x * 100) / 100;

/** The recorded clips of each call voice, as paths under `public/`. */
export const recordedFiles = (sound: string): string[] => {
  const s = SOUNDS_BY_ID.get(sound);
  return s?.type === 'call' ? s.files : [];
};

export interface SimulateOptions {
  minutes: number;
  seed: number;
  /** Lengths of each recorded voice's clips, in seconds, by sound. */
  clipSeconds: Record<string, number[]>;
  mixName: string;
}

/**
 * Plays a mix out the way the engine does, without sound: every call voice's queue topped up
 * every few seconds, and voices that follow a bed (creaking wood after gusts) gated by that
 * bed's drifting level, hushed by rain or startled by someone walking past or a bang. Of the
 * rare events in beds only those that startle a voice are played. The result reads like a composition downloaded from the app.
 */
export function simulate(groups: GroupState[], { minutes, seed, clipSeconds, mixName }: SimulateOptions): Composition {
  const rng = seeded(seed);
  const labels = groupLabels(groups);
  const voices = engineVoices(groups);
  const length = minutes * 60;
  const label = (key: string, sound: string) => `${labels.get(groupOfKey(key)) ?? groupOfKey(key)} · ${VOICES_BY_ID.get(sound)?.name ?? ACCENTS.find((a) => a.id === sound)?.name ?? sound}`;

  const drifts = new Map<string, DriftQueue>();
  for (const v of voices) {
    const sound = SOUNDS_BY_ID.get(v.sound);
    if (sound?.type === 'bed') {
      const q = new DriftQueue(sound.drift.level, rng);
      q.start(0);
      drifts.set(v.key, q);
    }
  }
  const queues = voices.flatMap((v) => {
    const sound = SOUNDS_BY_ID.get(v.sound);
    if (sound?.type !== 'call') return [];
    const seconds = sound.files.length ? (clipSeconds[v.sound] ?? []) : [];
    const count = sound.files.length || CLIPS_PER_SPECIES;
    const queue = new CallQueue(count, sound.timing, rng, undefined, seconds);
    queue.reset(v.mix.rate, 0);
    const startle = v.mix.follow?.startle && new Startle(rng, v.mix.follow.startle.alarm);
    return [{ voice: v, sound, queue, seconds, startle }];
  });
  // Walkers and bangs first, as the others react to them.
  queues.sort((a, b) => Number(!!a.startle) - Number(!!b.startle));
  const startlers = new Map(voices.flatMap((v) => v.mix.follow?.startle?.by ?? []).map((s) => [`${s.key} ${s.sound}`, s]));
  const bangs = [...startlers.values()].flatMap(({ key, sound, sudden }) => {
    const accent = sudden && ACCENTS.find((a) => a.id === sound);
    if (!accent) return [];
    const queue = new CallQueue(CLIPS_PER_SPECIES, accent.timing, rng);
    queue.reset(100, 0);
    return [{ key, sound, queue }];
  });
  const frights = new Map<string, Fright[]>();
  const frighten = (key: string, fright: Fright) => frights.set(key, [...(frights.get(key) ?? []), fright]);

  const calls: Composition['calls'] = [];
  for (let now = 0; now < length; now += REFILL_SECONDS) {
    for (const d of drifts.values()) d.refill(now);
    for (const { key, sound, queue } of bangs) {
      for (const c of queue.refill(now)) {
        frighten(key, { time: c.time, duration: BANG_SECONDS, sudden: true });
        if (c.time >= length) continue;
        calls.push({ group: groupOfKey(key), label: label(key, sound), sound, clip: c.clip + 1, file: '(synthesised)', time: round(c.time), duration: round(BANG_SECONDS / c.rate) });
      }
    }
    for (const { voice, sound, queue, seconds, startle } of queues) {
      const lead = voice.mix.follow && drifts.get(voice.mix.follow.key);
      const { lag = 0, keep } = voice.mix.follow ?? {};
      let gate: CallGate | undefined = lead ? (keep !== undefined ? { until: Infinity, chance: () => keep } : { until: lead.plannedUntil + lag, chance: (t: number) => lead.positionAt(t - lag) }) : undefined;
      const alarms = startle?.notice(voice.mix.follow!.startle!.by.flatMap((s) => frights.get(s.key) ?? []), now).flatMap((at) => queue.run(at)) ?? [];
      if (startle) gate = startle.gate(Infinity);
      const walking = voice.sound.startsWith('human-walking-');
      for (const c of [...alarms, ...queue.refill(now, gate)]) {
        if (walking) frighten(voice.key, { time: c.time, duration: WALK_SECONDS });
        if (c.time >= length) continue;
        calls.push({
          group: groupOfKey(voice.key),
          label: label(voice.key, voice.sound),
          sound: voice.sound,
          clip: c.clip + 1,
          file: sound.files[c.clip] ?? '(synthesised)',
          time: round(c.time),
          duration: round((seconds[c.clip] ?? (walking ? WALK_SECONDS : SYNTH_SECONDS)) / c.rate),
        });
      }
    }
  }
  calls.sort((a, b) => a.time - b.time);

  const beds = voices.filter((v) => SOUNDS_BY_ID.get(v.sound)?.type === 'bed').map((v) => ({ group: groupOfKey(v.key), label: label(v.key, v.sound), sound: v.sound, start: 0, end: length }));
  return {
    kind: COMPOSITION_KIND,
    version: 1,
    made: 'simulated',
    browser: `sound lab, seed ${seed}`,
    length,
    mix: { name: mixName, groups },
    rows: groups.map((g) => ({ group: g.id, label: labels.get(g.id) ?? g.id })),
    calls,
    beds,
    notes: [],
    reports: [],
  };
}

/** A composition file from the app, checked enough to draw and measure; null if it is not one. */
export function parseComposition(text: string): Composition | null {
  let c: unknown;
  try {
    c = JSON.parse(text);
  } catch {
    return null;
  }
  const o = c as Partial<Composition>;
  if (!o || o.kind !== COMPOSITION_KIND || o.version !== 1 || !Array.isArray(o.calls) || typeof o.length !== 'number') return null;
  const finite = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
  const calls = o.calls.filter((e) => e && typeof e.sound === 'string' && finite(e.time) && finite(e.duration) && finite(e.clip));
  return {
    kind: COMPOSITION_KIND,
    version: 1,
    made: String(o.made ?? ''),
    browser: String(o.browser ?? ''),
    length: o.length,
    mix: o.mix && Array.isArray(o.mix.groups) ? o.mix : { name: '', groups: [] },
    rows: Array.isArray(o.rows) ? o.rows : [],
    calls: [...calls].sort((a, b) => a.time - b.time),
    beds: Array.isArray(o.beds) ? o.beds.filter((b) => b && finite(b.start) && finite(b.end)) : [],
    notes: Array.isArray(o.notes) ? o.notes.filter((n) => n && finite(n.time)) : [],
    reports: Array.isArray(o.reports) ? o.reports : [],
    clipNotes: Array.isArray(o.clipNotes) ? o.clipNotes : [],
    ...(o.performance && { performance: o.performance }),
  };
}

const scores = new WeakMap<Composition, Score | null>();

/**
 * What it takes to play a session again just as it was, checked as the app checks it; null for
 * simulated modes and compositions from before that was kept.
 */
export function scoreOf(session: Composition): Score | null {
  if (!session.performance) return null;
  let score = scores.get(session);
  if (score === undefined) {
    score = parseInApp(JSON.stringify(session))?.score ?? null;
    scores.set(session, score);
  }
  return score;
}

/** One voice of one group copy: a row of its own. */
export const lineOf = (call: { group: string; sound: string }) => `${call.group}/${call.sound}`;

export interface Line {
  key: string;
  label: string;
  calls: Composition['calls'];
  perMinute: number;
  /** Seconds from one call's start to the next. */
  gaps: { shortest: number; median: number; longest: number } | null;
  /** Runs of calls close together (each starting within `BOUT_GAP` of the last one ending). */
  bouts: { count: number; median: number; largest: number };
}

/** A call starting this soon after the last one of the same voice ended belongs to its bout. */
export const BOUT_GAP = 8;

export interface Orchestra {
  lines: Line[];
  /** Calls per minute, all voices, minute by minute. */
  perMinute: number[];
  /** Share of the time with at least one call sounding, and with two or more. */
  sounding: number;
  overlapping: number;
  mostAtOnce: number;
  /** The longest stretch with no call sounding, and where it starts. */
  longestSilence: { start: number; length: number };
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function analyse(c: Composition): Orchestra {
  const minutes = Math.max(c.length / 60, 1 / 60);
  const byLine = new Map<string, Composition['calls']>();
  for (const call of c.calls) {
    const key = lineOf(call);
    if (!byLine.has(key)) byLine.set(key, []);
    byLine.get(key)!.push(call);
  }
  const lines = [...byLine].map(([key, calls]): Line => {
    const starts = calls.map((e) => e.time);
    const gaps = starts.slice(1).map((t, i) => t - starts[i]);
    const sizes: number[] = [];
    let size = 0;
    let end = -Infinity;
    for (const e of calls) {
      if (e.time - end > BOUT_GAP && size) {
        sizes.push(size);
        size = 0;
      }
      size++;
      end = Math.max(end, e.time + e.duration);
    }
    if (size) sizes.push(size);
    return {
      key,
      label: calls[0].label,
      calls,
      perMinute: calls.length / minutes,
      gaps: gaps.length ? { shortest: Math.min(...gaps), median: median(gaps), longest: Math.max(...gaps) } : null,
      bouts: { count: sizes.length, median: median(sizes), largest: Math.max(0, ...sizes) },
    };
  });

  // Sweep the starts and ends of calls for how many sound at once.
  const edges = c.calls.flatMap((e) => [
    { t: e.time, d: 1 },
    { t: Math.min(c.length, e.time + e.duration), d: -1 },
  ]);
  edges.sort((a, b) => a.t - b.t || a.d - b.d);
  let level = 0;
  let last = 0;
  let one = 0;
  let two = 0;
  let most = 0;
  let quietFrom = 0;
  let silence = { start: 0, length: 0 };
  for (const { t, d } of edges) {
    const span = Math.max(0, t - last);
    if (level >= 1) one += span;
    if (level >= 2) two += span;
    if (level === 0 && d === 1 && t - quietFrom > silence.length) silence = { start: quietFrom, length: t - quietFrom };
    level += d;
    most = Math.max(most, level);
    if (level === 0) quietFrom = t;
    last = t;
  }
  if (level === 0 && c.length - quietFrom > silence.length) silence = { start: quietFrom, length: c.length - quietFrom };

  const perMinute = Array.from({ length: Math.ceil(c.length / 60) }, () => 0);
  for (const e of c.calls) if (e.time < c.length) perMinute[Math.floor(e.time / 60)]++;
  const total = Math.max(c.length, 1e-9);
  return { lines, perMinute, sounding: one / total, overlapping: two / total, mostAtOnce: most, longestSilence: { start: round(silence.start), length: round(silence.length) } };
}
