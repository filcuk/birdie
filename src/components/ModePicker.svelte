<script lang="ts">
  // The mixes, as cassettes in one row that scrolls sideways (it fades out where there
  // is more, with arrows for the mouse): the built-in modes, the user's saved mixes,
  // Custom when there is an unsaved mix to show or bring back, and New for a blank mix.
  // The reels of the chosen one turn with the playhead. Pressing it again turns a
  // built-in mode over to read its back; a saved or unsaved mix opens its actions
  // (save, rename, delete, read the back) in a dialog.
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Download from '@lucide/svelte/icons/download';
  import NotebookText from '@lucide/svelte/icons/notebook-text';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash from '@lucide/svelte/icons/trash';
  import Upload from '@lucide/svelte/icons/upload';
  import CassetteBack from './CassetteBack.svelte';
  import CloseButton from './CloseButton.svelte';
  import LampKey from './LampKey.svelte';
  import { onMount, tick } from 'svelte';
  import { MODES } from '../data/modes';
  import { mixCategories, modeGroups, NAME_LENGTH } from '../state/mix';
  import { player } from '../state/player.svelte';
  import { closeOnBackground } from './dialog';
  import { downloadBlob } from './download';
  import { STILL, windReels } from './reels';
  import { packText, unpackText } from '../state/packed-file';

  /** What the dialog is doing: saving the unsaved mix, editing the saved one, or confirming a delete. */
  let editing: 'save' | 'edit' | 'delete' | null = $state(null);
  let name = $state('');
  let dialog: HTMLDialogElement;
  let input: HTMLInputElement | undefined = $state();
  let chips: HTMLDivElement;
  let fileInput: HTMLInputElement;
  /** Whether there are cassettes out of view on either side. */
  let more = $state({ left: false, right: false });
  /** Kept clear beside the chosen one, so it is not under the fade or an arrow. */
  const CLEAR = 52;

  function measure() {
    const { scrollLeft, clientWidth, scrollWidth } = chips;
    const left = scrollLeft > 4;
    const right = scrollLeft + clientWidth < scrollWidth - 4;
    if (left !== more.left || right !== more.right) more = { left, right };
  }

  /** Moves on by most of what is in view, so one or two stay to go by. */
  function page(direction: 1 | -1) {
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    chips.scrollBy({ left: direction * Math.max(140, chips.clientWidth * 0.7), behavior });
  }

  onMount(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(chips);
    // The reels follow the playhead, also while it is dragged. Written straight to the
    // cassette, as it changes every frame.
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const at = () => player.scrubbing ?? player.engine.now();
    let reels = STILL;
    let head = at();
    let last = performance.now();
    let frame = 0;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      const now = at();
      const next = windReels(reels, now - head, Math.max(0, t - last) / 1000);
      head = now;
      last = t;
      if (next.angle !== reels.angle && !still.matches) {
        chips.querySelector<HTMLElement>('.active')?.style.setProperty('--turn', `${next.angle.toFixed(1)}deg`);
      }
      reels = next;
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  });

  const current = $derived(player.savedMix(player.savedId));
  const base = $derived(player.savedMix(player.base));
  const blank = $derived(player.isBlank);
  /** An unsaved mix with something in it is selected. */
  const custom = $derived(player.isCustom && !blank);

  const modeShares = new Map(MODES.map((m) => [m.id, mixCategories(modeGroups(m))]));

  /** What is written on the back of the chosen cassette. */
  const notes = $derived.by(() => {
    if (player.mode) return MODES.find((m) => m.id === player.mode)?.description ?? '';
    if (current) return 'My own mix.';
    return base ? `Changed from “${base.name}”, not saved yet.` : 'My own mix, not saved yet.';
  });
  /** Whether the chosen cassette is turned over. */
  let turned = $state(false);

  // Whatever the mix changes to, a half-finished dialog no longer applies.
  $effect(() => {
    void player.mode;
    void player.savedId;
    void player.base;
    editing = null;
    turned = false;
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
    void player.savedMixes;
    void player.custom;
    tick().then(() => {
      if (!chips) return;
      measure();
      const chip = chips?.querySelector<HTMLElement>('[aria-checked="true"]');
      if (!chip) return;
      const left = chip.offsetLeft - chips.offsetLeft;
      if (left - CLEAR < chips.scrollLeft) chips.scrollLeft = left - CLEAR;
      else if (left + chip.offsetWidth + CLEAR > chips.scrollLeft + chips.clientWidth)
        chips.scrollLeft = left + chip.offsetWidth - chips.clientWidth + CLEAR;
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

  function turnOver() {
    editing = null;
    turned = true;
  }

  function saveChanges() {
    player.updateSaved();
    editing = null;
  }
</script>

<section class="modes" aria-label="Mix">
  <div class="band">
    <div class={['chips', { left: more.left, right: more.right }]} onscroll={measure} role="radiogroup" aria-label="Mix" bind:this={chips}>
      {#each MODES as m (m.id)}
        <button
          role="radio"
          aria-checked={player.mode === m.id}
          class={{ active: player.mode === m.id }}
          title={player.mode === m.id ? 'Read the back' : m.name}
          onclick={() => (player.mode === m.id ? (turned = true) : player.applyMode(m.id))}
        >
          {@render face(m.name, modeShares.get(m.id) ?? [], player.mode === m.id ? 'read the back' : undefined)}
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
          {@render face(m.name, mixCategories(selected ? player.groups : m.groups), selected ? 'edit' : undefined)}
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
          {@render face('Custom', mixCategories(custom ? player.groups : (player.custom?.groups ?? [])), custom ? 'save' : undefined)}
        </button>
      {/if}
      <button
        role="radio"
        aria-checked={blank}
        class={['new', { active: blank }]}
        title="Start a blank mix"
        onclick={() => player.newMix()}
      >
        {@render face('New', [])}
      </button>
    </div>
    <!-- For the mouse only: fingers swipe, and the keyboard reaches every cassette itself. -->
    <div class="arrows" aria-hidden="true">
      {#if more.left}<span class="arrow"><LampKey small tabindex={-1} title="More mixes" onclick={() => page(-1)}><ChevronLeft /></LampKey></span>{/if}
      {#if more.right}<span class="arrow last"><LampKey small tabindex={-1} title="More mixes" onclick={() => page(1)}><ChevronRight /></LampKey></span>{/if}
    </div>
  </div>
</section>

<CassetteBack bind:open={turned} name={current?.name ?? player.mixName} {notes} />

<!-- A cassette from the front: a paper label with the name, the window with its two reels, and
     along the label's foot what the mix is made of, like the language bar of a code repository:
     a segment per category, as wide as its share. Only the name is read out. `action` is what
     pressing the chosen one does. -->
{#snippet face(name: string, shares: { category: string; share: number }[], action?: string)}
  <span class="paper">
    <span class="title">
      {#if name === 'New' && !shares.length}<Plus />{/if}
      <span class="label">{name}</span>
      {#if action}<span class="visually-hidden">, {action}</span>{/if}
    </span>
    <span class="window" aria-hidden="true"><span class="reel"></span><span class="reel"></span></span>
    <span class="shares" aria-hidden="true">
      {#each shares as { category, share } (category)}
        <span style:flex-grow={share} style:background="var(--cat-{category})"></span>
      {/each}
    </span>
  </span>
  <span class="foot" aria-hidden="true"></span>
  {#if action}
    <span class="mark" aria-hidden="true">{#if action === 'read the back'}<NotebookText />{:else}<Pencil />{/if}</span>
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
        <button title="Turn the cassette over" onclick={turnOver}><NotebookText />Read the back</button>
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
  .band {
    position: relative;
    min-width: 0;
  }
  .chips {
    --edge: color-mix(in srgb, var(--surface-3), #000 28%);
    --top: 0.8;
    --paper: #fffdf5;
    display: flex;
    gap: 0.4rem;
    margin: 0 -1rem;
    padding: 1px 1rem 5px;
    overflow-x: auto;
    scrollbar-width: none;
    overscroll-behavior-x: contain;
    /* Fades out on a side where there is more. */
    --fade: 3.5rem;
    mask-image: linear-gradient(to right, transparent, #000 var(--from, 0px) calc(100% - var(--to, 0px)), transparent);
  }
  .chips.left {
    --from: var(--fade);
  }
  .chips.right {
    --to: var(--fade);
  }
  .arrows {
    display: none;
  }
  @media (hover: hover) and (pointer: fine) {
    .arrows {
      display: contents;
    }
  }
  .arrow {
    /* The key's size (LampKey). */
    --control: 2rem;
    position: absolute;
    top: calc(50% - 1rem);
    left: -0.5rem;
  }
  .arrow.last {
    right: -0.5rem;
    left: auto;
  }
  @media (prefers-color-scheme: dark) {
    .chips {
      --edge: color-mix(in srgb, var(--surface-3), #000 55%);
      --top: 0.12;
      --paper: #45423c;
    }
  }
  /* The cassette's shell, all of one size, with the edge and shadow of the keys (LampKey). */
  .chips button {
    flex: none;
    /* Keeps the hidden text for screen readers inside the row, or it widens the page. */
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 7.9rem;
    height: 4.6rem;
    padding: 5px 6px 0;
    border: 1px solid var(--edge);
    border-radius: 0.4rem;
    background-color: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.85rem;
    line-height: 1.4;
    white-space: nowrap;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 1px 0 var(--edge),
      0 2px 3px rgb(0 0 0 / 0.15);
  }
  .paper {
    flex: 1;
    align-self: stretch;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    border-radius: 3px;
    overflow: hidden;
    background: var(--paper);
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.12);
  }
  .title {
    flex: 1;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.3rem;
    width: 100%;
    padding: 0 0.2rem;
  }
  .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* What pressing the chosen one does, on the shell beside the foot. */
  .mark {
    position: absolute;
    right: 3px;
    bottom: 2px;
    display: grid;
    color: var(--on-accent);
  }
  .mark :global(.lucide-icon) {
    width: 0.85rem;
    height: 0.85rem;
  }
  .window {
    flex: none;
    display: flex;
    justify-content: space-between;
    width: 2.9rem;
    margin-bottom: 0.3rem;
    padding: 2px 3px;
    border-radius: 0.5rem;
    background: #34302c;
    box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.6);
  }
  /* A hub with six teeth. */
  .reel {
    rotate: var(--turn, 0deg);
    width: 0.75rem;
    height: 0.75rem;
    border-radius: 50%;
    background:
      radial-gradient(circle, #34302c 0 28%, transparent 32%),
      repeating-conic-gradient(#34302c 0 18deg, #e9e6dd 18deg 60deg);
    box-shadow: 0 0 0 1px #e9e6dd;
  }
  .shares {
    flex: none;
    align-self: stretch;
    display: flex;
    gap: 1px;
    height: 6px;
  }
  .shares span {
    flex-basis: 0;
    min-width: 3px;
  }
  /* The thicker part where the tape comes out. */
  .foot {
    flex: none;
    width: 68%;
    height: 0.6rem;
    margin-top: 5px;
    clip-path: polygon(6% 0, 94% 0, 100% 100%, 0 100%);
    background: linear-gradient(rgb(0 0 0 / 0.2) 1px, rgb(0 0 0 / 0.1) 1px);
  }
  /* The one in the player: its shell in the accent colour, its reels turning with the playhead (set in the script). */
  .chips button.active {
    --edge: color-mix(in srgb, var(--accent), #000 30%);
    --top: 0.25;
    background-color: var(--accent);
    --shade: #000;
  }
  /* A blank cassette: nothing on its label yet. */
  .new:not(.active) .paper {
    background: color-mix(in srgb, var(--paper) 45%, var(--surface-3));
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
