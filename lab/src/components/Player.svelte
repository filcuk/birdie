<script lang="ts">
  import { lab } from '../lib/lab.svelte';
  import { hasAudio } from '../lib/model';

  let { n, id, label }: { n: number; id: string; label: string } = $props();
</script>

<div>
  <div class="small soft">{label}</div>
  {#if lab.data && hasAudio(lab.data, n, id)}
    <audio controls preload="none" src={`/api/audio/${n}/${id}.ogg`} aria-label={`${lab.data.sounds[id].name}, ${label}`}></audio>
  {:else}
    <div class="small">No audio on this computer</div>
  {/if}
</div>
