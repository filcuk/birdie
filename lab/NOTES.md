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

1. Read the latest feedback: ratings and notes, the notes pinned to moments (`pins`: the version as `source`, `at` and `end` in seconds) and the answers to your questions (`answers`, by question id; `choice` is an option's `key`, `same` or `unsure`). A blind answer tells you which version they preferred without knowing which was which: weigh it above a note that may lean on the version name. Look up what was already tried for that sound and what the listener said about it.
2. Change the sound. Work in `input/synth/<any name>`: render, score, look at the spectrogram, repeat. Commands are in `DEVELOPMENT.md` under Synthesised sounds. The lab's viewer shows the listener the same: when you name a moment or a band in a change ("the hiss above 2 kHz", "the pop at 12 s"), they can loop it and listen to that band alone, and set it beside the round before or a real recording.
3. Add the round to `lab/rounds.json`: the next `n`, `date`, `commit: null`, `title`, `summary`, and under `changes` one plain sentence per sound on what is different to the ear. Fill in the previous round's `commit`.
4. `npm run lab:round -- <n>` renders all sounds and stores the ones that changed in `input/rounds/<n>/`. It reports changes you did not describe. A sound you described is kept even when it is very close to the last version (a faint layer moved), and the tool says how close.
5. `python scripts/judge_sounds.py input/reference input/rounds/<n> --json lab/scores.json` stores the scores, and `python scripts/critic.py input/reference input/rounds --round <n> --json lab/critic.json` the lesson checks.
6. Rate your own change under `self` in the round (`rating` 1 to 5 and a `note` with what you expect and the risk), so the listener can see how well you judge. Run `npm run check`, `npm test` and `npm run build`. Update `DESIGN.md` if the approach changed, and the lessons below if you learned something.
7. When the next step hangs on something only an ear can tell, ask it in `lab/questions.json` (see Files): one thing to listen for, between two versions (or a version and a real recording), with the stretch if it is one, blind when the version names could sway the answer. Two to four questions a round; take them from your own risks. A question nobody can play (a missing version) is not shown.
8. Ask the listener to run `npm run lab`, listen and rate. Stop there; do not start another round without their feedback, unless they ask you to run rounds on your own (as for rounds 7 and 8).

## Judging without ears

The judge (CLAP) and the critic are instruments, not ears. The lab's viewer measures the same checks in the browser, on any stretch or real recording, and charts loudness, floor and brightness over time: point the listener at what you measured. If you change a check in `scripts/critic.py`, change `lab/src/lib/critic.ts` with it and measure the test signal in `critic.test.ts` again with Python. The critic's checks, as a whole, hardly predict the ratings (`--calibrate`: correlation -0.24 over 29 rated versions), because real recordings vary a lot. All sounds charts the listener's ratings against each measure over every rated version: look there before trusting one (at round 8 the judge's margin hardly predicts them: r 0.05 over 29 ratings). What works is to turn the listener's note into one measurement, find the version they liked, and steer the measurement towards it:

- "Oscillating, too bright" (stream): `wobble` fell from 0.29 to 0.17 as the rating rose to 5.
- "Too much river white noise" (trickle): `hiss` was 0.10 in round 2 ("perfect") and 0.16 in round 6.
- "Missing deep, rumbling lows" (creak): real creaking trees have almost all their energy below 200 Hz (`lows` -3 to 0 dB); round 6 had -11 dB.
- "Clipping on the splash" (dripping): every clip was being turned down by the limiter, 1 to 4 dB on average.

Check that the measurement moves, that the judge's margin does not drop and that nothing else fails, and say what is still a guess.

The current round can be rendered again with the same number until the listener has rated it. After that, start a new one.

## Files

- `rounds.json`: rounds and what changed. Written by agents. Each sound's `reference` names the folder of real recordings it is measured against, as in `SOUNDS` in `scripts/judge_sounds.py`; keep the two the same. The viewer offers those recordings first. A round with `review: true` is a fresh start: the listener reviews every sound, and finished marks from earlier rounds stop counting; `changes` still lists only sounds that really changed. `scale` says what each rating means from that round on; ratings on either side of it do not compare.
- `questions.json`: your questions to the listener, written by agents. Each has an `id` (letters, digits and dashes), the `round` it is asked in (the latest; the answer is kept with that round's feedback), `sound`, `ask`, `why` (what you will do with the answer), `options` (`key`, and `source` as in the viewer's address: `7` or `stream~187293.wav`), and optional `stretch` (`[from, to]` in seconds) and `blind`. Never reuse an id; leave answered questions in place.
- `feedback.json`: ratings (1 bad to 5 perfect), notes, `done` marks, pinned notes and answers. Written by the portal. Ratings start with round 5; earlier notes come from chat, and their `done` marks were read out of the wording. Beside the rounds, its `candidates` key holds the verdicts on candidate recordings (by voice: `verdict`, `note`, and `clips` by file: `keep`, `clean` for the cleaned version, or `reject`), and `clips` the reports and notes on the app's recorded clips (by voice, a list: `source` and `start` as for `exclude` in `prepare_clips.py`, `reported`, `note`; `nth` when several clips share a start; an arranged clip also has the `signature` of its arrangement, and `file` is only its number at the time). Anything that walks the rounds by number must leave both keys out (`roundsOnly` in `lab/src/lib/verdicts.ts`).
- `scores.json`: written by `judge_sounds.py`.
- `critic.json`: the lesson checks per round, written by `scripts/critic.py`. The portal shows failed checks and the agent's own rating beside each change.
- `input/compositions/`: compositions downloaded from the app's timeline (calls, notes, reports, the mix; `.bit` is gzipped JSON, read it with `gzip -dc < file.bit`; older ones are plain `.json`), read by the lab's Sessions and Clips pages. They name the browser, so they stay on the listener's computer.
- `input/rounds/`, `input/reference/`, `input/venv/`: audio, real recordings and Python setup. `input/synth/` is scratch space for work between rounds. Originals of the app's recordings are in `input/sources/`, downloaded packs in `input/packs/`; candidate recordings in `input/sources/candidates/`, cut into `input/candidates/`. Gitignored, so only on the listener's computer. Old rounds can be rendered again from the commits in `rounds.json`.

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
- **Snoring**: what the judge hears in a deep creak whose low end is only the periodic bass. A noise rumble from the wind under it reads as a tree again.
- **Gas**: a steady low roar under a fire. Flames lick: short flutters of soft puffs at 7 to 14 a second.
- **White noise in the leaves**: a steady layer of air under them. Let it swell with the breeze, and add countless tiny soft touches; louder than that and the judge hears radio static.
- **Clipping on drops**: clips levelled so loud that the limiter dips at every hit. Level clips by their peak when they are that sharp.
- **Clapping, knocking creak**: knocks with nothing between them. Between knocks the level from 80 to 600 Hz dips about 3 to 4.5 dB in real creaking trees; round 7 dipped 5 to 10.
- **Snoring, again**: the real tree's bass raised in pitch as the carrier of the creaks.
- **A creature whining**: steady tones under the creaks, even inharmonic ones (round 9). The judge gave them its best score. Wood is irregular: uneven, slower creaks, and no pitch in what carries them.
- **Wind in the fire**: the flame's low noise, swelling every second or two. Quiet and still.
- **Pops too frequent**: spread evenly. Composed like birdsong they work: a few, then a cascade, then calm.
- **White noise behind the trickle**: the film of flow, but also too many tiny bubbles, which blur into hiss.
- **A waterfall somewhere nearby** (trickle, round 10): a steady hiss reaching the highs under quiet bubbles. The film of flow was the only steady layer; round 11 keeps it below about 2 kHz.
- **Scraping on ceramic** (thin creaks, round 11): creaks slowed much less (1.3 to 1.6 instead of 2) carried 3 to 7 dB more between 800 Hz and 2 kHz than the same creaks as thick trunks. Slow them less only a little, and dull their highs to make up for it.
- **Sloshing trickle** (round 11): with the film nearly gone, the bubbles' bursts stood bare. Even them out (`calm`; `swing` in the critic) rather than taking more away.
- **Sizzling leaves** (round 8): the judge preferred them, the listener preferred round 5 "by far". A steady, plain hush is right.
- **Background noise in a song**: check what `prepare_clips.py` dropped before looking for a new recording. The wren's clean songs were all longer than `max_len`, so only scraps of a distant bird were left.
- **Compressed over and over** (light rain, round 12): two things done to a good recording. Its small drops were turned down with everything around them, and it was cut into pieces of 0.2 to 0.6 seconds, always blending. Count the small drops per second in one ear and compare with the source: 3.7 against 7.2.
- **Rushing water in the leaves, surf in the branches** (round 12): a hush at one level, or one that rolls in and falls evenly. Real leaves go from almost silent to loud (23 dB in 87289). This overrules the wish for rustles that cannot be told apart, which the listener called wrong; what they disliked then was sharp, loud swishes.
- **Listening through a closed door** (lapping waves): the engine's low-pass at 1800 to 5000 Hz. Check the filter in `sounds.ts` before the texture.
- **A river with a waterfall behind it** (stream): steady flow under the bubbles, and bubbles so many that they blur.
- **A sound that sways** (trickle): bubbles whose centre pitch wanders. `drift` in `babble` holds it.
- The test `has events that stand out` guards against plain hiss (kurtosis 3). The old stream sat right at 4, so a smoother stream has its own lower bound.
- **Less natural than the real one** (rain on a tent, round 14): the drops added on top were 19 dB below the rest and made no difference. The recording's own loud drops had been turned down (peaks 19 dB above the average, 26 in the original), and each reached one ear only, while the two ears of the original correlate at 0.76. Compare peaks and stereo with the source before blaming a layer.
- **Too quiet to tell** (city, round 14): the lab matched loudness by turning everything down to the faintest recording. It now turns faint ones up.
- **Dull fire, all the same pop, logs not heard** (rounds 13 to 16): a low tone under every snap held nearly all the energy (middle near 145 Hz, against about 3 kHz in real fires), so the varied part on top was buried. Compare where the middle of single events lies, not only of the whole sound.
- **A creature in the fire**: steam as a narrow, falling band, however rough. Leave it out.
- **Steel pots in the rain** (round 13): a guess, that each real drop held a pitch for some 25 ms afterwards. `without_ringing` takes only that out.
- **Gel** (dripping): real drops slowed to 0.6 to 0.8 of their speed. Keep them within about 10 to 20%.
- **Shallow** (driving rain): the material's lows had been filtered out, and it swelled half as much as the recording.
- **A rusty gate** (leaves, round 16): short squeaks in the source. Look for pitches that stand out for 50 ms or more before weaving a recording: woven, one squeak comes back many times.
- What worked best for rain and dripping: real drops and slivers under a second, arranged at random.

The scoring model liked rain the listener hated, and its favourite creaks are those of rounds 1 and 2 ("plastic tearing", "too spiky"). It scored the leaves lower in round 3, the listener's "massive improvement". Do not optimise for it alone.

Every bed is a 30 to 60 second arrangement that repeats with slow random changes on top. Endless rearranging would need a change to the engine.

## Next

Round 17 is rated. To act on next (rating, then what they said):

- Leave alone (5): howling, crickets, cicadas, tent, footsteps on gravel, snow and dry leaves, and since round 17 swaying branches, rain on leaves and driving rain. Rustling leaves 4: "getting quite good", nothing asked.
- Campfire 4: missing bass sounds, occasional thunks. Pops 4: the same, "some cracks and pops should stay high as they are, but not all". Logs 3: wood shifting on wood, coal on coal. Bang 4: still flat, wants variety and a wider stage. So round 17 took too much bass out of all of them: vary it from event to event.
- Stream 3: the rush of white noise I added is a waterfall or a raging stream, and there is still too much bubbling, in round 13 too. Synthesis has gone back and forth between the two; weave it from a real one once they have kept one.
- Lapping waves 4: "very good", tone the build-up down in volume. Light rain 4: still like drops hitting objects, hardly different from round 13; it is the recording, so look for rain on soil or grass. Dripping 4: some low drops sound flat and synthetic. Breeze 4: "closer to gusts, more gentle and continuous", so perhaps less silence between puffs.
- Still open from before: creaking wood 4 (perhaps some bass), canopy 3 (lacks something), round 16's passing cars (4, nothing asked).

Candidates on the Clips page, waiting for verdicts: cooking pot (3), pot lid, snapping sticks (4 to 6), road (3 to 5), sand (3 and 4), motorcycle (3), tram (2), stream (4) and logs or coals (2). The pot, lid and sticks are to be rebuilt from what they keep; motorcycle and tram join the city as rarer events than the cars; the logs give the campfire its thunks. Freesound's search takes `f=license:("Attribution" OR "Creative Commons 0")`; other spellings find nothing. No light rain on soil or grass turned up under those licences.

Background from rounds 13 to 16:

- Rustling leaves are woven from a real tree (848978, which they kept). Of round 15's: "still like plastic bag, but less so", "individual sounds go on for too long, and lack variety". Do not go back to leaves made from noise. Kept but unused: 253147 and 836548.
- Swaying branches are round 6 ("by far") with the leaves of the same tree colliding, which it lacked.
- City traffic: the hum is "spot on", so leave it alone. The real city won for its vehicles you can pick out, "like a loud motorbike"; four real ones pass now. If more variety is wanted, 385104 and 332783 are kept too, but have few clear ones; look for a motorbike.
- Deep canopy is round 5 again, which they rated 5, then 3 in round 12.
- Light rain is settled: as good as the real recording, and preferred for its stereo. So is the stream (round 13) and the density of the crickets.
- The judge does not recognise the pot lid or the passing car either; expect those to need work, perhaps from recordings.
- Guitar was added between rounds. It is phrased live, so it is not in the lab's rounds: it can be heard in the app, and its single notes on the Clips page.

- Breeze: the sound rated in round 12 is now Strong wind and keeps the ID `wind-breeze`; the new breeze is `wind-light-breeze`. The ready-made modes, Village and Summer night included, still play Strong wind. Once the breeze is liked, move the calm modes to it.
- Gusts lead the leaves, branches and creaks, so their longer lulls are heard in those too, but only in the app.
- Ratings now measure against a real recording (`scale` in round 12): 5 could pass for one, 4 is given away only by close listening, 3 is believable at times. A 4 today is not a 4 from before; a sound that drops from 5 to 3 has not become worse.
- Campfire accents (`fireEvent` in `src/synth/fire.ts`; pace in `ACCENTS`): the lab plays them over the fire, close together; their pace can only be judged in the app.
- If the campfire is too bare, bring flames back as short licks (round 7), not as steady noise.
- Birdsong now comes in bouts with answers (`src/audio/scheduler.ts`). The lab's Sessions page plays a mode out with the app's own scheduler and measures it (gaps, bouts, overlaps, silences); compositions the listener downloads from the app and puts in `input/compositions/` show there too, with their notes and reports. Check a change to timing there before asking the listener to hear it in the app; a simulated mode plays only its calls in the lab, while a downloaded composition plays whole, as it did in the app (older ones: calls only). Forest at its own settings, run 1: 15 calls a minute, a call sounding 47 % of the time, two at once 11 %, the longest quiet 33 s.
- Recorded clips: the Clips page measures how far each call stands above its background. Robin song clip 7 (14 dB) and bumblebee clip 2 (18 dB) are the noisiest, against 30 to 45 dB for most. Wren song was too, until its whole songs replaced the scraps (2026-12-30). If the listener hears noise in them, drop them with `exclude` or propose a cleaner recording.
- The listener can report and note recorded clips on the Clips page: read `clips` in `feedback.json`, and drop reported ones with `exclude` or propose a better recording.
