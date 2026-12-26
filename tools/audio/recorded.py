"""Cuts the player's own horse recordings into the shapes the race plays them in, and builds the whip from scratch.

The hooves become single strikes, so they land with the legs on screen at any speed instead of running as a loop.
Usage: python3 recorded.py GALLOP SNORT NEIGH WHINNY   (any format ffmpeg reads; run build.py first)
"""
import subprocess
import sys

import numpy as np

from build import LOOP, OUT, PAD, SLOT, SR, VARIANTS, band, save

LEAD = 0.1


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def fade(x, a, b):
    n = len(x)
    t = np.arange(n) / SR
    return x * np.clip(t / a, 0, 1) * np.clip((n / SR - t) / b, 0, 1) ** 1.5


def strikes(x):
    """Start of every hoof strike that stands clear of the one before it."""
    h = SR // 200
    e = np.sqrt(np.convolve(x**2, np.ones(2 * h) / (2 * h), 'same')[::h])
    found = []
    for i in range(6, len(e) - 30):
        if e[i] == e[i - 6:i + 12].max() and e[i] > 0.10 and (not found or i - found[-1] >= 18):
            found.append(i)
    out = []
    for i in found:
        j = i
        while j > i - 7 and e[j - 1] < e[j] and e[j] > 0.12 * e[i]:
            j -= 1
        out.append(j * h)
    return out


def hooves(gallop):
    at = strikes(gallop)
    cuts = []
    for k, a in enumerate(at):
        end = min(a + int(0.24 * SR), at[k + 1] - int(0.004 * SR) if k + 1 < len(at) else len(gallop))
        if end - a > 0.085 * SR:
            c = fade(gallop[max(0, a - 32):end], 0.001, 0.05)
            cuts.append(c / np.sqrt((c[: int(0.08 * SR)] ** 2).mean()))
    # The heavier, darker landings go to the hind legs
    dark = [np.abs(np.fft.rfft(c, 4096))[: 4096 * 300 // SR].sum() / np.abs(np.fft.rfft(c, 4096)).sum() for c in cuts]
    order = np.argsort(dark)[::-1]
    hind, fore = order[: len(order) // 2], order[len(order) // 2:]
    print(len(at), 'strikes,', len(cuts), 'usable')
    for name, low, high, keep in (('hoof_turf', 0, 3800, 0.55), ('hoof_dirt', 60, 9000, 0.40), ('hoof_wet', 0, 5200, 0.75)):
        old = load(f'{OUT}/{name}.mp3')
        old = old / np.abs(old).max()
        rec = np.zeros(len(old))
        for v in range(2 * VARIANTS):
            pool = hind if v < VARIANTS else fore
            c = band(cuts[pool[v % len(pool)]], low, high, 1)
            i = int((LEAD + v * SLOT) * SR)
            rec[i:i + len(c)] += c[: len(rec) - i]
        rec /= np.percentile(np.abs(rec).reshape(-1)[np.abs(rec) > 1e-4], 99.5)
        save(name, np.clip(rec + keep * old, -1.6, 1.6), '96k')


def pack(gallop):
    """A field at a distance: the same gallop many times over, each at its own moment and size."""
    rng = np.random.default_rng(3)
    n = int(LOOP * SR)
    out = np.zeros(n)
    for _ in range(9):
        f = rng.uniform(0.9, 1.1)
        y = np.interp(np.arange(0, len(gallop) - 1, f), np.arange(len(gallop)), gallop)
        y = np.resize(fade(y, 0.05, 0.05), n)
        out += np.roll(y, int(rng.integers(n))) * rng.uniform(0.5, 1)
    p = int(PAD * SR)
    out = np.concatenate([out[-p:], out, out[:p]])
    out = band(out, 45, 1500, 1)
    save('pack', np.tanh(out / (3.2 * out.std())), '64k')


def blows(snort):
    """Hard breathing, four breaths in a row of slots: out through the nostrils, taken from the snort without its rattle."""
    rng = np.random.default_rng(5)
    out = np.zeros(int(4 * 0.5 * SR))
    for v in range(4):
        a = int(rng.uniform(0.34, 0.62) * SR)
        c = band(snort[a:a + int(0.36 * SR)], 180, 1500 + 250 * v, 1)
        t = np.arange(len(c)) / SR
        c = c / c.std() * np.clip(t / 0.05, 0, 1) * np.exp(-np.maximum(t - 0.07, 0) / 0.085) * np.clip((t[-1] - t) / 0.05, 0, 1)
        i = int(v * 0.5 * SR)
        out[i:i + len(c)] += c
    save('blow', out, '64k')


def whip():
    """Four cracks: the cane cuts the air, then lands. Dry and short, most of it gone in 40 ms."""
    rng = np.random.default_rng(11)
    slot = int(0.4 * SR)
    out = np.zeros(4 * slot)
    t = np.arange(slot) / SR
    for v in range(4):
        hit = rng.uniform(0.075, 0.095)
        air = band(rng.normal(size=slot), 700, 3600, 2)
        air *= np.clip(t / hit, 0, 1) ** 3 * (t < hit)
        s = np.maximum(t - hit, 0)
        on = t >= hit
        snap = band(rng.normal(size=slot), 1300, 9500, 1) * np.exp(-s / 0.0055) * on
        slap = band(rng.normal(size=slot), 260, 1500, 1) * np.exp(-s / 0.020) * on
        body = np.sin(2 * np.pi * (96 * s + 5.2 * (1 - np.exp(-s / 0.02)))) * np.exp(-s / 0.03) * on
        echo = np.roll(snap, int(0.071 * SR)) * 0.10 * on
        x = 0.16 * air / air.std() * 0.3 + 0.9 * snap + 0.55 * slap / slap[on].std() * snap[on].std() + 0.5 * body + echo
        out[v * slot:(v + 1) * slot] = fade(x / np.abs(x).max() * rng.uniform(0.88, 1), 0.002, 0.03)
    save('whip', out, '96k')


def voice(name, x, a, b, peak=0.8):
    save(name, fade(x[int(a * SR):int(b * SR)], 0.012, 0.09), '80k', peak)


if __name__ == '__main__':
    gallop, snort, neigh, whinny = map(load, sys.argv[1:5])
    hooves(gallop)
    pack(gallop)
    blows(snort)
    whip()
    voice('snort', snort, 0.25, 1.12)
    voice('neigh', neigh, 0.02, 3.68)
    voice('whinny', whinny, 0.0, 1.14)
