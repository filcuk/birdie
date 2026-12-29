<script lang="ts">
  import { lab } from '../lib/lab.svelte';
  import { hasAudio } from '../lib/model';
  import { href } from '../lib/route';

  let { n, id, label }: { n: number; id: string; label: string } = $props();
</script>

<div>
  <div class="small soft label">
    <span>{label}</span>
    {#if lab.data && hasAudio(lab.data, n, id)}<a href={href({ page: 'view', id, sources: [{ round: n }] })}>Waveform and spectrogram</a>{/if}
  </div>
  {#if lab.data && hasAudio(lab.data, n, id)}
    <audio controls preload="none" src={`/api/audio/${n}/${id}.ogg`} aria-label={`${lab.data.sounds[id].name}, ${label}`}></audio>
  {:else}
    <div class="small">No audio on this computer</div>
  {/if}
</div>

<style>
  .label {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 0.75rem;
  }
</style>
