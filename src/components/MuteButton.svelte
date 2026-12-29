<script lang="ts">
  // Mute switch next to a volume slider; `label` names what it mutes.
  let { muted, label, onclick }: { muted: boolean; label: string; onclick: () => void } = $props();
</script>

<!-- The name stays "Mute …"; aria-pressed tells screen readers whether it is on. -->
<button class={{ muted }} aria-pressed={muted} aria-label="Mute {label}" {onclick}>{muted ? 'Muted' : 'Mute'}</button>

<style>
  button {
    width: 4.25rem;
    min-height: 2.75rem;
    border: none;
    border-radius: 0.5rem;
    background: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.85rem;
  }
  .muted {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
</style>
