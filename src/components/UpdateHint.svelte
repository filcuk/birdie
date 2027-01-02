<script module lang="ts">
  import { registerSW } from 'virtual:pwa-register';
  import { player } from '../state/player.svelte';
  import { shouldApplyUpdate, UPDATE_CHECK_MS } from '../state/update';

  // An installed app is mostly brought back from memory rather than loaded again, so the browser
  // seldom looks for a new version by itself: look on each return to the screen and every hour.
  let available = $state(false);

  const updateSW = registerSW({
    onNeedRefresh() {
      available = true;
      applyIfIdle();
    },
    onRegisteredSW(url, registration) {
      if (!registration) return;
      const check = () => {
        if (navigator.onLine && !registration.installing) registration.update().catch(() => {});
      };
      setInterval(check, UPDATE_CHECK_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    },
  });

  document.addEventListener('visibilitychange', applyIfIdle);

  function applyIfIdle() {
    if (shouldApplyUpdate({ available, playing: player.playing, visible: document.visibilityState === 'visible' })) {
      apply();
    }
  }

  /** Lets the new version take over and reloads into it. */
  function apply() {
    void updateSW(true);
  }
</script>

<script lang="ts">
  // A line under the title when a new version is ready but something is playing, with a key to reload into it.
  import LampKey from './LampKey.svelte';
</script>

{#if available}
  <aside aria-label="Update">
    <p>A new version of Birdie is ready.</p>
    <LampKey small label onclick={apply}>Reload</LampKey>
  </aside>
{/if}

<style>
  /* Let into the page like the install hint, as it is a note and not a part of the player. */
  aside {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.5rem 0.5rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: 0.6rem;
    font-size: 0.85rem;
    line-height: 1.35;
    color: var(--text-secondary);
  }
  p {
    flex: 1;
    min-width: 0;
    margin: 0;
    text-wrap: pretty;
  }
  aside > :global(button) {
    flex: none;
  }
</style>
