<script lang="ts">
  import { RATINGS, type LabData } from '../../lib/model';
  import { colours } from '../../lib/theme.svelte';
  import { snippet, timelineOf, type Moment } from '../../lib/trends';
  import RoundChart, { type RoundSeries } from './RoundChart.svelte';

  /**
   * One sound over the rounds, as small multiples on the same rounds: the ratings (yours and the
   * agent's), then the judge's scores of each new version. Hovering one round shows it in all,
   * and the panel under them says what happened then.
   */
  let { data, id }: { data: LabData; id: string } = $props();

  const moments = $derived(timelineOf(data, id));
  const rounds = $derived(data.rounds.map((r) => r.n));
  const marks = $derived(moments.filter((m) => m.changed).map((m) => m.n));
  const c = $derived(colours());
  let hover = $state<number | null>(null);

  const points = (pick: (m: Moment) => number | undefined, only = moments) =>
    only.flatMap((m) => {
      const value = pick(m);
      return typeof value === 'number' && Number.isFinite(value) ? [{ n: m.n, value }] : [];
    });
  const made = $derived(moments.filter((m) => m.changed));

  const ratings = $derived<RoundSeries[]>([
    { key: 'you', label: 'You', colour: c.series[0], points: points((m) => m.said?.rating) },
    { key: 'agent', label: made.some((m) => m.self) ? 'Agent' : 'Agent (no ratings yet)', colour: c.series[1], points: points((m) => m.self?.rating, made) },
  ]);

  function nice(values: number[], fallback: [number, number]) {
    if (!values.length) return { domain: fallback, ticks: fallback };
    let lo = Math.min(...values, fallback[0]);
    let hi = Math.max(...values, fallback[1]);
    const raw = (hi - lo) / 4 || 0.1;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw)!;
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    const ticks: number[] = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(6)));
    return { domain: [lo, hi] as [number, number], ticks };
  }

  const judge = $derived(
    [
      { key: 'margin', short: 'Margin', label: "Judge's margin: above zero, closer to its description than to anything unwanted", pick: (m: Moment) => m.score?.margin, fallback: [-0.1, 0.1] as [number, number], zero: true, digits: 2 },
      { key: 'ref', short: 'Like real', label: 'Like real recordings: 1 is as close as they are to each other', pick: (m: Moment) => m.score?.ref, fallback: [0, 1] as [number, number], zero: false, digits: 2 },
      { key: 'spec', short: 'Distance, dB', label: 'Spectrum distance from real recordings, dB: lower is closer', pick: (m: Moment) => m.score?.spec, fallback: [0, 5] as [number, number], zero: false, digits: 1 },
    ]
      .map((j) => {
        const pts = points(j.pick, made);
        return { ...j, pts, ...nice(pts.map((p) => p.value), j.fallback) };
      })
      .filter((j) => j.pts.length),
  );

  const shown = $derived(moments.find((m) => m.n === (hover ?? rounds.at(-1))) ?? moments.at(-1)!);
  const roundName = (n: number) => (n === 0 ? 'Start' : `Round ${n}`);
</script>

<RoundChart label="Ratings" {rounds} series={ratings} domain={[0.5, 5.5]} ticks={[1, 2, 3, 4, 5]} {marks} bind:hover />
{#each judge as j (j.key)}
  <RoundChart label={j.label} {rounds} series={[{ key: j.key, label: j.short, colour: c.series[0], points: j.pts }]} domain={j.domain} ticks={j.ticks} format={(v) => v.toFixed(j.digits)} zero={j.zero} {marks} bind:hover />
{/each}
<p class="small soft">▲ under a round: a new version. The judge scores each version once, when it is made.</p>

<div class="panel small" aria-live="polite">
  <b>{roundName(shown.n)}</b>
  {#if shown.version === undefined}
    <span class="soft">· not playing</span>
  {:else}
    <span class="soft">· {shown.changed ? (shown.n === 0 ? 'first version' : 'new version') : `version from ${roundName(shown.version).toLowerCase()}`}{shown.finished ? ', finished' : ''}</span>
    <div>
      You:
      {#if shown.said?.rating}{shown.said.rating} {RATINGS[shown.said.rating]}{:else if shown.said}no rating{:else}nothing said{/if}{shown.said?.note ? `: “${snippet(shown.said.note, 200)}”` : ''}
    </div>
    {#if shown.self}<div>Agent{shown.changed ? '' : ' (when it made this version)'}: {shown.self.rating} {RATINGS[shown.self.rating] ?? ''}: {snippet(shown.self.note, 200)}</div>{/if}
    {#if shown.score}<div>Judge: margin {shown.score.margin.toFixed(2)}, closest unwanted “{shown.score['closest unwanted']}”{shown.score.ref === undefined ? '' : `, like real recordings ${shown.score.ref.toFixed(2)}`}</div>{/if}
    {#if shown.failed.length}<div class="warn">Checks off: {shown.failed.join(', ')}</div>{/if}
  {/if}
</div>

<details>
  <summary class="small">As a table</summary>
  <div class="scroll">
    <table class="small">
      <thead>
        <tr><th scope="col">Round</th><th scope="col">Version</th><th scope="col">You</th><th scope="col">Agent</th><th scope="col">Margin</th><th scope="col">Like real</th><th scope="col">Spectrum, dB</th><th scope="col">Checks off</th></tr>
      </thead>
      <tbody>
        {#each moments as m (m.n)}
          <tr>
            <th scope="row">{roundName(m.n)}</th>
            <td>{m.version === undefined ? '–' : m.changed ? 'new' : m.version}</td>
            <td>{m.said?.rating ?? ''}{m.said?.done ? ' ✓' : ''}</td>
            <td>{m.changed ? (m.self?.rating ?? '') : ''}</td>
            <td>{m.changed && m.score ? m.score.margin.toFixed(2) : ''}</td>
            <td>{m.changed && m.score?.ref !== undefined ? m.score.ref.toFixed(2) : ''}</td>
            <td>{m.changed && m.score?.spec !== undefined ? m.score.spec.toFixed(1) : ''}</td>
            <td class="left">{m.changed ? m.failed.join(', ') : ''}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</details>

<style>
  .panel {
    padding: 0.5rem 0.7rem;
    margin: 0.5rem 0;
    border: 1px solid var(--line);
    border-radius: 6px;
    min-height: 4.5rem;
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

  th[scope='row'],
  .left {
    text-align: left;
  }
</style>
