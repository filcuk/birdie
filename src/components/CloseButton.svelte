<script lang="ts">
  // The key that closes a dialog. The cross is Lucide's x (ISC licence, credited in
  // Credits): drawn, so it sits in the middle, which a × in the font does not.
  import X from '@lucide/svelte/icons/x';
  import LampKey from './LampKey.svelte';

  let { onclick }: { onclick: () => void } = $props();
</script>

<LampKey small aria-label="Close" title="Close" {onclick}><X /></LampKey>
