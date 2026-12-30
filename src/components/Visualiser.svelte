<script lang="ts">
  // Live stacked-area view of what is playing over the last HISTORY_SECONDS:
  // one band per channel, grouped by category in the fixed category order.
  // Channels are shades of their category's colour. Pointing at the chart (or
  // tapping it) names the channel there and everything else sounding then.
  import { onMount, untrack } from 'svelte';
  import { CATEGORIES, GROUPS_BY_ID, VOICES_BY_ID, type CategoryId } from '../data/catalogue';
  import { categoryKeys, voiceOfKey } from '../state/mix';
  import { player } from '../state/player.svelte';
  import PeakMeter from './PeakMeter.svelte';
  import { bandAt, displayLevel, freeSlot, shade, smooth } from './visualiser';

  const HISTORY_SECONDS = 30;
  const SAMPLES_PER_SECOND = 20;
  const LENGTH = HISTORY_SECONDS * SAMPLES_PER_SECOND;
  const SAMPLE_MS = 1000 / SAMPLES_PER_SECOND;
  /** Heights below this are invisible, so not worth naming. */
  const AUDIBLE = 0.02;

  interface Series {
    key: string;
    category: CategoryId;
    /** Which shade of the category colour. */
    slot: number;
    /** Kept here so a removed channel can still be named. */
    label: string;
    history: Float32Array;
    current: number;
  }

  interface Hover {
    /** 0–1 across the chart. */
    x: number;
    secondsAgo: number;
    /** Channel under the pointer, if any. */
    key: string | null;
    /** Everything sounding then, in the order it is stacked, top first. */
    rows: { key: string; label: string; colour: string }[];
  }

  let canvas: HTMLCanvasElement;
  let hover: Hover | null = $state(null);
  /** Empties the chart; set once it is mounted. */
  let reset = () => {};

  /** Categories with sound still inside the window, so removed sounds stay on the chart until they scroll off. */
  let withData: Set<CategoryId> = $state(new Set());

  /** Categories in the mix or still on the chart, in fixed order. */
  const shown = $derived(
    CATEGORIES.filter(
      (c) => withData.has(c.id) || player.groups.some((g) => GROUPS_BY_ID.get(g.group)?.category === c.id),
    ),
  );

  /** Whether every voice of a category is being isolated. */
  const focused = (category: CategoryId) => {
    const keys = categoryKeys(player.groups, category);
    return keys.length > 0 && keys.every((k) => player.solo.includes(k));
  };

  onMount(() => {
    const ctx = canvas.getContext('2d')!;
    /** Bottom to top. */
    let series: Series[] = [];
    let head = 0;
    let colours = new Map<string, string>();
    let surface = '';
    let ink = '';
    let frame = 0;
    let lastSample = 0;
    /** Pointer position within the chart, 0–1 from the top left. */
    let pointer: { x: number; y: number } | null = null;

    const colourOf = (s: Series) => shade(colours.get(s.category) || '#888888', s.slot);
    /** Height of a series at sample `i`, 0 being the oldest. */
    const at = (s: Series, i: number) => s.history[(head + i) % LENGTH];

    const readColours = () => {
      const style = getComputedStyle(canvas);
      colours = new Map(CATEGORIES.map((c) => [c.id, style.getPropertyValue(`--cat-${c.id}`).trim()]));
      surface = style.getPropertyValue('--surface-2').trim();
      ink = style.getPropertyValue('--text-primary').trim();
    };
    readColours();
    const scheme = matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => {
      readColours();
      refresh();
    };
    scheme.addEventListener('change', onScheme);

    const resize = () => {
      const dpr = devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Resizing clears the canvas; redraw so a paused chart stays visible.
      refresh();
    };

    const addSeries = (key: string) => {
      const voice = VOICES_BY_ID.get(voiceOfKey(key));
      if (!voice) return;
      const slot = freeSlot(series.filter((s) => s.category === voice.category).map((s) => s.slot));
      series.push({ key, category: voice.category, slot, label: '', history: new Float32Array(LENGTH), current: 0 });
      const order = (s: Series) => CATEGORIES.findIndex((c) => c.id === s.category);
      series.sort((a, b) => order(a) - order(b) || a.slot - b.slot);
    };

    const sample = () => {
      const levels = player.engine.levels();
      for (const key of levels.keys()) if (!series.some((s) => s.key === key)) addSeries(key);
      const inMix = new Set(player.engine.keys());
      for (const s of series) {
        if (inMix.has(s.key)) s.label = player.keyLabel(s.key, voiceOfKey(s.key));
        s.current = smooth(s.current, displayLevel(levels.get(s.key) ?? 0));
        s.history[head] = s.current;
      }
      head = (head + 1) % LENGTH;
      const visible = series.filter((s) => s.history.some((v) => v > 0.001));
      // Removed channels go once they have scrolled off, which frees their shade.
      series = series.filter((s) => inMix.has(s.key) || visible.includes(s));
      const now = new Set(visible.map((s) => s.category));
      if (now.size !== withData.size || [...now].some((id) => !withData.has(id))) withData = now;
    };

    /** Top of the vertical scale: the tallest stack in the window. */
    const scaleMax = () => {
      let max = 1;
      for (let i = 0; i < LENGTH; i++) {
        let sum = 0;
        for (const s of series) sum += at(s, i);
        if (sum > max) max = sum;
      }
      return max * 1.05;
    };

    /** Works out what is under the pointer; the chart may have moved beneath it. */
    const pick = (yMax: number) => {
      if (!pointer) {
        if (hover) hover = null;
        return;
      }
      const i = Math.round(pointer.x * (LENGTH - 1));
      const heights = series.map((s) => at(s, i));
      const band = bandAt(heights, (1 - pointer.y) * yMax);
      hover = {
        x: pointer.x,
        secondsAgo: Math.round((LENGTH - 1 - i) / SAMPLES_PER_SECOND),
        key: band >= 0 && heights[band] > AUDIBLE ? series[band].key : null,
        rows: series
          .filter((_, k) => heights[k] > AUDIBLE)
          .map((s) => ({ key: s.key, label: s.label, colour: colourOf(s) }))
          .reverse(),
      };
    };

    const draw = (yMax: number) => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);
      if (!series.length) return;

      // Running totals per sample, bottom to top.
      let below = new Float32Array(LENGTH);
      const stacks = series.map((s) => {
        const top = below.map((v, i) => v + at(s, i));
        const band = { s, below, top };
        below = top;
        return band;
      });
      const x = (i: number) => (i / (LENGTH - 1)) * w;
      const y = (v: number) => h - (v / yMax) * h;

      for (const { s, below, top } of stacks) {
        ctx.beginPath();
        ctx.moveTo(x(0), y(top[0]));
        for (let i = 1; i < LENGTH; i++) ctx.lineTo(x(i), y(top[i]));
        for (let i = LENGTH - 1; i >= 0; i--) ctx.lineTo(x(i), y(below[i]));
        ctx.closePath();
        ctx.fillStyle = colourOf(s);
        // The channel being pointed at stands out; the rest step back.
        ctx.globalAlpha = hover?.key && hover.key !== s.key ? 0.4 : 1;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // Surface-coloured gap under each band, only where the band has height,
      // so silent channels do not thicken the line.
      ctx.strokeStyle = surface;
      ctx.lineJoin = 'round';
      stacks.forEach(({ s, below, top }, k) => {
        if (k === 0) return;
        ctx.lineWidth = stacks[k - 1].s.category === s.category ? 1 : 2;
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i < LENGTH; i++) {
          const on = below[i] > 0.001 && top[i] - below[i] > 0.001;
          if (on && pen) ctx.lineTo(x(i), y(below[i]));
          else if (on) ctx.moveTo(x(i), y(below[i]));
          pen = on;
        }
        ctx.stroke();
      });
      if (hover) {
        ctx.fillStyle = ink;
        ctx.fillRect(Math.min(w - 1, Math.round(hover.x * w)), 0, 1, h);
      }
    };

    const refresh = () => {
      const yMax = scaleMax();
      pick(yMax);
      draw(yMax);
    };
    reset = () => {
      for (const s of series) s.history.fill(0);
      withData = new Set();
      refresh();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const point = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const clamp = (v: number) => Math.min(1, Math.max(0, v));
      pointer = { x: clamp((e.clientX - box.left) / box.width), y: clamp((e.clientY - box.top) / box.height) };
      refresh();
    };
    const clear = () => {
      if (!pointer) return;
      pointer = null;
      refresh();
    };
    // After a tap the name stays until the next tap elsewhere; a mouse clears it by leaving.
    const leave = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') clear();
    };
    const outside = (e: PointerEvent) => {
      if (e.target !== canvas) clear();
    };
    // A tap or click on a call also picks it out in the activity log.
    const select = (e: PointerEvent) => {
      point(e);
      if (!pointer || !hover?.key) return;
      const i = Math.round(pointer.x * (LENGTH - 1));
      player.focusCall(hover.key, player.engine.now() - (LENGTH - 1 - i) / SAMPLES_PER_SECOND);
    };
    canvas.addEventListener('pointerdown', select);
    canvas.addEventListener('pointermove', point);
    canvas.addEventListener('pointerleave', leave);
    document.addEventListener('pointerdown', outside);

    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      if (player.status !== 'playing') return;
      if (t - lastSample < SAMPLE_MS) return;
      // Carry the remainder over, so samples stay on pace with the time axis.
      lastSample = Math.max(lastSample + SAMPLE_MS, t - SAMPLE_MS);
      sample();
      refresh();
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scheme.removeEventListener('change', onScheme);
      document.removeEventListener('pointerdown', outside);
    };
  });

  // Clearing the timeline clears the chart too, also while paused.
  $effect(() => {
    if (player.clears) untrack(reset);
  });
</script>

<figure class="visualiser" aria-label="What is playing, by channel, over the last {HISTORY_SECONDS} seconds">
  <div class="chart">
    <div class="history">
      <div class="plot">
        <canvas bind:this={canvas}></canvas>
        {#if player.status === 'stopped' && shown.length}
          <p class="hint">Press play to see what is playing.</p>
        {:else if hover}
          <div
            class="tooltip"
            style={hover.x < 0.5
              ? `left: calc(${hover.x * 100}% + 0.6rem)`
              : `right: calc(${(1 - hover.x) * 100}% + 0.6rem)`}
          >
            <div class="when">{hover.secondsAgo === 0 ? 'Now' : `${hover.secondsAgo} s ago`}</div>
            {#each hover.rows as row (row.key)}
              <div class={["row", { here: row.key === hover.key }]}>
                <span class="key" style="background: {row.colour}"></span>{row.label}
              </div>
            {:else}
              <div class="row">Quiet</div>
            {/each}
          </div>
        {/if}
      </div>
    </div>
    <PeakMeter />
  </div>
  {#if shown.length}
    <!-- Pressing a category plays only its sounds, like pressing a voice's name. -->
    <figcaption class="legend">
      {#each shown as c (c.id)}
        <button
          class="item"
          aria-pressed={focused(c.id)}
          disabled={!categoryKeys(player.groups, c.id).length}
          title="Play only {c.name}"
          onclick={() => player.toggleCategorySolo(c.id)}
        >
          <span class="swatch" style="background: var(--cat-{c.id})"></span>{c.name}
        </button>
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
  .chart {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.5rem;
  }
  .history {
    min-width: 0;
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
    cursor: crosshair;
    /* Sideways drags explore the chart; vertical ones still scroll the page. */
    touch-action: pan-y;
  }
  .tooltip {
    position: absolute;
    top: 0.4rem;
    z-index: 2;
    max-width: 48%;
    padding: 0.35rem 0.55rem;
    border: 1px solid var(--surface-3);
    border-radius: 0.4rem;
    background: var(--surface-1);
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.2);
    font-size: 0.8rem;
    color: var(--text-secondary);
    pointer-events: none;
  }
  .when {
    font-size: 0.75rem;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .row.here {
    font-weight: 600;
    color: var(--text-primary);
  }
  .key {
    flex: none;
    width: 0.8rem;
    height: 0.25rem;
    border-radius: 0.125rem;
  }
  .hint {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    margin: 0;
    pointer-events: none;
    font-size: 0.9rem;
    color: var(--text-secondary);
  }
  .legend,
  .empty {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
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
    min-height: 2.25rem;
    padding: 0 0.6rem;
    border: none;
    border-radius: 0.5rem;
    background: transparent;
    color: var(--text-primary);
    font-size: inherit;
  }
  .item:enabled:hover {
    background: var(--surface-2);
  }
  .item:disabled {
    cursor: default;
    color: var(--text-secondary);
  }
  /* Inverted like a voice playing alone (GroupCard). */
  .item[aria-pressed='true'],
  .item[aria-pressed='true']:hover {
    background: var(--text-primary);
    color: var(--surface-1);
    font-weight: 600;
  }
  .swatch {
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 0.2rem;
  }
</style>
