<script lang="ts">
  // Mute switch next to a volume slider; `label` names what it mutes.
  let { muted, label, onclick }: { muted: boolean; label: string; onclick: () => void } = $props();
</script>

<!-- The name stays "Mute …"; aria-pressed tells screen readers whether it is on. -->
<button class={{ muted }} aria-pressed={muted} aria-label="Mute {label}" {onclick}>{muted ? 'Muted' : 'Mute'}</button>

<style>
  button {
    width: 3.4rem;
    min-height: var(--control, 2.75rem);
    padding: 0;
    border: none;
    border-radius: 0.4rem;
    background: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.8rem;
  }
  .muted {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
</style>
