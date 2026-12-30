// Plays the calls of a session (a simulated mode or a composition from the app) as they fall in
// time: the recorded clips, each at its group's level and position. Beds and synthesised calls
// are left out; the app plays the whole thing.

import { gainForSlider } from '../../../src/audio/curves';
import type { Composition } from './orchestra';
import { deck } from './deck.svelte';
import { audioContext } from './tracks';

/** Address of a recorded clip, from its path under `public/`. */
export const clipUrl = (file: string) => {
  const m = /^sounds\/([a-z-]+)\/(\d+)\.ogg$/.exec(file);
  return m ? `/api/clip/${m[1]}/${m[2]}.ogg` : null;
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

class SessionPlayer {
  playing = $state(false);
  position = $state(0);
  /** The session playing, so pages can tell theirs. */
  session = $state.raw<Composition | null>(null);

  #sources = new Set<AudioBufferSourceNode>();
  #startedAt = 0;
  #from = 0;
  #next = 0;
  #timer: ReturnType<typeof setInterval> | null = null;
  #frame = 0;

  now() {
    return this.playing ? this.#from + (audioContext().currentTime - this.#startedAt) : this.position;
  }

  play(session: Composition, from: number) {
    this.stop();
    deck.reset();
    for (const a of document.querySelectorAll('audio')) a.pause();
    const ctx = audioContext();
    void ctx.resume();
    this.session = session;
    this.playing = true;
    this.#from = Math.max(0, Math.min(from, session.length));
    this.#startedAt = ctx.currentTime + 0.05;
    this.#next = session.calls.findIndex((c) => c.time + c.duration > this.#from);
    if (this.#next < 0) this.#next = session.calls.length;
    this.#schedule();
    this.#timer = setInterval(() => this.#schedule(), 1000);
    const follow = () => {
      if (!this.playing) return;
      this.position = this.now();
      if (this.position >= session.length) return this.stop();
      this.#frame = requestAnimationFrame(follow);
    };
    this.#frame = requestAnimationFrame(follow);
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
    if (this.playing) this.position = this.now();
    this.playing = false;
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
    cancelAnimationFrame(this.#frame);
    for (const s of this.#sources) {
      try {
        s.stop();
      } catch {
        // Not started yet.
      }
    }
    this.#sources.clear();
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
