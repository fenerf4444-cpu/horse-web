"""Builds the break from the stalls: the gates are flung open all along the row, hit their stops, and ten horses dig in.

Gates and bell are CC0 clips of the FSD50K collection (sound numbers of freesound.org): 48980 SoundSmith, 334683, 153362 and 418705.
The hooves are the game's own strikes. Usage: python3 start.py FOLDER   (the clips as <number>.wav; run recorded.py first)
"""
import sys

import numpy as np
from scipy.signal import resample

from build import OUT, SLOT, SR, VARIANTS, band, save
from recorded import LEAD, fade, load

SRC = sys.argv[1]
rng = np.random.default_rng(12)


def main():
    out = np.zeros(int(3.1 * SR))

    def put(x, at, gain, pitch=1.0):
        x = resample(x, int(len(x) / pitch)) if pitch != 1 else x
        a = int(at * SR)
        x = x[: max(0, len(out) - a)]
        out[a:a + len(x)] += x * gain

    unit = lambda x: x / np.abs(x).max()
    door = unit(band(load(f'{SRC}/48980.wav')[int(0.03 * SR):int(0.9 * SR)], 90, 9000))
    shed = unit(band(load(f'{SRC}/334683.wav')[int(0.8 * SR):int(1.6 * SR)], 250, 11000))
    bolt = unit(load(f'{SRC}/153362.wav')[int(0.1 * SR):])
    # The magnets let go at once, the doors do not: a dozen of them within a tenth of a second
    put(bolt, 0.0, 0.7, 1.25)
    for k in range(12):
        put(fade(door, 0.001, 0.4), 0.012 + 0.008 * k + rng.uniform(0, 0.01), rng.uniform(0.16, 0.34) * (1.5 if k < 2 else 1), rng.uniform(0.85, 1.35))
        put(fade(shed, 0.001, 0.4), 0.02 + 0.009 * k + rng.uniform(0, 0.01), rng.uniform(0.10, 0.24), rng.uniform(0.8, 1.2))
    # They swing back against their stops
    for k in range(5):
        put(fade(shed, 0.001, 0.3), 0.40 + 0.035 * k + rng.uniform(0, 0.02), rng.uniform(0.10, 0.2), rng.uniform(0.75, 1.0))
    bell = unit(load(f'{SRC}/418705.wav')[int(1.24 * SR):int(2.7 * SR)])
    put(fade(bell, 0.004, 0.7), 0.03, 0.13)
    # Half a tonne each, from a standstill: hard, uneven and slow at first, then finding the gallop
    bank = load(f'{OUT}/hoof_dirt.mp3')
    first = np.argmax(np.abs(bank) > 0.06) / SR - LEAD
    for horse in range(10):
        near = 1 / (1 + 0.55 * horse)
        t, gap = 0.16 + rng.uniform(0, 0.22), 0.44
        while t < 2.9:
            for foot, weight in ((0, 1.25), (0.2, 0.9), (0.42, 0.7), (0.6, 0.85)):
                v = rng.integers(VARIANTS) + (VARIANTS if foot > 0.3 else 0)
                a = int((LEAD + first + v * SLOT) * SR)
                fall = 1 - np.clip((t - 1.3) / 1.6, 0, 1)
                put(bank[a:a + int(0.3 * SR)], t + foot * gap + rng.uniform(-0.012, 0.012), 0.75 * near * weight * fall, rng.uniform(0.72, 0.95))
            t += gap + rng.uniform(-0.02, 0.02)
            gap = max(0.36, gap - 0.02)
    loud = np.tanh(out / np.sqrt(np.sort(out ** 2)[-SR // 4:].mean()) * 0.5)
    save('start', fade(loud, 0.0005, 0.5), '80k')


main()
