<script module lang="ts">
  export interface SpectrumLine {
    key: string;
    label: string;
    colour: string;
    /** Centre frequency of each row, rising. */
    freqs: Float32Array;
    levels: Float32Array;
  }
</script>

<script lang="ts">
  import { formatDb, formatHz, OCTAVES, octaveBands } from '../../lib/dsp';

  /**
   * Long-term spectra on one chart: frequency along in octaves, level up. A legend and labels at
   * the line ends say which is which; hovering reads every line at one frequency; the table has
   * the octave bands.
   */
  let { lines, height = 280 }: { lines: SpectrumLine[]; height?: number } = $props();

  const F_MIN = 20;
  const F_MAX = 20000;
  const M = { left: 52, right: 150, top: 12, bottom: 26 };
  const GRID = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

  let width = $state(0);
  let svg: SVGSVGElement;
  let hover = $state<number | null>(null);

  const plotW = $derived(Math.max(10, width - M.left - M.right));
  const plotH = $derived(height - M.top - M.bottom);
  const x = (f: number) => M.left + (Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN)) * plotW;
  const fAt = (px: number) => F_MIN * (F_MAX / F_MIN) ** Math.min(1, Math.max(0, (px - M.left) / plotW));

  /** Rows inside the chart's frequencies. */
  const inside = (line: SpectrumLine) => Array.from(line.freqs.keys()).filter((r) => line.freqs[r] >= F_MIN && line.freqs[r] <= F_MAX);

  const domain = $derived.by(() => {
    let hi = -Infinity;
    let lo = Infinity;
    for (const line of lines) {
      for (const r of inside(line)) {
        hi = Math.max(hi, line.levels[r]);
        if (line.freqs[r] >= 50 && line.freqs[r] <= 16000) lo = Math.min(lo, line.levels[r]);
      }
    }
    const top = Number.isFinite(hi) ? Math.ceil(hi / 10) * 10 : 0;
    const bottom = Number.isFinite(lo) ? Math.max(top - 100, Math.floor(lo / 10) * 10) : top - 80;
    return { top, bottom: Math.min(bottom, top - 30) };
  });

  const y = (level: number) => M.top + ((domain.top - Math.max(domain.bottom, Math.min(domain.top, level))) / (domain.top - domain.bottom)) * plotH;

  const levelsGrid = $derived.by(() => {
    const step = domain.top - domain.bottom > 60 ? 20 : 10;
    const out: number[] = [];
    for (let v = domain.top; v >= domain.bottom; v -= step) out.push(v);
    return out;
  });

  const paths = $derived(
    lines.map((line) => ({
      ...line,
      d: inside(line)
        .map((r, i) => `${i ? 'L' : 'M'}${x(line.freqs[r]).toFixed(1)},${y(line.levels[r]).toFixed(1)}`)
        .join(''),
    })),
  );

  /** Labels at the line ends, pushed apart so they never overlap. */
  const ends = $derived.by(() => {
    const gap = 15;
    const placed = lines
      .map((line) => {
        const rows = inside(line);
        const last = rows.at(-1);
        return { key: line.key, label: line.label, colour: line.colour, at: last === undefined ? M.top : y(line.levels[last]), lineY: last === undefined ? M.top : y(line.levels[last]), lineX: last === undefined ? M.left : x(line.freqs[last]) };
      })
      .sort((a, b) => a.at - b.at);
    for (let i = 1; i < placed.length; i++) placed[i].at = Math.max(placed[i].at, placed[i - 1].at + gap);
    const overflow = (placed.at(-1)?.at ?? 0) - (M.top + plotH);
    if (overflow > 0) for (const p of placed) p.at -= overflow;
    for (let i = placed.length - 2; i >= 0; i--) placed[i].at = Math.min(placed[i].at, placed[i + 1].at - gap);
    return placed;
  });

  function nearest(line: SpectrumLine, f: number) {
    let lo = 0;
    let hi = line.freqs.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (line.freqs[mid] < f) lo = mid;
      else hi = mid;
    }
    return Math.abs(line.freqs[lo] - f) < Math.abs(line.freqs[hi] - f) ? lo : hi;
  }

  const readings = $derived(
    hover === null
      ? []
      : lines
          .filter((line) => hover! <= line.freqs[line.freqs.length - 1])
          .map((line) => ({ ...line, level: line.levels[nearest(line, hover!)] }))
          .sort((a, b) => b.level - a.level),
  );

  function move(e: PointerEvent) {
    const r = svg.getBoundingClientRect();
    const px = e.clientX - r.left;
    hover = px >= M.left && px <= M.left + plotW ? fAt(px) : null;
  }

  const table = $derived(lines.map((line) => ({ ...line, bands: octaveBands(line.levels, line.freqs) })));
</script>

{#if lines.length > 1}
  <ul class="legend small">
    {#each lines as line (line.key)}
      <li><span class="swatch" style:background={line.colour}></span>{line.label}</li>
    {/each}
  </ul>
{/if}

<div class="chart" bind:clientWidth={width}>
  <svg bind:this={svg} {width} {height} role="img" aria-label="Average spectrum of each sound; the table below has the same in octave bands" onpointermove={move} onpointerleave={() => (hover = null)}>
    {#each levelsGrid as v (v)}
      <line class="grid" x1={M.left} x2={M.left + plotW} y1={y(v)} y2={y(v)} />
      <text class="axis" x={M.left - 6} y={y(v)} text-anchor="end" dominant-baseline="middle">{formatDb(v, 0)}</text>
    {/each}
    {#each GRID as f (f)}
      <line class="grid" x1={x(f)} x2={x(f)} y1={M.top} y2={M.top + plotH} />
      <text class="axis" x={x(f)} y={height - 8} text-anchor={f === F_MIN ? 'start' : f === F_MAX ? 'end' : 'middle'}>{formatHz(f)}</text>
    {/each}
    {#each paths as line (line.key)}
      <path d={line.d} stroke={line.colour} />
    {/each}
    {#each ends as end (end.key)}
      <line class="leader" x1={end.lineX + 3} y1={end.lineY} x2={M.left + plotW + 10} y2={end.at} stroke={end.colour} />
      <text class="end" x={M.left + plotW + 14} y={end.at} dominant-baseline="middle">{end.label}</text>
    {/each}
    {#if hover !== null}
      <line class="cross" x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + plotH} />
      {#each readings as r (r.key)}
        <circle cx={x(hover)} cy={y(r.level)} r="4" fill={r.colour} />
      {/each}
    {/if}
  </svg>
  {#if hover !== null && readings.length}
    <div class={['tip', { flip: x(hover) > M.left + plotW - 200 }]} style:left={`${x(hover)}px`}>
      {#each readings as r (r.key)}
        <div><span class="swatch" style:background={r.colour}></span><b>{formatDb(r.level)}</b> {r.label}</div>
      {/each}
      <div class="soft">at {formatHz(hover)}</div>
    </div>
  {/if}
</div>

<details>
  <summary class="small">As a table, by octave band</summary>
  <div class="scroll">
    <table class="small">
      <thead>
        <tr>
          <th scope="col">Sound</th>
          {#each OCTAVES as f (f)}<th scope="col">{formatHz(f)}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each table as row (row.key)}
          <tr>
            <th scope="row">{row.label}</th>
            {#each row.bands as level, i (i)}<td>{level === null ? '–' : formatDb(level)}</td>{/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</details>

<style>
  .chart {
    position: relative;
  }

  svg {
    display: block;
    overflow: visible;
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

  .axis {
    fill: var(--soft);
    font-size: 0.7rem;
  }

  .end {
    fill: var(--text);
    font-size: 0.75rem;
  }

  .leader {
    stroke-width: 1.5;
  }

  .cross {
    stroke: var(--soft);
    stroke-width: 1;
  }

  circle {
    stroke: var(--card);
    stroke-width: 2;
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
    top: 0.5rem;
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

  .scroll {
    overflow-x: auto;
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
    white-space: nowrap;
  }

  th[scope='row'] {
    text-align: left;
  }
</style>
