<script lang="ts">
  // Mix chips: the built-in modes, the user's saved mixes, and Custom when there
  // is an unsaved mix to show or bring back. Below them, what the current mix is
  // and the save, rename and delete actions.
  import { tick } from 'svelte';
  import { MODES } from '../data/modes';
  import { NAME_LENGTH } from '../state/mix';
  import { player } from '../state/player.svelte';

  /** Inline form: naming a new mix, renaming the current saved mix, or confirming a delete. */
  let editing: 'save' | 'rename' | 'delete' | null = $state(null);
  let name = $state('');
  let input: HTMLInputElement | undefined = $state();

  const current = $derived(player.savedMix(player.savedId));
  const base = $derived(player.savedMix(player.base));

  const description = $derived.by(() => {
    if (player.mode) return MODES.find((m) => m.id === player.mode)?.description;
    if (current) return 'Your saved mix.';
    if (base) return `Changed from “${base.name}”, not saved.`;
    return 'Your own mix, not saved.';
  });

  // Whatever the mix changes to, a half-finished form no longer applies.
  $effect(() => {
    void player.mode;
    void player.savedId;
    void player.base;
    editing = null;
  });

  async function start(kind: 'save' | 'rename' | 'delete') {
    editing = kind;
    name = kind === 'rename' ? (current?.name ?? '') : '';
    await tick();
    input?.focus();
    input?.select();
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (editing === 'save') player.saveMix(name);
    else if (editing === 'rename' && current) player.renameSaved(current.id, name);
    editing = null;
  }

  function remove() {
    if (current) player.deleteSaved(current.id);
    editing = null;
  }
</script>

<section class="modes" aria-label="Mix">
  <div class="chips" role="radiogroup" aria-label="Mix">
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
    {#each player.savedMixes as m (m.id)}
      <button
        role="radio"
        aria-checked={player.savedId === m.id}
        class={{ active: player.savedId === m.id }}
        onclick={() => player.applySaved(m.id)}
      >
        {m.name}
      </button>
    {/each}
    {#if player.isCustom || player.custom}
      <button
        role="radio"
        aria-checked={player.isCustom}
        class={{ active: player.isCustom }}
        onclick={() => player.restoreCustom()}
        disabled={player.isCustom}
      >
        Custom
      </button>
    {/if}
  </div>

  {#if editing === 'save' || editing === 'rename'}
    <form onsubmit={submit}>
      <label>
        <span>{editing === 'save' ? 'Name for this mix' : 'New name'}</span>
        <input
          bind:this={input}
          bind:value={name}
          maxlength={NAME_LENGTH}
          placeholder="My mix"
          autocomplete="off"
          onkeydown={(e) => e.key === 'Escape' && (editing = null)}
        />
      </label>
      <div class="actions">
        <button type="submit" class="primary">{editing === 'save' ? 'Save' : 'Rename'}</button>
        <button type="button" onclick={() => (editing = null)}>Cancel</button>
      </div>
    </form>
  {:else if editing === 'delete' && current}
    <div class="row">
      <p>Delete “{current.name}”? The sounds playing now stay as an unsaved mix.</p>
      <div class="actions">
        <button class="primary" onclick={remove}>Delete</button>
        <button onclick={() => (editing = null)}>Cancel</button>
      </div>
    </div>
  {:else}
    <div class="row">
      <p>{description}</p>
      <div class="actions">
        {#if player.isCustom}
          {#if base}
            <button onclick={() => player.updateSaved()}>Save changes</button>
            <button onclick={() => start('save')}>Save as new</button>
          {:else}
            <button onclick={() => start('save')}>Save mix</button>
          {/if}
        {:else if current}
          <button onclick={() => start('rename')}>Rename</button>
          <button onclick={() => start('delete')}>Delete</button>
        {/if}
      </div>
    </div>
  {/if}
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
  .chips button {
    min-height: 2.75rem;
    max-width: 100%;
    padding: 0 1.1rem;
    border: 1px solid var(--border);
    border-radius: 1.4rem;
    background: var(--surface-2);
    color: var(--text-primary);
    font-size: 1rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chips button.active {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .chips button:disabled {
    cursor: default;
  }
  .row,
  form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem 0.75rem;
  }
  p {
    margin: 0;
    font-size: 0.9rem;
    color: var(--text-secondary);
  }
  label {
    display: grid;
    gap: 0.2rem;
    flex: 1 1 12rem;
    font-size: 0.85rem;
    color: var(--text-secondary);
  }
  input {
    min-height: 2.5rem;
    padding: 0 0.6rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    background: var(--surface-1);
    color: var(--text-primary);
    font-size: 1rem;
  }
  form .actions {
    align-self: end;
  }
  .actions {
    display: flex;
    gap: 0.4rem;
  }
  .actions button {
    min-height: 2.5rem;
    padding: 0 0.85rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    background: var(--surface-2);
    color: var(--text-primary);
    font-size: 0.9rem;
  }
  .actions button.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
</style>
