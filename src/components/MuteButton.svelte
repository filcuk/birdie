<script lang="ts">
  // Mute switch next to a volume slider; `label` names what it mutes. The speaker icons
  // are Lucide's volume-2 and volume-x (ISC licence, credited in Credits).
  let { muted, label, onclick }: { muted: boolean; label: string; onclick: () => void } = $props();
</script>

<!-- The name stays "Mute …"; aria-pressed tells screen readers whether it is on. -->
<button class={{ muted }} aria-pressed={muted} aria-label="Mute {label}" title={muted ? 'Unmute' : 'Mute'} {onclick}>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {#if muted}
      <path d="M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z" />
      <path d="m16.5 14.5 5-5" />
      <path d="m16.5 9.5 5 5" />
    {:else}
      <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
      <path d="M16 9a5 5 0 0 1 0 6" />
      <path d="M19.364 18.364a9 9 0 0 0 0-12.728" />
    {/if}
  </svg>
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
  svg {
    width: 1.15rem;
    height: 1.15rem;
  }
  .muted {
    background: var(--accent);
    color: var(--on-accent);
    --shade: #000;
  }
</style>
