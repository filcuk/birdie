<script module lang="ts">
  import type { Making } from '../data/sounds';

  /** What each icon means, for its tooltip, screen readers and the keys beside lists. */
  export const MAKING_TEXT: Record<Making, string> = {
    recorded: 'Real recording',
    arranged: 'Arranged from real recordings',
    synthesised: 'Synthesised',
  };
</script>

<script lang="ts">
  // How a sound is made, as a small icon: Lucide's mic (a real recording), blend
  // (arranged from pieces of real recordings) and audio-waveform (synthesised).
  // ISC licence, credited in Credits. It takes the colour of the text around it.
  // `hidden` leaves it out for screen readers, where the label around it already says it.
  let { kind, hidden = false }: { kind: Making; hidden?: boolean } = $props();
</script>

<span class="making" title={MAKING_TEXT[kind]} role={hidden ? undefined : 'img'} aria-label={hidden ? undefined : MAKING_TEXT[kind]} aria-hidden={hidden || undefined}>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {#if kind === 'recorded'}
      <path d="M12 19v3" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <rect x="9" y="2" width="6" height="13" rx="3" />
    {:else if kind === 'arranged'}
      <circle cx="15" cy="9" r="7" />
      <circle cx="9" cy="15" r="7" />
    {:else}
      <path d="M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2" />
    {/if}
  </svg>
</span>

<style>
  .making {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: var(--making-size, 0.8rem);
    height: var(--making-size, 0.8rem);
  }
  svg {
    width: 100%;
    height: 100%;
  }
</style>
