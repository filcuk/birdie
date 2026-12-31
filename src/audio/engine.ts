// Web Audio engine: builds the graph, plays the voices in the mix, handles
// play/pause fades and the output. Timing decisions live in scheduler.ts
// and modulation.ts.
//
// Signal path: calls: source → per-call gain → per-call pan → voice gain
//              beds:  source → loop fade → drifting filter → drifting level → voice gain
//                     rare events in a bed: as calls, into the bed's voice gain
//              then:  level meter → limiter (calls) or fixed gain (beds)
//                     → master gain → fade gain → peak guard → output
//              A silent tone plays beside it to keep the page alive (keep-alive.ts).
//              The master meter listens just before the peak guard.
//
// Beds skip the limiter: it would turn them down on every loud call, and even on
// their own noise peaks, which makes steady noise sound jittery.

import { MATERIAL, materialFor, type Sound } from '../data/sounds';
import type { Material } from '../synth/material';
import { renderSamples } from '../synth/render';
import { hash } from '../synth/util';
import { type Anchor, audioAt, clampSpeed, playingAt, reanchor } from './clock';
import { gainForSlider, LIMITER, limiterMakeup, peakGuardCurve } from './curves';
import { createKeepAlive } from './keep-alive';
import { setMediaTitle, setPlaybackState, setupMediaSession } from './media-session';
import { DriftQueue, type DriftPoint } from './modulation';
import { envelopes, glideValue, PerformanceLog, Reader, type BedLog, type DriftName, type LoopMark } from './performance';
import { CallQueue, LOOKAHEAD_SECONDS, type Rng, type ScheduledCall, type CallGate } from './scheduler';
import { Startle } from './startle';

export type EngineState = 'stopped' | 'loading' | 'playing' | 'paused';

/** `level` and `rate` are 0–100; `rate` (how often calls occur) is ignored for beds. */
export interface VoiceMix {
  level: number;
  rate: number;
  /** Silenced for now. It keeps playing unheard, so its calls are still planned and remembered. */
  muted?: boolean;
  /**
   * Where calls come from, -1 (left) to 1 (right); each call varies a little around it.
   * Without it, every call lands somewhere random.
   */
  position?: number;
  /**
   * Moves with a bed instead of at random: a bed copies its swells, calls gather in them.
   * Ignored while no such bed is playing.
   */
  follow?: Follow;
}

export interface Follow {
  /** Key of the leading bed. */
  key: string;
  /** Seconds to trail behind it. */
  lag: number;
  /** Level range for a bed while following; its own drift range if missing. */
  level?: [number, number];
  /** The share of its calls the voice keeps while the leading bed plays, instead of following its swells. */
  keep?: number;
  /** Reacts to calls, or to rare events in a bed, instead of a bed's swells; `alarm`: it is an alarm call. */
  startle?: { by: Startler[]; alarm: boolean };
}

/** A sound that startles: walkers, or with `sudden` a bang. */
export interface Startler {
  /** Key of the voice it comes from. */
  key: string;
  sound: string;
  sudden?: boolean;
}

/** The voices that startle this one, to tell whether they changed. */
const startlers = (follow?: Follow) => String(follow?.startle?.by.map((s) => s.key));

/** What a voice's gain should be. */
const voiceGain = (mix: VoiceMix) => gainForSlider(mix.muted ? 0 : mix.level);

/** A follower's calls are planned this much denser, as on average half are dropped in lulls. */
const FOLLOW_DENSITY = 2;

/** Seconds a voice remembers what startled it: long enough to know how often that happens. */
const STARTLE_MEMORY = 400;

/** How far a single call can stray from its voice's position. */
const POSITION_SPREAD = 0.25;

export interface EngineOptions {
  title?: string;
  rng?: Rng;
  onStateChange?: (state: EngineState) => void;
}

/** Default ramp for slider moves, short enough to feel direct but long enough not to click. */
export const SLIDER_RAMP_SECONDS = 0.15;
export const PLAY_FADE_SECONDS = 2;
export const PAUSE_FADE_SECONDS = 0.8;
/** Fade for a voice being added to or removed from a playing mix. */
export const VOICE_FADE_SECONDS = 1;
const REFILL_MS = 5000;
/** Time constant for gliding to a new speed, short enough to feel direct. */
const SPEED_GLIDE = 0.05;
/** Crossfade where a bed's loop jumps to another place. */
const LOOP_FADE = 0.03;
/** How volumes change in a replay, about as they do live. */
const REPLAY_FADES = { add: VOICE_FADE_SECONDS, remove: VOICE_FADE_SECONDS / 2, change: SLIDER_RAMP_SECONDS };

/** A voice as the mix wants it. */
export interface WantedVoice {
  key: string;
  sound: string;
  mix: VoiceMix;
}

/** The voices in the mix from a moment on. */
export interface VoiceStep {
  time: number;
  voices: WantedVoice[];
}

/** A session to play again. Times are in playing time, from its start. */
export interface Replay {
  length: number;
  /** The rate its sounds were generated at; at another one they differ. */
  sampleRate: number;
  /** In time order. */
  calls: CallEvent[];
  beds: BedLog[];
  /** The mix over time, the first from the start; the last one plays on after the end. */
  voices: VoiceStep[];
}

interface Queued {
  source: AudioBufferSourceNode;
  nodes: AudioNode[];
  /** Start in playing time. */
  time: number;
  /** Its own playback rate, before the speed. */
  rate: number;
  event: CallEvent;
  /** From a replay, whose calls stay on the timeline even when stopped. */
  replayed: boolean;
}

/** A bed's loop playing from some place; it changes places only in a replay. */
interface Loop {
  source: AudioBufferSourceNode;
  fade: GainNode;
  /** Audio time it starts, how far into the loop, and how fast it runs from there. */
  audio: number;
  offset: number;
  speed: number;
  /** Audio time it gives way to the next one. */
  until: number;
}

/** What is left of a voice's part in a replay. */
interface Part {
  calls: Reader<CallEvent>;
  loops: Reader<LoopMark>;
  drifts: Record<DriftName, Reader<DriftPoint>>;
  volume: Reader<DriftPoint>;
  /** Whether everything to the end is scheduled, and live calls and drift after it are being planned. */
  handedOver: boolean;
}

/** A call the engine has scheduled, for the activity log and card highlights. */
export interface CallEvent {
  /** Key the voice was added under (see setVoice). */
  key: string;
  /** Sound definition ID. */
  sound: string;
  clip: number;
  /** Start in playing time, seconds. */
  time: number;
  /** Seconds of playing time. */
  duration: number;
  /** Its own playback rate, before the speed. */
  rate: number;
  /** Its level, before its voice's volume. */
  gain: number;
  /** Where it was heard, -1 (left) to 1 (right). */
  pan: number;
}

interface Glide {
  param: AudioParam;
  exponential: boolean;
}

interface Drift extends Glide {
  name: DriftName;
  queue: DriftQueue;
}

interface Channel {
  key: string;
  sound: Sound;
  gain: GainNode;
  /** Measures the voice after its volume, for the visualiser. */
  meter: AnalyserNode;
  buffers: AudioBuffer[];
  rate: number;
  position?: number;
  /** A bed's loop, and in a replay the places it jumps to next. */
  loops: Loop[];
  part?: Part;
  extra: AudioNode[];
  /** Only beds drift. */
  drifts?: Record<DriftName, Drift>;
  follow?: Follow;
  /** The bed this voice is following right now. */
  leader?: Channel;
  queue?: CallQueue;
  /** How far its calls, or a bed's rare events, are planned, in playing time. */
  plannedUntil?: number;
  /** How it has reacted to people walking past and to bangs. */
  startle?: Startle;
  /** Rare events in a bed, each kind planned on its own. */
  accents: Accent[];
  queued: Set<Queued>;
}

interface Accent {
  sound: string;
  buffers: AudioBuffer[];
  queue: CallQueue;
}

/** Accents have no slider; their timing is one fixed average. */
const ACCENT_RATE = 100;

/** Samples per peak reading (about 45 ms), long enough that no peak falls between two animation frames. */
const PEAK_SIZE = 2048;

/** Samples per level reading (about 20 ms). */
const METER_SIZE = 1024;

export class AudioEngine {
  private readonly rng: Rng;
  private title: string;
  private readonly onStateChange: (state: EngineState) => void;
  private readonly defs: Map<string, Sound>;

  /** What the mix should contain, whether or not the audio graph exists yet. */
  private desired = new Map<string, { sound: string; mix: VoiceMix }>();
  private master = 80;
  private _state: EngineState = 'stopped';

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private fadeGain: GainNode | null = null;
  /** Where voices of each type join the mix. */
  private inputs: Record<Sound['type'], AudioNode> | null = null;
  /** Last node before the output. */
  private output: AudioNode | null = null;
  /** The clip being replayed, and whether the mix should carry on playing after it. */
  private auditioning: { source: AudioBufferSourceNode; gain: GainNode; resume: boolean; done: () => void } | null = null;
  /** Plays replayed clips while the mix is paused; its own clock, so the mix's stands still. */
  private auditionCtx: AudioContext | null = null;
  /** Plays an unheard tone, so that browsers treat the page as playing media. */
  private keepAlive: ReturnType<typeof createKeepAlive> | null = null;
  private channels = new Map<string, Channel>();
  private loading = new Set<string>();
  private buffers = new Map<string, Promise<AudioBuffer[]>>();
  private readonly meterData = new Float32Array(METER_SIZE);
  /** Left and right, for the master meter. */
  private peakMeters: AnalyserNode[] = [];
  private readonly peakData = new Float32Array(PEAK_SIZE);
  private history: CallEvent[] = [];
  /** How the beds ran, so that a session can be played again. */
  private readonly log = new PerformanceLog();
  /** The session being played again, until its end is reached or it is taken over. */
  private replay: Replay | null = null;
  /** Each voice's volume in the replay. */
  private volumes = new Map<string, DriftPoint[]>();
  /** Whether the voices' parts are set up for the playing time as it is. */
  private cued = false;
  /**
   * Playing time runs at `anchor.speed` against the audio clock and stands still while
   * paused (fades out included); `pausedAt` is the audio time the current pause began.
   * Calls and drift are planned in playing time (see clock.ts).
   */
  private anchor: Anchor = { audio: 0, playing: 0, speed: 1 };
  private pausedAt: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Bumped on every play/pause/close so stale async work can tell it is out of date. */
  private generation = 0;
  /** True while the engine itself is pausing the element, to tell it apart from the OS doing so. */
  private selfPausing = false;

  constructor(sounds: Sound[], options: EngineOptions = {}) {
    this.defs = new Map(sounds.map((s) => [s.id, s]));
    this.rng = options.rng ?? Math.random;
    this.title = options.title ?? 'Birdie';
    this.onStateChange = options.onStateChange ?? (() => {});
  }

  get state() {
    return this._state;
  }

  /** Whether the engine can play this sound. */
  canPlay(sound: string) {
    return this.defs.has(sound);
  }

  /** Keys of the voices in the mix, in a replay as it is at that moment. */
  keys(): string[] {
    if (this.replay) return this.stepAt(this.now()).voices.map((v) => v.key);
    return [...this.desired.keys()];
  }

  /**
   * Adds a voice to the mix or updates it. `key` identifies this voice in the mix,
   * so the same sound can play several times (two robins) under different keys.
   * Unknown sounds are ignored. A replay has its own mix: call takeOver() before changing it.
   */
  setVoice(key: string, sound: string, mix: VoiceMix, fadeSeconds = SLIDER_RAMP_SECONDS) {
    if (!this.defs.has(sound)) return;
    const isNew = !this.desired.has(key);
    this.desired.set(key, { sound, mix: { ...mix } });
    const ch = this.channels.get(key);
    if (ch) {
      this.ramp(ch.gain.gain, voiceGain(mix), fadeSeconds);
      ch.position = mix.position;
      const minded = startlers(ch.follow);
      ch.follow = mix.follow;
      if (ch.queue && (ch.rate !== mix.rate || startlers(mix.follow) !== minded)) {
        ch.rate = mix.rate;
        this.requeue(ch);
        this.requeueStartled(key);
      }
      // A changed link takes effect now rather than at the next refill.
      if (this._state === 'playing' && this.leaderOf(ch) !== ch.leader) this.refillChannel(this.ctx!, ch);
    } else if (isNew && this.ctx && this._state !== 'loading') {
      void this.addChannel(key, VOICE_FADE_SECONDS);
    }
  }

  /** Fades a voice out and removes it from the mix. */
  removeVoice(key: string) {
    this.desired.delete(key);
    const ch = this.channels.get(key);
    if (!ch || !this.ctx) return;
    this.channels.delete(key);
    const now = this.ctx.currentTime;
    this.ramp(ch.gain.gain, 0, VOICE_FADE_SECONDS / 2, true);
    this.cancelQueued(ch, this.now());
    const end = now + VOICE_FADE_SECONDS / 2 + 0.05;
    for (const l of ch.loops) l.source.stop(end);
    setTimeout(() => this.disconnect(ch), (end - now) * 1000 + 500);
  }

  setMaster(value: number, fadeSeconds = SLIDER_RAMP_SECONDS) {
    this.master = value;
    if (this.masterGain) this.ramp(this.masterGain.gain, gainForSlider(value), fadeSeconds);
  }

  /** Lock-screen title, for example the current mode. */
  setTitle(title: string) {
    this.title = title;
    setMediaTitle(title);
  }

  /**
   * Current loudness per voice key (RMS, 0–1), for the visualiser.
   * Cheap enough to call every animation frame.
   */
  levels(): Map<string, number> {
    const out = new Map<string, number>();
    if (this._state !== 'playing') return out;
    for (const [key, ch] of this.channels) {
      ch.meter.getFloatTimeDomainData(this.meterData);
      let sum = 0;
      for (const x of this.meterData) sum += x * x;
      out.set(key, Math.sqrt(sum / METER_SIZE));
    }
    return out;
  }

  /**
   * Peak level of some voices together just now, for a group's meter: after their volume and
   * before the master volume, where 1 is full scale. Added up as unrelated sounds are, by power.
   */
  peakOf(keys: readonly string[]): number {
    if (this._state !== 'playing') return 0;
    let power = 0;
    for (const key of keys) {
      const ch = this.channels.get(key);
      if (!ch) continue;
      ch.meter.getFloatTimeDomainData(this.meterData);
      let max = 0;
      for (const x of this.meterData) max = Math.max(max, Math.abs(x));
      power += max * max;
    }
    // Every voice gets this boost on its way to the master volume.
    return Math.sqrt(power) * limiterMakeup();
  }

  /**
   * Loudest sample just now, left and right, for the master meter. Measured before
   * the peak guard, so it goes above 1 when the mix is too loud. Replayed clips are not included.
   */
  peaks(): [number, number] {
    // A suspended context keeps returning its last samples.
    if (this.ctx?.state !== 'running') return [0, 0];
    const [left = 0, right = 0] = this.peakMeters.map((meter) => {
      meter.getFloatTimeDomainData(this.peakData);
      let max = 0;
      for (const x of this.peakData) max = Math.max(max, Math.abs(x));
      // The signal is halved on its way into the peak guard.
      return max * 2;
    });
    return [left, right];
  }

  /**
   * Playing time, seconds (0 until the first sound): stops the moment pause is
   * pressed, while the sound still fades out, and carries on from there on play.
   * Call times in calls() are on this clock.
   */
  now(): number {
    if (!this.ctx) return this.anchor.playing;
    return playingAt(this.anchor, this.pausedAt ?? this.ctx.currentTime);
  }

  /** How fast playing time runs: 1 is normal, 3 three times as fast and pitched up with it. */
  get speed() {
    return this.anchor.speed;
  }

  /**
   * Changes the speed, like a tape: calls come sooner or later, beds drift faster or
   * slower, and everything is pitched with it. Calls already sounding change pitch;
   * the rest are planned again. Replayed clips keep their own pitch.
   */
  setSpeed(value: number) {
    const speed = clampSpeed(value);
    if (speed === this.anchor.speed) return;
    const ctx = this.ctx;
    if (!ctx) {
      this.anchor = { ...this.anchor, speed };
      return;
    }
    this.anchor = reanchor(this.anchor, this.pausedAt ?? ctx.currentTime, speed);
    const now = this.now();
    const at = ctx.currentTime;
    this.endReplay();
    if (this.replay) {
      for (const ch of this.channels.values())
        for (const item of ch.queued) item.source.playbackRate.setTargetAtTime(item.rate * speed, at, SPEED_GLIDE);
      if (this.pausedAt === null) this.cue(true);
      else this.cued = false;
      this.refill();
      return;
    }
    for (const ch of this.channels.values()) {
      const loop = this.loopNow(ch);
      if (loop) {
        // Gliding to the new speed leaves it a little ahead or behind.
        const slip = (loop.speed - speed) * SPEED_GLIDE;
        Object.assign(loop, { audio: at, offset: this.loopOffset(loop, at) + slip, speed });
        loop.source.playbackRate.setTargetAtTime(speed, at, SPEED_GLIDE);
        this.logLoop(ch);
      }
      for (const item of ch.queued) item.source.playbackRate.setTargetAtTime(item.rate * speed, at, SPEED_GLIDE);
      this.restartDrifts(ch, now);
      this.replan(ch, now);
    }
    this.refill();
  }

  /** Audio time of a moment in playing time. */
  private toAudio(playing: number) {
    return audioAt(this.anchor, playing);
  }

  /** Stops playing time now and drops calls that had not started, so none land in the fade-out. */
  private stopClock() {
    if (!this.ctx || this.pausedAt !== null) return;
    this.pausedAt = this.ctx.currentTime;
    const now = this.now();
    for (const ch of this.channels.values()) this.cancelQueued(ch, now);
  }

  /** Starts playing time again where it stopped, and plans calls afresh from here. */
  private startClock() {
    const ctx = this.ctx;
    if (!ctx || this.pausedAt === null) return;
    // From where it stopped, as the audio clock carried on through the fade-out.
    this.anchor = { ...reanchor(this.anchor, this.pausedAt), audio: ctx.currentTime };
    this.pausedAt = null;
    this.endReplay();
    if (this.replay) {
      this.cue();
      return;
    }
    const now = this.now();
    for (const ch of this.channels.values()) {
      // The loop and the drift ran on through the fade-out too. The loop is noted as it is;
      // the drift goes back to its plan, unheard as the mix is still silent.
      this.logLoop(ch);
      this.realign(ch, now);
      this.replan(ch, now);
    }
  }

  /** A bed's loop playing now. */
  private loopNow(ch: Channel): Loop | undefined {
    return ch.loops.findLast((l) => l.audio <= this.ctx!.currentTime);
  }

  private loopOffset(loop: Loop, audio: number) {
    return loop.offset + (audio - loop.audio) * loop.speed;
  }

  /** Notes where a bed's loop is now. */
  private logLoop(ch: Channel) {
    const loop = this.loopNow(ch);
    if (loop) this.log.loop(ch.key, { time: this.now(), offset: this.loopOffset(loop, this.ctx!.currentTime) });
  }

  /** Hands a bed's planned drift to Web Audio again, after the clocks moved apart. */
  private realign(ch: Channel, now: number) {
    const at = this.ctx!.currentTime;
    for (const d of Object.values(ch.drifts ?? {})) {
      d.param.cancelScheduledValues(at);
      d.param.setValueAtTime(d.queue.valueAt(now), at);
      this.rampThrough(d, d.queue.after(now));
    }
  }

  /** Every call since the engine started, oldest first. Includes calls queued for the future. */
  calls(): readonly CallEvent[] {
    return this.history;
  }

  /**
   * How the beds have run from playing time `from` on, and the sample rate the sounds were
   * generated at; null if nothing has played yet.
   */
  performance(from: number): { sampleRate: number; beds: BedLog[] } | null {
    const sampleRate = this.replay?.sampleRate ?? this.ctx?.sampleRate;
    return sampleRate ? { sampleRate, beds: this.log.since(from) } : null;
  }

  /** Whether a bed voice is playing: in the mix, level above 0. True while muted too. */
  isBedActive(key: string): boolean {
    const ch = this.channels.get(key);
    const voice = this.replay ? this.stepAt(this.now()).voices.find((v) => v.key === key) : this.desired.get(key);
    return this._state === 'playing' && !!ch?.drifts && (voice?.mix.level ?? 0) > 0;
  }

  /** Must be called from a user gesture the first time. */
  async play() {
    if (this._state === 'playing' || this._state === 'loading') return;
    // Playing during a replay ends the replay; it no longer needs to resume the mix itself.
    if (this.auditioning) {
      this.auditioning.resume = false;
      this.stopAudition();
    }
    const generation = ++this.generation;
    if (!this.ctx) {
      await this.build(generation);
      return;
    }
    this.setState('playing');
    await this.ctx.resume();
    // The mix plays without it, if need be.
    void this.keepAlive?.element.play().catch(() => {});
    if (generation !== this.generation) return;
    this.startClock();
    this.refill();
    this.addMissing();
    this.ramp(this.fadeGain!.gain, 1, PLAY_FADE_SECONDS, true);
  }

  async pause() {
    if (!this.ctx || (this._state !== 'playing' && this._state !== 'loading')) return;
    this.stopAudition();
    const generation = ++this.generation;
    const wasLoading = this._state === 'loading';
    this.stopClock();
    this.setState('paused');
    if (wasLoading) {
      // Loading stops at its next check; the graph stays so play() can resume.
      this.suspendOutput();
      return;
    }
    this.ramp(this.fadeGain!.gain, 0, PAUSE_FADE_SECONDS, true);
    await new Promise((r) => setTimeout(r, PAUSE_FADE_SECONDS * 1000));
    if (generation !== this.generation || !this.ctx) return;
    this.suspendOutput();
  }

  /**
   * Plays one clip on its own, centred and at its natural pitch. The mix pauses
   * for it (its clock stands still, so the timeline and calls wait) and plays on
   * afterwards if it was playing; a paused mix stays paused. The clip has its own
   * small audio context. `level` is its volume, 0–100, so it can be heard while the mix
   * is muted. Resolves when the clip has finished or was stopped.
   */
  async audition(soundId: string, clip: number, level = this.master): Promise<void> {
    const ctx = this.ctx;
    const sound = this.defs.get(soundId);
    if (!ctx || !sound) return;
    // Made and woken inside the tap, as browsers require.
    const out = (this.auditionCtx ??= new AudioContext({ sampleRate: ctx.sampleRate }));
    const woken = out.resume();
    const buffer = (await this.loadBuffers(ctx, sound))[clip];
    if (!buffer || ctx !== this.ctx) return;
    // A clip replacing another takes over its promise to resume the mix.
    const previous = this.auditioning;
    const carried = previous?.resume ?? false;
    if (previous) previous.resume = false;
    this.stopAudition();
    const playing = this._state === 'playing' || this._state === 'loading';
    const resume = playing || carried;
    if (playing) void this.pause();
    await woken;

    const source = out.createBufferSource();
    source.buffer = buffer;
    const gain = out.createGain();
    // Skips the limiter, so add the boost it would have given.
    gain.gain.value = gainForSlider(level) * limiterMakeup();
    source.connect(gain).connect(out.destination);
    // Starts as the mix finishes fading out.
    const lead = playing ? PAUSE_FADE_SECONDS * 0.75 : 0.05;

    return new Promise((resolve) => {
      const item = { source, gain, resume, done: resolve };
      this.auditioning = item;
      source.onended = () => this.endAudition(item);
      source.start(out.currentTime + lead);
    });
  }

  /** Stops a clip started with audition(), if any. */
  stopAudition() {
    const item = this.auditioning;
    if (!item) return;
    item.source.onended = null;
    try {
      item.source.stop();
    } catch {
      // Not started yet or already stopped.
    }
    this.endAudition(item);
  }

  private endAudition(item: NonNullable<AudioEngine['auditioning']>) {
    if (this.auditioning !== item) return;
    this.auditioning = null;
    item.source.disconnect();
    item.gain.disconnect();
    item.done();
    if (item.resume && this._state === 'paused') void this.play();
  }

  toggle() {
    return this._state === 'playing' || this._state === 'loading' ? this.pause() : this.play();
  }

  /** Tears everything down. The next play() starts from scratch. */
  async close() {
    this.stopAudition();
    void this.auditionCtx?.close();
    this.auditionCtx = null;
    this.generation++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    document.removeEventListener('visibilitychange', this.onVisible);
    for (const ch of this.channels.values()) {
      this.cancelQueued(ch, -Infinity);
      for (const l of ch.loops) l.source.stop();
    }
    this.channels.clear();
    this.loading.clear();
    this.buffers.clear();
    this.history = [];
    this.log.clear();
    this.replay = null;
    this.volumes.clear();
    this.cued = false;
    this.anchor = { audio: 0, playing: 0, speed: this.anchor.speed };
    this.pausedAt = null;
    this.selfPausing = true;
    this.keepAlive?.release();
    this.keepAlive = null;
    const ctx = this.ctx;
    this.ctx = null;
    this.masterGain = this.fadeGain = null;
    this.inputs = null;
    this.output = null;
    this.peakMeters = [];
    this.setState('stopped');
    await ctx?.close();
  }

  private async build(generation: number) {
    this.setState('loading');
    const ctx = this.makeContext();
    this.ctx = ctx;
    // Playing time starts with the sound, not while it is still loading.
    this.pausedAt = ctx.currentTime;
    this.anchor = { audio: ctx.currentTime, playing: this.anchor.playing, speed: this.anchor.speed };

    const fadeGain = ctx.createGain();
    fadeGain.gain.value = 0;
    const masterGain = ctx.createGain();
    masterGain.gain.value = gainForSlider(this.master);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = LIMITER.threshold;
    limiter.knee.value = 0;
    limiter.ratio.value = LIMITER.ratio;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    limiter.connect(masterGain);
    // The same boost the limiter adds, so beds and calls keep their balance.
    const beds = ctx.createGain();
    beds.gain.value = limiterMakeup();
    beds.connect(masterGain);
    this.inputs = { bed: beds, call: limiter };
    // The curve covers inputs up to ±2, so halve the signal on the way in.
    const halve = ctx.createGain();
    halve.gain.value = 0.5;
    // Always stereo, so a mono clip on its own still reaches both sides of the meter.
    halve.channelCount = 2;
    halve.channelCountMode = 'explicit';
    const guard = ctx.createWaveShaper();
    guard.curve = peakGuardCurve();
    masterGain.connect(fadeGain).connect(halve).connect(guard);
    this.output = halve;
    const sides = ctx.createChannelSplitter(2);
    halve.connect(sides);
    this.peakMeters = [0, 1].map((side) => {
      const meter = ctx.createAnalyser();
      meter.fftSize = PEAK_SIZE;
      sides.connect(meter, side);
      return meter;
    });
    this.masterGain = masterGain;
    this.fadeGain = fadeGain;

    guard.connect(ctx.destination);
    // Started inside the user gesture, before any awaits. The mix plays without it, if need be.
    this.keepAlive = createKeepAlive();
    this.keepAlive.element.addEventListener('pause', this.onElementPause);
    void this.keepAlive.element.play().catch(() => {});
    ctx.addEventListener('statechange', this.onContextState);
    setupMediaSession(this.title, { play: () => void this.play(), pause: () => void this.pause() });

    this.timer = setInterval(() => this.refill(), REFILL_MS);
    document.addEventListener('visibilitychange', this.onVisible);

    // All at once: beds are generated in workers, clips are fetched. One that fails stays silent.
    await Promise.allSettled(this.wantedKeys().map((id) => this.addChannel(id, 0)));
    if (generation !== this.generation || this.ctx !== ctx) return;

    this.startClock();
    this.setState('playing');
    this.refill();
    this.addMissing();
    this.ramp(fadeGain.gain, 1, PLAY_FADE_SECONDS, true, 0);
  }

  /** An audio context at the replay's sample rate, or else (or if that is refused) the device's own. */
  private makeContext() {
    const options: AudioContextOptions = { latencyHint: 'playback' };
    if (this.replay) {
      try {
        return new AudioContext({ ...options, sampleRate: this.replay.sampleRate });
      } catch {
        // Not a rate this browser can do; generated sounds will differ a little.
      }
    }
    return new AudioContext(options);
  }

  /** Voices to have ready: those in the mix, and those a replay has at any time. */
  private wantedKeys(): string[] {
    const replayed = this.replay?.voices.flatMap((s) => s.voices.map((v) => v.key)) ?? [];
    return [...new Set([...this.desired.keys(), ...replayed])];
  }

  /** A voice as the mix wants it, or as the replay last has it. */
  private wantedVoice(key: string): Omit<WantedVoice, 'key'> | undefined {
    const step = this.replay?.voices.findLast((s) => s.voices.some((v) => v.key === key));
    return this.desired.get(key) ?? step?.voices.find((v) => v.key === key);
  }

  /** Starts voices that were added while the graph was still loading. */
  private addMissing() {
    for (const id of this.wantedKeys()) {
      if (!this.channels.has(id)) void this.addChannel(id, VOICE_FADE_SECONDS);
    }
  }

  private loadBuffers(ctx: AudioContext, sound: Sound) {
    let cached = this.buffers.get(sound.id);
    if (!cached) {
      cached = loadBuffers(ctx, sound);
      this.buffers.set(sound.id, cached);
      cached.catch(() => this.buffers.delete(sound.id));
    }
    return cached;
  }

  /** Builds a voice's nodes and starts it, fading in over `fadeSeconds`. */
  private async addChannel(key: string, fadeSeconds: number) {
    const ctx = this.ctx;
    const wanted = this.wantedVoice(key);
    const sound = wanted && this.defs.get(wanted.sound);
    if (!ctx || !sound || this.channels.has(key) || this.loading.has(key)) return;
    this.loading.add(key);
    let buffers: AudioBuffer[];
    try {
      buffers = await this.loadBuffers(ctx, sound);
    } finally {
      this.loading.delete(key);
    }
    const mix = this.wantedVoice(key)?.mix;
    if (ctx !== this.ctx || !mix || this.channels.has(key)) return;

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    const meter = ctx.createAnalyser();
    meter.fftSize = METER_SIZE;
    gain.connect(meter).connect(this.inputs![sound.type]);
    if (this.replay) {
      // Cueing its part sets the volume.
      gain.gain.value = 0;
    } else if (fadeSeconds > 0) {
      gain.gain.value = 0;
      this.ramp(gain.gain, voiceGain(mix), fadeSeconds, true, 0);
    } else {
      gain.gain.value = voiceGain(mix);
    }
    const ch: Channel = {
      key,
      sound,
      gain,
      meter,
      buffers,
      rate: mix.rate,
      position: mix.position,
      follow: mix.follow,
      loops: [],
      extra: [],
      accents: [],
      queued: new Set(),
    };

    if (sound.type === 'bed') {
      const filter = ctx.createBiquadFilter();
      filter.type = sound.filter;
      filter.Q.value = sound.q;
      const swell = ctx.createGain();
      filter.connect(swell).connect(gain);
      ch.drifts = {
        frequency: {
          name: 'frequency',
          param: filter.frequency,
          queue: new DriftQueue(sound.drift.frequency, this.rng),
          exponential: true,
        },
        level: {
          name: 'level',
          param: swell.gain,
          queue: new DriftQueue(sound.drift.level, this.rng),
          exponential: false,
        },
      };
      ch.extra = [filter, swell];
      if (!this.replay) this.startBed(ch, this.now());
    } else {
      ch.queue = new CallQueue(buffers.length, sound.timing, this.rng, undefined, buffers.map((b) => b.duration));
      ch.queue.reset(mix.rate, this.now());
    }
    this.channels.set(key, ch);
    const accents = sound.type === 'bed' ? (sound.accents ?? []).map((id) => this.addAccent(ctx, ch, id)) : [];
    if (this.replay) {
      // A replay needs them from the start, and a voice that comes late its part.
      await Promise.all(accents);
      if (ctx !== this.ctx || this.channels.get(key) !== ch) return;
      if (this.replay && this.cued) this.cueChannel(ch, this.now());
    }
    if (this._state !== 'playing') return;
    this.refillChannel(ctx, ch);
    // Voices that were waiting for this one to follow.
    for (const other of this.channels.values()) if (other.follow?.key === key && !other.follow.startle) this.refillChannel(ctx, other);
    this.requeueStartled(key);
  }

  /** Sets a bed going live from playing time `time`, at random. */
  private startBed(ch: Channel, time: number) {
    for (const d of Object.values(ch.drifts!)) {
      const point = d.queue.start(time);
      const at = Math.max(this.ctx!.currentTime, this.toAudio(time));
      // A replay taken over may have had other plans.
      d.param.cancelScheduledValues(at);
      d.param.setValueAtTime(point.value, at);
      this.log.restart(ch.key, d.name, point);
    }
    // At a random point, so beds do not line up the same way every time.
    const offset = this.rng() * ch.buffers[0].duration;
    this.startLoop(ch, time, offset);
    this.log.loop(ch.key, { time, offset });
  }

  /** Plays a bed's loop from `offset` seconds into it at playing time `time`, in place of the one before. */
  private startLoop(ch: Channel, time: number, offset: number) {
    const ctx = this.ctx!;
    const { speed } = this.anchor;
    const at = Math.max(ctx.currentTime, this.toAudio(time));
    const source = ctx.createBufferSource();
    source.buffer = ch.buffers[0];
    source.loop = true;
    source.playbackRate.value = speed;
    const fade = ctx.createGain();
    if (ch.loops.length) {
      fade.gain.setValueAtTime(0, at);
      fade.gain.linearRampToValueAtTime(1, at + LOOP_FADE);
    }
    this.endLoops(ch, at);
    source.connect(fade).connect(ch.extra[0]);
    const loop: Loop = { source, fade, audio: at, offset, speed, until: Infinity };
    source.onended = () => {
      ch.loops = ch.loops.filter((l) => l !== loop);
      source.disconnect();
      fade.disconnect();
    };
    const { duration } = source.buffer;
    source.start(at, ((offset % duration) + duration) % duration);
    ch.loops.push(loop);
  }

  /** Fades out a bed's loops at audio time `at`; those that would start later never do. */
  private endLoops(ch: Channel, at: number) {
    for (const l of ch.loops) {
      if (l.until <= at) continue;
      l.until = at;
      l.fade.gain.cancelScheduledValues(at);
      l.fade.gain.setValueAtTime(1, at);
      l.fade.gain.linearRampToValueAtTime(0, at + LOOP_FADE);
      l.source.stop(l.audio > at ? at : at + LOOP_FADE);
    }
  }

  /** Makes a bed's rare events; the bed does not wait for them. */
  private async addAccent(ctx: AudioContext, ch: Channel, id: string) {
    const sound = this.defs.get(id);
    if (sound?.type !== 'call') return;
    let buffers: AudioBuffer[];
    try {
      buffers = await this.loadBuffers(ctx, sound);
    } catch {
      return; // The bed plays on without them.
    }
    if (ctx !== this.ctx || this.channels.get(ch.key) !== ch) return;
    const queue = new CallQueue(buffers.length, sound.timing, this.rng, undefined, buffers.map((b) => b.duration));
    queue.reset(ACCENT_RATE, this.now());
    ch.accents.push({ sound: id, buffers, queue });
    if (this._state !== 'playing' || this.replay) return;
    this.refillChannel(ctx, ch);
    this.requeueStartled(ch.key, id);
  }

  /** The bed a voice should follow, if it is playing. One that only startles it is not followed. */
  private leaderOf(ch: Channel): Channel | undefined {
    const leader = ch.follow?.startle ? undefined : ch.follow && this.channels.get(ch.follow.key);
    return leader?.drifts && leader !== ch ? leader : undefined;
  }

  /** Tops every call and drift queue up to the lookahead. Runs on a timer and when the page becomes visible. */
  private refill() {
    const ctx = this.ctx;
    if (!ctx || this._state !== 'playing') return;
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    // Followers read what their leader has planned, so leaders go first.
    const channels = [...this.channels.values()];
    for (const ch of channels) if (!ch.follow) this.refillChannel(ctx, ch);
    for (const ch of channels) if (ch.follow) this.refillChannel(ctx, ch);
    this.endReplay();
  }

  private refillChannel(ctx: AudioContext, ch: Channel) {
    const now = this.now();
    // About the same stretch of audio time stays queued at any speed.
    const ahead = LOOKAHEAD_SECONDS * this.anchor.speed;
    if (this.replay && !this.playPart(ctx, ch, now, now + ahead)) return;
    const leader = this.leaderOf(ch);
    if (leader !== ch.leader) this.relink(ch, leader, now);
    const lead = leader?.drifts?.level.queue;
    const { lag = 0, level } = ch.follow ?? {};
    if (ch.drifts) {
      const { frequency, level: swell } = ch.drifts;
      this.glide(ch, frequency, lead ? frequency.queue.follow(lead, lag, now) : frequency.queue.refill(now, ahead));
      this.glide(ch, swell, lead ? swell.queue.follow(lead, lag, now, level) : swell.queue.refill(now, ahead));
    }
    if (ch.queue) {
      const { keep } = ch.follow ?? {};
      const gate = ch.follow?.startle
        ? this.startled(ctx, ch, now)
        : lead && (keep !== undefined ? { until: Infinity, chance: () => keep } : { until: lead.plannedUntil + lag, chance: (t: number) => lead.positionAt(t - lag) });
      for (const call of ch.queue.refill(now, gate, ahead)) this.schedule(ctx, ch, call);
    }
    for (const a of ch.accents) for (const call of a.queue.refill(now, undefined, ahead)) this.schedule(ctx, ch, call, a);
    ch.plannedUntil = now + ahead;
  }

  /** What lets a voice's calls through that falls silent as people walk past or something bangs; an alarm call is given at some of them. */
  private startled(ctx: AudioContext, ch: Channel, now: number): CallGate {
    const { by, alarm } = ch.follow!.startle!;
    const startle = (ch.startle ??= new Startle(this.rng, alarm));
    startle.forget(now - STARTLE_MEMORY);
    const from = this.history.findLastIndex((e) => e.time < now - STARTLE_MEMORY) + 1;
    const frights = this.history.slice(from).flatMap(({ key, sound, time, duration }) => {
      const s = by.find((b) => b.key === key && b.sound === sound);
      return s ? [{ time, duration, sudden: s.sudden }] : [];
    });
    for (const at of startle.notice(frights, now)) for (const call of ch.queue!.run(at)) this.schedule(ctx, ch, call);
    // No further than the frights are known.
    return startle.gate(Math.min(...by.map(({ key }) => this.channels.get(key)?.plannedUntil ?? Infinity)));
  }

  /** Plans the voices again that `key` startles (with one sound of its, if given), once its plans have changed. */
  private requeueStartled(key: string, sound?: string) {
    const minds = (s: Startler) => s.key === key && (!sound || s.sound === sound);
    for (const ch of this.channels.values()) if (ch.queue && ch.follow?.startle?.by.some(minds)) this.requeue(ch);
  }

  /** Plans more drift for a bed. */
  private glide(ch: Channel, drift: Drift, points: DriftPoint[]) {
    this.log.glide(ch.key, drift.name, points);
    this.rampThrough(drift, points);
  }

  private rampThrough(drift: Glide, points: DriftPoint[]) {
    for (const p of points) {
      const time = this.toAudio(p.time);
      if (drift.exponential) drift.param.exponentialRampToValueAtTime(p.value, time);
      else drift.param.linearRampToValueAtTime(p.value, time);
    }
  }

  /** Drops what a voice has planned, so it can go on with a new leader or on its own. */
  private relink(ch: Channel, leader: Channel | undefined, now: number) {
    ch.leader = leader;
    this.restartDrifts(ch, now);
    if (ch.queue) this.replan(ch, now);
  }

  /** Drops a bed's planned drift after playing time `now`, holding where it was. */
  private restartDrifts(ch: Channel, now: number) {
    const at = this.ctx!.currentTime;
    for (const d of Object.values(ch.drifts ?? {})) {
      // The planned value, not `param.value`, which Firefox does not keep up to date.
      const from = d.queue.restart(now);
      d.param.cancelScheduledValues(at);
      d.param.setValueAtTime(from.value, at);
      this.log.restart(ch.key, d.name, from);
    }
  }

  /** Cancels a voice's queued calls that have not started and plans them again. */
  private requeue(ch: Channel) {
    const ctx = this.ctx!;
    this.replan(ch, this.now());
    if (this._state === 'playing') this.refillChannel(ctx, ch);
  }

  /** A voice that is hushed is meant to call less, so nothing makes up for it. */
  private density(ch: Channel) {
    return ch.leader && ch.follow?.keep === undefined ? FOLLOW_DENSITY : 1;
  }

  private replan(ch: Channel, now: number) {
    this.cancelQueued(ch, now + 0.05 * this.anchor.speed);
    ch.startle = undefined;
    ch.queue?.reset(ch.rate, now, this.density(ch));
    for (const a of ch.accents) a.queue.reset(ACCENT_RATE, now);
  }

  private schedule(ctx: AudioContext, ch: Channel, call: ScheduledCall, from: { sound: string; buffers: AudioBuffer[] } = { sound: ch.sound.id, buffers: ch.buffers }) {
    const buffer = from.buffers[call.clip];
    const pan = ch.position === undefined ? call.pan : Math.max(-1, Math.min(1, ch.position + call.pan * POSITION_SPREAD));
    const event: CallEvent = { ...call, key: ch.key, sound: from.sound, duration: buffer.duration / call.rate, pan };
    this.remember(event);
    this.startCall(ctx, ch, event, buffer);
  }

  /** Schedules a call. One that should have started already is joined partway through. */
  private startCall(ctx: AudioContext, ch: Channel, event: CallEvent, buffer: AudioBuffer, replayed = false) {
    const at = Math.max(ctx.currentTime, this.toAudio(event.time));
    const offset = Math.max(0, playingAt(this.anchor, at) - event.time) * event.rate;
    if (offset >= buffer.duration) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = event.rate * this.anchor.speed;
    const gain = ctx.createGain();
    gain.gain.value = event.gain;
    const pan = ctx.createStereoPanner();
    pan.pan.value = event.pan;
    source.connect(gain).connect(pan).connect(ch.gain);
    const item: Queued = { source, nodes: [source, gain, pan], time: event.time, rate: event.rate, event, replayed };
    source.onended = () => {
      ch.queued.delete(item);
      for (const n of item.nodes) n.disconnect();
    };
    source.start(at, offset);
    ch.queued.add(item);
  }

  /** Stops queued calls starting after playing time `after` (all of them for -Infinity). */
  private cancelQueued(ch: Channel, after: number) {
    for (const item of ch.queued) {
      if (item.time <= after) continue;
      item.source.onended = null;
      try {
        item.source.stop();
      } catch {
        // Already stopped.
      }
      for (const n of item.nodes) n.disconnect();
      ch.queued.delete(item);
      if (!item.replayed) this.history = this.history.filter((e) => e !== item.event);
    }
  }

  private remember(event: CallEvent) {
    // Keep time order; calls from different voices are planned independently.
    let i = this.history.length;
    while (i > 0 && this.history[i - 1].time > event.time) i--;
    this.history.splice(i, 0, event);
  }

  private disconnect(ch: Channel) {
    for (const l of ch.loops) {
      l.source.disconnect();
      l.fade.disconnect();
    }
    for (const n of ch.extra) n.disconnect();
    ch.gain.disconnect();
    ch.meter.disconnect();
  }

  /**
   * Glides to `target`. Pass `from` when the param was set just now: Firefox still
   * reads back the node's default (1 for a gain) at that point, so a fade-in would
   * start at full volume.
   */
  private ramp(param: AudioParam, target: number, seconds: number, linear = false, from = param.value) {
    const now = this.ctx!.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(from, now);
    if (linear) param.linearRampToValueAtTime(target, now + seconds);
    else param.setTargetAtTime(target, now, Math.max(seconds, 0.01) / 3);
  }

  /**
   * Loads a session to play again, in place of whatever was playing. play() starts at
   * playing time `position` and goes on live after the end, with the last mix.
   */
  load(replay: Replay, position = 0) {
    void this.close();
    this.replay = replay;
    this.setVolumes();
    this.history = [...replay.calls];
    this.log.load(replay.beds);
    this.anchor = { ...this.anchor, playing: Math.min(replay.length, Math.max(0, position)) };
  }

  /**
   * Makes a session of what has played so far, so that seek() can go back in it; the sounds
   * stay ready. `voices` is the mix over time, up to now. Returns whether there was anything.
   */
  rewind(voices: VoiceStep[]): boolean {
    this.endReplay();
    if (this.replay) return true;
    const length = this.now();
    if (!this.ctx || this._state === 'loading' || length <= 0 || !voices.length) return false;
    this.replay = {
      length,
      sampleRate: this.ctx.sampleRate,
      calls: this.history.filter((e) => e.time <= length),
      beds: this.log.since(voices[0].time),
      voices,
    };
    // Calls sounding now have played: they stay on the timeline when cut off to go back.
    for (const ch of this.channels.values()) for (const item of ch.queued) if (item.time <= length) item.replayed = true;
    this.cued = false;
    this.setVolumes();
    return true;
  }

  /** Lets go of what was over before playing time `time`; it cannot be played again. */
  forget(time: number) {
    if (this.replay) return;
    this.history = this.history.filter((e) => e.time + e.duration > time);
    this.log.load(this.log.since(time));
  }

  /** Whether a session is loaded and has not gone live yet, by reaching its end or being taken over. */
  isReplaying(): boolean {
    this.endReplay();
    return this.replay !== null;
  }

  /** Jumps to another moment of the replay; from its end it goes on live. */
  async seek(position: number) {
    if (!this.replay) return;
    const playing = this._state === 'playing' || this._state === 'loading';
    if (playing) await this.pause();
    if (!this.replay || this._state === 'playing' || this._state === 'loading') return;
    this.anchor = { ...this.anchor, audio: this.pausedAt ?? 0, playing: Math.min(this.replay.length, Math.max(0, position)) };
    this.cued = false;
    if (playing) await this.play();
  }

  /** Changes what is muted, or how loud voices are, for the rest of a replay. */
  setReplayVoices(voices: VoiceStep[]) {
    if (!this.replay) return;
    const old = this.volumes;
    this.replay = { ...this.replay, voices };
    this.setVolumes();
    if (!this.ctx || !this.cued || this.pausedAt !== null) {
      this.cued = false;
      return;
    }
    const now = this.now();
    const then = now + SLIDER_RAMP_SECONDS;
    for (const ch of this.channels.values()) {
      const next = this.volumes.get(ch.key) ?? [];
      this.cueVolume(ch, now, [
        { time: now, value: glideValue(old.get(ch.key) ?? [], now) },
        { time: then, value: glideValue(next, then) },
        ...next.filter((p) => p.time > then),
      ]);
    }
    this.refill();
  }

  /** Works out each voice's volume in the replay; its last mix is what plays on after it. */
  private setVolumes() {
    const { voices, beds, length } = this.replay!;
    // A bed is heard from its first loop on; one that never got that far starts at the end.
    const heardFrom = (key: string, time: number) => {
      const voice = voices.flatMap((s) => s.voices).find((v) => v.key === key);
      if (!voice || this.defs.get(voice.sound)?.type !== 'bed') return time;
      const loops = beds.find((b) => b.key === key)?.loops ?? [];
      return time === voices[0].time && loops[0]?.time <= time ? time : (loops.find((m) => m.time >= time)?.time ?? length);
    };
    const gains = (s: VoiceStep) => new Map(s.voices.map((v) => [v.key, voiceGain(v.mix)]));
    this.volumes = envelopes(voices.map((s) => ({ time: s.time, gains: gains(s) })), REPLAY_FADES, heardFrom);
    this.want(voices.at(-1)?.voices ?? []);
  }

  private want(voices: readonly WantedVoice[]) {
    this.desired = new Map(
      voices.filter((v) => this.defs.has(v.sound)).map((v) => [v.key, { sound: v.sound, mix: { ...v.mix } }]),
    );
  }

  private stepAt(time: number): VoiceStep {
    const { voices } = this.replay!;
    return voices.findLast((s) => s.time <= time) ?? voices[0] ?? { time: 0, voices: [] };
  }

  /**
   * Sets every voice up to play its part from now on; refill() then schedules it. Calls
   * sounding now are joined partway, or left to ring with `keepCalls`.
   */
  private cue(keepCalls = false) {
    this.cued = true;
    // Without what was planned past the end; that will be planned again.
    this.log.load(this.replay!.beds);
    const now = this.now();
    for (const ch of this.channels.values()) this.cueChannel(ch, now, keepCalls);
    // Linked from the start, as linking later would drop the recorded drift.
    for (const ch of this.channels.values()) ch.leader = this.leaderOf(ch);
  }

  private cueChannel(ch: Channel, now: number, keepCalls = false) {
    const { calls, beds } = this.replay!;
    const at = this.ctx!.currentTime;
    this.cancelQueued(ch, keepCalls ? now : -Infinity);
    this.endLoops(ch, at);
    const bed = beds.find((b) => b.key === ch.key);
    ch.leader = this.leaderOf(ch);
    ch.part = {
      calls: new Reader(calls.filter((c) => c.key === ch.key && (keepCalls ? c.time > now : c.time + c.duration > now)), -Infinity),
      loops: new Reader(bed?.loops ?? [], now),
      drifts: { frequency: new Reader(bed?.frequency ?? [], now), level: new Reader(bed?.level ?? [], now) },
      volume: new Reader([], now),
      handedOver: false,
    };
    for (const d of Object.values(ch.drifts ?? {})) {
      const points = ch.part.drifts[d.name].takePast(now);
      d.queue.load(points);
      d.param.cancelScheduledValues(at);
      if (!points.length) continue;
      d.param.setValueAtTime(d.queue.valueAt(now), at);
      this.rampThrough(d, d.queue.after(now));
    }
    this.cueVolume(ch, now, this.volumes.get(ch.key) ?? []);
  }

  private cueVolume(ch: Channel, now: number, points: readonly DriftPoint[]) {
    if (!ch.part) return;
    const at = this.ctx!.currentTime;
    ch.part.volume = new Reader(points, now);
    ch.gain.gain.cancelScheduledValues(at);
    ch.gain.gain.setValueAtTime(glideValue(points, now), at);
    this.rampThrough({ param: ch.gain.gain, exponential: false }, ch.part.volume.takePast(now).filter((p) => p.time > now));
  }

  /**
   * Schedules a voice's part up to playing time `until`. Returns whether the voice is due to
   * be planned live as well: the end is within reach and it plays on after it.
   */
  private playPart(ctx: AudioContext, ch: Channel, now: number, until: number): boolean {
    const { part } = ch;
    if (!part || !this.cued) return false;
    if (part.handedOver) return this.desired.has(ch.key);
    const { length } = this.replay!;
    const last = until >= length;
    const to = Math.min(until, length);
    for (const d of Object.values(ch.drifts ?? {})) {
      // The drift recorded past the end is played too, and carried on from.
      const points = part.drifts[d.name].takePast(last ? Infinity : to);
      this.rampThrough(d, d.queue.extend(points, now));
    }
    this.rampThrough({ param: ch.gain.gain, exponential: false }, part.volume.takePast(last ? Infinity : to));
    for (const m of part.loops.take(to)) {
      const from = Math.max(now, m.time);
      this.startLoop(ch, from, m.offset + from - m.time);
    }
    for (const c of part.calls.take(to)) {
      const buffers = c.sound === ch.sound.id ? ch.buffers : ch.accents.find((a) => a.sound === c.sound)?.buffers;
      if (buffers?.[c.clip]) this.startCall(ctx, ch, c, buffers[c.clip], true);
    }
    if (!last) return false;
    part.handedOver = true;
    if (!this.desired.has(ch.key)) return false;
    const end = Math.max(now, length);
    // A bed that had not started yet has nothing to carry on from.
    if (ch.drifts && (!ch.loops.some((l) => l.until === Infinity) || !ch.drifts.level.queue.plannedUntil)) this.startBed(ch, end);
    ch.queue?.reset(ch.rate, end, this.density(ch));
    for (const a of ch.accents) a.queue.reset(ACCENT_RATE, end);
    return true;
  }

  /** Once its end has passed and all plays on live, a replay is over. */
  private endReplay() {
    if (!this.replay || !this.cued || this.now() < this.replay.length) return;
    if ([...this.channels.values()].some((ch) => !ch.part?.handedOver)) return;
    this.replay = null;
    this.dropUnwanted();
  }

  /** Lets go of voices that are not in the mix any more; they are silent already, or fade out. */
  private dropUnwanted() {
    for (const [key, ch] of this.channels) {
      ch.part = undefined;
      if (!this.desired.has(key)) this.removeVoice(key);
    }
  }

  /** Drops the rest of a replay and goes on live from here, with the mix as it is now. */
  takeOver() {
    this.endReplay();
    if (!this.replay) return;
    if (this.ctx && !this.cued) this.cue();
    const now = this.now();
    const { voices } = this.stepAt(now);
    this.replay = null;
    this.want(voices);
    this.log.truncate(now);
    for (const ch of this.channels.values()) this.cancelQueued(ch, now);
    // Not started yet, a call right at the start has not been heard either.
    this.history = this.history.filter((e) => e.time < now || (this.ctx !== null && e.time === now));
    if (!this.ctx) return;
    for (const ch of this.channels.values()) {
      const mix = this.desired.get(ch.key)?.mix;
      const volume = glideValue(this.volumes.get(ch.key) ?? [], now);
      this.ramp(ch.gain.gain, mix ? voiceGain(mix) : 0, SLIDER_RAMP_SECONDS, true, volume);
      if (!mix) continue;
      ch.rate = mix.rate;
      ch.position = mix.position;
      ch.follow = mix.follow;
      if (ch.drifts) {
        const loop = this.loopNow(ch);
        if (!loop || !ch.drifts.level.queue.plannedUntil) this.startBed(ch, now);
        else {
          // It may have been about to jump elsewhere.
          if (ch.loops.at(-1) !== loop || loop.until < Infinity) this.startLoop(ch, now, this.loopOffset(loop, this.ctx.currentTime));
          this.logLoop(ch);
          this.restartDrifts(ch, now);
        }
      }
    }
    this.dropUnwanted();
    for (const ch of this.channels.values()) {
      ch.leader = this.leaderOf(ch);
      this.replan(ch, now);
    }
    this.refill();
    if (this._state === 'playing') this.addMissing();
  }

  private suspendOutput() {
    this.selfPausing = true;
    this.keepAlive?.element.pause();
    // The pause event is dispatched asynchronously; clear the flag after it.
    setTimeout(() => (this.selfPausing = false));
    void this.ctx?.suspend();
  }

  /** The OS or browser paused the element (phone call, other app's audio): show as paused. */
  private readonly onElementPause = () => {
    if (this.selfPausing || this._state !== 'playing' || !this.ctx) return;
    this.generation++;
    this.stopClock();
    this.fadeGain?.gain.setValueAtTime(0, this.ctx.currentTime);
    this.setState('paused');
    void this.ctx.suspend();
  };

  private readonly onContextState = () => {
    const ctx = this.ctx;
    if (!ctx || this._state !== 'playing' || ctx.state === 'running') return;
    // Suspended or interrupted by the system. Try to recover; if that is refused, show as paused.
    ctx.resume().catch(() => this.onElementPause());
  };

  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') this.refill();
  };

  private setState(state: EngineState) {
    if (state === this._state) return;
    this._state = state;
    setPlaybackState(state === 'playing' ? 'playing' : state === 'paused' ? 'paused' : 'none');
    this.onStateChange(state);
  }
}

async function decode(ctx: AudioContext, file: string): Promise<AudioBuffer> {
  const res = await fetch(import.meta.env.BASE_URL + file);
  if (!res.ok) throw new Error(`Could not load ${file}: ${res.status}`);
  return ctx.decodeAudioData(await res.arrayBuffer());
}

async function loadBuffers(ctx: AudioContext, sound: Sound): Promise<AudioBuffer[]> {
  if (sound.type === 'call' && sound.files.length) return Promise.all(sound.files.map((file) => decode(ctx, file)));
  const material: Material = {};
  await Promise.all(
    materialFor(sound).map(async (name) => {
      const { file, slot } = MATERIAL[name];
      material[name] = { data: (await decode(ctx, file)).getChannelData(0), slot };
    }),
  );
  const job = { sampleRate: ctx.sampleRate, seed: hash(sound.id), material };
  const clips = await renderSamples(sound.type === 'bed' ? { bed: sound.generator, ...job } : { call: sound.generator, ...job });
  return clips.map((c) => toBuffer(ctx, c));
}

function toBuffer(ctx: BaseAudioContext, channels: Float32Array[]): AudioBuffer {
  const buffer = ctx.createBuffer(channels.length, channels[0].length, ctx.sampleRate);
  channels.forEach((data, ch) => buffer.copyToChannel(data as Float32Array<ArrayBuffer>, ch));
  return buffer;
}
