import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:phone` serves over HTTPS on the LAN so a phone can open it
// (Media Session and install features need a secure context).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [svelte(), ...(mode === 'phone' ? [basicSsl()] : [])],
  test: {
    include: ['src/**/*.test.ts'],
  },
}));
