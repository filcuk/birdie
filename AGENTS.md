# AGENTS.md

Birdie is a browser app that plays a natural, non-repeating soundscape for indoor cats. The user picks a mode (Forest, Pond), adjusts sliders if they want, presses play and locks the phone.

## Priorities

- Firefox on Android (phone or tablet) is the main target; Chrome is secondary. Sound must keep playing with the screen locked. iOS is best effort.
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

## Audio design

- Beds (wind, leaves, water) are synthesised: a seamless 30 s generated texture through a filter whose frequency and level drift at random. Calls (bird species, frogs) are short clips played at random intervals with small changes in pitch, level and pan.
- Frogs are synthesised. Birds use approved recordings; until then a synthesised chirp stands in. Start simple and improve the synthesis over time.
- Sliders run 0–100. For a bed the slider sets level; for a species it sets both level and how often it calls, and 0 means off.
- Signal path: source → per-call gain → per-call pan → per-sound gain → master gain → fade gain → limiter → output.
- Output goes through an `<audio>` element by default (`route: 'element'`), since reports suggest a bare Web Audio graph can be suspended on Android with the screen off. `route: 'direct'` stays available as a fallback.
- Calls and bed drift are queued about 90 seconds ahead on the audio clock. A slider change cancels that species' unstarted calls and plans them again.

## Layout

- `src/audio/curves.ts`: slider to gain and slider to call rate
- `src/audio/scheduler.ts`: pure call queue (`CallQueue`), clip choice, timing variation
- `src/audio/modulation.ts`: pure drift queue (`DriftQueue`) for bed filter and level
- `src/audio/engine.ts`: Web Audio graph, play/pause fades, output route, interruption handling
- `src/audio/media-session.ts`: lock-screen title and controls
- `src/synth/`: pure sample generation: `beds.ts` (wind, leaves, water), `calls.ts` (frogs, bird stand-ins), `util.ts` (noise, seeded random, loop crossfade)
- `src/data/sounds.ts`: sound manifest: synthesis settings, bird recording files and credits

## Current state

Beds and frogs are synthesised; birds are still stand-in chirps until recordings are approved. `src/App.svelte` is a temporary dev page with one slider per sound; the real interface replaces it later.
