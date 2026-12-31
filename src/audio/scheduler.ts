// Pure call-timing logic. Randomness and time are passed in, so this has no
// Web Audio or timer dependencies and can be unit tested.

import { meanGapForSlider, SLIDER_MAX, type CallTiming } from './curves';

export type Rng = () => number;

export interface ScheduledCall {
  /** Start in playing time, in seconds. */
  time: number;
  /** Index of the clip to play. */
  clip: number;
  /** Relative level for this call, multiplied with the species level. */
  gain: number;
  /** -1 (left) to 1 (right). */
  pan: number;
  /** Playback rate; small changes shift pitch slightly. */
  rate: number;
}

/** Seconds of calls kept queued ahead, at normal speed (the engine scales it with the speed). */
export const LOOKAHEAD_SECONDS = 90;

const between = (rng: Rng, lo: number, hi: number) => lo + rng() * (hi - lo);

/** Shortest and longest gap, relative to the slider's mean; wide enough that calls never sound regular. */
const GAP_RANGE = [0.4, 1.6] as const;

/** Random gap around the slider's mean. */
export function nextGap(value: number, timing: CallTiming, rng: Rng): number {
  const mean = meanGapForSlider(value, timing);
  return mean * between(rng, ...GAP_RANGE);
}

/**
 * Wait before the first call, as if the voice had been going for a while already.
 * Starting every voice with a whole gap would leave a silence and then bring them
 * all in together.
 */
export function firstGap(value: number, timing: CallTiming, rng: Rng): number {
  const [lo, hi] = GAP_RANGE;
  // A random moment is more likely to fall in a long gap than in a short one…
  const gap = Math.sqrt(lo ** 2 + rng() * (hi ** 2 - lo ** 2));
  // …and anywhere within it.
  return meanGapForSlider(value, timing) * gap * rng();
}

/** Picks a clip index, never the same as the previous one when there is a choice. */
export function pickClip(count: number, previous: number, rng: Rng): number {
  if (count <= 1) return 0;
  if (previous < 0 || previous >= count) return Math.floor(rng() * count);
  const i = Math.floor(rng() * (count - 1));
  return i >= previous ? i + 1 : i;
}

/** One bird: where it sits, how far away and its own pitch. */
interface Singer {
  pan: number;
  gain: number;
  rate: number;
  /** With a `repeats` repertoire: the song type it is on, and how many more of it it sings. */
  clip: number;
  runLeft: number;
}

/** Songs of one type before the next, when a `repeats` timing gives no figures. */
const RUN_SONGS: [number, number] = [4, 12];

/** Songs or calls that belong together, from one bird or two answering each other. */
interface Bout {
  singers: Singer[];
  /** Calls still to come in it. */
  left: number;
  /** Seconds it has used so far; its rest makes up the rest of its share of time. */
  used: number;
  /** Calls so far. */
  count: number;
  clip: number;
}

/** One thing to play in a phrase: seconds after its start, which clip, and how hard. */
interface Note {
  after: number;
  clip: number;
  gain: number;
}

/**
 * A few soft notes picked at leisure: often a low string first, then a melody that mostly moves to the next
 * note of the scale, turns back from the ends, and comes to rest on one of `home`. `scale` is how many clips there are.
 */
function phrase(scale: number, home: readonly number[], rng: Rng): Note[] {
  const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)];
  const count = 3 + Math.floor(rng() * 6);
  const beat = between(rng, 0.5, 0.75);
  // The melody stays above the low strings.
  const lowest = Math.floor(scale / 3);
  const highest = scale - 1;
  const settle = home.filter((n) => n >= lowest);
  const notes: Note[] = [];
  let after = 0;
  const add = (clip: number, gain: number, beats: number) => {
    notes.push({ after, clip, gain });
    // Never quite in time.
    after += beat * beats * between(rng, 0.9, 1.12);
  };
  const low = home.filter((n) => n < lowest);
  if (low.length && rng() < 0.55) add(pick(low), between(rng, 0.65, 0.85), rng() < 0.5 ? 1 : 2);
  let at = Math.round(between(rng, lowest + 1, highest - 2));
  while (notes.length < count - 1) {
    const r = rng();
    add(at, between(rng, 0.6, 0.95), r < 0.2 ? 0.5 : r < 0.75 ? 1 : 2);
    const s = rng();
    const size = s < 0.08 ? 0 : s < 0.72 ? 1 : s < 0.93 ? 2 : 3;
    const step = rng() < 0.5 ? -size : size;
    at += at + step < lowest || at + step > highest ? -step : step;
  }
  const end = settle.length ? settle.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a)) : at;
  after += beat * between(rng, 0.2, 0.8);
  add(end, between(rng, 0.55, 0.75), 0);
  return notes;
}

/** The shortest rest between two phrases, in seconds. */
const PHRASE_REST = 5;

/** Seconds a clip lasts when its length is not known. */
const DEFAULT_CLIP_SECONDS = 2;

/** Makes calls depend on something else, such as the gusts that make wood creak. */
export interface CallGate {
  /** How far ahead `chance` is known; nothing is planned after it. */
  until: number;
  /** Chance (0–1) that a call planned for `time` happens. */
  chance: (time: number) => number;
}

/**
 * The queue of upcoming calls for one species.
 * The engine calls `refill(now)` regularly and plays what it returns.
 * After a slider change it cancels what it queued and calls `reset(value, now)`.
 */
export class CallQueue {
  private value = 0;
  private density = 1;
  /**
   * When the next call is due. Kept between refills even when it is past the
   * lookahead: drawing it again each time would favour short gaps.
   */
  private nextTime = -Infinity;
  private lastClip = -1;
  private bout?: Bout;
  /** The phrase being played, from its next note on, and when it began. */
  private phrase?: { start: number; notes: Note[]; next: number };
  /** The last bird heard, which often sings again. */
  private lastSinger?: Singer;

  /** `clipSeconds` is how long each clip lasts, so a bird never starts a song before the last one ended. */
  constructor(
    private readonly clipCount: number,
    private readonly timing: CallTiming,
    private readonly rng: Rng,
    private readonly lookahead = LOOKAHEAD_SECONDS,
    private readonly clipSeconds: readonly number[] = [],
  ) {}

  private get pattern() {
    return this.timing.pattern ?? 'scattered';
  }

  /** How far a bird's pitch sits from the clip. */
  private get spread() {
    return this.timing.pitchSpread ?? (this.pattern === 'scattered' ? 0.06 : 0.05);
  }

  /**
   * Changes the slider value and drops anything planned after `now`. A higher
   * `density` plans more calls, to make up for the ones a gate will drop.
   */
  reset(value: number, now: number, density = 1) {
    this.value = value;
    this.density = density;
    this.nextTime = now + this.firstGap();
    this.bout = undefined;
    this.phrase = undefined;
  }

  private firstGap() {
    return firstGap(this.value, this.timing, this.rng) / this.density;
  }

  private gap() {
    return nextGap(this.value, this.timing, this.rng) / this.density;
  }

  /** Plans calls from the last queued one up to `now + lookahead`, leaving out those `gate` drops. */
  refill(now: number, gate?: CallGate, lookahead = this.lookahead): ScheduledCall[] {
    const out: ScheduledCall[] = [];
    if (this.value <= 0 || this.clipCount === 0) return out;
    const until = Math.min(now + lookahead, gate?.until ?? Infinity);
    // Refilled too late, for example after a long timer delay: start again from now.
    if (this.nextTime < now) this.nextTime = now + this.firstGap();
    while (this.nextTime <= until) {
      const t = this.nextTime;
      if (this.pattern !== 'scattered') {
        const call = this.pattern === 'phrases' ? this.inPhrase(t) : this.inBout(t);
        if (!gate || this.rng() < gate.chance(t)) out.push(call);
        continue;
      }
      this.nextTime += this.gap();
      if (gate && this.rng() >= gate.chance(t)) continue;
      const clip = pickClip(this.clipCount, this.lastClip, this.rng);
      out.push({
        time: t,
        clip,
        gain: between(this.rng, 0.6, 1),
        pan: between(this.rng, -0.8, 0.8),
        rate: between(this.rng, 1 - this.spread, 1 + this.spread),
      });
      this.lastClip = clip;
    }
    return out;
  }

  /** One run of calls from `time` on, on top of what is planned, which stays as it is. */
  run(time: number): ScheduledCall[] {
    const { nextTime, bout, lastSinger } = this;
    this.bout = { ...this.startBout(), left: 3 + Math.floor(this.rng() * 5) };
    this.nextTime = time;
    const out: ScheduledCall[] = [];
    while (this.bout) out.push(this.inBout(this.nextTime));
    Object.assign(this, { nextTime, bout, lastSinger });
    return out;
  }

  private newSinger(awayFrom?: number): Singer {
    let pan = between(this.rng, -0.8, 0.8);
    // A neighbour answering sits elsewhere.
    if (awayFrom !== undefined && Math.abs(pan - awayFrom) < 0.6) pan = awayFrom > 0 ? between(this.rng, -0.8, awayFrom - 0.6) : between(this.rng, awayFrom + 0.6, 0.8);
    return { pan, gain: between(this.rng, 0.6, 1), rate: between(this.rng, 1 - this.spread, 1 + this.spread), clip: -1, runLeft: 0 };
  }

  /** The song type a bird that repeats is on; after a run of them it changes to another. */
  private repeatedSong(singer: Singer): number {
    if (singer.runLeft <= 0) {
      const [lo, hi] = this.timing.runSongs ?? RUN_SONGS;
      singer.clip = pickClip(this.clipCount, singer.clip, this.rng);
      // Short runs are more common than long ones.
      singer.runLeft = Math.round(lo * (hi / lo) ** this.rng());
    }
    singer.runLeft--;
    return singer.clip;
  }

  private startBout(): Bout {
    const busy = this.value / SLIDER_MAX;
    const songs = this.pattern === 'bouts';
    const most = songs ? 2 + Math.round(9 * busy) : 2 + Math.round(4 * busy);
    const size = (songs ? 1 : 2) + Math.floor(this.rng() * (most - (songs ? 0 : 1)));
    // Often the same bird again, from the same perch.
    const first = this.lastSinger && this.rng() < 0.55 ? this.lastSinger : this.newSinger();
    const singers = [first];
    // Counter-singing: a neighbour answers, more often when there are many birds about.
    if (songs && this.timing.answers !== false && size >= 3 && this.rng() < 0.12 + 0.3 * busy) singers.push(this.newSinger(first.pan));
    this.lastSinger = first;
    return { singers, left: size, used: 0, count: 0, clip: pickClip(this.clipCount, this.lastClip, this.rng) };
  }

  /** The note at `t` in the current phrase, and when the next one comes. Notes ring on over each other. */
  private inPhrase(t: number): ScheduledCall {
    const playing = (this.phrase ??= { start: t, notes: phrase(this.clipCount, this.timing.home ?? [], this.rng), next: 0 });
    const note = playing.notes[playing.next++];
    if (playing.next < playing.notes.length) {
      this.nextTime = playing.start + playing.notes[playing.next].after;
    } else {
      // As for bouts, the rest makes up the phrase's share of time.
      const mean = meanGapForSlider(this.value, this.timing) / this.density;
      this.nextTime = t + Math.max(PHRASE_REST, (playing.notes.length * mean - note.after) * between(this.rng, 0.6, 1.4));
      this.phrase = undefined;
    }
    this.lastClip = note.clip;
    // One player, sitting still.
    return { time: t, clip: note.clip, gain: note.gain, pan: 0, rate: between(this.rng, 1 - this.spread, 1 + this.spread) };
  }

  /** The call at `t` in the current bout, and when the next one comes. */
  private inBout(t: number): ScheduledCall {
    const bout = (this.bout ??= this.startBout());
    const mean = meanGapForSlider(this.value, this.timing) / this.density;
    const songs = this.pattern === 'bouts';
    const singer = bout.singers[bout.count % bout.singers.length];
    // Songs vary, unless the species repeats one type for a while; a run of calls mostly repeats the same one.
    if (songs && this.timing.repertoire === 'repeats') bout.clip = this.repeatedSong(singer);
    else if (bout.count > 0 && (songs || this.rng() < 0.35)) bout.clip = pickClip(this.clipCount, bout.clip, this.rng);
    const clip = bout.clip;
    const jitter = this.spread / 10;
    const call: ScheduledCall = {
      time: t,
      clip,
      gain: singer.gain * between(this.rng, 0.9, 1),
      pan: Math.max(-0.8, Math.min(0.8, singer.pan + between(this.rng, -0.04, 0.04))),
      rate: singer.rate * between(this.rng, 1 - jitter, 1 + jitter),
    };
    this.lastClip = clip;
    bout.count++;
    bout.left--;
    if (bout.left > 0) {
      const length = (this.clipSeconds[clip] ?? DEFAULT_CLIP_SECONDS) / call.rate;
      // A pause after each song or call, at the species' own pace when known; an answer comes a little sooner.
      const sp = this.timing.songPause;
      const pause = songs
        ? sp ? between(this.rng, ...sp) : Math.min(6, Math.max(0.8, mean * between(this.rng, 0.15, 0.35)))
        : Math.min(1.5, Math.max(0.15, mean * between(this.rng, 0.04, 0.12)));
      const step = length + pause * (bout.singers.length > 1 ? 0.6 : 1);
      bout.used += step;
      this.nextTime = t + step;
    } else {
      // The rest makes up the bout's share of time, so the slider keeps its average.
      const share = bout.count * mean;
      const rest = Math.max(share - bout.used, mean * 0.5) * between(this.rng, 0.5, 1.5);
      this.bout = undefined;
      this.nextTime = t + rest;
    }
    return call;
  }
}
