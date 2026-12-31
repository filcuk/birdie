<script lang="ts">
  import { place } from '../../lib/place.svelte';
  import { href } from '../../lib/route';
  import Stack from './Stack.svelte';

  /** Where the viewer opens inside a card (see `viewsInPlace`). */
  let { owner }: { owner: string } = $props();

  const mine = $derived(place.open?.owner === owner ? place.open : null);
</script>

{#if mine}
  <div class="place" data-viewer tabindex="-1" role="group" aria-label="Waveform and spectrogram">
    <div class="head small">
      <button type="button" onclick={() => place.close()}>Close the viewer</button>
      <a href={href(mine.route)} data-page>Open on its own page</a>
    </div>
    {#key mine.turn}
      <Stack id={mine.route.id} sources={mine.route.sources} moment={mine.route.moment} brief onchange={(sources) => place.change({ page: 'view', id: mine.route.id, sources })} />
    {/key}
  </div>
{/if}

<style>
  .place {
    margin: 0.75rem 0;
    padding-top: 0.5rem;
    border-top: 1px solid var(--line);
  }

  .place:focus {
    outline: none;
  }
</style>
