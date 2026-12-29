// The one player for the whole app. It lives in a module, not a component, so
// the UI always reflects the engine that is actually playing, even when a
// component is re-created (for example by hot reload during development).

import { AudioEngine, type EngineState } from '../audio/engine';
import { SOUNDS } from '../data/sounds';
import {
  addChannel,
  parseMix,
  removeChannel,
  serializeMix,
  toVoiceMix,
  updateChannel,
  type ChannelState,
  type Frequency,
} from './mix';

const STORAGE_KEY = 'birdie.mix';

function readStorage(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export class Player {
  status: EngineState = $state('stopped');
  master = $state(80);
  channels: ChannelState[] = $state([]);
  error = $state('');

  readonly engine: AudioEngine;

  constructor() {
    const saved = parseMix(readStorage());
    this.master = saved.master;
    this.channels = saved.channels;
    this.engine = new AudioEngine(SOUNDS, {
      title: 'Birdie',
      onStateChange: (s) => (this.status = s),
    });
    this.engine.setMaster(this.master);
    for (const ch of this.channels) this.engine.setVoice(ch.voice, toVoiceMix(ch));
  }

  get playing() {
    return this.status === 'playing' || this.status === 'loading';
  }

  canPlay(voice: string) {
    return this.engine.canPlay(voice);
  }

  async toggle() {
    this.error = '';
    try {
      await this.engine.toggle();
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
    }
    // In case the engine changed state without telling us (it should not).
    this.status = this.engine.state;
  }

  setMaster(value: number) {
    this.master = value;
    this.engine.setMaster(value);
    this.save();
  }

  add(voice: string) {
    this.channels = addChannel(this.channels, voice);
    const ch = this.channels.find((c) => c.voice === voice);
    if (ch) this.engine.setVoice(voice, toVoiceMix(ch));
    this.save();
  }

  remove(voice: string) {
    this.channels = removeChannel(this.channels, voice);
    this.engine.removeVoice(voice);
    this.save();
  }

  setLevel(voice: string, level: number) {
    this.update(voice, { level });
  }

  setFrequency(voice: string, frequency: Frequency) {
    this.update(voice, { frequency });
  }

  private update(voice: string, change: Partial<Omit<ChannelState, 'voice'>>) {
    this.channels = updateChannel(this.channels, voice, change);
    const ch = this.channels.find((c) => c.voice === voice);
    if (ch) this.engine.setVoice(voice, toVoiceMix(ch));
    this.save();
  }

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY, serializeMix({ master: this.master, channels: this.channels }));
    } catch {
      // Storage full or blocked; the mix still works for this session.
    }
  }
}

function create(): Player {
  // Keep one player across hot reloads of this module, so audio that is
  // already playing never loses its controls.
  const hot = import.meta.hot;
  if (hot?.data.player) return hot.data.player as Player;
  const player = new Player();
  if (hot) hot.data.player = player;
  return player;
}

export const player = create();
