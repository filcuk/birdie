# TODO

Ideas for after v1. Not scheduled.

- Games: automatic, audio only, using left/right speaker placement.
- More bird species.
- Recordings for great tit and chaffinch calls, and frog trill, ticking and shriek: no openly licensed source of a named frog species found yet (the green toad and marsh frog files on Commons are CC BY-SA). The listener rejected the marsh frog candidate (birds behind it).
- Bookmarked birds: kept by the listener as candidates, but with too few clips (fewer than four) to add yet. They stay in `CANDIDATES` with their verdicts; add them when a second recording gives more.
  - Woodpecker call ([459676](https://freesound.org/people/Karola3206/sounds/459676/)): 4 kept cleaned, but clips 3 and 4 are loudest at 5.1 kHz against 2 kHz for 1 and 2, so possibly another bird; only 1 and 2 are sure.
  - Great tit call ([384524](https://freesound.org/people/UrbanSoundBcn/sounds/384524/)): 2 (clips 7 and 8, cleaned).
  - Blackcap: 2 cleaned from [518486](https://freesound.org/people/Karola3206/sounds/518486/) (clip 2 still has people talking) and 1 from [518487](https://freesound.org/people/Karola3206/sounds/518487/).
  - Oystercatcher (BL W HAEMATOPUS OSTRALEGUS R4 C7): 2 cleaned, no verdict on the bird; most clips cut two calls apart. With the herring gull, needed for a Seaside mode.
  - Herring gull ([623933](https://freesound.org/people/klankbeeld/sounds/623933/)): 1 cleaned.
  - East Africa: slate-coloured boubou 3, spotted morning thrush 3, joyful greenbul 2 and hadada ibis 2 (insects behind it), all cleaned (BL, A.R. Gregory).
  - Second recordings of birds now in the app, for more clips: tawny owl ([848240](https://freesound.org/people/jacekksiazek/sounds/848240/), 7), song thrush ([151297](https://freesound.org/people/reinsamba/sounds/151297/), 6), chaffinch ([423701](https://freesound.org/people/straget/sounds/423701/), 6, but 8 may have a woodpecker in it), curlew ([72892](https://freesound.org/people/Benboncan/sounds/72892/), 1) and cuckoo ([352125](https://freesound.org/people/YleArkisto/sounds/352125/), 1). Mixing two recordings in one voice needs `prepare_clips.py` to take several sources per voice.
- Sounds for the voices marked "coming later" (woodpecker call, frog trill, …).
- Kept by the listener but not used yet (verdicts in `lab/feedback.json`): a second guitar (only the open E and G strings), a road walked in heels ([421634](https://freesound.org/people/ckjzam/sounds/421634/), with a bang in the middle), a second walk with snapping sticks ([317337](https://freesound.org/people/Peacewaves/sounds/317337/); one walk keeps to one recording), two more pots (517898, a very aggressive boil, and 412374, with a whine behind it), two more streams (703167, as if blocked, and 614799, like a small river) and two more cicadas, whose species is not named.
- The new sounds that are not birds ship from Freesound's previews (Vorbis, about 190 kbit/s). The originals would save one lossy step, if ever wanted.
- Better synthesis: layered gusts; lapping waves from single events, like the other water.
- Bird resynthesis: follow pitch and level from a CC0 recording and vary it on each call.
- Sets across species: a shared conductor for all call voices, for moments such as a hush when a hawk passes (everything stops, an alarm call or two, then the birds come back one by one) or a dawn-chorus swell. Bouts and answers within one species are in.
- More ways for sounds to follow each other (`src/data/links.ts` today: a bed leads, a bed or call follows it). Each needs a cited source for how long and how strongly the animals react before it is built (see Faithful birds in `AGENTS.md`):
  - Wind hushes insects and birds: grasshoppers and bumblebees thin out as gusts rise, and singing birds a little. An inverse follow: the same thinning of calls as now, with the chance of keeping a call falling as the leader rises.
  - A bang startles the wildlife: the campfire's bang (and, more mildly, logs shifting) silences nearby birds and frogs for some tens of seconds, then they come back one by one; a blackbird or wren may give one real alarm call straight after. Needs a bed's events (accents) as leaders, not only beds.
  - Someone walking past startles the wildlife: birds and frogs near by fall silent, a robin, blackbird or wren may give its real alarm call, and they come back one by one. Needs a call as leader. To read for the figures: Gutzwiller et al. 1994 (Auk 111: 28–37, song after a person intrudes), Lewkiewicz & Zuk 2004 (crickets, time to call again after a disturbance; another species than ours).
  - Tawny owls call far less in the rain (Lengagne & Slater 2002, https://research-portal.st-andrews.ac.uk/en/publications/the-effects-of-rain-on-acoustic-communication-tawny-owls-have-goo/): an inverse follow with a source already.
  - No alarm calls for a passing train: no source found for them, and birds near railways seem little affected (https://link.springer.com/10.1007/s10342-019-01212-3).
  - Rain quiets birdsong, and song comes after the shower: birds follow rain inversely, with a short burst of song when it eases.
  - Frogs set each other off: one frog calling raises the others' chance of calling for a few seconds, so choruses come in bouts with silences between. Needs a call as leader.
  - Alarm spreads: a bird's alarm call briefly hushes the song of other birds, as species listen to each other's alarms. Overlaps with the shared conductor above.
  - Counter-singing: two copies of one species take turns rather than overlap, as rival males do (robins, wrens).
- Sleep timer.
- Pop out: keep the Document Picture-in-Picture meters moving while the page's tab is in the background (they run on its animation frames); a pop-out on Android, if Firefox ever allows one without fullscreen video (the lock-screen controls serve there now).
- Better iOS support.
