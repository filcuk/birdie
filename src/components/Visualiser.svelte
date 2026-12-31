<script lang="ts">
  // Live stacked-area view of what is playing over the last HISTORY_SECONDS:
  // one band per channel, grouped by category in the fixed category order.
  // Channels are shades of their category's colour. Pointing at the chart (or
  // tapping it) names the channel there and everything else sounding then; pointing
  // at a category in the legend dims the others. It is drawn as chart paper running
  // from a roller on the right to one on the left, behind domed glass.
  import { onMount, untrack } from 'svelte';
  import { CATEGORIES, GROUPS_BY_ID, VOICES_BY_ID, type CategoryId } from '../data/catalogue';
  import { categoryKeys, voiceOfKey } from '../state/mix';
  import { player } from '../state/player.svelte';
  import { bandAt, displayLevel, freeSlot, paperAt, paperX, shade, smooth, type Paper } from './visualiser';

  const HISTORY_SECONDS = 30;
  const SAMPLES_PER_SECOND = 20;
  const LENGTH = HISTORY_SECONDS * SAMPLES_PER_SECOND;
  const SAMPLE_MS = 1000 / SAMPLES_PER_SECOND;
  /** Heights below this are invisible, so not worth naming. */
  const AUDIBLE = 0.02;
  /** Printed lines on the paper, in seconds: fine ones, and stronger ones. */
  const LINE_SECONDS = 1;
  const STRONG_SECONDS = 5;
  /** Width of the gap between two bands, the same everywhere, in pixels. */
  const GAP = 1.5;
  /** Taken off each band's height in pixels, so long fading tails do not pile up as slivers. */
  const TRIM = 1;
  /** Opacity of the bands that are not pointed at. */
  const DIMMED = 0.3;
  /** How much of the bands' colour is lost at the paper's edges, and how far in it starts, in roller radii. */
  const FADE = 0.7;
  const FADE_REACH = 1.8;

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
  /** Draws the chart again; set once it is mounted. */
  let redraw = () => {};
  /** The category pointed at in the legend. */
  let pointed: CategoryId | null = $state(null);

  /** Categories with sound still inside the window, so removed sounds stay on the chart until they scroll off. */
  let withData: Set<CategoryId> = $state(new Set());

  /** Categories in the mix or still on the chart, in fixed order. */
  const shown = $derived(
    CATEGORIES.filter(
      (c) => withData.has(c.id) || player.groups.some((g) => GROUPS_BY_ID.get(g.group)?.category === c.id),
    ),
  );

  /** Categories heard right now, whose lamps are lit. */
  const sounding = $derived(new Set([...player.active].map((key) => VOICES_BY_ID.get(voiceOfKey(key))?.category)));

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
    /** How dark the paper gets on the rollers. */
    let shading = 0;
    let width = 0;
    let height = 0;
    let paper: Paper = { left: 0, right: 1, radius: 0.1 };
    /** Where each sample is seen, oldest first. */
    let xs = new Float32Array(LENGTH);
    /** Samples taken so far, which is how far the paper has run. */
    let run = 0;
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
      shading = Number(style.getPropertyValue('--roll'));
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
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      paper = { left: 3, right: Math.max(4, width - 3), radius: Math.min(36, width * 0.08) };
      xs = xs.map((_, i) => paperX(paper, i / (LENGTH - 1)));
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
      run++;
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

    /** Heights of the bands at sample `i` in pixels, bottom to top. */
    const heightsAt = (i: number, yMax: number) => series.map((s) => Math.max(0, (at(s, i) / yMax) * height - TRIM));
    /** The sample under the pointer. */
    const sampleAt = (x: number) => Math.round(paperAt(paper, x * width) * (LENGTH - 1));

    /** Works out what is under the pointer; the chart may have moved beneath it. */
    const pick = (yMax: number) => {
      if (!pointer) {
        if (hover) hover = null;
        return;
      }
      const i = sampleAt(pointer.x);
      const heights = series.map((s) => at(s, i));
      const band = bandAt(heightsAt(i, yMax), (1 - pointer.y) * height);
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

    /** The lines printed on the paper, which run along with it. */
    const drawLines = () => {
      ctx.fillStyle = ink;
      const every = LINE_SECONDS * SAMPLES_PER_SECOND;
      for (let i = (every - (run % every)) % every; i < LENGTH; i += every) {
        ctx.globalAlpha = (run + i) % (STRONG_SECONDS * SAMPLES_PER_SECOND) === 0 ? 0.16 : 0.06;
        ctx.fillRect(xs[i] - 0.5, 0, 1, height);
      }
      ctx.globalAlpha = 1;
    };

    /** The bands' colours paling into the paper towards the rollers. */
    const drawFade = () => {
      const reach = paper.radius * FADE_REACH;
      for (const [edge, inwards] of [
        [paper.left, reach],
        [paper.right, -reach],
      ]) {
        const fade = ctx.createLinearGradient(edge, 0, edge + inwards, 0);
        for (let d = 0; d <= 1; d += 0.125) {
          const alpha = Math.round(255 * FADE * (1 - d) ** 1.5);
          fade.addColorStop(d, surface + alpha.toString(16).padStart(2, '0'));
        }
        ctx.fillStyle = fade;
        ctx.fillRect(Math.min(edge, edge + inwards), 0, reach, height);
      }
    };

    /** The paper turning away from the light on the rollers, and the dark beside it. */
    const drawRollers = () => {
      const { left, right, radius } = paper;
      for (const [edge, inwards] of [
        [left, radius],
        [right, -radius],
      ]) {
        const shadow = ctx.createLinearGradient(edge, 0, edge + inwards, 0);
        for (let d = 0; d <= 1; d += 0.125) {
          // How squarely the paper faces us there: 0 at the edge, 1 where it is flat.
          const facing = Math.sqrt(1 - (1 - d) ** 2);
          shadow.addColorStop(d, `rgb(0 0 0 / ${(shading * (1 - facing)).toFixed(3)})`);
        }
        ctx.fillStyle = shadow;
        ctx.fillRect(Math.min(edge, edge + inwards), 0, radius, height);
      }
      ctx.fillStyle = `rgb(0 0 0 / ${Math.min(1, shading * 1.3)})`;
      ctx.fillRect(0, 0, left, height);
      ctx.fillRect(right, 0, width - right, height);
    };

    const draw = (yMax: number) => {
      ctx.clearRect(0, 0, width, height);

      // Running totals per sample in pixels, bottom to top.
      let below = new Float32Array(LENGTH);
      const stacks = series.map((s) => ({ s, below, top: below }));
      const tops = series.map(() => new Float32Array(LENGTH));
      for (let i = 0; i < LENGTH; i++) {
        let sum = 0;
        heightsAt(i, yMax).forEach((h, k) => (tops[k][i] = sum += h));
      }
      stacks.forEach((band, k) => {
        band.below = below;
        band.top = below = tops[k];
      });
      const y = (v: number) => height - v;

      // A category that is not on the chart (any more) dims nothing.
      const only = pointed && withData.has(pointed) ? pointed : null;
      const dimmed = (s: Series) => (hover?.key ? hover.key !== s.key : only !== null && only !== s.category);
      for (const { s, below, top } of stacks) {
        ctx.beginPath();
        ctx.moveTo(xs[0], y(top[0]));
        for (let i = 1; i < LENGTH; i++) ctx.lineTo(xs[i], y(top[i]));
        for (let i = LENGTH - 1; i >= 0; i--) ctx.lineTo(xs[i], y(below[i]));
        ctx.closePath();
        ctx.fillStyle = colourOf(s);
        // What is being pointed at stands out; the rest steps back.
        ctx.globalAlpha = dimmed(s) ? DIMMED : 1;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // A surface-coloured gap under each band. Only where the band is clearly thicker than
      // the gap: under a thinner one it would merge with the next gap into a thick line.
      ctx.strokeStyle = surface;
      ctx.lineJoin = 'round';
      ctx.lineWidth = GAP;
      for (const { below, top } of stacks) {
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i < LENGTH; i++) {
          const on = below[i] > 0 && top[i] - below[i] > 2 * GAP;
          if (on && pen) ctx.lineTo(xs[i], y(below[i]));
          else if (on) ctx.moveTo(xs[i], y(below[i]));
          pen = on;
        }
        ctx.stroke();
      }
      drawFade();
      drawLines();
      drawRollers();
      if (hover) {
        ctx.fillStyle = ink;
        ctx.fillRect(Math.min(width - 1, Math.round(hover.x * width)), 0, 1, height);
      }
    };

    const refresh = () => {
      const yMax = scaleMax();
      pick(yMax);
      draw(yMax);
    };
    redraw = refresh;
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
    // A tap or click on a call or bed also picks it out on the timeline; on empty space, it lets go.
    const select = (e: PointerEvent) => {
      point(e);
      if (!pointer) return;
      const i = sampleAt(pointer.x);
      // Samples are taken in real time; at another speed each covers more or less playing time.
      player.focusAt(hover?.key ?? null, player.engine.now() - ((LENGTH - 1 - i) / SAMPLES_PER_SECOND) * player.speed);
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
  // Also while paused, when nothing else draws it.
  $effect(() => {
    void pointed;
    untrack(redraw);
  });
</script>

<figure class="visualiser" aria-label="What is playing, by channel, over the last {HISTORY_SECONDS} seconds">
  <div class="plot">
    <canvas bind:this={canvas}></canvas>
    <div class="glass" aria-hidden="true"></div>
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
  {#if shown.length}
    <!-- Pressing a category plays only its sounds, like pressing a voice's name. -->
    <figcaption class="legend">
      {#each shown as c (c.id)}
        <!-- Around the button, as a disabled one does not notice the mouse. -->
        <span
          class="entry"
          role="presentation"
          onpointerenter={(e) => e.pointerType === 'mouse' && (pointed = c.id)}
          onpointerleave={() => (pointed = null)}
        >
          <button
            class="item"
            aria-pressed={focused(c.id)}
            disabled={!categoryKeys(player.groups, c.id).length}
            title="Play only {c.name}"
            onclick={() => player.toggleCategorySolo(c.id)}
          >
            <span class={["lamp", { on: sounding.has(c.id) }]} style="--cat: var(--cat-{c.id})" aria-hidden="true"></span><span class="word">{c.name}</span>
          </button>
        </span>
      {/each}
    </figcaption>
  {:else}
    <figcaption class="empty">Add a sound to start.</figcaption>
  {/if}
</figure>

<style>
  .visualiser {
    --edge: color-mix(in srgb, var(--surface-3), #000 30%);
    --top: 0.8;
    /* How dark the strip's shaded edges are. */
    --bevel: 0.13;
    --key: color-mix(in srgb, var(--surface-3), #fff 55%);
    /* Leaves 0.5rem below the strip's 2px side, as between the cards, instead of the page's 1rem. */
    margin: 0 0 calc(2px - 0.5rem);
  }
  @media (prefers-color-scheme: dark) {
    .visualiser {
      --edge: color-mix(in srgb, var(--surface-3), #000 60%);
      --top: 0.12;
      --bevel: 0.35;
      --key: color-mix(in srgb, var(--surface-3), #fff 9%);
    }
  }
  .plot {
    --roll: 0.32;
    --round: 1.2rem / 1rem;
    --rim: 0.18;
    --dome: 0.08;
    --gloss: 0.32;
    /* None: on the white page it would only show as a gap above the strip. */
    --lip: 0;
    position: relative;
    /* In front of the strip, which would cover its rim. */
    z-index: 1;
  }
  @media (prefers-color-scheme: dark) {
    .plot {
      --roll: 0.5;
      --rim: 0.4;
      --dome: 0.22;
      --gloss: 0.07;
      --lip: 0.12;
    }
  }
  /* Domed glass over the paper, set into the page: dark where it curves down to its rim, with
     the light caught along the top and a little at the bottom. */
  .glass {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: var(--round);
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / var(--rim)),
      inset 0 2px 5px rgb(0 0 0 / var(--rim)),
      inset 0 0 1.1rem rgb(0 0 0 / var(--dome)),
      0 1px 0 rgb(255 255 255 / var(--lip));
    pointer-events: none;
  }
  .glass::before,
  .glass::after {
    content: '';
    position: absolute;
    inset-inline: 0.6rem;
  }
  .glass::before {
    top: 0.25rem;
    height: 30%;
    border-radius: 0.9rem 0.9rem 50% 50% / 0.75rem 0.75rem 35% 35%;
    background: linear-gradient(rgb(255 255 255 / var(--gloss)), rgb(255 255 255 / calc(var(--gloss) * 0.12)));
  }
  .glass::after {
    bottom: 0;
    height: 0.7rem;
    background: radial-gradient(50% 100% at 50% 100%, rgb(255 255 255 / calc(var(--gloss) * 0.6)), transparent);
  }
  canvas {
    display: block;
    width: 100%;
    height: 7rem;
    background: var(--surface-2);
    border-radius: var(--round);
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
  /* A control strip fixed to the screen from below, as on an old television set: only as wide
     as its lamps, on the left, just clear of the screen's round corner. The screen's edge casts a
     shadow on it. Its face is flat; the bevelled edges, the thick side below and the shadow
     under it give it its depth. */
  .legend,
  .empty {
    position: relative;
    box-sizing: border-box;
    display: flex;
    gap: 6px;
    width: fit-content;
    max-width: calc(100% - 2.4rem);
    margin: 0 1.2rem;
    /* 6px of face shows around the keys on every side: more is needed where the strip's bevel
       (2px) and the keys' own side (2px) take some of it. */
    padding: 6px 8px 10px;
    border: 1px solid var(--edge);
    border-top: none;
    border-radius: 0 0 0.9rem 0.9rem;
    background: var(--surface-3);
    box-shadow:
      inset 0 5px 4px -4px rgb(0 0 0 / 0.25),
      inset 2px 0 0 rgb(255 255 255 / calc(var(--top) * 0.8)),
      inset -2px 0 0 rgb(0 0 0 / calc(var(--bevel) * 0.6)),
      inset 0 -2px 0 rgb(0 0 0 / var(--bevel)),
      0 2px 0 var(--edge),
      0 3px 4px rgb(0 0 0 / 0.12);
    font-size: 0.9rem;
    color: var(--text-primary);
  }
  /* One row; the rest scrolls sideways. */
  .legend {
    overflow-x: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--edge) transparent;
    overscroll-behavior-x: contain;
  }
  .empty {
    align-items: center;
    min-height: 2.85rem;
    padding-inline: 1rem;
    color: var(--text-secondary);
  }
  .entry {
    flex: none;
  }
  /* A latching push button with a coloured lens at one end: up, or pushed in and held there
     while only its category plays. */
  .item {
    display: flex;
    align-items: stretch;
    height: 2.25rem;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: 0.4rem;
    background-color: var(--key);
    color: var(--text-primary);
    font-size: inherit;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 2px 0 var(--edge),
      0 3px 3px rgb(0 0 0 / 0.15);
  }
  @media (pointer: fine) {
    .item {
      height: 1.9rem;
    }
  }
  .item:enabled:active,
  .item[aria-pressed='true'] {
    translate: 0 2px;
    background-color: color-mix(in srgb, var(--surface-3), #000 12%);
    box-shadow: inset 0 2px 4px rgb(0 0 0 / 0.35);
  }
  .item:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  /* What is printed on it fades; the lens keeps its colour. */
  .item:disabled {
    pointer-events: none;
    cursor: default;
    color: var(--text-secondary);
  }
  .word {
    align-self: center;
    padding: 0 0.65rem 0 0.55rem;
  }
  /* The lens, with a bulb behind it that lights like those on the cards (GroupCard): --tint is
     how much of the colour shows, --lit how bright the hot spot and glow are. Off, it still
     shows enough colour to be a key to the chart. */
  @property --tint {
    syntax: '<percentage>';
    inherits: false;
    initial-value: 0%;
  }
  @property --lit {
    syntax: '<percentage>';
    inherits: false;
    initial-value: 0%;
  }
  .lamp {
    --tint: 75%;
    --c: color-mix(in srgb, var(--cat) var(--tint), var(--surface-3));
    --hot: color-mix(in srgb, #fff calc(var(--lit) * 0.7), var(--c));
    flex: none;
    width: 1.5rem;
    border-right: 1px solid var(--edge);
    border-radius: calc(0.4rem - 1px) 0 0 calc(0.4rem - 1px);
    background:
      linear-gradient(rgb(255 255 255 / 0.35), rgb(255 255 255 / 0.08) 42%, transparent 46%),
      radial-gradient(circle at 50% 55%, var(--hot), var(--c) 75%);
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / 0.14),
      inset 0 -2px 3px rgb(0 0 0 / 0.18),
      0 0 0.55rem color-mix(in srgb, var(--cat) var(--lit), transparent);
    transition:
      --tint 0.25s ease-out,
      --lit 0.25s ease-out;
  }
  .lamp.on {
    --tint: 100%;
    --lit: 100%;
    transition-duration: 0.05s;
  }
  @media (prefers-reduced-motion: reduce) {
    .lamp {
      transition: none;
    }
  }
</style>
