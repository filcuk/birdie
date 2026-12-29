<script lang="ts">
  // Catalogue of groups to add, by category. A group can be added more than once.
  import { CATEGORIES, GROUPS, type Group } from '../data/catalogue';
  import { player } from '../state/player.svelte';

  let { open = $bindable(false) }: { open?: boolean } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });

  const count = (id: string) => player.groups.filter((g) => g.group === id).length;
  const playable = (g: Group) => g.voices.some((v) => player.canPlay(v.id));

  function add(id: string) {
    player.add(id);
    open = false;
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
      <div class="groups">
        {#each GROUPS.filter((g) => g.category === c.id) as g (g.id)}
          <button class="group" onclick={() => add(g.id)}>
            <span>{g.name}</span>
            <small>{g.voices.map((v) => v.name).join(', ')}</small>
            {#if count(g.id)}
              <em>In mix{count(g.id) > 1 ? ` ×${count(g.id)}` : ''}</em>
            {:else if !playable(g)}
              <em>Not yet</em>
            {/if}
          </button>
        {/each}
      </div>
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
  .swatch {
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 0.2rem;
  }
  .groups {
    display: grid;
    gap: 0.4rem;
  }
  .group {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 0 0.5rem;
    min-height: 3rem;
    padding: 0.5rem 0.9rem;
    border: 1px solid var(--border);
    border-radius: 0.75rem;
    background: var(--surface-2);
    color: var(--text-primary);
    text-align: left;
  }
  .group span {
    font-weight: 600;
  }
  small {
    grid-column: 1;
    font-size: 0.8rem;
    color: var(--text-secondary);
  }
  em {
    grid-column: 2;
    grid-row: 1 / 3;
    font-style: normal;
    font-size: 0.75rem;
    color: var(--text-secondary);
  }
</style>
