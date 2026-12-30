// Plays one sound in the viewer: from any moment, round a loop, at any speed, through one band,
// turned up or down to match others. Switching to another sound while playing carries on at the
// same moment, with a crossfade too short to hear as one, so the switch itself makes no click.

import { bandFilters, type Band } from './dsp';
import { audioContext, type Track } from './tracks';

const FADE = 0.015;

type Voice = { source: AudioBufferSourceNode; level: GainNode };

class Deck {
  track = $state.raw<Track | null>(null);
  playing = $state(false);
  /** Seconds into the track; follows playback while playing. */
  position = $state(0);
  /** Playback rate; the pitch follows, like tape. */
  speed = $state(1);
  band = $state<Band>('all');
  loop = $state.raw<[number, number] | null>(null);
  /** Gain on the track, dB. */
  gain = $state(0);

  #voice: Voice | null = null;
  #filters: AudioNode[] = [];
  #input: AudioNode | null = null;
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

  /** Shows a track at a gain; a playing deck carries on in it at the same moment. */
  use(track: Track, gain = 0) {
    if (this.track === track) return this.setGain(gain);
    const at = this.now();
    this.track = track;
    this.gain = gain;
    if (this.loop && this.loop[1] > track.duration) this.loop = null;
    this.position = Math.min(at, track.duration);
    if (this.playing) {
      if (this.position >= track.duration) this.pause();
      else this.#start(this.position);
    }
  }

  setGain(gain: number) {
    this.gain = gain;
    this.#voice?.level.gain.setTargetAtTime(10 ** (gain / 20), audioContext().currentTime, 0.01);
  }

  play() {
    const track = this.track;
    if (!track) return;
    for (const audio of document.querySelectorAll('audio')) audio.pause();
    // Anything else playing in the lab stops: one sound at a time.
    dispatchEvent(new Event('lab:deck-play'));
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
    this.#fadeOut();
    cancelAnimationFrame(this.#frame);
  }

  /** Stops and goes back to the start, of the loop if there is one. */
  stop() {
    this.pause();
    this.position = this.loop?.[0] ?? 0;
  }

  /** Stops and lets go of the track and its loop; with `settings`, back to full speed and every band too. */
  reset(settings = false) {
    this.pause();
    this.track = null;
    this.loop = null;
    this.position = 0;
    if (settings) {
      this.setSpeed(1);
      this.setBand('all');
    }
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
    if (this.playing && this.#voice) {
      this.#offset = this.now();
      this.#startedAt = audioContext().currentTime;
      this.#voice.source.playbackRate.value = speed;
    }
    this.speed = speed;
  }

  setBand(band: Band) {
    this.band = band;
    if (!this.#input) return;
    this.#build();
    if (this.#voice) {
      this.#voice.level.disconnect();
      this.#voice.level.connect(this.#input);
    }
  }

  /** The filters for the band, ending at the speakers. */
  #build() {
    const ctx = audioContext();
    for (const node of this.#filters) node.disconnect();
    this.#filters = bandFilters(this.band).map(({ type, frequency, Q }) => new BiquadFilterNode(ctx, { type, frequency, Q }));
    const nodes = [...this.#filters, ctx.destination];
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
    this.#input = nodes[0];
  }

  #start(from: number) {
    const track = this.track!;
    const ctx = audioContext();
    const now = ctx.currentTime;
    this.#fadeOut();
    if (!this.#input) this.#build();
    const source = new AudioBufferSourceNode(ctx, { buffer: track.buffer, playbackRate: this.speed });
    if (this.loop) {
      source.loop = true;
      [source.loopStart, source.loopEnd] = this.loop;
    }
    const level = new GainNode(ctx, { gain: 0 });
    level.gain.setValueAtTime(0, now);
    level.gain.linearRampToValueAtTime(10 ** (this.gain / 20), now + FADE);
    source.connect(level).connect(this.#input!);
    source.onended = () => {
      if (this.#voice?.source !== source) return;
      this.#voice = null;
      this.playing = false;
      this.position = track.duration;
    };
    source.start(now, from);
    this.#voice = { source, level };
    this.#offset = from;
    this.#startedAt = now;
  }

  #fadeOut() {
    const voice = this.#voice;
    this.#voice = null;
    if (!voice) return;
    const now = audioContext().currentTime;
    voice.level.gain.cancelScheduledValues(now);
    voice.level.gain.setValueAtTime(voice.level.gain.value, now);
    voice.level.gain.linearRampToValueAtTime(0, now + FADE);
    voice.source.onended = () => {
      voice.source.disconnect();
      voice.level.disconnect();
    };
    voice.source.stop(now + FADE + 0.005);
  }
}

export const deck = new Deck();
