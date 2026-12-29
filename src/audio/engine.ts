// Web Audio engine: builds the graph, plays beds and queued calls, handles
// play/pause fades and the output route. Timing decisions live in scheduler.ts.
//
// Signal path: calls: source → per-call gain → per-call pan → per-sound gain
//              beds:  source → drifting filter → drifting level → per-sound gain
//              then:  master gain → fade gain → limiter → output

import type { Sound } from '../data/sounds';
import { gainForSlider } from './curves';
import { setMediaTitle, setPlaybackState, setupMediaSession } from './media-session';
import { DriftQueue } from './modulation';
import { CallQueue, type Rng, type ScheduledCall } from './scheduler';
import { bedSamples } from '../synth/beds';
import { callClips } from '../synth/calls';
import { hash } from '../synth/util';

/** `element` plays through an <audio> element, which keeps Android playing with the screen locked. */
export type OutputRoute = 'element' | 'direct';
export type EngineState = 'stopped' | 'loading' | 'playing' | 'paused';

export interface EngineOptions {
  route?: OutputRoute;
  title?: string;
  rng?: Rng;
  onStateChange?: (state: EngineState) => void;
}

/** Default ramp for slider moves, short enough to feel direct but long enough not to click. */
export const SLIDER_RAMP_SECONDS = 0.15;
export const PLAY_FADE_SECONDS = 2;
export const PAUSE_FADE_SECONDS = 0.8;
const REFILL_MS = 5000;

interface Queued {
  source: AudioBufferSourceNode;
  nodes: AudioNode[];
  time: number;
}

interface Channel {
  sound: Sound;
  gain: GainNode;
  buffers: AudioBuffer[];
  bed?: AudioBufferSourceNode;
  drifts: { param: AudioParam; queue: DriftQueue; exponential: boolean }[];
  queue?: CallQueue;
  queued: Set<Queued>;
}

export class AudioEngine {
  private readonly route: OutputRoute;
  private readonly rng: Rng;
  private title: string;
  private readonly onStateChange: (state: EngineState) => void;

  private values = new Map<string, number>();
  private master = 80;
  private _state: EngineState = 'stopped';

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private fadeGain: GainNode | null = null;
  private element: HTMLAudioElement | null = null;
  private channels = new Map<string, Channel>();
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Bumped on every play/pause so a late pause timeout cannot undo a newer play. */
  private generation = 0;
  /** True while the engine itself is pausing the element, to tell it apart from the OS doing so. */
  private selfPausing = false;

  constructor(
    private readonly sounds: Sound[],
    options: EngineOptions = {},
  ) {
    this.route = options.route ?? 'element';
    this.rng = options.rng ?? Math.random;
    this.title = options.title ?? 'Birdie';
    this.onStateChange = options.onStateChange ?? (() => {});
  }

  get state() {
    return this._state;
  }

  getValue(id: string) {
    return this.values.get(id) ?? 0;
  }

  /** Sets a sound's slider (0–100). For calls this changes level and how often they occur. */
  setValue(id: string, value: number, fadeSeconds = SLIDER_RAMP_SECONDS) {
    this.values.set(id, value);
    const ch = this.channels.get(id);
    if (!ch || !this.ctx) return;
    this.ramp(ch.gain.gain, gainForSlider(value), fadeSeconds);
    if (ch.queue) this.requeue(ch);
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

  /** Must be called from a user gesture the first time. */
  async play() {
    if (this._state === 'playing' || this._state === 'loading') return;
    const generation = ++this.generation;
    if (!this.ctx) {
      await this.build(generation);
      return;
    }
    await this.ctx.resume();
    await this.element?.play();
    if (generation !== this.generation) return;
    this.setState('playing');
    this.refill();
    this.ramp(this.fadeGain!.gain, 1, PLAY_FADE_SECONDS, true);
  }

  async pause() {
    if (this._state !== 'playing' || !this.ctx) return;
    const generation = ++this.generation;
    this.setState('paused');
    this.ramp(this.fadeGain!.gain, 0, PAUSE_FADE_SECONDS, true);
    await new Promise((r) => setTimeout(r, PAUSE_FADE_SECONDS * 1000));
    if (generation !== this.generation || !this.ctx) return;
    this.suspendOutput();
  }

  toggle() {
    return this._state === 'playing' ? this.pause() : this.play();
  }

  /** Tears everything down. The next play() starts from scratch. */
  async close() {
    this.generation++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    document.removeEventListener('visibilitychange', this.onVisible);
    for (const ch of this.channels.values()) this.cancelQueued(ch, -Infinity);
    this.channels.clear();
    this.selfPausing = true;
    this.element?.pause();
    if (this.element) this.element.srcObject = null;
    this.element = null;
    const ctx = this.ctx;
    this.ctx = null;
    this.masterGain = this.fadeGain = null;
    await ctx?.close();
    this.setState('stopped');
  }

  private async build(generation: number) {
    this.setState('loading');
    const ctx = new AudioContext({ latencyHint: 'playback' });
    this.ctx = ctx;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    const fadeGain = ctx.createGain();
    fadeGain.gain.value = 0;
    const masterGain = ctx.createGain();
    masterGain.gain.value = gainForSlider(this.master);
    masterGain.connect(fadeGain).connect(limiter);
    this.masterGain = masterGain;
    this.fadeGain = fadeGain;

    // Start the element inside the user gesture, before any awaits.
    let elementPlaying: Promise<void> = Promise.resolve();
    if (this.route === 'element') {
      const dest = ctx.createMediaStreamDestination();
      limiter.connect(dest);
      const el = new Audio();
      el.srcObject = dest.stream;
      el.addEventListener('pause', this.onElementPause);
      this.element = el;
      elementPlaying = el.play();
    } else {
      limiter.connect(ctx.destination);
    }
    ctx.addEventListener('statechange', this.onContextState);

    setupMediaSession(this.title, { play: () => void this.play(), pause: () => void this.pause() });

    // One sound at a time, yielding in between: generating beds takes a moment
    // and the page should stay responsive meanwhile.
    const loaded: AudioBuffer[][] = [];
    for (const sound of this.sounds) {
      await new Promise((r) => setTimeout(r));
      if (generation !== this.generation) return;
      loaded.push(await loadBuffers(ctx, sound));
    }
    await elementPlaying;
    if (generation !== this.generation || this.ctx !== ctx) return;

    const now = ctx.currentTime;
    this.sounds.forEach((sound, i) => {
      const gain = ctx.createGain();
      gain.gain.value = gainForSlider(this.getValue(sound.id));
      gain.connect(masterGain);
      const ch: Channel = { sound, gain, buffers: loaded[i], drifts: [], queued: new Set() };
      if (sound.type === 'bed') {
        const src = ctx.createBufferSource();
        src.buffer = ch.buffers[0];
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = sound.filter;
        filter.Q.value = sound.q;
        const swell = ctx.createGain();
        src.connect(filter).connect(swell).connect(gain);
        ch.drifts = [
          { param: filter.frequency, queue: new DriftQueue(sound.drift.frequency, this.rng), exponential: true },
          { param: swell.gain, queue: new DriftQueue(sound.drift.level, this.rng), exponential: false },
        ];
        for (const d of ch.drifts) d.param.setValueAtTime(d.queue.start(now).value, now);
        // Start each bed at a random point so they do not line up the same way every time.
        src.start(now, this.rng() * src.buffer.duration);
        ch.bed = src;
      } else {
        ch.queue = new CallQueue(ch.buffers.length, sound.timing, this.rng);
        ch.queue.reset(this.getValue(sound.id), now);
      }
      this.channels.set(sound.id, ch);
    });

    this.timer = setInterval(() => this.refill(), REFILL_MS);
    document.addEventListener('visibilitychange', this.onVisible);
    this.setState('playing');
    this.refill();
    this.ramp(fadeGain.gain, 1, PLAY_FADE_SECONDS, true);
  }

  /** Tops every call and drift queue up to the lookahead. Runs on a timer and when the page becomes visible. */
  private refill() {
    const ctx = this.ctx;
    if (!ctx || this._state !== 'playing') return;
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    for (const ch of this.channels.values()) {
      for (const d of ch.drifts) {
        for (const p of d.queue.refill(ctx.currentTime)) {
          if (d.exponential) d.param.exponentialRampToValueAtTime(p.value, p.time);
          else d.param.linearRampToValueAtTime(p.value, p.time);
        }
      }
      if (!ch.queue) continue;
      for (const call of ch.queue.refill(ctx.currentTime)) this.schedule(ctx, ch, call);
    }
  }

  /** Cancels a species' queued calls that have not started and plans them again. */
  private requeue(ch: Channel) {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    this.cancelQueued(ch, now + 0.05);
    ch.queue!.reset(this.getValue(ch.sound.id), now);
    if (this._state === 'playing') {
      for (const call of ch.queue!.refill(now)) this.schedule(ctx, ch, call);
    }
  }

  private schedule(ctx: AudioContext, ch: Channel, call: ScheduledCall) {
    const source = ctx.createBufferSource();
    source.buffer = ch.buffers[call.clip];
    source.playbackRate.value = call.rate;
    const gain = ctx.createGain();
    gain.gain.value = call.gain;
    const pan = ctx.createStereoPanner();
    pan.pan.value = call.pan;
    source.connect(gain).connect(pan).connect(ch.gain);
    const item: Queued = { source, nodes: [source, gain, pan], time: call.time };
    source.onended = () => {
      ch.queued.delete(item);
      for (const n of item.nodes) n.disconnect();
    };
    source.start(call.time);
    ch.queued.add(item);
  }

  /** Stops queued calls starting after `after` (all of them for -Infinity). */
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
    }
    if (after === -Infinity && ch.bed) {
      ch.bed.stop();
      ch.bed.disconnect();
    }
  }

  private ramp(param: AudioParam, target: number, seconds: number, linear = false) {
    const now = this.ctx!.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    if (linear) param.linearRampToValueAtTime(target, now + seconds);
    else param.setTargetAtTime(target, now, Math.max(seconds, 0.01) / 3);
  }

  private suspendOutput() {
    this.selfPausing = true;
    this.element?.pause();
    this.selfPausing = false;
    void this.ctx?.suspend();
  }

  /** The OS or browser paused the element (phone call, other app's audio): show as paused. */
  private readonly onElementPause = () => {
    if (this.selfPausing || this._state !== 'playing') return;
    this.generation++;
    this.fadeGain?.gain.setValueAtTime(0, this.ctx!.currentTime);
    this.setState('paused');
    void this.ctx?.suspend();
  };

  private readonly onContextState = () => {
    const ctx = this.ctx;
    if (!ctx || this._state !== 'playing' || ctx.state === 'running') return;
    // Suspended or interrupted by the system. Try to recover; if that is refused, show as paused.
    ctx.resume().catch(() => {
      if (this._state === 'playing') this.onElementPause();
    });
  };

  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') this.refill();
  };

  private setState(state: EngineState) {
    this._state = state;
    setPlaybackState(state === 'playing' ? 'playing' : state === 'paused' ? 'paused' : 'none');
    this.onStateChange(state);
  }
}

async function loadBuffers(ctx: AudioContext, sound: Sound): Promise<AudioBuffer[]> {
  if (sound.type === 'bed') return [toBuffer(ctx, bedSamples(sound.generator, ctx.sampleRate, hash(sound.id)))];
  if (sound.files.length) {
    return Promise.all(
      sound.files.map(async (file) => {
        const res = await fetch(import.meta.env.BASE_URL + file);
        if (!res.ok) throw new Error(`Could not load ${file}: ${res.status}`);
        return ctx.decodeAudioData(await res.arrayBuffer());
      }),
    );
  }
  return callClips(sound.generator, ctx.sampleRate, hash(sound.id)).map((c) => toBuffer(ctx, [c]));
}

function toBuffer(ctx: BaseAudioContext, channels: Float32Array[]): AudioBuffer {
  const buffer = ctx.createBuffer(channels.length, channels[0].length, ctx.sampleRate);
  channels.forEach((data, ch) => buffer.copyToChannel(data as Float32Array<ArrayBuffer>, ch));
  return buffer;
}
