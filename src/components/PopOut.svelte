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
  <button class={{ open: !!popped }} aria-pressed={!!popped} onclick={toggle}><PictureInPicture2 /><span class="text">Pop out</span></button>
{:else if kind === 'video'}
  <div class="anchor">
    <button class={{ open: previewing }} aria-pressed={previewing} onclick={() => (previewing = !previewing)}>
      <PictureInPicture2 /><span class="text">Pop out</span>
    </button>
    {#if previewing}
      <div class="preview">
        <PopOutVideo />
        <p>Use the browser's picture-in-picture button on the picture. Keep this open while it is popped out.</p>
      </div>
    {/if}
  </div>
{/if}

<style>
  button {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: var(--control, 2.75rem);
    padding: 0 0.75rem;
    border: none;
    border-radius: 0.4rem;
    background: var(--surface-3);
    color: var(--text-primary);
    font-size: 0.85rem;
  }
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
  /* The same size as the Mute icon beside it. */
  button :global(.lucide-icon) {
    width: max(1.1rem, calc(var(--control, 2.75rem) * 0.45));
    height: max(1.1rem, calc(var(--control, 2.75rem) * 0.45));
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
  .open {
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
</style>
