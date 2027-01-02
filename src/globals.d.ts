/// <reference types="vite-plugin-pwa/vanillajs" />

/** Latest git tag, or null without one, set by Vite when it starts (see scripts/app-version.mjs). */
declare const __APP_VERSION__: string | null;
/** Fingerprint of the sounds, set by Vite when it starts (see scripts/sound-version.mjs). */
declare const __SOUND_VERSION__: string;
