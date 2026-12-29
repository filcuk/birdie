<script lang="ts">
  // Catalogue of voices to add, grouped by category (and by species for birds).
  import { CATEGORIES, VOICES, type Voice } from '../data/catalogue';
  import { player } from '../state/player.svelte';

  let { open = $bindable(false) }: { open?: boolean } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });

  const added = $derived(new Set(player.channels.map((c) => c.voice)));

  /** Voices of one category, split into sub-groups (species) where they have one. */
  function groups(category: string): [string, Voice[]][] {
    const out = new Map<string, Voice[]>();
    for (const v of VOICES.filter((v) => v.category === category)) {
      const key = v.group ?? '';
      out.set(key, [...(out.get(key) ?? []), v]);
    }
    return [...out];
  }
</script>

<dialog bind:this={dialog} onclose={() => (open = false)} aria-labelledby="picker-title">
  <header>
    <h2 id="picker-title">Add a sound</h2>
    <button class="close" onclick={() => (open = false)} aria-label="Close">×</button>
  </header>
  {#each CATEGORIES as c (c.id)}
    <section>
      <h3><span class="swatch" style="background: var(--cat-{c.id})" aria-hidden="true"></span>{c.name}</h3>
      {#each groups(c.id) as [group, voices] (group)}
        <div class="group">
          {#if group}<h4>{group}</h4>{/if}
          <div class="voices">
            {#each voices as v (v.id)}
              <button class="voice" disabled={added.has(v.id)} onclick={() => player.add(v.id)}>
                <span>{v.name}</span>
                {#if added.has(v.id)}
                  <small>Added</small>
                {:else if !player.canPlay(v.id)}
                  <small>Not yet</small>
                {/if}
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </section>
  {/each}
</dialog>

<style>
  dialog {
    width: min(36rem, 100vw);
    max-height: 90vh;
    margin: auto auto 0;
    padding: 0 1rem 1.5rem;
    border: none;
    border-radius: 1rem 1rem 0 0;
    background: var(--surface-1);
    color: var(--text-primary);
  }
  @media (min-width: 40rem) {
    dialog {
      margin: auto;
      border-radius: 1rem;
    }
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.45);
  }
  header {
    position: sticky;
    top: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 0;
    background: var(--surface-1);
  }
  h2 {
    margin: 0;
    font-size: 1.2rem;
  }
  .close {
    width: 2.75rem;
    height: 2.75rem;
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-size: 1.5rem;
  }
  h3 {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 1rem;
    margin: 1rem 0 0.5rem;
  }
  h4 {
    margin: 0.5rem 0 0.3rem;
    font-size: 0.85rem;
    font-weight: 500;
    color: var(--text-secondary);
  }
  .swatch {
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 0.2rem;
  }
  .voices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .voice {
    display: inline-flex;
    align-items: baseline;
    gap: 0.4rem;
    min-height: 2.75rem;
    padding: 0 0.9rem;
    border: 1px solid var(--border);
    border-radius: 1.4rem;
    background: var(--surface-2);
    color: var(--text-primary);
    font-size: 0.95rem;
  }
  .voice:disabled {
    opacity: 0.5;
  }
  small {
    font-size: 0.75rem;
    color: var(--text-secondary);
  }
</style>
