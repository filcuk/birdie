<script lang="ts">
  // The icon in the title: a cat, whose eyes light up while any bird is heard. The lit eyes lie
  // over the ones in `icon.svg`, in the same place (see Icons in DEVELOPMENT.md).
  import { VOICES_BY_ID } from '../data/catalogue';
  import { voiceOfKey } from '../state/mix';
  import { player } from '../state/player.svelte';

  const bird = $derived(
    player.status === 'playing' && [...player.active].some((key) => VOICES_BY_ID.get(voiceOfKey(key))?.category === 'birds'),
  );
</script>

<span class="cat" aria-hidden="true">
  <img src="./icon.svg" alt="" width="28" height="28" />
  <svg class={{ lit: bird }} viewBox="0 0 512 512" width="28" height="28">
    {#each [138, 374] as x (x)}
      <circle class="eye" cx={x} cy="262" r="54" />
      <ellipse class="pupil" cx={x} cy="262" rx="11" ry="38" />
    {/each}
  </svg>
</span>

<style>
  .cat {
    position: relative;
    flex: none;
    width: 28px;
    height: 28px;
  }
  img {
    display: block;
  }
  svg {
    position: absolute;
    inset: 0;
    overflow: visible;
    opacity: 0;
    /* Quick to light up, slow to lose interest. */
    transition: opacity 0.7s ease-out;
  }
  svg.lit {
    opacity: 1;
    transition-duration: 0.12s;
  }
  .eye {
    fill: #fff3a0;
    /* In units of the drawing, about 18 to a pixel. */
    filter: drop-shadow(0 0 18px #ffd83c) drop-shadow(0 0 45px #ffc21c);
  }
  .pupil {
    fill: #173d47;
  }
</style>
