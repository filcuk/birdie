"""The agent's own critic: checks renders against the lessons in lab/NOTES.md.

Usage: python scripts/critic.py <reference-dir> <rounds-dir> [--round n ...] [--json lab/critic.json]
       python scripts/critic.py <reference-dir> <rounds-dir> --calibrate

Each lesson the listener taught becomes a measurement, and the range of the real recordings
of the same kind (input/reference/<kind>) says what passes:

- spikes   single hits over 18 dB above the half second around them, per second (pops, jitter)
- flat     share of loud peaks with flattened tops (square, clipped, electronic)
- wobble   how far the brightness swings within a few seconds, in octaves (oscillating, too bright)
- ring     strongest narrow peak in the long-term spectrum, dB over its surroundings
           (vowels of a creature, hollow wood, a synthesizer)
- echo     strongest short echo (2 to 40 ms) in the cepstrum (vibrating reverb, a boxy room)
- lows     share of energy below 200 Hz, dB (missing depth or rumble)
- hiss     how noise-like the sound is, 0 to 1 (white noise, a radio, "too much river")
- swing    spread of loudness from second to second, dB (samey when low, wild when high)

A check fails when the render lies outside the recordings' 10th to 90th percentile, widened a
little. --calibrate compares the failures with the listener's ratings in lab/feedback.json, to
show which checks have predicted what they heard. Needs numpy, scipy and soundfile.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt

sys.path.insert(0, str(Path(__file__).parent))
from judge_sounds import CALLS, SOUNDS, SR, outdoors, read, render, spikes  # noqa: E402

LAB = Path(__file__).parent.parent / "lab"
CHECKS = ["spikes", "flat", "wobble", "ring", "echo", "lows", "hiss", "swing"]
# Checks that say nothing about clips with silence between them.
BED_ONLY = {"wobble", "swing", "spikes"}
# How much wider than the recordings' range a render may be before it fails, per check.
SLACK = {"spikes": 0.15, "flat": 0.01, "wobble": 0.12, "ring": 2.0, "echo": 0.04, "lows": 4.0, "hiss": 0.04, "swing": 1.0}


def frames(x, size):
    n = len(x) // size
    return x[: n * size].reshape(n, size)


def flat_tops(x):
    """Share of the loudest peaks whose top stays within 0.5 % of itself for 4 samples or more."""
    a = np.abs(x)
    top = np.percentile(a, 99.99)
    peaks = np.flatnonzero((a > 0.7 * top) & (a >= np.r_[0, a[:-1]]) & (a >= np.r_[a[1:], 0]))
    if len(peaks) == 0:
        return 0.0
    flat = sum(1 for p in peaks[:2000] if p + 4 < len(a) and np.all(a[p : p + 4] > a[p] * 0.995))
    return flat / min(len(peaks), 2000)


def wobble(x):
    """Spread of brightness (spectral centroid, octaves) over a few seconds, slow drift taken out."""
    spec = np.abs(np.fft.rfft(frames(x, 4800) * np.hanning(4800), axis=1)) ** 2
    f = np.fft.rfftfreq(4800, 1 / SR)
    keep = (f > 100) & (f < 12000)
    centroid = np.log2((spec[:, keep] * f[keep]).sum(1) / (spec[:, keep].sum(1) + 1e-12) + 1)
    k = 61
    slow = np.convolve(np.pad(centroid, k // 2, "edge"), np.ones(k) / k, "valid")
    return float(np.std(centroid - slow))


def ring(x):
    """Strongest narrow peak (1/24 octave) above the 1/3-octave level around it, 150 Hz to 5 kHz."""
    spec = np.abs(np.fft.rfft(frames(x, 16384) * np.hanning(16384), axis=1)) ** 2
    p = spec.mean(0)
    f = np.fft.rfftfreq(16384, 1 / SR)
    centres = 150 * 2 ** (np.arange(0, np.log2(5000 / 150) * 24) / 24)
    narrow = np.array([p[(f >= c * 2 ** (-1 / 48)) & (f < c * 2 ** (1 / 48))].mean() for c in centres])
    wide = np.array([p[(f >= c * 2 ** (-1 / 6)) & (f < c * 2 ** (1 / 6))].mean() for c in centres])
    return float(np.max(10 * np.log10((narrow + 1e-12) / (wide + 1e-12))))


def echo(x):
    """Strongest short echo: the cepstral peak between 2 and 40 ms."""
    spec = np.abs(np.fft.rfft(frames(x, 8192) * np.hanning(8192), axis=1)) + 1e-9
    cep = np.fft.irfft(np.log(spec), axis=1).mean(0)
    lo, hi = int(0.002 * SR), int(0.04 * SR)
    return float(np.max(np.abs(cep[lo:hi])))


def lows(x):
    p = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return float(10 * np.log10(p[(f > 20) & (f < 200)].sum() / (p[f > 20].sum() + 1e-12) + 1e-9))


def hiss(x):
    """Median spectral flatness, 200 Hz to 10 kHz, of 0.1 s frames: 1 is white noise."""
    spec = np.abs(np.fft.rfft(frames(x, 4800) * np.hanning(4800), axis=1)) ** 2 + 1e-12
    f = np.fft.rfftfreq(4800, 1 / SR)
    s = spec[:, (f > 200) & (f < 10000)]
    return float(np.median(np.exp(np.log(s).mean(1)) / s.mean(1)))


def swing(x):
    y = sosfilt(butter(2, 100, "high", fs=SR, output="sos"), x)
    db = 10 * np.log10((frames(y, SR) ** 2).mean(1) + 1e-12)
    return float(np.std(db))


def measure(x, call=False):
    out = {"flat": flat_tops(x), "ring": ring(x), "echo": echo(x), "lows": lows(x), "hiss": hiss(x)}
    if not call:
        out |= {"spikes": float(spikes(x)[0]), "wobble": wobble(x), "swing": swing(x)}
    return out


def reference_ranges(root, kind):
    cache = root / f"{kind}.critic.json"
    files = sorted(p for p in (root / kind).glob("*") if p.suffix in {".wav", ".ogg", ".flac", ".mp3", ".oga"})
    names = [f"{p.name}:{p.stat().st_size}" for p in files]
    if cache.exists():
        data = json.loads(cache.read_text())
        if data["names"] == names:
            return data["ranges"]
    values = [measure(read(p)) for p in files]
    ranges = {c: [float(np.percentile([v[c] for v in values], q)) for q in (10, 90)] for c in CHECKS}
    cache.write_text(json.dumps({"names": names, "ranges": ranges}))
    return ranges


def judge(values, ranges):
    """Pass or fail per check, with which way it is off."""
    out = {}
    for c, v in values.items():
        lo, hi = ranges[c]
        slack = SLACK[c]
        state = "low" if v < lo - slack else "high" if v > hi + slack else "ok"
        # Fewer spikes, flat tops or echoes than real recordings is never a fault.
        if c in {"spikes", "flat", "echo"} and state == "low":
            state = "ok"
        out[c] = {"value": round(v, 3), "range": [round(lo, 3), round(hi, 3)], "state": state}
    return out


def critique(root, path, sound):
    kind = SOUNDS[sound][0]
    call = sound in CALLS
    x = read(path)
    if call:
        x = outdoors(x)
    return judge(measure(x, call), reference_ranges(root, kind))


def versions(rounds_dir):
    """Round number -> sounds stored in that round."""
    return {int(d.name): {p.stem for p in [*d.glob("*.ogg"), *d.glob("*.wav")]} for d in rounds_dir.iterdir() if d.is_dir() and d.name.isdigit()}


def heard(stored, n, sound):
    """The round whose version of a sound was playing in round n."""
    return max((k for k, s in stored.items() if k <= n and sound in s), default=None)


def calibrate(root, rounds_dir):
    feedback = json.loads((LAB / "feedback.json").read_text(encoding="utf-8"))
    stored = versions(rounds_dir)
    rows = []
    for n, entry in feedback.items():
        # Rounds only: `candidates` holds the listener's verdicts on new recordings.
        if not n.isdigit():
            continue
        for sound, said in entry["sounds"].items():
            if "rating" not in said or sound not in SOUNDS:
                continue
            k = heard(stored, int(n), sound)
            if k is None:
                continue
            checks = critique(root, rounds_dir / str(k) / f"{sound}.ogg", sound)
            rows.append((said["rating"], sound, int(n), checks))
    print(f"{len(rows)} rated versions\n")
    print(f"{'check':8} {'fails':>5}  mean rating when failing / passing")
    for c in CHECKS:
        fail = [r for r, _, _, ch in rows if c in ch and ch[c]["state"] != "ok"]
        ok = [r for r, _, _, ch in rows if c in ch and ch[c]["state"] == "ok"]
        if fail and ok:
            print(f"{c:8} {len(fail):5}  {np.mean(fail):.2f} / {np.mean(ok):.2f}")
        else:
            print(f"{c:8} {len(fail):5}  -")
    count = np.array([sum(v["state"] != "ok" for v in ch.values()) for *_, ch in rows])
    rating = np.array([r for r, *_ in rows])
    if len(rows) > 3 and count.std() > 0:
        print(f"\nfailed checks vs rating: correlation {np.corrcoef(count, rating)[0, 1]:+.2f}")
    for r, sound, n, ch in sorted(rows, key=lambda row: row[0]):
        bad = [f"{c} {v['state']}" for c, v in ch.items() if v["state"] != "ok"]
        print(f"  {r}  round {n} {sound}: {', '.join(bad) or 'all pass'}")


def main():
    args = argparse.ArgumentParser()
    args.add_argument("references", type=Path)
    args.add_argument("rounds", type=Path)
    args.add_argument("--round", type=int, nargs="*")
    args.add_argument("--json", type=Path)
    args.add_argument("--calibrate", action="store_true")
    a = args.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    if a.calibrate:
        return calibrate(a.references, a.rounds)
    stored = versions(a.rounds)
    known = json.loads(a.json.read_text(encoding="utf-8")) if a.json and a.json.exists() else {}
    for n in a.round or [max(stored)]:
        print(f"\nRound {n}")
        for sound in sorted(stored.get(n, ())):
            if sound not in SOUNDS:
                continue
            checks = critique(a.references, render(a.rounds / str(n), sound), sound)
            bad = [f"{c} {v['state']} ({v['value']} vs {v['range'][0]}-{v['range'][1]})" for c, v in checks.items() if v["state"] != "ok"]
            print(f"  {sound:30} {'pass' if not bad else 'FAIL ' + '; '.join(bad)}")
            entry = known.setdefault(str(n), {}).setdefault(sound, {})
            entry["checks"] = checks
    if a.json:
        a.json.write_text(json.dumps(known, indent=2, sort_keys=True) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
