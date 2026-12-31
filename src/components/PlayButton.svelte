<script lang="ts">
  // Play and pause: a square key with a lamp, off while paused, amber while loading and
  // green while playing. It keeps its size in every state.
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import { player } from '../state/player.svelte';
</script>

<!-- Loading is said in the name, as the lamp shows it by colour alone. -->
<button class={player.status} onclick={() => player.toggle()} aria-label={player.toggleLabel}>
  <span class="lamp" aria-hidden="true"></span>
  {#if player.playing}<Pause fill="currentColor" />{:else}<Play fill="currentColor" />{/if}
</button>

<style>
  button {
    --edge: color-mix(in srgb, var(--surface-3), #000 28%);
    box-sizing: border-box;
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 0.4rem;
    width: 3rem;
    height: 3rem;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: 0.5rem;
    background-color: var(--surface-3);
    color: var(--text-primary);
    font-size: 1.1rem;
    /* A lit top edge, and a side below that makes it stand off the panel. */
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top, 0.8)),
      0 2px 0 var(--edge),
      0 3px 5px rgb(0 0 0 / 0.2);
  }
  /* Pushed in: it sinks by its side, and does not shrink. */
  button:active {
    translate: 0 2px;
    box-shadow: inset 0 1px 3px rgb(0 0 0 / 0.25);
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  @media (prefers-color-scheme: dark) {
    button {
      --edge: color-mix(in srgb, var(--surface-3), #000 55%);
      --top: 0.12;
    }
  }
  /* A lens like the lamps on the cards (GroupCard): --lit is its hot spot and glow. */
  @property --lit {
    syntax: '<percentage>';
    inherits: false;
    initial-value: 0%;
  }
  .lamp {
    --off: color-mix(in srgb, var(--text-primary) 22%, var(--surface-3));
    --c: color-mix(in srgb, var(--lamp, var(--off)) var(--lit), var(--off));
    width: 1.4rem;
    height: 0.35rem;
    border-radius: 0.2rem;
    background: radial-gradient(
      ellipse at 50% 40%,
      color-mix(in srgb, #fff calc(var(--lit) * 0.6), var(--c)) 0 10%,
      var(--c) 70%
    );
    box-shadow:
      inset 0 0 0 0.5px rgb(0 0 0 / 0.25),
      0 0 0.5rem color-mix(in srgb, var(--lamp, transparent) var(--lit), transparent);
    transition: --lit 0.2s ease-out;
  }
  .loading .lamp {
    --lamp: var(--warning);
    --lit: 100%;
  }
  .playing .lamp {
    --lamp: var(--good);
    --lit: 100%;
  }
  @media (prefers-reduced-motion: reduce) {
    .lamp {
      transition: none;
    }
  }
</style>
