<script lang="ts">
  // Live stacked-area view of what is playing: one band per category, in the
  // fixed category order and colours, over the last HISTORY_SECONDS.
  import { onMount } from 'svelte';
  import { CATEGORIES, GROUPS_BY_ID, type CategoryId } from '../data/catalogue';
  import { player } from '../state/player.svelte';
  import { displayLevel, smooth } from './visualiser';

  const HISTORY_SECONDS = 30;
  const SAMPLES_PER_SECOND = 20;
  const LENGTH = HISTORY_SECONDS * SAMPLES_PER_SECOND;

  let canvas: HTMLCanvasElement;

  /** Categories with sound still inside the window, so removed sounds stay on the chart until they scroll off. */
  let withData: Set<CategoryId> = $state(new Set());

  /** Categories in the mix or still on the chart, in fixed order. */
  const shown = $derived(
    CATEGORIES.filter(
      (c) => withData.has(c.id) || player.groups.some((g) => GROUPS_BY_ID.get(g.group)?.category === c.id),
    ),
  );

  const history = new Map<CategoryId, Float32Array>(CATEGORIES.map((c) => [c.id, new Float32Array(LENGTH)]));
  const current = new Map<CategoryId, number>();
  let head = 0;

  onMount(() => {
    const ctx = canvas.getContext('2d')!;
    let colours = new Map<string, string>();
    let surface = '';
    let frame = 0;
    let lastSample = 0;

    const readColours = () => {
      const style = getComputedStyle(canvas);
      colours = new Map(CATEGORIES.map((c) => [c.id, style.getPropertyValue(`--cat-${c.id}`).trim()]));
      surface = style.getPropertyValue('--surface-2').trim();
    };
    readColours();
    const scheme = matchMedia('(prefers-color-scheme: dark)');
    scheme.addEventListener('change', readColours);

    const resize = () => {
      const dpr = devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Resizing clears the canvas; redraw so a paused chart stays visible.
      draw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const sample = () => {
      const levels = player.engine.levels();
      for (const c of CATEGORIES) {
        const target = displayLevel(levels.get(c.id) ?? 0);
        const value = smooth(current.get(c.id) ?? 0, target);
        current.set(c.id, value);
        history.get(c.id)![head] = value;
      }
      head = (head + 1) % LENGTH;
      const now = new Set(CATEGORIES.filter((c) => history.get(c.id)!.some((v) => v > 0.001)).map((c) => c.id));
      if (now.size !== withData.size || [...now].some((id) => !withData.has(id))) withData = now;
    };

    const draw = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);
      const ids = shown.map((c) => c.id);
      if (!ids.length) return;

      // Running totals per sample, bottom to top.
      const totals = new Float32Array(LENGTH);
      const stacks: Float32Array[] = [];
      for (const id of ids) {
        const data = history.get(id)!;
        const top = new Float32Array(LENGTH);
        for (let i = 0; i < LENGTH; i++) top[i] = totals[i] + data[(head + i) % LENGTH];
        totals.set(top);
        stacks.push(top);
      }
      const yMax = Math.max(1, ...totals) * 1.05;
      const x = (i: number) => (i / (LENGTH - 1)) * w;
      const y = (v: number) => h - (v / yMax) * h;

      stacks.forEach((top, k) => {
        const below = k > 0 ? stacks[k - 1] : null;
        ctx.beginPath();
        ctx.moveTo(x(0), y(top[0]));
        for (let i = 1; i < LENGTH; i++) ctx.lineTo(x(i), y(top[i]));
        for (let i = LENGTH - 1; i >= 0; i--) ctx.lineTo(x(i), y(below ? below[i] : 0));
        ctx.closePath();
        ctx.fillStyle = colours.get(ids[k]) || '#888';
        ctx.fill();
      });
      // 2px surface-coloured gap between bands.
      ctx.strokeStyle = surface;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      for (const top of stacks.slice(0, -1)) {
        ctx.beginPath();
        ctx.moveTo(x(0), y(top[0]));
        for (let i = 1; i < LENGTH; i++) ctx.lineTo(x(i), y(top[i]));
        ctx.stroke();
      }
    };

    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      if (player.status !== 'playing') return;
      if (t - lastSample < 1000 / SAMPLES_PER_SECOND) return;
      lastSample = t;
      sample();
      draw();
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scheme.removeEventListener('change', readColours);
    };
  });

</script>

<figure class="visualiser" aria-label="What is playing, by category, over the last {HISTORY_SECONDS} seconds">
  <div class="plot">
    <canvas bind:this={canvas}></canvas>
    {#if player.status === 'stopped' && shown.length}
      <p class="hint">Press play to see what is playing.</p>
    {/if}
  </div>
  <div class="axis" aria-hidden="true">
    <span>{HISTORY_SECONDS} s ago</span>
    <span>{player.status === 'playing' ? 'now' : player.status === 'paused' ? 'paused' : ''}</span>
  </div>
  {#if shown.length}
    <figcaption class="legend">
      {#each shown as c (c.id)}
        <span class="item"><span class="swatch" style="background: var(--cat-{c.id})"></span>{c.name}</span>
      {/each}
    </figcaption>
  {:else}
    <figcaption class="empty">Add a sound to start.</figcaption>
  {/if}
</figure>

<style>
  .visualiser {
    margin: 0;
  }
  .plot {
    position: relative;
  }
  canvas {
    display: block;
    width: 100%;
    height: 7rem;
    background: var(--surface-2);
    border-radius: 0.5rem;
  }
  .hint {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    margin: 0;
    font-size: 0.9rem;
    color: var(--text-secondary);
  }
  .axis {
    display: flex;
    justify-content: space-between;
    font-size: 0.75rem;
    color: var(--text-secondary);
    padding: 0.2rem 0.1rem 0;
  }
  .legend,
  .empty {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem 1rem;
    margin-top: 0.4rem;
    font-size: 0.9rem;
    color: var(--text-primary);
  }
  .empty {
    color: var(--text-secondary);
  }
  .item {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }
  .swatch {
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 0.2rem;
  }
</style>
