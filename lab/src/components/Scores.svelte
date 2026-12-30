<script lang="ts">
  import { lab } from '../lib/lab.svelte';
  import { failedChecks, RATINGS, roundOf } from '../lib/model';

  /** The judge's scores and, for a change, the agent's own view of it. */
  let { n, id, own = false }: { n: number; id: string; own?: boolean } = $props();

  const score = $derived(lab.data!.scores[n]?.[id]);
  const parts = $derived(
    score
      ? [
          `margin ${score.margin}`,
          `closest unwanted: ${score['closest unwanted']}`,
          score.ref !== undefined && `like real recordings ${score.ref}`,
          score.spikes !== undefined && `spikes ${score.spikes}/s`,
        ].filter(Boolean)
      : [],
  );
  const self = $derived(own ? roundOf(lab.data!, n)?.self?.[id] : undefined);
  const failed = $derived(own ? failedChecks(lab.data!, n, id) : []);
</script>

{#if parts.length}
  <p class="small soft">Round {n} scores: {parts.join(' · ')}</p>
{/if}
{#if self || failed.length}
  <p class="small soft">
    Agent's own view of round {n}:
    {#if self}{self.rating} {RATINGS[self.rating] ?? ''}: {self.note}{/if}{#if self && failed.length} · {/if}{#if failed.length}checks off: {failed.join(', ')}{/if}
  </p>
{/if}
