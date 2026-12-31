<script lang="ts">
  // What has played, laid out like an audio editor: a row per group, each call a
  // coloured block in its voice's lane, beds as a faint band while heard. It
  // scrolls sideways and follows the playhead until scrolled away. Pressing a call
  // offers Replay, Report and a note on its clip; pressing the time bar pins a note there,
  // and dragging along it one on a section. Any note can be a report too. Download
  // saves it all as a composition (with the mix and reports), and Load plays one
  // again: it is shown whole, dimmed from the playhead on, and goes live at its end.
  // Dragging the playhead by its handle (scrubbing) goes back in what has played the same way.
  import Check from '@lucide/svelte/icons/check';
  import Copy from '@lucide/svelte/icons/copy';
  import Download from '@lucide/svelte/icons/download';
  import Eraser from '@lucide/svelte/icons/eraser';
  import Flag from '@lucide/svelte/icons/flag';
  import FolderOpen from '@lucide/svelte/icons/folder-open';
  import LocateFixed from '@lucide/svelte/icons/locate-fixed';
  import MessageSquarePlus from '@lucide/svelte/icons/message-square-plus';
  import Minus from '@lucide/svelte/icons/minus';
  import Plus from '@lucide/svelte/icons/plus';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import SkipForward from '@lucide/svelte/icons/skip-forward';
  import Square from '@lucide/svelte/icons/square';
  import Trash from '@lucide/svelte/icons/trash';
  import LampKey from './LampKey.svelte';
  import Modal from './Modal.svelte';
  import { tick, untrack } from 'svelte';
  import { MAX_SPEED, MIN_SPEED, stepSpeed } from '../audio/clock';
  import type { CallEvent } from '../audio/engine';
  import { GROUPS_BY_ID, VOICES_BY_ID, voiceLabel } from '../data/catalogue';
  import { ACCENTS } from '../data/sounds';
  import { bedId, eventId, isReport, oneLine, reportText, type ClipRef, type ClipReport } from '../state/activity';
  import { COMPOSITION_EXTENSION, packText, unpackText } from '../state/packed-file';
  import { downloadBlob } from './download';
  import { allSoloed, groupKeys, groupOfKey, isOn, voiceOfKey } from '../state/mix';
  import { player } from '../state/player.svelte';
  import { clockText, drawFrom, drawTo, isComposition, isKept, muteSegments, notesText, noteTime, type BedSpan, type Note } from '../state/timeline';
  import TimelineMap from './TimelineMap.svelte';

  /** Pixels per second of playing time, and the width of the names column. */
  const PPS = 16;
  const LABEL = 104;
  /** Pixels kept free to the right of the playhead. */
  const AHEAD = 48;
  /** Shortest a call is drawn, so a chirp can still be pressed. */
  const MIN_CALL = 8;

  interface Row {
    id: string;
    label: string;
    category: string;
    removed: boolean;
    /** Call voices, one lane each, and one for the rare events of beds. */
    lanes: string[];
    calls: CallEvent[];
    beds: BedSpan[];
  }

  const ACCENT_LANE = 'accents';
  const isAccent = (id: string) => ACCENTS.some((a) => a.id === id);

  let scroller: HTMLDivElement;
  let fileInput: HTMLInputElement;
  let noteInput: HTMLTextAreaElement | undefined = $state();
  /** How far the timeline is scrolled and how wide it is on screen, in pixels, for the map. */
  let scrolled = $state(0);
  let viewWidth = $state(0);
  /** Audio clock, read every frame. */
  let clock = $state(0);
  /** Keeps the playhead in view until the user scrolls away. */
  let following = $state(true);
  /** The call (`eventId`) or bed span (`bedId`) pressed here or picked on the chart. */
  let selected = $state<string | null>(null);
  /** For a bed: the moment it was picked at, for a note or playing from there. */
  let selectedAt = $state(0);
  /** A clip picked from the list of notes and reports, whether or not it is on the timeline. */
  let picked: ClipRef | null = $state.raw(null);
  let editing: number | null = $state(null);
  /** Section being dragged out on the time bar. */
  let draft: { from: number; to: number } | null = $state(null);
  /** Where the playhead is being dragged to, until playing goes on from there. */
  let scrub: number | null = $state(null);
  // The cassette's reels wind along with it (ModePicker).
  $effect(() => {
    player.scrubbing = scrub;
  });
  /** The pointer dragging it, from the left of the view, and how far off the playhead it took hold. */
  let grip: { x: number; off: number; from: number; followed: boolean; moved: boolean } | null = $state.raw(null);
  let copied = $state(false);
  /** Asking whether to clear the timeline with its notes, or the list of notes and reports. */
  let confirming: 'list' | 'load' | null = $state(null);
  /** The dialog asking how much of the timeline to clear. */
  let clearing = $state(false);
  /** What Clear unused would take off, by name. */
  const unusedNames = $derived(clearing ? [...player.unused].map((key) => player.keyLabel(key, voiceOfKey(key))) : []);
  /** What the lamps on Clear say. */
  const autoClearText = $derived.by(() => {
    const { unused, onSwitch } = player.autoClear;
    const when = [unused && 'unused sounds', onSwitch && 'on mix switch'].filter(Boolean);
    return when.length ? `automatic: ${when.join(' and ')}` : '';
  });
  /** A composition waiting for an answer, as it replaces the timeline. */
  let pending = '';

  /** Everything is kept until it is cleared. */
  const start = $derived(player.clearedAt);
  /**
   * To whole device pixels, so nothing sits between two and blurs or shimmers as the view
   * moves and beds grow; the stripes of muted parts most of all.
   */
  const snap = (px: number) => Math.round(px * devicePixelRatio) / devicePixelRatio;
  const x = (t: number) => snap((t - start) * PPS);
  /** Playing time at the right edge: the playhead, unless there is something further on. */
  const end = $derived(player.notes.reduce((t, n) => Math.max(t, n.end ?? n.time), Math.max(clock, player.session?.end ?? 0)));
  /** Whether what plays is being added: not while paused, loading, scrubbing or playing something again. */
  const recording = $derived(player.status === 'playing' && !player.session && scrub === null);
  /** Where the playhead is shown. */
  const head = $derived(scrub ?? clock);
  const ahead = $derived(end > head);
  const width = $derived(Math.max(0, x(end)) + AHEAD);
  /** Middle of the lanes on screen, where the playhead stays while there is something ahead of it. */
  const middle = $derived((viewWidth + LABEL) / 2);
  /**
   * While the view follows, the playhead is drawn over it rather than in it: scrolling
   * moves in whole pixels and playing time does not, so the line would jitter.
   */
  const pinned = $derived.by(() => {
    if (!following) return false;
    if (!ahead) return LABEL + width > viewWidth;
    const left = LABEL + x(head) - middle;
    return left > 0 && left < LABEL + width - viewWidth;
  });
  /** The playhead's place in the view, for its handle; behind the names or out of view it has none. */
  const handle = $derived(pinned ? (ahead ? middle : viewWidth - AHEAD) : LABEL + x(head) - scrolled);

  /** Seconds the timeline is wide and seconds in view, for the map. */
  const total = $derived(Math.max(width, viewWidth - LABEL) / PPS);
  const inView = $derived((viewWidth - LABEL) / PPS);
  /**
   * Seconds scrolled past, for the map. While the view follows this is where it is headed, not
   * where it has scrolled to: that comes in whole pixels and a frame after the timeline has
   * grown, so the map's frame would jitter.
   */
  const mapLeft = $derived.by(() => {
    if (!following) return scrolled / PPS;
    const last = total - inView;
    return ahead ? Math.min(last, Math.max(0, head - start + (LABEL - middle) / PPS)) : last;
  });

  /** The stretch to draw; hours of calls at once would be slow. */
  const from = $derived(drawFrom(start + scrolled / PPS));
  const to = $derived(drawTo(start + (scrolled + viewWidth) / PPS));

  const callsByGroup = $derived(Map.groupBy(player.calls, (e) => groupOfKey(e.key)));

  const rows = $derived.by((): Row[] => {
    const all = player.session?.groups ?? player.groups;
    const ids = all.map((g) => g.id);
    const add = (id: string) => !ids.includes(id) && ids.push(id);
    for (const id of callsByGroup.keys()) add(id);
    for (const s of player.beds) add(groupOfKey(s.key));
    return ids.map((id) => {
      const now = player.groups.find((g) => g.id === id);
      const state = now ?? all.find((g) => g.id === id);
      const group = GROUPS_BY_ID.get(state?.group ?? id.split('#')[0]);
      const calls = callsByGroup.get(id) ?? [];
      return {
        id,
        label: player.labels.get(id) ?? group?.name ?? id,
        category: group?.category ?? 'wind',
        removed: !now,
        // A lane only for call voices that are on or have calls on the timeline.
        lanes: [
          ...(group?.voices ?? [])
            .filter((v) => v.kind === 'call' && (isOn(state?.channels[v.id]) || calls.some((e) => e.sound === v.id)))
            .map((v) => v.id),
          ...(calls.some((e) => isAccent(e.sound)) ? [ACCENT_LANE] : []),
        ],
        calls,
        beds: player.beds.filter((s) => groupOfKey(s.key) === id),
      };
    });
  });

  const ticks = $derived.by(() => {
    const out: number[] = [];
    for (let t = Math.max(from, Math.ceil(start / 10) * 10); t <= Math.min(end, to); t += 10) out.push(t);
    return out;
  });

  const selectedCall = $derived(player.calls.find((e) => eventId(e) === selected));
  const selectedBed = $derived(selected?.startsWith('bed:') ? player.beds.find((s) => bedId(s) === selected) : undefined);
  const editingNote = $derived(player.notes.find((n) => n.id === editing));
  /** The clip shown below the timeline: a call pressed there, or one picked from the list. */
  const target = $derived.by(() => {
    if (selectedCall) {
      const { sound, clip } = selectedCall;
      return { id: eventId(selectedCall), clip: { sound, clip }, label: player.eventLabel(selectedCall), call: selectedCall };
    }
    if (!picked) return undefined;
    return { id: `clip:${picked.sound}:${picked.clip}`, clip: picked, label: soundLabel(picked.sound), call: undefined };
  });
  const keptNotes = $derived(player.notes.filter(isKept).sort((a, b) => a.time - b.time));
  const hasContent = $derived(player.calls.length > 0 || player.beds.length > 0 || !!player.session);

  // The playhead moves smoothly, and the view follows it.
  $effect(() => {
    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      const now = player.engine.now();
      if (now !== clock) clock = now;
      if (grip?.moved) pull();
      // Once the timeline has grown to the new time, or the view would trail it by a frame.
      if (following) void tick().then(() => following && scroller && keepUp());
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  });

  /** Where following last put the view. */
  let autoLeft = 0;

  /** Moves the view to the playhead: in the middle, or at the right edge if nothing is ahead of it. */
  function keepUp() {
    scroller.scrollLeft = ahead ? snap(LABEL + x(head) - middle) : scroller.scrollWidth;
    autoLeft = scroller.scrollLeft;
  }

  /** Scrolling back from the playhead (finger, wheel, map or keys) stops following. Pressing a call does not. */
  function onScroll() {
    scrolled = scroller.scrollLeft;
    const atEnd = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2;
    // Ahead of the playhead counts too, while there is something to see there.
    if (following && ahead && Math.abs(scroller.scrollLeft - autoLeft) > 2) following = false;
    // Not at the end too: the browser also pulls the view back when the timeline shrinks or widens.
    if (following && scroller.scrollLeft < autoLeft - 2 && !atEnd) following = false;
  }

  /** Puts a moment in the middle of the view and stops following. */
  function reveal(time: number) {
    following = false;
    const left = LABEL + x(time) - (scroller.clientWidth + LABEL) / 2;
    scroller.scrollTo({ left, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function toNow() {
    following = true;
    keepUp();
  }

  /** Moves the view from the map; at the right end it follows the playhead again. */
  function scrollToSeconds(left: number) {
    const px = left * PPS;
    if (!ahead && px >= scroller.scrollWidth - scroller.clientWidth - 2) return toNow();
    following = false;
    scroller.scrollLeft = px;
  }

  // A call or bed picked on the chart is selected and brought into view; a tap on empty space
  // lets go of it (not of a note being written or a question being asked).
  $effect(() => {
    const focus = player.focus;
    if (!focus) return;
    untrack(() => {
      if (focus.id === null) {
        selected = null;
        return;
      }
      const call = player.calls.find((e) => eventId(e) === focus.id);
      if (!call && !player.beds.some((s) => bedId(s) === focus.id)) return;
      closeDetail();
      selected = focus.id;
      selectedAt = focus.time;
      reveal(call?.time ?? focus.time);
    });
  });

  /** Closes whatever is open below the timeline; a note with nothing in it is not worth keeping. */
  function closeDetail() {
    if (editingNote && !isKept(editingNote)) player.removeNote(editingNote.id);
    editing = null;
    selected = null;
    picked = null;
    confirming = null;
  }

  function pickCall(e: CallEvent) {
    const open = selected === eventId(e);
    closeDetail();
    if (!open) selected = eventId(e);
  }

  /** A press on a bed, at the moment under the pointer. */
  function pickBed(s: BedSpan, e: MouseEvent & { currentTarget: HTMLElement }) {
    const id = bedId(s);
    const open = selected === id;
    closeDetail();
    if (open) return;
    selected = id;
    const at = s.start + (e.clientX - e.currentTarget.getBoundingClientRect().left) / PPS;
    selectedAt = Math.min(s.end, Math.max(s.start, e.detail === 0 ? s.start : at));
  }

  function pickClip(r: ClipReport) {
    const open = picked?.sound === r.voice && picked.clip === r.clip - 1;
    closeDetail();
    if (!open) picked = { sound: r.voice, clip: r.clip - 1 };
  }

  async function editNote(id: number) {
    // Not the note itself, which may still be empty.
    if (editing !== id) closeDetail();
    editing = id;
    await tick();
    noteInput?.focus();
  }

  function addNote(time: number, until?: number) {
    const clamp = (t: number) => Math.min(end, Math.max(start, t));
    closeDetail();
    void editNote(player.addNote(clamp(time), until === undefined ? undefined : clamp(until)).id);
  }

  /** A press on the time bar: a moment, or a section once it is dragged far enough. */
  let press: { time: number; clientX: number; followed: boolean } | null = null;

  /** Playing time under the pointer; the bar may have scrolled since the press. */
  function timeAt(e: PointerEvent & { currentTarget: HTMLElement }) {
    const time = start + (e.clientX - e.currentTarget.getBoundingClientRect().left) / PPS;
    return Math.min(end, Math.max(start, time));
  }

  function pressBar(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press = { time: timeAt(e), clientX: e.clientX, followed: following };
  }

  function dragBar(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (!press) return;
    if (!draft && Math.abs(e.clientX - press.clientX) < (e.pointerType === 'mouse' ? 4 : 8)) return;
    // The view holds still under the pointer.
    following = false;
    draft = { from: press.time, to: timeAt(e) };
  }

  function releaseBar(keep: boolean) {
    if (!press) return;
    const { time, followed } = press;
    const section = draft;
    press = null;
    draft = null;
    if (followed) following = true;
    if (!keep) return;
    if (section && section.from !== section.to) addNote(Math.min(section.from, section.to), Math.max(section.from, section.to));
    else addNote(time);
  }

  /** Pixels from the edge of the lanes within which a dragged playhead scrolls the view, and how fast at most. */
  const EDGE = 40;
  const EDGE_SPEED = 24;
  /** Seconds an arrow key moves the playhead, and how long to wait for the next press. */
  const KEY_STEP = 5;
  const KEY_WAIT = 300;
  /** Counts moves of the playhead, so only the latest shows it where it is again. */
  let scrubs = 0;
  let keyTimer: ReturnType<typeof setTimeout> | undefined;

  const inTimeline = (t: number) => Math.min(Math.max(clock, player.session?.end ?? 0), Math.max(start, t));
  const pointerX = (e: PointerEvent) => e.clientX - scroller.getBoundingClientRect().left;

  function grabHead(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    clearTimeout(keyTimer);
    scrubs++;
    grip = { x: pointerX(e), off: pointerX(e) - handle, from: pointerX(e), followed: following, moved: false };
  }

  function dragHead(e: PointerEvent) {
    if (!grip) return;
    const at = pointerX(e);
    if (!grip.moved && Math.abs(at - grip.from) < 3) return;
    grip = { ...grip, x: at, moved: true };
    // The view holds still under the pointer.
    following = false;
    pull();
  }

  /** Puts the playhead under the pointer; near an edge the view scrolls on. */
  function pull() {
    const { x: at, off } = grip!;
    const over = Math.min(0, at - LABEL - EDGE) + Math.max(0, at - viewWidth + EDGE);
    if (over) scroller.scrollLeft += Math.max(-1, Math.min(1, over / EDGE)) * EDGE_SPEED;
    const place = Math.min(viewWidth, Math.max(LABEL, at - off));
    scrub = inTimeline(start + (place - LABEL + scroller.scrollLeft) / PPS);
  }

  function dropHead(keep: boolean) {
    if (!grip) return;
    const { moved, followed } = grip;
    grip = null;
    if (keep && moved && scrub !== null) return void moveHead(scrub);
    scrub = null;
    if (followed) following = true;
  }

  /** Plays on from `time`, showing the playhead there while the sound fades over. */
  async function moveHead(time: number) {
    const mine = ++scrubs;
    scrub = time;
    following = true;
    await player.scrubTo(time);
    if (mine !== scrubs) return;
    clock = player.engine.now();
    scrub = null;
  }

  function keyHead(e: KeyboardEvent) {
    const time = { ArrowLeft: head - KEY_STEP, ArrowRight: head + KEY_STEP, Home: start, End: Infinity }[e.key];
    if (time === undefined || grip) return;
    e.preventDefault();
    scrubs++;
    const to = (scrub = inTimeline(time));
    following = true;
    clearTimeout(keyTimer);
    keyTimer = setTimeout(() => void moveHead(to), KEY_WAIT);
  }

  // However it was emptied: here, by choosing another mix, or by loading a file.
  $effect(() => {
    void player.clears;
    untrack(() => {
      closeDetail();
      following = true;
      autoLeft = 0;
    });
  });

  /** Always asks: everything, or only what is no longer in use. */
  function askClear() {
    closeDetail();
    clearing = true;
  }

  function clearUnused() {
    clearing = false;
    closeDetail();
    player.clearUnused();
  }

  function clearAll() {
    clearing = false;
    player.clearTimeline();
  }

  function askClearList() {
    closeDetail();
    if (keptNotes.length || player.reports.some((r) => r.note)) confirming = 'list';
    else player.clearMarks();
  }

  function confirmClear() {
    if (confirming === 'load') open(pending);
    else player.clearMarks();
    pending = '';
    confirming = null;
  }

  const noteLabel = (n: Note) => `${n.reported ? 'Reported' : 'Note'}${n.text.trim() ? `: ${n.text}` : ''}`;
  const mutedIn = (e: CallEvent) => player.mutedParts(e.key, e.time, e.time + e.duration);
  const callLabel = (e: CallEvent) =>
    `${player.eventLabel(e)}, clip ${e.clip + 1}, at ${clockText(e.time)}${mutedIn(e).length ? ', muted' : ''}`;
  const bedMuted = (s: BedSpan) => player.mutedParts(s.key, s.start, s.end).length > 0;
  const bedLabel = (s: BedSpan) =>
    `${player.keyLabel(s.key, voiceOfKey(s.key))}, from ${clockText(s.start)} to ${clockText(s.end)}${bedMuted(s) ? ', muted' : ''}`;
  const lane = (row: Row, e: CallEvent) => Math.max(0, row.lanes.indexOf(isAccent(e.sound) ? ACCENT_LANE : e.sound));

  /** Label for a clip in the list, which belongs to a sound rather than a group copy. */
  const soundLabel = (id: string) => {
    const voice = VOICES_BY_ID.get(id);
    return voice ? voiceLabel(voice) : (ACCENTS.find((a) => a.id === id)?.name ?? id);
  };
  const category = (id: string) => (VOICES_BY_ID.get(id) ?? ACCENTS.find((a) => a.id === id))?.category ?? 'wind';

  async function download() {
    let file: Blob;
    try {
      file = await packText(player.composition());
    } catch {
      player.error = 'Could not make the file.';
      return;
    }
    downloadBlob(file, `birdie-timeline-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}${COMPOSITION_EXTENSION}`);
  }

  async function load(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    const text = await unpackText(file);
    closeDetail();
    if (text === null || !isComposition(text)) {
      player.error = `“${file.name}” is not a Birdie composition.`;
    } else if (keptNotes.length) {
      // It takes the place of the timeline, and notes cannot be brought back.
      pending = text;
      confirming = 'load';
    } else open(text);
  }

  function open(text: string) {
    closeDetail();
    player.loadComposition(text);
    following = true;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText([reportText(player.reports), notesText(player.notes)].filter(Boolean).join('\n'));
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      player.error = 'Could not copy to the clipboard.';
    }
  }
</script>

<section class="timeline" aria-labelledby="timeline-title">
  <header>
    <div class="title">
      <span
        class={['rec', { on: recording }]}
        role="img"
        aria-label={recording ? 'Recording' : 'Not recording'}
        title={recording ? 'Adding what plays to the timeline' : 'Nothing is being added to the timeline'}
      ></span>
      <h2 id="timeline-title">Timeline</h2>
    </div>
    <div class={['tools', { long: player.session }]}>
      <!-- What plays, then the timeline itself; they wrap as two rows where they do not fit on one. -->
      <div class="cluster" style:--keys={player.session ? 4 : 3}>
        <!-- Tape-style: faster is higher, slower lower. -->
        <div class="speed" role="group" aria-label="Speed">
          <LampKey small
            aria-label="Slower"
            title="Slower"
            disabled={player.speed <= MIN_SPEED}
            onclick={() => player.setSpeed(stepSpeed(player.speed, -1))}
          >
            <Minus />
          </LampKey>
          <button
            class={['rate', { on: player.speed !== 1 }]}
            aria-label="Speed {player.speed}×{player.speed === 1 ? '' : ', press for normal'}"
            title={player.speed === 1 ? 'Normal speed' : 'Back to normal speed'}
            onclick={() => player.setSpeed(1)}
          >
            {player.speed}×
          </button>
          <LampKey small
            aria-label="Faster"
            title="Faster"
            disabled={player.speed >= MAX_SPEED}
            onclick={() => player.setSpeed(stepSpeed(player.speed, 1))}
          >
            <Plus />
          </LampKey>
        </div>
        <LampKey small label
          light={following ? 'var(--accent-light)' : undefined}
          aria-pressed={following}
          aria-label="Follow"
          title={following ? 'Following the playhead' : 'Follow the playhead again'}
          onclick={toNow}
        >
          <LocateFixed /><span class="text">Follow</span>
        </LampKey>
        {#if player.session}
          <LampKey small label aria-label="Continue" title="Skip to the end and play on live" onclick={() => player.playOn()}>
            <SkipForward /><span class="text">Continue</span>
          </LampKey>
        {/if}
      </div>
      <div class="cluster" style:--keys={4}>
        <LampKey small label aria-label="Note" title="Add a note at the playhead" onclick={() => addNote(clock)} disabled={!hasContent}>
          <MessageSquarePlus /><span class="text">Note</span>
        </LampKey>
        <LampKey small label
          stages={[player.autoClear.unused, player.autoClear.onSwitch]}
          aria-label={autoClearText ? `Clear, ${autoClearText}` : 'Clear'}
          title={autoClearText ? `Clear the timeline and the chart (${autoClearText})` : 'Clear the timeline and the chart'}
          onclick={askClear}
        >
          <Eraser /><span class="text">Clear</span>
        </LampKey>
        <LampKey small label aria-label="Load" title="Play a downloaded timeline again" onclick={() => fileInput.click()}>
          <FolderOpen /><span class="text">Load</span>
        </LampKey>
        <LampKey small label
          aria-label="Download"
          title="Save the timeline as a file"
          onclick={download}
          disabled={!hasContent && !player.notes.length && !player.reports.length}
        >
          <Download /><span class="text">Download</span>
        </LampKey>
      </div>
      <!-- Any file can be picked: Android knows no type for .bit and could hide them. -->
      <input
        bind:this={fileInput}
        class="visually-hidden"
        type="file"
        tabindex="-1"
        aria-hidden="true"
        onchange={load}
      />
    </div>
  </header>

  <div class="viewport">
    <div
      class="scroller"
      id="timeline-view"
      bind:this={scroller}
      bind:clientWidth={viewWidth}
      onscroll={onScroll}
      role="region"
      aria-label="Timeline, scrolls sideways"
      style:--label="{LABEL}px"
    >
      <div class="canvas" style:width="{LABEL + width}px">
        <!-- Pressing the bar pins a note to that moment. -->
        <div class="row ruler">
          <div class="name">Notes</div>
          <div class="lane" style:width="{width}px">
            <button
              class="note-bar"
              tabindex="-1"
              aria-label="Add a note"
              title="Press to add a note, drag for a section"
              onpointerdown={pressBar}
              onpointermove={dragBar}
              onpointerup={() => releaseBar(true)}
              onpointercancel={() => releaseBar(false)}
              onclick={(e) => e.detail === 0 && addNote(clock)}
            ></button>
            {#each ticks as t (t)}
              <span class={['tick', { major: t % 30 === 0 }]} style:left="{x(t)}px">
                {#if t % 30 === 0}<span>{clockText(t)}</span>{/if}
              </span>
            {/each}
            {#each player.notes as n (n.id)}
              <button
                class={['note', { editing: editing === n.id, reported: n.reported }]}
                style:left="{x(n.time)}px"
                style:--section="{((n.end ?? n.time) - n.time) * PPS}px"
                title={noteLabel(n)}
                aria-label="{noteTime(n)}, {noteLabel(n)}"
                onclick={() => editNote(n.id)}
              >
                {n.text || (n.reported ? '!' : '…')}
              </button>
            {/each}
          </div>
        </div>

        {#each rows as row (row.id)}
          <div class={['row', { removed: row.removed, active: player.isGroupActive(row.id) }]} style:--cat="var(--cat-{row.category})" style:--lanes={Math.max(1, row.lanes.length)}>
            <!-- Pressing the name plays only this group, like a voice's name on its card. -->
            {const keys = $derived(groupKeys(player.groups, row.id))}
            <button
              class={['name', { soloed: allSoloed(player.solo, keys) }]}
              disabled={!keys.length}
              aria-pressed={allSoloed(player.solo, keys)}
              aria-label="Play only {row.label}"
              title={keys.length ? `Play only ${row.label}` : `${row.label}: nothing switched on`}
              onclick={() => player.toggleGroupSolo(row.id)}
            >
              <span class="swatch" aria-hidden="true"></span>
              <span class="label">{row.label}</span>
            </button>
            <div class="lane" style:width="{width}px">
              {#each row.beds.filter((s) => s.start < to && s.end > from) as s (`${s.key}:${s.start}`)}
                {const id = $derived(bedId(s))}
                <button
                  class={['bed', { selected: selected === id }]}
                  style:left="{x(s.start)}px"
                  style:width="{Math.max(2, x(player.bedEnd(s, clock)) - x(s.start))}px"
                  aria-pressed={selected === id}
                  aria-label={bedLabel(s)}
                  title={player.keyLabel(s.key, voiceOfKey(s.key))}
                  onclick={(e) => pickBed(s, e)}
                >
                  {@render segments(player.mutedParts(s.key, s.start, s.end), s.start, s.end)}
                </button>
              {/each}
              <!-- Oldest first (the list is newest first), so a later call lies over an earlier one and its start shows. -->
              {#each row.calls.filter((e) => e.time < to && e.time + e.duration > from).reverse() as e (eventId(e))}
                {const id = $derived(eventId(e))}
                <button
                  class={[
                    'call',
                    {
                      reported: player.isReported(e),
                      noted: !!player.marked(e)?.note,
                      selected: selected === id,
                      playing: player.replaying === id,
                    },
                  ]}
                  style:left="{x(e.time)}px"
                  style:width="{Math.max(MIN_CALL, x(e.time + e.duration) - x(e.time))}px"
                  style:--lane={lane(row, e)}
                  aria-pressed={selected === id}
                  aria-label={callLabel(e)}
                  title={callLabel(e)}
                  onclick={() => pickCall(e)}
                >
                  {@render segments(mutedIn(e), e.time, e.time + e.duration)}
                </button>
              {/each}
            </div>
          </div>
        {/each}

        {#if (player.session || scrub !== null) && ahead}
          <span class="ahead" style:left="{LABEL + x(head)}px" aria-hidden="true"></span>
        {/if}
        {#each player.notes as n (n.id)}
          {#if n.end === undefined}
            <span class="note-line" style:left="{LABEL + x(n.time)}px" aria-hidden="true"></span>
          {:else}
            {@render section(n.time, n.end)}
          {/if}
        {/each}
        {#if draft}{@render section(Math.min(draft.from, draft.to), Math.max(draft.from, draft.to))}{/if}
        {#if !pinned}<span class="playhead" style:left="{LABEL + x(head)}px" aria-hidden="true"></span>{/if}
      </div>
    </div>
    {#if pinned}
      <span
        class="playhead"
        style:left={ahead ? `${middle}px` : null}
        style:right={ahead ? null : `${AHEAD - 2}px`}
        aria-hidden="true"
      ></span>
    {/if}
    <!-- Over the view rather than in it, so it stays in hand while the view scrolls. -->
    {#if hasContent}
      <div
        class={['handle', { held: grip !== null, away: handle < LABEL || handle > viewWidth }]}
        style:left="{handle}px"
        role="slider"
        tabindex="0"
        aria-label="Playhead"
        aria-valuemin={Math.round(start)}
        aria-valuemax={Math.round(Math.max(clock, player.session?.end ?? 0))}
        aria-valuenow={Math.round(head)}
        aria-valuetext={clockText(head)}
        title="Drag to play from another moment"
        onpointerdown={grabHead}
        onpointermove={dragHead}
        onpointerup={() => dropHead(true)}
        onpointercancel={() => dropHead(false)}
        onkeydown={keyHead}
      >
        {#if scrub !== null}<span class="time">{clockText(head)}</span>{/if}
      </div>
    {/if}
  </div>

  <TimelineMap
    {rows}
    notes={player.notes}
    {start}
    clock={head}
    end={player.session || scrub !== null ? end : head}
    {total}
    view={inView}
    left={mapLeft}
    controls="timeline-view"
    onscrollto={scrollToSeconds}
  />

  {#if confirming}
    <div class="detail" role="group" aria-label={confirming === 'load' ? 'Load' : 'Clear'}>
      <span class="what">
        {confirming === 'load' ? 'Load this in place of the timeline and the notes on it?' : 'Clear all notes and reports?'}
      </span>
      <div class="actions">
        <LampKey small label light={confirming === 'load' ? 'var(--accent-light)' : 'var(--critical)'} onclick={confirmClear}>
          {#if confirming === 'load'}<FolderOpen />Load{:else}<Trash />Clear{/if}
        </LampKey>
        <LampKey small label onclick={() => (confirming = null)}>Cancel</LampKey>
      </div>
    </div>
  {:else if editingNote}
    {const note = $derived(editingNote)}
    <div class="detail">
      <span class="what">
        {note.end === undefined ? 'Moment' : 'Section'}
        <small>{noteTime(note)}</small>
      </span>
      {@render noteField(note.text, 'For example: calls bunch up here', (text) => player.setNote(note.id, text))}
      <div class="actions">
        {@render reportButton(!!note.reported, () => player.toggleNoteReport(note.id))}
        {@render fromHere(note.time)}
        <LampKey small label onclick={() => reveal(((note.end ?? note.time) + note.time) / 2)}>Show</LampKey>
        <LampKey small label light="var(--critical)" onclick={() => (player.removeNote(note.id), closeDetail())}><Trash />Delete</LampKey>
        <LampKey small label light="var(--accent-light)" onclick={closeDetail}><Check />Done</LampKey>
      </div>
    </div>
  {:else if target}
    {const { id, clip, label, call } = $derived(target)}
    <div class="detail" style:--cat="var(--cat-{category(clip.sound)})">
      <span class="swatch" aria-hidden="true"></span>
      <span class="what">
        {label}
        <small>
          clip {clip.clip + 1}{call ? ` · at ${clockText(call.time)}` : ''}{call && mutedIn(call).length ? ' · muted' : ''}
        </small>
      </span>
      {@render noteField(player.marked(clip)?.note ?? '', 'Note about this clip', (text) => player.setClipNote(clip, text))}
      <div class="actions">
        <LampKey small label
          light={player.replaying === id ? 'var(--accent-light)' : undefined}
          aria-pressed={player.replaying === id}
          disabled={player.status === 'stopped'}
          title={player.status === 'stopped' ? 'Press Play first' : undefined}
          onclick={() => player.replay(clip, id)}
        >
          {#if player.replaying === id}<Square />{:else}<RotateCcw />{/if}{player.replaying === id ? 'Stop' : 'Replay'}
        </LampKey>
        {#if call}{@render fromHere(call.time)}{/if}
        {#if call && player.isMuted(call.key)}
          <LampKey small label title="Let this sound be heard" onclick={() => player.unmute(call.key)}>Unmute</LampKey>
        {/if}
        {@render reportButton(player.isReported(clip), () => player.toggleReport(clip))}
        <LampKey small label light="var(--accent-light)" onclick={closeDetail}><Check />Done</LampKey>
      </div>
    </div>
  {:else if selectedBed}
    <!-- A bed has no clips to mark: a note on the moment stands in for it. -->
    {const s = $derived(selectedBed)}
    <div class="detail" style:--cat="var(--cat-{category(voiceOfKey(s.key))})">
      <span class="swatch" aria-hidden="true"></span>
      <span class="what">
        {player.keyLabel(s.key, voiceOfKey(s.key))}
        <small>heard {clockText(s.start)} to {clockText(s.end)}{bedMuted(s) ? ' · muted' : ''}</small>
      </span>
      <div class="actions">
        <LampKey small label title="Add a note at {clockText(selectedAt)}" onclick={() => addNote(selectedAt)}>Note</LampKey>
        {@render fromHere(selectedAt)}
        {#if player.isMuted(s.key)}
          <LampKey small label title="Let this sound be heard" onclick={() => player.unmute(s.key)}>Unmute</LampKey>
        {/if}
        <LampKey small label light="var(--accent-light)" onclick={closeDetail}><Check />Done</LampKey>
      </div>
    </div>
  {/if}

  {#if player.reports.length || keptNotes.length}
    <section class="marks">
      <h3>Notes and reports ({player.reports.length + keptNotes.length})</h3>
      <ul>
        {#each keptNotes as n (n.id)}
          <li>
            <button class={['chip', { reported: n.reported }]} title={noteLabel(n)} onclick={() => editNote(n.id)}>
              <span class="when">{noteTime(n)}</span>
              {#if n.reported}<span class="visually-hidden">reported</span>{/if}
              {#if n.text.trim()}<span class="said">{oneLine(n.text)}</span>{/if}
            </button>
          </li>
        {/each}
        {#each player.reports as r (`${r.voice}:${r.clip}`)}
          <li>
            <button
              class={['chip', { reported: isReport(r) }]}
              title={r.sourceStart === undefined ? r.note : `${r.note ? `${r.note}\n` : ''}At ${r.sourceStart} s in its source`}
              onclick={() => pickClip(r)}
            >
              <span class="swatch" style:--cat="var(--cat-{category(r.voice)})" aria-hidden="true"></span>
              <span class="when">{soundLabel(r.voice)} · clip {r.clip}</span>
              {#if isReport(r)}<span class="visually-hidden">reported</span>{/if}
              {#if r.note}<span class="said">{oneLine(r.note)}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
      <div class="actions">
        <LampKey small label onclick={copy}>{#if copied}<Check />{:else}<Copy />{/if}{copied ? 'Copied' : 'Copy list'}</LampKey>
        <LampKey small label onclick={askClearList}>Clear</LampKey>
      </div>
    </section>
  {/if}
</section>

<Modal bind:open={clearing} title="Clear the timeline?" small>
  <div class="choices">
    <div class="choice">
      <p id="clear-unused">
        {#if unusedNames.length}
          Takes off what is no longer in the mix or is switched off: {unusedNames.join(', ')}. The rest and the notes stay.
        {:else}
          Nothing to take off: every sound on the timeline is still in the mix and switched on.
        {/if}
      </p>
      <div class="actions">
        <LampKey small label disabled={!unusedNames.length} aria-describedby="clear-unused" onclick={clearUnused}>
          <Eraser />Clear unused
        </LampKey>
        {@render autoKey('unused', 'Auto clear unused', 'Take sounds off as soon as they are removed or switched off')}
      </div>
    </div>
    <div class="choice">
      <p id="clear-all">
        Empties the timeline and the chart{keptNotes.length
          ? `, with the ${keptNotes.length === 1 ? 'note' : `${keptNotes.length} notes`} on it, which cannot be brought back`
          : ''}. Notes on clips stay.
      </p>
      <div class="actions">
        <LampKey small label
          light={hasContent || player.notes.length ? 'var(--critical)' : undefined}
          disabled={!hasContent && !player.notes.length}
          aria-describedby="clear-all"
          onclick={clearAll}
        >
          <Trash />Clear all
        </LampKey>
        {@render autoKey('onSwitch', 'Auto clear on mix switch', 'Clear all, notes too, whenever another mix is chosen')}
      </div>
    </div>
  </div>
</Modal>

<!-- Stays in the dialog; its lamp is the one on the Clear key. -->
{#snippet autoKey(what: 'unused' | 'onSwitch', name: string, title: string)}
  {const on = $derived(player.autoClear[what])}
  <LampKey small label stages={[on]} role="switch" aria-checked={on} {title} onclick={() => player.toggleAutoClear(what)}>{name}</LampKey>
{/snippet}

{#snippet noteField(text: string, placeholder: string, set: (text: string) => void)}
  <textarea
    bind:this={noteInput}
    rows="1"
    aria-label="Note"
    {placeholder}
    value={text}
    oninput={(e) => set(e.currentTarget.value)}
    onkeydown={(e) => e.key === 'Escape' && closeDetail()}
  ></textarea>
{/snippet}

{#snippet fromHere(time: number)}
  {#if hasContent && time < Math.max(clock, player.session?.end ?? 0)}
    <LampKey small label title="Play again from here" onclick={() => (toNow(), player.playFrom(time))}>From here</LampKey>
  {/if}
{/snippet}

{#snippet reportButton(on: boolean, toggle: () => void)}
  <LampKey small label light={on ? 'var(--critical)' : undefined} aria-pressed={on} title="Mark as something wrong" onclick={toggle}><Flag />{on ? 'Reported' : 'Report'}</LampKey>
{/snippet}

{#snippet section(from: number, to: number)}
  <span class="note-section" style:left="{LABEL + x(from)}px" style:width="{(to - from) * PPS}px" aria-hidden="true"></span>
{/snippet}

<!-- A call or bed in stretches heard and muted; the last one reaches its edge. --x is where
     a stretch starts in the lane, so the stripes of every muted stretch line up. -->
{#snippet segments(parts: { start: number; end: number }[], from: number, to: number)}
  {#each muteSegments(parts, from, to) as p (p.start)}
    <span
      class={['part', { muted: p.muted }]}
      style:left="{x(p.start) - x(from)}px"
      style:right={p.end >= to ? '0' : null}
      style:width={p.end >= to ? null : `${x(p.end) - x(p.start)}px`}
      style:--x={x(p.start)}
    ></span>
  {/each}
{/snippet}

<style>
  /* A size container, so the tools can drop their words when it is narrow. */
  .timeline {
    container: timeline / inline-size;
    position: relative;
    /* A module like the group cards (GroupCard), with its edge and shadow. */
    --edge: color-mix(in srgb, var(--surface-3), #000 28%);
    --top: 0.8;
    --sunk: 0.16;
    /* The glass over the lanes and the map: a reflection along the top and a little shade at the
       foot, fainter than on the chart, as there is more to read here. */
    --gloss: 0.28;
    --dim: 0.05;
    border: 1px solid var(--edge);
    border-radius: 0.75rem;
    background: var(--surface-2);
    padding: 0 0.6rem 0.6rem;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 1px 0 var(--edge),
      0 2px 3px rgb(0 0 0 / 0.15);
  }
  @media (prefers-color-scheme: dark) {
    .timeline {
      --edge: color-mix(in srgb, var(--surface-3), #000 55%);
      --top: 0.1;
      --sunk: 0.5;
      --gloss: 0.04;
      --dim: 0.18;
    }
  }
  header {
    display: flex;
    align-items: center;
    gap: 0.5rem 0.75rem;
    padding: 0.5rem 0;
  }
  h2 {
    margin: 0;
    font-size: 1rem;
  }
  .title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding-left: 0.25rem;
  }
  /* The recording light: a red bulb like the lamps on the cards. */
  .rec {
    --c: color-mix(in srgb, var(--critical) calc(25% + var(--lit) * 0.75), var(--surface-3));
    --hot: color-mix(in srgb, #fff calc(12% + var(--lit) * 0.5), var(--c));
    width: 0.65rem;
    height: 0.65rem;
    border-radius: 50%;
    background: radial-gradient(circle at 42% 38%, var(--hot) 0 18%, var(--c) 58%, color-mix(in srgb, var(--c), #000 25%) 100%);
    box-shadow:
      inset 0 0 0 0.5px rgb(0 0 0 / 0.2),
      0 0 0.5rem color-mix(in srgb, var(--critical) var(--lit), transparent);
    transition: --lit 0.2s ease-out;
  }
  .rec.on {
    --lit: 100%;
  }
  .tools {
    display: flex;
    flex: none;
    margin-left: auto;
    gap: 0.5rem;
  }
  .cluster {
    display: flex;
    gap: inherit;
  }
  /* Slower and faster, with the speed in a small window between them. */
  .speed {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  .rate {
    box-sizing: border-box;
    min-width: 3rem;
    height: 1.9rem;
    padding: 0 0.4rem;
    border: none;
    border-radius: 0.35rem;
    background: var(--surface-1);
    color: var(--text-secondary);
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / calc(var(--sunk) * 0.6)),
      inset 0 1px 2px rgb(0 0 0 / var(--sunk)),
      0 1px 0 rgb(255 255 255 / var(--top));
  }
  .rate.on {
    color: var(--accent-light);
    font-weight: 600;
  }
  /* Too narrow for the words: the tools keep their icons (and their names for screen readers). */
  @container timeline (width < 46rem) {
    .tools .text {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
  /* Sooner with Continue among them. */
  @container timeline (width < 53rem) {
    .tools.long .text {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
  /* Phones: the buttons share a row of their own below the title. */
  @media (max-width: 36rem) {
    header {
      flex-wrap: wrap;
    }
    .tools {
      flex: 1 0 100%;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    /* Shares out what room is left by its number of keys, so they all grow alike. */
    .cluster {
      flex: var(--keys) 1 auto;
    }
    .cluster > :global(button) {
      flex: 1 1 auto;
      padding: 0 0.4rem;
    }
    /* Slower and Faster; the speed between them keeps its size. */
    .speed {
      flex: 2 1 auto;
    }
    .speed > :global(button:not(.rate)) {
      flex: 1 1 auto;
    }
  }
  /* Narrow phones: tighter, so they stay on one row as long as they can. */
  @media (max-width: 27rem) {
    .tools {
      gap: 0.25rem;
    }
    .cluster > :global(button) {
      padding: 0 0.3rem;
    }
    .speed {
      gap: 0.15rem;
    }
    .speed > :global(button:not(.rate)) {
      width: 2rem;
    }
    .rate {
      min-width: 2.5rem;
      padding: 0;
    }
  }
  .viewport {
    position: relative;
  }
  /* Glass over the well the lanes sit in, and its rim, over everything that scrolls under it. */
  .viewport::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 3;
    border-radius: 0.5rem;
    background:
      linear-gradient(rgb(255 255 255 / var(--gloss)), transparent 3rem),
      linear-gradient(to top, rgb(0 0 0 / var(--dim)), transparent 2.5rem);
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / calc(var(--sunk) * 0.8)),
      inset 0 2px 4px rgb(0 0 0 / var(--sunk)),
      0 1px 0 rgb(255 255 255 / var(--top));
    pointer-events: none;
  }
  .scroller {
    overflow-x: auto;
    overflow-y: hidden;
    border-radius: 0.5rem;
    background: var(--surface-1);
    /* The map below stands in for the scrollbar. */
    scrollbar-width: none;
    overscroll-behavior-x: contain;
  }
  .scroller::-webkit-scrollbar {
    display: none;
  }
  /* Clipped to its width, so a call still playing never widens the scroll and the view
     follows smoothly. Clip, not hidden, so the names column stays sticky. */
  .canvas {
    position: relative;
    min-width: 100%;
    overflow: clip;
  }
  .row {
    display: flex;
    height: calc(0.9rem * var(--lanes, 1) + 0.6rem);
    min-height: 2rem;
    border-bottom: 1px solid var(--surface-3);
  }
  .ruler {
    height: 1.75rem;
    min-height: 0;
    border-bottom-color: var(--border);
  }
  /* The names stay put while the lanes scroll beneath them. */
  .name {
    position: sticky;
    left: 0;
    z-index: 2;
    flex: none;
    box-sizing: border-box;
    width: var(--label);
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0 0.5rem;
    /* Part of the panel, standing over the lanes. */
    background-color: var(--surface-2);
    border: none;
    border-right: 1px solid var(--edge);
    box-shadow: 1px 0 3px rgb(0 0 0 / var(--sunk));
    color: var(--text-primary);
    font-size: 0.8rem;
    font-weight: 600;
    text-align: left;
  }
  button.name {
    padding: 0 0.5rem;
  }
  button.name:disabled {
    cursor: default;
    color: var(--text-secondary);
  }
  /* Inverted like a voice playing alone (GroupCard). */
  button.name.soloed {
    background-color: var(--text-primary);
    color: var(--surface-1);
  }
  .ruler .name {
    font-weight: 400;
    color: var(--text-secondary);
  }
  .label {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .removed .name {
    color: var(--text-secondary);
    font-style: italic;
  }
  /* A lamp as on the cards (its --tint and --lit are declared there), lit while the group sounds. */
  .swatch {
    --tint: 100%;
    --c: color-mix(in srgb, var(--cat) var(--tint), var(--surface-3));
    --hot: color-mix(in srgb, #fff calc(12% + var(--lit) * 0.7), var(--c));
    flex: none;
    width: 0.35rem;
    height: 1rem;
    border-radius: 0.15rem;
    background: radial-gradient(ellipse at 45% 40%, var(--hot) 0 10%, var(--c) 60%);
    box-shadow:
      inset 0 0 0 0.5px rgb(0 0 0 / 0.2),
      0 0 0.4rem color-mix(in srgb, var(--cat) var(--lit), transparent);
    transition:
      --tint 0.25s ease-out,
      --lit 0.25s ease-out;
  }
  .row .swatch {
    --tint: 45%;
  }
  .row.active .swatch {
    --tint: 100%;
    --lit: 100%;
    transition-duration: 0.05s;
  }
  @media (prefers-reduced-motion: reduce) {
    .rec,
    .swatch {
      transition: none;
    }
  }
  .lane {
    position: relative;
    flex: none;
  }
  .note-bar {
    position: absolute;
    inset: 0;
    width: 100%;
    padding: 0;
    border: none;
    background: transparent;
    cursor: copy;
    /* A strip to press or drag along, not a button to light up. */
    --state: 0%;
    /* A finger drags out a section here; elsewhere it scrolls the timeline. */
    touch-action: pan-y;
  }
  .tick {
    position: absolute;
    bottom: 0;
    height: 0.3rem;
    border-left: 1px solid var(--border);
    pointer-events: none;
  }
  .tick.major {
    height: 0.6rem;
  }
  .tick span {
    position: absolute;
    bottom: 0.55rem;
    left: 0.2rem;
    font-size: 0.65rem;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }
  .note {
    position: absolute;
    top: 0.15rem;
    z-index: 1;
    /* As wide as its section, if that is wider. */
    min-width: var(--section);
    max-width: max(9rem, var(--section));
    height: 1.35rem;
    padding: 0 0.4rem;
    border: none;
    border-radius: 0 0.3rem 0.3rem 0;
    background: var(--text-primary);
    color: var(--surface-1);
    font-size: 0.7rem;
    text-align: left;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .note.reported {
    background: #c0392b;
    color: #ffffff;
    --shade: #000;
  }
  .note.editing {
    background: var(--accent);
    color: var(--on-accent);
    --shade: #000;
  }
  .note-line,
  .playhead {
    position: absolute;
    top: 0;
    bottom: 0;
    pointer-events: none;
  }
  .note-line {
    border-left: 1px dashed var(--text-primary);
    opacity: 0.6;
  }
  .note-section {
    position: absolute;
    top: 0;
    bottom: 0;
    box-sizing: border-box;
    border: dashed var(--text-secondary);
    border-width: 0 1px;
    background: color-mix(in srgb, var(--text-primary) 10%, transparent);
    pointer-events: none;
  }
  .playhead {
    z-index: 1;
    border-left: 2px solid var(--accent);
  }
  /* The playhead's grip on the time bar, wider to press than it looks. */
  .handle {
    position: absolute;
    top: 0;
    z-index: 2;
    width: 1.75rem;
    height: 1.75rem;
    transform: translateX(calc(-50% + 1px));
    cursor: ew-resize;
    touch-action: none;
  }
  .handle::before {
    content: '';
    position: absolute;
    inset: 0 0.5rem 0.75rem;
    border-radius: 0 0 0.375rem 0.375rem;
    background: var(--accent);
  }
  .handle.held::before {
    inset-inline: 0.375rem;
  }
  .handle.away:not(:focus-visible) {
    visibility: hidden;
  }
  .handle .time {
    position: absolute;
    top: 0.15rem;
    right: 100%;
    padding: 0.1rem 0.35rem;
    border-radius: 0.3rem;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 0.7rem;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  /* What is still to come in a recording. */
  .ahead {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 0;
    background: var(--surface-1);
    opacity: 0.55;
    pointer-events: none;
  }
  /* Under the calls, which are drawn after it. */
  .bed {
    position: absolute;
    top: 0.15rem;
    bottom: 0.15rem;
    padding: 0;
    border: none;
    background: transparent;
    border-radius: 0.2rem;
    overflow: hidden;
    /* See-through, so a bed heard beneath a muted one stays solid. */
    --fill: color-mix(in srgb, var(--cat) 18%, transparent);
    --stripe: color-mix(in srgb, var(--cat) 40%, transparent);
    --y: 0.15rem;
  }
  /* One lane per call voice of the group, top to bottom. */
  .call {
    position: absolute;
    top: calc(0.3rem + var(--lane) * 0.9rem);
    height: 0.75rem;
    padding: 0;
    border: none;
    border-radius: 0.375rem;
    overflow: hidden;
    /* Opaque, so the stripes of a muted call do not run into the bed behind it. */
    background: var(--surface-1);
    /* A crescent in the lane's colour at its start: a later call drawn over an earlier one
       cuts a gap into it, so overlapping calls stay apart. Only the one beneath is touched,
       and nothing above or below is covered. */
    box-shadow: -1.5px 0 0 var(--surface-1);
    /* Its own stacking, so the ring and the dot stay over its stretches. */
    isolation: isolate;
    --fill: var(--cat);
    --stripe: var(--cat);
    --y: calc(0.3rem + var(--lane) * 0.9rem);
  }
  /* A ring in its colour, over its stretches, so a muted call stands out from a striped bed behind it. */
  .call::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
    border-radius: inherit;
    box-shadow:
      inset 0 0 0 1px var(--cat),
      inset 0 2px 0 rgb(255 255 255 / 0.22);
    pointer-events: none;
  }
  .part {
    position: absolute;
    top: 0;
    bottom: 0;
    background: var(--fill);
  }
  /* Muted: stripes in the sound's colour. The mask is one large tile laid from the start of
     the lane (--x, --y), so stripes line up across calls and beds and stay put as a bed
     grows; its size is a whole number of stripes (8px apart across), so it repeats without a
     seam. Soft edges on the stops, as hard ones are jagged. */
  .part.muted {
    background: var(--stripe);
    mask-image: repeating-linear-gradient(
      135deg,
      #000 0 1.6px,
      transparent 2.4px 4.857px,
      #000 5.657px
    );
    mask-size: 2048px 128px;
    mask-position: calc(var(--x) * -1px) calc(var(--y) * -1);
  }
  /* A dot for a note on the clip. */
  .call.noted::after {
    content: '';
    position: absolute;
    inset: 0;
    width: 0.3rem;
    height: 0.3rem;
    margin: auto;
    border-radius: 50%;
    background: var(--surface-1);
    box-shadow: 0 0 0 1px var(--cat);
  }
  .call.reported {
    box-shadow: 0 0 0 2px var(--surface-1), 0 0 0 3.5px #c0392b;
  }
  .bed.selected {
    overflow: visible;
    box-shadow: 0 0 0 2px var(--text-primary);
  }
  .call.selected,
  .call.playing {
    box-shadow: 0 0 0 2px var(--surface-1), 0 0 0 4px var(--text-primary);
    z-index: 1;
  }
  .detail {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    margin-top: 0.6rem;
  }
  .detail > .swatch {
    height: 1.5rem;
  }
  .what {
    display: grid;
    flex: 0 1 auto;
    min-width: 5rem;
    font-weight: 600;
  }
  .what small {
    font-weight: 400;
    color: var(--text-secondary);
  }
  textarea {
    flex: 1 1 14rem;
    box-sizing: border-box;
    min-width: 0;
    min-height: 2.25rem;
    padding: 0.4rem 0.6rem;
    border: none;
    border-radius: 0.4rem;
    background: var(--surface-1);
    color: var(--text-primary);
    font: inherit;
    resize: vertical;
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / calc(var(--sunk) * 0.8)),
      inset 0 1px 3px rgb(0 0 0 / var(--sunk)),
      0 1px 0 rgb(255 255 255 / var(--top));
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .marks {
    margin-top: 0.75rem;
    padding-top: 0.4rem;
    border-top: 1px solid var(--border);
  }
  h3 {
    margin: 0.2rem 0 0.35rem;
    font-size: 0.9rem;
  }
  /* Chips, side by side as far as they fit. */
  .marks ul {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .marks li {
    min-width: 0;
    max-width: 100%;
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    max-width: 100%;
    min-height: 2rem;
    padding: 0 0.6rem;
    border: 1px solid var(--edge);
    border-radius: 0.4rem;
    background-color: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.85rem;
    /* Holds the hidden text for screen readers. */
    position: relative;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 1px 0 var(--edge),
      0 2px 3px rgb(0 0 0 / 0.15);
  }
  .chip:active {
    translate: 0 1px;
    box-shadow: inset 0 1px 3px rgb(0 0 0 / 0.25);
  }
  .chip.reported {
    border-color: var(--critical);
  }
  .chip .swatch {
    width: 0.6rem;
    height: 0.6rem;
  }
  .when {
    flex: none;
  }
  .said {
    min-width: 0;
    max-width: 18rem;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: color-mix(in srgb, var(--text-secondary) 60%, var(--text-primary));
  }
  .marks .actions {
    margin-top: 0.5rem;
  }
  small {
    color: var(--text-secondary);
  }
  /* The Clear dialog: each choice explained, with its keys below. */
  .choices {
    display: grid;
    gap: 0.9rem;
  }
  .choice {
    display: grid;
    justify-items: start;
    gap: 0.6rem;
  }
  .choice + .choice {
    padding-top: 0.9rem;
    border-top: 1px solid var(--border);
  }
  .choice p {
    margin: 0;
    font-size: 0.9rem;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }
</style>
