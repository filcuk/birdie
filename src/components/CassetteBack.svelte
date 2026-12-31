<script lang="ts">
  // The back of the chosen mix's cassette, turned over in a dialog: a plain shell like the
  // ones in the row, without the window, with a stick-on label, peeling at one corner, on which someone has
  // written what the mix is like and which sounds are on it. It is always the same size
  // (only scaled down as a whole on a narrow screen), so the writing never moves; what does
  // not fit on the label's lines ends in "…" and is still read out in full.
  import { groupLabels } from '../state/mix';
  import { player } from '../state/player.svelte';
  import CloseButton from './CloseButton.svelte';
  import { closeOnBackground } from './dialog';

  let { open = $bindable(false), name, notes }: { open?: boolean; name: string; notes: string } = $props();

  let dialog: HTMLDialogElement;
  const sounds = $derived([...groupLabels(player.groups).values()].join(', '));

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} {@attach closeOnBackground} onclose={() => (open = false)} aria-labelledby="cassette-title">
  {#if open}
    <span class="close"><CloseButton onclick={() => (open = false)} /></span>
    <div class="shell">
      <span class="screw" style:left="var(--screw)" style:top="var(--screw)" aria-hidden="true"></span>
      <span class="screw" style:right="var(--screw)" style:top="var(--screw)" aria-hidden="true"></span>
      <span class="screw" style:left="var(--screw)" style:bottom="var(--screw)" aria-hidden="true"></span>
      <span class="screw" style:right="var(--screw)" style:bottom="var(--screw)" aria-hidden="true"></span>
      <div class="sticker">
        <div class="label">
          <div class="top">
            <span class="side" aria-hidden="true">B</span>
            <h2 id="cassette-title">{name}</h2>
          </div>
          <p class="lines">
            {notes}{#if sounds}<br />On it: {sounds}{/if}
          </p>
        </div>
        <span class="curl" aria-hidden="true"><span></span></span>
      </div>
      <div class="foot" aria-hidden="true">
        <span class="opening"></span>
        <span class="screw"></span>
        <span class="opening"></span>
      </div>
    </div>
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
      0 12px 32px rgb(0 0 0 / 0.3);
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
    height: calc(var(--u) * 8.9);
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
    font-family: 'Segoe Print', 'Bradley Hand', 'Chalkboard SE', 'Comic Neue', cursive;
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
  .lines {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 5;
    line-clamp: 5;
    overflow: hidden;
    height: calc(var(--line) * 5);
    margin: 0;
    padding-left: calc(var(--u) * 1.6);
    font-size: calc(var(--u) * 0.9);
    line-height: var(--line);
    overflow-wrap: anywhere;
    /* The printed ruling, which the writing follows. */
    background: repeating-linear-gradient(transparent 0 calc(var(--line) - 1px), var(--rule) 0 var(--line));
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
