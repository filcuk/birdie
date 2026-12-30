<script lang="ts">
  import Player from '../components/Player.svelte';
  import Said from '../components/Said.svelte';
  import Scores from '../components/Scores.svelte';
  import SoundTrends from '../components/trends/SoundTrends.svelte';
  import { lab } from '../lib/lab.svelte';
  import { entryOf, hasAudio, stateOf, versionsOf } from '../lib/model';
  import { href } from '../lib/route';

  /** Everything that happened to one sound, newest first. */
  let { id }: { id: string } = $props();

  const data = $derived(lab.data!);
  const history = $derived(
    [...data.rounds]
      .reverse()
      .map((round) => ({ round, present: round.n === 0 ? hasAudio(data, 0, id) : Boolean(round.changes[id]) }))
      .filter(({ round, present }) => present || entryOf(data, round.n, id) || data.feedback[round.n]?.pins?.some((p) => p.sound === id)),
  );
  const versions = $derived(versionsOf(data, id));
</script>

<h2>{data.sounds[id].group}: {data.sounds[id].name}</h2>
<p class="soft">{stateOf(data, id).label}</p>
{#if versions.length}
  <p>
    <a href={href({ page: 'view', id, sources: versions.slice(-2).reverse().map((round) => ({ round })) })}>
      {versions.length > 1 ? 'Compare the last two versions' : 'Waveform and spectrogram'}
    </a>{data.sounds[id].reference ? ', and add real recordings there' : ''}
  </p>
{/if}

<section class="card">
  <h3>Over the rounds</h3>
  <SoundTrends {data} {id} />
</section>

{#each history as { round, present } (round.n)}
  <section class="card">
    <h3><a href={`#round/${round.n}`}>{round.n === 0 ? round.title : `Round ${round.n}: ${round.title}`}</a></h3>
    <p>{round.changes[id] ?? (round.n === 0 ? 'First version.' : 'Unchanged in this round.')}</p>
    {#if present}<Player n={round.n} {id} label={`Round ${round.n}`} />{/if}
    <Said n={round.n} {id} />
    {#if present}<Scores n={round.n} {id} own={round.n > 0} />{/if}
  </section>
{/each}
