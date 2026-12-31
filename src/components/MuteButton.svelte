<script lang="ts">
  // Mute switch next to a volume slider, lit red while muted; `label` names what it mutes.
  // `small` is for the cards. The speaker icons are Lucide's volume-2 and volume-x (ISC
  // licence, credited in Credits).
  import Volume2 from '@lucide/svelte/icons/volume-2';
  import VolumeX from '@lucide/svelte/icons/volume-x';
  import LampKey from './LampKey.svelte';

  interface Props {
    muted: boolean;
    label: string;
    small?: boolean;
    onclick: () => void;
  }
  let { muted, label, small = false, onclick }: Props = $props();
</script>

<!-- The name stays "Mute …"; aria-pressed tells screen readers whether it is on. -->
<LampKey
  {small}
  light={muted ? 'var(--critical)' : undefined}
  aria-pressed={muted}
  aria-label="Mute {label}"
  title={muted ? 'Unmute' : 'Mute'}
  {onclick}
>
  {#if muted}<VolumeX />{:else}<Volume2 />{/if}
</LampKey>
