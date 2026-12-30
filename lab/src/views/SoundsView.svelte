<script lang="ts">
  import RatingGrid from '../components/trends/RatingGrid.svelte';
  import RoundChart from '../components/trends/RoundChart.svelte';
  import Scatter from '../components/trends/Scatter.svelte';
  import { lab } from '../lib/lab.svelte';
  import { colours } from '../lib/theme.svelte';
  import { roundStats, tally } from '../lib/trends';

  /** All sounds at a glance: where each stands, every round's ratings, and how the measures agree with you. */
  const data = $derived(lab.data!);
  const counts = $derived(tally(data));
  const stats = $derived(roundStats(data));
  const rounds = $derived(data.rounds.map((r) => r.n));
  const c = $derived(colours());
  const rescaled = $derived(data.rounds.filter((r) => r.scale).map((r) => r.n));
  let hover = $state<number | null>(null);

  const tiles = $derived([
    { label: 'Finished', value: counts.finished },
    { label: 'Open', value: counts.open },
    { label: 'Waiting for you', value: counts.waiting, attention: counts.waiting > 0 },
    { label: 'Retired', value: counts.retired },
  ]);
  const rated = $derived(stats.filter((s) => s.mean !== null));
  const spread = (ratings: number[]) =>
    [5, 4, 3, 2, 1]
      .map((r) => [r, ratings.filter((x) => x === r).length])
      .filter(([, k]) => k)
      .map(([r, k]) => `${k}× ${r}`)
      .join(', ');
</script>

<h2>All sounds</h2>
<ul class="tiles">
  {#each tiles as t (t.label)}
    <li class="card"><b class={{ warn: t.attention }}>{t.value}</b><span class="small soft">{t.label}</span></li>
  {/each}
</ul>

<section class="card">
  <h3>Every round</h3>
  <RatingGrid {data} />
</section>

<section class="card">
  <h3>Over the rounds</h3>
  <RoundChart
    label="Your average rating"
    {rounds}
    series={[{ key: 'mean', label: 'Average', colour: c.series[0], points: rated.map((s) => ({ n: s.n, value: s.mean! })) }]}
    domain={[1, 5]}
    ticks={[1, 2, 3, 4, 5]}
    format={(v) => v.toFixed(1).replace(/\.0$/, '')}
    bind:hover
  />
  <RoundChart
    label="Sounds standing finished"
    {rounds}
    series={[{ key: 'finished', label: 'Finished', colour: c.series[0], points: stats.map((s) => ({ n: s.n, value: s.finished })) }]}
    domain={[0, Math.max(...stats.map((s) => s.playing))]}
    ticks={[0, 5, 10, 15, 20].filter((v) => v <= Math.max(...stats.map((s) => s.playing)))}
    bind:hover
  />
  <p class="small soft">The average only counts the sounds you rated in that round, so a round of hard cases reads lower.{#if rescaled.length}
      {' '}Ratings mean something stricter from round {rescaled.join(' and again from round ')} on, so averages and the correlations below do not compare across it.{/if}</p>
  <details>
    <summary class="small">As a table</summary>
    <table class="small">
      <thead><tr><th scope="col">Round</th><th scope="col">Rated</th><th scope="col">Average</th><th scope="col">Ratings</th><th scope="col">Finished</th><th scope="col">Playing</th></tr></thead>
      <tbody>
        {#each stats as s (s.n)}
          <tr>
            <th scope="row"><a href={`#round/${s.n}`}>{s.n === 0 ? 'Start' : s.n}</a></th>
            <td>{s.ratings.length}</td>
            <td>{s.mean === null ? '–' : s.mean.toFixed(2)}</td>
            <td class="left">{spread(s.ratings)}</td>
            <td>{s.finished}</td>
            <td>{s.playing}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </details>
</section>

<section class="card">
  <h3>Do the measures hear what you hear?</h3>
  <Scatter {data} />
</section>

<style>
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    gap: 0.6rem;
    list-style: none;
    margin: 0.6rem 0;
    padding: 0;
  }

  .tiles li {
    margin: 0;
    display: flex;
    flex-direction: column;
  }

  .tiles b {
    font-size: 1.8rem;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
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

  th[scope='row'],
  .left {
    text-align: left;
  }
</style>
