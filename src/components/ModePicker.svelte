<script lang="ts">
  // Mix chips in one row that scrolls sideways: the built-in modes, the user's saved
  // mixes, Custom when there is an unsaved mix to show or bring back, and New for a
  // blank mix. The selected saved or unsaved mix shows a pen; pressing it again
  // opens its actions (save, rename, delete) in a dialog. Below the chips, what the
  // current mix is.
  import Download from '@lucide/svelte/icons/download';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash from '@lucide/svelte/icons/trash';
  import Upload from '@lucide/svelte/icons/upload';
  import CloseButton from './CloseButton.svelte';
  import { tick } from 'svelte';
  import { MODES } from '../data/modes';
  import { mixCategories, modeGroups, NAME_LENGTH } from '../state/mix';
  import { player } from '../state/player.svelte';
  import { closeOnBackground } from './dialog';
  import { downloadBlob } from './download';
  import { packText, unpackText } from '../state/packed-file';

  /** What the dialog is doing: saving the unsaved mix, editing the saved one, or confirming a delete. */
  let editing: 'save' | 'edit' | 'delete' | null = $state(null);
  let name = $state('');
  let dialog: HTMLDialogElement;
  let input: HTMLInputElement | undefined = $state();
  let chips: HTMLDivElement;
  let fileInput: HTMLInputElement;

  const current = $derived(player.savedMix(player.savedId));
  const base = $derived(player.savedMix(player.base));
  const blank = $derived(player.isBlank);
  /** An unsaved mix with something in it is selected. */
  const custom = $derived(player.isCustom && !blank);

  const modeShares = new Map(MODES.map((m) => [m.id, mixCategories(modeGroups(m))]));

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

  async function exportMix() {
    const { name, text } = player.exportMix();
    try {
      downloadBlob(await packText(text), name);
    } catch {
      player.error = 'Could not save the mix.';
    }
  }

  async function importMix(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    editing = null;
    const text = await unpackText(file);
    if (text === null || !player.importMix(text)) player.error = `“${file.name}” is not a Birdie mix.`;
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
        <span class="title"><span class="label">{m.name}</span></span>
        {@render shares(modeShares.get(m.id) ?? [])}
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
        <span class="title">
          <span class="label">{m.name}</span>
          {#if selected}<Pencil class="pen" /><span class="visually-hidden">, edit</span>{/if}
        </span>
        {@render shares(mixCategories(selected ? player.groups : m.groups))}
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
        <span class="title">
          <span class="label">Custom</span>
          {#if custom}<Pencil class="pen" /><span class="visually-hidden">, save</span>{/if}
        </span>
        {@render shares(mixCategories(custom ? player.groups : (player.custom?.groups ?? [])))}
      </button>
    {/if}
    <button
      role="radio"
      aria-checked={blank}
      class={['new', { active: blank }]}
      title="Start a blank mix"
      onclick={() => player.newMix()}
    >
      <span class="title"><Plus />New</span>
    </button>
  </div>
  <p>{description}</p>
</section>

<!-- What the mix is made of, like the language bar of a code repository: a segment per
     category, as wide as its share. Seen, not read: the chip's name says which mix it is. -->
{#snippet shares(list: { category: string; share: number }[])}
  {#if list.length}
    <span class="shares" aria-hidden="true">
      {#each list as { category, share } (category)}
        <span style:flex-grow={share} style:background="var(--cat-{category})"></span>
      {/each}
    </span>
  {/if}
{/snippet}

<dialog bind:this={dialog} {@attach closeOnBackground} onclose={() => (editing = null)} aria-labelledby="mix-dialog-title">
  {#if editing}
    <!-- Title in the middle, like Credits; the close button stands in for Cancel. -->
    <header>
      <h2 id="mix-dialog-title">
        {editing === 'delete' && current ? `Delete “${current.name}”?` : editing === 'save' ? 'Save this mix' : 'Edit saved mix'}
      </h2>
      <CloseButton onclick={() => (editing = null)} />
    </header>

    {#if editing === 'delete' && current}
      <p class="note">The sounds playing now stay as an unsaved mix.</p>
      <div class="row end">
        <button onclick={() => (editing = 'edit')}>Keep it</button>
        <button class="destroy" onclick={remove}>Delete</button>
      </div>
    {:else}
      {#if editing === 'save' && base}
        <button class="primary wide" onclick={saveChanges}>Save changes to “{base.name}”</button>
        <p class="or"><span>or save as a new mix</span></p>
      {/if}
      <form onsubmit={submit}>
        <label for="mix-name">Name</label>
        <div class="field">
          <input
            id="mix-name"
            bind:this={input}
            bind:value={name}
            maxlength={NAME_LENGTH}
            placeholder="My mix"
            autocomplete="off"
          />
          <button type="submit" class={{ primary: !(editing === 'save' && base) }}>
            {editing === 'edit' ? 'Rename' : base ? 'Save new' : 'Save'}
          </button>
        </div>
      </form>
      <footer class="row">
        <button title="Save this mix as a file to share or keep" onclick={exportMix}><Download />Export</button>
        <button title="Add a mix from a file as a new saved mix" onclick={() => fileInput.click()}><Upload />Import…</button>
        {#if editing === 'edit'}
          <button class="danger" onclick={() => (editing = 'delete')}><Trash />Delete</button>
        {/if}
      </footer>
    {/if}
  {/if}
</dialog>
<!-- Any file can be picked: Android knows no type for .bim and could hide them. Older .json mixes read too. -->
<input bind:this={fileInput} type="file" hidden onchange={importMix} />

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
    flex-direction: column;
    justify-content: center;
    align-items: stretch;
    gap: 0.25rem;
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
  .title {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-width: 0;
  }
  .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .title :global(.pen) {
    width: 0.95rem;
    height: 0.95rem;
  }
  /* A thin bar under the name, its segments parted by a hairline gap. */
  .shares {
    display: flex;
    gap: 2px;
    height: 4px;
    border-radius: 2px;
    overflow: hidden;
  }
  .shares span {
    flex-basis: 0;
    min-width: 3px;
  }
  /* Chosen: ringed in the accent. */
  .chips button.active {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
    font-weight: 600;
  }
  .chips .new:not(.active) {
    border-style: dashed;
    background: transparent;
  }
  .chips .new.active {
    cursor: default;
    --state: 0%;
  }
  p {
    margin: 0;
    font-size: 0.9rem;
    color: var(--text-secondary);
  }
  dialog {
    box-sizing: border-box;
    width: min(26rem, 100vw);
    margin: auto auto 0;
    padding: 0 1.25rem 1.25rem;
    border: none;
    border-radius: 1rem 1rem 0 0;
    background: var(--surface-1);
    color: var(--text-primary);
  }
  dialog[open] {
    display: grid;
    gap: 1rem;
  }
  @media (min-width: 40rem) {
    dialog {
      margin: auto;
      border-radius: 1rem;
    }
  }
  /* Balanced by an empty column the width of the close button, so the title is centred. */
  header {
    display: grid;
    grid-template-columns: 2.5rem 1fr 2.5rem;
    align-items: center;
    padding-top: 0.75rem;
  }
  h2 {
    grid-column: 2;
    margin: 0;
    font-size: 1.15rem;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .note {
    text-align: center;
  }
  form {
    display: grid;
    gap: 0.3rem;
  }
  label {
    font-size: 0.85rem;
    color: var(--text-secondary);
  }
  /* The name and what to do with it, joined into one control. */
  .field {
    display: flex;
    border: 1px solid var(--border);
    border-radius: 0.6rem;
    overflow: hidden;
    background: var(--surface-1);
  }
  .field:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  input {
    flex: 1;
    min-width: 0;
    min-height: 2.75rem;
    padding: 0 0.75rem;
    border: none;
    outline: none;
    background: transparent;
    color: var(--text-primary);
    font-size: 1rem;
  }
  dialog button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-height: 2.75rem;
    padding: 0 1rem;
    border: none;
    border-radius: 0.5rem;
    background: var(--surface-2);
    color: var(--text-primary);
    font-size: 0.95rem;
    white-space: nowrap;
  }
  .field button {
    flex: none;
    border-radius: 0;
    background: var(--surface-3);
    font-weight: 600;
  }
  dialog button.primary {
    background: var(--accent);
    color: var(--on-accent);
    --shade: #000;
    font-weight: 600;
  }
  .wide {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* A rule with words in the middle. */
  .or {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin: -0.25rem 0;
    font-size: 0.8rem;
  }
  .or::before,
  .or::after {
    content: '';
    flex: 1;
    border-top: 1px solid var(--border);
  }
  /* What does not change the name: files on the left, Delete on its own at the right. */
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  footer {
    padding-top: 1rem;
    border-top: 1px solid var(--border);
  }
  .end {
    justify-content: flex-end;
  }
  dialog button.danger {
    margin-left: auto;
    background: transparent;
    color: var(--critical);
  }
  dialog button.destroy {
    background: var(--critical);
    color: #fff;
    --shade: #000;
    font-weight: 600;
  }
</style>
