<script lang="ts">
  import { formatTime } from '../../lib/dsp';
  import { lineOf, type Composition, type Line } from '../../lib/orchestra';
  import { colours } from '../../lib/theme.svelte';

  /**
   * A session laid out like the app's timeline, in strips of five minutes: a row per calling
   * voice, each call a block as long as it sounds, beds as faint bands, notes as numbered flags
   * and reported clips marked. Click a call to hear it alone, or anywhere else to play from there.
   */
  let {
    session,
    whole,
    lines,
    position,
    playing,
    onplay,
    onclip,
  }: {
    session: Composition;
    /** Whether all of it plays, or only its recorded calls. */
    whole: boolean;
    lines: Line[];
    position: number;
    playing: boolean;
    onplay: (from: number) => void;
    onclip: (file: string) => void;
  } = $props();

  const STRIP = 300;
  const LABEL = 150;
  const ROW = 16;
  const BED = 8;
  const TOP = 16;

  let width = $state(0);
  let tip = $state<{ x: number; y: number; lines: string[] } | null>(null);
  let box: HTMLDivElement;

  const c = $derived(colours());
  const plotW = $derived(Math.max(10, width - LABEL - 8));
  const strips = $derived(Array.from({ length: Math.max(1, Math.ceil(session.length / STRIP)) }, (_, i) => i * STRIP));
  const beds = $derived(session.beds);
  const height = $derived(TOP + beds.length * (BED + 6) + lines.length * ROW + 18);
  const x = (t: number, from: number) => LABEL + ((t - from) / STRIP) * plotW;
  const rowY = (i: number) => TOP + beds.length * (BED + 6) + i * ROW;
  const ticks = [0, 60, 120, 180, 240, 300];
  const rowOf = $derived(new Map(lines.map((l, i) => [l.key, i])));
  const reported = (call: Composition['calls'][number]) =>
    call.reported || session.reports.some((r) => r.voice === call.sound && r.clip === call.clip);

  function show(e: PointerEvent, text: string[]) {
    const r = box.getBoundingClientRect();
    tip = { x: e.clientX - r.left, y: e.clientY - r.top + 14, lines: text };
  }

  function clickStrip(e: MouseEvent, from: number) {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const t = from + ((e.clientX - r.left) / plotW) * STRIP;
    if (t >= from && t <= Math.min(session.length, from + STRIP)) onplay(t);
  }
</script>

<div class="timeline" bind:this={box} bind:clientWidth={width}>
  {#each strips as from (from)}
    <svg {width} {height} role="img" aria-label={`Calls from ${formatTime(from)} to ${formatTime(Math.min(session.length, from + STRIP))}; the table below sums each voice up`}>
      {#each ticks as t (t)}
        {#if from + t <= session.length + 1}
          <line class="grid" x1={x(from + t, from)} x2={x(from + t, from)} y1={TOP - 4} y2={height - 16} />
          <text class="axis" x={x(from + t, from)} y={height - 4} text-anchor={t === 0 ? 'start' : t === 300 ? 'end' : 'middle'}>{Math.floor((from + t) / 60)}:00</text>
        {/if}
      {/each}
      <rect
        class="hit"
        x={LABEL}
        y="0"
        width={plotW}
        height={height - 16}
        role="button"
        tabindex="-1"
        aria-label={whole ? 'Play from here' : 'Play the calls from here'}
        onclick={(e) => clickStrip(e, from)}
        onkeydown={() => {}}
      />
      {#each beds as b, i (i)}
        <text class="label" x={LABEL - 8} y={TOP + i * (BED + 6) + BED} text-anchor="end">{b.label}</text>
        {#if b.end > from && b.start < from + STRIP}
          <rect class="bed" x={x(Math.max(b.start, from), from)} y={TOP + i * (BED + 6)} width={Math.max(1, x(Math.min(b.end, from + STRIP), from) - x(Math.max(b.start, from), from))} height={BED} rx="2" />
        {/if}
      {/each}
      {#each lines as l, i (l.key)}
        <text class="label" x={LABEL - 8} y={rowY(i) + ROW - 4} text-anchor="end">{l.label}</text>
        <line class="row" x1={LABEL} x2={LABEL + plotW} y1={rowY(i) + ROW / 2} y2={rowY(i) + ROW / 2} />
      {/each}
      {#each session.calls as call, i (i)}
        {#if call.time < from + STRIP && call.time + call.duration > from}
          <rect
            class={['call', { reported: reported(call) }]}
            x={x(Math.max(call.time, from), from)}
            y={rowY(rowOf.get(lineOf(call)) ?? 0) + 2}
            width={Math.max(3, x(Math.min(call.time + call.duration, from + STRIP), from) - x(Math.max(call.time, from), from))}
            height={ROW - 4}
            rx="2"
            fill={c.series[0]}
            role="button"
            tabindex="-1"
            aria-label={`${call.label}, clip ${call.clip} at ${formatTime(call.time)}`}
            onclick={(e) => (e.stopPropagation(), call.file !== '(synthesised)' ? onclip(call.file) : whole && onplay(call.time))}
            onkeydown={() => {}}
            onpointerenter={(e) => show(e, [call.label, `Clip ${call.clip} at ${formatTime(call.time)}, ${formatTime(call.duration, 1)} long`, ...(reported(call) ? ['Reported in the app'] : []), call.file === '(synthesised)' ? (whole ? 'Synthesised: click to play from here' : 'Synthesised: hear it in the app') : 'Click to hear it alone'])}
            onpointerleave={() => (tip = null)}
          />
        {/if}
      {/each}
      {#each session.notes as note, i (i)}
        {#if note.time >= from && note.time < from + STRIP}
          <line class="note" x1={x(note.time, from)} x2={x(note.time, from)} y1={TOP - 6} y2={height - 16} />
          <g role="note" onpointerenter={(e) => show(e, [`${note.reported ? 'Reported' : 'Note'} at ${formatTime(note.time)}${note.end === undefined ? '' : `–${formatTime(note.end)}`}`, ...(note.text ? [note.text] : [])])} onpointerleave={() => (tip = null)}>
            <rect class="flag" x={x(note.time, from)} y="0" width="16" height="12" rx="2" />
            <text class="flagtext" x={x(note.time, from) + 8} y="9.5" text-anchor="middle">{i + 1}</text>
          </g>
        {/if}
      {/each}
      {#if playing && position >= from && position < from + STRIP}
        <line class="playhead" x1={x(position, from)} x2={x(position, from)} y1={TOP - 6} y2={height - 16} />
      {/if}
    </svg>
  {/each}
  {#if tip}
    <div class={['tip', { flip: tip.x > width - 220 }]} style:left={`${tip.x}px`} style:top={`${tip.y}px`}>
      {#each tip.lines as line, i (i)}<div class={{ lead: i === 0 }}>{line}</div>{/each}
    </div>
  {/if}
</div>

<style>
  .timeline {
    position: relative;
    display: grid;
    gap: 0.5rem;
  }

  svg {
    display: block;
    cursor: pointer;
  }

  .grid,
  .row,
  .bed,
  .note,
  .playhead,
  .label,
  .axis {
    pointer-events: none;
  }

  .grid,
  .row {
    stroke: var(--line);
    stroke-width: 1;
  }

  .axis {
    fill: var(--soft);
    font-size: 0.7rem;
  }

  .label {
    fill: var(--text);
    font-size: 0.72rem;
  }

  .hit {
    fill: transparent;
  }

  .bed {
    fill: var(--line);
  }

  .call {
    stroke: var(--card);
    stroke-width: 1;
  }

  .call.reported {
    stroke: var(--warn);
    stroke-width: 2.5;
  }

  .note,
  .playhead {
    stroke: var(--accent);
    stroke-width: 2;
  }

  .note {
    stroke-dasharray: 3 3;
  }

  .flag {
    fill: var(--accent);
  }

  .flagtext {
    fill: var(--on-accent);
    font-size: 0.65rem;
    font-weight: 700;
  }

  .tip {
    position: absolute;
    z-index: 2;
    margin-left: 0.6rem;
    max-width: 22rem;
    padding: 0.3rem 0.5rem;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 6px;
    font-size: 0.8rem;
    line-height: 1.4;
    pointer-events: none;
  }

  .tip.flip {
    transform: translateX(-100%);
    margin-left: -0.6rem;
  }

  .lead {
    font-weight: 600;
  }
</style>
