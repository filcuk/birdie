// The one player for the whole app. It lives in a module, not a component, so
// the UI always reflects the engine that is actually playing, even when a
// component is re-created (for example by hot reload during development).
// When this module itself (or the engine) is hot-reloaded, the old player is
// shut down and a new one starts, so the running code is always current.

import { AudioEngine, type CallEvent, type EngineState } from '../audio/engine';
import { VOICES_BY_ID, voiceLabel } from '../data/catalogue';
import { SOUNDS } from '../data/sounds';
import {
  emptyRecent,
  eventAt,
  eventId,
  fillRecent,
  logText,
  makeReport,
  sameClip,
  sounding,
  started,
  type ClipReport,
  type RecentCalls,
} from './activity';
import {
  addGroup,
  BED_ON,
  isOn,
  voiceKey,
  currentVoice,
  applyMode,
  applySaved,
  autoPauseAction,
  deleteSaved,
  edited,
  isCustom,
  parseSaved,
  renameSaved,
  restoreCustom,
  saveMix,
  updateSaved,
  engineVoices,
  groupLabels,
  groupOfKey,
  moveGroup,
  keepSolo,
  isBlank,
  newMix,
  toggleCategorySolo,
  toggleSolo,
  parseMix,
  removeGroup,
  serializeMix,
  setChannel,
  setFollow,
  setMuted,
  setGroupLevel,
  type Frequency,
  type Draft,
  type GroupState,
  type MixState,
  type SavedMix,
} from './mix';
import { MODES_BY_ID } from '../data/modes';

// v2: groups. The older per-voice format is ignored and the default mix loads instead.
const STORAGE_KEY = 'birdie.mix.v2';
const REPORTS_KEY = 'birdie.reports';
// Saved mixes live under their own key, so a broken current mix never takes them with it.
const SAVED_KEY = 'birdie.saved.v1';
// Enough to cover the chart's 30 s window, so any call on it can be found in the log.
const LOG_LENGTH = 60;
/** Places for the latest calls above the log; about half a minute's worth in Forest. */
const RECENT_SLOTS = 8;
/** How long a log entry stays highlighted after picking it on the chart. */
const FOCUS_MS = 3000;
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
    return Array.isArray(data) ? data.map((r: ClipReport) => ({ ...r, voice: currentVoice(r.voice) })) : [];
  } catch {
    return [];
  }
}

export class Player {
  status: EngineState = $state('stopped');
  master = $state(80);
  /** Everything silenced, keeping the volume. */
  muted = $state(false);
  groups: GroupState[] = $state([]);
  /** Voice keys being isolated; while there are any, only they are heard. Not stored. */
  solo: string[] = $state([]);
  /** Current mode ID, if the groups are an unchanged mode. */
  mode: string | null = $state(null);
  /** Current saved mix ID, if the groups are an unchanged saved mix. */
  savedId: string | null = $state(null);
  /** For an unsaved custom mix: the saved mix it was edited from. */
  base: string | null = $state(null);
  /** Unsaved custom mix put aside by choosing a mode or saved mix; the Custom chip brings it back. */
  custom: Draft | null = $state(null);
  /** The user's saved mixes, in the order they were saved. */
  savedMixes: SavedMix[] = $state([]);
  /** Last setting of each voice before it was switched off, by voice key. */
  private lastSettings = new Map<string, Frequency>();
  error = $state('');
  /** Voice keys sounding right now: beds that are on, and calls mid-clip. */
  active: Set<string> = $state(new Set());
  /** Recent calls, newest first. */
  log: CallEvent[] = $state([]);
  /** The latest calls in fixed places, for catching one before it scrolls away. */
  recent: RecentCalls = $state.raw(emptyRecent(RECENT_SLOTS));
  /** Audio clock time of the last tick, for "seconds ago" in the log. */
  now = $state(0);
  reports: ClipReport[] = $state(readReports());
  /** `key:time` of the log entry being replayed, if any. */
  replaying: string | null = $state(null);
  /** Paused by the app because nothing playable is on; resumes when something is added. */
  autoPaused = $state(false);
  /** `key:time` of the log entry picked on the chart, highlighted for a moment. */
  focused: string | null = $state(null);
  private focusTimer: ReturnType<typeof setTimeout> | undefined;

  /** "Robin", "Robin 2", … by group ID. */
  readonly labels = $derived(groupLabels(this.groups));

  readonly engine: AudioEngine;

  constructor() {
    this.savedMixes = parseSaved(readStorage(SAVED_KEY));
    const saved = parseMix(readStorage(STORAGE_KEY), this.savedMixes);
    this.master = saved.master;
    this.muted = saved.muted ?? false;
    this.groups = saved.groups;
    this.mode = saved.mode;
    this.savedId = saved.savedId;
    this.base = saved.base;
    this.custom = saved.custom;
    this.engine = new AudioEngine(SOUNDS, {
      title: 'Birdie',
      onStateChange: (s) => (this.status = s),
    });
    this.engine.setMaster(this.muted ? 0 : this.master);
    this.engine.setTitle(this.title());
    this.sync();
    if (typeof window !== 'undefined') this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  private timer: ReturnType<typeof setInterval> | undefined;

  /** Stops everything; used when hot reload replaces this module. */
  dispose() {
    clearInterval(this.timer);
    void this.engine.close();
  }

  /** Refreshes activity from the engine. Timers are slowed when hidden, which is fine: nothing is shown then. */
  private tick() {
    if (document.visibilityState !== 'visible') return;
    const now = this.engine.now();
    const calls = this.engine.calls();
    const active = sounding(calls, now);
    for (const key of this.engine.keys()) if (this.engine.isBedActive(key)) active.add(key);
    if (active.size !== this.active.size || [...active].some((v) => !this.active.has(v))) this.active = active;
    const log = started(calls, now, LOG_LENGTH);
    if (log[0] !== this.log[0] || log.length !== this.log.length) this.log = log;
    this.recent = fillRecent(this.recent, this.log, this.replaying);
    // Whole seconds are enough for "seconds ago", and avoid re-rendering the log every tick.
    if (this.status === 'playing' && Math.floor(now) !== Math.floor(this.now)) this.now = now;
  }

  /** Whether any voice of this group is sounding. */
  isGroupActive(groupId: string) {
    for (const key of this.active) if (groupOfKey(key) === groupId) return true;
    return false;
  }

  /** Label for a log entry: "Robin 2 · Song". */
  eventLabel(event: CallEvent) {
    return this.keyLabel(event.key, event.sound);
  }

  /** Label for a voice in the mix: "Robin 2 · Song". */
  keyLabel(key: string, sound: string) {
    const group = this.labels.get(groupOfKey(key));
    const voice = VOICES_BY_ID.get(sound);
    if (!voice) return sound;
    return group ? `${group} · ${voice.name}` : voiceLabel(voice);
  }

  /**
   * Highlights the logged call of voice `key` heard at audio time `time`, if there
   * is one. Returns whether it found one.
   */
  focusCall(key: string, time: number): boolean {
    const event = eventAt(this.log, key, time, this.engine.now());
    if (!event) return false;
    clearTimeout(this.focusTimer);
    this.focused = eventId(event);
    this.focusTimer = setTimeout(() => (this.focused = null), FOCUS_MS);
    return true;
  }

  /** Replays a logged call on its own, ducking the main mix; a second tap stops it. */
  async replay(event: CallEvent) {
    const id = eventId(event);
    if (this.replaying === id) {
      this.engine.stopAudition();
      return;
    }
    this.replaying = id;
    try {
      await this.engine.audition(event.sound, event.clip);
    } finally {
      if (this.replaying === id) this.replaying = null;
    }
  }

  isReported(event: CallEvent) {
    return this.reports.some((r) => sameClip(r, { voice: event.sound, clip: event.clip + 1 }));
  }

  /** Flags a clip as needing attention, or unflags it. */
  toggleReport(event: CallEvent) {
    const report = makeReport(SOUNDS_BY_ID.get(event.sound), event, Date.now());
    this.reports = this.reports.some((r) => sameClip(r, report))
      ? this.reports.filter((r) => !sameClip(r, report))
      : [...this.reports, report];
    writeStorage(REPORTS_KEY, JSON.stringify(this.reports));
  }

  /** The whole log as text, going back further than the list on screen. */
  logText(): string {
    const now = this.engine.now();
    return logText(
      {
        made: new Date().toISOString(),
        mix: this.mixName,
        groups: this.groups,
        browser: navigator.userAgent,
        now,
      },
      this.reports,
      started(this.engine.calls(), now, Infinity),
      (e) => this.eventLabel(e),
      (id) => SOUNDS_BY_ID.get(id),
    );
  }

  clearReports() {
    this.reports = [];
    writeStorage(REPORTS_KEY, '[]');
  }

  get playing() {
    return this.status === 'playing' || this.status === 'loading';
  }

  /** Label for the play/pause buttons. */
  get toggleLabel() {
    return this.status === 'loading' ? 'Loading…' : this.playing ? 'Pause' : 'Play';
  }

  canPlay(voice: string) {
    return this.engine.canPlay(voice);
  }

  async toggle() {
    this.error = '';
    // A manual play or pause takes over from auto-pause.
    this.autoPaused = false;
    try {
      await this.engine.toggle();
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
    }
    // In case the engine changed state without telling us (it should not).
    this.status = this.engine.state;
  }

  /** Sets the volume. Moving the slider also unmutes. */
  setMaster(value: number) {
    this.master = value;
    this.muted = false;
    this.engine.setMaster(value);
    this.save();
  }

  toggleMuted() {
    this.muted = !this.muted;
    this.engine.setMaster(this.muted ? 0 : this.master);
    this.save();
  }

  /** Isolates a voice (everything else goes silent), or stops isolating it. */
  toggleSolo(key: string) {
    this.solo = toggleSolo(this.solo, key);
    this.sync();
  }

  /** Isolates every voice of a category, or stops isolating them. */
  toggleCategorySolo(category: string) {
    this.solo = toggleCategorySolo(this.solo, this.groups, category);
    this.sync();
  }

  /** Lets everything be heard again. */
  clearSolo() {
    this.solo = [];
    this.sync();
  }

  /** Mutes or unmutes a group. Not an edit, so a mode or saved mix stays selected. */
  toggleGroupMuted(group: GroupState) {
    this.set({ ...this.state(), groups: setMuted(this.groups, group.id, !group.muted) });
  }

  /** Adds a new copy of a catalogue group. */
  add(groupId: string) {
    this.change(addGroup(this.groups, groupId, (v) => this.canPlay(v)));
  }

  remove(id: string) {
    this.change(removeGroup(this.groups, id));
  }

  /** Moves a group to position `to` in the list. */
  move(id: string, to: number) {
    const groups = moveGroup(this.groups, id, to);
    if (groups !== this.groups) this.change(groups);
  }

  setLevel(id: string, level: number) {
    this.change(setGroupLevel(this.groups, id, level));
  }

  setChannel(id: string, voice: string, setting: Frequency) {
    const was = this.groups.find((g) => g.id === id)?.channels[voice];
    if (setting === 'off' && isOn(was)) this.lastSettings.set(voiceKey(id, voice), was!);
    this.change(setChannel(this.groups, id, voice, setting));
  }

  /** What a voice was set to before it was last switched off; Mid if it never was. Not stored. */
  lastSetting(id: string, voice: string): Frequency {
    return this.lastSettings.get(voiceKey(id, voice)) ?? BED_ON;
  }

  setFollow(id: string, on: boolean) {
    this.change(setFollow(this.groups, id, on));
  }

  /** Whether the current groups are an unsaved custom mix. */
  get isCustom() {
    return isCustom(this.state());
  }

  /** Whether the mix is a new one with nothing in it yet. */
  get isBlank() {
    return isBlank(this.state());
  }

  savedMix(id: string | null) {
    return id ? this.savedMixes.find((m) => m.id === id) : undefined;
  }

  /** Replaces the mix with a mode; an unsaved custom mix it replaces is kept for restoreCustom(). */
  applyMode(id: string) {
    this.solo = [];
    this.set(applyMode(this.state(), id));
  }

  /** Replaces the mix with a saved mix; an unsaved custom mix it replaces is kept for restoreCustom(). */
  applySaved(id: string) {
    const saved = this.savedMix(id);
    if (!saved) return;
    this.solo = [];
    this.set(applySaved(this.state(), saved));
  }

  /** Starts a blank mix; an unsaved custom mix it replaces is kept for restoreCustom(). */
  newMix() {
    this.solo = [];
    this.set(newMix(this.state()));
  }

  /** Brings back the unsaved custom mix that was put aside. */
  restoreCustom() {
    this.solo = [];
    this.set(restoreCustom(this.state()));
  }

  /** Saves the current groups as a new named mix. */
  saveMix(name: string) {
    this.setSaved(saveMix(this.state(), this.savedMixes, name));
  }

  /** Saves the changes back to the saved mix the current custom mix came from. */
  updateSaved() {
    this.setSaved(updateSaved(this.state(), this.savedMixes));
  }

  renameSaved(id: string, name: string) {
    this.setSaved({ mix: this.state(), list: renameSaved(this.savedMixes, id, name) });
  }

  deleteSaved(id: string) {
    this.setSaved(deleteSaved(this.state(), this.savedMixes, id));
  }

  private setSaved({ mix, list }: { mix: MixState; list: SavedMix[] }) {
    this.savedMixes = list;
    writeStorage(SAVED_KEY, JSON.stringify(list));
    this.set(mix);
    // A rename changes the title without changing the selection.
    this.engine.setTitle(this.title());
  }

  /** The mode or saved mix name, or "Custom mix". */
  private get mixName() {
    const name = this.mode ? MODES_BY_ID.get(this.mode)?.name : this.savedMix(this.savedId)?.name;
    return name ?? 'Custom mix';
  }

  /** Lock-screen title. */
  private title() {
    return `Birdie · ${this.mixName}`;
  }

  private state(): MixState {
    return {
      master: this.master,
      muted: this.muted,
      groups: this.groups,
      mode: this.mode,
      savedId: this.savedId,
      base: this.base,
      custom: this.custom,
    };
  }

  /** Any edit to groups makes the mix custom. */
  private change(groups: GroupState[]) {
    this.set(edited(this.state(), groups));
  }

  private set(mix: MixState) {
    const title = this.title();
    this.groups = mix.groups;
    this.mode = mix.mode;
    this.savedId = mix.savedId;
    this.base = mix.base;
    this.custom = mix.custom;
    this.solo = keepSolo(this.solo, this.groups);
    if (this.title() !== title) this.engine.setTitle(this.title());
    this.sync();
    this.save();
  }

  /** Makes the engine's voices match the mix: removes what is gone, adds or updates the rest. */
  private sync() {
    const wanted = engineVoices(this.groups, this.solo);
    const keys = new Set(wanted.map((v) => v.key));
    for (const key of this.engine.keys()) if (!keys.has(key)) this.engine.removeVoice(key);
    for (const v of wanted) this.engine.setVoice(v.key, v.sound, v.mix);
    this.autoPause(wanted.some((v) => this.engine.canPlay(v.sound)));
  }

  /** Pauses when the mix has nothing playable switched on, and resumes once it has again. */
  private autoPause(audible: boolean) {
    const action = autoPauseAction(audible, this.status, this.autoPaused);
    if (action === 'pause') {
      this.autoPaused = true;
      void this.engine.pause();
    } else if (action === 'resume') {
      this.autoPaused = false;
      // Not inside a tap, but the page already started audio once, so browsers allow resuming.
      this.engine.play().catch((e) => (this.error = e instanceof Error ? e.message : String(e)));
    }
  }

  private save() {
    writeStorage(STORAGE_KEY, serializeMix(this.state()));
  }
}

export const player = new Player();

// Hot reload during development: when this module or anything it imports changes, a new
// player is made and the components switch to it. Vite does not call `hot.dispose` here
// (only for modules that accept updates themselves), so the new player finds the old
// one in `hot.data`, stops it, and carries on playing if it was.
if (import.meta.hot) {
  const old = import.meta.hot.data.player as Player | undefined;
  import.meta.hot.data.player = player;
  if (old) {
    const { playing, autoPaused } = old;
    old.dispose();
    if (playing) void player.toggle();
    else player.autoPaused = autoPaused;
  }
}
