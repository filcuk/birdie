<script module lang="ts">
  import type { Measures } from '../../lib/critic';
  import type { Score } from '../../lib/model';

  export interface CheckLane {
    key: string;
    label: string;
    colour: string;
    number: number;
    measures: Measures | null;
    score?: Score;
  }
</script>

<script lang="ts">
  import { ABOUT, CHECKS, judge, SLACK, type CheckName } from '../../lib/critic';

  /**
   * The critic's checks for every sound in the stack, beside the real recordings: their 10th to
   * 90th percentile (dark band), the critic's slack round it (light band) and, once measured, each
   * recording as a grey dot. Each sound has its own row, numbered as in the stack.
   */
  let {
    lanes,
    kind,
    ranges,
    from,
    references,
    total,
    measuring,
    onmeasure,
  }: {
    lanes: CheckLane[];
    kind: string | undefined;
    ranges: Partial<Record<CheckName, [number, number]>> | null;
    /** Where the ranges come from. */
    from: 'critic' | 'here' | null;
    references: { file: string; measures: Measures }[];
    /** Real recordings of the kind on this computer. */
    total: number;
    /** How many have been measured so far, while measuring. */
    measuring: number | null;
    onmeasure: () => void;
  } = $props();

  const W = 280;
  const ROW = 14;
  const LEFT = 34;
  const many = $derived(lanes.length > 1);

  const results = $derived(lanes.map((lane) => (lane.measures && ranges ? judge(lane.measures, ranges) : {})));

  function strip(check: CheckName) {
    const range = ranges?.[check];
    const values = [
      ...references.map((r) => r.measures[check]),
      ...lanes.map((l) => l.measures?.[check]),
      ...(range ? [range[0] - SLACK[check], range[1] + SLACK[check]] : []),
    ].filter((v): v is number => v !== undefined && Number.isFinite(v));
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    if (!values.length) [lo, hi] = [0, 1];
    if (hi - lo < 1e-9) [lo, hi] = [lo - 1, hi + 1];
    const pad = (hi - lo) * 0.06;
    const x = (v: number) => LEFT + ((v - lo + pad) / (hi - lo + 2 * pad)) * (W - LEFT - 8);
    return { x, range, rows: 1 + lanes.length };
  }

  const usable = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v);

  /** Everything each row draws, worked out here so the markup only places it. */
  const rows = $derived(
    CHECKS.map((check) => {
      const { x, range, rows: count } = strip(check);
      return {
        check,
        height: count * ROW + 6,
        bands: range && {
          slack: { x: x(range[0] - SLACK[check]), w: x(range[1] + SLACK[check]) - x(range[0] - SLACK[check]) },
          range: { x: x(range[0]), w: Math.max(1, x(range[1]) - x(range[0])) },
        },
        refs: references.filter((r) => usable(r.measures[check])).map((r) => ({ file: r.file, cx: x(r.measures[check]!), title: `${r.file}: ${format(check, r.measures[check]!)}` })),
        dots: lanes.map((lane, i) => ({
          key: lane.key,
          name: many ? String(lane.number) : 'This',
          y: 3 + ROW * (i + 1.5),
          colour: lane.colour,
          cx: usable(lane.measures?.[check]) ? x(lane.measures![check]!) : null,
          title: usable(lane.measures?.[check]) ? `${lane.label}: ${format(check, lane.measures![check]!)}` : '',
        })),
        cells: lanes.map((lane, i) => ({
          key: lane.key,
          pending: !lane.measures,
          skipped: !!lane.measures && lane.measures[check] === undefined,
          text: usable(lane.measures?.[check]) ? format(check, lane.measures![check]!) : '',
          state: results[i][check]?.state ?? null,
        })),
      };
    }),
  );

  function format(check: CheckName, v: number) {
    if (check === 'spikes') return `${v.toFixed(2)} a second`;
    if (check === 'lows' || check === 'ring' || check === 'swing') return `${v.toFixed(1)} dB`.replace('-', '−');
    if (check === 'wobble') return `${v.toFixed(3)} octaves`;
    return v.toFixed(3);
  }

  const STATE = { ok: { icon: '✓', text: 'within' }, high: { icon: '▲', text: 'high' }, low: { icon: '▼', text: 'low' } } as const;
</script>

<p class="small soft">
  {#if kind}
    Measured here the way <code>scripts/critic.py</code> measures, against the <b>{kind}</b> recordings
    {#if from === 'critic'}(the critic's ranges){:else if from === 'here'}(ranges measured here){/if}.
  {:else}
    This sound has no kind of real recording to be measured against.
  {/if}
  A check fails outside the light band.
</p>
{#if kind && total}
  <p class="small">
    {#if measuring !== null}
      Measuring the real recordings, {measuring} of {total}…
    {:else if references.length < total}
      <button onclick={onmeasure}>Measure the {total} real {kind} recordings</button>
      <span class="soft">to see each one{from === 'critic' ? '' : ' and get ranges to judge by'}.</span>
    {:else}
      <span class="soft">Grey dots: the {total} real {kind} recordings.</span>
    {/if}
  </p>
{/if}

<div class="scroll">
  <table class="small">
    <thead>
      <tr>
        <th scope="col">Check</th>
        <th scope="col"><span class="visually-hidden">Real recordings and these sounds</span></th>
        {#each lanes as lane (lane.key)}
          <th scope="col">{#if many}<i class="swatch" style:background={lane.colour}></i>{/if}{many ? `${lane.number} ${lane.label}` : lane.label}</th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each rows as row (row.check)}
        <tr>
          <th scope="row">
            <div>{ABOUT[row.check].name}</div>
            <div class="soft about">{ABOUT[row.check].measures}</div>
          </th>
          <td class="strip">
            <svg width={W} height={row.height} role="img" aria-label={`${ABOUT[row.check].name}: real recordings and these sounds`}>
              {#if row.bands}
                <rect class="slack" x={row.bands.slack.x} width={row.bands.slack.w} y="2" height={row.height - 4} />
                <rect class="range" x={row.bands.range.x} width={row.bands.range.w} y="2" height={row.height - 4} />
              {/if}
              <text class="row" x="0" y={3 + ROW / 2 + 1}>Real</text>
              {#each row.refs as r (r.file)}
                <circle class="ref" cx={r.cx} cy={3 + ROW / 2} r="4"><title>{r.title}</title></circle>
              {/each}
              {#each row.dots as dot (dot.key)}
                <text class="row" x="0" y={dot.y + 1}>{dot.name}</text>
                {#if dot.cx !== null}
                  <circle class="lane" cx={dot.cx} cy={dot.y} r="5" fill={dot.colour}><title>{dot.title}</title></circle>
                {/if}
              {/each}
            </svg>
          </td>
          {#each row.cells as cell (cell.key)}
            <td>
              {#if cell.pending}
                <span class="soft">…</span>
              {:else if cell.skipped}
                <span class="soft" title="Not checked for calls">–</span>
              {:else}
                <div>{cell.text}</div>
                {#if cell.state}
                  <div class={['state', cell.state]}><span aria-hidden="true">{STATE[cell.state].icon}</span> {STATE[cell.state].text}</div>
                {/if}
              {/if}
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

{#each lanes.filter((l) => l.score) as lane (lane.key)}
  <p class="small soft">
    {lane.label}, the judge: margin {lane.score!.margin} (above 0, it sounds more like what it should than like anything unwanted), closest unwanted: {lane.score!['closest unwanted']}{#if lane.score!.ref !== undefined}, like real recordings {lane.score!.ref}{/if}.
  </p>
{/each}

<style>
  .scroll {
    overflow-x: auto;
  }

  table {
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: 0.3rem 0.6rem;
    border-bottom: 1px solid var(--line);
    text-align: left;
    vertical-align: top;
  }

  th[scope='row'] {
    font-weight: 600;
    max-width: 16rem;
  }

  .about {
    font-weight: normal;
    font-size: 0.75rem;
  }

  td.strip {
    padding: 0.2rem 0.4rem;
  }

  svg {
    display: block;
  }

  .slack {
    fill: color-mix(in srgb, var(--text) 7%, transparent);
  }

  .range {
    fill: color-mix(in srgb, var(--text) 17%, transparent);
  }

  .row {
    fill: var(--soft);
    font-size: 0.65rem;
    dominant-baseline: middle;
  }

  .ref {
    fill: var(--soft);
    stroke: var(--card);
    stroke-width: 1.5;
  }

  circle.lane {
    stroke: var(--card);
    stroke-width: 2;
  }

  .swatch {
    display: inline-block;
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 3px;
    margin-right: 0.3rem;
    vertical-align: -0.1rem;
  }

  .state {
    white-space: nowrap;
  }

  .state span {
    font-weight: 700;
  }

  .state.ok span {
    color: #0aac23;
  }

  .state.high span,
  .state.low span {
    color: #f18a59;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
