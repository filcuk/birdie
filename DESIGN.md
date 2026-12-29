# Design

Decisions to respect when contributing.

## Goals

- Firefox on Android (phone or tablet) is the main target; Chrome is secondary; iOS is best effort.
- Sound must keep playing with the screen locked, for hours.
- The soundscape must never sound like a loop: every call is placed, picked and varied at random.
- v1 is ambience only. Later ideas go in `TODO.md`.
- Static site, no backend, works offline.

## Mix model

- The catalogue holds *groups*, each with *voices*. Each bird species is a group (Robin: Song, Chirp), and so is each kind of water (Running water, Shore, Rain, Waterfall) and of human-made sound (Camping, City, Crowd), as they sound nothing alike; every other category is one group (Wind: Breeze, Gusts, …). Categories: wind, trees, water, birds, frogs, insects, human-made.
- A voice is a `bed` (continuous) or a `call` (comes and goes).
- The mix is a list of group copies. The same group can be added several times ("Robin", "Robin 2"). Each copy has its own ID (`birds-robin#2`), one volume (0–100), a fixed left/right position for its calls, and a setting per voice: off, low, moderate, frequent for calls (engine rate 0/30/65/100), off or on for beds.
- `engineVoices()` turns the mix into engine voices keyed `<group copy>/<voice>`; the player syncs the engine to that list after every change.
- The catalogue lists voices that cannot play yet. A voice plays when `src/data/sounds.ts` has a definition with the same ID; the rest are folded under "coming later" and stay silent.
- Each group and the master volume can be muted, which keeps the slider where it is; moving the slider unmutes. Muting is not an edit: the mode or saved mix stays selected, and saved mixes never store it. The current mix remembers it. A muted group makes no calls, but its beds still lead the sounds that follow them.
- Pressing a voice's name isolates it: only isolated voices are heard, even in a muted group. A line in the playback panel, above Play, names them and has one button to end it. Pressing a category in the chart legend isolates every switched-on voice in that category, or lets them go once they all are; Pressing a group's name on the timeline does the same for that group copy (disabled while nothing in it is on). The bar names whole categories, then whole groups of more than one voice, then single voices. Isolating is not an edit and is never stored; it ends for a voice that is switched off or removed, and altogether when another mix is chosen. Silenced beds still lead the sounds that follow them.
- Modes are ready-made mixes; saved mixes are the user's own, named. Choosing either replaces the groups. Any edit makes the mix an unsaved custom mix (`mode` and `savedId` both null); if it was edited from a saved mix, `base` remembers which, so the changes can be saved back.
- Leaving an unsaved custom mix for a mode, saved mix or New (a blank mix) puts it aside (`custom`), and the Custom chip restores it. An empty mix is never put aside, so a blank one does not replace the mix kept. Only the latest unsaved mix is kept: editing a mode or saved mix replaces the one put aside.
- Saved mixes are copies: editing never changes a saved mix until "Save changes". Deleting the playing saved mix keeps its sounds as the unsaved mix.
- The app starts in Forest. The lock-screen title shows the mode or saved mix name.
- When nothing playable is switched on, playback pauses itself and resumes when a sound is switched on again. The chart keeps what it showed.
- The current mix, its source, the unsaved mix put aside and master volume persist in `localStorage` (`birdie.mix.v2`). Saved mixes have their own key (`birdie.saved.v1`), so a broken current mix never takes them with it. Clip reports persist in `birdie.reports`.
- Stored mixes from before the water and human-made splits are migrated on load: the old single Water or Human-made group becomes one group per kind with a setting (`RENAMED_VOICES` in `src/state/mix.ts`).

## Audio

- Beds are synthesised: a seamless 30 to 60 s texture through a filter whose frequency and level drift at random. Textures with swells or events that stand out get the longer loops.
- The campfire's flame burns steadily; its life is in crisp cracks, splits, rare loud pops of damp wood and rare, varied steam.
- Water, leaves and fire are built from single events (bubbles, splashes, swishes, cracks) over a little noise. Noise alone sounds like a radio. Water is heard through its bubbles, which ring at a pitch set by their size; they hardly slide in pitch, as sliding makes them sound electronic. Bubbles come in runs at fixed places, each with its own pitch, rhythm and position.
- An event reaches both ears, a little later and quieter on the far side. Events wrap around the end of the loop.
- Textures are set to a loudness, not a peak; peaks above 0.8 are turned down over a few milliseconds, never cut off, as flattened peaks sound electronic. Whistling gets extra gain because its narrow filter removes most of the texture, and dies away twice a minute, easing off over several seconds and returning more slowly, as a non-stop whistle tires and a sudden drop sounds cut.
- Recordings are never looped. Real sounds are used as raw material: `prepare_clips.py` cuts them into single drops and short even stretches (`public/sounds/material/`), and `src/synth` arranges those at random into new sound. Rain and dripping are made this way; drops made from noise or tones sounded like a radio, a crackling speaker or a synthesiser.
- Single events stay within the sound around them: drops, swishes and splashes more than about 18 dB above it are heard as pops or jitter. Leaves are soft swishes, never ticks. Faint outdoor reflections (`Texture.space`) keep events from sounding dry.
- Each kind of water has its own make-up: bubbles lead in the brook, are faint and even in the stream, low and dull in the river, and absent from the shore and the waterfall. The stream, trickle and river change slowly and keep their colour; variety belongs to the brook.
- Creaking wood is put together from pieces of an approved recording (`arrange_creaks` in `scripts/prepare_clips.py`) and then slowed to half speed and pitch, the way a big trunk groans deep and slow. Two of its knocks take turns, fairly evenly and 20 to 60 times a second before slowing, so they almost fuse while the grain of each is still heard; slower or uneven knocks are heard one by one, like footsteps, and faster ones with a gliding pitch sound like a throat. The pitch rises and sinks only a little with the sway, catches rarely, and breaks up into its last few knocks. Each knock rings many brief, uneven wood pitches that tighten under strain (a few strong, lasting ones act like vowels), with a trace of the recording's bass groan below. Mostly a softer, lower creak follows as the trunk sways back.
- Swaying branches are six boughs of two trees. A gust crosses them, each answers in turn and rocks on by itself, with real lulls between gusts. Mostly low air; leaves only follow as a dull hush, as crisp leaf noise and single high swishes sound like plastic bags. Distance is dullness, with little echo: strong short echoes buzz at the peaks.
- The waterfall is a deep, steady roar. Heavier sheets of water swell it now and then and spray hisses up softly, so it never stands still; slaps and bubbles sound like a pool, not falling water.
- Dripping: each spot along the roof keeps to a few drops that sound alike, at its own uneven pace. Drops land on open ground, without the echo and high plink of a cave; drops that ring long and short close echoes sound like a hollow box. Drops that also ring the gutter (near 570 Hz) are left out of the material.
- Synthesised sounds are generated in workers, up to three at a time, so the page never freezes.
- Calls are short clips played at random intervals with small random changes in pitch, level and pan around the group's position.
- Calls use approved recordings, played directly. Great tit and chaffinch calls have none yet, so a synthesised chirp stands in.
- Signal path: voice source → voice gain → level meter (for the chart) → limiter (calls) or fixed gain (beds) → master gain → fade gain → peak guard → output.
- Beds skip the limiter, because it turned them down on every loud call and on their own noise peaks, which made them jitter. The peak guard only rounds off peaks above 0.8 when everything adds up.
- Output goes through an `<audio>` element by default (`route: 'element'`), since a bare Web Audio graph can be suspended on Android with the screen off. `route: 'direct'` stays as a fallback.
- JavaScript timers are throttled while the screen is locked, so calls and bed drift are queued about 90 seconds ahead on the audio clock and topped up every few seconds. The next call's time is kept between top-ups even when it lies beyond the queue; drawing it again would favour short gaps. A voice starts partway through a gap, as if it had been playing already; starting them all with a whole gap left a silence and then brought them in together. A frequency change cancels that voice's unstarted calls and plans them again.
- Some voices can follow another (`src/data/links.ts`): leaves, branches and creaking wood follow gusts, dripping follows rain. Each group copy has one switch for all its voices, on by default and stored with the mix; the card shows it while one of its voices has something to follow in another group. A leader in the same group is always followed, so it needs no switch. A following bed repeats the leader's planned level points a moment later in its own range; a following call is planned twice as densely and then thinned by the leader's level, so calls gather in the swells at about the usual rate. All of it uses queued points on the audio clock, so it holds with the screen locked. Without its leader a follower goes back to its own drift.
- Voices fade in and out when added or removed; play and pause fade too.
- Replaying a clip from the timeline ducks the mix, plays the clip centred and unvaried, then restores the mix.
- Timing logic is pure, with randomness and the clock injected, so it can be unit tested. Web Audio calls stay in thin wrappers.

## Player

- There is exactly one engine, owned by `player` in `src/state/player.svelte.ts`. It lives in a module, not a component, so re-created components still see what is actually playing. Components never create engines.
- On hot reload of the player or anything it imports, the new player stops the old one and carries on playing if it was, so stale code never keeps running and the page stays connected to the sound. It finds the old one through `import.meta.hot.data`; Vite does not call `hot.dispose` for a module that only its importers accept.

## Recordings

- CC0, CC BY or public domain only. Each recording is proposed with its link, author and licence, and added only after approval. Credits are shown in the app.
- Clips are cut automatically from the originals (`scripts/prepare_clips.py`): mono Opus, levelled to about -20 dBFS RMS, up to 8 per voice. Clip output is deterministic, so rerunning the script leaves unchanged voices alone.
- Never generate or invent icons, images or sounds that stand in for final assets.

## Visual

- Category colours are CSS variables (`--cat-<id>`) in `src/App.svelte`, with separate light and dark values. They were checked as a set with a palette validator for colour-vision deficiency; wind is a slate gray by request, which the validator's chroma check flags. Human-made is magenta (`#ee7fac` light, `#e24d8b` dark), added last; it passes every adjacent-pair check in both modes against the chart surface (`--surface-2`).
- The chart draws one band per channel, in shades of its category colour (`SHADES` in `src/components/visualiser.ts`: four steps, reused if a category has more channels). A channel keeps its shade while it is on the chart. Pointing at or tapping the chart names the channel there and everything else sounding at that moment. Tapping or clicking a call also selects it on the timeline, scrolling the timeline but not the page.
- Right of the chart, a peak meter shows the whole mix, left and right, measured just before the peak guard. The bar falls quickly; a line sticks at the latest peak for 1.5 s. Amber starts at -12 dB. Red starts at -2 dB, where the peak guard begins rounding off, so red means the mix is too loud. It uses fixed status colours, not category colours. By request it has no dB scale or value, and the chart has no time axis; how high the bar reaches still shows the level without colour.
- The timeline is laid out like an audio editor: a row per group (groups removed from the mix keep theirs while they are still in view, named in italics), a lane for each call voice that is on or still has calls in view (no room kept for voices never played), calls as coloured blocks the length of the clip (at least 8 px, so chirps can be pressed) and beds as a faint band while heard. 16 px is one second of playing time; it covers the engine's 10 minutes of call history, starting on a whole minute so it rarely shifts. The names column stays put while the lanes scroll sideways. It follows the playhead by default (Now is lit) and stops once scrolled back from it by finger, wheel, scrollbar or keys; pressing a call does not stop it. Now follows again. The browser pulling the view back when the timeline shrinks or widens does not count. The canvas is clipped to its width (`overflow: clip`, which keeps the names sticky), so calls still playing and labels never widen the scroll and the view moves smoothly. The clock is the audio clock, which stands still while paused.
- Pressing a call shows it below the timeline with Replay and Report; reported clips are ringed in red and listed below, so a new report does not move the buttons. Pressing the time bar, or + Note at the playhead, pins a note there: a flag on the bar and a dashed line through the rows. Notes are kept for the session only, like the calls; an empty note is dropped when closed.
- Download saves a composition (`makeComposition` in `src/state/timeline.ts`): JSON with the mix and its groups, the rows, every call (clip, file, time, length, reported), bed spans, notes and reports, all times in seconds from its start, plus the browser's user agent. Load reads one back (`parseComposition`, checked like a stored mix) and plays its mix as an unsaved mix, putting the current unsaved one aside. Files stay on the device; nothing is sent.
- Every colour appears next to a text label, so no meaning depends on colour alone.
- Mix chips are one row that scrolls sideways, ending with New; the selected chip is scrolled into view. The selected saved mix or unsaved Custom mix shows a pen (✎, a text glyph); pressing it again opens a dialog to save, save changes, rename or delete, so there is no row of actions under the chips.
- Play, master volume and mute sit in a playback panel fixed to the bottom of the screen, in thumb reach. Isolated voices, errors and the auto-pause note appear in the same panel, which grows upwards so nothing on the page moves; the page keeps room for it at the foot.
- Group cards are compact: name, volume, Mute and remove share one line. Below it each voice is a module one unit high, its name on the left and one switch on the right, and the modules pack into a grid like devices in a rack. Beds switch On/Off. A call's switch shows its setting (Low, Mid, High); switching it on brings back the setting it had before it was switched off (Mid if none, remembered for the session only) and lays Off, Low, Mid, High over the module and its neighbour. They close 0.7 s after a pick, 3 s if left alone (counted from when the pointer leaves), or at once on a press elsewhere or Escape. Follow is a module like a bed, shown only for leaders in other groups: a leader in the same group (dripping after rain) is always followed, whatever the switch says. Its dot in the leader's colour and pulsing with the leader's level, scaled to its recent range. The list of voices still to come fills a free slot. A unit is 2.1rem on touch screens and 1.75rem with a mouse. From 48rem wide the page widens and the cards pack into columns too.
- Add a sound stays open until Done, so several groups, or copies of one, can be added in one go; each press briefly lights the tile and its "In mix ×n" count goes up. Its tiles are all the same size: one line of name, two of voices, one for the note.
- Groups are reordered in a separate mode (Rearrange) that replaces each card with a tile of the same size and place showing only the name and a handle, so the layout does not jump and tiles can be dragged across columns. Other tiles make way as the dragged one passes over them. A finger drags only by the handle, so the rest still scrolls; the arrow keys work on the handle too. A new order is an edit like any other. Copies keep their names ("Robin 2") when moved.
- A group card lights up in its category colour while any of its voices sounds.
- Group, category and voice names stay on one line and end in an ellipsis, with the full name in the tooltip, so card heads keep one height.

## Install and offline

- The manifest and icons are hand-made; `vite-plugin-pwa` runs with `manifest: false` so it does not replace them.
- The service worker precaches the app shell, icons and every recorded clip (about 2.5 MB). Beds are generated in the browser; only rain needs files, its pieces.
- Updates install in the background (`autoUpdate`) and take over on the next launch, so playback is never interrupted.
- `base: './'` keeps the build working from any path, such as a GitHub Pages project site.
