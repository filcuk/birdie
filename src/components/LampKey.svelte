<script lang="ts">
  // A key like those on a mixing desk, with a light: a lamp above its icon, or on a small
  // key the icon itself. It keeps its size in every state. Its content is an icon, and words
  // on a `label` key.
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  interface Props extends HTMLButtonAttributes {
    /** Colour of the light, or nothing while it is off. */
    light?: string;
    /** Lamps standing one above the other at the left end, each on or off; red. */
    stages?: boolean[];
    /** A shallower key without a lamp, whose icon lights up. */
    small?: boolean;
    /** As wide as its words. */
    label?: boolean;
    children: Snippet;
  }
  let { light, stages, small = false, label = false, children, ...rest }: Props = $props();
</script>

<button {...rest} class={{ small, label, lit: light, staged: stages }} style:--light={light}>
  {#if !small}<span class="lamp" aria-hidden="true"></span>{/if}
  {#if stages}
    <span class="stages" aria-hidden="true">
      {#each stages as on, i (i)}<span class={['lamp', { on }]}></span>{/each}
    </span>
  {/if}
  <span class="face">{@render children()}</span>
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
  button:enabled:active {
    translate: 0 2px;
    box-shadow: inset 0 1px 3px rgb(0 0 0 / 0.25);
  }
  /* The key stays solid; only what is printed on it fades. */
  button:disabled {
    color: color-mix(in srgb, var(--text-primary) 40%, var(--surface-3));
    cursor: default;
  }
  .face {
    display: flex;
    align-items: center;
    gap: 0.4rem;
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
  .lit .lamp {
    --lamp: var(--light);
    --lit: 100%;
  }
  /* The lamps keep to the left edge, however wide the key; its print is centred in the rest. */
  .label.staged {
    grid-template-columns: auto 1fr;
    align-items: center;
    justify-content: stretch;
    padding-left: 0.35rem;
  }
  .stages {
    display: grid;
    margin-left: 0.2rem;
    gap: 0.15rem;
    height: 1.2rem;
  }
  .stages .lamp {
    width: 0.3rem;
    height: auto;
    border-radius: 0.15rem;
  }
  .stages .on {
    --lamp: var(--critical);
    --lit: 100%;
  }
  /* On a card: no room for a lamp, so the icon is the lit part, like a backlit symbol. */
  .small {
    width: calc(var(--control, 2.25rem) * 1.15);
    height: var(--control, 2.25rem);
    border-radius: 0.4rem;
    color: var(--text-secondary);
    font-size: 1rem;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / var(--top, 0.8)),
      0 1px 0 var(--edge),
      0 2px 3px rgb(0 0 0 / 0.15);
  }
  .small:enabled:active {
    translate: 0 1px;
    box-shadow: inset 0 1px 3px rgb(0 0 0 / 0.25);
  }
  .small :global(.lucide-icon) {
    transition:
      color 0.2s ease-out,
      filter 0.2s ease-out;
  }
  .small.lit :global(.lucide-icon) {
    color: var(--light);
    filter: drop-shadow(0 0 0.2rem color-mix(in srgb, var(--light) 70%, transparent));
  }
  .label {
    width: auto;
    min-width: 3rem;
    padding: 0 0.75rem;
    font-size: 0.85rem;
  }
  .label.small {
    min-width: 0;
  }
  .label.small:enabled {
    color: var(--text-primary);
  }
  /* As large as the icons of the keys beside it. */
  .label:not(.small) :global(.lucide-icon) {
    width: 1.265rem;
    height: 1.265rem;
  }
  @media (prefers-reduced-motion: reduce) {
    .lamp,
    .small :global(.lucide-icon) {
      transition: none;
    }
  }
</style>
