<script lang="ts">
  import { formatTime } from '../lib/dsp';
  import { lab } from '../lib/lab.svelte';
  import { entryOf, parseSource, RATINGS, sourceLabel } from '../lib/model';
  import { href } from '../lib/route';

  /** What the listener said about a sound in round n, and the notes they pinned then. */
  let { n, id }: { n: number; id: string } = $props();

  const entry = $derived(entryOf(lab.data!, n, id));
  const marks = $derived([entry?.rating && `${entry.rating} ${RATINGS[entry.rating]}`, entry?.done && 'finished'].filter(Boolean).join(', '));
  const pins = $derived(
    (lab.data!.feedback[n]?.pins ?? [])
      .filter((p) => p.sound === id)
      .sort((a, b) => a.at - b.at)
      .flatMap((p) => {
        const source = parseSource(p.source);
        if (!source) return [];
        const when = p.end === undefined ? formatTime(p.at) : `${formatTime(p.at)} to ${formatTime(p.end)}`;
        return [{ ...p, label: `${sourceLabel(source)}, ${when}`, url: href({ page: 'view', id, sources: [source], moment: { at: p.at, end: p.end } }) }];
      }),
  );
</script>

{#if entry}
  <p class="said"><span class="soft">You on round {n}{marks ? ` (${marks})` : ''}:</span> {entry.note ?? ''}</p>
{/if}
{#if pins.length}
  <ul class="said pins">
    {#each pins as p (p.id)}
      <li><a href={p.url}>{p.label}</a>: {p.note}</li>
    {/each}
  </ul>
{/if}

<style>
  .said {
    border-left: 3px solid var(--line);
    padding-left: 0.75rem;
  }

  .pins {
    margin: 0.4rem 0;
    list-style: none;
  }
</style>
