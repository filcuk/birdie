<script lang="ts">
  // Mix chips in one row that scrolls sideways: the built-in modes, the user's saved
  // mixes, Custom when there is an unsaved mix to show or bring back, and New for a
  // blank mix. The selected saved or unsaved mix shows a pen; pressing it again
  // opens its actions (save, rename, delete) in a dialog. Below the chips, what the
  // current mix is.
  import { tick } from 'svelte';
  import { MODES } from '../data/modes';
  import { NAME_LENGTH } from '../state/mix';
  import { player } from '../state/player.svelte';

  /** What the dialog is doing: saving the unsaved mix, editing the saved one, or confirming a delete. */
  let editing: 'save' | 'edit' | 'delete' | null = $state(null);
  let name = $state('');
  let dialog: HTMLDialogElement;
  let input: HTMLInputElement | undefined = $state();
  let chips: HTMLDivElement;

  const current = $derived(player.savedMix(player.savedId));
  const base = $derived(player.savedMix(player.base));
  const blank = $derived(player.isBlank);
  /** An unsaved mix with something in it is selected. */
  const custom = $derived(player.isCustom && !blank);

  const description = $derived.by(() => {
    if (player.mode) return MODES.find((m) => m.id === player.mode)?.description;
    if (current) return 'Your saved mix. Press it again to rename or delete it.';
    if (blank) return 'A new mix. Add sounds below.';
    if (base) return `Changed from “${base.name}”, not saved. Press Custom again to save it.`;
    return 'Your own mix, not saved. Press Custom again to save it.';
  });

  // Whatever the mix changes to, a half-finished dialog no longer applies.
  $effect(() => {
    void player.mode;
    void player.savedId;
    void player.base;
    editing = null;
  });

  $effect(() => {
    if (editing && !dialog.open) dialog.showModal();
    if (!editing && dialog.open) dialog.close();
  });

  // Keeps the selected chip in view, without scrolling the page.
  $effect(() => {
    void player.mode;
    void player.savedId;
    void blank;
    void custom;
    tick().then(() => {
      const chip = chips?.querySelector<HTMLElement>('[aria-checked="true"]');
      if (!chip) return;
      const left = chip.offsetLeft - chips.offsetLeft;
      if (left < chips.scrollLeft) chips.scrollLeft = left - 16;
      else if (left + chip.offsetWidth > chips.scrollLeft + chips.clientWidth)
        chips.scrollLeft = left + chip.offsetWidth - chips.clientWidth + 16;
    });
  });

  async function open(kind: 'save' | 'edit') {
    editing = kind;
    name = kind === 'edit' ? (current?.name ?? '') : '';
    await tick();
    input?.focus();
    input?.select();
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (editing === 'save') player.saveMix(name);
    else if (editing === 'edit' && current) player.renameSaved(current.id, name);
    editing = null;
  }

  function remove() {
    if (current) player.deleteSaved(current.id);
    editing = null;
  }

  function saveChanges() {
    player.updateSaved();
    editing = null;
  }
</script>

<section class="modes" aria-label="Mix">
  <div class="chips" role="radiogroup" aria-label="Mix" bind:this={chips}>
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
      {const selected = $derived(player.savedId === m.id)}
      <button
        role="radio"
        aria-checked={selected}
        class={{ active: selected }}
        title={selected ? `Rename or delete “${m.name}”` : m.name}
        onclick={() => (selected ? open('edit') : player.applySaved(m.id))}
      >
        <span class="label">{m.name}</span>
        {#if selected}<span class="pen" aria-hidden="true">✎</span><span class="visually-hidden">, edit</span>{/if}
      </button>
    {/each}
    {#if custom || player.custom}
      <button
        role="radio"
        aria-checked={custom}
        class={{ active: custom }}
        title={custom ? 'Save this mix' : undefined}
        onclick={() => (custom ? open('save') : player.restoreCustom())}
      >
        <span class="label">Custom</span>
        {#if custom}<span class="pen" aria-hidden="true">✎</span><span class="visually-hidden">, save</span>{/if}
      </button>
    {/if}
    <button
      role="radio"
      aria-checked={blank}
      class={['new', { active: blank }]}
      title="Start a blank mix"
      onclick={() => player.newMix()}
    >
      + New
    </button>
  </div>
  <p>{description}</p>
</section>

<dialog bind:this={dialog} onclose={() => (editing = null)} aria-labelledby="mix-dialog-title">
  {#if editing === 'delete' && current}
    <h2 id="mix-dialog-title">Delete “{current.name}”?</h2>
    <p>The sounds playing now stay as an unsaved mix.</p>
    <div class="actions">
      <button class="primary" onclick={remove}>Delete</button>
      <button onclick={() => (editing = 'edit')}>Cancel</button>
    </div>
  {:else if editing}
    <h2 id="mix-dialog-title">{editing === 'save' ? 'Save this mix' : 'Edit saved mix'}</h2>
    {#if editing === 'save' && base}
      <div class="actions">
        <button class="primary" onclick={saveChanges}>Save changes to “{base.name}”</button>
      </div>
      <p>Or keep both:</p>
    {/if}
    <form onsubmit={submit}>
      <label>
        <span>{editing === 'save' ? 'Name for this mix' : 'Name'}</span>
        <input bind:this={input} bind:value={name} maxlength={NAME_LENGTH} placeholder="My mix" autocomplete="off" />
      </label>
      <div class="actions">
        <button type="submit" class={{ primary: !(editing === 'save' && base) }}>
          {editing === 'edit' ? 'Rename' : base ? 'Save as new' : 'Save'}
        </button>
        {#if editing === 'edit'}
          <button type="button" class="danger" onclick={() => (editing = 'delete')}>Delete</button>
        {/if}
        <button type="button" onclick={() => (editing = null)}>Cancel</button>
      </div>
    </form>
  {/if}
</dialog>

<style>
  .modes {
    display: grid;
    gap: 0.35rem;
    min-width: 0;
  }
  /* One row; the rest scrolls sideways, edge to edge on a phone. */
  .chips {
    display: flex;
    gap: 0.5rem;
    margin: 0 -1rem;
    padding: 0 1rem 0.25rem;
    overflow-x: auto;
    scrollbar-width: thin;
    overscroll-behavior-x: contain;
  }
  .chips button {
    flex: none;
    /* Keeps the hidden text for screen readers inside the row, or it widens the page. */
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 2.75rem;
    max-width: 14rem;
    padding: 0 1.1rem;
    border: 1px solid var(--border);
    border-radius: 1.4rem;
    background: var(--surface-2);
    color: var(--text-primary);
    font-size: 1rem;
    white-space: nowrap;
  }
  .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pen {
    flex: none;
    font-size: 0.95rem;
  }
  .chips button.active {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    --shade: #000;
    font-weight: 600;
  }
  .chips .new:not(.active) {
    border-style: dashed;
    background: transparent;
  }
  .chips .new.active {
    cursor: default;
    --state: 0%;
    --press: 1;
  }
  p {
    margin: 0;
    font-size: 0.9rem;
    color: var(--text-secondary);
  }
  dialog {
    box-sizing: border-box;
    width: min(28rem, 100vw);
    margin: auto auto 0;
    padding: 1rem 1rem 1.5rem;
    border: none;
    border-radius: 1rem 1rem 0 0;
    background: var(--surface-1);
    color: var(--text-primary);
  }
  dialog[open] {
    display: grid;
    gap: 0.75rem;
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
  h2 {
    margin: 0;
    font-size: 1.15rem;
    overflow-wrap: anywhere;
  }
  form {
    display: grid;
    gap: 0.75rem;
  }
  label {
    display: grid;
    gap: 0.2rem;
    font-size: 0.85rem;
    color: var(--text-secondary);
  }
  input {
    min-height: 2.75rem;
    padding: 0 0.6rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    background: var(--surface-1);
    color: var(--text-primary);
    font-size: 1rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .actions button {
    min-height: 2.75rem;
    max-width: 100%;
    padding: 0 1rem;
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    background: var(--surface-2);
    color: var(--text-primary);
    font-size: 0.95rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .actions button.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    --shade: #000;
    font-weight: 600;
  }
  .actions button.danger {
    color: #c0392b;
  }
</style>
