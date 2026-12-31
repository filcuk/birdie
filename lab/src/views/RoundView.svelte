<script lang="ts">
  import Question from '../components/Question.svelte';
  import SoundCard from '../components/SoundCard.svelte';
  import { usable } from '../lib/collab';
  import { changeRoundNote, lab } from '../lib/lab.svelte';
  import { ratedIn, roundOf, soundsIn, toReview } from '../lib/model';

  let { n }: { n: number } = $props();

  const data = $derived(lab.data!);
  const round = $derived(roundOf(data, n)!);
  const { changed, unchanged } = $derived(soundsIn(data, n));
  const questions = $derived(data.questions.filter((q) => q.round === n && usable(data, q)));
  /** A fresh review shows every sound, by group in the lab's own order. */
  const everything = $derived(Object.keys(data.sounds).filter((id) => changed.includes(id) || unchanged.includes(id)));
  const groups = $derived([...new Set(everything.map((id) => data.sounds[id].group))].map((name) => ({ name, ids: everything.filter((id) => data.sounds[id].group === name) })));
  const unrated = $derived(round.review ? everything.filter((id) => !ratedIn(data, n, id)) : toReview(data, n));
  const cards = $state<Record<string, HTMLElement>>({});
  let bar = $state<HTMLElement>();

  /** To the next unrated sound below the bar, or from the top again. */
  function next() {
    const edge = (bar?.getBoundingClientRect().bottom ?? 0) + 40;
    const id = unrated.find((id) => cards[id].getBoundingClientRect().top > edge) ?? unrated[0];
    cards[id].focus({ preventScroll: true });
    cards[id].scrollIntoView({ block: 'start' });
  }

  // Filled when opened, so a round stays quick to load.
  let showRest = $state(false);
</script>

<h2>{n === 0 ? '' : `Round ${n}: `}{round.title}</h2>
<p class="small soft">
  {round.date} · {round.commit ? `commit ${round.commit}` : 'not committed yet'} ·
  {n === 0 ? `${changed.length} sounds` : `${changed.length} changed, ${unchanged.length} unchanged`}
</p>
<p>{round.summary}</p>

{#if round.review}
  <div class="progress" bind:this={bar}>
    <span role="status">{everything.length - unrated.length} of {everything.length} rated</span>
    {#if unrated.length}<button type="button" onclick={next}>Next unrated sound</button>{/if}
  </div>
  {#each groups as g (g.name)}
    <h3 class="asks">{g.name}</h3>
    {#each g.ids as id (id)}
      <div class="stop" tabindex="-1" bind:this={cards[id]}><SoundCard {n} {id} /></div>
    {/each}
  {/each}
  {@render asked()}
{:else}
  {#if unrated.length}
    <div class="progress" bind:this={bar}>
      <span role="status" class="warn">{unrated.length} of {changed.length} to rate</span>
      <button type="button" onclick={next}>Next unrated sound</button>
    </div>
  {/if}
  {@render asked()}
  {#each changed as id (id)}
    <div class="stop" tabindex="-1" bind:this={cards[id]}><SoundCard {n} {id} /></div>
  {/each}
{/if}

<section class="card">
  <label>
    <h3>Notes on the whole round</h3>
    <textarea value={data.feedback[n]?.note ?? ''} oninput={(e) => changeRoundNote(n, e.currentTarget.value)}></textarea>
  </label>
</section>

{#if unchanged.length && !round.review}
  <details bind:open={showRest}>
    <summary>Unchanged sounds ({unchanged.length})</summary>
    {#if showRest}
      {#each unchanged as id (id)}
        <SoundCard {n} {id} />
      {/each}
    {/if}
  </details>
{/if}

{#snippet asked()}
  {#if questions.length}
    <h3 class="asks">The agent asks</h3>
    {#each questions as q (q.id)}
      <Question {q} />
    {/each}
  {/if}
{/snippet}

<style>
  .progress {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 1rem;
    padding: 0.4rem 0;
    background: var(--page);
    border-bottom: 1px solid var(--line);
  }

  .stop {
    scroll-margin-top: 3rem;
  }

  .stop:focus {
    outline: none;
  }

  .asks {
    margin-top: 1rem;
  }
</style>
