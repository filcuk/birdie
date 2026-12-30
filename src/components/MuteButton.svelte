<script lang="ts">
  // Mute switch next to a volume slider; `label` names what it mutes. The speaker icons
  // are Lucide's volume-2 and volume-x (ISC licence, credited in Credits).
  import Volume2 from '@lucide/svelte/icons/volume-2';
  import VolumeX from '@lucide/svelte/icons/volume-x';
  let { muted, label, onclick }: { muted: boolean; label: string; onclick: () => void } = $props();
</script>

<!-- The name stays "Mute …"; aria-pressed tells screen readers whether it is on. -->
<button class={{ muted }} aria-pressed={muted} aria-label="Mute {label}" title={muted ? 'Unmute' : 'Mute'} {onclick}>
  {#if muted}<VolumeX />{:else}<Volume2 />{/if}
</button>

<style>
  button {
    display: grid;
    place-items: center;
    width: calc(var(--control, 2.75rem) * 1.15);
    min-height: var(--control, 2.75rem);
    padding: 0;
    border: none;
    border-radius: 0.4rem;
    background: var(--surface-3);
    color: var(--text-primary);
  }
  /* In proportion to the button: the playback panel's is larger than a card's. */
  button :global(.lucide-icon) {
    width: max(1.1rem, calc(var(--control, 2.75rem) * 0.45));
    height: max(1.1rem, calc(var(--control, 2.75rem) * 0.45));
  }
  .muted {
    background: var(--accent);
    color: var(--on-accent);
    --shade: #000;
  }
</style>
