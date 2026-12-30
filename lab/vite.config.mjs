// The sound lab: `npm run lab`, then http://localhost:5320. On this computer only.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { svelte, vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { soundVersion } from '../scripts/sound-version.mjs';
import { labApi } from './server.mjs';

export default defineConfig({
  root: dirname(fileURLToPath(import.meta.url)),
  plugins: [svelte({ configFile: false, preprocess: vitePreprocess() }), labApi()],
  define: { __SOUND_VERSION__: JSON.stringify(soundVersion()) },
  server: { host: '127.0.0.1', port: Number(process.env.LAB_PORT ?? 5320), strictPort: true },
  clearScreen: false,
});
