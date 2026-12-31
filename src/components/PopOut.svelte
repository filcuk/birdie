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
  // Opens the miniplayer in a small window that stays on top of others. Where the browser
  // has Document Picture-in-Picture (desktop Chrome and Edge) it is the real player; on other
  // desktops (Firefox) a preview video is shown instead, for the browser's own
  // picture-in-picture button. Touch screens get nothing (see popOutKind).
  import PictureInPicture2 from '@lucide/svelte/icons/picture-in-picture-2';
  import { mount, unmount } from 'svelte';
  import LampKey from './LampKey.svelte';
  import MiniPlayer from './MiniPlayer.svelte';
  import PopOutVideo from './PopOutVideo.svelte';
  import { popOutKind } from './miniplayer-canvas';

  const kind = typeof window !== 'undefined' ? popOutKind(window) : null;
  const pip = kind === 'document' ? window.documentPictureInPicture : undefined;
  let popped: Window | null = $state(null);
  /** Whether the preview video is shown (the 'video' kind). */
  let previewing = $state(false);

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
  <LampKey label light={popped ? 'var(--accent-light)' : undefined} aria-pressed={!!popped} title="Pop out" onclick={toggle}>
    <PictureInPicture2 /><span class="text">Pop out</span>
  </LampKey>
{:else if kind === 'video'}
  <div class="anchor">
    <LampKey
      label
      light={previewing ? 'var(--accent-light)' : undefined}
      aria-pressed={previewing}
      title="Pop out"
      onclick={() => (previewing = !previewing)}
    >
      <PictureInPicture2 /><span class="text">Pop out</span>
    </LampKey>
    {#if previewing}
      <div class="preview">
        <PopOutVideo />
        <p>Use the browser's picture-in-picture button on the picture. Keep this open while it is popped out.</p>
      </div>
    {/if}
  </div>
{/if}

<style>
  /* Narrow screens: the icon alone, so the volume keeps its room. */
  @media (max-width: 36rem) {
    .text {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
  .anchor {
    position: relative;
  }
  /* Above the button, over the page, so the playback panel does not grow. */
  .preview {
    position: absolute;
    right: 0;
    bottom: calc(100% + 0.75rem);
    width: 320px;
    padding: 0.5rem;
    border: 1px solid var(--border);
    border-radius: 0.6rem;
    background: var(--surface-2);
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.18);
  }
  .preview p {
    margin: 0.4rem 0 0;
    color: var(--text-secondary);
    font-size: 0.8rem;
  }
</style>
