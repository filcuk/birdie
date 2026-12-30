<script module lang="ts">
  export interface RoundSeries {
    key: string;
    label: string;
    colour: string;
    points: { n: number; value: number }[];
  }
</script>

<script lang="ts">
  /**
   * Values over the rounds, evenly spaced: one or two series as lines with dots, a legend and
   * labels at their last points. Charts on one page share the hovered round, so a crosshair runs
   * through all of them; the tip reads every series at that round.
   */
  let {
    label,
    rounds,
    series,
    domain,
    ticks,
    format = (v: number) => String(v),
    hover = $bindable(null),
    marks = [],
    zero = false,
    height = 150,
  }: {
    label: string;
    rounds: number[];
    series: RoundSeries[];
    domain: [number, number];
    ticks: number[];
    format?: (v: number) => string;
    hover?: number | null;
    /** Rounds marked under the axis: a new version. */
    marks?: number[];
    /** Draw the zero line stronger. */
    zero?: boolean;
    height?: number;
  } = $props();

  const M = { left: 48, right: 110, top: 10, bottom: 32 };
  let width = $state(0);
  let svg: SVGSVGElement;
  /** The pointer is over this chart, so its tip shows; the others only show the crosshair. */
  let here = $state(false);

  const plotW = $derived(Math.max(10, width - M.left - M.right));
  const plotH = $derived(height - M.top - M.bottom);
  const step = $derived(rounds.length > 1 ? plotW / (rounds.length - 1) : 0);
  const x = (n: number) => M.left + (rounds.length > 1 ? rounds.indexOf(n) * step : plotW / 2);
  const y = (v: number) => M.top + ((domain[1] - Math.max(domain[0], Math.min(domain[1], v))) / (domain[1] - domain[0])) * plotH;

  const paths = $derived(series.map((s) => ({ ...s, d: s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.n).toFixed(1)},${y(p.value).toFixed(1)}`).join('') })));

  /** End labels, pushed apart. */
  const ends = $derived.by(() => {
    const placed = series
      .filter((s) => s.points.length)
      .map((s) => {
        const last = s.points.at(-1)!;
        return { key: s.key, label: s.label, colour: s.colour, x: x(last.n), y: y(last.value), at: y(last.value) };
      })
      .sort((a, b) => a.at - b.at);
    for (let i = 1; i < placed.length; i++) placed[i].at = Math.max(placed[i].at, placed[i - 1].at + 15);
    return placed;
  });

  const readings = $derived(
    hover === null
      ? []
      : series.flatMap((s) => {
          const p = s.points.find((q) => q.n === hover);
          return p ? [{ ...s, value: p.value }] : [];
        }),
  );

  function move(e: PointerEvent) {
    here = true;
    const px = e.clientX - svg.getBoundingClientRect().left;
    if (px < M.left - step / 2 || px > M.left + plotW + step / 2) return (hover = null);
    const i = rounds.length > 1 ? Math.round((px - M.left) / step) : 0;
    hover = rounds[Math.max(0, Math.min(rounds.length - 1, i))];
  }

  const roundName = (n: number) => (n === 0 ? 'Start' : `Round ${n}`);
</script>

<div class="chart" bind:clientWidth={width}>
  <h4 class="small">{label}</h4>
  {#if series.length > 1}
    <ul class="legend small">
      {#each series as s (s.key)}<li><span class="swatch" style:background={s.colour}></span>{s.label}</li>{/each}
    </ul>
  {/if}
  <svg bind:this={svg} {width} {height} role="img" aria-label={`${label} by round; the table has the same values`} onpointermove={move} onpointerleave={() => ((hover = null), (here = false))}>
    {#each ticks as v (v)}
      <line class={['grid', { zero: zero && v === 0 }]} x1={M.left} x2={M.left + plotW} y1={y(v)} y2={y(v)} />
      <text class="axis" x={M.left - 6} y={y(v)} text-anchor="end" dominant-baseline="middle">{format(v)}</text>
    {/each}
    {#each rounds as n (n)}
      <text class="axis" x={x(n)} y={M.top + plotH + 15} text-anchor="middle">{n === 0 ? 'Start' : n}</text>
      {#if marks.includes(n)}<path class="mark" d={`M${x(n) - 4},${height - 1}l4,-7l4,7z`} />{/if}
    {/each}
    {#if hover !== null}
      <line class="cross" x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + plotH} />
    {/if}
    {#each paths as s (s.key)}
      <path class="line" d={s.d} stroke={s.colour} />
      {#each s.points as p (p.n)}
        <circle cx={x(p.n)} cy={y(p.value)} r={p.n === hover ? 5 : 4} fill={s.colour} />
      {/each}
    {/each}
    {#if series.length > 1}
      {#each ends as end (end.key)}
        <text class="end" x={M.left + plotW + 12} y={end.at} dominant-baseline="middle">{end.label}</text>
      {/each}
    {/if}
  </svg>
  {#if hover !== null && here}
    <div class={['tip', { flip: x(hover) > M.left + plotW - 160 }]} style:left={`${x(hover)}px`}>
      <div class="soft">{roundName(hover)}</div>
      {#each readings as r (r.key)}
        <div><span class="swatch" style:background={r.colour}></span><b>{format(r.value)}</b> {r.label}</div>
      {:else}
        <div class="soft">Nothing this round</div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .chart {
    position: relative;
    margin: 0.6rem 0;
  }

  h4 {
    margin: 0;
    font-weight: 600;
  }

  svg {
    display: block;
    overflow: visible;
  }

  .line {
    fill: none;
    stroke-width: 2;
    stroke-linejoin: round;
  }

  circle {
    stroke: var(--card);
    stroke-width: 2;
  }

  .grid {
    stroke: var(--line);
    stroke-width: 1;
  }

  .grid.zero {
    stroke: var(--soft);
  }

  .axis {
    fill: var(--soft);
    font-size: 0.7rem;
  }

  .mark {
    fill: var(--text);
  }

  .end {
    fill: var(--text);
    font-size: 0.75rem;
  }

  .cross {
    stroke: var(--soft);
    stroke-width: 1;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 1rem;
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .swatch {
    display: inline-block;
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 3px;
    margin-right: 0.35rem;
    vertical-align: -0.1rem;
  }

  .tip {
    position: absolute;
    top: 1.2rem;
    margin-left: 0.6rem;
    padding: 0.3rem 0.5rem;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 6px;
    font-size: 0.8rem;
    line-height: 1.4;
    white-space: nowrap;
    pointer-events: none;
    font-variant-numeric: tabular-nums;
  }

  .tip.flip {
    transform: translateX(-100%);
    margin-left: -0.6rem;
  }
</style>
