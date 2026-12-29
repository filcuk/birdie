// Lock-screen test player: generated noise bed plus synthetic calls,
// sent either straight to the AudioContext output or through an <audio> element.

import { planChirps, type Chirp, type Rng } from './chirps';
import type { Heartbeat } from './report';

export type Route = 'direct' | 'element';

export interface LogEvent {
  wall: number;
  text: string;
}

export const LOOKAHEAD_SECONDS = 90;
const HEARTBEAT_MS = 5000;
const NOISE_SECONDS = 8;

export class LockTest {
  readonly beats: Heartbeat[] = [];
  readonly events: LogEvent[] = [];
  paused = false;

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private sources = new Set<AudioScheduledSourceNode>();
  private lastChirp = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly rng: Rng = Math.random;
  private readonly onVisibility = () => {
    this.log(`visibility: ${document.visibilityState}`);
    this.tick();
  };

  constructor(
    readonly route: Route,
    private readonly onChange: () => void,
  ) {}

  get running() {
    return this.ctx !== null;
  }

  async start() {
    const ctx = new AudioContext({ latencyHint: 'playback' });
    this.ctx = ctx;
    ctx.addEventListener('statechange', () => this.log(`context: ${ctx.state}`));

    const master = ctx.createGain();
    master.gain.value = 0.8;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    master.connect(limiter);
    this.master = master;

    if (this.route === 'direct') {
      limiter.connect(ctx.destination);
    } else {
      const dest = ctx.createMediaStreamDestination();
      limiter.connect(dest);
      const el = new Audio();
      el.srcObject = dest.stream;
      for (const type of ['play', 'pause', 'stalled', 'suspend', 'ended', 'error']) {
        el.addEventListener(type, () => this.log(`audio element: ${type}`));
      }
      this.audioEl = el;
      await el.play();
    }

    this.startNoise(ctx, master);
    this.lastChirp = ctx.currentTime;
    this.setupMediaSession();
    document.addEventListener('visibilitychange', this.onVisibility);

    this.log(`started (${this.route})`);
    this.tick();
    this.timer = setInterval(() => this.tick(), HEARTBEAT_MS);
  }

  async pause() {
    if (!this.ctx || this.paused) return;
    this.paused = true;
    this.tick();
    this.audioEl?.pause();
    await this.ctx.suspend();
    this.setPlaybackState('paused');
    this.log('paused');
  }

  async resume() {
    if (!this.ctx || !this.paused) return;
    await this.ctx.resume();
    await this.audioEl?.play();
    this.paused = false;
    this.setPlaybackState('playing');
    this.log('resumed');
    this.tick();
  }

  stop() {
    if (!this.ctx) return;
    this.tick();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const s of this.sources) s.stop();
    this.sources.clear();
    this.audioEl?.pause();
    if (this.audioEl) this.audioEl.srcObject = null;
    this.audioEl = null;
    void this.ctx.close();
    this.ctx = null;
    this.master = null;
    this.setPlaybackState('none');
    this.log('stopped');
  }

  /** Records a heartbeat and tops the call queue up to the lookahead. */
  private tick() {
    const ctx = this.ctx;
    if (!ctx) return;
    this.beats.push({
      wall: Date.now(),
      audio: ctx.currentTime,
      state: ctx.state,
      visible: document.visibilityState === 'visible',
      lead: this.lastChirp - ctx.currentTime,
      paused: this.paused,
    });
    if (!this.paused) {
      const from = Math.max(this.lastChirp, ctx.currentTime + 0.1);
      const chirps = planChirps(from, ctx.currentTime + LOOKAHEAD_SECONDS, this.rng);
      for (const c of chirps) this.playChirp(ctx, c);
      if (chirps.length) this.lastChirp = chirps[chirps.length - 1].time;
    }
    this.onChange();
  }

  private startNoise(ctx: AudioContext, out: AudioNode) {
    // Brown noise, a little different per channel, as a stand-in for a bed.
    const length = NOISE_SECONDS * ctx.sampleRate;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let v = 0;
      for (let i = 0; i < length; i++) {
        v = (v + 0.02 * (this.rng() * 2 - 1)) / 1.02;
        data[i] = v * 3.5;
      }
      // Fade both ends of the buffer so the loop point does not click.
      const fade = Math.floor(0.05 * ctx.sampleRate);
      for (let i = 0; i < fade; i++) {
        const k = i / fade;
        data[i] *= k;
        data[length - 1 - i] *= k;
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0.25;
    src.connect(gain).connect(out);
    src.start();
    this.sources.add(src);
  }

  private playChirp(ctx: AudioContext, c: Chirp) {
    if (!this.master) return;
    const pan = ctx.createStereoPanner();
    pan.pan.value = c.pan;
    pan.connect(this.master);
    const noteLength = 0.09;
    const spacing = 0.13;
    for (let n = 0; n < c.notes; n++) {
      const t = c.time + n * spacing;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.frequency.setValueAtTime(c.freq, t);
      osc.frequency.exponentialRampToValueAtTime(c.freq * 1.35, t + noteLength);
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(c.gain, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t + noteLength);
      osc.connect(env).connect(pan);
      osc.start(t);
      osc.stop(t + noteLength + 0.02);
      this.sources.add(osc);
      osc.onended = () => {
        this.sources.delete(osc);
        osc.disconnect();
        env.disconnect();
      };
    }
  }

  private setupMediaSession() {
    if (!('mediaSession' in navigator)) {
      this.log('Media Session not supported');
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'Birdie lock test',
      artist: this.route === 'direct' ? 'Direct output' : 'Audio element',
    });
    const handlers: [MediaSessionAction, () => void][] = [
      ['play', () => void this.resume()],
      ['pause', () => void this.pause()],
      ['stop', () => this.stop()],
    ];
    for (const [action, fn] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, () => {
          this.log(`media session: ${action}`);
          fn();
        });
      } catch {
        this.log(`media session: ${action} not supported`);
      }
    }
    this.setPlaybackState('playing');
  }

  private setPlaybackState(state: MediaSessionPlaybackState) {
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = state;
  }

  private log(text: string) {
    this.events.push({ wall: Date.now(), text });
    this.onChange();
  }
}
