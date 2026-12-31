<script lang="ts">
  // A modal dialog built like a module of the rack (GroupCard), only larger: a raised panel
  // with the title and keys along its top, and the content let into it as a well, which
  // scrolls while the panel stays put. Closes on its background and Escape.
  import type { Snippet } from 'svelte';
  import CloseButton from './CloseButton.svelte';
  import { closeOnBackground } from './dialog';

  interface Props {
    open: boolean;
    title: string;
    /** Narrower, for a question. */
    small?: boolean;
    /** Keys at the end of the title bar, in place of the close key. */
    keys?: Snippet;
    /** Printed on the panel, under the title. */
    note?: Snippet;
    children: Snippet;
  }
  let { open = $bindable(), title, small = false, keys, note, children }: Props = $props();
  const id = $props.id();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} class={{ small }} {@attach closeOnBackground} onclose={() => (open = false)} aria-labelledby={id}>
  {#if open}
    <header>
      <h2 {id}>{title}</h2>
      {#if keys}{@render keys()}{:else}<CloseButton onclick={() => (open = false)} />{/if}
    </header>
    {#if note}<div class="note">{@render note()}</div>{/if}
    <div class="well">
      <div class="scroller">{@render children()}</div>
    </div>
  {/if}
</dialog>

<style>
  dialog {
    /* The edges and shadow of the group cards (GroupCard), with a deeper side as it is larger. */
    --edge: color-mix(in srgb, var(--surface-3), #000 28%);
    --top: 0.8;
    --sunk: 0.16;
    --control: 2.5rem;
    box-sizing: border-box;
    width: min(38rem, 100vw - 2rem);
    max-width: none;
    max-height: calc(100vh - 3rem);
    max-height: calc(100dvh - 3rem);
    /* Low on a phone, within thumb reach, but clear of the edges, in line with the cards: a panel, not a sheet. */
    margin: auto auto calc(1rem + env(safe-area-inset-bottom));
    padding: 0.6rem;
    border: 1px solid var(--edge);
    border-radius: 0.9rem;
    background: var(--surface-2);
    color: var(--text-primary);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top)),
      0 3px 0 var(--edge),
      /* Tight: a wide one has too few shades to fade through on the dimmed page, and shows bands. */
      0 5px 8px rgb(0 0 0 / 0.3);
  }
  dialog.small {
    width: min(27rem, 100vw - 2rem);
  }
  dialog[open] {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  @media (prefers-color-scheme: dark) {
    dialog {
      --edge: color-mix(in srgb, var(--surface-3), #000 55%);
      --top: 0.1;
      --sunk: 0.5;
    }
  }
  /* In the middle where there is room, and in a narrow window on a computer, where no thumb has to reach it. */
  @media (min-width: 40rem), (pointer: fine) {
    dialog {
      margin: auto;
    }
  }
  @media (pointer: fine) {
    dialog {
      --control: 2.1rem;
    }
  }
  header {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding-left: 0.4rem;
  }
  h2 {
    margin: 0;
    font-size: 1.1rem;
    font-weight: 600;
  }
  .note {
    flex: none;
    padding: 0 0.4rem;
  }
  .well {
    position: relative;
    display: flex;
    min-height: 0;
    border-radius: 0.6rem;
    overflow: hidden;
    background: var(--surface-1);
  }
  .scroller {
    flex: 1;
    min-width: 0;
    overflow: hidden auto;
    overscroll-behavior: contain;
    padding: 0.75rem;
  }
  /* Its rim, over the content, which scrolls away under it. */
  .well::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / calc(var(--sunk) * 0.8)),
      inset 0 2px 4px rgb(0 0 0 / var(--sunk));
    pointer-events: none;
  }
</style>
