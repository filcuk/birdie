<script lang="ts">
  import { columns, within, type Span } from '../../lib/dsp';
  import { colours } from '../../lib/theme.svelte';
  import type { Track } from '../../lib/tracks';

  /**
   * The whole sound, small, with the stretch shown below it. Drag the window, or click to move it
   * there. In a stack, `duration` is the longest sound's, and a shorter one takes part of the strip.
   */
  let {
    track,
    duration = track.duration,
    span,
    position,
    onspan,
  }: { track: Track; duration?: number; span: Span; position: number; onspan: (span: Span) => void } = $props();

  const HEIGHT = 36;

  let width = $state(0);
  let canvas: HTMLCanvasElement;
  let box: HTMLDivElement;
  let grab: number | null = null;

  const pct = (seconds: number) => `${(seconds / duration) * 100}%`;
  const length = $derived(span.end - span.start);

  $effect(() => {
    const dpr = devicePixelRatio || 1;
    const w = Math.round(width * dpr);
    const h = Math.round(HEIGHT * dpr);
    if (!w) return;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const c = colours();
    ctx.clearRect(0, 0, w, h);
    const drawn = Math.max(1, Math.round((w * track.duration) / duration));
    const col = columns(track.samples, 0, track.samples.length, drawn);
    const mid = h / 2;
    for (const [colour, pick] of [
      [c.peak, (x: number) => Math.max(-col[x * 3], col[x * 3 + 1])],
      [c.rms, (x: number) => col[x * 3 + 2]],
    ] as const) {
      ctx.fillStyle = colour;
      for (let x = 0; x < drawn; x++) {
        const a = Math.min(1, pick(x)) * (mid - 1);
        ctx.fillRect(x, mid - a, 1, Math.max(dpr, 2 * a));
      }
    }
  });

  const timeOf = (e: PointerEvent) => ((e.clientX - box.getBoundingClientRect().left) / width) * duration;

  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    box.setPointerCapture(e.pointerId);
    const t = timeOf(e);
    grab = t >= span.start && t <= span.end ? t - span.start : length / 2;
    onspan(within({ start: t - grab, end: t - grab + length }, duration));
  }

  function move(e: PointerEvent) {
    if (grab === null) return;
    const t = timeOf(e);
    onspan(within({ start: t - grab, end: t - grab + length }, duration));
  }

  function key(e: KeyboardEvent) {
    const moves: Record<string, number> = { ArrowLeft: -length / 4, ArrowRight: length / 4, PageUp: -length, PageDown: length };
    if (!(e.key in moves)) return;
    e.preventDefault();
    onspan(within({ start: span.start + moves[e.key], end: span.end + moves[e.key] }, duration));
  }
</script>

<div
  class="overview"
  bind:this={box}
  bind:clientWidth={width}
  role="slider"
  tabindex="0"
  aria-label="Stretch shown below; the arrow keys move it"
  aria-valuemin={0}
  aria-valuemax={duration}
  aria-valuenow={span.start}
  aria-valuetext={`${span.start.toFixed(1)} to ${span.end.toFixed(1)} seconds`}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={() => (grab = null)}
  onpointercancel={() => (grab = null)}
  onkeydown={key}
>
  <canvas bind:this={canvas} style:height={`${HEIGHT}px`}></canvas>
  <div class="dim" style:left="0" style:width={pct(span.start)}></div>
  <div class="dim" style:left={pct(span.end)} style:right="0"></div>
  <div class="window" style:left={pct(span.start)} style:width={pct(length)}></div>
  <div class="playhead" style:left={pct(position)}></div>
</div>

<style>
  .overview {
    position: relative;
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
    border: 1px solid var(--line);
    border-radius: 4px;
    overflow: hidden;
  }

  canvas {
    display: block;
    width: 100%;
  }

  .dim {
    position: absolute;
    top: 0;
    bottom: 0;
    background: color-mix(in srgb, var(--card) 65%, transparent);
    pointer-events: none;
  }

  .window {
    position: absolute;
    top: 0;
    bottom: 0;
    min-width: 2px;
    border: 2px solid var(--text);
    border-radius: 3px;
    pointer-events: none;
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
</style>
