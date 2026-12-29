// The one player for the whole app. It lives in a module, not a component, so
// the UI always reflects the engine that is actually playing, even when a
// component is re-created (for example by hot reload during development).

import { AudioEngine, type CallEvent, type EngineState } from '../audio/engine';
import { SOUNDS } from '../data/sounds';
import { makeReport, sameClip, sounding, started, type ClipReport } from './activity';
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
const REPORTS_KEY = 'birdie.reports';
const LOG_LENGTH = 30;
const TICK_MS = 100;
const SOUNDS_BY_ID = new Map(SOUNDS.map((s) => [s.id, s]));

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage full or blocked; keeps working for this session.
  }
}

function readReports(): ClipReport[] {
  try {
    const data = JSON.parse(readStorage(REPORTS_KEY) ?? '[]');
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export class Player {
  status: EngineState = $state('stopped');
  master = $state(80);
  channels: ChannelState[] = $state([]);
  error = $state('');
  /** Voices sounding right now: beds that are on, and calls mid-clip. */
  active: Set<string> = $state(new Set());
  /** Recent calls, newest first. */
  log: CallEvent[] = $state([]);
  /** Audio clock time of the last tick, for "seconds ago" in the log. */
  now = $state(0);
  reports: ClipReport[] = $state(readReports());
  /** Key (`voice:time`) of the log entry being replayed, if any. */
  replaying: string | null = $state(null);

  readonly engine: AudioEngine;

  constructor() {
    const saved = parseMix(readStorage(STORAGE_KEY));
    this.master = saved.master;
    this.channels = saved.channels;
    this.engine = new AudioEngine(SOUNDS, {
      title: 'Birdie',
      onStateChange: (s) => (this.status = s),
    });
    this.engine.setMaster(this.master);
    for (const ch of this.channels) this.engine.setVoice(ch.voice, toVoiceMix(ch));
    if (typeof window !== 'undefined') setInterval(() => this.tick(), TICK_MS);
  }

  /** Refreshes activity from the engine. Timers are slowed when hidden, which is fine: nothing is shown then. */
  private tick() {
    if (document.visibilityState !== 'visible') return;
    const now = this.engine.now();
    const calls = this.engine.calls();
    const active = sounding(calls, now);
    for (const ch of this.channels) if (this.engine.isBedActive(ch.voice)) active.add(ch.voice);
    if (active.size !== this.active.size || [...active].some((v) => !this.active.has(v))) this.active = active;
    const log = started(calls, now, LOG_LENGTH);
    if (log[0] !== this.log[0] || log.length !== this.log.length) this.log = log;
    // Whole seconds are enough for "seconds ago", and avoid re-rendering the log every tick.
    if (this.status === 'playing' && Math.floor(now) !== Math.floor(this.now)) this.now = now;
  }

  /** Replays a logged call on its own, ducking the main mix; a second tap stops it. */
  async replay(event: CallEvent) {
    const key = `${event.voice}:${event.time}`;
    if (this.replaying === key) {
      this.engine.stopAudition();
      return;
    }
    this.replaying = key;
    try {
      await this.engine.audition(event.voice, event.clip);
    } finally {
      if (this.replaying === key) this.replaying = null;
    }
  }

  isReported(event: CallEvent) {
    return this.reports.some((r) => sameClip(r, { voice: event.voice, clip: event.clip + 1 }));
  }

  /** Flags a clip as needing attention, or unflags it. */
  toggleReport(event: CallEvent) {
    const report = makeReport(SOUNDS_BY_ID.get(event.voice), event, Date.now());
    this.reports = this.reports.some((r) => sameClip(r, report))
      ? this.reports.filter((r) => !sameClip(r, report))
      : [...this.reports, report];
    writeStorage(REPORTS_KEY, JSON.stringify(this.reports));
  }

  clearReports() {
    this.reports = [];
    writeStorage(REPORTS_KEY, '[]');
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
    writeStorage(STORAGE_KEY, serializeMix({ master: this.master, channels: this.channels }));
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
