<script lang="ts">
  import type { Snippet } from 'svelte';
  import { formatTime, timeAt, xOf, type Span } from '../../lib/dsp';

  /**
   * A chart along time with the shared marks on top: the playhead, the loop and a crosshair with
   * readings. Click to jump, drag to loop a stretch, Ctrl + scroll (or pinch) to zoom, Shift +
   * scroll to move along. As a slider, the arrow keys move the playhead. Charts stacked together
   * share the crosshair through `cursor` and `onhover`.
   */
  let {
    label,
    span,
    duration,
    position,
    loop,
    height,
    read,
    onseek,
    onloop,
    onzoom,
    onpan,
    cursor = null,
    onhover,
    marks = [],
    pins = [],
    children,
  }: {
    label: string;
    span: Span;
    duration: number;
    position: number;
    loop: [number, number] | null;
    height: number;
    /** Readings at a moment and a height (0 at the bottom, 1 at the top), values first. */
    read: (seconds: number, fraction: number, width: number) => string[];
    onseek: (seconds: number) => void;
    onloop: (loop: [number, number]) => void;
    onzoom: (factor: number, anchor: number) => void;
    onpan: (seconds: number) => void;
    /** Where the pointer is over any chart in the stack. */
    cursor?: number | null;
    onhover?: (seconds: number | null) => void;
    /** Moments to point out along the top, such as spikes. */
    marks?: number[];
    /** Notes pinned to moments or stretches, numbered, along the bottom. */
    pins?: { at: number; end?: number; n: number }[];
    children: Snippet;
  } = $props();

  let width = $state(0);
  let box: HTMLDivElement;
  let hover = $state<{ x: number; y: number } | null>(null);
  let press: { x: number; seconds: number } | null = null;
  let drag = $state<[number, number] | null>(null);

  const at = (x: number) => Math.min(duration, Math.max(0, timeAt(span, x, width)));
  const left = (seconds: number) => `${xOf(span, seconds, width)}px`;
  const shown = $derived(drag ?? loop);
  const lines = $derived(hover ? read(at(hover.x), 1 - hover.y / height, width) : []);
  const flip = $derived(hover !== null && hover.x > width - 180);

  function point(e: MouseEvent) {
    const r = box.getBoundingClientRect();
    return { x: Math.min(width, Math.max(0, e.clientX - r.left)), y: Math.min(height, Math.max(0, e.clientY - r.top)) };
  }

  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    box.setPointerCapture(e.pointerId);
    const { x } = point(e);
    press = { x, seconds: at(x) };
  }

  function move(e: PointerEvent) {
    hover = point(e);
    onhover?.(at(hover.x));
    if (press && Math.abs(hover.x - press.x) > 4) {
      const now = at(hover.x);
      drag = [Math.min(press.seconds, now), Math.max(press.seconds, now)];
    }
  }

  function up(e: PointerEvent) {
    if (!press) return;
    const stretch = drag;
    press = null;
    drag = null;
    if (stretch && stretch[1] - stretch[0] > 0.01) onloop(stretch);
    else onseek(at(point(e).x));
  }

  function key(e: KeyboardEvent) {
    const step = (span.end - span.start) / (e.shiftKey ? 100 : 20);
    const moves: Record<string, number> = { ArrowLeft: position - step, ArrowRight: position + step, Home: 0, End: duration };
    if (!(e.key in moves)) return;
    e.preventDefault();
    onseek(moves[e.key]);
  }

  // Not passive, so zooming does not also scroll the page.
  $effect(() => {
    const wheel = (e: WheelEvent) => {
      const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        onzoom(Math.exp(e.deltaY * scale * 0.002), at(point(e).x));
      } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        onpan(((delta * scale) / width) * (span.end - span.start));
      }
    };
    box.addEventListener('wheel', wheel, { passive: false });
    return () => box.removeEventListener('wheel', wheel);
  });
</script>

<div
  class="plot"
  style:height={`${height}px`}
  bind:this={box}
  bind:clientWidth={width}
  role="slider"
  tabindex="0"
  aria-label={label}
  aria-valuemin={0}
  aria-valuemax={duration}
  aria-valuenow={position}
  aria-valuetext={formatTime(position)}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={() => ((press = null), (drag = null))}
  onpointerleave={() => ((hover = null), onhover?.(null))}
  onkeydown={key}
>
  {@render children()}
  {#each marks as t, i (i)}
    {#if t >= span.start && t <= span.end}<div class="mark" style:left={left(t)}></div>{/if}
  {/each}
  {#each pins as p (p.n)}
    {#if (p.end ?? p.at) >= span.start && p.at <= span.end}
      <div class="pin" style:left={left(p.at)} style:width={p.end === undefined ? undefined : `${Math.max(2, xOf(span, p.end, width) - xOf(span, p.at, width))}px`}>
        <span>{p.n}</span>
      </div>
    {/if}
  {/each}
  {#if shown}
    <div class="loop" style:left={left(shown[0])} style:width={`${xOf(span, shown[1], width) - xOf(span, shown[0], width)}px`}></div>
  {/if}
  {#if position >= span.start && position <= span.end}
    <div class="playhead" style:left={left(position)}></div>
  {/if}
  {#if !hover && cursor !== null && cursor >= span.start && cursor <= span.end}
    <div class="cross" style:left={left(cursor)}></div>
  {/if}
  {#if hover}
    <div class="cross" style:left={`${hover.x}px`}></div>
    <div class={["tip", { flip }]} style:left={`${hover.x}px`} style:top={`${Math.min(hover.y, height - 70)}px`}>
      {#each lines as line, i (i)}<div class={{ lead: i === 0 }}>{line}</div>{/each}
    </div>
  {/if}
</div>

<style>
  .plot {
    position: relative;
    overflow: hidden;
    cursor: crosshair;
    touch-action: pan-y;
    user-select: none;
    border-radius: 4px;
  }

  .loop {
    position: absolute;
    top: 0;
    bottom: 0;
    background: color-mix(in srgb, var(--text) 10%, transparent);
    border-inline: 1px solid var(--soft);
    pointer-events: none;
  }

  .mark {
    position: absolute;
    top: 0;
    width: 0;
    height: 0;
    margin-left: -5px;
    border: 5px solid transparent;
    border-top: 8px solid var(--warn);
    pointer-events: none;
  }

  .pin {
    position: absolute;
    bottom: 0;
    height: 4px;
    min-width: 2px;
    background: var(--accent);
    pointer-events: none;
  }

  .pin span {
    position: absolute;
    bottom: 4px;
    left: -1px;
    padding: 0 0.25rem;
    border-radius: 3px 3px 3px 0;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 0.7rem;
    font-weight: 700;
    line-height: 1.3;
  }

  .playhead {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    margin-left: -1px;
    background: var(--text);
    pointer-events: none;
  }

  .cross {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--soft);
    pointer-events: none;
  }

  .tip {
    position: absolute;
    margin: 0.6rem 0 0 0.6rem;
    padding: 0.3rem 0.5rem;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 6px;
    font-size: 0.8rem;
    line-height: 1.35;
    white-space: nowrap;
    pointer-events: none;
    font-variant-numeric: tabular-nums;
  }

  .tip.flip {
    transform: translateX(-100%);
    margin-left: -0.6rem;
  }

  .lead {
    font-weight: 600;
  }
</style>
