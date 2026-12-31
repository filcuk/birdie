import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';
import { appVersion } from './scripts/app-version.mjs';
import { soundVersion } from './scripts/sound-version.mjs';

// `npm run dev:phone` serves over HTTPS on the LAN so a phone can open it
// (Media Session and install features need a secure context).
export default defineConfig(({ mode }) => ({
  base: './',
  worker: { format: 'es' },
  define: { __APP_VERSION__: JSON.stringify(appVersion()), __SOUND_VERSION__: JSON.stringify(soundVersion()) },
  plugins: [
    svelte(),
    VitePWA({
      // The manifest is hand-written in public/manifest.webmanifest and linked from index.html.
      manifest: false,
      // New versions install in the background and take over on the next launch,
      // so an update never interrupts playback.
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      workbox: {
        // Everything the app needs to open and play offline, including every bird clip.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,ogg,txt,woff2}'],
        cleanupOutdatedCaches: true,
      },
    }),
    ...(mode === 'phone' ? [basicSsl()] : []),
  ],
  test: {
    include: ['src/**/*.test.ts', 'lab/src/**/*.test.ts'],
  },
}));
