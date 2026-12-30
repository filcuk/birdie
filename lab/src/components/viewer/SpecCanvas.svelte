<script lang="ts">
  import { BANDS, formatHz, frequencyTicks, heightOf, levelTop, paint, ramp, type Band, type Span, type Spectrogram } from '../../lib/dsp';
  import { colours } from '../../lib/theme.svelte';

  /**
   * The spectrogram of the visible stretch: time along, frequency up, louder darker (lighter in
   * dark mode). Levels from `range` dB below the loudest moment up to it span the colours. The
   * band being listened to stays clear; the rest is dimmed.
   */
  let { spec, span, height, range, band }: { spec: Spectrogram; span: Span; height: number; range: number; band: Band } = $props();

  let width = $state(0);
  let canvas: HTMLCanvasElement;

  /** The whole spectrogram as an image, one pixel per frame and row. */
  const image = $derived.by(() => {
    const top = levelTop(spec);
    const pixels = paint(spec, ramp(colours().spectrum), top - range, top);
    const off = document.createElement('canvas');
    off.width = spec.frames;
    off.height = spec.rows;
    off.getContext('2d')!.putImageData(new ImageData(pixels, spec.frames, spec.rows), 0, 0);
    return off;
  });

  const ticks = $derived(frequencyTicks(spec.scale, spec.fMin, spec.fMax, height));
  const at = (f: number) => heightOf(f, spec.scale, spec.fMin, spec.fMax) * 100;
  const edges = $derived(BANDS[band]);

  $effect(() => {
    const dpr = devicePixelRatio || 1;
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (!w || !h) return;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(image, span.start / spec.hop, 0, (span.end - span.start) / spec.hop, spec.rows, 0, 0, w, h);
  });
</script>

<canvas bind:this={canvas} bind:clientWidth={width} style:height={`${height}px`}></canvas>
{#if edges.from}<div class="shade" style:bottom="0" style:height={`${at(edges.from)}%`}></div>{/if}
{#if edges.to}<div class="shade" style:top="0" style:height={`${100 - at(edges.to)}%`}></div>{/if}
{#each ticks as f (f)}
  <span class={['label', 'small', 'soft', { floor: at(f) < 4 }]} style:bottom={`${at(f)}%`}>{formatHz(f)}</span>
{/each}

<style>
  canvas {
    display: block;
    width: 100%;
  }

  .shade {
    position: absolute;
    left: 0;
    right: 0;
    background: color-mix(in srgb, var(--card) 70%, transparent);
    pointer-events: none;
  }

  .label {
    position: absolute;
    left: 0.25rem;
    padding: 0 0.2rem;
    font-size: 0.7rem;
    line-height: 1.2;
    transform: translateY(50%);
    background: color-mix(in srgb, var(--card) 80%, transparent);
    pointer-events: none;
  }

  .label.floor {
    transform: none;
  }
</style>
