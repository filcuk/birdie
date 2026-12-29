# Sound lab notes

For the agent refining the synthesised sounds. Read this, `lab/feedback.json` and the history of the sound you are about to change in `lab/rounds.json` before touching anything.

The listener's ears decide. You cannot hear; the scores only catch obvious failures.

## Rules

- Change only sounds the listener has asked about. Never touch one whose latest `done` mark is `true` in `feedback.json`, unless a later note asks for it.
- Never loop a recording. Real sounds are used as single clips, or cut into pieces that `src/synth` or `scripts/prepare_clips.py` arranges.
- New recordings must be CC0, CC BY or public domain, and each is proposed with link, author and licence and approved first.
- `feedback.json` belongs to the listener. Read it, never edit it.
- Shared helpers (`src/synth/util.ts`, `texture.ts`, functions used by several sounds) change approved sounds too. `npm run lab:round` lists every sound that changed: undo the ones you did not mean, or describe them.
- Never commit unless asked. Hand over a commit message.

## A round

1. Read the latest feedback. Look up what was already tried for that sound and what the listener said about it.
2. Change the sound. Work in `input/synth/<any name>`: render, score, look at the spectrogram, repeat. Commands are in `DEVELOPMENT.md` under Synthesised sounds.
3. Add the round to `lab/rounds.json`: the next `n`, `date`, `commit: null`, `title`, `summary`, and under `changes` one plain sentence per sound on what is different to the ear. Fill in the previous round's `commit`.
4. `npm run lab:round -- <n>` renders all sounds and stores the ones that changed in `input/rounds/<n>/`. It reports changes you did not describe.
5. `python scripts/judge_sounds.py input/reference input/rounds/<n> --json lab/scores.json` stores the scores.
6. Run `npm run check`, `npm test` and `npm run build`. Update `DESIGN.md` if the approach changed, and the lessons below if you learned something.
7. Ask the listener to run `npm run lab`, listen and rate. Stop there; do not start another round without their feedback.

The current round can be rendered again with the same number until the listener has rated it. After that, start a new one.

## Files

- `rounds.json`: rounds and what changed. Written by agents.
- `feedback.json`: ratings (1 bad to 5 perfect), notes and `done` marks. Written by the portal. Ratings start with round 5; earlier notes come from chat, and their `done` marks were read out of the wording.
- `scores.json`: written by `judge_sounds.py`.
- `input/rounds/`, `input/reference/`, `input/venv/`: audio, real recordings and Python setup. Gitignored, so only on the listener's computer. Old rounds can be rendered again from the commits in `rounds.json`.

## Lessons

What the listener heard, and what caused it:

- **Radio, gramophone, plastic bag**: short bursts of white noise, or crisp noise above about 3 kHz that starts sharply. Use soft edges and duller noise.
- **Square, clipped, electronic**: peaks flattened by a hard limit. `limit()` in `src/synth/util.ts` turns them down smoothly.
- **Speakers popping, jitter**: single hits more than 18 dB above their surroundings. Over 3 a second was painful, 0.3 a second in the rain on leaves is liked. See `spikes` in the scores.
- **Synthesizer, video game**: pure tones, and pitches sliding upwards.
- **Skittering feet**: separate, uneven knocks. A creak needs them even and fast enough to run together.
- **A creature**: knocks 55 to 200 times a second through fixed resonances with a gliding pitch. That is how a throat works.
- **Dull rain in the trees**: many short flaps. Slow, soft swishes work.
- **Same base under different sounds**: stream, river, waves and cascades were all disliked while they shared the trickle. Give each its own make-up.
- **Too samey**: a steady texture with nothing happening. Add larger events at random.
- **A cow**: a creak whose knocks fuse into a gliding tone through a few strong pitches (round 4). Real creaks keep the grain of each knock.
- **Plastic bags in the wind**: high single swishes over moving air. Leaves under boughs work best as a dull, smooth hush.
- **Distinct rustles**: a few loud swishes at a few places. Many quiet ones from many places blur, as in real leaves.
- **Wavering flame**: the flame's level and colour moving quickly and deeply. A fire burns steadily; the crackle carries the life.
- **Raging river, too varied stream**: bright noise surging every second or so. Slow, shallow swells calm it.
- **Windy**: band noise surging quickly in water sounds like wind, not water.
- **Sploshing in a waterfall**: slaps and bubbles. A waterfall is mostly roar that swells.
- **Hollow wooden box**: drops that ring long, and the short echoes of `space()` turned up. Keep `space()` faint on single drops.
- **Ents, not a cow**: the deep groan wanted for creaking wood. A creak arranged fast and high, then slowed to half speed (round 6).
- **Vibrating reverb**: `space()` with a lot of wet signal; its short echoes buzz when the sound swells. Keep it faint on beds that swell.
- **Hollow wood in the drips**: the gutter recording rings near 570 Hz in most drops. `cut_hits(..., ring_hz=570)` leaves those out.
- **Oscillating, too bright stream**: rushes whose filter follows their swell. `rush(..., { sweep, flicker })` keeps the colour.
- **Dull fire**: cracks below about 2 kHz and a closing low-pass. Crisp edges and rare big pops give it life; steam must be rare and varied.
- The test `has events that stand out` guards against plain hiss (kurtosis 3). The old stream sat right at 4, so a smoother stream has its own lower bound.
- What worked best for rain and dripping: real drops and slivers under a second, arranged at random.

The scoring model liked rain the listener hated, and its favourite creaks are those of rounds 1 and 2 ("plastic tearing", "too spiky"). It scored the leaves lower in round 3, the listener's "massive improvement". Do not optimise for it alone.

Every bed is a 30 to 60 second arrangement that repeats with slow random changes on top. Endless rearranging would need a change to the engine.

## Next

**Round 6 is waiting for the listener**: creaking wood, swaying branches, whistling, stream, trickle, dripping and campfire changed (see `rounds.json`). Read their ratings before changing anything.

- Creaking wood is the weakest (rated 2 in round 5). If the slowed groan is still wrong, try a slower speed (3x), or longer sways with the pitch rising through them; keep the knocks fairly even.
- Rustling leaves (rated 4, "I don't know what would need to change") was left alone. If asked again, try a slower, wider breeze or a little of the canopy's low roar under it.
- Dripping now has only 30 flat drops to choose from. If it starts to sound repetitive, find another approved roof recording.
