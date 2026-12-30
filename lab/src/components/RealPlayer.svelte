<script lang="ts">
  import { lab } from '../lib/lab.svelte';
  import { sourceLabel, sourceUrl } from '../lib/model';
  import { href } from '../lib/route';

  /** A real recording of the same kind to hold a sound against, where this computer has any. */
  let { id, version }: { id: string; version: number } = $props();

  const kind = $derived(lab.data!.sounds[id].reference);
  const files = $derived((kind && lab.data!.references[kind]) || []);
  let turn = $state(0);
  // Sounds measured against the same kind start with different recordings.
  const first = $derived([...id].reduce((sum, c) => sum + c.charCodeAt(0), 0));
  const source = $derived(files.length ? { kind: kind!, file: files[(first + turn) % files.length] } : null);
</script>

{#if source}
  <div>
    <div class="small soft label">
      <span>{sourceLabel(source)}</span>
      {#if files.length > 1}<button type="button" onclick={() => turn++}>Another one</button>{/if}
    </div>
    <audio controls preload="none" src={sourceUrl(source, id)} aria-label={`${lab.data!.sounds[id].name}, real recording`}></audio>
    <a class="small" href={href({ page: 'view', id, sources: [{ round: version }, source] })}>Compare the two, matched in loudness</a>
  </div>
{/if}

<style>
  .label {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 0.75rem;
  }

  button {
    padding: 0;
  }
</style>
