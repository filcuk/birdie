"""Scores rendered sounds against descriptions and real recordings.

Usage: python scripts/judge_sounds.py <reference-dir> <render-dir> [<render-dir> ...] [--only part,part] [--plot dir] [--json file]

Compares renders from scripts/render_sounds.mjs, for example before and after a change:
- want/bad  closeness of a CLAP audio model's reading to the wanted description, and to
            the best-matching unwanted one (static, video game, ...); `margin` is the difference
- ref       closeness to real recordings (<reference-dir>/<kind>/*), where 1.00 is as close as
            those recordings are to each other
- spec      average distance of the third-octave spectrum from the recordings, dB
- events    how far short-term peaks stand above the noise in each band (kurtosis of the
            envelope): 0 is steady hiss, higher means distinct drops, crackles or splashes;
            the recordings' middle half is shown beside it
- spikes    hits per second more than 18 dB above their surroundings, heard as pops or jitter;
            the highest one in dB follows. Not for calls, which start from silence

--json adds the scores to a file, by render folder name (the sound lab's round number).

Recordings are only measured, never shipped. Needs torch, transformers, scipy, soundfile, matplotlib.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt, spectrogram

SR = 48000
STATIC = ["white noise", "radio static", "sound effects from an old 8-bit video game", "a synthesizer", "wind blowing into a microphone"]
# sound: (reference kind, wanted description, extra unwanted ones)
SOUNDS = {
    "human-camping-campfire": ("campfire", "a crackling campfire", ["rain", "a geiger counter clicking"]),
    # Rare events of the campfire, rendered over it one after another.
    "human-camping-fire-pops": ("campfire", "a crackling campfire", ["rain", "a geiger counter clicking"]),
    "human-camping-fire-logs": ("campfire", "logs falling in a fire", ["footsteps", "knocking on a door"]),
    "human-camping-fire-bang": ("campfire", "a loud pop in a wood fire", ["a gunshot", "a drum"]),
    "trees-rustling-leaves": ("leaves", "wind rustling the leaves of a tree", ["rain", "ocean waves"]),
    "trees-deep-canopy": ("leaves", "strong wind blowing through a forest", ["ocean waves", "traffic"]),
    "trees-swaying-branches": ("leaves", "tree branches swaying in the wind", ["being underwater", "ocean waves"]),
    "trees-creaking-wood": ("treecreak", "a creaking tree", ["a frog croaking", "a person snoring", "a motor"]),
    "wind-light-breeze": ("wind", "a light breeze outdoors", ["ocean waves", "traffic", "a storm"]),
    "wind-howling": ("howl", "howling wind", ["a siren", "a flute", "a ghost moaning"]),
    "water-running-river": ("river", "a rushing river", ["rain", "ocean waves"]),
    "water-running-rushing-stream": ("river", "a rushing river", ["rain", "ocean waves"]),
    "water-running-stream": ("stream", "a gentle stream flowing", ["rain", "a dripping tap"]),
    "water-running-trickle": ("stream", "a small trickle of water", ["rain", "a dripping tap"]),
    "water-running-babbling-brook": ("brook", "a babbling brook", ["rain", "a dripping tap"]),
    "water-shore-lapping-waves": ("sea", "small waves lapping on a shore", ["rain"]),
    "water-shore-waves-on-rocks": ("rocks", "waves crashing against rocks", ["rain", "traffic", "thunder"]),
    "water-rain-light-rain": ("rain", "light rain falling", ["frying food", "applause"]),
    "water-rain-rain-on-leaves": ("rainleaves", "rain drops falling on leaves", ["frying food", "applause"]),
    "water-rain-dripping": ("roofdrip", "rain water dripping from a roof gutter", ["dripping in a cave", "a ticking clock"]),
    "water-waterfall-waterfall": ("waterfall", "a waterfall", ["traffic"]),
    "water-waterfall-cascades": ("waterfall", "water cascading down over rocks", ["rain", "traffic"]),
    "wind-storm-driving-rain": ("drivingrain", "heavy rain driven by a storm wind", ["ocean waves", "a waterfall", "applause"]),
    "human-camping-rain-on-a-tent": ("tent", "rain falling on a tent", ["frying food", "applause", "typing on a keyboard"]),
    "human-camping-cooking-pot": ("pot", "a pot of stew simmering and bubbling", ["a dripping tap", "a stream", "popcorn popping"]),
    "human-camping-pot-lid": ("pot", "a pot lid rattling on a boiling pot", ["a bell", "coins", "a xylophone"]),
    "human-city-city-traffic": ("city", "distant city traffic", ["ocean waves", "a waterfall", "an aeroplane cabin"]),
    "human-city-car-passing": ("city", "a car passing by on a street", ["ocean waves", "an aeroplane", "wind"]),
    "human-city-motorcycle": ("city", "a motorcycle passing by", ["a lawnmower", "an aeroplane", "wind"]),
    "human-city-tram": ("city", "a tram passing by on its rails", ["an aeroplane", "ocean waves", "wind"]),
    "insects-crickets": ("cricket", "crickets chirping at night", ["a telephone ringing", "an alarm clock", "birds chirping"]),
    "insects-cicadas": ("cicada", "cicadas singing in the heat", ["a sprinkler", "a rattlesnake", "a motor"]),
    "human-walking-gravel": ("walk", "footsteps on gravel", ["eating crisps", "digging with a shovel"]),
    "human-walking-snow": ("walk", "footsteps crunching in snow", ["eating crisps", "digging with a shovel"]),
    "human-walking-sand": ("walk", "footsteps on dry sand", ["eating crisps", "brushing"]),
    "human-walking-road": ("walk", "footsteps on a road", ["knocking on a door", "a clock"]),
    "human-walking-dry-leaves": ("walk", "footsteps in dry leaves", ["eating crisps", "crumpling paper"]),
    "human-walking-snapping-sticks": ("walk", "twigs snapping underfoot", ["a fire crackling", "a door"]),
}
CALLS = {"trees-creaking-wood", "water-rain-dripping", "human-walking-gravel", "human-walking-snow", "human-walking-sand", "human-walking-road", "human-walking-dry-leaves", "human-walking-snapping-sticks"}
BANDS = [(150, 500), (500, 1500), (1500, 4000), (4000, 10000)]
THIRDS = 1000 * 2 ** (np.arange(-10, 11) / 3)


def read(path, seconds=40):
    x, sr = sf.read(path, dtype="float32", always_2d=True, frames=-1)
    x = x[: int(seconds * sr)].mean(1)
    # ESC-50 pads short clips with digital silence.
    loud = np.flatnonzero(np.abs(x) > 1e-4)
    x = x[loud[0] : loud[-1] + 1] if len(loud) else x
    return resample_poly(x, SR, sr).astype(np.float32) if sr != SR else x


def outdoors(x):
    """Puts a quiet, dull air noise under calls. Digital silence between them reads as artificial."""
    noise = np.random.default_rng(1).standard_normal(len(x))
    noise = sosfilt(butter(1, 400, "low", fs=SR, output="sos"), noise)
    loud = np.sqrt(np.percentile(x**2, 99))
    return (x + noise / noise.std() * loud * 0.03).astype(np.float32)


def spectrum(x):
    p = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    out = np.array([p[(f >= c / 2 ** (1 / 6)) & (f < c * 2 ** (1 / 6))].sum() for c in THIRDS])
    out = 10 * np.log10(out + 1e-9)
    # Quiet bands below the hearing floor of a mix do not matter.
    return np.maximum(out - out.max(), -45)


def events(x):
    out = []
    for lo, hi in BANDS:
        y = sosfilt(butter(4, [lo, hi], "band", fs=SR, output="sos"), x)
        n = len(y) // 480
        env = np.sqrt((y[: n * 480].reshape(n, 480) ** 2).mean(1)) + 1e-7
        e = np.log(env)
        # Slow swells are not events: take them out first.
        k = 51
        e = e - np.convolve(np.pad(e, k // 2, "edge"), np.ones(k) / k, "valid")
        out.append(((e - e.mean()) ** 3).mean() / (e.std() + 1e-6) ** 3 + 4 * e.std())
    return np.array(out)


def spikes(x):
    """Peaks per second over 18 dB above the half second around them, and the highest."""
    x = sosfilt(butter(2, 150, "high", fs=SR, output="sos"), x)
    slots = x[: len(x) // 96 * 96].reshape(-1, 96)
    around = np.sqrt(np.convolve((slots**2).mean(1), np.ones(250) / 250, "same")) + 1e-6
    over = 20 * np.log10(np.abs(slots).max(1) / around + 1e-9)
    starts = (over > 18) & (np.r_[0, over[:-1]] <= 18)
    return starts.sum() / (len(slots) / 500), over.max()


def render(folder, sound):
    """The WAV or, for a stored round, the OGG."""
    return next((p for p in (folder / f"{sound}.wav", folder / f"{sound}.ogg") if p.exists()), None)


class Clap:
    def __init__(self):
        import torch
        from transformers import ClapModel, ClapProcessor

        name = "laion/larger_clap_general"
        self.torch = torch
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.model = ClapModel.from_pretrained(name).to(self.device).eval()
        self.processor = ClapProcessor.from_pretrained(name)

    def _unit(self, v):
        return (v / v.norm(dim=-1, keepdim=True)).cpu().numpy()

    def text(self, lines):
        with self.torch.no_grad():
            t = self.processor(text=[f"This is a sound of {s}." for s in lines], return_tensors="pt", padding=True)
            return self._unit(self.model.get_text_features(**t.to(self.device)))

    def audio(self, clips):
        """One vector per clip, averaged over 10 s windows."""
        parts, owner = [], []
        for i, x in enumerate(clips):
            x = x / (np.sqrt((x**2).mean()) + 1e-9) * 0.08
            size = 10 * SR
            for at in range(0, max(1, len(x) - size // 2), size):
                parts.append(np.clip(x[at : at + size], -1, 1))
                owner.append(i)
        vectors = []
        with self.torch.no_grad():
            for i in range(0, len(parts), 16):
                a = self.processor(audios=parts[i : i + 16], sampling_rate=SR, return_tensors="pt")
                vectors.append(self._unit(self.model.get_audio_features(**a.to(self.device))))
        v = np.concatenate(vectors)
        out = np.stack([v[np.array(owner) == i].mean(0) for i in range(len(clips))])
        return out / np.linalg.norm(out, axis=1, keepdims=True)


def references(root, kind, clap):
    files = sorted(p for p in (root / kind).glob("*") if p.suffix in {".wav", ".ogg", ".flac", ".mp3", ".oga"})
    if not files:
        return None
    cache = root / f"{kind}.npz"
    names = np.array([f"{p.name}:{p.stat().st_size}" for p in files])
    if cache.exists():
        data = np.load(cache)
        if np.array_equal(data["names"], names):
            return data
    clips = [read(p) for p in files]
    np.savez(cache, names=names, clap=clap.audio(clips), spec=[spectrum(c) for c in clips], events=[events(c) for c in clips])
    return np.load(cache)


def closeness(v, refs):
    return np.sort(refs @ v)[-5:].mean()


def plot(path, clips):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, axes = plt.subplots(len(clips), 1, figsize=(15, 3.1 * len(clips)), squeeze=False)
    for ax, (title, x) in zip(axes[:, 0], clips):
        x = x[: 12 * SR]
        f, t, s = spectrogram(x / (np.sqrt((x**2).mean()) + 1e-9), SR, nperseg=1024, noverlap=768)
        ax.pcolormesh(t, f[1:], 10 * np.log10(s[1:] + 1e-12), vmin=-75, vmax=-25, cmap="magma", rasterized=True)
        ax.set(yscale="log", ylim=(80, 16000), title=title)
    fig.tight_layout()
    fig.savefig(path, dpi=60)
    plt.close(fig)


def main():
    args = argparse.ArgumentParser()
    args.add_argument("references", type=Path)
    args.add_argument("renders", type=Path, nargs="+")
    args.add_argument("--only", default="")
    args.add_argument("--plot", type=Path)
    args.add_argument("--json", type=Path)
    a = args.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    clap = Clap()
    only = [p for p in a.only.split(",") if p]
    scores = {}
    for sound, (kind, want, bad) in SOUNDS.items():
        found = [(d.name, render(d, sound)) for d in a.renders if render(d, sound)]
        if not found or (only and not any(p in sound for p in only)):
            continue
        refs = references(a.references, kind, clap)
        clips = [read(p) for _, p in found]
        if sound in CALLS:
            clips = [outdoors(x) for x in clips]
        vectors = clap.audio(clips)
        lines = [want, *STATIC, *bad]
        text = clap.text(lines)
        print(f"\n{sound}  (wanted: {want})")
        if refs is not None:
            r = refs["clap"]
            own = np.median([closeness(r[i], np.delete(r, i, 0)) for i in range(len(r))]) if len(r) > 5 else 1
            quartiles = np.percentile(refs["events"], [25, 75], axis=0)
            typical = np.median(refs["spec"], axis=0)
            m = (r @ text.T).mean(0)
            print(f"  {'recordings':14} want {m[0]:.2f}  bad {m[1:].max():.2f} {lines[1 + m[1:].argmax()]!r}  events "
                  + " ".join(f"{lo:.1f}-{hi:.1f}" for lo, hi in quartiles.T))
        for (name, _), x, v in zip(found, clips, vectors):
            s = text @ v
            line = f"  {name:14} want {s[0]:.2f}  bad {s[1:].max():.2f} {lines[1 + s[1:].argmax()]!r}  margin {s[0] - s[1:].max():+.2f}"
            score = {"want": s[0], "bad": s[1:].max(), "closest unwanted": lines[1 + s[1:].argmax()], "margin": s[0] - s[1:].max()}
            if refs is not None:
                score |= {"ref": closeness(v, r) / own, "spec": np.abs(spectrum(x) - typical).mean()}
                line += f"  ref {closeness(v, r) / own:.2f}  spec {np.abs(spectrum(x) - typical).mean():.1f}"
            line += "  events " + " ".join(f"{e:.1f}" for e in events(x))
            if sound not in CALLS:
                score["spikes"], score["highest spike"] = spikes(x)
                line += f"  spikes {score['spikes']:.2f}/s {score['highest spike']:.0f} dB"
            print(line)
            scores.setdefault(name, {})[sound] = {k: w if isinstance(w, str) else round(float(w), 2) for k, w in score.items()}
        if a.plot:
            a.plot.mkdir(parents=True, exist_ok=True)
            examples = []
            if refs is not None:
                best = int(np.argmax(r @ text[0]))
                file = str(refs["names"][best]).rsplit(":", 1)[0]
                examples = [(f"recording: {file}", read(a.references / kind / file))]
            plot(a.plot / f"{sound}.png", examples + [(n, c) for (n, _), c in zip(found, clips)])

    if a.json:
        known = json.loads(a.json.read_text(encoding="utf-8")) if a.json.exists() else {}
        for name, sounds in scores.items():
            known[name] = known.get(name, {}) | sounds
        a.json.write_text(json.dumps(known, indent=2, sort_keys=True) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
