# AGENTS.md

Birdie is a browser app that plays a natural, non-repeating soundscape for indoor cats. The user picks a mode (Forest, Pond), adjusts sliders if they want, presses play and locks the phone.

## Priorities

- Android Chrome on a phone or tablet is the main target. Sound must keep playing with the screen locked. iOS is best effort.
- v1 is ambience only. Ideas for later go in `TODO.md`.

## Stack

Vite, TypeScript, Svelte 5 (runes), the native Web Audio API and Vitest. Static output with no backend. TypeScript is pinned to 6.x because `svelte-check` support for TypeScript 7 is still experimental.

## Commands

- `npm run dev`: local dev server
- `npm run dev:phone`: HTTPS dev server on the LAN (self-signed certificate) for testing on a phone
- `npm run check`: type check, including Svelte files
- `npm test`: unit tests
- `npm run build`: production build in `dist/`

`check`, `test` and `build` must pass before a change is done.

## Conventions

- Keep audio timing logic pure (inject randomness and the clock) so it can be unit tested. Web Audio calls stay in thin wrappers.
- Calls are queued about 90 seconds ahead on the audio clock, because JavaScript timers are throttled while the screen is locked.
- Recordings: CC0 or CC BY only. Propose each one with its link and licence and wait for approval before adding it. Never generate or invent icons, images or sounds that stand in for final assets.
- Commit messages follow Conventional Commits.

## Current state

The app is a temporary lock-screen test page (`src/locktest/`) that compares two output routes: direct to the `AudioContext` output, or through an `<audio>` element. The audio engine is built on whichever route passes. The test page is removed or moved out of the way once the engine exists.
