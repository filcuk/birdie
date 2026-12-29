// Plays one sound in the viewer: from any moment, round a loop, at any speed, through one band.
// Switching to another version of the sound while playing carries on at the same moment.

import { bandFilters, type Band } from './dsp';
import { audioContext, type Track } from './tracks';

class Deck {
  track = $state.raw<Track | null>(null);
  playing = $state(false);
  /** Seconds into the track; follows playback while playing. */
  position = $state(0);
  /** Playback rate; the pitch follows, like tape. */
  speed = $state(1);
  band = $state<Band>('all');
  loop = $state.raw<[number, number] | null>(null);

  #source: AudioBufferSourceNode | null = null;
  #chain: AudioNode[] = [];
  #startedAt = 0;
  #offset = 0;
  #frame = 0;

  /** Where playback is at this moment. */
  now(): number {
    if (!this.playing || !this.track) return this.position;
    let p = this.#offset + (audioContext().currentTime - this.#startedAt) * this.speed;
    if (this.loop) {
      const [a, b] = this.loop;
      if (p >= b) p = a + ((p - a) % (b - a));
    }
    return Math.min(p, this.track.duration);
  }

  /** Shows a track; a playing deck carries on in it at the same moment. */
  use(track: Track) {
    if (this.track === track) return;
    const at = this.now();
    this.track = track;
    if (this.loop && this.loop[1] > track.duration) this.loop = null;
    this.position = Math.min(at, track.duration);
    if (this.playing) this.#start(this.position);
  }

  play() {
    const track = this.track;
    if (!track) return;
    for (const audio of document.querySelectorAll('audio')) audio.pause();
    void audioContext().resume();
    let from = this.position;
    if (this.loop && (from < this.loop[0] || from >= this.loop[1])) from = this.loop[0];
    if (!this.loop && from >= track.duration - 0.01) from = 0;
    this.playing = true;
    this.#start(from);
    const follow = () => {
      if (!this.playing) return;
      this.position = this.now();
      this.#frame = requestAnimationFrame(follow);
    };
    cancelAnimationFrame(this.#frame);
    this.#frame = requestAnimationFrame(follow);
  }

  pause() {
    if (!this.playing) return;
    this.position = this.now();
    this.playing = false;
    this.#stop();
    cancelAnimationFrame(this.#frame);
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  /** Jumps to a moment; outside the loop, the loop goes. */
  seek(seconds: number) {
    if (!this.track) return;
    const at = Math.min(Math.max(0, seconds), this.track.duration);
    if (this.loop && (at < this.loop[0] || at > this.loop[1])) this.loop = null;
    this.position = at;
    if (this.playing) this.#start(at);
  }

  setLoop(loop: [number, number] | null) {
    this.loop = loop;
    const at = loop ? loop[0] : this.now();
    this.position = at;
    if (this.playing) this.#start(at);
  }

  setSpeed(speed: number) {
    if (this.playing && this.#source) {
      this.#offset = this.now();
      this.#startedAt = audioContext().currentTime;
      this.#source.playbackRate.value = speed;
    }
    this.speed = speed;
  }

  setBand(band: Band) {
    this.band = band;
    if (!this.#source) return;
    this.#source.disconnect();
    this.#source.connect(this.#input());
  }

  /** The start of a fresh filter chain for the band, ending at the speakers. */
  #input(): AudioNode {
    const ctx = audioContext();
    for (const node of this.#chain) node.disconnect();
    this.#chain = bandFilters(this.band).map(({ type, frequency, Q }) => new BiquadFilterNode(ctx, { type, frequency, Q }));
    const nodes = [...this.#chain, ctx.destination];
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
    return nodes[0];
  }

  #start(from: number) {
    const track = this.track!;
    this.#stop();
    const ctx = audioContext();
    const source = new AudioBufferSourceNode(ctx, { buffer: track.buffer, playbackRate: this.speed });
    if (this.loop) {
      source.loop = true;
      [source.loopStart, source.loopEnd] = this.loop;
    }
    source.connect(this.#input());
    source.onended = () => {
      if (this.#source !== source) return;
      this.#source = null;
      this.playing = false;
      this.position = track.duration;
    };
    source.start(0, from);
    this.#source = source;
    this.#offset = from;
    this.#startedAt = ctx.currentTime;
  }

  #stop() {
    const source = this.#source;
    this.#source = null;
    source?.stop();
    source?.disconnect();
  }
}

export const deck = new Deck();
