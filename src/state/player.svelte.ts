// The one player for the whole app. It lives in a module, not a component, so
// the UI always reflects the engine that is actually playing, even when a
// component is re-created (for example by hot reload during development).
// When this module itself (or the engine) is hot-reloaded, the old player is
// shut down and a new one starts, so the running code is always current.

import { AudioEngine, type CallEvent, type EngineState } from '../audio/engine';
import { VOICES_BY_ID, voiceLabel } from '../data/catalogue';
import { ACCENTS, ENGINE_SOUNDS } from '../data/sounds';
import {
  bedAt,
  bedId,
  eventAt,
  eventId,
  isReport,
  makeReport,
  markClip,
  sameClip,
  sounding,
  started,
  type ClipRef,
  type ClipReport,
} from './activity';
import {
  addMix,
  allGroups,
  extendSpans,
  hasNewBed,
  makeComposition,
  mixAt,
  mutedParts,
  mutesOf,
  overrideMutes,
  parseComposition,
  restartMixes,
  restartMutes,
  toReplay,
  toVoices,
  unusedKeys,
  updateMutes,
  type BedSpan,
  type MixSnapshot,
  type MuteSpan,
  type Note,
} from './timeline';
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
  editedSaved,
  isCustom,
  parseSaved,
  importSaved,
  mixFile,
  mixFileName,
  parseMixFile,
  renameSaved,
  restoreCustom,
  saveMix,
  describeSaved,
  engineVoices,
  groupKeys,
  groupLabels,
  groupOfKey,
  arrangeGroups,
  keepSolo,
  isBlank,
  newMix,
  loadGroups,
  cloneGroups,
  toggleCategorySolo,
  toggleGroupSolo,
  toggleSolo,
  sortGroups,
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
// How the timeline clears itself.
const AUTO_CLEAR_KEY = 'birdie.autoclear';
// Whether the follow cables are shown.
const WIRES_KEY = 'birdie.wires';
const TICK_MS = 100;
/** Playing from a call or note starts this much before it, as the sound fades in. */
const LEAD_IN = 2;
/** The playhead let go this close to where a live session is stays there. */
const SCRUB_SLACK = 0.5;
const SOUNDS_BY_ID = new Map(ENGINE_SOUNDS.map((s) => [s.id, s]));

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string) {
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

/** When the timeline clears itself. */
interface AutoClear {
  /** Voices no longer in use are taken off as they go. */
  unused: boolean;
  /** Everything goes when another mix is chosen; editing the mix does not count. */
  onSwitch: boolean;
}

function readAutoClear(): AutoClear {
  try {
    const data = JSON.parse(readStorage(AUTO_CLEAR_KEY) ?? '{}');
    return { unused: data?.unused === true, onSwitch: data?.onSwitch === true };
  } catch {
    return { unused: false, onSwitch: false };
  }
}

/** A session being played again: a recorded one, or this one after going back in it. Its calls, beds and mixes are on the timeline from the start. */
interface Session {
  /** Playing time at which it goes live. */
  end: number;
  soundVersion: string;
  /** Every group in it, whether or not it is in the mix at the moment. */
  groups: GroupState[];
  /** What was selected when going back, which its last mix still is. */
  selection?: Pick<MixState, 'mode' | 'savedId' | 'base'>;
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
  /** Something to know that is not an error. */
  notice = $state('');
  /** The recorded session being played again, until it goes live. */
  session: Session | null = $state.raw(null);
  /** The recorded mix shown now. */
  private shown: MixSnapshot | null = null;
  /** Whether the listener muted or isolated something in the session, in place of what was recorded. */
  private ownMutes = false;
  /** Voice keys heard right now: beds that are on, and calls mid-clip. Not those muted by their group or a focus. */
  active: Set<string> = $state(new Set());
  /** Calls that have started, newest first, as far back as the engine remembers. */
  calls: CallEvent[] = $state.raw([]);
  /** When each bed was heard, oldest first, for the timeline. */
  beds: BedSpan[] = $state.raw([]);
  /** Playing time at which `beds` was last brought up to date. */
  private bedsAt = 0;
  /** When each voice was muted, by its group, a focus on others or the main Mute, for the timeline. */
  mutes: MuteSpan[] = $state.raw([]);
  /** The mix over time, for playing the session again. */
  private mixes: MixSnapshot[] = [];
  /** Voice keys muted now by their group or a focus on others. */
  private hushed: Set<string> = $state.raw(new Set());
  /** Notes on the timeline. Kept for this session only, like the calls they are about. */
  notes: Note[] = $state([]);
  private noteId = 0;
  /** Playing time at which the timeline was last cleared; earlier calls are left out. */
  clearedAt = $state(0);
  /** Voices taken off by Clear unused, and when: their calls from before then stay off the timeline. */
  private forgotten = new Map<string, number>();
  /** When the timeline clears itself. Kept on the device. */
  autoClear: AutoClear = $state(readAutoClear());
  /** Whether the follow cables between the cards are shown. On unless switched off; kept on the device. */
  showWires = $state(readStorage(WIRES_KEY) !== 'off');
  /** Counts clears, so the chart knows to empty itself too. */
  clears = $state(0);
  /** Clips reported or noted. Kept on the device, as clips stay the same from session to session. */
  reports: ClipReport[] = $state.raw(readReports());
  /** `key:time` of the call being replayed, if any. */
  replaying: string | null = $state(null);
  /** Paused by the app because nothing playable is on; resumes when something is added. */
  autoPaused = $state(false);
  /** How fast playing time runs, pitch and all (see AudioEngine.setSpeed). Not saved: every visit starts at 1. */
  speed = $state(1);
  /** Where the playhead is being moved to on the timeline, until playing goes on from there. */
  scrubbing: number | null = $state(null);
  /**
   * What a tap on the chart picked: a call (`eventId`) or a bed span (`bedId`), or nothing (`id`
   * null, a tap on empty space), with the moment tapped. A new object each tap, so the timeline
   * hears every one, even the same twice.
   */
  focus: { id: string | null; time: number } | null = $state(null);

  /** "Robin", "Robin 2", … by group ID. */
  readonly labels = $derived(groupLabels(this.session?.groups ?? this.groups));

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
    this.engine = new AudioEngine(ENGINE_SOUNDS, {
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

  /**
   * Refreshes activity from the engine. Nothing is shown while hidden, so then it only notes
   * beds that start (they may still be loading when the screen is locked).
   */
  private tick() {
    this.followSession();
    if (document.visibilityState !== 'visible') {
      this.recordBeds(true);
      return;
    }
    const now = this.engine.now();
    const calls = this.engine.calls();
    const active = sounding(calls, now);
    for (const key of this.engine.keys()) if (this.engine.isBedActive(key)) active.add(key);
    for (const key of this.hushed) active.delete(key);
    if (active.size !== this.active.size || [...active].some((v) => !this.active.has(v))) this.active = active;
    // The clock starts from 0 again when the engine is rebuilt.
    if (now < this.clearedAt || [...this.forgotten.values()].some((t) => now < t)) {
      this.clearedAt = 0;
      this.forgotten.clear();
      this.mutes = restartMutes(this.mutes, 0);
      this.mixes = restartMixes(this.mixes, 0);
    }
    // A session is shown whole, also what is still to come.
    const list = started(calls, Math.max(now, this.session?.end ?? 0), Infinity).filter(
      (e) => e.time >= this.clearedAt && e.time >= (this.forgotten.get(e.key) ?? 0),
    );
    if (list[0] !== this.calls[0] || list.length !== this.calls.length) this.calls = list;
    this.recordBeds();
  }

  /** Brings the bed spans up to date, or with `onlyNew` just when a bed has started. */
  private recordBeds(onlyNew = false) {
    // Beds are heard only while playing, and the clock stands still while paused.
    if (this.status !== 'playing' || this.session) return;
    const heard = this.engine.keys().filter((key) => this.engine.isBedActive(key));
    if (onlyNew && !hasNewBed(this.beds, heard, this.bedsAt)) return;
    const now = this.engine.now();
    this.beds = extendSpans(this.beds, heard, now, this.bedsAt);
    this.bedsAt = now;
  }

  /**
   * Where a bed's span ends when drawn at playing time `now`. Spans are brought up to date a few
   * times a second; one still being heard reaches `now`, so it keeps up with the playhead.
   */
  bedEnd(span: BedSpan, now: number): number {
    const open =
      this.status === 'playing' && !this.session && span.end === this.bedsAt && this.engine.isBedActive(span.key);
    // Brought up to date since the frame `now` is from, it would run ahead; while scrubbing `now` is far back.
    return open && now > span.end - 2 * (TICK_MS / 1000) * this.speed ? Math.max(span.start, now) : span.end;
  }

  /** Shows the mix a session has at this moment, and carries on live once it is over. */
  private followSession() {
    if (!this.session) return;
    if (this.engine.isReplaying()) return this.showMix(mixAt(this.mixes, this.engine.now()));
    const { end } = this.session;
    this.showMix(this.mixes[this.mixes.length - 1]);
    this.session = null;
    this.bedsAt = end;
    this.sync();
    this.save();
  }

  /** Shows a recorded mix; the engine knows it already. */
  private showMix(mix: MixSnapshot) {
    if (mix === this.shown) return;
    this.shown = mix;
    this.groups = mix.groups;
    this.solo = mix.solo;
    const last = mix === this.mixes[this.mixes.length - 1];
    const { mode = null, savedId = null, base = null } = (last && this.session?.selection) || {};
    Object.assign(this, { mode, savedId, base });
    this.hushed = new Set(engineVoices(mix.groups, mix.solo).filter((v) => v.mix.muted).map((v) => v.key));
  }

  /** Drops the rest of a session, before the mix is changed: it goes on live from here. */
  private takeOver() {
    this.followSession();
    if (!this.session) return;
    const now = this.engine.now();
    this.engine.takeOver();
    this.session = null;
    this.beds = this.beds.filter((s) => s.start <= now).map((s) => ({ ...s, end: Math.min(s.end, now) }));
    this.bedsAt = now;
    this.mutes = this.mutes.filter((s) => s.start < now).map((s) => (s.end > now ? { ...s, end: Infinity } : s));
    this.mixes = this.mixes.filter((m) => m.time <= now);
  }

  /** Plays the timeline from a little before `time`. */
  playFrom(time: number) {
    return this.jump(time - LEAD_IN);
  }

  /** Moves the playhead; what was paused stays paused. */
  scrubTo(time: number) {
    // Letting go at the playhead of a live session leaves it live.
    if (!this.session && time > this.engine.now() - SCRUB_SLACK) return Promise.resolve();
    return this.jump(time, false);
  }

  /** Goes back in what has played so far: it becomes a session, which goes live again at its end. */
  private rewind(): boolean {
    this.followSession();
    if (this.session) return true;
    this.recordBeds();
    if (!this.engine.rewind(toVoices(this.mixes))) return false;
    const { mode, savedId, base } = this;
    this.session = {
      end: this.engine.now(),
      soundVersion: __SOUND_VERSION__,
      groups: allGroups(this.mixes),
      selection: { mode, savedId, base },
    };
    // The main Mute is the listener's own, and not played again.
    this.mutes = mutesOf(this.mixes);
    this.ownMutes = false;
    this.shown = null;
    return true;
  }

  /** Leaves the rest of the session out and plays on live from its end. */
  playOn() {
    return this.jump(this.session?.end ?? 0);
  }

  private async jump(to: number, play = true) {
    if (!this.rewind()) return;
    const time = Math.min(this.session!.end, Math.max(this.clearedAt, to));
    this.error = this.notice = '';
    this.autoPaused = false;
    // What the listener muted stays so further back too.
    if (this.ownMutes && time < this.engine.now()) this.muteSession(time);
    try {
      await this.engine.seek(time);
      if (play) await this.engine.play();
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
    }
    this.status = this.engine.state;
  }

  /** Has the session muted and isolated as the groups are now, from `from` on. */
  private muteSession(from: number) {
    this.ownMutes = true;
    this.mixes = overrideMutes(this.mixes, from, new Set(this.groups.filter((g) => g.muted).map((g) => g.id)), this.solo);
    this.mutes = mutesOf(this.mixes);
    this.engine.setReplayVoices(toVoices(this.mixes));
    this.showMix(mixAt(this.mixes, Math.max(from, this.engine.now())));
  }

  /** Whether any voice of this group is sounding. */
  isGroupActive(groupId: string) {
    for (const key of this.active) if (groupOfKey(key) === groupId) return true;
    return false;
  }

  /** Label for a call: "Robin 2 · Song". */
  eventLabel(event: CallEvent) {
    return this.keyLabel(event.key, event.sound);
  }

  /** Label for a voice in the mix: "Robin 2 · Song". */
  keyLabel(key: string, sound: string) {
    const group = this.labels.get(groupOfKey(key));
    if (group) return `${group} · ${this.voiceName(sound)}`;
    const voice = VOICES_BY_ID.get(sound);
    return voice ? voiceLabel(voice) : this.voiceName(sound);
  }

  /** A voice's own name, as after the group in `keyLabel`: "Song". */
  voiceName(sound: string) {
    // An event in a bed is not a voice of its own.
    return ACCENTS.find((a) => a.id === sound)?.name ?? VOICES_BY_ID.get(sound)?.name ?? sound;
  }

  /**
   * Picks what voice `key` played at audio time `time` for the timeline: its call then, or the
   * stretch its bed was heard; nothing (a deselect) for an empty spot or no `key`.
   */
  focusAt(key: string | null, time: number) {
    const event = key ? eventAt(this.calls, key, time, this.engine.now()) : undefined;
    const span = key && !event ? bedAt(this.beds, key, time) : undefined;
    this.focus = { id: event ? eventId(event) : span ? bedId(span) : null, time };
  }

  /** Replays a call on its own, pausing the mix and heard even if muted; a second tap stops it. */
  async replay(event: ClipRef, id: string) {
    if (this.replaying === id) {
      this.engine.stopAudition();
      return;
    }
    this.replaying = id;
    try {
      await this.engine.audition(event.sound, event.clip, this.master);
    } finally {
      if (this.replaying === id) this.replaying = null;
    }
  }

  /** The parts of `start` to `end` during which a voice was muted. */
  mutedParts(key: string, start: number, end: number) {
    return mutedParts(this.mutes, key, start, end);
  }

  /** Whether a voice in the mix cannot be heard now because something mutes it. */
  isMuted(key: string) {
    return this.hushed.has(key) || (this.muted && groupKeys(this.groups, groupOfKey(key)).includes(key));
  }

  /** Lets a voice be heard: during a focus it joins it, otherwise its group is unmuted. */
  unmute(key: string) {
    if (this.muted) this.toggleMuted();
    if (!this.hushed.has(key)) return;
    const group = this.groups.find((g) => g.id === groupOfKey(key));
    if (this.solo.length) this.toggleSolo(key);
    else if (group) this.toggleGroupMuted(group);
  }

  /** What is marked on a clip, if anything. */
  marked(clip: ClipRef): ClipReport | undefined {
    return this.reports.find((r) => sameClip(r, { voice: clip.sound, clip: clip.clip + 1 }));
  }

  isReported(clip: ClipRef) {
    const mark = this.marked(clip);
    return !!mark && isReport(mark);
  }

  /** Flags a clip as needing attention, or unflags it. Its note stays. */
  toggleReport(clip: ClipRef) {
    this.mark(clip, { reported: !this.isReported(clip) });
  }

  setClipNote(clip: ClipRef, note: string) {
    this.mark(clip, { note });
  }

  private mark(clip: ClipRef, change: Parameters<typeof markClip>[2]) {
    this.reports = markClip(this.reports, makeReport(SOUNDS_BY_ID.get(clip.sound), clip, Date.now()), change);
    writeStorage(REPORTS_KEY, JSON.stringify(this.reports));
  }

  /** The timeline, its notes, the reports and the mix as a composition, in JSON; `packText` makes it a file. */
  composition(): string {
    // A session is saved whole, wherever it is playing.
    const { session } = this;
    const now = session?.end ?? this.engine.now();
    const groups = session ? this.mixes[this.mixes.length - 1].groups : this.groups;
    const rows = [...new Set([...(session?.groups ?? groups).map((g) => g.id), ...this.calls.map((e) => groupOfKey(e.key))])];
    const composition = makeComposition({
      made: new Date().toISOString(),
      browser: navigator.userAgent,
      mixName: this.mixName,
      groups: cloneGroups(groups),
      rows: rows.map((id) => ({ group: id, label: this.labels.get(id) ?? id })),
      calls: this.calls,
      beds: this.beds,
      mutes: this.mutes,
      notes: this.notes,
      reports: this.reports,
      mixes: this.mixes,
      performance: (from) => this.engine.performance(from),
      soundVersion: session?.soundVersion ?? __SOUND_VERSION__,
      now,
      label: (key, sound) => this.keyLabel(key, sound),
      soundOf: (id) => SOUNDS_BY_ID.get(id),
    });
    return JSON.stringify(composition);
  }

  /**
   * Loads a composition: its session, ready to play again in place of the timeline, or just
   * its mix if it holds no session. Returns whether the text was one.
   */
  loadComposition(text: string): boolean {
    const loaded = parseComposition(text);
    if (!loaded) return false;
    this.error = this.notice = '';
    const { score } = loaded;
    if (!score) {
      this.switchMix(() => loadGroups(this.state(), loaded.groups));
      this.notice = 'This file is from an earlier version, so only its mix was loaded.';
      return true;
    }
    this.engine.load(toReplay(score));
    this.session = { end: score.length, soundVersion: score.soundVersion, groups: allGroups(score.mixes) };
    this.autoPaused = false;
    this.ownMutes = false;
    this.clearedAt = 0;
    this.forgotten.clear();
    this.clears++;
    this.focus = null;
    this.beds = score.spans;
    this.mixes = score.mixes;
    this.mutes = mutesOf(score.mixes);
    this.notes = score.notes.map((n) => ({ id: ++this.noteId, ...n }));
    // Kept as the unsaved mix, should the page be closed.
    this.set(loadGroups(this.state(), score.mixes[score.mixes.length - 1].groups));
    this.shown = null;
    this.followSession();
    const notices = [
      score.soundVersion !== __SOUND_VERSION__ && 'Birdie’s sounds have changed since this was recorded, so some may differ.',
      score.skipped && `${score.skipped} ${score.skipped === 1 ? 'call' : 'calls'} could not be loaded.`,
    ];
    this.notice = notices.filter(Boolean).join(' ');
    return true;
  }

  /** Pins an empty note to a moment of playing time, or a section up to `end`, and returns it. */
  addNote(time: number, end?: number): Note {
    const note: Note = { id: ++this.noteId, time, ...(end !== undefined && { end }), text: '' };
    this.notes.push(note);
    return this.notes.at(-1)!;
  }

  setNote(id: number, text: string) {
    const note = this.notes.find((n) => n.id === id);
    if (note) note.text = text;
  }

  toggleNoteReport(id: number) {
    const note = this.notes.find((n) => n.id === id);
    if (note) note.reported = !note.reported;
  }

  removeNote(id: number) {
    this.notes = this.notes.filter((n) => n.id !== id);
  }

  /** Voices on the timeline whose group has left the mix or that are switched off. */
  get unused(): Set<string> {
    return unusedKeys(new Set([...this.calls.map((e) => e.key), ...this.beds.map((s) => s.key)]), this.groups);
  }

  /**
   * Takes the voices no longer in use off the timeline (see `unused`), keeping the rest and
   * the notes. One switched on again later starts afresh from then.
   */
  clearUnused() {
    this.takeOver();
    // With the engine's own log, as `calls` may be a moment behind it.
    const unused = new Set([...this.unused, ...unusedKeys(this.engine.calls().map((e) => e.key), this.groups)]);
    if (!unused.size) return;
    const now = this.engine.now();
    // The engine's log of calls is read again every tick, so what is dropped has to be remembered.
    for (const key of unused) this.forgotten.set(key, now);
    this.calls = this.calls.filter((e) => !unused.has(e.key));
    this.beds = this.beds.filter((s) => !unused.has(s.key));
    const id = this.focus?.id?.replace(/^bed:/, '');
    if (id && unused.has(id.slice(0, id.lastIndexOf(':')))) this.focus = null;
  }

  /** Shows or hides the follow cables. */
  toggleWires() {
    this.showWires = !this.showWires;
    writeStorage(WIRES_KEY, this.showWires ? 'on' : 'off');
  }

  /** Switches clearing by itself on or off. What is unused already goes at once, or when a session goes live. */
  toggleAutoClear(what: keyof AutoClear) {
    this.autoClear[what] = !this.autoClear[what];
    writeStorage(AUTO_CLEAR_KEY, JSON.stringify(this.autoClear));
    if (this.autoClear.unused && !this.session) this.clearUnused();
  }

  /** Empties the timeline (calls, beds and notes) and the chart. Reports stay; they have their own Clear. */
  clearTimeline() {
    this.takeOver();
    this.forgotten.clear();
    this.clearedAt = this.engine.now();
    this.engine.forget(this.clearedAt);
    this.calls = [];
    this.beds = [];
    this.mutes = restartMutes(this.mutes, this.clearedAt);
    this.mixes = restartMixes(this.mixes, this.clearedAt);
    this.notes = [];
    this.focus = null;
    this.clears++;
  }

  setSpeed(speed: number) {
    this.engine.setSpeed(speed);
    this.speed = this.engine.speed;
  }

  /** Removes every note and report, on clips and on the timeline. */
  clearMarks() {
    this.notes = [];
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
    this.error = this.notice = '';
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

  /** Isolates a voice (everything else is muted), or stops isolating it. */
  toggleSolo(key: string) {
    this.isolate(toggleSolo(this.solo, key));
  }

  /** Isolates every voice of a category, or stops isolating them. */
  toggleCategorySolo(category: string) {
    this.isolate(toggleCategorySolo(this.solo, this.groups, category));
  }

  /** Isolates every voice of a group copy, or stops isolating them. */
  toggleGroupSolo(id: string) {
    this.isolate(toggleGroupSolo(this.solo, this.groups, id));
  }

  /** Lets everything be heard again. */
  clearSolo() {
    this.isolate([]);
  }

  private isolate(solo: string[]) {
    this.followSession();
    this.solo = solo;
    if (this.session) this.muteSession(this.engine.now());
    else this.sync();
  }

  /** Mutes or unmutes a group. Not an edit, so a mode or saved mix stays selected. */
  toggleGroupMuted(group: GroupState) {
    this.followSession();
    this.set({ ...this.state(), groups: setMuted(this.groups, group.id, !group.muted) });
    if (this.session) this.muteSession(this.engine.now());
  }

  /** Adds a new copy of a catalogue group. */
  add(groupId: string) {
    this.change(addGroup(this.groups, groupId, (v) => this.canPlay(v)));
  }

  remove(id: string) {
    this.change(removeGroup(this.groups, id));
  }

  /** Puts the cards where they were left in Manage: group IDs down each column. */
  arrange(columns: string[][]) {
    this.change(arrangeGroups(this.groups, columns));
  }

  /** Whether the groups are in the order Add a sound lists them, and none was put in a column by hand. */
  get isSorted() {
    return sortGroups(this.groups) === this.groups;
  }

  /** Puts the groups in the order Add a sound lists them, in even columns. */
  sort() {
    if (!this.isSorted) this.change(sortGroups(this.groups));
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

  /** Goes over to another mix, live, with nothing isolated. `next` is asked once any session is dropped. */
  private switchMix(next: () => MixState) {
    this.takeOver();
    this.solo = [];
    const mix = next();
    // Choosing Blank when it is blank already changes nothing.
    const changed = mix.groups !== this.groups;
    this.set(mix);
    if (changed && this.autoClear.onSwitch) this.clearTimeline();
  }

  /** Replaces the mix with a mode; an unsaved custom mix it replaces is kept for restoreCustom(). */
  applyMode(id: string) {
    this.switchMix(() => applyMode(this.state(), id));
  }

  /** Replaces the mix with a saved mix; an unsaved custom mix it replaces is kept for restoreCustom(). */
  applySaved(id: string) {
    const saved = this.savedMix(id);
    if (saved) this.switchMix(() => applySaved(this.state(), saved));
  }

  /** Starts a blank mix; an unsaved custom mix it replaces is kept for restoreCustom(). */
  newMix() {
    this.switchMix(() => newMix(this.state()));
  }

  /** Brings back the unsaved custom mix that was put aside. */
  restoreCustom() {
    this.switchMix(() => restoreCustom(this.state()));
  }

  /** Saves the current groups as a new named mix. */
  saveMix(name: string, description = '') {
    this.setSaved(saveMix(this.state(), this.savedMixes, name, description));
  }

  renameSaved(id: string, name: string) {
    this.setSaved({ mix: this.state(), list: renameSaved(this.savedMixes, id, name) });
  }

  describeSaved(id: string, description: string) {
    this.setSaved({ mix: this.state(), list: describeSaved(this.savedMixes, id, description) });
  }

  deleteSaved(id: string) {
    this.setSaved(deleteSaved(this.state(), this.savedMixes, id));
  }

  /** The current mix as a file to share, named after the saved mix or the one it came from. */
  exportMix(): { name: string; text: string } {
    const saved = this.savedMix(this.savedId);
    const name = saved?.name ?? this.savedMix(this.base)?.name ?? 'Custom mix';
    return { name: mixFileName(name), text: mixFile(name, this.groups, saved?.description) };
  }

  /** Adds a mix file as a new saved mix and switches to it. False if the file is not a Birdie mix. */
  importMix(text: string): boolean {
    const read = parseMixFile(text, (v) => this.canPlay(v));
    if (!read) return false;
    this.switchMix(() => {
      const { mix, list } = importSaved(this.state(), this.savedMixes, read.name, read.groups, read.description);
      this.storeSaved(list);
      return mix;
    });
    return true;
  }

  private storeSaved(list: SavedMix[]) {
    this.savedMixes = list;
    writeStorage(SAVED_KEY, JSON.stringify(list));
  }

  private setSaved({ mix, list }: { mix: MixState; list: SavedMix[] }) {
    this.storeSaved(list);
    this.set(mix);
    // A rename changes the title without changing the selection.
    this.engine.setTitle(this.title());
  }

  /** The mode or saved mix name, or "Custom mix". */
  get mixName() {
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

  /** Any edit to groups is saved straight away in a saved mix, and makes anything else custom. */
  private change(groups: GroupState[]) {
    this.takeOver();
    const next = editedSaved(this.state(), this.savedMixes, groups);
    if (next.mix.savedId) {
      this.savedMixes = next.list;
      writeStorage(SAVED_KEY, JSON.stringify(next.list));
    }
    this.set(next.mix);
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

  /**
   * Makes the engine's voices match the mix: removes what is gone, adds or updates the rest.
   * A session brings its own mix, which the engine has already.
   */
  private sync() {
    if (this.session) return;
    const wanted = engineVoices(this.groups, this.solo);
    const keys = new Set(wanted.map((v) => v.key));
    for (const key of this.engine.keys()) if (!keys.has(key)) this.engine.removeVoice(key);
    for (const v of wanted) this.engine.setVoice(v.key, v.sound, v.mix);
    this.hushed = new Set(wanted.filter((v) => v.mix.muted).map((v) => v.key));
    this.recordMutes();
    this.mixes = addMix(this.mixes, this.groups, this.solo, this.engine.now());
    if (this.autoClear.unused) this.clearUnused();
    this.autoPause(wanted.some((v) => this.engine.canPlay(v.sound)));
  }

  /**
   * Notes on the timeline what is muted from now on: group mutes and isolation. The main Mute is
   * like switching the speaker off, so it is never on the timeline.
   */
  private recordMutes() {
    if (this.session) return;
    this.mutes = updateMutes(this.mutes, this.hushed, this.engine.now());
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
