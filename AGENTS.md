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
- `npm run icons`: regenerate `public/` icons from `design/icon.svg`

`check`, `test` and `build` must pass before a change is done.

## Conventions

- Keep audio timing logic pure (inject randomness and the clock) so it can be unit tested. Web Audio calls stay in thin wrappers.
- Calls are queued about 90 seconds ahead on the audio clock, because JavaScript timers are throttled while the screen is locked.
- Recordings: CC0, CC BY or public domain only. Propose each one with its link and licence and wait for approval before adding it. Never generate or invent icons, images or sounds that stand in for final assets.
- Commit messages follow Conventional Commits.

## Mix model

- The catalogue (`src/data/catalogue.ts`) holds *groups*, each with *voices* (channels). Each bird species is a group (Robin: Song, Chirp); every other category is one group (Wind: Breeze, Gusts, …). Categories: wind, trees, water, birds, frogs, insects. A voice is a `bed` (continuous) or a `call` (comes and goes).
- The mix is a list of group copies. The same group can be added several times ("Robin", "Robin 2"); each copy has its own ID (`birds-robin#2`), one volume (0–100), a fixed left/right position for its calls, and a setting per voice: off, low, moderate, frequent for calls (engine rate 0/30/65/100), off or on for beds.
- `engineVoices()` in `src/state/mix.ts` turns the mix into engine voices keyed `<group copy>/<voice>`; the player store syncs the engine to that list after every change.
- A voice is playable when `src/data/sounds.ts` has an engine definition with the same ID. Voices that cannot play yet are folded under "coming later" in the group card and stay silent.
- Modes (`src/data/modes.ts`: Forest, Pond) are ready-made mixes. Choosing one replaces the groups; any edit makes the mix custom (`mode: null`). Leaving a custom mix for a mode stashes it in `custom`, and the Custom chip restores it. The app starts in Forest. The lock-screen title shows the mode.
- The mix, mode, stashed custom mix and master volume persist in `localStorage` (`birdie.mix.v2`; the older per-voice format is ignored).
- Category colours are CSS variables (`--cat-<id>`) in `src/App.svelte`, light and dark. They were checked as a set with the dataviz palette validator; wind is a slate gray by request, which the validator's chroma check flags. Every colour is shown next to a text label, so no meaning depends on colour alone.

## Audio design

- Beds are synthesised: a seamless 30 s generated texture through a filter whose frequency and level drift at random. Calls are short clips played at random intervals with small changes in pitch, level and pan.
- Calls use approved recordings. Great tit and chaffinch calls have none yet, so a synthesised chirp stands in.
- Signal path: voice source → voice gain → category bus (with a level meter for the visualiser) → master gain → fade gain → limiter → output.
- Output goes through an `<audio>` element by default (`route: 'element'`), since reports suggest a bare Web Audio graph can be suspended on Android with the screen off. `route: 'direct'` stays available as a fallback.
- Calls and bed drift are queued about 90 seconds ahead on the audio clock. A frequency change cancels that voice's unstarted calls and plans them again. Voices fade in and out when added to or removed from a playing mix.
- There is exactly one engine, owned by `player` in `src/state/player.svelte.ts`. It lives in a module, not a component, so re-created components still see what is actually playing. Components never create engines. When the player or engine module is hot-reloaded, the old player is disposed (audio stops) and a fresh one starts, so stale code never keeps running.

## Layout

- `src/audio/curves.ts`: slider to gain and rate to call gap
- `src/audio/scheduler.ts`: pure call queue (`CallQueue`), clip choice, timing variation
- `src/audio/modulation.ts`: pure drift queue (`DriftQueue`) for bed filter and level
- `src/audio/engine.ts`: Web Audio graph, voices added and removed live, category level meters, play/pause fades, output route, interruption handling
- `src/audio/media-session.ts`: lock-screen title and controls
- `src/synth/`: pure sample generation: `beds.ts` (wind, leaves, water), `calls.ts` (bird stand-ins), `util.ts` (noise, seeded random, loop crossfade)
- `src/data/catalogue.ts`: categories, groups and every voice the user can add
- `src/data/modes.ts`: Forest and Pond
- `src/data/sounds.ts`: engine definitions for playable voices: synthesis settings, recording files and credits
- `design/icon.svg`: app icon source (edit this, then `npm run icons`); `design/icon-preview.html` previews concepts at every size
- `src/data/recordings.json`: generated list of recorded clips and credits; do not edit by hand
- `scripts/prepare_clips.py`: cuts approved recordings into clips (see Recordings below)
- `public/sounds/<voice>/`: generated clips (mono Opus)
- `src/state/mix.ts`: pure channel list logic, frequency mapping, saving and loading
- `src/state/player.svelte.ts`: the app-wide player store (engine plus reactive mix state)
- `src/state/activity.ts`: pure helpers for what is sounding, the recent-calls log and clip reports
- `src/components/`: `Visualiser` (live stacked area per category with legend), `GroupCard` (one volume, a row per voice; the card lights up in its category colour while any voice sounds, and each voice's dot while it sounds), `VoicePicker` (adds groups), `ModePicker` (mode chips), `Credits` (recordings with author, link and licence; synthesised sounds), `ActivityLog` (recent calls with Replay and Report buttons, copyable report list)

## Install and offline

- `public/manifest.webmanifest` and the icons in `public/` are hand-made; `vite-plugin-pwa` is set to `manifest: false` so it does not replace them.
- `vite-plugin-pwa` generates `sw.js` at build time and precaches the app shell, icons and every clip in `public/sounds/` (about 1.5 MB). Bed sounds are generated in the browser, so they need no files.
- Updates install in the background (`registerType: 'autoUpdate'`) and take over on the next launch, so playback is never interrupted.
- The service worker only exists in builds (`npm run build` + `npm run preview`), not in `npm run dev`. Install and offline need HTTPS (or localhost).

## Recordings

1. Propose recordings with link, author and licence (CC0, CC BY or public domain only); wait for approval.
2. The user downloads the originals into `input/` (gitignored; Freesound needs a login).
3. Add a `Source` entry in `scripts/prepare_clips.py` (voice ID, file, mode, author, URL, licence). Modes set detection and filters: `song`, `call` and `drum`, plus ones tuned for a single recording such as `frog-croak`. To pick ranges by hand, list them in `cuts`.
4. Run `python -I scripts/prepare_clips.py input`. It finds phrases, calls or drumming rolls above the noise floor, keeps the cleanest (up to 8), filters, levels to about -20 dBFS RMS, and writes clips, `src/data/recordings.json` and `input/review.html`. The review page shows how far each clip stands above the background.
5. The user listens in `input/review.html`, or flags clips with Report in the app's activity log and pastes the copied report. Each report gives the source file and the clip's start time in it; add that time to the source's `exclude` list and rerun.

`drum` mode keeps only noise-like, strongly periodic stretches and low-passes at 4 kHz, so birdsong between the knocks is mostly dropped.

## Current state

First pass of the interface: play/pause, master volume, live visualiser, voice channels and the add-a-sound picker. Playable today: breeze, rustling leaves, rushing stream; recorded blackbird, robin, great tit and wren song, blackbird, robin and wren calls, frog croak, chirp, squeak and bellow, creaking wood, dripping, grasshopper and bumblebee; synthesised stand-in chirps for great tit and chaffinch calls. Chaffinch song and both woodpecker voices have no sound: their recordings were removed for background noise (see `TODO.md`). Modes, credits and offline support are in. Still to come: docs and deployment.
