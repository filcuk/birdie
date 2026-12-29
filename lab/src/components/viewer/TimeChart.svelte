<script module lang="ts">
  export interface TimeLine {
    key: string;
    label: string;
    colour: string;
    /** Value i is at (i + 0.5) · step seconds; NaN leaves a gap. */
    values: Float32Array;
    step: number;
  }
</script>

<script lang="ts">
  import { formatTime, xOf, type Span } from '../../lib/dsp';
  import Plot from './Plot.svelte';

  /**
   * One measurement over time for every sound in the stack, on the lanes' time line: the same
   * zoom, playhead, loop and pointer line, and the same clicks, drags and keys.
   */
  let {
    title,
    lines,
    format,
    log = false,
    floor = -Infinity,
    smooth = 1,
    height = 110,
    span,
    duration,
    position,
    loop,
    cursor,
    onseek,
    onloop,
    onzoom,
    onpan,
    onhover,
  }: {
    title: string;
    lines: TimeLine[];
    /** A value as text, with its unit; axis labels ask for no decimals. */
    format: (value: number, decimals?: number) => string;
    /** Draw on a log scale (frequencies). */
    log?: boolean;
    /** Values at or below this are gaps, such as silence. */
    floor?: number;
    /** Steps to average over for drawing, so a jittery measure reads as a line. */
    smooth?: number;
    height?: number;
    span: Span;
    duration: number;
    position: number;
    loop: [number, number] | null;
    cursor: number | null;
    onseek: (seconds: number) => void;
    onloop: (loop: [number, number]) => void;
    onzoom: (factor: number, anchor: number) => void;
    onpan: (seconds: number) => void;
    onhover: (seconds: number | null) => void;
  } = $props();

  let width = $state(0);
  const scale = (v: number) => (log ? Math.log2(v) : v);
  const usable = (v: number) => Number.isFinite(v) && v > floor;

  /** The values as drawn: averaged over `smooth` steps (on the log scale too), gaps kept. */
  const drawn = $derived(
    lines.map((line) => {
      if (smooth <= 1) return line;
      const half = Math.floor(smooth / 2);
      const values = line.values.map((v, i) => {
        if (!usable(v)) return NaN;
        let sum = 0;
        let n = 0;
        for (let k = Math.max(0, i - half); k <= Math.min(line.values.length - 1, i + half); k++) {
          if (usable(line.values[k])) (sum += scale(line.values[k])), n++;
        }
        return log ? 2 ** (sum / n) : sum / n;
      });
      return { ...line, values };
    }),
  );

  /** Rows of the series inside the visible stretch, with one more on each side. */
  const visible = (line: TimeLine) => {
    const first = Math.max(0, Math.floor(span.start / line.step - 0.5) - 1);
    const last = Math.min(line.values.length - 1, Math.ceil(span.end / line.step - 0.5) + 1);
    return { first, last };
  };

  const domain = $derived.by(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const line of drawn) {
      const { first, last } = visible(line);
      for (let i = first; i <= last; i++) {
        const v = line.values[i];
        if (!usable(v)) continue;
        lo = Math.min(lo, scale(v));
        hi = Math.max(hi, scale(v));
      }
    }
    if (!Number.isFinite(lo)) return { lo: 0, hi: 1 };
    const pad = Math.max((hi - lo) * 0.1, log ? 0.25 : 1);
    return { lo: lo - pad, hi: hi + pad };
  });

  const y = (v: number) => 4 + (1 - (scale(v) - domain.lo) / (domain.hi - domain.lo)) * (height - 8);

  const ticks = $derived.by(() => {
    if (log) return [100, 200, 500, 1000, 2000, 5000, 10000].filter((f) => scale(f) >= domain.lo && scale(f) <= domain.hi);
    const range = domain.hi - domain.lo;
    const step = [1, 2, 5, 10, 20, 50].find((s) => range / s <= 4) ?? 100;
    const out: number[] = [];
    for (let v = Math.ceil(domain.lo / step) * step; v <= domain.hi; v += step) out.push(v);
    return out;
  });

  const paths = $derived(
    drawn.map((line) => {
      const { first, last } = visible(line);
      let d = '';
      let open = false;
      for (let i = first; i <= last; i++) {
        const v = line.values[i];
        if (!usable(v)) {
          open = false;
          continue;
        }
        d += `${open ? 'L' : 'M'}${xOf(span, (i + 0.5) * line.step, width).toFixed(1)},${y(v).toFixed(1)}`;
        open = true;
      }
      return { key: line.key, colour: line.colour, d };
    }),
  );

  function read(seconds: number): string[] {
    const values = drawn
      .map((line) => ({ line, v: line.values[Math.min(line.values.length - 1, Math.max(0, Math.floor(seconds / line.step)))] }))
      .filter(({ line, v }) => seconds <= line.values.length * line.step && usable(v))
      .sort((a, b) => b.v - a.v)
      .map(({ line, v }) => (lines.length > 1 ? `${format(v)} ${line.label}` : format(v)));
    return [...values, formatTime(seconds)];
  }
</script>

<h4 class="small">{title}</h4>
<Plot
  label={`${title}; the arrow keys move the playhead`}
  {span}
  {duration}
  {position}
  {loop}
  {height}
  {read}
  {onseek}
  {onloop}
  {onzoom}
  {onpan}
  {cursor}
  {onhover}
>
  <div bind:clientWidth={width}>
    <svg {width} {height} aria-hidden="true">
      {#each ticks as v (v)}
        <line class="grid" x1="0" x2={width} y1={y(v)} y2={y(v)} />
      {/each}
      {#each paths as p (p.key)}
        <path d={p.d} stroke={p.colour} />
      {/each}
    </svg>
  </div>
  {#each ticks as v (v)}
    <span class="label small soft" style:top={`${y(v)}px`}>{format(v, 0)}</span>
  {/each}
</Plot>

<style>
  h4 {
    margin: 0.4rem 0 0;
    font-weight: 600;
  }

  svg {
    display: block;
    width: 100%;
  }

  path {
    fill: none;
    stroke-width: 2;
    stroke-linejoin: round;
  }

  .grid {
    stroke: var(--line);
    stroke-width: 1;
  }

  .label {
    position: absolute;
    left: 0.25rem;
    padding: 0 0.2rem;
    font-size: 0.7rem;
    line-height: 1.2;
    transform: translateY(-50%);
    background: color-mix(in srgb, var(--card) 80%, transparent);
    pointer-events: none;
  }
</style>
