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
| `npm run docker:export` | Build the container image and save it as a `.tar` |

`check`, `test` and `build` must pass before a change is done.

## Testing on a phone

1. Run `npm run dev:phone`. It prints a `https://<lan-ip>:5173` address.
2. Open that address on the phone (same Wi-Fi). Accept the self-signed certificate warning once.
3. Use the `https://` address. Plain `http://` on the HTTPS port gives `SSL_ERROR_RX_RECORD_TOO_LONG` in Firefox.

HTTPS is needed because browsers only allow the Media Session, service workers and installing on secure origins (localhost excepted).

The service worker exists only in builds. To test install and offline: `npm run build`, then `npm run preview -- --host` and open it over HTTPS (for example through the deployed site).

Checks to run on a real device before a release:

- Screen locked for 30+ minutes in Firefox on Android: sound keeps playing.
- Lock-screen title and play/pause work.
- Playback recovers after a phone call or another app takes audio.
- Left/right placement is audible on headphones.
- In airplane mode the installed app starts and plays.

## Icons

Edit `design/icon.svg`, check it in `design/icon-preview.html`, then run `npm run icons`.

## Recordings

1. Propose recordings with link, author and licence (CC0, CC BY or public domain only) and get approval.
2. Download the originals into `input/` (gitignored; Freesound needs a login).
3. Add a `Source` entry in `scripts/prepare_clips.py`: voice ID, file, mode, author, URL, licence. Modes set detection and filters: `song`, `call` and `drum`, plus ones tuned for a single recording such as `frog-croak`. To pick ranges by hand, list them in `cuts`.
4. Run `python -I scripts/prepare_clips.py input`. It finds phrases, calls or drumming rolls above the noise floor, keeps the cleanest (up to 8), filters, levels to about -20 dBFS RMS, and writes `public/sounds/<voice>/`, `src/data/recordings.json` and `input/review.html`, which shows how far each clip stands above the background.
5. Listen in `input/review.html` or on the lab's Clips page (`#clips`, which measures each clip's background and counts reports from `input/compositions/`), or flag clips with Report on the app's timeline. Each report gives the source file and the clip's start time in it; add that time to the source's `exclude` list and rerun.

`creak` mode cuts the recording into knocks and stretches of bass groan and arranges them into sways, so its clips have no start time in the original.

`MATERIALS` lists recordings that are cut into pieces for the synthesised rain and dripping; the app arranges them, so they are never looped.

`drum` mode keeps only noise-like, strongly periodic stretches and low-passes at 4 kHz, so birdsong between knocks is mostly dropped. Voices whose sources and settings have not changed are skipped. When every original is present, clip folders of voices no longer listed (removed or renamed) are deleted.

To make a new voice playable, add its definition to `src/data/sounds.ts` with the same ID as in `src/data/catalogue.ts`.

## Synthesised sounds

Work on these in rounds: change, render, score, listen. `lab/NOTES.md` has the method and lessons.

`npm run lab` starts the sound lab at http://localhost:5320, on this computer only: every round with before and after, ratings and notes, and the history of each sound. Feedback is saved to `lab/feedback.json`. Commit it with the round. It is a Svelte app on its own Vite server (`lab/vite.config.mjs`); the page picks up new rounds, scores and audio by itself when agents write them. `LAB_PORT`, `LAB_FEEDBACK` (another file to save to) and `LAB_COMPOSITIONS` (another folder of compositions) are for trying it out without touching the real feedback.

All sounds (`#sounds`) is the dashboard: how many sounds are finished, open, waiting for you or retired; a grid of every sound by round, coloured by your rating, with finished marks, notes and new versions (hover for what was said and scored, click to open that version in the viewer); your average rating and the finished sounds over the rounds; and your ratings set against the judge's margin, closeness to real recordings, spectrum distance, spikes or the agent's own rating, with the correlation. Each sound's page charts the same over the rounds: your ratings and the agent's, then the judge's scores of each version, with a panel saying what happened in the round you point at.

In the viewer, pin a note to the moment at the playhead, or to the loop, of the sound you are listening to: it shows as a numbered mark on that waveform and in the list under the lanes, which jumps back to it, and in the sound's history. An address can open the viewer at a moment or a stretch: `#view/<sound>/<sources>/12.5` or `/12.5-15`. Questions (`#questions`, and at the top of their round) are the agent's: listen to each option at the same moment, matched in loudness and round the stretch asked about, then choose one, no difference or can't tell, and add a note. Blind questions letter the options in a steady shuffled order and show which was which once you choose. Agents write them to `lab/questions.json`.

Sessions (`#sessions`) show how a whole mode's calls fall in time. A mode is played out without sound by the app's own scheduler (`src/audio/scheduler.ts`, with gusts gating creaks as in the engine), for 10 to 60 minutes; each run differs only by chance, and the same run number gives the same result. Compositions downloaded from the app show the same way: put them in `input/compositions/` (the lab watches it) or open one from the page. Each session has a timeline in five-minute strips with a row per voice, its notes and reported clips, the share of time with a call sounding or overlapping, the longest silence, and per voice the calls a minute, gaps and bouts. Play the calls from any moment, each at its group's level and place; beds and synthesised calls play only in the app. Clips (`#clips`) lists every recorded clip with its length, how far the call stands above its background (flagged under 20 dB), its start in the source and how often it was reported.

Every player links to the viewer (`#view/<sound>/<sources>`, for example `#view/water-running-trickle/7+6+stream~187293.wav`). It stacks up to four versions and real recordings from `input/reference/` on one time line, with a shared zoom, playhead and pointer line. Each lane has a waveform (amplitude, or decibels to show quiet noise) and spectrogram (octaves or even frequencies). Click to jump, drag to loop a stretch, Ctrl + scroll or pinch to zoom, and use the overview to move along. Listen to the lows (below 200 Hz, as in the critic's `lows`), mids or highs alone, at a quarter to twice the speed. Keys 1 to 4 switch between the sounds at the same moment with a 15 ms crossfade, turned down to the quietest one's loudness (BS.1770, in LUFS) unless matching is off. Below the lanes are the average spectrum of each sound (whole, the stretch in view or the loop) with a table by octave band, and the levels: length, loudness, RMS and peak. Over time, it charts each sound's loudness, floor (the bed under the events) and brightness on the same time line; spikes are marked on the waveforms, with a button to jump to the next. Below, the critic's eight checks for each sound (the whole, or the loop) sit beside the real recordings' range, and the judge's scores beside each version; one button measures every real recording of the kind, to see each as a dot (and to get ranges where the critic has none cached). The checks are measured in the browser (`lab/src/lib/critic.ts`) the way `scripts/critic.py` measures them; a test holds the port to the Python values and constants, so change both together. Round cards link to before and now side by side. Spectrograms and measurements are worked out in a worker (`lab/src/lib/analysis.worker.ts`).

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

`.github/workflows/deploy.yml` builds, checks, tests and publishes `dist/` to GitHub Pages. It runs only when started by hand (Actions → Deploy → Run workflow).

One-time setup: in the repository settings, under Pages, set the source to **GitHub Actions**.

The build uses relative paths (`base: './'`), so it also works from any other static host: upload the contents of `dist/`. The host must serve HTTPS for install and offline.

### Docker

`npm run docker:export` builds `ghcr.io/filcuk/birdie` from the working tree and saves it to a file. The image is tagged `latest` and with the latest git tag, for example `v0.1.0` in `birdie-v0.1.0.tar`. Without a git tag it is only `latest`, in `birdie-latest.tar`.

To run it on another host, copy the `.tar` and `docker-compose.yml` there, then:

```sh
docker load -i birdie-v0.1.0.tar
docker compose up -d --no-build
```

The app is served on port 8080 over plain HTTP; put a reverse proxy with HTTPS in front of it. Compose runs `latest`; to pin a version, change the tag in `image`. The image is built for `linux/amd64`; for an ARM host, change `platform` in `docker-compose.yml` before exporting.
