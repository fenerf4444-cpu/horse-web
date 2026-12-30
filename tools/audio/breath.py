"""Cuts real horses' breath and blows, and what is heard around each town's course, out of public domain recordings.

All of them are CC0 clips of the FSD50K collection (https://zenodo.org/records/4060432, sound numbers of freesound.org):
275388 metaepitome (breathing after a gallop), 400702 ohmypro and 397236 black_trillium (blows), 174886 (gulls over a city),
20062 (cicadas), 271038 (doves), 397061 (blackbird), 391841 (crows), 400992 (wind), 248103 (crickets at night).
Usage: python3 breath.py FOLDER   (the clips as <number>.wav; needs numpy, scipy and ffmpeg)
"""
import sys

import numpy as np
from scipy.signal import firwin2, fftconvolve

from build import LOOP, PAD, SR, band, save
from recorded import fade, load

SRC = sys.argv[1]
SLOT = 0.6
LEAD = 0.02
OUTS = ((0.555, 0.97), (1.21, 1.635), (1.88, 2.3), (2.59, 2.96), (3.27, 3.815))
INS = ((0.23, 0.45), (1.015, 1.17), (1.67, 1.825), (2.355, 2.505), (3.045, 3.195))
BLOWS = (('400702', 6.19, 6.66), ('400702', 17.79, 18.17), ('397236', 0.43, 0.86), ('397236', 1.97, 2.32))
# How loud each octave of a hard breath is from the saddle, in dB
TILT = ((250, 0), (500, 1), (1000, 0), (2000, -5), (4000, -11), (8000, -20))


def even(takes):
    """The recording rings at 1 and 2.7 kHz, as from inside a pipe: brings every octave to the level it has in the open."""
    f = np.geomspace(200, 9000, 26)
    spec = np.mean([np.abs(np.fft.rfft(t / t.std(), 32768)) ** 2 for t in takes], axis=0)
    at = np.fft.rfftfreq(32768, 1 / SR)
    have = np.array([10 * np.log10(spec[(at > c / 1.18) & (at < c * 1.18)].mean()) for c in f])
    want = np.interp(np.log(f), np.log([t[0] for t in TILT]), [t[1] for t in TILT])
    fix = want - have
    fix = np.clip(fix - np.median(fix), -13, 11)
    grid = np.concatenate([[0, 120], f, [SR / 2]])
    fir = firwin2(1023, grid, 10 ** (np.concatenate([[-40, -14], fix, [-30]]) / 20), fs=SR)
    return [fftconvolve(t, fir, 'full')[511:511 + len(t)] for t in takes]


def slots(takes, attack, release, longest):
    out = np.zeros(int((LEAD + SLOT * len(takes)) * SR))
    for k, t in enumerate(takes):
        t = fade(t[: int(longest * SR)], attack, release)
        t = t / np.sqrt(np.sort(t ** 2)[-len(t) // 3:].mean()) * 0.2
        t = np.tanh(t * 1.6) / 1.6
        a = int((LEAD + k * SLOT) * SR)
        out[a:a + len(t)] = t
    return out


def loop(x, start, low, high):
    """Eight seconds that join up with themselves, wrapped round both ends like the others."""
    n, over = int(LOOP * SR), int(0.8 * SR)
    x = band(x, low, high)[int(start * SR):]
    x = np.tile(x, int(np.ceil((n + over) / len(x))))[: n + over] if len(x) < n + over else x[: n + over]
    t = np.linspace(0, 1, over)
    y = x[:n].copy()
    y[:over] = y[:over] * np.sqrt(t) + x[n:] * np.sqrt(1 - t)
    y = np.tanh(y / (np.sqrt((y ** 2).mean()) * 7))
    p = int(PAD * SR)
    return np.concatenate([y[-p:], y, y[:p]])


def main():
    horse = load(f'{SRC}/275388.wav')
    part = lambda x, a, b: x[int(a * SR):int(b * SR)]
    takes = even([part(horse, *o) for o in OUTS] + [part(horse, *i) for i in INS])
    save('breath_out', slots(takes[:5], 0.012, 0.13, 0.4), '72k')
    save('breath_in', slots(takes[5:], 0.02, 0.05, 0.2), '64k')
    clips = {n: load(f'{SRC}/{n}.wav') for n in {b[0] for b in BLOWS}}
    save('breath_blow', slots([band(part(clips[n], a, b), 130, 11000) for n, a, b in BLOWS], 0.01, 0.12, 0.5), '72k')
    for name, n, start, low, high in (
        ('gulls', 174886, 6, 700, 9000), ('cicadas', 20062, 1, 1500, 12000), ('doves', 271038, 0.5, 250, 5000), ('garden', 397061, 3, 1300, 10000),
        ('crows', 391841, 1, 500, 7000), ('steppe', 400992, 0.3, 120, 3000), ('crickets', 248103, 2, 1800, 9000)):
        save(f'town_{name}', loop(load(f'{SRC}/{n}.wav'), start, low, high), '48k', 0.7)


main()
