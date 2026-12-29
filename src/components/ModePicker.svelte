<script lang="ts">
  // Mode chips: Forest, Pond, … and Custom when there is a custom mix to show or bring back.
  import { MODES } from '../data/modes';
  import { player } from '../state/player.svelte';

  const description = $derived(
    player.mode ? MODES.find((m) => m.id === player.mode)?.description : 'Your own mix.',
  );
</script>

<section class="modes" aria-label="Mode">
  <div class="chips" role="radiogroup" aria-label="Mode">
    {#each MODES as m (m.id)}
      <button
        role="radio"
        aria-checked={player.mode === m.id}
        class={{ active: player.mode === m.id }}
        onclick={() => player.applyMode(m.id)}
      >
        {m.name}
      </button>
    {/each}
    {#if player.mode === null || player.custom}
      <button
        role="radio"
        aria-checked={player.mode === null}
        class={{ active: player.mode === null }}
        onclick={() => player.restoreCustom()}
        disabled={player.mode === null}
      >
        Custom
      </button>
    {/if}
  </div>
  <p>{description}</p>
</section>

<style>
  .modes {
    display: grid;
    gap: 0.35rem;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  button {
    min-height: 2.75rem;
    padding: 0 1.1rem;
    border: 1px solid var(--border);
    border-radius: 1.4rem;
    background: var(--surface-2);
    color: var(--text-primary);
    font-size: 1rem;
  }
  button.active {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  button:disabled {
    cursor: default;
  }
  p {
    margin: 0;
    font-size: 0.9rem;
    color: var(--text-secondary);
  }
</style>
