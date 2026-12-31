"""Cut approved recordings into short, levelled clips for the app.

Usage: python -I scripts/prepare_clips.py <input-dir>
       python -I scripts/prepare_clips.py <input-dir> --candidates

With --candidates it cuts the recordings in CANDIDATES instead, for the listener to judge in the
lab's Clips page, into <input-dir>/candidates/<voice>/ with candidates.json beside them, and
writes nothing to src/ or public/.

Originals are looked up by file name anywhere under <input-dir>/sources and
<input-dir>/packs. A missing or duplicated name stops the script before it writes.

For each source below it finds phrases (song), calls, or drumming rolls by
energy above the noise floor (or takes the ranges listed in `cuts`), picks the
cleanest few, and writes:
- public/sounds/<voice>/<n>.ogg  (mono Opus)
- src/data/recordings.json      (files, source start times and credits per voice, read by sounds.ts)
- public/sounds/material/ and src/data/material.json  (pieces of rain that src/synth arranges)
- <input-dir>/review.html       (listen to every clip; reject with `exclude`)

Needs ffmpeg on PATH and numpy.
"""

from __future__ import annotations

import hashlib
import html
import inspect
import json
import shutil
import subprocess
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Callable

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT_AUDIO = ROOT / "public" / "sounds"
OUT_JSON = ROOT / "src" / "data" / "recordings.json"
OUT_MATERIAL = ROOT / "src" / "data" / "material.json"
SR = 48000
HOP = 480  # 10 ms analysis frames


@dataclass
class Mode:
    analysis_highpass: int
    threshold_db: float
    merge_gap: float
    min_len: float
    max_len: float
    pre: float
    post: float
    output_highpass: int
    output_lowpass: int | None = None


MODES = {
    "song": Mode(1200, 12, 0.25, 0.6, 4.5, 0.08, 0.25, 250),
    "call": Mode(1500, 10, 0.08, 0.06, 1.5, 0.05, 0.15, 400),
    # Calls that ring on after the note (the great tit's 'pink'): a longer tail, so the end is not cut.
    "ringing-call": Mode(1500, 10, 0.08, 0.06, 1.5, 0.05, 0.45, 400),
    # Drumming: broadband knocks. The low-pass keeps the knock and drops most birdsong.
    "drum": Mode(300, 10, 0.12, 0.4, 3.0, 0.04, 0.12, 150, 4000),
    "frog-croak": Mode(200, 22, 0.25, 0.15, 4.5, 0.05, 0.2, 150, 3000),
    "tree-frog": Mode(800, 20, 0.1, 0.2, 1.0, 0.04, 0.15, 500, 12000),
    # The narrow band drops the crickets (10 kHz) and rumble around the toads.
    "midwife-toad": Mode(1000, 12, 0.05, 0.07, 0.5, 0.04, 0.12, 900, 2000),
    "bullfrog": Mode(150, 20, 0.15, 0.5, 2.0, 0.08, 0.25, 100, 3500),
    # Single knocks, put together again by arrange_creaks().
    "creak": Mode(90, 22, 0, 0, 0, 0.006, 0.18, 90, 5000),
    # Low voices (doves, turacos, ibises): the usual 1200 Hz analysis filter would miss them.
    "low-song": Mode(350, 12, 0.25, 0.4, 4.5, 0.08, 0.25, 150),
    # Used with `cuts`: only the output filters matter.
    "grasshopper": Mode(1500, 10, 0.1, 0.1, 6.0, 0, 0, 1500),
    "bumblebee": Mode(150, 10, 0.1, 0.1, 9.0, 0, 0, 120, 9000),
    # Sounds that are not calls (thunder, a train, voices, steps), whole down to the rumble.
    "wide": Mode(40, 10, 0.1, 0.1, 200, 0, 0, 40),
}


@dataclass
class Source:
    voice: str
    file: str
    mode: str
    author: str
    url: str
    licence: str = "CC0 1.0"
    count: int = 8
    max_len: float | None = None
    # Source start times (seconds, as shown in review.html) of clips to drop.
    exclude: list[float] = field(default_factory=list)
    # Hand-picked (start, end) ranges in seconds, used instead of detection.
    cuts: list[tuple[float, float]] = field(default_factory=list)
    fade_in: float = 0.015
    fade_out: float = 0.06
    # Clip numbers the listener kept as a candidate (cut as with the defaults above), in place of all of them.
    keep: list[int] = field(default_factory=list)
    # Ship the noise-reduced clips (`denoise`), as the listener chose them on the Clips page.
    clean: bool = False
    # How to clean: keep only this band first (Hz), then how far to turn the noise down (dB, 0 for not at all) and
    # over how long its quietest moment is looked for. The defaults suit birdsong; ringing bells need gentler ones.
    clean_band: tuple[int, int] | None = None
    clean_depth: float = -25
    clean_window: float = 3.0
    # How loud to make the clips (dB). Lower for a drone, which is heard as louder than calls of the same level.
    loudness: float = -20


BL = "CC BY 4.0"
COMMONS = "https://commons.wikimedia.org/wiki/File:"


def bl(voice: str, file: str, mode: str, recordist: str, **more) -> Source:
    """A British Library recording on Wikimedia Commons (CC BY 4.0, permission ticket 2016091410010407)."""
    return Source(voice, file, mode, f"{recordist}, British Library", COMMONS + file, BL, **more)


# Single plucked notes of a classical guitar from one pack, all of A major pentatonic from low to high E, by Freesound
# number and length. `phrases` in src/audio/scheduler.ts counts on them being in this order.
GUITAR = [
    ("E2", 182960, 5.2),
    ("F#2", 183034, 4.16),
    ("A2", 182963, 5.2),
    ("B2", 183031, 5.2),
    ("C#3", 182994, 5.2),
    ("E3", 183081, 4.16),
    ("F#3", 182973, 5.2),
    ("A3", 183086, 3.12),
    ("B3", 183011, 3.12),
    ("C#4", 183067, 3.12),
    ("E4", 183002, 3.12),
    ("F#4", 183062, 3.12),
    ("A4", 183075, 3.12),
    ("B4", 183070, 3.12),
    ("C#5", 183051, 1.56),
    ("E5", 182950, 1.56),
]

SOURCES = [
    Source("birds-blackbird-song", "811988__richwise__blackbird-isolated.wav", "song",
           "richwise", "https://freesound.org/people/richwise/sounds/811988/",
           exclude=[45.06]),
    Source("birds-blackbird-chirp", "751139__claraluzia__blackbird-alarm-calls.wav", "call",
           "claraluzia", "https://freesound.org/people/claraluzia/sounds/751139/"),
    Source("birds-robin-song", "725331__sachajulien__robin-song-good-quality-forest-south-of-france.wav", "song",
           "Sacha.Julien", "https://freesound.org/people/Sacha.Julien/sounds/725331/",
           # Whole songs of up to about 6 s; 4.5 s dropped four of them. The 8 s stretch at 59 s dips at 6.8 s,
           # so it is probably a song with the start of the next.
           max_len=6.5),
    Source("birds-robin-chirp", "165527__inchadney__robin-alarm-call.wav", "call",
           "inchadney", "https://freesound.org/people/inchadney/sounds/165527/"),
    Source("birds-great-tit-song", "346066__pulswelle__great-tit-at-dawn-kohlmeise.wav", "song",
           "pulswelle", "https://freesound.org/people/pulswelle/sounds/346066/"),
    Source("birds-wren-song", "734533__sachajulien__wren-song-close.wav", "song",
           "Sacha.Julien", "https://freesound.org/people/Sacha.Julien/sounds/734533/",
           # Whole songs last about 8 s. A shorter limit drops them all and leaves scraps of a distant bird.
           # The 15 s stretch at 101 s dips in its middle: two songs run together. The 10.5 s one is left out too.
           max_len=9),
    Source("birds-wren-chirp", "836392__newtad1__eurasian-wren-alarm-close.wav", "call",
           "newtad1", "https://freesound.org/people/newtad1/sounds/836392/"),
    # British Library, Cardiganshire, Wales, 2 August 1988 (W TYTO ALBA R1 C16); CC BY 4.0 with permission
    # ticket 2016091410010407. Kept by the listener as a candidate. Two whole screeches.
    Source("birds-barn-owl-call", "Barn_Owl_(Tyto_alba)_(W_TYTO_ALBA_R1_C16).ogg", "song",
           "Victor C. Lewis, British Library",
           "https://commons.wikimedia.org/wiki/File:Barn_Owl_(Tyto_alba)_(W_TYTO_ALBA_R1_C16).ogg", "CC BY 4.0"),
    # Kept by the listener as candidates (lab/feedback.json, `candidates`), with the clip numbers they kept.
    # Where two recordings of a species passed, the one with more clips kept is here; the other is bookmarked
    # in TODO.md. Recording details are on the Clips page and in DESIGN.md.
    bl("birds-mistle-thrush-song", "Mistle_Thrush_(Turdus_viscivorus)_(W1CDR0000636_BD11).ogg", "song",
       "Richard Ranft", clean=True),
    # 6 and 7 have another bird over them.
    bl("birds-black-redstart-song", "Black_Redstart_(Phoenicurus_ochruros)_(W1CDR0000253_BD17).ogg", "song",
       "Julian Burcher", keep=[1, 2, 3, 4, 5, 8], clean=True),
    bl("birds-chough-call", "Chough_(Pyrrhocorax_pyrrhocorax)_(W_PYRRHOCORAX_PYRRHOCORAX_R1_C17).ogg", "call",
       "Victor C. Lewis", clean=True),
    Source("birds-chiffchaff-song", "681378__naturenotesuk__common-chiffchaff-singing-in-the-rain.wav", "song",
           "naturenotesuk", "https://freesound.org/people/naturenotesuk/sounds/681378/", "CC BY 4.0",
           keep=[2, 3, 4, 5, 6], clean=True),
    # The others have other birds behind them.
    Source("birds-cuckoo-call", "72699__benboncan__cuckoo.wav", "low-song",
           "Benboncan", "https://freesound.org/people/Benboncan/sounds/72699/", "CC BY 4.0",
           keep=[1, 3, 6, 7], clean=True),
    # Clip 4 is loudest at 175 Hz as recorded (ship engines); cleaned, at 1.6 kHz, with the others (1.75–2.5 kHz).
    Source("birds-curlew-call", "565300__klankbeeld__curlew-river-scheldenl-751am-210303_0264.wav", "song",
           "klankbeeld", "https://freesound.org/people/klankbeeld/sounds/565300/", "CC BY 4.0",
           max_len=7, keep=[1, 2, 4, 5], clean=True),
    Source("birds-marsh-warbler-song", "580680__klankbeeld__march-warbler-denoise-1149am-210702_0300.wav", "song",
           "klankbeeld", "https://freesound.org/people/klankbeeld/sounds/580680/", "CC BY 4.0",
           max_len=9, clean=True),
    Source("birds-song-thrush-song", "117103__inchadney__song-thrush.wav", "song",
           "inchadney", "https://freesound.org/people/inchadney/sounds/117103/", "CC BY 4.0",
           max_len=5.5, clean=True),
    Source("birds-tawny-owl-call", "116663__benboncan__a-parliament-of-tawny-owls.wav", "low-song",
           "Benboncan", "https://freesound.org/people/Benboncan/sounds/116663/", "CC BY 4.0", clean=True),
    # 6 to 8 are the recordist talking.
    Source("birds-chaffinch-song", "725328__sachajulien__common-chaffinch-fringilla-coelebs-song.wav", "song",
           "Sacha.Julien", "https://freesound.org/people/Sacha.Julien/sounds/725328/",
           keep=[1, 2, 3, 4, 5], clean=True),
    # East Africa. Clip 1 rejected; the others kept as recorded.
    bl("birds-white-browed-robin-chat-song", "White-browed_Robin_Chat_(Cossypha_heuglini)_(022A-WA03044X0023-0007M0).ogg",
       "song", "A.R. Gregory", max_len=6.5, keep=[2, 3, 4, 5, 6]),
    bl("birds-red-chested-cuckoo-call", "Red-chested_Cuckoo_(Cuculus_solitarius)_(022A-WA03044X0017-0013M0).ogg",
       "song", "A.R. Gregory", clean=True),
    # A pair's duet, as the species sings.
    bl("birds-black-headed-gonolek-song", "Black-headed_Gonolek_(Laniarius_erythrogaster)_(022A-WA03044X0020-0017M0).ogg",
       "song", "A.R. Gregory", clean=True),
    # Two birds drumming on separate trees; these are the nearer one's rolls. 7 and 8 rejected.
    Source("birds-woodpecker-drumming", "freesound-65883-preview.ogg", "drum",
           "Benboncan", "https://freesound.org/people/Benboncan/sounds/65883/", "CC BY 4.0",
           cuts=[(9.04, 9.64), (16.96, 17.6), (22.84, 23.36), (34.3, 34.84), (40, 40.92), (53.12, 53.78), (61.64, 62.22), (75.68, 76.36), (83.62, 84.22), (89.4, 89.96)],
           keep=[1, 2, 3, 4, 5, 6], clean=True),
    # Not birds: cut by hand, kept by the listener as candidates. A sound may take several recordings, listed
    # one after another. `freesound-<id>-preview.ogg` is the public preview of a Freesound sound.
    # Both bells were kept with a request to clean them. Noise reduction distorted Ghent's, so only its hiss is filtered off.
    Source("human-countryside-church-bells", "freesound-663380-preview.ogg", "wide",
           "uniuniversal", "https://freesound.org/people/uniuniversal/sounds/663380/",
           cuts=[(0, 20), (25, 45)], fade_in=2, fade_out=4, clean=True, clean_band=(110, 2600), clean_depth=0),
    Source("human-countryside-church-bells", "freesound-398195-preview.ogg", "wide",
           "InspectorJ", "https://freesound.org/people/InspectorJ/sounds/398195/", "CC BY 4.0",
           cuts=[(0, 18), (10, 30.9)], fade_in=2, fade_out=4, clean=True, clean_band=(480, 9000), clean_depth=-12, clean_window=8),
    Source("human-countryside-train-passing", "freesound-239547-preview.ogg", "wide",
           "lonemonk", "https://freesound.org/people/lonemonk/sounds/239547/", "CC BY 4.0",
           cuts=[(48, 188), (45, 100)], fade_in=4, fade_out=8),
    # 2 rejected.
    Source("human-countryside-sheep", "freesound-210511-preview.ogg", "wide",
           "Yuval", "https://freesound.org/people/Yuval/sounds/210511/",
           cuts=[(1.26, 2.5), (3.9, 4.55), (5.94, 7.2), (9.98, 11.05), (12.88, 13.95), (21.5, 22.9), (27.1, 28.05), (28.7, 30)], fade_in=0.03, fade_out=0.15, keep=[1, 3, 4, 5, 6, 7, 8]),
    # 5 is a dog.
    Source("human-countryside-sheep", "freesound-362283-preview.ogg", "wide",
           "zachrau", "https://freesound.org/people/zachrau/sounds/362283/",
           cuts=[(0.05, 1.9), (2.05, 8.85), (9.05, 11.5), (11.7, 12.85), (14.1, 15.4)], fade_in=0.03, fade_out=0.15, keep=[1, 2, 3, 4]),
    Source("human-countryside-cowbells", "freesound-320677-preview.ogg", "wide",
           "aUREa", "https://freesound.org/people/aUREa/sounds/320677/",
           cuts=[(60, 80), (110, 130), (170, 190)], fade_in=2, fade_out=4),
    Source("human-crowd-distant-voices", "freesound-546676-preview.ogg", "wide",
           "trezz77", "https://freesound.org/people/trezz77/sounds/546676/",
           cuts=[(3, 23), (28, 48)], fade_in=2, fade_out=4),
    Source("human-crowd-distant-voices", "freesound-333395-preview.ogg", "wide",
           "jayfrosting", "https://freesound.org/people/jayfrosting/sounds/333395/",
           cuts=[(0.3, 7.8)], fade_in=1.5, fade_out=2),
    # Vehicles over the synthesised city, a rare event of its bed: two near cars, one far off, and one going by in the
    # city the listener preferred. Levelled to stand out from the hum, near ones most.
    Source("human-city-car-passing", "freesound-505374-preview.ogg", "wide",
           "klankbeeld", "https://freesound.org/people/klankbeeld/sounds/505374/", BL,
           cuts=[(0, 14)], fade_in=2.5, fade_out=5, loudness=-13),
    Source("human-city-car-passing", "freesound-465397-preview.ogg", "wide",
           "JPBILLINGSLEYJR", "https://freesound.org/people/JPBILLINGSLEYJR/sounds/465397/",
           cuts=[(2.5, 8)], fade_in=1, fade_out=1.5, loudness=-14),
    Source("human-city-car-passing", "freesound-871593-preview.ogg", "wide",
           "brunoboselli", "https://freesound.org/people/brunoboselli/sounds/871593/",
           cuts=[(7, 21)], fade_in=3, fade_out=4, loudness=-13),
    Source("human-city-car-passing", "freesound-332783-preview.ogg", "wide",
           "be_a_hero_not_a_patriot", "https://freesound.org/people/be_a_hero_not_a_patriot/sounds/332783/",
           cuts=[(116, 136)], fade_in=5, fade_out=6, clean=True, clean_band=(180, 12000), clean_depth=0, loudness=-18),
    # Rarer than the cars: a motorcycle far off in the night, two going by nearer, and trams.
    Source("human-city-motorcycle", "freesound-844927-preview.ogg", "wide",
           "petruchio_ru", "https://freesound.org/people/petruchio_ru/sounds/844927/",
           cuts=[(76, 99)], fade_in=4, fade_out=6, loudness=-15),
    Source("human-city-motorcycle", "freesound-554486-preview.ogg", "wide",
           "klankbeeld", "https://freesound.org/people/klankbeeld/sounds/554486/", BL,
           cuts=[(0.2, 14)], fade_in=2, fade_out=4, loudness=-13),
    Source("human-city-motorcycle", "freesound-484486-preview.ogg", "wide",
           "JPBILLINGSLEYJR", "https://freesound.org/people/JPBILLINGSLEYJR/sounds/484486/",
           cuts=[(0.2, 15.3)], fade_in=2, fade_out=4, loudness=-13),
    Source("human-city-tram", "freesound-332065-preview.ogg", "wide",
           "TheSoundcatcher", "https://freesound.org/people/TheSoundcatcher/sounds/332065/", BL,
           cuts=[(0.2, 23.5)], fade_in=4, fade_out=5, loudness=-14),
    Source("human-city-tram", "freesound-812395-preview.ogg", "wide",
           "kevp888", "https://freesound.org/people/kevp888/sounds/812395/", BL,
           cuts=[(0.5, 16)], fade_in=2.5, fade_out=4, loudness=-13),
    # A real lid bobbing on the steam, a rare event of the cooking pot: each run of rattles between two rests.
    Source("human-camping-pot-lid", "freesound-825740-preview.ogg", "wide",
           "Sadiquecat", "https://freesound.org/people/Sadiquecat/sounds/825740/",
           cuts=[(5.2, 9.05), (9.45, 10.3), (10.7, 12.8), (16.4, 19.05), (19.45, 21.7)], fade_in=0.12, fade_out=0.25, loudness=-20),
    *(Source("human-camping-guitar", f"freesound-{number}-preview.ogg", "wide",
             "quartertone", f"https://freesound.org/people/quartertone/sounds/{number}/", BL,
             # The recordings stop while the low strings still ring.
             cuts=[(0, seconds)], fade_in=0.001, fade_out=0.3 * seconds, loudness=-22) for _, number, seconds in GUITAR),
    Source("wind-storm-distant-thunder", "freesound-195522-preview.ogg", "wide",
           "sarson", "https://freesound.org/people/sarson/sounds/195522/",
           cuts=[(0.3, 17.1)], fade_in=0.5, fade_out=2),
    Source("wind-storm-distant-thunder", "freesound-367702-preview.ogg", "wide",
           "BlueDelta", "https://freesound.org/people/BlueDelta/sounds/367702/",
           cuts=[(0, 30), (8, 40)], fade_in=0.5, fade_out=5),
    Source("wind-storm-close-thunder", "freesound-536903-preview.ogg", "wide",
           "cognito perceptu", "https://freesound.org/people/cognito%20perceptu/sounds/536903/",
           cuts=[(2.1, 10.5)], fade_in=0.03, fade_out=1.5),
    Source("wind-storm-close-thunder", "freesound-536900-preview.ogg", "wide",
           "cognito perceptu", "https://freesound.org/people/cognito%20perceptu/sounds/536900/",
           cuts=[(1.7, 12.9)], fade_in=0.03, fade_out=1.5),
    Source("wind-storm-close-thunder", "freesound-347853-preview.ogg", "wide",
           "cognito perceptu", "https://freesound.org/people/cognito%20perceptu/sounds/347853/",
           cuts=[(0.88, 15.5)], fade_in=0.03, fade_out=1.5),
    Source("wind-storm-close-thunder", "freesound-505113-preview.ogg", "wide",
           "Fission9", "https://freesound.org/people/Fission9/sounds/505113/",
           cuts=[(0.52, 8.6)], fade_in=0.03, fade_out=1.5),
    Source("wind-storm-close-thunder", "freesound-350506-preview.ogg", "wide",
           "Spennnyyy", "https://freesound.org/people/Spennnyyy/sounds/350506/", "CC BY 4.0",
           cuts=[(0.86, 12)], fade_in=0.03, fade_out=1.5),
    Source("frogs-croak", "532235__shaunhillyard__frog-croaking-uk-common-frog.wav", "frog-croak",
           "shaunhillyard", "https://freesound.org/people/shaunhillyard/sounds/532235/"),
    Source("frogs-chirp", "15689__reinsamba__tree-frog.wav", "tree-frog",
           "reinsamba", "https://freesound.org/people/reinsamba/sounds/15689/", "CC BY 4.0"),
    Source("frogs-squeak", "157811__chrisfurby__midwife-toad-extract.wav", "midwife-toad",
           "chrisfurby", "https://freesound.org/people/chrisfurby/sounds/157811/"),
    Source("frogs-bellow", "188723__soloan__bullfrog-concerto.wav", "bullfrog",
           "soloan", "https://freesound.org/people/soloan/sounds/188723/", "CC BY 4.0"),
    Source("trees-creaking-wood",
           "140047__felixblume__a-tree-is-creaking-in-the-patagonian-forest-of-argentina-in-a-deep-creaky-sound"
           "-argentina-tierra-del-fuego.wav", "creak",
           "felix.blume", "https://freesound.org/people/felix.blume/sounds/140047/"),
    Source("insects-grasshopper", "578702__spicydofu__grasshopper-singing.wav", "grasshopper",
           "SpicyDofu", "https://freesound.org/s/578702/",
           # Cut in the silent gaps between notes.
           cuts=[(0.26, 2.41), (0.26, 4.75), (1.03, 3.45), (2.41, 4.75)], fade_in=0.005, fade_out=0.02),
    Source("insects-bumblebee", "Bombus_buzz.ogg", "bumblebee",
           "Mysid", "https://commons.wikimedia.org/wiki/File:Bombus_buzz.ogg", "Public domain",
           cuts=[(1.0, 2.9), (3.6, 9.8)], fade_in=0.35, fade_out=0.35, loudness=-28),
]


def decode(path: Path, highpass: int | None = None, lowpass: int | None = None) -> np.ndarray:
    filters = []
    if highpass:
        filters.append(f"highpass=f={highpass}:poles=2")
    if lowpass:
        filters.append(f"lowpass=f={lowpass}:poles=2")
    cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR)]
    if filters:
        cmd += ["-af", ",".join(filters)]
    cmd += ["-f", "f32le", "-"]
    raw = subprocess.run(cmd, check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def frames_db(x: np.ndarray) -> np.ndarray:
    n = len(x) // HOP
    frames = x[: n * HOP].reshape(n, HOP)
    rms = np.sqrt(np.mean(frames**2, axis=1) + 1e-12)
    return 20 * np.log10(rms)


def flatness(x: np.ndarray) -> np.ndarray:
    """Spectral flatness per 10 ms frame (1 = noise-like, 0 = tonal)."""
    win = 1024
    n = (len(x) - win) // HOP
    idx = np.arange(win)[None, :] + HOP * np.arange(n)[:, None]
    spec = np.abs(np.fft.rfft(x[idx] * np.hanning(win), axis=1)) + 1e-9
    band = spec[:, 6:90]  # roughly 300 Hz to 4 kHz
    return np.exp(np.mean(np.log(band), axis=1)) / np.mean(band, axis=1)


def periodicity(x: np.ndarray) -> float:
    """How strongly the envelope repeats at drumming rates (10–40 knocks per second)."""
    env = np.abs(x)
    k = SR // 1000
    env = env[: len(env) // k * k].reshape(-1, k).max(axis=1)  # 1 ms envelope
    env = env - env.mean()
    if len(env) < 200 or not env.any():
        return 0.0
    ac = np.correlate(env, env, "full")[len(env) - 1 :]
    ac /= ac[0]
    return float(ac[25:100].max())


def regions(active: np.ndarray, mode: Mode, max_len: float) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    start = None
    for i, on in enumerate(np.append(active, False)):
        if on and start is None:
            start = i
        elif not on and start is not None:
            out.append((start, i))
            start = None
    merged: list[tuple[int, int]] = []
    gap = int(mode.merge_gap * SR / HOP)
    for a, b in out:
        if merged and a - merged[-1][1] <= gap:
            merged[-1] = (merged[-1][0], b)
        else:
            merged.append((a, b))
    lo, hi = int(mode.min_len * SR / HOP), int(max_len * SR / HOP)
    return [(a, b) for a, b in merged if lo <= b - a <= hi]


def tail(active: np.ndarray, end: int, mode: Mode) -> int:
    """Samples to keep after a phrase that ends at frame `end`: `post`, or less where the next one starts sooner,
    or the clip would end on its chopped start. Stops 20 ms before that, as a call swells before it counts as active."""
    post = int(mode.post * SR)
    following = np.flatnonzero(active[end : end + -(-post // HOP)])
    return min(post, max(0, (int(following[0]) - 2) * HOP)) if len(following) else post


def encode(samples: np.ndarray, path: Path, rate: str = "64k") -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        # bitexact and a fixed stream serial make the same clip encode to the same bytes.
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
         "-c:a", "libopus", "-b:a", rate, "-fflags", "+bitexact", "-flags:a", "+bitexact",
         "-serial_offset", "1", str(path)],
        input=samples.astype(np.float32).tobytes(), check=True,
    )


def _stft(x: np.ndarray, win: int = 2048, hop: int = 512) -> tuple[np.ndarray, np.ndarray, int]:
    w = np.hanning(win + 1)[:-1]
    pad = np.concatenate([np.zeros(win), x, np.zeros(win)]).astype(np.float32)
    n = (len(pad) - win) // hop + 1
    out = np.empty((n, win // 2 + 1), np.complex64)
    for a in range(0, n, 1500):
        b = min(n, a + 1500)
        idx = np.arange(win)[None, :] + hop * np.arange(a, b)[:, None]
        out[a:b] = np.fft.rfft(pad[idx] * w, axis=1)
    return out, w, len(pad)


def _istft(spec: np.ndarray, w: np.ndarray, size: int, length: int, win: int = 2048, hop: int = 512) -> np.ndarray:
    out, norm = np.zeros(size), np.zeros(size)
    for a in range(0, len(spec), 1500):
        for i, f in enumerate(np.fft.irfft(spec[a : a + 1500], n=win, axis=1) * w):
            out[(a + i) * hop : (a + i) * hop + win] += f
            norm[(a + i) * hop : (a + i) * hop + win] += w**2
    return (out / np.maximum(norm, 1e-6))[win : win + length].astype(np.float32)


def denoise(x: np.ndarray, depth_db: float = -25, window_s: float = 3.0) -> tuple[np.ndarray, tuple[int, int]]:
    """Takes the background out of a recording and returns it with the band kept (Hz).

    - The noise is followed as it changes: per frequency, the minimum of the smoothed power over a sliding 3 s
      window (minimum statistics), so traffic or wind that swells and fades is tracked.
    - The gain is decision-directed (Ephraim and Malah), smoothed over time, so single bins do not flicker
      into the watery "musical noise" of plain gating.
    - Frequencies more than an octave outside the bird's band (where it stands clear of the noise most often)
      fall to the floor over a third of an octave: rumble under a songbird goes.
    Nothing falls below `depth_db`, so the bird is never cut. On test noise that swells: noise down 31 dB,
    a test call within -30 dB of the original."""
    hop = 512
    spec, w, size = _stft(x)
    power = (np.abs(spec) ** 2).astype(np.float32)
    n, k = power.shape
    smooth = np.empty_like(power)
    acc = power[0].copy()
    for t in range(n):
        acc = 0.85 * acc + 0.15 * power[t]
        smooth[t] = acc
    # The frames over the silent padding at either end would make the noise look like nothing.
    edge = 2048 // hop + 1
    smooth[: edge * 3] = np.maximum(smooth[: edge * 3], smooth[edge * 3])
    smooth[-edge:] = np.maximum(smooth[-edge:], smooth[-edge - 1])
    sub = 12
    blocks = -(-n // sub)
    padded = np.concatenate([smooth, np.repeat(smooth[-1:], blocks * sub - n, 0)])
    block_min = padded.reshape(blocks, sub, k).min(1)
    span = max(1, int(window_s * SR / hop / sub))
    noise_b = np.array([block_min[max(0, b - span // 2) : b + span // 2 + 1].min(0) for b in range(blocks)])
    noise = np.repeat(noise_b, sub, 0)[:n] * 1.8 + 1e-12  # the minimum sits below the mean
    floor = 10 ** (depth_db / 10)
    gain = np.empty_like(power)
    prev = np.zeros(k, np.float32)
    for t in range(n):
        xi = np.maximum(0.98 * prev / noise[t] + 0.02 * np.maximum(power[t] / noise[t] - 1, 0), floor)
        g = xi / (1 + xi)
        gain[t] = g
        prev = g**2 * power[t]
    gain = np.maximum(gain, 10 ** (depth_db / 20))
    # The bird's band: where a frequency stands 8 dB clear of the noise far more often than usual, in the
    # busiest fifth of the frames; widened by an octave each way, as a song's quieter notes may lie outside.
    clear = power > 6 * noise
    busy = clear.sum(1) >= np.percentile(clear.sum(1), 80)
    often = np.convolve(clear[busy].mean(0), np.ones(9) / 9, "same")
    mark = np.where(often > max(3 * np.median(often), 0.05), often, 0)
    freqs = np.fft.rfftfreq(2048, 1 / SR)
    if mark.sum() > 0:
        c = np.cumsum(mark) / mark.sum()
        lo = max(80.0, float(freqs[np.searchsorted(c, 0.02)]) / 2)
        hi = min(SR / 2, float(freqs[np.searchsorted(c, 0.98)]) * 2)
        f = np.maximum(freqs, 1)
        octaves = np.where(f < lo, np.log2(f / lo), np.where(f > hi, np.log2(f / hi), 0))
        ramp = 0.5 - 0.5 * np.cos(np.pi * np.clip(1 + octaves / 0.33, 0, 1))
        least = 10 ** (depth_db / 20)
        gain = gain * (least + (1 - least) * ramp)[None, :]
    else:
        lo, hi = 0.0, SR / 2
    return _istft(spec * gain, w, size, len(x)), (round(lo), round(hi))


def keep_band(x: np.ndarray, lo: float, hi: float) -> np.ndarray:
    """Only the frequencies from `lo` to `hi`, falling away over half an octave on either side."""
    spec = np.fft.rfft(x)
    f = np.maximum(np.fft.rfftfreq(len(x), 1 / SR), 1)
    outside = np.maximum(np.log2(lo / f), np.log2(f / hi)) / 0.5
    return np.fft.irfft(spec * (0.5 + 0.5 * np.cos(np.pi * np.clip(outside, 0, 1))), len(x)).astype(np.float32)


def cleaned_up(x: np.ndarray, src: Source) -> tuple[np.ndarray, tuple[int, int]]:
    """The recording cleaned the way `src` says, and the band kept."""
    if src.clean_band:
        x = keep_band(x, *src.clean_band)
    y, band = denoise(x, src.clean_depth, src.clean_window) if src.clean_depth else (x, (0, SR // 2))
    lo, hi = src.clean_band or band
    return y, (max(lo, band[0]), min(hi, band[1]))


def level(clip: np.ndarray, target_rms_db: float = -20, peak_db: float = -1) -> np.ndarray:
    active = clip[np.abs(clip) > np.abs(clip).max() * 0.05]
    rms = np.sqrt(np.mean(active**2)) if len(active) else 1e-6
    gain = 10 ** (target_rms_db / 20) / rms
    peak = np.abs(clip).max() * gain
    gain *= min(1.0, 10 ** (peak_db / 20) / peak)
    return clip * gain


def fade(clip: np.ndarray, fade_in: float = 0.015, fade_out: float = 0.06) -> np.ndarray:
    a, b = int(fade_in * SR), int(fade_out * SR)
    clip = clip.copy()
    clip[:a] *= np.linspace(0, 1, a)
    clip[-b:] *= np.linspace(1, 0, b)
    return clip


@dataclass
class Candidate:
    """A recording proposed for the app, waiting for the listener's verdict. Details come from its file page."""

    voice: str
    species: str
    origin: str
    file: str
    mode: str
    recordist: str
    url: str
    licence: str
    recorded: str
    # The recording's own ID at the British Library (from the file name; the page's shelfmark field is unreliable).
    shelfmark: str
    # What the species sounds like, from a published description, to check the clips against.
    listen: str = ""
    doubts: str = ""
    max_len: float | None = None
    exclude: list[float] = field(default_factory=list)
    # As in Source.
    cuts: list[tuple[float, float]] = field(default_factory=list)
    fade_in: float = 0.015
    fade_out: float = 0.06
    # Offer noise-reduced clips too, and mark the noisy ones. `denoise` is tuned to a bird's band, so not for other sounds.
    clean: bool = True
    # How to clean: keep only this band first (Hz), then how far to turn the noise down (dB, 0 for not at all) and
    # over how long its quietest moment is looked for. The defaults suit birdsong; ringing bells need gentler ones.
    clean_band: tuple[int, int] | None = None
    clean_depth: float = -25
    clean_window: float = 3.0


# What a candidate needs only for cutting, left out of candidates.json.
CUTTING = ("max_len", "exclude", "cuts", "fade_in", "fade_out", "clean", "clean_band", "clean_depth", "clean_window")


def freesound(author: str, number: int) -> tuple[str, str, str]:
    """File, author and page of a Freesound sound, as its public preview, under the same licence."""
    return f"freesound-{number}-preview.ogg", author, f"https://freesound.org/people/{author.replace(' ', '%20')}/sounds/{number}/"


def sound(voice: str, name: str, group: str, source: tuple[str, str, str], licence: str, recorded: str,
          cuts: list[tuple[float, float]], fades: tuple[float, float] = (0.2, 0.4), mode: str = "wide", **more) -> Candidate:
    """A candidate that is not a bird: cut by hand, and cleaned only when asked. `group` is where it would go in the catalogue."""
    file, author, url = source
    return Candidate(voice, name, group, file, mode, author, url, licence, recorded, "", cuts=cuts, fade_in=fades[0], fade_out=fades[1],
                     **{"clean": False, **more})


CC0 = "CC0 1.0"
NOWHERE = "place and date not given"
NHM = "Natural History Museum, London"
STEPS = "Even steps of one person, each clear of the next: single steps are cut out and walked afresh, so wind or birds between them matter less."
CLOSE = "One crack and its roll. It should not startle by its first moment alone."
NO_WORDS = "A murmur. Reject any clip with a word you can make out."


# British Library wildlife recordings on Wikimedia Commons, CC BY 4.0 with a permission ticket
# (2016091410010407), except where `doubts` says otherwise. Most of the library's European birds there are
# CC BY-SA 4.0, which the recordings policy does not allow.
CANDIDATES = [
    Candidate("birds-turtle-dove-call", "Turtle dove", "Europe", "European_Turtle_Dove_(Streptopelia_turtur)_(W_STREPTOPELIA_TURTUR_R2_C3).ogg", "low-song",
              "Rex Ashby", COMMONS + "European_Turtle_Dove_(Streptopelia_turtur)_(W_STREPTOPELIA_TURTUR_R2_C3).ogg", BL, "Hampshire, England, 13 March 1987", "W STREPTOPELIA TURTUR R2 C3", listen="A deep, vibrating, purring 'turrr, turrr' (Wikipedia).",
              doubts="Recorded in March, before turtle doves usually return from Africa (late April)."),
    Candidate("birds-oystercatcher-call", "Oystercatcher", "Europe", "Eurasian_Oystercatcher_(Haematopus_ostralegus)_(W_HAEMATOPUS_OSTRALEGUS_R4_C7).ogg", "call",
              "William Sinclair", COMMONS + "Eurasian_Oystercatcher_(Haematopus_ostralegus)_(W_HAEMATOPUS_OSTRALEGUS_R4_C7).ogg", BL, "Loch Fleet, Scotland, 4 June 1991", "W HAEMATOPUS OSTRALEGUS R4 C7", listen="A distinctive loud piping (Wikipedia)."),
    Candidate("birds-common-bulbul-song", "Common bulbul", "East Africa", "Dark-capped_Bulbul_(Pycnonotus_tricolor_layardi)_(022A-WA03044X0003-0013M0).oga", "song",
              "A.R. Gregory", COMMONS + "Dark-capped_Bulbul_(Pycnonotus_tricolor_layardi)_(022A-WA03044X0003-0013M0).oga", BL, "35 km north of Mombasa, Kenya, 1968", "022A-WA03044X0003-0013M0", listen="A loud 'doctor-quick doctor-quick be-quick be-quick' (Wikipedia).",
              doubts="The British Library calls it Garden Bulbul (Pycnonotus barbatus); Commons renamed it Dark-capped Bulbul, P. tricolor layardi, "
                     "a southern African form. Near Mombasa it is P. barbatus, so the original name is kept. Its page has no permission ticket."),
    Candidate("birds-black-cuckoo-call", "Black cuckoo", "East Africa", "Black_Cuckoo_(Cuculus_clamosus)_(022A-WA03044X0014-0013M0).ogg", "low-song",
              "A.R. Gregory", COMMONS + "Black_Cuckoo_(Cuculus_clamosus)_(022A-WA03044X0014-0013M0).ogg", BL, "Mtembur area, Kenya, 3 May 1971", "022A-WA03044X0014-0013M0", listen="Wikipedia gives no description of its voice: judge by ear against other recordings of the species."),
    Candidate("birds-grey-capped-warbler-song", "Grey-capped warbler", "East Africa", "Grey-capped_Warbler_(Eminia_lepida)_(022A-WA03044X0023-0016M0).ogg", "song",
              "A.R. Gregory", COMMONS + "Grey-capped_Warbler_(Eminia_lepida)_(022A-WA03044X0023-0016M0).ogg", BL, "Chepareria, Kenya, 30 April 1974", "022A-WA03044X0023-0016M0", listen="A loud, varied series of trills and whistles lasting 6 to 20 seconds; in duets the female adds a dry trill of up to 7 notes a second (Wikipedia).", max_len=20),
    Candidate("birds-yellow-rumped-tinkerbird-song", "Yellow-rumped tinkerbird", "East Africa", "Yellow-rumped_Tinkerbird_(Pogoniulus_bilineatus)_(022A-WA03044X0025-0010M0).ogg", "song",
              "A.R. Gregory", COMMONS + "Yellow-rumped_Tinkerbird_(Pogoniulus_bilineatus)_(022A-WA03044X0025-0010M0).ogg", BL, "Saiwa Swamp, Kenya, 2 May 1974", "022A-WA03044X0025-0010M0", listen="Wikipedia gives no description of its voice: judge by ear against other recordings of the species."),
    Candidate("birds-slate-coloured-boubou-song", "Slate-coloured boubou", "East Africa", "Slate-coloured_Boubou_(Laniarius_funebris)_(022A-WA03044X0020-0012M0).ogg", "song",
              "A.R. Gregory", COMMONS + "Slate-coloured_Boubou_(Laniarius_funebris)_(022A-WA03044X0020-0012M0).ogg", BL, "near Kitale, Kenya, 28 April 1974", "022A-WA03044X0020-0012M0", listen="Duets; the male's calls include a noisy 'shhhhh', strong clicks and 'coco-weet' rising at the end; calls differ from region to region (Wikipedia).",
              doubts="A duet of a pair, so two birds in one clip, as the species sings."),
    Candidate("birds-black-headed-oriole-song", "Black-headed oriole", "East Africa", "Black-headed_Oriole_(Oriolus_larvatus)_(022A-WA03044X0032-0012M0).ogg", "song",
              "A.R. Gregory", COMMONS + "Black-headed_Oriole_(Oriolus_larvatus)_(022A-WA03044X0032-0012M0).ogg", BL, "Masai Mara Game Reserve, Kenya, 21 May 1974", "022A-WA03044X0032-0012M0", listen="A liquid warble mixed with imitations and whistles (Wikipedia)."),
    Candidate("birds-spotted-morning-thrush-song", "Spotted morning thrush", "East Africa", "Spotted_Morning_Thrush_(Cichladusa_guttata)_(022A-WA03044X0027-0006M0).ogg", "song",
              "A.R. Gregory", COMMONS + "Spotted_Morning_Thrush_(Cichladusa_guttata)_(022A-WA03044X0027-0006M0).ogg", BL, "Magadi Road, southwest Kenya, 24 July 1974", "022A-WA03044X0027-0006M0", listen="Varied, with imitations; pairs duet for 8 to 20 seconds, the female filling the gaps between the male's notes (Wikipedia, as spotted palm thrush).", max_len=20),
    Candidate("birds-joyful-greenbul-song", "Joyful greenbul", "East Africa", "Joyful_Greenbul_(Chlorocichla_laetissima)_(022A-WA03044X0015-0007M0).ogg", "song",
              "A.R. Gregory", COMMONS + "Joyful_Greenbul_(Chlorocichla_laetissima)_(022A-WA03044X0015-0007M0).ogg", BL, "Kitale, Kenya, 2 May 1971", "022A-WA03044X0015-0007M0", listen="Wikipedia gives no description of its voice: judge by ear against other recordings of the species.", max_len=7.5),
    Candidate("birds-great-blue-turaco-call", "Great blue turaco", "East Africa", "Great_Blue_Turaco_(Corythaeola_cristata)_(022A-WA03044X0043-0035M0).ogg", "low-song",
              "A.R. Gregory", COMMONS + "Great_Blue_Turaco_(Corythaeola_cristata)_(022A-WA03044X0043-0035M0).ogg", BL, "Kakamega Forest, Kenya, 25 May 1975", "022A-WA03044X0043-0035M0", listen="Wikipedia gives no description of its voice: judge by ear against other recordings of the species."),
    Candidate("birds-hadada-ibis-call", "Hadada ibis", "East Africa", "Hadada_Ibis_(Bostrychia_hagedash)_(022A-WA03044X0019-0013M0).ogg", "low-song",
              "A.R. Gregory", COMMONS + "Hadada_Ibis_(Bostrychia_hagedash)_(022A-WA03044X0019-0013M0).ogg", BL, "near Kitale, Kenya, 26 April 1974", "022A-WA03044X0019-0013M0", listen="Extremely loud 'haa-haa-haa-de-dah', three or four notes, mostly in flight in the morning and evening (Wikipedia).",
              doubts="Very loud and harsh; may startle.", max_len=6),
    Candidate("birds-grey-headed-kingfisher-call", "Grey-headed kingfisher", "East Africa", "Grey-headed_Kingfisher_(Halcyon_leucocephala)_(022A-WA03044X0041-0008M0).ogg", "song",
              "A.R. Gregory", COMMONS + "Grey-headed_Kingfisher_(Halcyon_leucocephala)_(022A-WA03044X0041-0008M0).ogg", BL, "Samburu Game Reserve, Kenya, 12 December 1974", "022A-WA03044X0041-0008M0", listen="A run of notes that rise, fall and rise again, growing more strident; warning call a series of sharp 'tchk' notes (Wikipedia)."),
    # Freesound, downloaded by the listener. Two ruled out on identification: tawny owl 867131 (named by an app,
    # "believed") and ring-necked dove 58230 (named by another user, other birds in it, South Africa). Skylark
    # 159374 left out: its one song is 27 s unbroken, as the species sings for minutes (Wikipedia).
    Candidate("birds-woodpecker-call", "Great spotted woodpecker", "Europe", "459676__karola3206__dendrocopos-major.mp3", "call",
              "Karola3206", "https://freesound.org/people/Karola3206/sounds/459676/", "CC0 1.0", "a park (place and date not given)", "", listen="A sharp 'kik', repeated as a wooden rattling 'krrarraarr' when disturbed (Wikipedia).", doubts="Named only in the title; no place or date. Clips 3 and 4 are loudest at 5.1 kHz, the others at about 2 kHz: possibly another bird.", max_len=3),
    Candidate("birds-great-tit-chirp", "Great tit", "Europe", "384524__urbansoundbcn__mallerenga-carbonera-dm.wav", "ringing-call",
              "UrbanSoundBcn", "https://freesound.org/people/UrbanSoundBcn/sounds/384524/", "CC0 1.0", "Montjuïc, Barcelona, Spain, 3 November 2017", "", listen="Contact calls 'pit', 'spick' or 'chit'; a loud 'tink' in alarm or disputes; the song is 'teacher, teacher' (Wikipedia, as summarised: not checked word for word).", doubts="The page does not say whether it is song or call: wanted here is the call, to replace the stand-in. Clip 1 is loudest at 1.9 kHz, the others at 4.3 kHz."),
    Candidate("birds-blackcap-song", "Blackcap", "Europe", "518486__karola3206__kapturka-nie-oszczedza-garda.wav", "song",
              "Karola3206", "https://freesound.org/people/Karola3206/sounds/518486/", "CC0 1.0", "forest, Kielce, Poland", "", listen="A rich musical warbling, often ending in a loud high crescendo, in bursts of up to 30 s with a short pause before each; its call a hard 'tac-tac' like stones knocking together (Wikipedia).", max_len=6.5, doubts="Clip 4 is loudest at 330 Hz, far below the others (about 3 kHz): probably another sound."),
    Candidate("birds-blackcap-song-2", "Blackcap", "Europe", "518487__karola3206__kapturka-w-parku.wav", "song",
              "Karola3206", "https://freesound.org/people/Karola3206/sounds/518487/", "CC0 1.0", "park by a river, Kielce, Poland", "", listen="A rich musical warbling, often ending in a loud high crescendo, in bursts of up to 30 s with a short pause before each; its call a hard 'tac-tac' like stones knocking together (Wikipedia).", doubts="A city park: listen for traffic and people. Clip 2 is loudest at 820 Hz, below the others (about 3.3 kHz): check it.", max_len=6.5),
    Candidate("birds-chiffchaff-song", "Chiffchaff", "Europe", "514251__karola3206__pierwiosnek.wav", "song",
              "Karola3206", "https://freesound.org/people/Karola3206/sounds/514251/", "CC0 1.0", "place and date not given (the recordist is in Kielce, Poland)", "", listen="A repetitive, cheerful 'chiff-chaff'; call 'hweet' (Wikipedia).", doubts="Other birds in the background, one tagged as screaming."),
    Candidate("birds-cuckoo-call-2", "Cuckoo", "Europe", "352125__ylearkisto__kaki-kukkuu-cuckoo-cuckooing-in-the-forest-some-insects-and-small-birds-in-the-bg-cuculus-canorus.wav", "low-song",
              "YleArkisto", "https://freesound.org/people/YleArkisto/sounds/352125/", "CC BY 4.0", "Kesälahti, Kitee, Finland, 14 June 1992", "", listen="The male's 'goo-ko' at intervals of 1 to 1.5 s, in groups of 10 to 20 with a rest of a few seconds between groups; the female has a loud bubbling call (Wikipedia).", doubts="Small birds and insects behind it."),
    Candidate("birds-tawny-owl-call", "Tawny owl", "Europe", "848240__jacekksiazek__strix-aluco-trzesn-southeastern-poland-15032026.wav", "low-song",
              "jacekksiazek", "https://freesound.org/people/jacekksiazek/sounds/848240/", "CC0 1.0", "Trześń, south-eastern Poland, 15 March 2026", "", listen="The male's quavering 'hoo … ho, ho, hoo-hoo-hoo-hoo'; the female's shrill 'kew-wick'; the familiar double hoot is the two answering each other (Wikipedia)."),
    Candidate("birds-curlew-call", "Curlew", "Europe", "72892__benboncan__curlew.wav", "song",
              "Benboncan", "https://freesound.org/people/Benboncan/sounds/72892/", "CC BY 4.0", "England (place and date not given)", "", listen="A loud 'curloo-oo' (Wikipedia).", max_len=7),
    Candidate("birds-herring-gull-call", "Herring gull", "Europe", "623933__klankbeeld__gull-at-the-coast-824am-210303_0264.wav", "song",
              "klankbeeld", "https://freesound.org/people/klankbeeld/sounds/623933/", "CC BY 4.0", "Scheldt sea dike, Rilland, Zeeland, Netherlands, 3 March 2021", "", listen="A loud, laughing call; a yelping alarm and a low, barking anxiety call; the territorial long call. Young beg with a repetitive high 'peep' (Wikipedia)."),
    Candidate("birds-herring-gull-call-2", "Herring gull", "Europe", "532092__siriusparsec__lost-seagull.wav", "song",
              "SiriusParsec", "https://freesound.org/people/SiriusParsec/sounds/532092/", "CC0 1.0", "southern Brittany, France, after a storm", "", listen="A loud, laughing call; a yelping alarm and a low, barking anxiety call; the territorial long call. Young beg with a repetitive high 'peep' (Wikipedia).", doubts="A juvenile: its calls are not an adult's. Some wind."),
    Candidate("birds-song-thrush-song", "Song thrush", "Europe", "151297__reinsamba__120405_song_thrush.wav", "song",
              "reinsamba", "https://freesound.org/people/reinsamba/sounds/151297/", "CC BY 4.0", "forest north of Cologne, Germany, spring", "", listen="A loud, clear run of musical phrases, each repeated two to four times ('filip filip filip codidio codidio quitquiquit'); more than 100 phrases. Call a short sharp 'tsip' (Wikipedia).", max_len=5.5, doubts="Clips are single phrases of 1 to 2.7 s: check that each keeps its repeats."),
    Candidate("birds-song-thrush-song-2", "Song thrush", "Europe", "789753__hamstergraf__ambbird_song-thrush-turdus-philomelos_hamstergraf_none_stereo-samsung-a52s-202406080710-krcskyles.flac", "song",
              "hamstergraf", "https://freesound.org/people/hamstergraf/sounds/789753/", "CC0 1.0", "Krč Forest, Prague, Czech Republic, June 2024", "", listen="A loud, clear run of musical phrases, each repeated two to four times ('filip filip filip codidio codidio quitquiquit'); more than 100 phrases. Call a short sharp 'tsip' (Wikipedia).", doubts="Recorded on a phone.", max_len=5.5),
    # Removed from the app earlier for background noise (TODO.md); offered again with their cleaned versions.
    Candidate("birds-chaffinch-song-2", "Chaffinch", "Europe", "423701__straget__chaffinch.wav", "song",
              "straget", "https://freesound.org/people/straget/sounds/423701/", "CC0 1.0", "place and date not given", "", listen="Males usually sing two or three song types, with regional dialects. Calls include a flight call 'tupe' and an alarm 'chink' (Wikipedia). The song is a short descending rattle ending in a flourish.",
              doubts="Taken out of the app for background noise: try the cleaned clips."),
    Candidate("birds-woodpecker-drumming", "Great spotted woodpecker", "Europe", "428146__naturenotesuk__great-spotted-woodpecker.wav", "drum",
              "naturenotesuk", "https://freesound.org/people/naturenotesuk/sounds/428146/", "CC0 1.0", "country park, Essex, England, 13 May 2018", "", listen="Drumming of about 10 to 16 strikes a second in bursts of about one second, repeated often (Wikipedia).",
              doubts="Taken out of the app for background noise (next to a road): try the cleaned clips."),
    # Not birds. Freesound ones are cut from previews.
    sound("human-walking-dry-leaves", "Dry leaves", "Walking", freesound("spenceomatic", 119765), CC0, "outdoors, " + NOWHERE, [(4, 11), (18, 25), (28, 35)], listen=STEPS, doubts="Quiet, so hiss may come up with it."),
    sound("human-walking-sand-2", "Sand", "Walking", freesound("epsilon24", 74925), CC0, "a beach, " + NOWHERE, [(0.2, 7.4)], listen=STEPS, doubts="Ten steps coming and going, with waves and people behind them, and quiet."),
    sound("human-walking-snapping-sticks-2", "Snapping sticks", "Walking", freesound("giddster", 437360), CC0, "a quiet forest, " + NOWHERE, [(2, 3.4)], (0.01, 0.2), listen="A dry twig, one snap at a time."),
    sound("human-walking-snapping-sticks-3", "Snapping sticks", "Walking", freesound("Elements-Library", 683793), CC0, NOWHERE, [(0.55, 1.6)], (0.01, 0.15), listen="A dry twig, one snap at a time.", doubts="Quiet: listen for hiss."),
    sound("human-countryside-church-bells", "Church bells", "Countryside", freesound("uniuniversal", 663380), CC0, "Ghent, Belgium, a Sunday morning", [(0, 20), (25, 45)], (2, 4), listen="Far bells that swell and fade into the air of the place.", doubts="Birds chirping in front, of no named species.", clean=True, clean_band=(110, 2600), clean_depth=0),
    sound("human-countryside-church-bells-2", "Church bells", "Countryside", freesound("InspectorJ", 398195), BL, "All Saints, Witley, England", [(0, 18), (10, 30.9)], (2, 4), listen="Far bells that swell and fade into the air of the place.", doubts="The end of a session: the bells die away during the recording.", clean=True, clean_band=(480, 9000), clean_depth=-12, clean_window=8),
    sound("human-countryside-train-passing-2", "Train passing", "Countryside", freesound("TheGeckoGeek", 712799), CC0, "a level crossing in rural Norfolk, England", [(13, 23), (27, 39), (47, 57), (57, 66)], (1, 2), listen="A passenger train close by.", doubts="The crossing's alarm may sound in it, and it is loud. The recordist and a friend talk at the start (left out)."),
    sound("wind-storm-driving-rain-2", "Driving rain", "Storm", freesound("bashrambali", 448196), CC0, "a garden in Reykjavik, Iceland", [(10, 30), (138, 158)], (1, 2), listen="As above: is it wind and rain, or mostly wind?"),
    sound("wind-storm-driving-rain-3", "Driving rain", "Storm", freesound("vazdaz", 790879), BL, "a courtyard in Vienna, Austria", [(22, 40), (130, 148)], (1, 2), listen="As above, with water dripping on paving stones and no wind."),
    sound("human-camping-rain-on-a-tent-3", "Rain on a tent", "Camping", freesound("soundmary", 117626), CC0, NOWHERE, [(1, 12), (18, 31)], (0.5, 1), listen="Drops on canvas, from inside.", doubts="Wind in it too."),
    sound("human-camping-rain-on-a-tent-4", "Rain on a tent", "Camping", freesound("marcfendel", 632239), CC0, NOWHERE, [(5, 20)], (0.5, 1), listen="Drops on a tent roof.", doubts="Quiet: listen for hiss."),
    sound("trees-rustling-leaves-2", "Leaves", "Trees", freesound("YleArkisto", 253147), BL, "a forest in Nigeria, 14 February 1989", [(10, 30), (120, 140)], (0.5, 1), listen="A light, gusty breeze in dry leaves.", doubts="May sound like rain; insects may be in it."),
    sound("trees-rustling-leaves-3", "Leaves", "Trees", freesound("George_Papargyris", 836548), BL, NOWHERE, [(2, 32)], (0.5, 1), listen="Leaves in wind of changing strength.", doubts="May sound like rain."),
    sound("human-city-city-traffic", "City traffic", "City", freesound("softwalls", 385104), CC0, "a quiet city at night, 23 March 2017", [(10, 30), (100, 120)], (0.5, 1), listen="A steady, distant hum. The app's would be woven from pieces of it."),
    sound("human-city-city-traffic-2", "City traffic", "City", freesound("brunoboselli", 871593), CC0, "distant, light traffic at night", [(2, 22), (28, 48)], (0.5, 1), listen="Single far cars coming and going."),
    sound("human-city-city-traffic-3", "City traffic", "City", freesound("be_a_hero_not_a_patriot", 332783), CC0, "outside a pedestrian subway at night", [(100, 120), (160, 180)], (0.5, 1), listen="The city you preferred in round 14.", doubts="Trains and station announcements elsewhere in it, left out."),
    sound("human-camping-guitar-2", "Guitar", "Camping", freesound("SpeedY", 8394), CC0, "a nylon-string guitar", [(0, 6)], (0.002, 1), listen="The tone of one plucked note.", doubts="The pack has only the open E and G strings, so other notes would have to be shifted in pitch."),
    sound("insects-crickets-2", "Crickets: field cricket (Gryllus campestris)", "Insects", ("BioAcoustica_432_1_Gryllus_campestris_656r1a.flac", NHM, "http://bio.acousti.ca/node/9705"), "CC BY 3.0", "28 May 1987", [(60, 72), (110, 122)], mode="grasshopper", listen="One male's chirps, each clear of the next.", doubts="Something else, perhaps speech, before 50 s (left out)."),
    sound("insects-crickets-3", "Crickets: field cricket (Gryllus campestris)", "Insects", ("BioAcoustica_566_21_Gryllus_campestris_638r19.flac", NHM, "http://bio.acousti.ca/node/9952"), "CC BY 3.0", "26 June 1986, 21 °C", [(36, 48), (72, 84)], mode="grasshopper", listen="A lone male; later in the recording he courts, which sounds different.", doubts="Birds and flies in it."),
    sound("insects-cicadas-2", "Cicadas", "Insects", freesound("hyperthalamus", 41991), BL, NOWHERE, [(0.5, 8.5), (12, 21)], (0.5, 1), mode="grasshopper", listen="A single cicada.", doubts="The species is not named.", clean=True, clean_band=(3000, 16000), clean_depth=0),
    sound("insects-cicadas-3", "Cicadas", "Insects", freesound("fraska2", 434675), CC0, "a pine forest in the south of Italy", [(5, 20), (22, 37)], (0.5, 1), mode="grasshopper", listen="A chorus.", doubts="The species is not named."),
    sound("insects-cicadas-4", "Cicadas", "Insects", freesound("iainmccurdy", 743824), BL, "a village on Crete, Greece, June 2024", [(82, 97), (232, 247)], (0.5, 1), mode="grasshopper", listen="A chorus that comes and goes.", doubts="The species is not named, and there are village sounds in it."),
    sound("frogs-marsh-frog", "Marsh frog (Pelophylax ridibundus)", "Frogs", freesound("Astounded", 519272), BL, "the Rhine at Eglisau, Switzerland, early morning", [(0.95, 4.95), (42, 50), (52, 60), (79.3, 83.3), (88.2, 91.4)], (0.05, 0.2), listen="Croaking, and whether any of it is the trill, ticking or shriek the app still lacks.", doubts="Birds and swans in it.", clean=True, clean_band=(320, 3400), clean_depth=-25),
    Candidate("birds-woodpecker-drumming-3", "Great spotted woodpecker", "Europe", "freesound-792848-preview.ogg", "drum",
              "klankbeeld", "https://freesound.org/people/klankbeeld/sounds/792848/", BL, "park estate Haanwijk, Netherlands, 6 March 2025", "", listen="Drumming of about 10 to 16 strikes a second in bursts of about one second, repeated often (Wikipedia).", cuts=[(0.02, 1.5)], doubts="Only one roll, too few alone."),
    # For what rounds 13 to 17 found missing: pot and lid, snaps, road, sand, rare city vehicles, streams and logs. Licences read off each page.
    sound("human-camping-cooking-pot-2", "Cooking pot", "Camping", freesound("psubhashish", 517898), BL, "place and date not given", [(5, 27)], listen="Real bubbling to rebuild the pot from. Which is a pot over a fire: thick and lazy, not a rolling boil?", doubts="A thick pea and potato stew. Loud and close; a lid is moved at both ends, left out here."),
    sound("human-camping-cooking-pot-3", "Cooking pot", "Camping", freesound("brianobush", 412374), BL, "Portland, Oregon, 2 December 2017", [(0.2, 9.8)], listen="Real bubbling to rebuild the pot from. Which is a pot over a fire: thick and lazy, not a rolling boil?", doubts="Two pots at once: spaghetti, and a sauce behind it."),
    sound("human-walking-snapping-sticks-6", "Snapping sticks", "Walking", freesound("Peacewaves", 317337), BL, "forest near Weurt, the Netherlands", [(0.1, 10.5)], listen="A walk with snaps in it: single snapping steps would be cut out and walked afresh. They can also give the campfire real cracks.", doubts="Comes towards the microphone. Short, so few steps to choose from."),
    sound("human-walking-road-3", "Road", "Walking", freesound("tonu.muzic", 877223), CC0, "place and date not given", [(8, 22), (60, 75)], listen="Even steps without birds, to replace the present ones.", doubts="A steady sound behind the steps, about 10 dB below them: wind or traffic. Now cleaned, as you asked; the stretch with voices is gone.", clean=True, clean_band=(200, 16000), clean_depth=-18),
    sound("human-walking-road-4", "Road", "Walking", freesound("MieckevanHoek", 765146), CC0, "place and date not given", [(0.3, 17), (17, 33)], listen="Even steps without birds, to replace the present ones.", doubts="Quiet recording, but the clearest steps of the three."),
    sound("human-walking-road-5", "Road", "Walking", freesound("ckjzam", 421634), BL, "place and date not given", [(0.1, 13.5)], listen="Even steps without birds, to replace the present ones.", doubts="Hard heels, sharper than walking shoes."),
    sound("human-walking-sand-4", "Sand", "Walking", freesound("byjoshberry", 431416), BL, "a beach, place and date not given", [(0.1, 14.5)], listen="Dry sand: soft and grainy, without the squelch of the present ones.", doubts="Something steady behind the steps, only about 6 dB below them, probably the sea. Now cleaned, as you asked.", clean=True, clean_band=(200, 16000), clean_depth=-18),
    sound("water-running-stream-3", "Stream", "Running water", freesound("Funky_Audio", 703167), CC0, "Golden Ears park, British Columbia, Canada", [(10, 30), (60, 80)], listen="To hold the stream against, and possibly to weave it from: bubbling you like, and no rush of white noise."),
    sound("water-running-stream-4", "Stream", "Running water", freesound("klankbeeld", 614799), BL, "11 November 2021", [(1, 22)], listen="To hold the stream against, and possibly to weave it from: bubbling you like, and no rush of white noise.", doubts="The fullest of the four: perhaps already a small river."),
    sound("human-camping-fire-logs-2", "Coals and burnt logs", "Camping", freesound("KVV_Audio", 803260), BL, "a fireplace, place and date not given", [(1, 17), (17, 31)], listen="Wood on wood, for the thunks and shifting the campfire lacks.", doubts="Stirred with a metal poker: reject it if the metal is heard."),
]
# Below this a candidate clip stands too little above its background to keep.
CANDIDATE_CLEAR_DB = 25


SOURCE_DIRS = ("sources", "packs")


def find_source(input_dir: Path, name: str) -> Path:
    """The one file called `name` under <input-dir>/sources or packs; stops the script if it is missing or not unique."""
    found = [p for d in SOURCE_DIRS for p in (input_dir / d).rglob(name) if p.is_file()]
    if not found:
        sys.exit(f"{name} not found under {' or '.join(str(input_dir / d) for d in SOURCE_DIRS)}")
    if len(found) > 1:
        sys.exit(f"{name} found more than once: " + ", ".join(str(f.relative_to(input_dir)) for f in found))
    return found[0]


def process(src: Source, input_dir: Path, previous: dict | None, out: Path = ROOT / "public", prefix: str = "sounds/",
            clean: bool = False, first: int = 1) -> tuple[list[str], list[dict], str]:
    """Picks clips; re-encodes only when they differ from the previous run (`previous` manifest entry).
    Clips go to `out`/`prefix`<voice>/<n>.ogg, and `files` lists them relative to `out`. With `clean`, each also gets
    a noise-reduced <n>-clean.ogg beside it, for the listener to compare (candidates only). `first` is the number
    of the first clip: above 1 for a voice's second recording and on, whose clips follow those before."""
    mode = MODES[src.mode]
    path = find_source(input_dir, src.file)
    analysis = decode(path, mode.analysis_highpass, mode.output_lowpass)
    output = decode(path, mode.output_highpass, mode.output_lowpass)

    db = frames_db(analysis)
    floor = np.percentile(db, 15)
    active = db > floor + mode.threshold_db
    if src.cuts:
        found = [(int(s * SR / HOP), int(e * SR / HOP)) for s, e in src.cuts]
    else:
        limit = src.max_len or mode.max_len
        found = regions(active, mode, 1e6)
        # Never silently: a limit too short drops whole songs and leaves scraps (the wren in round 9).
        for a, b in found:
            if (b - a) * HOP / SR > limit:
                print(f"{src.voice}: dropped {(b - a) * HOP / SR:.2f} s phrase at {a * HOP / SR:.2f} s (max_len {limit})")
        found = [(a, b) for a, b in found if (b - a) * HOP / SR <= limit + 1e-9]

    flat = flatness(analysis) if src.mode == "drum" else None
    scored = []
    for a, b in found:
        seg = analysis[a * HOP : b * HOP]
        score = float(db[a:b].max() - floor)
        if flat is not None:
            f = float(np.mean(flat[a : min(b, len(flat))]))
            p = periodicity(seg)
            # Drumming is noise-like and strongly periodic; tonal birdsong is neither.
            if f < 0.2 or p < 0.25:
                continue
            score += 20 * p + 20 * f
        start = round(a * HOP / SR, 2)
        if any(abs(start - e) < 0.05 for e in src.exclude):
            continue
        scored.append((score, a, b, start))

    chosen = sorted(sorted(scored, reverse=True)[: src.count], key=lambda s: s[1])
    if src.keep:
        chosen = [chosen[n - 1] for n in src.keep]
    ranges = [
        (max(0, a * HOP - int(mode.pre * SR)), min(len(output), b * HOP + (int(mode.post * SR) if src.cuts else tail(active, b, mode))))
        for _, a, b, _ in chosen
    ]
    parts = {"file": src.file, "mode": asdict(mode), "ranges": ranges, "format": 2}
    if clean or src.clean:
        parts["clean"] = inspect.getsource(denoise)
        how = [src.clean_band, src.clean_depth, src.clean_window]
        if how != [None, -25, 3.0]:
            parts["how"] = how
    if src.clean:
        parts["played"] = "cleaned"
    if (src.fade_in, src.fade_out) != (0.015, 0.06):
        parts["fades"] = [src.fade_in, src.fade_out]
    if src.loudness != -20:
        parts["loudness"] = src.loudness
    signature = hashlib.sha1(json.dumps(parts).encode()).hexdigest()[:16]
    files = [f"{prefix}{src.voice}/{n}.ogg" for n in range(first, first + len(chosen))]
    starts = [start for *_, start in chosen]
    cleaned, band = cleaned_up(output, src) if clean or src.clean else (None, None)
    played = cleaned if src.clean else output
    # Level above the recording's quiet parts, as heard after the output filters.
    out_db = frames_db(played)
    out_floor = np.percentile(out_db, 15)
    review = [
        {"file": f, "start": start, "length": round((e - s) / SR, 2), "score": round(score, 1),
         "clear": round(float(np.percentile(out_db[s // HOP : e // HOP], 90) - out_floor))}
        for f, (s, e), (score, *_, start) in zip(files, ranges, chosen)
    ]
    if clean:
        clean_db = frames_db(cleaned)
        clean_floor = np.percentile(clean_db, 15)
        for r, (s, e) in zip(review, ranges):
            r["cleaned"] = r["file"].replace(".ogg", "-clean.ogg")
            r["cleanClear"] = round(float(np.percentile(clean_db[s // HOP : e // HOP], 90) - clean_floor))
            r["cleanBand"] = list(band)

    files_exist = all((out / f).exists() for f in files + [r["cleaned"] for r in review if "cleaned" in r])
    unchanged = previous is not None and files_exist and previous.get("files") == files and (
        previous.get("signature") == signature
        # Older manifests had no signature: same clip starts means the same clips.
        or ("signature" not in previous and previous.get("starts") == starts)
    )
    if unchanged:
        return files, review, signature

    voice_dir = out / prefix / src.voice
    if voice_dir.exists() and first == 1:
        shutil.rmtree(voice_dir)
    for f, (s, e) in zip(files, ranges):
        encode(fade(level(played[s:e], src.loudness), src.fade_in, src.fade_out), out / f)
        if clean:
            encode(fade(level(cleaned[s:e], src.loudness), src.fade_in, src.fade_out), out / f.replace(".ogg", "-clean.ogg"))
    return files, review, signature


def find_knocks(x: np.ndarray, mode: Mode) -> list[np.ndarray]:
    """Single knocks of the creaking tree, quietest first, each fading out before the next one."""
    hop = 240
    env = np.sqrt((x[: len(x) // hop * hop].reshape(-1, hop) ** 2).mean(axis=1))
    loud = np.median(env) * 10 ** (mode.threshold_db / 20)
    peaks = [i for i in range(4, len(env) - 24) if env[i] >= loud and env[i] == env[i - 4 : i + 5].max()]
    pre, size = int(mode.pre * SR), int(mode.post * SR)
    knocks = []
    for n, i in enumerate(peaks):
        around = x[(i - 1) * hop : (i + 2) * hop]
        start = (i - 1) * hop + int(np.argmax(np.abs(around) > np.abs(around).max() * 0.3)) - pre
        until = peaks[n + 1] * hop - start - 2 * pre if n + 1 < len(peaks) else size
        length = int(np.clip(until, 0.03 * SR, size))
        knock = x[start : start + length].copy()
        knock[:pre] *= np.linspace(0, 1, pre)
        knock *= np.minimum(1, np.linspace(1.6, 0, length)) ** 2
        knocks.append(knock)
    return sorted(knocks, key=lambda k: float(np.abs(k).max()))


def find_groans(path: Path) -> list[np.ndarray]:
    """The unbroken bass of the trunk bending, heard under the knocks. Runs of it, at least 0.5 s long."""
    x = decode(path, 40, 400)
    hop = SR // 20
    db = 20 * np.log10(np.sqrt((x[: len(x) // hop * hop].reshape(-1, hop) ** 2).mean(axis=1)) + 1e-9)
    active = np.append(db > np.median(db) + 14, False)
    out, start = [], None
    for i, on in enumerate(active):
        if on and start is None:
            start = i
        elif not on and start is not None:
            if i - start >= 10:
                run = x[start * hop : i * hop]
                # Even out the swells; the arrangement brings its own.
                env = np.sqrt(np.convolve(run**2, np.ones(4800) / 4800, "same")) + 1e-5
                out.append(run / env)
            start = None
    return out


def groan(groans: list[np.ndarray], samples: int, rng: np.random.Generator, pitch: float) -> np.ndarray:
    """Overlaps random pieces of the bass into one unbroken sound."""
    size = int(0.24 * SR)
    window = np.sin(np.pi * np.arange(size) / size)
    out = np.zeros(samples + 2 * size)
    for i in range(0, samples + size, size // 2):
        run = groans[rng.integers(len(groans))]
        rate = pitch * rng.uniform(0.94, 1.06)
        at = rng.uniform(0, max(1, len(run) - size * rate - 1))
        out[i : i + size] += np.interp(at + np.arange(size) * rate, np.arange(len(run)), run) * window
    out = out[size // 2 : size // 2 + samples]
    # The trunk's bass is near 50 Hz. Raised and bent a little, its overtones reach small speakers.
    return np.tanh(1.3 * out) + 0.35 * np.tanh(1.3 * out) ** 2


def soften(x: np.ndarray, hz: float) -> np.ndarray:
    """Gentle low-pass (two one-pole stages, by FFT)."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) / (1 + (f / hz) ** 2), len(x))


def ring(x: np.ndarray, rng: np.random.Generator, bend: float) -> np.ndarray:
    """Lets the wood answer: many of its own pitches ring very briefly and unevenly, different for
    each tree. A few strong, lasting pitches act like the vowels of a voice. `bend` raises them
    all, as wood under strain sounds tighter."""
    t = np.arange(int(0.04 * SR)) / SR
    body = np.zeros(len(t))
    for hz in np.exp(rng.uniform(np.log(300), np.log(4500), 24)):
        pitch = bend * hz
        fade = 3 / pitch + rng.uniform(0.0004, 0.0012)
        body += rng.uniform(0.2, 1) * (pitch / 600) ** 0.15 / fade * np.exp(-t / fade) * np.sin(2 * np.pi * pitch * t)
    n = len(x) + len(body)
    wet = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(body, n), n)[: len(x)]
    # Even out the knock's own colour first, or its middle drowns the rest.
    return wet / (np.sqrt((wet**2).mean()) + 1e-9)


# Beside the round 7 creak: pace of the knocks, their unevenness, how loud the grinding under them is, the bass in it,
# and how much of the grinding is heard through the log.
PACE, UNEVEN, GRIND, BODY, WOODY = 0.55, 0.45, 0.5, 1.4, 1.0

# How long the gust presses in each clip, as a share of the full length. The first is the long groan of round
# 10 as it was; most are short, a creak or two, so a long one stays rare (the app picks clips evenly).
LENGTHS = [1, 0.3, 0.5, 0.22, 0.65, 0.4, 0.25, 0.35]

# Trees of different sizes, one per clip in turn: how much the gust is slowed (pitch and pace fall with it),
# how much deep bass it has, and where its highs are softened (Hz). The thick trunk is round 10's creak,
# unchanged ("a hundred steps in the right direction"); thinner, ordinary trees are slowed less, so they
# creak higher and quicker, with lighter bass. Slowed much less (1.3) and left bright, they sounded like
# scraping on ceramic (round 11), so they are duller to make up for it.
THICK, REGULAR, THIN = (2.0, 2.2, 2500), (1.8, 1.6, 1500), (1.6, 1.1, 1200)
TRUNKS = [THICK, REGULAR, THIN, THICK, REGULAR, THICK, THIN, REGULAR]


def grind(n: int, clear: list[np.ndarray], rng: np.random.Generator, log: int) -> np.ndarray:
    """Fibres slipping past each other all along the trunk: more than a thousand tiny real knocks a second, at
    random, so they blur into one unbroken, rough groan. It has no pitch of its own: any steady tone
    under a creak, however uneven, sounds like a creature whining."""
    size = max(len(k) for k in clear)
    out = np.zeros(n + size)
    for at in rng.uniform(0, n, int(n / SR * 1500)).astype(int):
        knock = clear[rng.integers(len(clear))]
        out[at : at + len(knock)] += knock * rng.pareto(4) * rng.choice([-1, 1])
    # Heard through the same log as the knocks, or it is only air. Low to middle once slowed.
    out = ring(np.diff(out[:n], prepend=0.0), np.random.default_rng(log), 0.8) * WOODY + out[:n] / (out[:n].std() + 1e-9) * (1 - WOODY)
    out = soften(soften(out, 900), 1400)
    return out / (np.sqrt((out**2).mean()) + 1e-9)


def arrange_creaks(knocks: list[np.ndarray], groans: list[np.ndarray], count: int) -> list[np.ndarray]:
    """
    Gusts pressing on a trunk, put together from real pieces and slowed to half speed and pitch.
    Bending wood sticks and slips: quick and even, that is a throat (rounds 4 to 9), so the knocks
    come slower and unevenly, and ride on an unbroken grinding of fibres; alone, uneven knocks sound
    like footsteps. The wind does not
    press evenly: the pressure comes in pushes, the trunk groans deep under it with the bass of the
    real tree, and catches now and then. When the gust lets go, a short, lighter creak follows.
    """
    rng = np.random.default_rng(7)
    # The strongest are the clearest; kept short, so they do not smear the tone.
    size = int(0.05 * SR)
    clear = [k[:size] * np.linspace(1, 0, len(k[:size])) ** 1.5 for k in knocks[len(knocks) // 2 :]]
    clear = [k / np.sqrt((k**2).sum()) for k in clear]
    clips = []

    def smooth(x: np.ndarray, seconds: float) -> np.ndarray:
        k = max(1, int(seconds * SR)) | 1
        return np.convolve(np.pad(x, k // 2, "edge"), np.ones(k) / k, "valid")

    def pressure(n: int) -> np.ndarray:
        """The gust leaning in: it builds, pushes a few times, holds and lets go. Never one smooth arch."""
        u = np.arange(n) / n
        build = np.clip(u / rng.uniform(0.35, 0.5), 0, 1) ** 1.3
        p = build * (0.7 + 0.15 * rng.uniform(-1, 1))
        for _ in range(rng.integers(2, 5)):
            at, width = rng.uniform(0.2, 0.85), rng.uniform(0.05, 0.15)
            p += rng.uniform(0.15, 0.35) * np.exp(-(((u - at) / width) ** 2))
        points = int(n / SR * 6) + 2
        p *= 1 + 0.1 * smooth(np.interp(np.arange(n), np.linspace(0, n, points), rng.uniform(-1, 1, points)), 0.05)
        # Lets go quickly at the end.
        p *= np.clip((1 - u) / rng.uniform(0.08, 0.15), 0, 1) ** 0.8
        return np.clip(p, 0, 1.2)

    def knocks_along(n: int, rate: np.ndarray, swell: np.ndarray, wood: list[int]) -> np.ndarray:
        body = np.zeros(n + size * 2)
        at, turn, hurry = 0.0, 0, 1.0
        while at < n - size:
            i = int(at)
            if swell[i] > 0.02:
                # A handful of knocks from the same log, in no order.
                knock = clear[wood[rng.integers(len(wood))]]
                body[i : i + len(knock)] += knock * swell[i] * (1 if turn % 2 else 0.75) * rng.uniform(0.35, 1)
            # Wood sticks and slips as its grain allows: a few quick ones, a hesitation, never a steady
            # beat, which is what a throat has.
            hurry = hurry**0.7 * np.exp(rng.normal(0, UNEVEN))
            at += SR / max(rate[i] * PACE, 4) * np.clip(hurry, 0.3, 3)
            turn += 1
        return body[:n]

    def creak(out: np.ndarray, start: float, push: np.ndarray, low: float, high: float, wood: list[int], gain: float, depth: float) -> None:
        n = len(push)
        rate = low * (high / low) ** np.clip(push, 0, 1.1)
        # Now and then the wood catches and carries on a little slower or faster.
        if rng.random() < 0.5:
            rate[int(rng.uniform(0.3, 0.7) * n) :] *= rng.choice([0.88, 1.12])
        # Letting go, the tone breaks up into its last few knocks.
        last = int(rng.uniform(0.86, 0.92) * n)
        rate[last:] *= np.linspace(1, rng.uniform(0.22, 0.35), n - last)
        swell = np.maximum(push**1.2, 0.25 * (np.arange(n) >= last) * push.max())
        dry = knocks_along(n, rate, swell, wood)
        dry /= np.sqrt((dry**2).mean()) + 1e-9
        # Its sharp edge is what sets the wood ringing.
        edge = np.diff(dry, prepend=0.0)
        strain = np.clip(push, 0, 1)
        tight = (1 - strain) * ring(edge, np.random.default_rng(wood[0]), 0.88) + strain * ring(edge, np.random.default_rng(wood[0]), 1.12)
        # The trunk's own bass under the pressure, and the wind's rumble on it: the deep part of the groan.
        bass = groan(groans, n, rng, 1.7 * (high / 100) ** 0.2) * push**1.5
        rumble = soften(soften(rng.standard_normal(n), 70), 70)
        rumble *= push**1.5 / (np.sqrt((rumble**2).mean()) + 1e-9)
        # What carries the creaks: an unbroken groan of the wood itself, rough and without a pitch, over
        # a little of the real tree's bass raised into hearing. Without it the knocks sound like clapping.
        body = groan(groans, n, rng, 3)
        body /= np.sqrt((body**2).mean()) + 1e-9
        carrier = (grind(n, clear, rng, wood[0]) + BODY * body) * np.clip(push, 0, 1.1) ** 0.8
        i = int(start * SR)
        out[i : i + n] += gain * (0.3 * dry + 0.7 * tight + GRIND * carrier + depth * (0.3 * bass + 1.4 * rumble))

    # Each gust is put together fast and high, then played slower: a big trunk groans deep and slow,
    # its knocks lower and longer, as in a slowed-down creak; a thin one is slowed less. Random numbers are
    # drawn the same way for every size, so the thick trunks stay exactly as they were.
    for n in range(count):
        slow, depth, highs = TRUNKS[n % len(TRUNKS)]
        press, pause = rng.uniform(1.4, 2.4) * LENGTHS[n % len(LENGTHS)], rng.uniform(0.1, 0.35)
        release = 0 if n % 4 == 3 else rng.uniform(0.35, 0.7) * min(1, 0.5 + LENGTHS[n % len(LENGTHS)] / 2)
        low, high = rng.uniform(40, 55), rng.uniform(70, 105)
        wood = [int(k) for k in rng.choice(len(clear), 5, replace=False)]
        out = np.zeros(int((press + pause + release + 0.4) * SR))
        creak(out, 0.02, pressure(int(press * SR)), low, high, wood, 1, depth)
        if release:
            # Lighter: quicker, higher, quieter and with little bass.
            m = int(release * SR)
            u = np.arange(m) / m
            lift = rng.uniform(0.45, 0.7) * np.sin(np.pi * u ** rng.uniform(0.6, 0.9)) ** 1.5
            creak(out, press + pause, lift, low * 1.3, high * rng.uniform(0.95, 1.15), wood, rng.uniform(0.35, 0.5), 0.4 * depth / 2.2)
        out = np.interp(np.arange(int(len(out) * slow)) / slow, np.arange(len(out)), out)
        clips.append(soften(out, highs))
    return clips


def process_creaks(src: Source, input_dir: Path, previous: dict | None) -> tuple[list[str], list[dict], str]:
    """Like process(), for clips arranged from single knocks."""
    mode = MODES[src.mode]
    # The arranging code is part of it, so any change to it writes the clips again.
    code = "".join(inspect.getsource(f) for f in (arrange_creaks, grind, ring, groan, find_knocks, find_groans, soften))
    code += str((PACE, UNEVEN, GRIND, BODY, WOODY, TRUNKS, LENGTHS))
    signature = hashlib.sha1(json.dumps([src.file, asdict(mode), src.count, code]).encode()).hexdigest()[:16]
    files = [f"sounds/{src.voice}/{n}.ogg" for n in range(1, src.count + 1)]
    path = find_source(input_dir, src.file)
    knocks = find_knocks(decode(path, mode.output_highpass, mode.output_lowpass), mode)
    clips = arrange_creaks(knocks, find_groans(path), src.count)
    if not (previous and previous.get("signature") == signature and all((ROOT / "public" / f).exists() for f in files)):
        for f, clip in zip(files, clips):
            encode(level(clip, -17), ROOT / "public" / f)
    # Put together from the whole recording, so there is no single start time.
    review = [{"file": f, "start": 0, "length": round(len(c) / SR, 2), "clear": round(mode.threshold_db)}
              for f, c in zip(files, clips)]
    return files, review, signature


def cut_air(path: Path, highpass: int, seconds: float, start: float = 1.5, peaks: float = 8) -> np.ndarray:
    """An even stretch of the recording for weaving into new texture. Its drops stay as they fell: turned down
    (above 4.5 times the average, as before round 13), rain sounds like a recording compressed over and over.
    Only the odd one far above the rest (over `peaks` times the average) is, as it would be heard again and again."""
    x = decode(path, highpass)
    x = x[int(start * SR) : int((start + seconds) * SR)]
    hop = 96
    top = np.abs(x[: len(x) // hop * hop].reshape(-1, hop)).max(axis=1)
    allowed = np.sqrt((x**2).mean()) * peaks
    gain = np.minimum(1, allowed / (top + 1e-9))
    gain = np.array([gain[max(0, i - 4) : i + 5].min() for i in range(len(gain))])
    gain = np.convolve(np.pad(gain, 4, "edge"), np.ones(9) / 9, "valid")
    x = x[: len(gain) * hop] * np.interp(np.arange(len(gain) * hop), np.arange(len(gain)) * hop, gain)
    return x / np.sqrt((x**2).mean()) * 0.1


def without_ringing(x: np.ndarray, spare_db: float = 3.5) -> np.ndarray:
    """Turns down what rings on after a drop: a pitch that stands more than `spare_db` above its neighbours for some 25 ms,
    from 300 Hz to 9 kHz, comes down to that. Water splashes over many pitches at once, so the drops themselves stay as they fell."""
    win, hop = 1024, 256
    spec, w, size = _stft(x, win, hop)
    power = np.apply_along_axis(np.convolve, 0, np.abs(spec) ** 2, np.ones(5) / 5, "same")
    around = np.array([np.median(np.lib.stride_tricks.sliding_window_view(np.pad(p, 10, "edge"), 21), axis=1) for p in power])
    over = 10 * np.log10((power + 1e-15) / (around + 1e-15)) - spare_db
    f = np.fft.rfftfreq(win, 1 / SR)
    gain = np.where((f > 300) & (f < 9000), 10 ** (-np.clip(over, 0, 18) / 20), 1)
    return _istft(spec * gain, w, size, len(x), win, hop)


def flatness_of(hit: np.ndarray) -> tuple[float, float]:
    """How even a drop's spectrum is from 300 Hz to 8 kHz (1 is noise-like), and its strongest pitch."""
    spectrum = np.abs(np.fft.rfft(hit * np.hanning(len(hit)))) + 1e-9
    f = np.fft.rfftfreq(len(hit), 1 / SR)
    band = (f > 300) & (f < 8000)
    s = spectrum[band]
    return float(np.exp(np.log(s).mean()) / s.mean()), float(f[band][np.argmax(s)])


def cut_hits(path: Path, highpass: int, above_db: float, slot: float, ring_hz: float | None = None, tail_db: float | None = None,
             least_centre: float = 0) -> np.ndarray:
    """Single drops that stand clear of the background, one per slot of `slot` seconds, shortest ring first.
    With `ring_hz`, drops that ring at that pitch (something hollow struck along with the water) are left out;
    with `tail_db`, those where one pitch stands that far out of what follows the first 12 ms, like a pot being struck.
    Drops whose energy is centred below `least_centre` Hz are left out too: they land dull and flat."""
    x = decode(path, highpass)
    hop = 240
    db = 20 * np.log10(np.sqrt((x[: len(x) // hop * hop].reshape(-1, hop) ** 2).mean(axis=1)) + 1e-9)
    over = db - np.array([np.median(db[max(0, i - 60) : i + 60]) for i in range(len(db))])
    size, pre, out = int(slot * SR), int(0.004 * SR), []
    for i in range(8, len(over) - 40):
        if over[i] < above_db or over[i] != over[i - 8 : i + 12].max():
            continue
        near = np.abs(x[(i - 1) * hop : (i + 2) * hop])
        start = (i - 1) * hop + int(np.argmax(near > near.max() * 0.3)) - pre
        hit = x[start : start + int(size * 0.8)].copy()
        hit[:pre] *= np.sin(np.linspace(0, np.pi / 2, pre)) ** 2
        # Fades with the drop itself, so little of the background comes along.
        hit *= np.exp(-np.arange(len(hit)) / (0.22 * size)) * np.minimum(1, np.linspace(5, 0, len(hit)))
        ring = float((hit**2 * np.arange(len(hit))).sum() / (hit**2).sum())
        if ring_hz:
            flat, peak = flatness_of(hit)
            if flat < 0.8 or abs(peak / ring_hz - 1) < 0.12:
                continue
        if least_centre:
            power = np.abs(np.fft.rfft(hit)) ** 2
            if (power * np.fft.rfftfreq(len(hit), 1 / SR)).sum() / power.sum() < least_centre:
                continue
        if tail_db:
            tail = hit[int(0.012 * SR) :]
            power = np.abs(np.fft.rfft(tail * np.hanning(len(tail)), 16384)) ** 2
            heard = power[int(300 / SR * 16384) : int(9000 / SR * 16384)]
            if 10 * np.log10(heard.max() / np.median(heard)) > tail_db:
                continue
        out.append((ring, np.pad(hit / np.abs(hit).max() * 0.7, (0, size - len(hit)))))
    return np.concatenate([h for _, h in sorted(out, key=lambda o: o[0])])


# Where in its slot each step is loudest, in seconds (`STEP_PEAK` in src/synth/steps.ts).
STEP_PEAK = 0.25


def cut_steps(path: Path, highpass: int, slot: float, count: int = 24, stand_out: float = 8, clean: float = 0) -> np.ndarray:
    """Single footsteps, heel and toe together, one per slot of `slot` seconds and each loudest at STEP_PEAK. A step
    is cut at the quiet moments on either side; those less than `stand_out` dB above them, or far louder or
    quieter than the rest (a stumble, a gust), are left out, and the `count` clearest are kept in the order walked. `clean` first turns the noise down (dB)."""
    x = decode(path, highpass)
    if clean:
        x = denoise(keep_band(x, highpass, 20000), clean)[0]
    hop = SR // 100
    n = len(x) // hop
    smooth = np.hanning(13) / np.hanning(13).sum()
    db = 10 * np.log10(np.convolve((x[: n * hop].reshape(n, hop) ** 2).mean(1), smooth, "same") + 1e-12)
    before, after = round(STEP_PEAK * 100), round((slot - STEP_PEAK) * 100)
    # Nothing as loud within 0.4 s, so the toe is not taken for a step of its own.
    peaks = [i for i in range(before, n - after) if db[i] == db[max(0, i - 40) : i + 41].max()]
    found = []
    for i in peaks:
        a = i - before + int(np.argmin(db[i - before : i - 7]))
        b = i + 14 + int(np.argmin(db[i + 14 : i + after]))
        found.append((min(db[i] - db[a], db[i] - db[b]), db[i], i, a, b))
    usual = np.median([f[1] for f in found])
    steps = sorted((f for f in found if f[0] >= stand_out and abs(f[1] - usual) < 9), reverse=True)[:count]
    size, out = int(slot * SR), []
    for _, _, i, a, b in sorted(steps, key=lambda s: s[2]):
        hit = fade(x[a * hop : b * hop], 0.04, 0.08)
        hit = hit / np.sqrt((hit**2).mean())
        start = (before - (i - a)) * hop
        y = np.zeros(size)
        y[start : start + len(hit)] = hit[: size - start]
        out.append(y)
    # As loud as each other, but no peak above the usual step's: one sharp scuff would set the level of a whole walk.
    peaks = [np.abs(y).max() for y in out]
    top = float(np.median(peaks))
    return np.concatenate([y * min(1, top / p) / top * 0.8 for y, p in zip(out, peaks)])


def cut_pulses(path: Path, highpass: int, slot: float, count: int, between: float, seconds: tuple[float, float]) -> np.ndarray:
    """Single chirps of an insect, one per slot of `slot` seconds, each loudest halfway: moments louder than anything
    within `between` seconds, from the stretch `seconds` of the recording. The most alike in loudness are kept, spread
    over the whole stretch, and levelled."""
    x = decode(path, highpass)[int(seconds[0] * SR) : int(seconds[1] * SR)]
    hop, size = 96, int(slot * SR)
    smooth = np.hanning(int(between * SR / hop) | 1)
    env = np.convolve(np.sqrt((x[: len(x) // hop * hop].reshape(-1, hop) ** 2).mean(1)), smooth / smooth.sum(), "same")
    near, half = int(between * SR / hop), size // 2
    peaks = [i for i in range(near, len(env) - near) if env[i] == env[i - near : i + near + 1].max() and half < i * hop < len(x) - half]
    usual = np.median(env[peaks])
    alike = sorted(sorted(peaks, key=lambda i: abs(np.log(env[i] / usual)))[: count * 2])[::2]
    hits = [fade(x[i * hop - half : i * hop - half + size], 0.012, 0.02) for i in alike]
    hits = [h / np.sqrt((h**2).mean()) for h in hits]
    return np.concatenate(hits) / max(np.abs(h).max() for h in hits) * 0.85


def cut_leaves(path: Path, highpass: int, ranges: list[tuple[float, float]], even: bool = False) -> np.ndarray:
    """Stretches of a real tree, one after another. Their rise and fall stays, only a quarter smaller (in dB), as the
    recording goes further than a mix can. With `even` the quiet parts are left out and the rest is levelled, for
    leaves that are moved by something else."""
    x = decode(path, highpass)
    smooth = np.hanning(int(0.8 * SR / HOP) | 1)
    out = []
    for a, b in ranges:
        y = x[int(a * SR) : int(b * SR)]
        env = np.sqrt(np.convolve(np.pad((y[: len(y) // HOP * HOP].reshape(-1, HOP) ** 2).mean(1), len(smooth) // 2, "edge"), smooth / smooth.sum(), "valid"))
        slow = np.interp(np.arange(len(y)), (np.arange(len(env)) + 0.5) * HOP, env)
        if not even:
            out.append(y / slow**0.25)
            continue
        loud = np.flatnonzero(np.diff(np.r_[0, slow > np.percentile(slow, 45), 0]))
        out += [y[i:j] / slow[i:j] for i, j in zip(loud[::2], loud[1::2]) if j - i > 0.6 * SR]
    # Blended where they meet.
    joined = out[0]
    n = int(0.2 * SR)
    up = np.sin(np.linspace(0, np.pi / 2, n))
    for y in out[1:]:
        joined = np.concatenate([joined[:-n], joined[-n:] * up[::-1] + y[:n] * up, y[n:]])
    return joined / np.sqrt((joined**2).mean()) * 0.1


def cut_ranges(path: Path, highpass: int, slot: float, ranges: list[tuple[float, float]]) -> np.ndarray:
    """Hand-picked events, one per slot, each starting at its first sound and equally loud at its peak."""
    x = decode(path, highpass)
    size, out = int(slot * SR), []
    for s, e in ranges:
        part = x[int(s * SR) : int(e * SR)]
        start = max(0, int(np.argmax(np.abs(part) > np.abs(part).max() * 0.05)) - int(0.004 * SR))
        hit = fade(part[start : start + size], 0.003, 0.1)
        out.append(np.pad(hit / np.abs(hit).max() * 0.8, (0, size - len(hit))))
    return np.concatenate(out)


def around(before: float, after: float, *moments: float) -> list[tuple[float, float]]:
    """Ranges from a little before each moment to a little after it."""
    return [(t - before, t + after) for t in moments]


@dataclass
class Material:
    """Pieces of a recording that the app arranges itself (src/synth); never played as a loop."""

    file: str
    author: str
    url: str
    cut: Callable[[Path], np.ndarray]
    slot: float = 0
    licence: str = "CC0 1.0"


LIGHT_RAIN = ("167034__soundrecorder7__light-rain.wav", "soundrecorder7", "https://freesound.org/people/soundrecorder7/sounds/167034/")
LEAF_RAIN = ("328995__davenatale__rain-in-discovery-park.wav", "davenatale", "https://freesound.org/people/davenatale/sounds/328995/")
GUTTER = ("427602__michorvath__gutter-water-spout-rain.wav", "michorvath", "https://freesound.org/people/michorvath/sounds/427602/")

MATERIALS = {
    # Its drops ring on a little, which was heard as steel pots left out in the rain.
    "rain-air": Material(*LIGHT_RAIN, cut=lambda p: without_ringing(cut_air(p, 150, 24))),
    "leaf-rain-air": Material(*LEAF_RAIN, cut=lambda p: cut_air(p, 250, 20)),
    "leaf-drops": Material(*LEAF_RAIN, cut=lambda p: cut_hits(p, 350, 10, 0.12, tail_db=16.4), slot=0.12),
    # Most drops in it also ring the gutter, near 570 Hz, which sounds like hollow wood.
    "roof-drops": Material(*GUTTER, cut=lambda p: cut_hits(p, 400, 11, 0.2, ring_hz=570, least_centre=4400), slot=0.2),
    # Footsteps: single steps, walked afresh by src/synth/steps.ts. Kept by the listener as candidates.
    "steps-gravel": Material(*freesound("petebuchwald", 273354), cut=lambda p: cut_steps(p, 200, 0.7), slot=0.7),
    "steps-snow": Material(*freesound("florianreichelt", 453168), cut=lambda p: cut_steps(p, 200, 0.7, stand_out=5), slot=0.7),
    "steps-sand": Material(*freesound("felix.blume", 705743), cut=lambda p: cut_steps(p, 250, 0.7, stand_out=6, clean=-15), slot=0.7),
    "steps-road": Material(*freesound("pascalcolors", 787466), cut=lambda p: cut_steps(p, 350, 0.7, clean=-12), slot=0.7),
    "steps-dry-leaves": Material(*freesound("SpliceSound", 218305), cut=lambda p: cut_steps(p, 200, 0.7), slot=0.7),
    # A walk through a forest, and the sticks that snapped under it.
    "steps-forest": Material(*freesound("Alex_hears_things", 636832), cut=lambda p: cut_steps(p, 150, 0.7), slot=0.7),
    "stick-snaps": Material(*freesound("Alex_hears_things", 636832), cut=lambda p: cut_ranges(p, 150, 0.4, around(0.05, 0.4, 11.96, 13.62, 25.81, 27.07,
                            28.41, 29.14, 30.41, 33.74, 33.99, 41.92)), slot=0.4),
    # Dry logs being stacked: single knocks, from the deepest to the highest, and pieces shifting against each other. And
    # twigs breaking, for the campfire's cracks.
    "log-knocks": Material(*freesound("Benboncan", 64100), cut=lambda p: cut_ranges(p, 70, 0.4, around(0.06, 0.4, 139.74, 15.62, 118.37, 45.67, 9.34, 156.76,
                           104.65, 64.18, 35.55, 144.97, 113.99, 87.78, 136.85, 41.98, 12.74, 67.68, 28.77, 125.14, 3.1, 102.06, 58.73, 51.7, 32.07, 19.22, 6.28,
                           38.49)), slot=0.4, licence=BL),
    "log-shifts": Material(*freesound("Benboncan", 64100), cut=lambda p: cut_ranges(p, 90, 1.1, [(7.35, 8.2), (21.45, 22.6), (26.35, 27.4), (33.2, 33.8),
                           (77.1, 77.6), (80.2, 81.1), (122, 122.9)]), slot=1.1, licence=BL),
    "twig-snaps": Material(*freesound("xkeril", 610126), cut=lambda p: cut_ranges(p, 150, 0.25, around(0.03, 0.22, 4.8, 5.78, 9.6, 10.02, 10.3, 10.6, 11.72,
                           12.72, 14.75, 17.1, 18.29, 19.74, 20.06, 20.28, 21.91, 23.11, 23.41, 25.93, 28.18, 30.89, 31.88)), slot=0.25),
    # Running water and a simmering pot, with their own drops and bubbles left as loud as they fell.
    "stream-air": Material(*freesound("SiliconeSound", 848247), cut=lambda p: cut_air(p, 120, 30, 34, peaks=10), licence=BL),
    "trickle-air": Material(*freesound("dcsimon", 137069), cut=lambda p: cut_air(p, 200, 34, 6, peaks=11), licence="CC BY 3.0"),
    "pot-air": Material(*freesound("monsterthing", 456382), cut=lambda p: cut_air(p, 120, 13.3, 0.4, peaks=11)),
    # A real tree in the wind, from the two stretches the listener kept, without its squeaks (13.4, 15.3, 27.5, 106, 109.0 to 109.7, 123.2 and
    # 124.7 s), which sounded like a rusty gate.
    "leaves-air": Material(*freesound("gsparrysound", 848978), cut=lambda p: cut_leaves(p, 250, [(15.7, 27.1), (110.1, 122.8)])),
    "leaves-even": Material(*freesound("gsparrysound", 848978), cut=lambda p: cut_leaves(p, 300, [(15.7, 27.1), (110.1, 122.8)], even=True)),
    # Insects: single chirps for src/synth/insects.ts.
    "cricket-chirps": Material("BioAcoustica_432_2_Gryllus_campestris_656r1b.flac", NHM, COMMONS + "BioAcoustica_432_2_Gryllus_campestris_656r1b.flac",
                               cut=lambda p: cut_pulses(p, 2500, 0.15, 32, 0.09, (6, 43)), slot=0.15, licence="CC BY 3.0"),
    "cicada-pulses": Material("Cicada_orni.ogg", "DavidDelon", COMMONS + "Cicada_orni.ogg",
                              cut=lambda p: cut_pulses(p, 2800, 0.15, 48, 0.055, (3, 60)), slot=0.15, licence="Public domain"),
    # Rain on canvas, from inside a tent, with the drops that hit close overhead left as loud as they are, and a downpour in a gale.
    "tent-air": Material(*freesound("Bronxio", 397916), cut=lambda p: cut_air(p, 100, 40, 5, peaks=20)),
    "storm-rain-air": Material(*freesound("sonicwars", 213872), cut=lambda p: cut_air(p, 60, 24, 2)),
}


def write_materials(input_dir: Path) -> None:
    """Writes public/sounds/material/<name>.ogg and src/data/material.json."""
    out = {}
    for name, m in MATERIALS.items():
        x = m.cut(find_source(input_dir, m.file))
        file = f"sounds/material/{name}.ogg"
        # Steady noise is what a codec blurs first.
        encode(x, ROOT / "public" / file, "64k" if m.slot else "128k")
        out[name] = {"file": file, "slot": m.slot,
                     "credits": [{"author": m.author, "source": m.url, "licence": m.licence}]}
        print(f"{name}: {len(x) / SR:.1f} s" + (f", {round(len(x) / SR / m.slot)} pieces" if m.slot else ""))
    OUT_MATERIAL.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")


def write_review(input_dir: Path, results: dict[str, list[dict]]) -> None:
    rows = []
    for voice, clips in results.items():
        rows.append(f"<h2>{html.escape(voice)}</h2>")
        if not clips:
            rows.append("<p>No clips found.</p>")
        for c in clips:
            url = (ROOT / "public" / c["file"]).as_uri()
            rows.append(
                f'<p><audio controls preload="none" src="{url}"></audio> '
                f'start {c["start"]} s · {c["length"]} s · {c["clear"]} dB above background</p>'
            )
    page = (
        "<!doctype html><meta charset='utf-8'><title>Birdie clip review</title>"
        "<style>body{font-family:system-ui;max-width:48rem;margin:2rem auto}audio{vertical-align:middle}</style>"
        "<h1>Clip review</h1><p>Note the start time of any bad clip and add it to <code>exclude</code> in "
        "<code>scripts/prepare_clips.py</code>.</p>" + "\n".join(rows)
    )
    (input_dir / "review.html").write_text(page, encoding="utf-8")


def prepare_candidates(input_dir: Path) -> None:
    """Cuts every candidate into <input-dir>/candidates/<voice>/ and lists them with their details in candidates.json."""
    out = input_dir / "candidates"
    known = json.loads((out / "candidates.json").read_text(encoding="utf-8")) if (out / "candidates.json").exists() else {}
    listing = {}
    for c in CANDIDATES:
        # A candidate not downloaded yet is only reported: nothing here reaches the app.
        if not any(any((input_dir / d).rglob(c.file)) for d in SOURCE_DIRS):
            print(f"{c.voice}: {c.file} not downloaded yet")
            continue
        src = Source(c.voice, c.file, c.mode, c.recordist, c.url, c.licence, max_len=c.max_len, exclude=c.exclude, cuts=c.cuts,
                     fade_in=c.fade_in, fade_out=c.fade_out, clean_band=c.clean_band, clean_depth=c.clean_depth,
                     clean_window=c.clean_window)
        before = known.get(c.voice, {})
        files, clips, signature = process(src, input_dir, before.get("cut"), out, "", clean=c.clean)
        # Every clip is listed, for the listener to hear; those under the bar are marked, not hidden.
        listing[c.voice] = {k: v for k, v in asdict(c).items() if k not in CUTTING} | {
            "clips": [{k: clip[k] for k in ("file", "start", "length", "clear", "cleaned", "cleanClear") if k in clip} for clip in clips],
            "cleanBand": clips[0].get("cleanBand") if clips else None,
            "bar": CANDIDATE_CLEAR_DB if c.voice.startswith("birds-") else None,
            "cut": {"signature": signature, "files": files, "starts": [clip["start"] for clip in clips]},
        }
        if not c.clean:
            print(f"{c.voice}: {len(clips)} clips, above background: {[clip['clear'] for clip in clips]}, lengths {[clip['length'] for clip in clips]}")
            continue
        print(f"{c.voice}: {sum(clip['clear'] >= CANDIDATE_CLEAR_DB for clip in clips)} of {len(clips)} clips at "
              f"{CANDIDATE_CLEAR_DB} dB or more above background: {[clip['clear'] for clip in clips]}, "
              f"cleaned {[clip['cleanClear'] for clip in clips]}, lengths {[clip['length'] for clip in clips]}")
    (out / "candidates.json").write_text(json.dumps(listing, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def add_recording(manifest: dict, review: dict, src: Source, input_dir: Path, previous: dict | None) -> None:
    """Adds one of a voice's several recordings: its clips are numbered after those of the ones before, and `sources`
    and `signatures` say which recording each clip is from."""
    voice = manifest.setdefault(src.voice, {"signatures": {}, "files": [], "starts": [], "source": src.file, "sources": [], "credits": []})
    before = None
    if previous and src.file in previous.get("signatures", {}):
        before = {"signature": previous["signatures"][src.file],
                  "files": [f for f, s in zip(previous["files"], previous["sources"]) if s == src.file]}
    files, clips, signature = process(src, input_dir, before, first=len(voice["files"]) + 1)
    voice["signatures"][src.file] = signature
    voice["files"] += files
    voice["starts"] += [c["start"] for c in clips]
    voice["sources"] += [src.file] * len(files)
    voice["credits"].append({"author": src.author, "source": src.url, "licence": src.licence})
    review.setdefault(src.voice, []).extend(clips)
    print(f"{src.voice}, {src.file}: {len(files)} clips, dB above background: {[c['clear'] for c in clips]}, "
          f"lengths: {[c['length'] for c in clips]}")


def main() -> None:
    if len(sys.argv) == 3 and sys.argv[2] == "--candidates":
        return prepare_candidates(Path(sys.argv[1]).resolve())
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    input_dir = Path(sys.argv[1]).resolve()
    previous = json.loads(OUT_JSON.read_text(encoding="utf-8")) if OUT_JSON.exists() else {}
    # Every original must be there, once, before anything is written: a skipped source would drop its voice.
    for name in sorted({src.file for src in SOURCES} | {m.file for m in MATERIALS.values()}):
        find_source(input_dir, name)
    manifest, review = {}, {}
    for src in SOURCES:
        work = process_creaks if src.mode == "creak" else process
        if sum(s.voice == src.voice for s in SOURCES) > 1:
            add_recording(manifest, review, src, input_dir, previous.get(src.voice))
            continue
        files, clips, signature = work(src, input_dir, previous.get(src.voice))
        manifest[src.voice] = {
            "signature": signature,
            "files": files,
            # Start of each clip in the source, so reports map onto `exclude`.
            "starts": [c["start"] for c in clips],
            "source": src.file,
            # Put together from pieces rather than played as cut (the app shows it differently).
            **({"arranged": True} if src.mode == "creak" else {}),
            "credits": [{"author": src.author, "source": src.url, "licence": src.licence}],
        }
        review[src.voice] = clips
        print(f"{src.voice}: {len(files)} clips, dB above background: {[c['clear'] for c in clips]}, "
              f"lengths: {[c['length'] for c in clips]}")
    OUT_JSON.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    # Clip folders of voices no longer listed (removed or renamed) would only bloat the build.
    for voice_dir in OUT_AUDIO.iterdir():
        if voice_dir.is_dir() and voice_dir.name not in {*manifest, "material"}:
            print(f"remove stale {voice_dir.name}")
            shutil.rmtree(voice_dir)
    # Clips a voice with several recordings no longer has.
    for voice, entry in manifest.items():
        for clip in (OUT_AUDIO / voice).glob("*.ogg"):
            if f"sounds/{voice}/{clip.name}" not in entry["files"]:
                clip.unlink()
    write_materials(input_dir)
    write_review(input_dir, review)


if __name__ == "__main__":
    main()
