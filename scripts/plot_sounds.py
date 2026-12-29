"""Draws spectrograms of sounds above each other, to compare a render with a real recording.

Usage: python scripts/plot_sounds.py <out.png> <seconds> <file>[@start second] ...
"""
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import soundfile as sf
from scipy.signal import spectrogram

out, seconds, *files = sys.argv[1:]
seconds = float(seconds)
fig, axes = plt.subplots(len(files), 1, figsize=(15, 2.9 * len(files)), squeeze=False)
for ax, name in zip(axes[:, 0], files):
    path, _, start = name.partition("@")
    x, sr = sf.read(path, always_2d=True)
    start = float(start or 0)
    x = x[int(start * sr) : int((start + seconds) * sr)].mean(1)
    size = 1024 if seconds > 4 else 512
    f, t, s = spectrogram(x / (np.sqrt((x**2).mean()) + 1e-9), sr, nperseg=size, noverlap=size * 3 // 4)
    ax.pcolormesh(t, f[1:], 10 * np.log10(s[1:] + 1e-12), vmin=-75, vmax=-22, cmap="magma", rasterized=True)
    ax.set(yscale="log", ylim=(80, 16000), title=name[-70:])
fig.tight_layout()
fig.savefig(out, dpi=60)
