<script lang="ts">
  import { changeSound, lab } from '../lib/lab.svelte';
  import { entryOf, finished, RATINGS } from '../lib/model';

  /** The listener's rating, notes and finished mark for one sound in round n. */
  let { n, id }: { n: number; id: string } = $props();

  const entry = $derived(entryOf(lab.data!, n, id) ?? {});
  const done = $derived(Boolean(finished(lab.data!, n, id)?.stands));
  const name = $derived(`${n}/${id}`);
</script>

<div>
  <fieldset>
    <legend>Rating</legend>
    {#each Object.entries(RATINGS) as [value, label] (value)}
      <label class="rate">
        <input type="radio" {name} {value} checked={entry.rating === Number(value)} onchange={() => changeSound(n, id, { rating: Number(value) })} />
        <span>{value} {label}</span>
      </label>
    {/each}
    <button type="button" onclick={() => changeSound(n, id, { rating: undefined })}>Clear</button>
  </fieldset>
  <label>
    Your notes
    <textarea value={entry.note ?? ''} oninput={(e) => changeSound(n, id, { note: e.currentTarget.value })}></textarea>
  </label>
  <label class="done">
    <input type="checkbox" checked={done} onchange={(e) => changeSound(n, id, { done: e.currentTarget.checked })} />
    Finished: do not change this sound any more
  </label>
</div>

<style>
  fieldset {
    border: 0;
    padding: 0;
    margin: 0.5rem 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }

  legend {
    float: left;
    margin-right: 0.5rem;
  }

  .rate {
    position: relative;
  }

  .rate input {
    position: absolute;
    inset: 0;
    opacity: 0;
    margin: 0;
    cursor: pointer;
  }

  .rate span {
    display: block;
    padding: 0.3rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: 6px;
  }

  .rate input:checked + span {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }

  .done {
    display: inline-flex;
    gap: 0.5rem;
    align-items: center;
    margin-top: 0.5rem;
  }
</style>
