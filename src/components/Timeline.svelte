<script lang="ts">
  // What has played, laid out like an audio editor: a row per group, each call a
  // coloured block in its voice's lane, beds as a faint band while heard. It
  // scrolls sideways and follows the playhead until scrolled away. Pressing a call
  // offers Replay and Report; pressing the time bar pins a note there. Download
  // saves it all as a composition (with the mix and reports), and Load brings the
  // mix of one back.
  import { tick, untrack } from 'svelte';
  import type { CallEvent } from '../audio/engine';
  import { GROUPS_BY_ID, VOICES_BY_ID, voiceLabel } from '../data/catalogue';
  import { ACCENTS } from '../data/sounds';
  import { eventId, reportText } from '../state/activity';
  import { allSoloed, groupKeys, groupOfKey, isOn, voiceOfKey } from '../state/mix';
  import { player } from '../state/player.svelte';
  import { clockText, timelineStart, type BedSpan } from '../state/timeline';
  import TimelineMap from './TimelineMap.svelte';

  /** Pixels per second of playing time, and the width of the names column. */
  const PPS = 16;
  const LABEL = 104;
  /** Shortest a call is drawn, so a chirp can still be pressed. */
  const MIN_CALL = 8;
  const HINT = 'Sounds appear here as they play. Press a call to replay or report it, and the time bar to add a note.';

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
  let selected: string | null = $state(null);
  let editing: number | null = $state(null);
  let copied = $state(false);
  /** Asking whether to clear the notes too. */
  let confirming = $state(false);

  const start = $derived(timelineStart(clock, player.notes, player.clearedAt));
  const x = (t: number) => (t - start) * PPS;
  const width = $derived(Math.max(0, x(clock)) + 48);

  const rows = $derived.by((): Row[] => {
    const ids = player.groups.map((g) => g.id);
    const add = (id: string) => !ids.includes(id) && ids.push(id);
    for (const e of player.calls) if (e.time >= start) add(groupOfKey(e.key));
    for (const s of player.beds) if (s.end >= start) add(groupOfKey(s.key));
    return ids.map((id) => {
      const state = player.groups.find((g) => g.id === id);
      const group = GROUPS_BY_ID.get(state?.group ?? id.split('#')[0]);
      const calls = player.calls.filter((e) => e.time >= start && groupOfKey(e.key) === id);
      return {
        id,
        label: player.labels.get(id) ?? group?.name ?? id,
        category: group?.category ?? 'wind',
        removed: !state,
        // A lane only for call voices that are on or still have calls in view.
        lanes: [
          ...(group?.voices ?? [])
            .filter((v) => v.kind === 'call' && (isOn(state?.channels[v.id]) || calls.some((e) => e.sound === v.id)))
            .map((v) => v.id),
          ...(calls.some((e) => isAccent(e.sound)) ? [ACCENT_LANE] : []),
        ],
        calls,
        beds: player.beds.filter((s) => s.end >= start && groupOfKey(s.key) === id),
      };
    });
  });

  const ticks = $derived.by(() => {
    const out: number[] = [];
    for (let t = Math.ceil(start / 10) * 10; t <= clock; t += 10) out.push(t);
    return out;
  });

  const selectedCall = $derived(player.calls.find((e) => eventId(e) === selected));
  const editingNote = $derived(player.notes.find((n) => n.id === editing));
  const writtenNotes = $derived(player.notes.filter((n) => n.text.trim()).length);
  const hasContent = $derived(player.calls.length > 0 || player.beds.length > 0);

  // The playhead moves smoothly, and the view follows it.
  $effect(() => {
    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      const now = player.engine.now();
      if (now !== clock) clock = now;
      if (following && scroller) {
        scroller.scrollLeft = scroller.scrollWidth;
        autoLeft = scroller.scrollLeft;
      }
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  });

  // When the start moves on a minute, keep what is in view where it was.
  let lastStart = 0;
  $effect(() => {
    const moved = start - lastStart;
    lastStart = start;
    if (moved && scroller && !following) scroller.scrollLeft -= moved * PPS;
  });

  /** Where following last put the view; it only ever moves right. */
  let autoLeft = 0;

  /** Scrolling back from the playhead (finger, wheel, map or keys) stops following. Pressing a call does not. */
  function onScroll() {
    scrolled = scroller.scrollLeft;
    const atEnd = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2;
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
    scroller.scrollLeft = scroller.scrollWidth;
    autoLeft = scroller.scrollLeft;
  }

  /** Moves the view from the map; at the right end it follows the playhead again. */
  function scrollToSeconds(left: number) {
    const px = left * PPS;
    if (px >= scroller.scrollWidth - scroller.clientWidth - 2) return toNow();
    following = false;
    scroller.scrollLeft = px;
  }

  // A call picked on the chart is selected and brought into view.
  $effect(() => {
    const id = player.focused;
    if (!id) return;
    const call = untrack(() => player.calls.find((e) => eventId(e) === id));
    if (!call) return;
    selected = id;
    editing = null;
    reveal(call.time);
  });

  function pickCall(e: CallEvent) {
    const id = eventId(e);
    selected = selected === id ? null : id;
    editing = null;
    confirming = false;
  }

  async function addNote(time: number) {
    const note = player.addNote(Math.min(clock, Math.max(start, time)));
    selected = null;
    confirming = false;
    editing = note.id;
    await tick();
    noteInput?.focus();
  }

  function addNoteAt(e: MouseEvent & { currentTarget: HTMLElement }) {
    const box = e.currentTarget.getBoundingClientRect();
    void addNote(start + (e.clientX - box.left) / PPS);
  }

  async function editNote(id: number) {
    selected = null;
    confirming = false;
    editing = id;
    await tick();
    noteInput?.focus();
  }

  /** Closes the note; an empty one is not worth keeping. */
  function closeNote() {
    if (editingNote && !editingNote.text.trim()) player.removeNote(editingNote.id);
    editing = null;
  }

  /** Written notes cannot be brought back, so ask before clearing those. */
  function askClear() {
    selected = null;
    closeNote();
    if (writtenNotes) confirming = true;
    else clear();
  }

  function clear() {
    confirming = false;
    selected = null;
    editing = null;
    player.clearTimeline();
    following = true;
    autoLeft = 0;
  }

  const mutedIn = (e: CallEvent) => player.mutedParts(e.key, e.time, e.time + e.duration);
  const callLabel = (e: CallEvent) =>
    `${player.eventLabel(e)}, clip ${e.clip + 1}, at ${clockText(e.time)}${mutedIn(e).length ? ', muted' : ''}`;
  const lane = (row: Row, e: CallEvent) => Math.max(0, row.lanes.indexOf(isAccent(e.sound) ? ACCENT_LANE : e.sound));

  /** Label for a reported clip, which belongs to a sound rather than a group copy. */
  const reportLabel = (id: string) => {
    const voice = VOICES_BY_ID.get(id);
    return voice ? voiceLabel(voice) : (ACCENTS.find((a) => a.id === id)?.name ?? id);
  };
  const category = (id: string) => (VOICES_BY_ID.get(id) ?? ACCENTS.find((a) => a.id === id))?.category ?? 'wind';

  function download() {
    const url = URL.createObjectURL(new Blob([player.composition()], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `birdie-composition-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.json`;
    link.click();
    // Some browsers start the download a moment later.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function load(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    player.error = player.loadComposition(await file.text()) ? '' : `“${file.name}” is not a Birdie composition.`;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(reportText(player.reports));
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      player.error = 'Could not copy to the clipboard.';
    }
  }
</script>

<section class="timeline" aria-labelledby="timeline-title">
  <header>
    <h2 id="timeline-title">Timeline</h2>
    <!-- Kept when empty, so the buttons stay put once sounds appear. -->
    <p class="hint" title={hasContent ? undefined : HINT}>{hasContent ? '' : HINT}</p>
    <div class="tools">
      <button
        class={{ on: following }}
        aria-pressed={following}
        title={following ? 'Following the playhead' : 'Follow the playhead again'}
        onclick={toNow}
      >
        Follow
      </button>
      <button title="Add a note at the playhead" onclick={() => addNote(clock)} disabled={!hasContent}>Note</button>
      <button title="Clear the timeline and the chart" onclick={askClear} disabled={!hasContent && !player.notes.length}>
        Clear
      </button>
      <button onclick={() => fileInput.click()}>Load</button>
      <button
        onclick={download}
        disabled={!hasContent && !player.notes.length && !player.reports.length}
      >
        Download
      </button>
      <input
        bind:this={fileInput}
        class="visually-hidden"
        type="file"
        accept=".json,application/json"
        tabindex="-1"
        aria-hidden="true"
        onchange={load}
      />
    </div>
  </header>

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
          <button class="note-bar" tabindex="-1" aria-label="Add a note here" onclick={addNoteAt}></button>
          {#each ticks as t (t)}
            <span class={['tick', { major: t % 30 === 0 }]} style:left="{x(t)}px">
              {#if t % 30 === 0}<span>{clockText(t)}</span>{/if}
            </span>
          {/each}
          {#each player.notes as n (n.id)}
            <button
              class={['note', { editing: editing === n.id }]}
              style:left="{x(n.time)}px"
              title={n.text || 'Empty note'}
              aria-label="Note at {clockText(n.time)}: {n.text || 'empty'}"
              onclick={() => editNote(n.id)}
            >
              {n.text || '…'}
            </button>
          {/each}
        </div>
      </div>

      {#each rows as row (row.id)}
        <div class={['row', { removed: row.removed }]} style:--cat="var(--cat-{row.category})" style:--lanes={Math.max(1, row.lanes.length)}>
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
            {#each row.beds as s (`${s.key}:${s.start}`)}
              <span
                class="bed"
                style:left="{x(s.start)}px"
                style:width="{Math.max(2, (s.end - s.start) * PPS)}px"
                title={player.keyLabel(s.key, voiceOfKey(s.key))}
              >
                {@render mutedStripes(player.mutedParts(s.key, s.start, s.end), s.start, s.end)}
              </span>
            {/each}
            {#each row.calls as e (eventId(e))}
              {const id = $derived(eventId(e))}
              <button
                class={[
                  'call',
                  {
                    reported: player.isReported(e),
                    selected: selected === id,
                    playing: player.replaying === id,
                  },
                ]}
                style:left="{x(e.time)}px"
                style:width="{Math.max(MIN_CALL, e.duration * PPS)}px"
                style:--lane={lane(row, e)}
                aria-pressed={selected === id}
                aria-label={callLabel(e)}
                title={callLabel(e)}
                onclick={() => pickCall(e)}
              >
                {@render mutedStripes(mutedIn(e), e.time, e.time + e.duration)}
              </button>
            {/each}
          </div>
        </div>
      {/each}

      {#each player.notes as n (n.id)}
        <span class="note-line" style:left="{LABEL + x(n.time)}px" aria-hidden="true"></span>
      {/each}
      <span class="playhead" style:left="{LABEL + x(clock)}px" aria-hidden="true"></span>
    </div>
  </div>

  <TimelineMap
    {rows}
    notes={player.notes}
    {start}
    {clock}
    total={Math.max(width, viewWidth - LABEL) / PPS}
    view={(viewWidth - LABEL) / PPS}
    left={scrolled / PPS}
    controls="timeline-view"
    onscrollto={scrollToSeconds}
  />

  {#if confirming}
    <div class="detail" role="group" aria-label="Clear the timeline">
      <span class="what">Clear the timeline and {writtenNotes === 1 ? 'its note' : `its ${writtenNotes} notes`}?</span>
      <div class="actions">
        <button class="primary" onclick={clear}>Clear</button>
        <button onclick={() => (confirming = false)}>Cancel</button>
      </div>
    </div>
  {:else if editingNote}
    {const note = $derived(editingNote)}
    <div class="detail note-editor">
      <label>
        <span>Note at {clockText(note.time)}</span>
        <textarea
          bind:this={noteInput}
          rows="2"
          placeholder="For example: calls bunch up here"
          value={note.text}
          oninput={(e) => player.setNote(note.id, e.currentTarget.value)}
          onkeydown={(e) => e.key === 'Escape' && closeNote()}
        ></textarea>
      </label>
      <div class="actions">
        <button class="primary" onclick={closeNote}>Done</button>
        <button onclick={() => reveal(note.time)}>Show</button>
        <button class="quiet" onclick={() => (player.removeNote(note.id), (editing = null))}>Delete</button>
      </div>
    </div>
  {:else if selectedCall}
    {const e = $derived(selectedCall)}
    <div class="detail" style:--cat="var(--cat-{category(e.sound)})">
      <span class="swatch" aria-hidden="true"></span>
      <span class="what">
        {player.eventLabel(e)}
        <small>clip {e.clip + 1} · at {clockText(e.time)}{mutedIn(e).length ? ' · muted' : ''}</small>
      </span>
      <div class="actions">
        <button
          class={{ on: player.replaying === eventId(e) }}
          aria-pressed={player.replaying === eventId(e)}
          onclick={() => player.replay(e)}
        >
          {player.replaying === eventId(e) ? 'Stop' : 'Replay'}
        </button>
        {#if player.isMuted(e.key)}
          <button title="Let this sound be heard" onclick={() => player.unmute(e.key)}>Unmute</button>
        {/if}
        <button class={{ on: player.isReported(e) }} aria-pressed={player.isReported(e)} onclick={() => player.toggleReport(e)}>
          {player.isReported(e) ? 'Reported' : 'Report'}
        </button>
        <button class="quiet" aria-label="Close" onclick={() => (selected = null)}>×</button>
      </div>
    </div>
  {/if}

  {#if player.reports.length}
    <section class="reports">
      <h3>Reported clips ({player.reports.length})</h3>
      <ul>
        {#each player.reports as r (`${r.voice}:${r.clip}`)}
          <li>
            <span class="swatch" style:background="var(--cat-{category(r.voice)})" aria-hidden="true"></span>
            {reportLabel(r.voice)} · clip {r.clip}
            {#if r.sourceStart !== undefined}<small>at {r.sourceStart} s in source</small>{/if}
          </li>
        {/each}
      </ul>
      <div class="actions">
        <button onclick={copy}>{copied ? 'Copied' : 'Copy report'}</button>
        <button class="quiet" onclick={() => player.clearReports()}>Clear</button>
      </div>
    </section>
  {/if}
</section>

<!-- Stripes over the parts of a call or bed that were muted; the last one reaches its edge. -->
{#snippet mutedStripes(parts: { start: number; end: number }[], from: number, to: number)}
  {#each parts as p (p.start)}
    <span
      class="muted"
      style:left="{(p.start - from) * PPS}px"
      style:right={p.end >= to ? '0' : null}
      style:width={p.end >= to ? null : `${(p.end - p.start) * PPS}px`}
    ></span>
  {/each}
{/snippet}

<style>
  .timeline {
    position: relative;
    border-radius: 0.75rem;
    background: var(--surface-2);
    padding: 0 0.75rem 0.75rem;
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
  .hint {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: 0.85rem;
    color: var(--text-secondary);
  }
  .tools {
    display: flex;
    flex: none;
    gap: 0.5rem;
  }
  /* Same shape as Rearrange (GroupList). */
  .tools button {
    min-height: 2.25rem;
    padding: 0 0.75rem;
    border: none;
    border-radius: 0.5rem;
    background: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.85rem;
  }
  .tools button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .tools button.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  /* Phones: the buttons share a row of their own below the title and hint. */
  @media (max-width: 36rem) {
    header {
      flex-wrap: wrap;
    }
    .tools {
      flex: 1 0 100%;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    .tools button {
      flex: 1 1 auto;
      padding: 0 0.4rem;
    }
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
    background: var(--surface-1);
    border: none;
    border-right: 1px solid var(--border);
    color: var(--text-primary);
    font-size: 0.8rem;
    font-weight: 600;
    text-align: left;
  }
  button.name {
    padding: 0 0.5rem;
  }
  button.name:enabled:hover {
    background: var(--surface-3);
  }
  button.name:disabled {
    cursor: default;
    color: var(--text-secondary);
  }
  /* Inverted like a voice playing alone (GroupCard). */
  button.name.soloed,
  button.name.soloed:hover {
    background: var(--text-primary);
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
  .swatch {
    flex: none;
    width: 0.35rem;
    height: 1rem;
    border-radius: 0.15rem;
    background: var(--cat);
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
    max-width: 9rem;
    height: 1.35rem;
    padding: 0 0.4rem;
    border: none;
    border-radius: 0 0.3rem 0.3rem 0;
    background: var(--text-primary);
    color: var(--surface-1);
    font-size: 0.7rem;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .note.editing {
    background: var(--accent);
    color: var(--on-accent);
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
  .playhead {
    z-index: 1;
    border-left: 2px solid var(--accent);
  }
  .bed {
    position: absolute;
    top: 0.15rem;
    bottom: 0.15rem;
    border-radius: 0.2rem;
    overflow: hidden;
    background: color-mix(in srgb, var(--cat) 18%, transparent);
    pointer-events: none;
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
    background: var(--cat);
  }
  .muted {
    position: absolute;
    top: 0;
    bottom: 0;
    background: repeating-linear-gradient(135deg, var(--surface-1) 0 3px, transparent 3px 5px);
    pointer-events: none;
  }
  .call.reported {
    box-shadow: 0 0 0 2px var(--surface-1), 0 0 0 3.5px #c0392b;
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
    flex: 1;
    min-width: 8rem;
    font-weight: 600;
  }
  .what small {
    font-weight: 400;
    color: var(--text-secondary);
  }
  .note-editor label {
    display: grid;
    flex: 1 1 14rem;
    gap: 0.2rem;
    font-size: 0.85rem;
    color: var(--text-secondary);
  }
  textarea {
    padding: 0.4rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    background: var(--surface-1);
    color: var(--text-primary);
    font: inherit;
    resize: vertical;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .actions button {
    min-height: 2.25rem;
    padding: 0 0.75rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    background: var(--surface-1);
    color: var(--text-primary);
  }
  .actions button.on {
    background: var(--text-primary);
    border-color: var(--text-primary);
    color: var(--surface-1);
  }
  .actions button.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .quiet {
    color: var(--text-secondary);
  }
  .reports {
    margin-top: 0.75rem;
    padding-top: 0.4rem;
    border-top: 1px solid var(--border);
  }
  h3 {
    margin: 0.2rem 0;
    font-size: 0.9rem;
  }
  /* Chips, side by side as far as they fit. */
  .reports ul {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .reports li {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.25rem 0.6rem;
    border-radius: 0.5rem;
    background: var(--surface-1);
    font-size: 0.85rem;
  }
  .reports li .swatch {
    width: 0.6rem;
    height: 0.6rem;
  }
  .reports .actions {
    margin-top: 0.5rem;
  }
  small {
    color: var(--text-secondary);
  }
</style>
