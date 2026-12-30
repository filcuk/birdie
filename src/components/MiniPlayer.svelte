<script lang="ts">
  // The pop-out miniplayer: what is playing, play and pause, and the volume. It runs in the
  // page's own script, so it shows and drives the same player as the page.
  import Pause from '@lucide/svelte/icons/pause';
  import Play from '@lucide/svelte/icons/play';
  import { player } from '../state/player.svelte';
  import LevelSlider from './LevelSlider.svelte';
  import MuteButton from './MuteButton.svelte';
</script>

<div class="mini">
  <p class="name">{player.mixName}</p>
  <div class="controls">
    <button class="play" onclick={() => player.toggle()} aria-label={player.toggleLabel}>
      {#if player.playing}<Pause fill="currentColor" />{:else}<Play fill="currentColor" />{/if}
    </button>
    <LevelSlider
      value={player.master}
      label="Volume"
      muted={player.muted}
      bars={2}
      zones
      read={() => player.engine.peaks()}
      onchange={(value) => player.setMaster(value)}
    />
    <MuteButton muted={player.muted} label="everything" onclick={() => player.toggleMuted()} />
  </div>
</div>

<style>
  .mini {
    box-sizing: border-box;
    height: 100vh;
    padding: 0.5rem 0.75rem;
    display: grid;
    align-content: center;
    gap: 0.4rem;
  }
  .name {
    margin: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-weight: 600;
  }
  .controls {
    --control: 2.75rem;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.6rem;
  }
  .play {
    width: 3rem;
    height: 3rem;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--accent);
    color: var(--on-accent);
    --shade: #000;
    font-size: 1.1rem;
  }
</style>
