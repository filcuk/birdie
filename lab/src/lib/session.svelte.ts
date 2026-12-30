// Plays a session. A composition from the app that holds what it takes is played whole and just
// as it was, by the app's own engine. A simulated mode or an older composition has only its calls
// played as they fall in time: the recorded clips, each at its group's level and position, without
// beds and synthesised calls.

import { gainForSlider } from '../../../src/audio/curves';
import { AudioEngine, type EngineState } from '../../../src/audio/engine';
import { ENGINE_SOUNDS } from '../../../src/data/sounds';
import { toReplay, type Score } from '../../../src/state/timeline';
import { scoreOf, type Composition } from './orchestra';
import { deck } from './deck.svelte';
import { audioContext } from './tracks';

/** Address of a recorded clip, from its path under `public/`, or under `input/` for a candidate (`candidates/…`). */
export const clipUrl = (file: string) => {
  const m = /^(sounds|candidates)\/([a-z-]+)\/(\d+)\.ogg$/.exec(file);
  return m ? `/api/${m[1] === 'sounds' ? 'clip' : 'candidate'}/${m[2]}/${m[3]}.ogg` : null;
};

const buffers = new Map<string, Promise<AudioBuffer>>();

/** A clip decoded once and kept, as there are only a hundred or so. */
export function clipBuffer(file: string): Promise<AudioBuffer> | null {
  const url = clipUrl(file);
  if (!url) return null;
  if (!buffers.has(url)) {
    const p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => audioContext().decodeAudioData(b));
    p.catch(() => buffers.delete(url));
    buffers.set(url, p);
  }
  return buffers.get(url)!;
}

/** Seconds of calls scheduled ahead of the playhead. */
const AHEAD = 4;
/** How often calls are scheduled and the end is looked for; a timer, as frames stop in a hidden tab. */
const TICK_MS = 200;

class SessionPlayer {
  playing = $state(false);
  position = $state(0);
  /** The session playing, so pages can tell theirs. */
  session = $state.raw<Composition | null>(null);
  /** Whether the sounds of a whole session are still being made. */
  loading = $state(false);

  #sources = new Set<AudioBufferSourceNode>();
  #startedAt = 0;
  #from = 0;
  #next = 0;
  #timer: ReturnType<typeof setInterval> | null = null;
  #frame = 0;
  /** Plays whole sessions; made for the first one. */
  #engine: AudioEngine | null = null;
  /** The session the engine has. */
  #loaded: Composition | null = null;
  /** Where the engine is about to play from, while it loads or jumps. */
  #target: number | null = null;
  /** Bumped on every play and stop, so late async work can tell it is out of date. */
  #run = 0;

  /** Whether the engine is what is playing. */
  get #whole() {
    return this.playing && this.session !== null && this.session === this.#loaded;
  }

  now() {
    if (!this.playing) return this.position;
    if (this.#whole) return this.#target ?? this.#engine!.now();
    return this.#from + (audioContext().currentTime - this.#startedAt);
  }

  play(session: Composition, from: number) {
    const score = scoreOf(session);
    // The engine fades out and in by itself when it jumps within a session.
    if (!this.#whole || session !== this.session) this.stop();
    this.#halt();
    deck.reset();
    for (const a of document.querySelectorAll('audio')) a.pause();
    this.session = session;
    this.#from = Math.max(0, Math.min(from, session.length));
    this.position = this.#from;
    if (score) void this.#playWhole(session, score, this.#from);
    else this.#playCalls(session);
    this.#timer = setInterval(() => {
      if (this.now() >= session.length) this.stop();
      else if (!score) this.#schedule();
    }, TICK_MS);
    const follow = () => {
      if (!this.playing) return;
      this.position = Math.min(this.now(), session.length);
      this.#frame = requestAnimationFrame(follow);
    };
    this.#frame = requestAnimationFrame(follow);
  }

  #playCalls(session: Composition) {
    const ctx = audioContext();
    void ctx.resume();
    this.playing = true;
    this.#startedAt = ctx.currentTime + 0.05;
    this.#next = session.calls.findIndex((c) => c.time + c.duration > this.#from);
    if (this.#next < 0) this.#next = session.calls.length;
    this.#schedule();
  }

  async #playWhole(session: Composition, score: Score, from: number) {
    const run = ++this.#run;
    this.#target = from;
    const engine = (this.#engine ??= new AudioEngine(ENGINE_SOUNDS, { title: 'Birdie sound lab', onStateChange: (s) => this.#changed(s) }));
    // Past its end the engine has gone on live and let go of the session.
    const ready = this.#loaded === session && engine.isReplaying();
    if (!ready) engine.load(toReplay(score), from);
    this.#loaded = session;
    this.playing = true;
    try {
      if (ready) await engine.seek(from);
      if (run === this.#run) await engine.play();
    } catch {
      if (run === this.#run) this.stop();
    }
    if (run !== this.#run) return;
    this.#target = null;
    if (engine.state !== 'playing') this.stop();
  }

  /** Follows the engine, which media keys and the system can pause too; only the lab starts it. */
  #changed(state: EngineState) {
    this.loading = state === 'loading';
    if (this.#whole) {
      if (state === 'paused' && this.#target === null) this.stop();
    } else if (state === 'playing' || state === 'loading') void this.#engine!.pause();
  }

  /** One clip on its own, now. */
  async playClip(file: string) {
    this.stop();
    deck.reset();
    const buffer = await clipBuffer(file);
    if (!buffer) return;
    const ctx = audioContext();
    await ctx.resume();
    const src = new AudioBufferSourceNode(ctx, { buffer });
    src.connect(ctx.destination);
    src.start();
    this.#sources.add(src);
    src.onended = () => this.#sources.delete(src);
  }

  stop() {
    if (this.playing) this.position = Math.min(this.now(), this.session?.length ?? Infinity);
    this.playing = false;
    this.#run++;
    this.#target = null;
    void this.#engine?.pause();
    this.#halt();
    for (const s of this.#sources) {
      try {
        s.stop();
      } catch {
        // Not started yet.
      }
    }
    this.#sources.clear();
  }

  #halt() {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
    cancelAnimationFrame(this.#frame);
  }

  #schedule() {
    const session = this.session;
    if (!session || !this.playing) return;
    const ctx = audioContext();
    const until = this.now() + AHEAD;
    while (this.#next < session.calls.length && session.calls[this.#next].time < until) {
      const call = session.calls[this.#next++];
      const group = session.mix.groups.find((g) => g.id === call.group);
      const pending = clipBuffer(call.file);
      if (!pending) continue;
      void pending.then((buffer) => {
        if (!this.playing || this.session !== session) return;
        const when = this.#startedAt + (call.time - this.#from);
        const offset = Math.max(0, ctx.currentTime - when, this.#from - call.time);
        if (offset >= buffer.duration) return;
        const src = new AudioBufferSourceNode(ctx, { buffer });
        const gain = new GainNode(ctx, { gain: gainForSlider(group?.level ?? 60) });
        const pan = new StereoPannerNode(ctx, { pan: group?.position ?? 0 });
        src.connect(gain).connect(pan).connect(ctx.destination);
        src.start(Math.max(ctx.currentTime, when), offset);
        this.#sources.add(src);
        src.onended = () => this.#sources.delete(src);
      });
    }
  }
}

export const sessionPlayer = new SessionPlayer();

addEventListener('lab:deck-play', () => sessionPlayer.stop());
