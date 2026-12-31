<script module lang="ts">
  /** Chrome's event, not in TypeScript's own types. */
  interface InstallPromptEvent extends Event {
    prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
  }

  /** The browser's offer to install, kept to open its dialog from the Install key. It can come before anything is drawn. */
  let offer: InstallPromptEvent | null = $state.raw(null);
  let installed = $state(false);
  window.addEventListener('beforeinstallprompt', (e) => {
    // The hint takes the place of the browser's own banner.
    e.preventDefault();
    offer = e as InstallPromptEvent;
  });
  window.addEventListener('appinstalled', () => (installed = true));
</script>

<script lang="ts">
  // A line suggesting to install the app, until it is closed or installed: with a key where
  // the browser lets a page do it (Chrome), or else where to find it in the menu (Firefox on Android).
  import { installWay } from '../state/install';
  import { readStorage, writeStorage } from '../state/player.svelte';
  import CloseButton from './CloseButton.svelte';
  import LampKey from './LampKey.svelte';

  const KEY = 'birdie.installhint';
  let dismissed = $state(readStorage(KEY) === 'closed');
  const standalone = matchMedia('(display-mode: standalone)').matches;
  const way = $derived(
    installWay({ installed: installed || standalone, dismissed, offered: offer !== null, userAgent: navigator.userAgent }),
  );

  function close() {
    dismissed = true;
    writeStorage(KEY, 'closed');
  }

  async function install() {
    const { outcome } = await offer!.prompt();
    // The offer can be used once; the browser makes another if it is still possible.
    offer = null;
    if (outcome === 'dismissed') close();
  }
</script>

{#if way}
  <aside aria-label="Install">
    <p>
      {#if way === 'prompt'}
        Install Birdie to start it like any other app, also without a connection.
      {:else}
        To start Birdie from your home screen, also without a connection, open the browser’s menu and choose <strong>Install</strong> or <strong>Add to Home screen</strong>.
      {/if}
    </p>
    {#if way === 'prompt'}<LampKey small label onclick={install}>Install</LampKey>{/if}
    <CloseButton onclick={close} />
  </aside>
{/if}

<style>
  /* Let into the page, as it is a note and not a part of the player. */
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
  strong {
    color: var(--text-primary);
    font-weight: 600;
  }
</style>
