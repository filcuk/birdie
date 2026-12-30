<script lang="ts">
  import { columns, db, formatDb, type Span, type WaveScale } from '../../lib/dsp';
  import { colours } from '../../lib/theme.svelte';
  import type { Track } from '../../lib/tracks';

  /** The waveform of the visible stretch: peaks, with the RMS level over them. */
  let { track, span, height, scale }: { track: Track; span: Span; height: number; scale: WaveScale } = $props();

  const FLOOR = -60;

  let width = $state(0);
  let canvas: HTMLCanvasElement;

  /** Height above the centre line for an amplitude, 0 to 1. */
  const lift = (a: number) => (scale === 'db' ? Math.max(0, (db(Math.abs(a)) - FLOOR) / -FLOOR) : Math.min(1, Math.abs(a)));

  const grid = $derived(
    scale === 'db'
      ? [-20, -40].map((d) => ({ value: 10 ** (d / 20), label: formatDb(d, 0) }))
      : [{ value: 0.5, label: '0.5' }],
  );

  $effect(() => {
    const dpr = devicePixelRatio || 1;
    const w = Math.round(width * dpr);
    const h = Math.round(height * dpr);
    if (!w || !h) return;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const c = colours();
    const mid = h / 2;
    const amp = h / 2 - dpr;
    ctx.fillStyle = c.grid;
    ctx.fillRect(0, Math.round(mid), w, dpr);
    for (const { value } of grid) {
      const y = lift(value) * amp;
      ctx.fillRect(0, Math.round(mid - y), w, dpr);
      ctx.fillRect(0, Math.round(mid + y), w, dpr);
    }
    const rate = track.sampleRate;
    const from = span.start * rate;
    const perPixel = ((span.end - span.start) * rate) / w;
    const signed = (v: number) => Math.sign(v) * lift(v) * amp;
    if (perPixel < 2) {
      // Close enough to see single samples: a line through them.
      ctx.strokeStyle = c.rms;
      ctx.lineWidth = 2 * dpr;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = Math.max(0, Math.floor(from)); i <= Math.min(track.samples.length - 1, Math.ceil(from + perPixel * w)); i++) {
        const x = (i - from) / perPixel;
        const y = mid - signed(track.samples[i]);
        if (i === Math.max(0, Math.floor(from))) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      return;
    }
    const col = columns(track.samples, from, from + perPixel * w, w);
    ctx.fillStyle = c.peak;
    for (let x = 0; x < w; x++) {
      const lo = col[x * 3];
      const hi = col[x * 3 + 1];
      const top = scale === 'db' ? lift(Math.max(-lo, hi)) * amp : Math.max(0, signed(hi));
      const bottom = scale === 'db' ? top : Math.max(0, -signed(lo));
      ctx.fillRect(x, mid - top, 1, Math.max(dpr, top + bottom));
    }
    ctx.fillStyle = c.rms;
    for (let x = 0; x < w; x++) {
      const r = lift(col[x * 3 + 2]) * amp;
      ctx.fillRect(x, mid - r, 1, Math.max(dpr, 2 * r));
    }
  });
</script>

<canvas bind:this={canvas} bind:clientWidth={width} style:height={`${height}px`}></canvas>
{#each grid as { value, label } (label)}
  <span class="label small soft" style:bottom={`calc(50% + ${lift(value) * (height / 2 - 1)}px)`}>{label}</span>
{/each}

<style>
  canvas {
    display: block;
    width: 100%;
  }

  .label {
    position: absolute;
    left: 0.25rem;
    padding: 0 0.2rem;
    font-size: 0.7rem;
    line-height: 1.2;
    background: color-mix(in srgb, var(--card) 80%, transparent);
    pointer-events: none;
  }
</style>
