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
  import AudioWaveform from '@lucide/svelte/icons/audio-waveform';
  import Blend from '@lucide/svelte/icons/blend';
  import Mic from '@lucide/svelte/icons/mic';
  let { kind, hidden = false }: { kind: Making; hidden?: boolean } = $props();
</script>

<span class="making" title={MAKING_TEXT[kind]} role={hidden ? undefined : 'img'} aria-label={hidden ? undefined : MAKING_TEXT[kind]} aria-hidden={hidden || undefined}>
  {#if kind === 'recorded'}<Mic />{:else if kind === 'arranged'}<Blend />{:else}<AudioWaveform />{/if}
</span>

<style>
  .making {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: var(--making-size, 0.8rem);
    height: var(--making-size, 0.8rem);
  }
  .making :global(.lucide-icon) {
    width: 100%;
    height: 100%;
  }
</style>
