# TODO

Ideas for after v1. Not scheduled.

- Games: automatic, audio only, using left/right speaker placement.
- More bird species.
- Chaffinch song and woodpecker drumming: the removed recordings are offered again as candidates with noise-reduced versions, beside new ones; waiting for the listener ([chaffinch](https://freesound.org/people/straget/sounds/423701/), [woodpecker](https://freesound.org/people/naturenotesuk/sounds/428146/)).
- Recordings for woodpecker call, great tit and chaffinch calls, and frog trill, ticking and shriek.
- Sounds for the voices marked "coming later" (crickets, cicadas, falling leaves, …).
- Recordings for human-made city traffic, distant voices, church bells and train passing. A first CC0 search on Freesound found little that is long and clean; candidates to check: [city ambience, distant traffic](https://freesound.org/people/be_a_hero_not_a_patriot/sounds/332783/) (has station announcements), [distant train passing](https://freesound.org/people/FunWithSound/sounds/593082/) (taken from a video, check its source).
- Better synthesis: layered gusts; lapping waves from single events, like the other water.
- Bird resynthesis: follow pitch and level from a CC0 recording and vary it on each call.
- Sets across species: a shared conductor for all call voices, for moments such as a hush when a hawk passes (everything stops, an alarm call or two, then the birds come back one by one) or a dawn-chorus swell. Bouts and answers within one species are in.
- More ways for sounds to follow each other (`src/data/links.ts` today: a bed leads, a bed or call follows it). Each needs a cited source for how long and how strongly the animals react before it is built (see Faithful birds in `AGENTS.md`):
  - Wind hushes insects and birds: grasshoppers and bumblebees thin out as gusts rise, and singing birds a little. An inverse follow: the same thinning of calls as now, with the chance of keeping a call falling as the leader rises.
  - A bang startles the wildlife: the campfire's bang (and, more mildly, logs shifting) silences nearby birds and frogs for some tens of seconds, then they come back one by one; a blackbird or wren may give one real alarm call straight after. Needs a bed's events (accents) as leaders, not only beds.
  - Rain quiets birdsong, and song comes after the shower: birds follow rain inversely, with a short burst of song when it eases.
  - Frogs set each other off: one frog calling raises the others' chance of calling for a few seconds, so choruses come in bouts with silences between. Needs a call as leader.
  - Alarm spreads: a bird's alarm call briefly hushes the song of other birds, as species listen to each other's alarms. Overlaps with the shared conductor above.
  - Counter-singing: two copies of one species take turns rather than overlap, as rival males do (robins, wrens).
- Sleep timer.
- Pop out: keep the Document Picture-in-Picture meters moving while the page's tab is in the background (they run on its animation frames); a pop-out on Android, if Firefox ever allows one without fullscreen video (the lock-screen controls serve there now).
- Better iOS support.
