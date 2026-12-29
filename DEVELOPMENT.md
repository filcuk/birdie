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
5. Listen in `input/review.html`, or flag clips with Report in the app's activity log. Each report gives the source file and the clip's start time in it; add that time to the source's `exclude` list and rerun.

`drum` mode keeps only noise-like, strongly periodic stretches and low-passes at 4 kHz, so birdsong between knocks is mostly dropped. Voices whose sources and settings have not changed are skipped. When every original is present, clip folders of voices no longer listed (removed or renamed) are deleted.

To make a new voice playable, add its definition to `src/data/sounds.ts` with the same ID as in `src/data/catalogue.ts`.

## Deployment

`.github/workflows/deploy.yml` builds, checks, tests and publishes `dist/` to GitHub Pages. It runs only when started by hand (Actions → Deploy → Run workflow).

One-time setup: in the repository settings, under Pages, set the source to **GitHub Actions**.

The build uses relative paths (`base: './'`), so it also works from any other static host: upload the contents of `dist/`. The host must serve HTTPS for install and offline.
