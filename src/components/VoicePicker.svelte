<script lang="ts">
  // Catalogue of groups to add, by category. It stays open, so several groups, or
  // the same one several times, can be added in one go.
  import { tick } from 'svelte';
  import { CATEGORIES, GROUPS, type Group } from '../data/catalogue';
  import { player } from '../state/player.svelte';
  import { closeOnBackground } from './dialog';

  let { open = $bindable(false) }: { open?: boolean } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });

  const count = (id: string) => player.groups.filter((g) => g.group === id).length;
  const playable = (g: Group) => g.voices.some((v) => player.canPlay(v.id));

  /** The tile just pressed, lit for a moment so each press is seen to count. */
  let added: string | null = $state(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(timer));

  async function add(id: string) {
    player.add(id);
    added = null;
    await tick();
    added = id;
    clearTimeout(timer);
    timer = setTimeout(() => (added = null), 600);
  }
</script>

<dialog bind:this={dialog} {@attach closeOnBackground} onclose={() => (open = false)} aria-labelledby="picker-title">
  <header>
    <h2 id="picker-title">Add a sound</h2>
    <button class="done" onclick={() => (open = false)}>Done</button>
  </header>
  <div class="categories">
    {#each CATEGORIES as c (c.id)}
      {const groups = GROUPS.filter((g) => g.category === c.id)}
      <section style:--cat="var(--cat-{c.id})" style:--two={Math.min(2, groups.length)} style:--three={Math.min(3, groups.length)}>
        <h3><span class="swatch" aria-hidden="true"></span>{c.name}</h3>
        <div class="groups">
          {#each groups as g (g.id)}
            <button class={['group', { added: added === g.id }]} onclick={() => add(g.id)} title={g.name}>
              <span>{g.name}</span>
              <small>{g.voices.map((v) => v.name).join(', ')}</small>
              {#if count(g.id)}
                <em>In mix{count(g.id) > 1 ? ` ×${count(g.id)}` : ''}</em>
              {:else if !playable(g)}
                <em class="later">Not yet</em>
              {/if}
            </button>
          {/each}
        </div>
      </section>
    {/each}
  </div>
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
  .done {
    min-height: 2.75rem;
    padding: 0 1.1rem;
    border: none;
    border-radius: 0.5rem;
    background: var(--accent);
    color: var(--on-accent);
    --shade: #000;
    font-weight: 600;
  }
  h3 {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.95rem;
    margin: 0.75rem 0 0.4rem;
  }
  .swatch {
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 0.2rem;
    background: var(--cat);
  }
  /* Tiles two across on a phone, three on wider screens. A category is as wide as its
     tiles need, so small ones share a row. */
  .categories {
    --columns: 2;
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    column-gap: 0.4rem;
  }
  section {
    --span: var(--two);
    grid-column: span var(--span);
    min-width: 0;
  }
  .groups {
    display: grid;
    grid-template-columns: repeat(var(--span), minmax(0, 1fr));
    gap: 0.4rem;
  }
  @media (min-width: 30rem) {
    .categories {
      --columns: 3;
    }
    section {
      --span: var(--three);
    }
  }
  /* Every tile the same size: one line of name, two of voices, one for the note. */
  .group {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0.1rem;
    min-width: 0;
    height: 5.6rem;
    overflow: hidden;
    padding: 0.45rem 0.65rem;
    /* Tinted in the category's colour; light enough for the text to stay readable. */
    border: 1px solid color-mix(in srgb, var(--cat) 50%, var(--border));
    border-radius: 0.6rem;
    background: color-mix(in srgb, var(--cat) 12%, var(--surface-1));
    color: var(--text-primary);
    text-align: left;
    /* Its own colours below, in place of the shared film (App.svelte). */
    --state: 0%;
    transition:
      background-color 0.12s ease-out,
      border-color 0.12s ease-out,
      scale 0.12s ease-out;
  }
  /* Not on touch screens, where the last tile tapped would stay lit. */
  @media (hover: hover) {
    .group:hover {
      border-color: var(--cat);
      background: color-mix(in srgb, var(--cat) 22%, var(--surface-1));
    }
  }
  .group:active {
    border-color: var(--cat);
    background: color-mix(in srgb, var(--cat) 32%, var(--surface-1));
  }
  .group span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-weight: 600;
    font-size: 0.95rem;
  }
  .group.added {
    animation: added 0.6s ease-out;
  }
  @keyframes added {
    from {
      background: color-mix(in srgb, var(--cat) 45%, var(--surface-1));
      border-color: var(--cat);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .group {
      transition: none;
    }
    .group.added {
      animation: none;
    }
  }
  small {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-size: 0.75rem;
    line-height: 1.3;
    /* Stronger than usual secondary text, to stay readable on the hover and press tints. */
    color: color-mix(in srgb, var(--text-secondary) 60%, var(--text-primary));
  }
  em {
    margin-top: auto;
    font-style: normal;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--text-primary);
  }
  em.later {
    font-weight: 500;
    color: var(--text-secondary);
  }
</style>
