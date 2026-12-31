<script lang="ts">
  // The whole timeline in miniature, in place of a scrollbar: every row's calls and
  // beds, the notes, and a frame around the part in view. Drag the frame, or press
  // anywhere on the map to go there. A long timeline is squeezed only so far; past that
  // the map pans along with the view. Rows are squeezed only so far too; past that the
  // map gets taller.
  import type { CallEvent } from '../audio/engine';
  import { eventId } from '../state/activity';
  import { clockText, drawFrom, drawTo, type BedSpan, type Note } from '../state/timeline';
  import { player } from '../state/player.svelte';

  interface Props {
    rows: { id: string; category: string; calls: CallEvent[]; beds: BedSpan[] }[];
    notes: Note[];
    /** Playing time at the left edge. */
    start: number;
    /** Playing time at the playhead. */
    clock: number;
    /** Playing time up to which a recording is still to come; the playhead if there is none. */
    end: number;
    /** Seconds the timeline is wide, seconds in view, and seconds scrolled past. */
    total: number;
    view: number;
    left: number;
    /** ID of the element this scrolls. */
    controls: string;
    /** Asks for the view to start this many seconds in; may be out of range. */
    onscrollto: (left: number) => void;
  }
  const { rows, notes, start, clock, end, total, view, left, controls, onscrollto }: Props = $props();

  /** Seconds an arrow key moves the view. */
  const STEP = 5;
  /** Fewest pixels a second is squeezed into: about 15 minutes across a desktop window. */
  const MIN_PPS = 1.25;
  /** Rows that fit the default height; the map grows by a row's height for each one more. */
  const FIT_ROWS = 6;

  let frame: HTMLDivElement;
  /** Where in the frame it is held, in pixels, while dragging. */
  let grip: number | null = $state(null);
  /** Width of the map in pixels; 0 until it is measured. */
  let mapWidth = $state(0);

  const range = $derived(Math.max(0, total - view));
  const position = $derived(range ? Math.min(1, left / range) : 0);
  /** Seconds the map shows at once, and seconds it has panned past. */
  const shown = $derived(mapWidth ? Math.min(total, mapWidth / MIN_PPS) : total);
  const offset = $derived(position * (total - shown));
  /** The stretch to draw. */
  const from = $derived(drawFrom(start + offset));
  const to = $derived(drawTo(start + offset + shown));

  function drag(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (grip === null) return;
    const box = e.currentTarget.getBoundingClientRect();
    const room = box.width - frame.offsetWidth;
    if (room > 0) onscrollto(((e.clientX - box.left - grip) / room) * range);
  }

  function press(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const held = frame.getBoundingClientRect();
    if (e.clientX >= held.left && e.clientX <= held.right) {
      grip = e.clientX - held.left;
      return;
    }
    // Centre the view on the moment pressed. The map may pan under the pointer, so the
    // frame is held from where it ends up, which can be beside the pointer.
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const to = Math.min(range, Math.max(0, offset + (px / box.width) * shown - view / 2));
    grip = px - (range ? to / range : 0) * (box.width - held.width);
    onscrollto(to);
  }

  function key(e: KeyboardEvent) {
    const to = {
      ArrowLeft: left - STEP,
      ArrowRight: left + STEP,
      PageUp: left - view,
      PageDown: left + view,
      Home: 0,
      End: range,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onscrollto(to);
  }
</script>

<div
  class={['map', { dragging: grip !== null }]}
  style:--grow={Math.max(1, rows.length / FIT_ROWS)}
  bind:clientWidth={mapWidth}
  role="scrollbar"
  tabindex="0"
  aria-label="Timeline map"
  aria-controls={controls}
  aria-orientation="horizontal"
  aria-valuemin={0}
  aria-valuemax={Math.round(range)}
  aria-valuenow={Math.round(Math.min(left, range))}
  aria-valuetext="From {clockText(start + left)}"
  onpointerdown={press}
  onpointermove={drag}
  onlostpointercapture={() => (grip = null)}
  onkeydown={key}
>
  <!-- One unit is a second across and a row down; outlines keep short calls visible. -->
  <svg viewBox="{start + offset} 0 {Math.max(1, shown)} {Math.max(1, rows.length)}" preserveAspectRatio="none" aria-hidden="true">
    {#each rows as row, i (row.id)}
      <g style:--cat="var(--cat-{row.category})">
        {#each row.beds.filter((s) => s.start < to && s.end > from) as s (`${s.key}:${s.start}`)}
          <rect class="bed" x={s.start} y={i + 0.1} width={player.bedEnd(s, clock) - s.start} height="0.8" />
          {@render faded(player.mutedParts(s.key, s.start, s.end), i)}
        {/each}
        {#each row.calls.filter((e) => e.time < to && e.time + e.duration > from) as e (eventId(e))}
          <rect class="call" x={e.time} y={i + 0.2} width={e.duration} height="0.6" />
          {@render faded(player.mutedParts(e.key, e.time, e.time + e.duration), i)}
        {/each}
      </g>
    {/each}
    {#each notes as n (n.id)}
      {#if n.end !== undefined}
        <rect class="note-section" x={n.time} y="0" width={n.end - n.time} height={Math.max(1, rows.length)} />
      {/if}
      <line class={['note', { reported: n.reported }]} x1={n.time} x2={n.time} y1="0" y2={Math.max(1, rows.length)} />
    {/each}
    {#if end > clock}
      <rect class="ahead" x={clock} y="0" width={end - clock} height={Math.max(1, rows.length)} />
    {/if}
    <line class="playhead" x1={clock} x2={clock} y1="0" y2={Math.max(1, rows.length)} />
  </svg>
  <div
    class="frame"
    bind:this={frame}
    style:--size="max(0.75rem, {Math.min(1, view / Math.max(1, shown)) * 100}%)"
    style:--position={position}
  ></div>
</div>

<!-- Muted parts fade; stripes as on the timeline would be too fine to see here. -->
{#snippet faded(parts: { start: number; end: number }[], row: number)}
  {#each parts as p (p.start)}
    <rect class="muted" x={p.start} y={row + 0.1} width={p.end - p.start} height="0.8" />
  {/each}
{/snippet}

<style>
  .map {
    position: relative;
    /* The drawing's height, grown with the rows, and 0.25rem free above and below. */
    height: calc(1.75rem * var(--grow) + 0.5rem);
    margin-top: 0.4rem;
    border-radius: 0.5rem;
    background: var(--surface-1);
    overflow: hidden;
    cursor: pointer;
    /* Sideways drags move the frame; up and down still scrolls the page. */
    touch-action: pan-y;
    user-select: none;
  }
  /* Glass over the track it is let into, and its rim; the variables are the timeline's. */
  .map::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background:
      linear-gradient(rgb(255 255 255 / var(--gloss)), transparent 45%),
      linear-gradient(to top, rgb(0 0 0 / var(--dim)), transparent 50%);
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / calc(var(--sunk) * 0.8)),
      inset 0 2px 4px rgb(0 0 0 / var(--sunk));
    pointer-events: none;
  }
  .map:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  svg {
    position: absolute;
    inset: 0.25rem 0;
    width: 100%;
    height: calc(100% - 0.5rem);
    pointer-events: none;
  }
  .bed {
    fill: var(--cat);
    opacity: 0.25;
  }
  .call {
    fill: var(--cat);
    stroke: var(--cat);
    stroke-width: 1px;
    vector-effect: non-scaling-stroke;
  }
  .muted {
    fill: var(--surface-1);
    stroke: var(--surface-1);
    stroke-width: 1px;
    vector-effect: non-scaling-stroke;
    opacity: 0.65;
  }
  .ahead {
    fill: var(--surface-1);
    opacity: 0.55;
  }
  line {
    vector-effect: non-scaling-stroke;
  }
  .note {
    stroke: var(--text-primary);
    stroke-width: 1px;
  }
  .note.reported {
    stroke: #c0392b;
  }
  .note-section {
    fill: var(--text-primary);
    opacity: 0.2;
  }
  .playhead {
    stroke: var(--accent);
    stroke-width: 2px;
  }
  .frame {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(var(--position) * (100% - var(--size)));
    box-sizing: border-box;
    width: var(--size);
    border: 2px solid var(--text-secondary);
    border-radius: 0.5rem;
    background: color-mix(in srgb, var(--text-primary) 8%, transparent);
    /* A slide standing over the track. */
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.25),
      0 0 4px rgb(0 0 0 / 0.35);
    cursor: grab;
  }
  .map:hover .frame,
  .dragging .frame {
    border-color: var(--text-primary);
  }
  .dragging,
  .dragging .frame {
    cursor: grabbing;
  }
</style>
