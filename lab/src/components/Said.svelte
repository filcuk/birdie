<script lang="ts">
  import { lab } from '../lib/lab.svelte';
  import { entryOf, RATINGS } from '../lib/model';

  /** What the listener said about a sound in round n. */
  let { n, id }: { n: number; id: string } = $props();

  const entry = $derived(entryOf(lab.data!, n, id));
  const marks = $derived([entry?.rating && `${entry.rating} ${RATINGS[entry.rating]}`, entry?.done && 'finished'].filter(Boolean).join(', '));
</script>

{#if entry}
  <p class="said"><span class="soft">You on round {n}{marks ? ` (${marks})` : ''}:</span> {entry.note ?? ''}</p>
{/if}

<style>
  .said {
    border-left: 3px solid var(--line);
    padding-left: 0.75rem;
  }
</style>
