<script module lang="ts">
  // Document Picture-in-Picture is not in TypeScript's DOM types yet.
  interface DocumentPictureInPicture {
    requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
    readonly window: Window | null;
  }
  declare global {
    interface Window {
      documentPictureInPicture?: DocumentPictureInPicture;
    }
  }
</script>

<script lang="ts">
  // Opens the miniplayer in a small window that stays on top of others. Only where the
  // browser has Document Picture-in-Picture (desktop Chrome and Edge); otherwise nothing shows.
  import { mount, unmount } from 'svelte';
  import MiniPlayer from './MiniPlayer.svelte';

  const pip = typeof window !== 'undefined' ? window.documentPictureInPicture : undefined;
  let popped: Window | null = $state(null);

  /** The page's styles, copied so the miniplayer looks the same. */
  function copyStyles(to: Document) {
    for (const node of document.head.querySelectorAll('style, link[rel="stylesheet"]')) {
      to.head.append(node.cloneNode(true));
    }
  }

  async function toggle() {
    if (!pip) return;
    if (popped) {
      popped.close();
      return;
    }
    const win = await pip.requestWindow({ width: 340, height: 120 });
    win.document.title = 'Birdie';
    copyStyles(win.document);
    const app = mount(MiniPlayer, { target: win.document.body });
    popped = win;
    win.addEventListener('pagehide', () => {
      void unmount(app);
      popped = null;
    });
  }
</script>

{#if pip}
  <button class={{ open: !!popped }} aria-pressed={!!popped} onclick={toggle}>Pop out</button>
{/if}

<style>
  button {
    min-height: var(--control, 2.75rem);
    padding: 0 0.6rem;
    border: none;
    border-radius: 0.4rem;
    background: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.8rem;
  }
  .open {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
</style>
