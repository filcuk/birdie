<script lang="ts">
  // Play and pause: its lamp is off while paused, amber while loading and green while playing.
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import { player } from '../state/player.svelte';
  import LampKey from './LampKey.svelte';

  const light = $derived(
    player.status === 'loading' ? 'var(--warning)' : player.playing ? 'var(--good)' : undefined,
  );
</script>

<!-- Loading is said in the name, as the lamp shows it by colour alone. -->
<LampKey {light} onclick={() => player.toggle()} aria-label={player.toggleLabel}>
  {#if player.playing}<Pause fill="currentColor" />{:else}<Play fill="currentColor" />{/if}
</LampKey>
