# Development

Needs Node 20.19 or newer (22+ recommended). Clip preparation also needs Python 3 with numpy, and ffmpeg on the `PATH`.

```sh
npm install
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server |
| `npm run dev:phone` | HTTPS dev server on the LAN for testing on a phone |
| `npm run check` | Type check, including Svelte files |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Production build in `dist/` |
| `npm run preview` | Serve the build locally |
| `npm run icons` | Regenerate `public/` icons from `design/icon.svg` |
| `npm run demo` | Record the animation in `README.md` (see README animation) |
| `npm run docker:export` | Build the container image and save it as a `.tar` |
| `npm run lab` | Sound lab at http://localhost:5320 (see Sound lab) |
| `npm run lab:round -- <n>` | Render a lab round and keep the sounds that changed |

`check`, `test` and `build` must pass before a change is done.

## Testing on a phone

1. Run `npm run dev:phone`. It prints a `https://<lan-ip>:5173` address.
2. Open that address on the phone (same Wi-Fi). Accept the self-signed certificate warning once.
3. Use the `https://` address. Plain `http://` on the HTTPS port gives `SSL_ERROR_RX_RECORD_TOO_LONG` in Firefox.

HTTPS is needed because browsers only allow the Media Session, service workers and installing on secure origins (localhost excepted).

The service worker exists only in builds. To test install and offline: `npm run build`, then `npm run preview -- --host` and open it over HTTPS (for example through the deployed site).

Checks to run on a real device before a release:

- Screen locked for 30+ minutes in Firefox on Android: sound keeps playing.
- Lock-screen title and play/pause work. If they do not show, the browser does not see the page as playing media, and will stop it with the screen off; on a computer, the tab's speaker icon should show too.
- Drag the playhead back by its handle with a finger: it plays from there, and goes live again where it left off.
- Load a downloaded timeline, play it and lock the screen shortly before its end: it goes live without a gap.
- Playback recovers after a phone call or another app takes audio.
- Pause, scroll to the bottom, press a sound on the timeline, then Done: the playback panel stays.
- Left/right placement is audible on headphones.
- In airplane mode the installed app starts and plays.

## Icons

Interface icons come from `@lucide/svelte`, pinned to 1.96.0: 1.97.0 was published without its `dist/icons` files, so every import fails. Check the files are there before moving the pin. Import each icon on its own (`import Plus from '@lucide/svelte/icons/plus'`).

For the app icon, edit `design/icon.svg`, run `npm run icons`, then open `design/icon-preview.html` to check the generated icons at every size, light and dark (Firefox shows both colourings of the favicon). Keep the ids the script relies on (`#bg`, `#art`, `#light`). If the eyes move, move the lit ones in `CatIcon.svelte` too, by their place in the generated `public/icon.svg`. When the artwork changes, also rename the install icons (`app-*.png`) in `scripts/icons.mjs`, the manifest and the preview: Firefox on Android stores icons by address and may keep using the old file.

## README animation

`npm run demo` records `design/demo.avif`, about 20 seconds of the real app, in a little over a minute. Run it after the interface changes. It makes its own build in a temporary folder. It needs Chrome or Edge, and ffmpeg with SVT-AV1 on the `PATH`. `npm run demo -- other.avif` writes elsewhere, to compare.

What it shows is in `action` in `scripts/demo.mjs`: looking along the cassettes and reading the back of one, and last choosing another mix. It is one recording without cuts, and steps that swap the whole screen are kept to the end, as they are hard to follow. Dialogs fade in and out in it, which they do not in the app. It stops with an error if a control was renamed or is covered. The window size, frame rate and quality are constants at the top. The mouse is drawn as a plain dot.

Readers who ask for less motion see `design/screenshot.webp` instead, which is taken by hand.

## Fonts

The fonts in `src/assets/fonts` are cut down to the letters needed. `patrick-hand.woff2` is Patrick Hand (`ofl/patrickhand` in [google/fonts](https://github.com/google/fonts)), Latin only. To make it again from `PatrickHand-Regular.ttf`:

```sh
uvx --from 'fonttools[woff]' pyftsubset PatrickHand-Regular.ttf --unicodes='U+0020-007E,U+00A0-024F,U+0259,U+02BC,U+02C6-02DD,U+0300-0304,U+0306-030C,U+0326-0328,U+1E80-1E85,U+1E9E,U+1EF2-1EF3,U+2013-2014,U+2018-201A,U+201C-201E,U+2020-2022,U+2026,U+2030,U+2032-2033,U+2039-203A,U+20AC,U+2116,U+2122,U+2212' --layout-features='*' --flavor=woff2 --output-file=patrick-hand.woff2
```

The others are made the same way:

- `dinish.woff2`: [DINish](https://github.com/playbeing/dinish), from `fonts/ttf/variable/DINish[slnt,wdth,wght].ttf`, Latin and the Cyrillic letters listed for Caveat. First fix its width, which matches the lettering to Bahnschrift SemiCondensed: `uvx fonttools varLib.instancer 'DINish[slnt,wdth,wght].ttf' wdth=85.5 slnt=0 wght=400:700 -o DINish-semi.ttf`.
- `caveat-cyrillic.woff2`: [Caveat](https://github.com/googlefonts/caveat) (`ofl/caveat`), all weights, only the Cyrillic letters Patrick Hand lacks: `--unicodes='U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116'`.

## Recordings

1. Propose recordings with link, author and licence (CC0, CC BY or public domain only) and get approval.
2. Download the originals into `input/sources/<kind>/` (gitignored; Freesound needs a login). See `input/` below.
3. Add a `Source` entry in `scripts/prepare_clips.py`: voice ID, file, mode, author, URL, licence. Modes set detection and filters: `song`, `call` and `drum`, plus ones tuned for a single recording such as `frog-croak`. To pick ranges by hand, list them in `cuts`. For a kept candidate, `keep` lists the clip numbers the listener kept and `clean` ships the cleaned versions (`loudness` sets how loud the clips are, for drones that stand out; `clean_band`, `clean_depth` and `clean_window` change how). A voice that is not a bird can take several recordings: list a `Source` for each under the same voice, and their clips are numbered one after another.
4. Run `python -I scripts/prepare_clips.py input`. It finds phrases, calls or drumming rolls above the noise floor, keeps the cleanest (up to 8), filters, levels to about -20 dBFS RMS, and writes `public/sounds/<voice>/`, `src/data/recordings.json` and `input/review.html`, which shows how far each clip stands above the background.
5. The script prints every phrase it drops for being longer than `max_len`; raise `max_len` for that source if whole songs are dropped.
6. Listen in `input/review.html` or on the lab's Clips page (`#clips`, which measures each clip's background, takes a report or note on any clip and counts reports from `input/compositions/`), or flag clips with Report on the app's timeline. Each report (in the lab's case under `clips` in `lab/feedback.json`) gives the source file and the clip's start time in it; add that time to the source's `exclude` list and rerun.

### Candidates

Recordings proposed for the app are listed as `CANDIDATES` in `scripts/prepare_clips.py`, with licence, recordist, link, British Library ID, what to listen for (from a published description) and doubts. Download them into `input/sources/candidates/` (a Freesound preview, as `freesound-<id>-preview.ogg`, is enough to judge by, and the sounds that are not birds ship from it), then run `python -I scripts/prepare_clips.py input --candidates`. It cuts them the way the app's clips are cut into `input/candidates/<voice>/`, birds (and others where asked) each with a noise-reduced `<n>-clean.ogg` beside them (see Recordings in `DESIGN.md`), and lists them in `input/candidates/candidates.json`. It writes nothing to `src/` or `public/`; candidates not downloaded yet are reported and skipped. Sounds that are not birds are listed with `sound()`: cut by hand (`cuts`) with longer fades, cleaned only with `clean=True` and not marked as noisy. The lab's Clips page lists every clip, marks bird clips under 25 dB above the background, and takes Keep, Keep cleaned (where there is one) or Reject per clip and Keep or Reject per recording. A kept recording becomes a `Source` only after that: move its file to the folder of its kind in `input/sources/`, take it out of `CANDIDATES` and give the `Source` the same mode, `max_len`, `cuts` and fades, so the clip numbers match.

On Commons, most British Library recordings of European birds are CC BY-SA 4.0, which the policy does not allow; the CC BY 4.0 ones carry permission ticket 2016091410010407. The packs in `input/packs/` say only "© The British Library Board", so a species found only there cannot be used.

The script finds each original by its file name anywhere under `input/sources/` or `input/packs/`, so files can move between folders without changing `Source.file`. A missing or duplicated name stops it before it writes anything.

`creak` mode cuts the recording into knocks and stretches of bass groan and arranges them into sways, so its clips have no start time in the original.

`MATERIALS` lists recordings that are cut into pieces for rain, dripping, stream, trickle, cooking pot, leaves, footsteps, the campfire's wood, crickets and cicadas; the app arranges them, so they are never looped.

### `input/`

Gitignored, on this computer only. Originals are moved here, never changed.

- `sources/{birds,frogs,insects,trees,rain,human,wind}/`: recordings in use
- `sources/candidates/`: recordings proposed for review (see Candidates)
- `sources/unused/`: downloaded but not used (chaffinch, woodpecker and others that background noise ruled out)
- `packs/{bl-birds,bl-seaside,bl-wild-places}/`: sound packs as downloaded
- `reference/`, `rounds/`, `compositions/`, `synth/`, `venv/`: lab audio, compositions and Python setup (see the sound lab and Synthesised sounds)
- `review.html`: written by `prepare_clips.py`
- `candidates/`: candidate clips and `candidates.json`, written by `prepare_clips.py --candidates`

`drum` mode keeps only noise-like, strongly periodic stretches and low-passes at 4 kHz, so birdsong between knocks is mostly dropped. Voices whose sources and settings have not changed are skipped. When every original is present, clip folders of voices no longer listed (removed or renamed) are deleted.

To make a new voice playable, add its definition to `src/data/sounds.ts` with the same ID as in `src/data/catalogue.ts`.

## Sound lab

The lab is where the listener and agents work on the sounds together: rounds of changes to listen to and rate, analysis of any version beside real recordings, the agent's questions, and how whole modes and recorded clips hold up. `lab/NOTES.md` has the method and lessons for agents.

### Starting it

`npm run lab` serves it at http://localhost:5320, reachable from this computer only. It is a Svelte app on its own Vite server (`lab/vite.config.mjs`, with the local API in `lab/server.mjs`). The page picks up new rounds, scores, questions, audio and compositions by itself when they are written.

Everything you enter (ratings, notes, finished marks, pinned notes, answers, verdicts on candidates, reports and notes on clips) is saved to `lab/feedback.json` as you go. Commit it with the round.

To try it out without touching the real files, set `LAB_PORT`, `LAB_FEEDBACK` (another file to save to), `LAB_COMPOSITIONS` (another folder of compositions) or `LAB_CANDIDATES` (another folder of candidates). A second lab beside a running one needs `--bypass-lock`.

### Pages

A number on a tab is what waits for you there: sounds to rate in a round, questions to answer, candidates to decide. A round counts only sounds whose version is still the current one, not rated or finished since.

- **Rounds** (`#round/<n>`): what changed in the round, each changed sound with its player, scores and your feedback form, the agent's questions for the round, and the unchanged sounds below. Sounds not rated yet are marked in amber, with a button to jump to the next. A review round (`review` in `lab/rounds.json`) starts afresh: every sound has an open card with a real recording beside it, finished marks from before no longer count, and what you said before, the changes and the scores appear once you rate it. The meaning of each rating (`scale`) is shown under the buttons.
- **All sounds** (`#sounds`): how many sounds are finished, open, waiting for you or retired. A grid of every sound by round shows your rating, finished marks, notes and new versions; hover for what was said and scored, click to open that version in the viewer. Charts show your average rating and the finished sounds over the rounds, and set your ratings against the judge's margin, closeness to real recordings, spectrum distance, spikes or the agent's own rating, with the correlation.
- **A sound** (`#sound/<id>`): its ratings over the rounds (yours and the agent's) and the judge's scores of each version, with a panel for the round you point at, then its whole history.
- **Questions** (`#questions`): the agent's questions, from `lab/questions.json`. Listen to each option at the same moment, matched in loudness and looped round the stretch asked about, stop to start again from the beginning, then choose one, no difference or can't tell, and add a note. Blind questions letter the options in a fixed shuffled order and show which was which once you choose.
- **Sessions** (`#sessions`): how a whole mode's calls fall in time. A mode is played out without sound by the app's own scheduler (`src/audio/scheduler.ts`, with gusts gating creaks as in the engine) for 10 to 60 minutes; the same run number gives the same result. Compositions downloaded from the app's timeline show the same way: put them (`.bit`, or `.json` from earlier versions) in `input/compositions/` or open one from the page. A `.bit` file is gzipped JSON; `gzip -dc < file.bit` prints it. Each has a timeline in five-minute strips with a row per voice, notes and reported clips; the share of time with a call sounding or overlapping and the longest silence; and per voice the calls a minute, gaps and bouts. Play from any moment, or click a recorded call to hear it alone. A composition plays whole, as it did in the app, through the app's own engine, and stops at its end. Simulated modes, and compositions from before the app kept what that takes, play only their recorded calls, each at its group's level and position.
- **Clips** (`#clips`): first the candidates, recordings proposed for the app: each with its source, licence, what to listen for and doubts, its clips to hear as cut (some also cleaned), and Keep or Reject per clip and per recording. The page opens on those that need you, marked in amber: no verdict yet, or kept without saying whether to use the cleaned version. Filter by Kept, Rejected or All and by group; a card you have just decided stays until you change the filter. **In the app** has every recorded clip with its length, how far the call stands above its background (flagged under 20 dB), its start in the source and how often it was reported in the compositions, with filters by group and for noisy or noted ones. Report marks a clip as something wrong, and Note says what you heard; they stay with the clip when clips are numbered again, and those on clips no longer in the app are listed on top until removed.
- **Lessons** (`#notes`): `lab/NOTES.md`.

### Viewer

Every player links to the viewer. On a round's cards and the questions it opens inside the card, one at a time, with the charts and checks folded away; Ctrl + click, or "Open on its own page", opens the full page instead. Going back from there returns to where you were in the review. Its address is `#view/<sound>/<sources>`, for example `#view/water-running-trickle/7+6+stream~187293.wav`, optionally followed by a moment or stretch (`/12.5` or `/12.5-15`). It stacks up to four versions and real recordings from `input/reference/` on one time line, with a shared zoom, playhead and pointer line. Each lane has a waveform (amplitude, or decibels to show quiet noise) and a spectrogram (octaves or even frequencies).

- Click to jump, drag to loop a stretch, Ctrl + scroll or pinch to zoom, Shift + scroll or the overview to move along.
- Keys: Space plays and pauses, 1 to 4 switch between the sounds at the same moment (S goes back), + and − zoom, 0 shows the whole sound, Esc stops looping, the arrows move the playhead.
- Switching crossfades in 15 ms, matched in loudness (BS.1770, in LUFS; quiet ones turned up as far as their peaks allow, louder ones down to meet them) unless matching is off.
- Listen to the lows (below 200 Hz, as in the critic's `lows`), mids or highs alone, at a quarter to twice the speed.
- Pin a note to the playhead or to the loop of the sound you are listening to. It shows as a numbered mark on that waveform, in a list under the lanes that jumps back to it, and in the sound's history.

Below the lanes:

- **Over time:** each sound's loudness, floor (the bed under the events) and brightness on the same time line. Spikes are marked on the waveforms, with a button to jump to the next.
- **Average spectrum** of each sound (whole, the stretch in view or the loop), with a table by octave band.
- **Checks against real recordings:** the critic's eight checks for each sound (whole or the loop) beside the real recordings' range, and the judge's scores beside each version. One button measures every real recording of the kind, to see each as a dot, and to get ranges where the critic has none cached.
- **Levels:** length, loudness, RMS and peak.

The checks are measured in the browser (`lab/src/lib/critic.ts`) the way `scripts/critic.py` measures them; a test holds the port to the Python values and constants, so change both together. Spectrograms and measurements run in a worker (`lab/src/lib/analysis.worker.ts`).

### Files

- Written by agents: `lab/rounds.json` (rounds, what changed, the agent's own ratings), `lab/scores.json` (`scripts/judge_sounds.py`), `lab/critic.json` (`scripts/critic.py`), `lab/questions.json`, `lab/NOTES.md`.
- Written by the lab: `lab/feedback.json`. Never edit it by hand.
- On this computer only (gitignored): round audio in `input/rounds/<n>/`, real recordings in `input/reference/<kind>/`, compositions in `input/compositions/` (they name the browser).

## Synthesised sounds

Work on these in rounds: change, render, score, listen, in the sound lab. `lab/NOTES.md` has the method and lessons.

Python setup, once (about 3 GB, plus the model on first use):

```
uv venv -p 3.12 input/venv
uv pip install -p input/venv/Scripts/python.exe --torch-backend=auto -r scripts/requirements-sound.txt
```

Run the `python` commands below with `input/venv/Scripts/python.exe`.

1. `node scripts/render_sounds.mjs input/synth/after brook` writes 40 s of each matching sound as WAV, with the same filter and drift as in the app. It needs ffmpeg. Without names it renders all of them; run it for a few names at a time in parallel to save time.
2. `python scripts/judge_sounds.py input/reference input/synth/before input/synth/after --only brook` compares renders with real recordings and with descriptions, using an audio recognition model (CLAP). `margin` should be above 0 (it sounds more like the wanted thing than like static or a video game) and `ref` close to 1. Add `--plot <dir>` for spectrograms beside a real recording. The start of the script explains every number and lists what it needs.
3. `python scripts/critic.py input/reference input/rounds --round 7 --json lab/critic.json` checks a round against the lessons in `lab/NOTES.md` (spikes, flattened peaks, brightness wobble, fixed pitches, short echoes, depth, hiss, loudness swing), with the real recordings' range as the pass mark. `--calibrate` compares the checks with the listener's ratings. Candidates in `input/synth/<dir>/<number>/` can be checked the same way.
4. `python scripts/plot_sounds.py out.png 8 a.wav@2 b.wav` draws 8 s of each file above each other, the first from second 2.
5. `npm run lab:round -- 5` renders everything for round 5, keeps what changed in `input/rounds/5/` and lists it.
6. Listen. The scores catch hiss, clicks and wrong colour; they do not replace ears.

`input/reference/<kind>/` holds real recordings per kind of sound (clips from the FSD50K and ESC-50 research sets). They are only measured: never commit or ship them.

## Deployment

The app is published on GitHub Pages at https://filcuk.github.io/birdie/. `.github/workflows/deploy.yml` checks, tests, builds and publishes `dist/` when a version tag is pushed.

One-time setup, in the repository settings:

1. Under Pages, set the source to **GitHub Actions**.
2. Under Environments → `github-pages` → Deployment branches and tags, add a tag rule `v*`. Without it only the default branch may deploy, and runs started by a tag are rejected.

To release, on an up-to-date `main` with nothing uncommitted (use `patch` or `major` instead of `minor` as needed):

```sh
npm version minor -m "chore(release): v%s"
git push --follow-tags origin main
```

`npm version` raises the version in `package.json`, commits it and tags the commit. Do not tag by hand. If `package.json` is behind the latest tag, give the version explicitly (`npm version 1.2.0 …`). Agents follow the same steps in the `release` skill (`.claude/skills/release/SKILL.md`). To publish `main` again without a new version, start the workflow by hand: Actions → Deploy → Run workflow.

The app shows the latest git tag beside its title, read when Vite starts (`scripts/app-version.mjs`), so restart the dev server after tagging. Commits after a tag still show that tag. Where there is no git history, set `BIRDIE_VERSION`, as `npm run docker:export` does.

The build uses relative paths (`base: './'`), so it also works from any other static host: upload the contents of `dist/`. The host must serve HTTPS for install and offline.

### Docker

The container image is the alternative to GitHub Pages, for hosting the app yourself.

`npm run docker:export` builds `ghcr.io/filcuk/birdie` from the working tree and saves it to a file. The image is tagged `latest` and with the latest git tag, for example `v0.1.0` in `birdie-v0.1.0.tar`. Without a git tag it is only `latest`, in `birdie-latest.tar`.

To run it on another host, copy the `.tar` and `docker-compose.yml` there, then:

```sh
docker load -i birdie-v0.1.0.tar
docker compose up -d --no-build
```

The app is served on port 8080 over plain HTTP; put a reverse proxy with HTTPS in front of it. Compose runs `latest`; to pin a version, change the tag in `image`. The image is built for `linux/amd64`; for an ARM host, change `platform` in `docker-compose.yml` before exporting.
