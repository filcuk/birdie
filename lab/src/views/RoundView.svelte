<script lang="ts">
  import Question from '../components/Question.svelte';
  import SoundCard from '../components/SoundCard.svelte';
  import { usable } from '../lib/collab';
  import { changeRoundNote, lab } from '../lib/lab.svelte';
  import { roundOf, soundsIn } from '../lib/model';

  let { n }: { n: number } = $props();

  const data = $derived(lab.data!);
  const round = $derived(roundOf(data, n)!);
  const { changed, unchanged } = $derived(soundsIn(data, n));
  const questions = $derived(data.questions.filter((q) => q.round === n && usable(data, q)));
  // Filled when opened, so a round stays quick to load.
  let showRest = $state(false);
</script>

<h2>{n === 0 ? '' : `Round ${n}: `}{round.title}</h2>
<p class="small soft">
  {round.date} · {round.commit ? `commit ${round.commit}` : 'not committed yet'} ·
  {n === 0 ? `${changed.length} sounds` : `${changed.length} changed, ${unchanged.length} unchanged`}
</p>
<p>{round.summary}</p>

{#if questions.length}
  <h3 class="asks">The agent asks</h3>
  {#each questions as q (q.id)}
    <Question {q} />
  {/each}
{/if}

{#each changed as id (id)}
  <SoundCard {n} {id} />
{/each}

<section class="card">
  <label>
    <h3>Notes on the whole round</h3>
    <textarea value={data.feedback[n]?.note ?? ''} oninput={(e) => changeRoundNote(n, e.currentTarget.value)}></textarea>
  </label>
</section>

{#if unchanged.length}
  <details bind:open={showRest}>
    <summary>Unchanged sounds ({unchanged.length})</summary>
    {#if showRest}
      {#each unchanged as id (id)}
        <SoundCard {n} {id} />
      {/each}
    {/if}
  </details>
{/if}

<style>
  .asks {
    margin-top: 1rem;
  }
</style>
