"""Cut approved recordings into short, levelled clips for the app.

Usage: python -I scripts/prepare_clips.py <input-dir>

For each source below it finds phrases (song), calls, or drumming rolls by
energy above the noise floor (or takes the ranges listed in `cuts`), picks the
cleanest few, and writes:
- public/sounds/<voice>/<n>.ogg  (mono Opus)
- src/data/recordings.json      (files, source start times and credits per voice, read by sounds.ts)
- <input-dir>/review.html       (listen to every clip; reject with `exclude`)

Needs ffmpeg on PATH and numpy.
"""

from __future__ import annotations

import hashlib
import html
import json
import shutil
import subprocess
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT_AUDIO = ROOT / "public" / "sounds"
OUT_JSON = ROOT / "src" / "data" / "recordings.json"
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
    # Drumming: broadband knocks. The low-pass keeps the knock and drops most birdsong.
    "drum": Mode(300, 10, 0.12, 0.4, 3.0, 0.04, 0.12, 150, 4000),
    "frog-croak": Mode(200, 22, 0.25, 0.15, 4.5, 0.05, 0.2, 150, 3000),
    "tree-frog": Mode(800, 20, 0.1, 0.2, 1.0, 0.04, 0.15, 500, 12000),
    # The narrow band drops the crickets (10 kHz) and rumble around the toads.
    "midwife-toad": Mode(1000, 12, 0.05, 0.07, 0.5, 0.04, 0.12, 900, 2000),
    "bullfrog": Mode(150, 20, 0.15, 0.5, 2.0, 0.08, 0.25, 100, 3500),
    "creak": Mode(150, 20, 0.6, 0.15, 6.0, 0.08, 0.35, 80, 9000),
    "drip": Mode(700, 30, 0.12, 0.03, 1.2, 0.02, 0.2, 500),
    # Used with `cuts`: only the output filters matter.
    "grasshopper": Mode(1500, 10, 0.1, 0.1, 6.0, 0, 0, 1500),
    "bumblebee": Mode(150, 10, 0.1, 0.1, 9.0, 0, 0, 120, 9000),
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


SOURCES = [
    Source("birds-blackbird-song", "811988__richwise__blackbird-isolated.wav", "song",
           "richwise", "https://freesound.org/people/richwise/sounds/811988/",
           exclude=[45.06]),
    Source("birds-blackbird-chirp", "751139__claraluzia__blackbird-alarm-calls.wav", "call",
           "claraluzia", "https://freesound.org/people/claraluzia/sounds/751139/"),
    Source("birds-robin-song", "725331__sachajulien__robin-song-good-quality-forest-south-of-france.wav", "song",
           "Sacha.Julien", "https://freesound.org/people/Sacha.Julien/sounds/725331/"),
    Source("birds-robin-chirp", "165527__inchadney__robin-alarm-call.wav", "call",
           "inchadney", "https://freesound.org/people/inchadney/sounds/165527/"),
    Source("birds-great-tit-song", "346066__pulswelle__great-tit-at-dawn-kohlmeise.wav", "song",
           "pulswelle", "https://freesound.org/people/pulswelle/sounds/346066/"),
    Source("birds-wren-song", "734533__sachajulien__wren-song-close.wav", "song",
           "Sacha.Julien", "https://freesound.org/people/Sacha.Julien/sounds/734533/", max_len=7),
    Source("birds-wren-chirp", "836392__newtad1__eurasian-wren-alarm-close.wav", "call",
           "newtad1", "https://freesound.org/people/newtad1/sounds/836392/"),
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
    Source("water-rain-dripping", "683779__elements-library__water-dripping.wav", "drip",
           "Elements-Library", "https://freesound.org/people/Elements-Library/sounds/683779/"),
    Source("insects-grasshopper", "578702__spicydofu__grasshopper-singing.wav", "grasshopper",
           "SpicyDofu", "https://freesound.org/s/578702/",
           # Cut in the silent gaps between notes.
           cuts=[(0.26, 2.41), (0.26, 4.75), (1.03, 3.45), (2.41, 4.75)], fade_in=0.005, fade_out=0.02),
    Source("insects-bumblebee", "Bombus_buzz.ogg", "bumblebee",
           "Mysid", "https://commons.wikimedia.org/wiki/File:Bombus_buzz.ogg", "Public domain",
           cuts=[(1.0, 2.9), (3.6, 9.8)], fade_in=0.35, fade_out=0.35),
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


def encode(samples: np.ndarray, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        # bitexact and a fixed stream serial make the same clip encode to the same bytes.
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
         "-c:a", "libopus", "-b:a", "64k", "-fflags", "+bitexact", "-flags:a", "+bitexact",
         "-serial_offset", "1", str(path)],
        input=samples.astype(np.float32).tobytes(), check=True,
    )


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


def process(src: Source, input_dir: Path, previous: dict | None) -> tuple[list[str], list[dict], str]:
    """Picks clips; re-encodes only when they differ from the previous run (`previous` manifest entry)."""
    mode = MODES[src.mode]
    path = input_dir / src.file
    analysis = decode(path, mode.analysis_highpass, mode.output_lowpass)
    output = decode(path, mode.output_highpass, mode.output_lowpass)

    db = frames_db(analysis)
    floor = np.percentile(db, 15)
    active = db > floor + mode.threshold_db
    found = (
        [(int(s * SR / HOP), int(e * SR / HOP)) for s, e in src.cuts]
        or regions(active, mode, src.max_len or mode.max_len)
    )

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
    ranges = [
        (max(0, a * HOP - int(mode.pre * SR)), min(len(output), b * HOP + int(mode.post * SR)))
        for _, a, b, _ in chosen
    ]
    parts = {"file": src.file, "mode": asdict(mode), "ranges": ranges, "format": 2}
    if (src.fade_in, src.fade_out) != (0.015, 0.06):
        parts["fades"] = [src.fade_in, src.fade_out]
    signature = hashlib.sha1(json.dumps(parts).encode()).hexdigest()[:16]
    files = [f"sounds/{src.voice}/{n}.ogg" for n in range(1, len(chosen) + 1)]
    starts = [start for *_, start in chosen]
    # Level above the recording's quiet parts, as heard after the output filters.
    out_db = frames_db(output)
    out_floor = np.percentile(out_db, 15)
    review = [
        {"file": f, "start": start, "length": round((e - s) / SR, 2), "score": round(score, 1),
         "clear": round(float(np.percentile(out_db[s // HOP : e // HOP], 90) - out_floor))}
        for f, (s, e), (score, *_, start) in zip(files, ranges, chosen)
    ]

    files_exist = all((ROOT / "public" / f).exists() for f in files)
    unchanged = previous is not None and files_exist and previous.get("files") == files and (
        previous.get("signature") == signature
        # Older manifests had no signature: same clip starts means the same clips.
        or ("signature" not in previous and previous.get("starts") == starts)
    )
    if unchanged:
        return files, review, signature

    voice_dir = OUT_AUDIO / src.voice
    if voice_dir.exists():
        shutil.rmtree(voice_dir)
    for f, (s, e) in zip(files, ranges):
        encode(fade(level(output[s:e]), src.fade_in, src.fade_out), ROOT / "public" / f)
    return files, review, signature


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


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    input_dir = Path(sys.argv[1]).resolve()
    previous = json.loads(OUT_JSON.read_text(encoding="utf-8")) if OUT_JSON.exists() else {}
    manifest, review = {}, {}
    for src in SOURCES:
        if not (input_dir / src.file).exists():
            print(f"skip {src.voice}: {src.file} not found")
            continue
        files, clips, signature = process(src, input_dir, previous.get(src.voice))
        manifest[src.voice] = {
            "signature": signature,
            "files": files,
            # Start of each clip in the source, so reports map onto `exclude`.
            "starts": [c["start"] for c in clips],
            "source": src.file,
            "credits": [{"author": src.author, "source": src.url, "licence": src.licence}],
        }
        review[src.voice] = clips
        print(f"{src.voice}: {len(files)} clips, dB above background: {[c['clear'] for c in clips]}, "
              f"lengths: {[c['length'] for c in clips]}")
    OUT_JSON.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    # Clip folders of voices no longer listed (removed or renamed) would only bloat the build.
    # Only when every source was found, so a missing original never deletes its clips.
    listed = {src.voice for src in SOURCES}
    for voice_dir in OUT_AUDIO.iterdir() if listed <= manifest.keys() else []:
        if voice_dir.is_dir() and voice_dir.name not in manifest:
            print(f"remove stale {voice_dir.name}")
            shutil.rmtree(voice_dir)
    write_review(input_dir, review)


if __name__ == "__main__":
    main()
