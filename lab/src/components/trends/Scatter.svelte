<script lang="ts">
  import { RATINGS, type LabData } from '../../lib/model';
  import { colours } from '../../lib/theme.svelte';
  import { MEASURES, pairs, pearson, strength, type Measure } from '../../lib/trends';

  /**
   * The listener's ratings against one measure of the version they rated: does the judge, or the
   * agent, hear what they hear? Dots at the same place are spread sideways a little.
   */
  let { data }: { data: LabData } = $props();

  let measure = $state<Measure>('margin');
  const all = $derived(pairs(data, measure));
  const r = $derived(pearson(all.map((p) => p.x), all.map((p) => p.rating)));

  const M = { left: 96, right: 16, top: 10, bottom: 34 };
  const height = 230;
  let width = $state(0);
  const plotW = $derived(Math.max(10, width - M.left - M.right));
  const plotH = height - M.top - M.bottom;

  const domain = $derived.by((): [number, number] => {
    if (measure === 'self') return [0.5, 5.5];
    const xs = all.map((p) => p.x);
    if (!xs.length) return [0, 1];
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
    return [lo - pad, hi + pad];
  });
  const ticks = $derived.by(() => {
    if (measure === 'self') return [1, 2, 3, 4, 5];
    const [lo, hi] = domain;
    const raw = (hi - lo) / 5;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const stepV = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw)!;
    const out: number[] = [];
    for (let v = Math.ceil(lo / stepV) * stepV; v <= hi; v += stepV) out.push(Number(v.toFixed(6)));
    return out;
  });
  const x = (v: number) => M.left + ((v - domain[0]) / (domain[1] - domain[0])) * plotW;
  const y = (rating: number) => M.top + ((5.5 - rating) / 5) * plotH;

  /** Same spot, spread sideways. */
  const dots = $derived.by(() => {
    const seen = new Map<string, number>();
    return all.map((p) => {
      const spot = `${Math.round(x(p.x) / 6)}:${p.rating}`;
      const k = seen.get(spot) ?? 0;
      seen.set(spot, k + 1);
      return { ...p, dx: k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 9 };
    });
  });

  let hover = $state<(typeof dots)[number] | null>(null);
  const c = $derived(colours());
  const name = (id: string) => data.sounds[id]?.name ?? id;
  const fmt = (v: number) => (measure === 'self' ? String(v) : Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2));
</script>

<div class="row">
  <label class="small">
    Your ratings against
    <select bind:value={measure}>
      {#each Object.entries(MEASURES) as [key, m] (key)}<option value={key}>{m.label}</option>{/each}
    </select>
  </label>
  <span class="small soft">{MEASURES[measure].about}</span>
</div>

{#if all.length < 3}
  <p class="small soft">
    {all.length ? `Only ${all.length} of your ratings` : 'None of your ratings'} can be set against this yet; it needs at least three.
    {measure === 'self' ? 'This fills in as you rate versions the agent rated when it made them.' : ''}
  </p>
{:else}
  <p class="small">
    <b>r = {r === null ? '–' : r.toFixed(2)}</b> over {all.length} ratings{r === null ? '' : `: ${strength(r)}`}.
    {#if measure === 'spec' || measure === 'spikes'}Lower is meant to be better, so a negative link is the good kind.{/if}
  </p>
  <div class="chart" bind:clientWidth={width}>
    <svg {width} {height} role="img" aria-label={`Your ratings against ${MEASURES[measure].label}; the table has every pair`}>
      {#each [1, 2, 3, 4, 5] as v (v)}
        <line class="grid" x1={M.left} x2={M.left + plotW} y1={y(v)} y2={y(v)} />
        <text class="axis" x={M.left - 6} y={y(v)} text-anchor="end" dominant-baseline="middle">{v} {RATINGS[v]}</text>
      {/each}
      {#each ticks as v (v)}
        <line class={['grid', { zero: v === 0 && measure === 'margin' }]} x1={x(v)} x2={x(v)} y1={M.top} y2={M.top + plotH} />
        <text class="axis" x={x(v)} y={height - 18} text-anchor="middle">{fmt(v)}</text>
      {/each}
      <text class="axis" x={M.left + plotW} y={height - 2} text-anchor="end">{MEASURES[measure].label}</text>
      {#if measure === 'self'}
        <line class="same" x1={x(1)} y1={y(1)} x2={x(5)} y2={y(5)} />
      {/if}
      {#each dots as d, i (i)}
        <circle cx={x(d.x) + d.dx} cy={y(d.rating)} r={hover === d ? 6 : 4.5} fill={c.series[0]} />
        <circle class="hit" cx={x(d.x) + d.dx} cy={y(d.rating)} r="10" role="presentation" onpointerenter={() => (hover = d)} onpointerleave={() => (hover = null)} />
      {/each}
    </svg>
    {#if hover}
      <div class={['tip', { flip: x(hover.x) > M.left + plotW - 200 }]} style:left={`${x(hover.x) + hover.dx}px`} style:top={`${y(hover.rating) + 10}px`}>
        <div><b>{hover.rating} {RATINGS[hover.rating]}</b> · {MEASURES[measure].label} <b>{fmt(hover.x)}</b></div>
        <div class="soft">{name(hover.id)}, rated in round {hover.n}{hover.version === hover.n ? '' : ` (version from round ${hover.version})`}</div>
      </div>
    {/if}
  </div>
  {#if measure === 'self'}<p class="small soft">The diagonal is where the agent and you agree.</p>{/if}
  <details>
    <summary class="small">As a table</summary>
    <table class="small">
      <thead><tr><th scope="col">Sound</th><th scope="col">Rated in</th><th scope="col">Version</th><th scope="col">Yours</th><th scope="col">{MEASURES[measure].label}</th></tr></thead>
      <tbody>
        {#each all as p, i (i)}
          <tr><th scope="row">{name(p.id)}</th><td>{p.n}</td><td>{p.version}</td><td>{p.rating}</td><td>{fmt(p.x)}</td></tr>
        {/each}
      </tbody>
    </table>
  </details>
{/if}

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 1rem;
    align-items: baseline;
  }

  select {
    font: inherit;
    color: inherit;
    background: var(--page);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 0.15rem 0.3rem;
  }

  .chart {
    position: relative;
  }

  svg {
    display: block;
    overflow: visible;
  }

  .grid {
    stroke: var(--line);
    stroke-width: 1;
  }

  .grid.zero,
  .same {
    stroke: var(--soft);
  }

  .same {
    stroke-dasharray: 4 4;
  }

  .axis {
    fill: var(--soft);
    font-size: 0.7rem;
  }

  circle {
    stroke: var(--card);
    stroke-width: 2;
  }

  .hit {
    fill: transparent;
    stroke: none;
  }

  .tip {
    position: absolute;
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

  table {
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: 0.2rem 0.5rem;
    text-align: right;
    border-bottom: 1px solid var(--line);
  }

  th[scope='row'] {
    text-align: left;
  }
</style>
