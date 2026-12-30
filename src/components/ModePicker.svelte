<script lang="ts">
  // Mix chips in one row that scrolls sideways: the built-in modes, the user's saved
  // mixes, Custom when there is an unsaved mix to show or bring back, and New for a
  // blank mix. The selected saved or unsaved mix shows a pen; pressing it again
  // opens its actions (save, rename, delete) in a dialog. Below the chips, what the
  // current mix is.
  import { tick } from 'svelte';
  import { MODES } from '../data/modes';
  import { mixCategories, modeGroups, NAME_LENGTH } from '../state/mix';
  import { player } from '../state/player.svelte';
  import { closeOnBackground } from './dialog';
  import { downloadBlob } from './download';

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

  /**
   * A soft gradient of the categories a mix holds, each centred on its share, for the
   * chip's background. Mixed into transparent, so the hover film still shows through.
   */
  function tint(groups: readonly { group: string }[]): string | undefined {
    const cats = mixCategories(groups, 3);
    if (!cats.length) return undefined;
    let at = 0;
    const stops = cats.map(({ category, share }) => {
      const mid = (at + share / 2) * 100;
      at += share;
      return `color-mix(in srgb, var(--cat-${category}) var(--strength), transparent) ${mid.toFixed(0)}%`;
    });
    return `linear-gradient(in oklab to right, ${stops.length > 1 ? stops.join(', ') : `${stops[0]}, ${stops[0]}`})`;
  }
  const modeTints = new Map(MODES.map((m) => [m.id, tint(modeGroups(m))]));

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

  function exportMix() {
    const { name, text } = player.exportMix();
    downloadBlob(new Blob([text], { type: 'application/json' }), name);
  }

  async function importMix(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    editing = null;
    if (!player.importMix(await file.text())) player.error = `“${file.name}” is not a Birdie mix.`;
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
        style:--mix-tint={modeTints.get(m.id)}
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
        style:--mix-tint={tint(m.groups)}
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
        style:--mix-tint={tint(custom ? player.groups : (player.custom?.groups ?? []))}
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

<dialog bind:this={dialog} {@attach closeOnBackground} onclose={() => (editing = null)} aria-labelledby="mix-dialog-title">
  {#if editing}
    <!-- Title in the middle, like Credits; the close button stands in for Cancel. -->
    <header>
      <h2 id="mix-dialog-title">
        {editing === 'delete' && current ? `Delete “${current.name}”?` : editing === 'save' ? 'Save this mix' : 'Edit saved mix'}
      </h2>
      <button class="close" onclick={() => (editing = null)} aria-label="Close">×</button>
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
        <button title="Save this mix as a file to share or keep" onclick={exportMix}>Export</button>
        <button title="Add a mix from a file as a new saved mix" onclick={() => fileInput.click()}>Import…</button>
        {#if editing === 'edit'}
          <button class="danger" onclick={() => (editing = 'delete')}>Delete</button>
        {/if}
      </footer>
    {/if}
  {/if}
</dialog>
<input bind:this={fileInput} type="file" accept=".json,application/json" hidden onchange={importMix} />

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
  /* Tinted with the categories in the mix (--mix-tint), on a layer under the text. */
  .chips button {
    --strength: 20%;
    isolation: isolate;
  }
  .chips button::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    background: var(--mix-tint, none);
    pointer-events: none;
  }
  /* Chosen: the same colours, stronger, ringed in the accent. */
  .chips button.active {
    --strength: 32%;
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
    --press: 1;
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
  .close {
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--text-secondary);
    font-size: 1.4rem;
    line-height: 1;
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
  dialog button:not(.close) {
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
