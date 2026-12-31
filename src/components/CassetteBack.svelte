<script lang="ts">
  // The back of the chosen mix's cassette, turned over in a dialog: a ruled label with
  // handwritten notes on what the mix is like and which sounds are on it.
  import { groupLabels } from '../state/mix';
  import { player } from '../state/player.svelte';
  import CloseButton from './CloseButton.svelte';
  import { closeOnBackground } from './dialog';

  let { open = $bindable(false), name, notes }: { open?: boolean; name: string; notes: string } = $props();

  let dialog: HTMLDialogElement;
  const sounds = $derived([...groupLabels(player.groups).values()]);

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} {@attach closeOnBackground} onclose={() => (open = false)} aria-labelledby="cassette-title">
  {#if open}
    <div class="paper">
      <div class="top">
        <span class="side" aria-hidden="true">B</span>
        <h2 id="cassette-title">{name}</h2>
        <CloseButton onclick={() => (open = false)} />
      </div>
      <div class="lines">
        <p>{notes}</p>
        {#if sounds.length}
          <h3>On this tape:</h3>
          <ul>
            {#each sounds as sound, i (i)}<li>{sound}</li>{/each}
          </ul>
        {/if}
      </div>
    </div>
    <div class="window" aria-hidden="true"><span class="reel"></span><span class="reel"></span></div>
    <div class="foot" aria-hidden="true"></div>
  {/if}
</dialog>

<style>
  dialog {
    --edge: color-mix(in srgb, var(--accent), #000 30%);
    --paper: #fffdf5;
    --rule: rgb(44 110 160 / 0.22);
    --margin: rgb(200 60 60 / 0.35);
    --pen: #26407a;
    /* One line of writing, which the ruling follows. */
    --line: 1.75rem;
    box-sizing: border-box;
    width: min(27rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 2rem);
    margin: auto;
    padding: 0.9rem 0.9rem 0;
    border: 1px solid var(--edge);
    border-radius: 0.9rem;
    /* The shell of the chosen cassette, as in the row. */
    background: var(--accent);
    color: var(--pen);
  }
  dialog[open] {
    display: flex;
    flex-direction: column;
    align-items: center;
    animation: turn 0.35s ease-out;
  }
  @media (prefers-color-scheme: dark) {
    dialog {
      --paper: #45423c;
      --rule: rgb(255 255 255 / 0.1);
      --margin: rgb(255 130 130 / 0.3);
      --pen: #dfe6f5;
    }
  }
  @keyframes turn {
    from {
      transform: perspective(60rem) rotateY(-90deg);
    }
  }
  .paper {
    align-self: stretch;
    min-height: 0;
    display: flex;
    flex-direction: column;
    border-radius: 0.4rem;
    overflow: hidden;
    background: var(--paper);
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.15);
  }
  .top {
    flex: none;
    display: grid;
    grid-template-columns: 2.5rem minmax(0, 1fr) 2.5rem;
    align-items: center;
    padding: 0.35rem 0.5rem;
    border-bottom: 2px solid var(--margin);
  }
  /* Printed, unlike the rest. */
  .side {
    justify-self: center;
    font-size: 1.3rem;
    font-weight: 700;
    opacity: 0.6;
  }
  /* Whatever handwriting the device has. */
  h2,
  .lines {
    font-family: 'Segoe Print', 'Bradley Hand', 'Chalkboard SE', 'Comic Neue', cursive;
  }
  h2 {
    margin: 0;
    font-size: 1.3rem;
    font-weight: 600;
    line-height: 1.4;
    text-align: center;
    overflow-wrap: anywhere;
    rotate: -1deg;
  }
  .lines {
    min-height: calc(var(--line) * 5);
    padding: 0 1rem var(--line);
    overflow-y: auto;
    font-size: 1rem;
    line-height: var(--line);
    background: repeating-linear-gradient(transparent 0 calc(var(--line) - 1px), var(--rule) 0 var(--line)) local;
  }
  p,
  h3,
  ul {
    margin: 0;
    padding: 0;
    font: inherit;
  }
  h3 {
    margin-top: var(--line);
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }
  ul {
    columns: 9rem;
    list-style: none;
  }
  li {
    break-inside: avoid;
    overflow-wrap: anywhere;
  }
  li::before {
    content: '– ';
  }
  .window {
    flex: none;
    display: flex;
    justify-content: space-between;
    width: 7rem;
    margin: 0.7rem 0;
    padding: 0.25rem 0.35rem;
    border-radius: 1.2rem;
    background: #34302c;
    box-shadow: inset 0 1px 3px rgb(0 0 0 / 0.6);
  }
  .reel {
    width: 1.6rem;
    height: 1.6rem;
    border-radius: 50%;
    background:
      radial-gradient(circle, #34302c 0 28%, transparent 30%),
      repeating-conic-gradient(#34302c 0 18deg, #e9e6dd 18deg 60deg);
    box-shadow: 0 0 0 1px #e9e6dd;
  }
  .foot {
    flex: none;
    width: 68%;
    height: 1.3rem;
    clip-path: polygon(5% 0, 95% 0, 100% 100%, 0 100%);
    background: linear-gradient(rgb(0 0 0 / 0.25) 1px, rgb(0 0 0 / 0.12) 1px);
  }
  @media (prefers-reduced-motion: reduce) {
    dialog[open] {
      animation: none;
    }
  }
</style>
