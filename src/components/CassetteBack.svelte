<script lang="ts">
  // The back of the chosen mix's cassette, turned over in a dialog: a plain shell like the
  // ones in the row, without the window, with a stick-on label, peeling at one corner, on
  // which is written what the mix is like and which sounds are on it. It is always the same
  // size (only scaled down as a whole on a narrow screen), so the writing never moves; what
  // does not fit on the label's lines ends in "…" and is still read out in full.
  //
  // On the user's own mixes the name and the description can be written straight onto the
  // label, no more than fits on it (writing.ts), and every change is kept at once. Writing on an unsaved mix saves it
  // (`onnamed` comes first, so the picker keeps the cassette turned over). Below it are the
  // keys to export, import and delete.
  import Eject from '@lucide/svelte/icons/eject';
  import Trash from '@lucide/svelte/icons/trash';
  import Upload from '@lucide/svelte/icons/upload';
  import { untrack } from 'svelte';
  import { MODES } from '../data/modes';
  import { DESCRIPTION_LENGTH, groupLabels, NAME_LENGTH } from '../state/mix';
  import { packText, unpackText } from '../state/packed-file';
  import { player } from '../state/player.svelte';
  import CloseButton from './CloseButton.svelte';
  import { closeOnBackground } from './dialog';
  import { downloadBlob } from './download';
  import LampKey from './LampKey.svelte';
  import { keepWithin } from './writing';

  let { open = $bindable(false), onnamed }: { open?: boolean; onnamed?: () => void } = $props();

  let dialog: HTMLDialogElement;
  let fileInput: HTMLInputElement | undefined = $state();
  let notesInput: HTMLTextAreaElement | undefined = $state();
  const mode = $derived(player.mode ? MODES.find((m) => m.id === player.mode) : undefined);
  const saved = $derived(player.savedMix(player.savedId));
  const sounds = $derived([...groupLabels(player.groups).values()].join(', '));
  /** What is being written; the saved copy is cleaned and gets a default name. */
  let name = $state('');
  let notes = $state('');
  /** The same before the latest change, to go back to when it does not fit. */
  let before = { name: '', notes: '' };
  /** Delete was pressed once. */
  let confirming = $state(false);

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });

  // Starts from what the mix has each time it is turned over.
  $effect(() => {
    if (!open) return;
    untrack(() => {
      name = saved?.name ?? '';
      notes = saved?.description ?? '';
      before = { name, notes };
      confirming = false;
    });
  });

  function onwrite(e: Event & { currentTarget: HTMLInputElement | HTMLTextAreaElement }) {
    const field = e.currentTarget;
    if (field === notesInput) notes = keepWithin(field, before.notes);
    else name = keepWithin(field, before.name);
    before = { name, notes };
    write();
  }

  function write() {
    if (saved) {
      if (name !== saved.name) player.renameSaved(saved.id, name);
      if (notes !== (saved.description ?? '')) player.describeSaved(saved.id, notes);
    } else if (name.trim() || notes.trim()) {
      onnamed?.();
      player.saveMix(name, notes);
    }
  }

  /** One paragraph: Enter moves on instead of starting a line. */
  function onEnter(e: KeyboardEvent, next?: HTMLElement) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (next) next.focus();
    else (e.currentTarget as HTMLElement).blur();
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
    const text = await unpackText(file);
    if (text === null || !player.importMix(text)) player.error = `“${file.name}” is not a Birdie mix.`;
  }

  function remove() {
    if (!confirming) {
      confirming = true;
      return;
    }
    if (saved) player.deleteSaved(saved.id);
    open = false;
  }
</script>

<dialog bind:this={dialog} {@attach closeOnBackground} onclose={() => (open = false)} aria-label="The back of “{player.mixName}”">
  {#if open}
    <span class="close"><CloseButton onclick={() => (open = false)} /></span>
    <div class="shell">
      <span class="screw" style:left="var(--screw)" style:top="var(--screw)" aria-hidden="true"></span>
      <span class="screw" style:right="var(--screw)" style:top="var(--screw)" aria-hidden="true"></span>
      <span class="screw" style:left="var(--screw)" style:bottom="var(--screw)" aria-hidden="true"></span>
      <span class="screw" style:right="var(--screw)" style:bottom="var(--screw)" aria-hidden="true"></span>
      <div class={['sticker', { printed: mode }]}>
        <div class="label">
          <div class="top">
            <span class="side" aria-hidden="true">B</span>
            {#if mode}
              <h2>{mode.name}</h2>
            {:else}
              <input
                class="name"
                aria-label="Name"
                bind:value={name}
                oninput={onwrite}
                onkeydown={(e) => onEnter(e, notesInput)}
                maxlength={NAME_LENGTH}
                placeholder={saved ? 'My mix' : 'Name this mix…'}
                autocomplete="off"
                spellcheck="false"
              />
            {/if}
          </div>
          <div class="lines">
            {#if mode}
              <p class="notes">{mode.description}</p>
            {:else}
              <textarea
                class="notes"
                aria-label="Description"
                bind:this={notesInput}
                bind:value={notes}
                oninput={onwrite}
                onkeydown={(e) => onEnter(e)}
                maxlength={DESCRIPTION_LENGTH}
                placeholder="What is it like?"
                rows="4"
              ></textarea>
            {/if}
            {#if sounds}<p class="sounds">Contains: {sounds}</p>{/if}
          </div>
        </div>
        {#if !mode}<span class="curl" aria-hidden="true"><span></span></span>{/if}
      </div>
      <div class="foot" aria-hidden="true">
        <span class="opening"></span>
        <span class="screw"></span>
        <span class="opening"></span>
      </div>
    </div>
    {#if !mode}
      <div class="keys">
        <LampKey small label title="Save this mix as a file to share or keep" onclick={exportMix}><Eject />Export</LampKey>
        <LampKey small label title="Add a mix from a file as a new saved mix" onclick={() => fileInput?.click()}><Upload />Import…</LampKey>
        {#if saved}
          <LampKey small label light={confirming ? 'var(--critical)' : undefined} title="Delete this saved mix" onclick={remove}>
            <Trash />{confirming ? 'Delete for good' : 'Delete'}
          </LampKey>
        {/if}
      </div>
      <!-- Any file can be picked: Android knows no type for .bim and could hide them. Older .json mixes read too. -->
      <input bind:this={fileInput} type="file" hidden onchange={importMix} />
    {/if}
  {/if}
</dialog>

<style>
  dialog {
    /* Everything is measured in this, so the cassette only ever scales as a whole. */
    --u: min(1rem, (100vw - 2rem) / 24);
    /* The shell, paper and edge of the cassettes in the row (ModePicker). */
    --edge: color-mix(in srgb, var(--surface-3), #000 28%);
    --top: 0.8;
    --paper: #fffdf5;
    --paper-back: #e4dfd0;
    --rule: rgb(44 110 160 / 0.2);
    --margin: rgb(200 60 60 / 0.35);
    --pen: #26407a;
    --ink: #2b2825;
    --line: calc(var(--u) * 1.35);
    --screw: calc(var(--u) * 0.55);
    margin: auto;
    padding: 3rem 0 0;
    border: none;
    background: none;
    box-shadow: none;
    overflow: visible;
  }
  dialog[open] {
    animation: turn 0.35s ease-out;
  }
  @media (prefers-color-scheme: dark) {
    dialog {
      --edge: color-mix(in srgb, var(--surface-3), #000 55%);
      --top: 0.12;
      --paper: #45423c;
      --paper-back: #36342f;
      --rule: rgb(255 255 255 / 0.09);
      --margin: rgb(255 130 130 / 0.3);
      --pen: #dfe6f5;
      --ink: #ebe6dc;
    }
    .screw {
      filter: brightness(0.6);
    }
  }
  @keyframes turn {
    from {
      transform: perspective(60rem) rotateY(-90deg);
    }
  }
  .close {
    --control: 2.25rem;
    position: absolute;
    top: 0;
    right: 0;
  }
  /* 100 × 64 mm, like a real one. */
  .shell {
    position: relative;
    width: calc(var(--u) * 24);
    height: calc(var(--u) * 15.3);
    border: 1px solid var(--edge);
    border-radius: calc(var(--u) * 0.7);
    background-color: var(--surface-3);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 1px 0 var(--edge),
      0 4px 8px rgb(0 0 0 / 0.3);
  }
  /* A cross-head screw, sunk into the shell. */
  .screw {
    position: absolute;
    width: calc(var(--u) * 0.75);
    height: calc(var(--u) * 0.75);
    border-radius: 50%;
    background:
      linear-gradient(transparent 42%, rgb(0 0 0 / 0.45) 42% 58%, transparent 58%),
      linear-gradient(90deg, transparent 42%, rgb(0 0 0 / 0.45) 42% 58%, transparent 58%),
      radial-gradient(circle at 40% 35%, #d9d6cf, #8e8a83);
    box-shadow:
      0 0 0 1px var(--edge),
      inset 0 0 0 1px rgb(0 0 0 / 0.15);
  }
  /* The label, stuck on slightly askew. */
  .sticker {
    --peel: calc(var(--u) * 2.1);
    position: absolute;
    top: calc(var(--u) * 0.9);
    left: calc(var(--u) * 1.8);
    right: calc(var(--u) * 1.8);
    height: calc(var(--u) * 12.1);
    rotate: -0.8deg;
  }
  .label {
    box-sizing: border-box;
    height: 100%;
    padding: 0 calc(var(--u) * 0.9);
    border-radius: calc(var(--u) * 0.35);
    background:
      linear-gradient(90deg, transparent calc(var(--u) * 2.1), var(--margin) 0 calc(var(--u) * 2.1 + 1px), transparent 0),
      var(--paper);
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.08);
    color: var(--pen);
    /* The corner that has come unstuck. */
    clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--peel)), calc(100% - var(--peel)) 100%, 0 100%);
    font-family: var(--font-hand);
  }
  .top {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 0.5);
    height: calc(var(--u) * 2);
    border-bottom: 1px solid var(--margin);
  }
  /* Printed, unlike the rest. */
  .side {
    flex: none;
    display: grid;
    place-items: center;
    width: calc(var(--u) * 1.2);
    height: calc(var(--u) * 1.2);
    border: 1px solid currentColor;
    border-radius: 2px;
    font-family: system-ui, sans-serif;
    font-size: calc(var(--u) * 0.8);
    font-weight: 700;
    line-height: 1;
    opacity: 0.55;
  }
  h2 {
    flex: 1;
    min-width: 0;
    margin: 0;
    font: inherit;
    font-size: calc(var(--u) * 1.25);
    font-weight: 600;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    rotate: -1deg;
  }
  /* The printed ruling, which the writing follows: four lines to write on, three for the sounds. */
  .lines {
    height: calc(var(--line) * 7);
    padding-left: calc(var(--u) * 1.6);
    font-size: calc(var(--u) * 0.9);
    line-height: var(--line);
    background: repeating-linear-gradient(transparent 0 calc(var(--line) - 1px), var(--rule) 0 var(--line));
  }
  .notes,
  .sounds {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin: 0;
    overflow-wrap: anywhere;
  }
  .notes {
    -webkit-line-clamp: 4;
    line-clamp: 4;
    height: calc(var(--line) * 4);
  }
  /* Clear of the peeled corner. */
  .sounds {
    padding-right: calc(var(--u) * 1.4);
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }
  /* Writing straight onto the label: no box, only the pen's caret while focused. */
  input,
  textarea {
    box-sizing: border-box;
    width: 100%;
    padding: 0;
    border: none;
    border-radius: 2px;
    outline: none;
    background: none;
    color: inherit;
    font: inherit;
    line-height: inherit;
    resize: none;
  }
  textarea {
    display: block;
  }
  input::placeholder,
  textarea::placeholder {
    color: currentColor;
    opacity: 0.4;
  }
  .name {
    flex: 1;
    min-width: 0;
    font-size: calc(var(--u) * 1.25);
    font-weight: 600;
    line-height: 1.3;
    rotate: -1deg;
  }
  .keys {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.5rem;
    margin-top: 0.9rem;
  }
  /* A bought tape: its label printed and stuck on straight, a little scuffed with use. */
  .printed {
    rotate: none;
  }
  .printed .label {
    clip-path: none;
    color: var(--ink);
    font-family: var(--font-print);
    font-stretch: semi-condensed;
    background:
      radial-gradient(ellipse 18% 5% at 72% 30%, rgb(120 110 90 / 0.1), transparent),
      radial-gradient(ellipse 9% 3% at 22% 78%, rgb(120 110 90 / 0.12), transparent),
      radial-gradient(ellipse 30% 2% at 55% 92%, rgb(120 110 90 / 0.08), transparent),
      radial-gradient(circle at 96% 6%, rgb(120 110 90 / 0.14), transparent 9%),
      var(--paper);
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / 0.08),
      inset 0 0 calc(var(--u) * 0.6) rgb(120 110 90 / 0.15);
  }
  .printed h2 {
    rotate: none;
    font-size: calc(var(--u) * 1.15);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .printed .lines {
    padding-left: 0;
    background: none;
  }
  .printed .notes {
    height: auto;
  }
  .printed .sounds {
    margin-top: calc(var(--line) * 0.6);
  }
  .printed .top {
    border-bottom: 2px solid currentColor;
  }
  .printed .side {
    opacity: 1;
  }

  /* The lifted corner: the back of the paper, with a little shadow under it. */
  .curl {
    position: absolute;
    right: 0;
    bottom: 0;
    width: var(--peel);
    height: var(--peel);
    filter: drop-shadow(-1px -1px 1.5px rgb(0 0 0 / 0.3));
  }
  .curl span {
    position: absolute;
    inset: 0;
    background: linear-gradient(135deg, var(--paper-back) 30%, var(--paper) 100%);
    clip-path: polygon(100% 0, 18% 18%, 0 100%);
  }
  /* The thicker foot, with the openings for the tape and the fifth screw. */
  .foot {
    position: absolute;
    bottom: 0;
    left: 50%;
    translate: -50% 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    box-sizing: border-box;
    width: calc(var(--u) * 15);
    height: calc(var(--u) * 2);
    padding: 0 calc(var(--u) * 2.2);
    clip-path: polygon(5% 0, 95% 0, 100% 100%, 0 100%);
    background: linear-gradient(rgb(0 0 0 / 0.25) 1px, rgb(0 0 0 / 0.1) 1px);
  }
  .foot .screw {
    position: static;
  }
  .opening {
    width: calc(var(--u) * 1.2);
    height: calc(var(--u) * 0.7);
    border-radius: 2px;
    background: #34302c;
    box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.6);
  }
  @media (prefers-reduced-motion: reduce) {
    dialog[open] {
      animation: none;
    }
  }
</style>
