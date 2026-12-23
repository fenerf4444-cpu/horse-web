"""Synthesises the race audio: hoof strikes per surface, the pack rumble and the grandstand.

Everything is generated from scratch, so there is no licence to track.
Usage: pip install numpy scipy && python3 tools/audio/build.py   (needs ffmpeg)
"""
import os
import subprocess
import sys
import tempfile

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

SR = 32000
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'audio')
SLOT = 0.42  # seconds per hoof strike in the sprite
VARIANTS = 8
LOOP = 8.0
PAD = 0.25  # wrapped audio either side of a loop hides MP3 encoder delay


def band(x, lo, hi, order=2):
    if lo <= 0:
        sos = butter(order, hi, 'lowpass', fs=SR, output='sos')
    elif hi >= SR / 2:
        sos = butter(order, lo, 'highpass', fs=SR, output='sos')
    else:
        sos = butter(order, [lo, hi], 'bandpass', fs=SR, output='sos')
    return sosfilt(sos, x)


def save(name, x, rate, peak=0.89):
    x = np.asarray(x, np.float64)
    x = x / np.abs(x).max() * peak
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        wavfile.write(f.name, SR, (x * 32767).astype(np.int16))
        os.makedirs(OUT, exist_ok=True)
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', f.name, '-b:a', rate, os.path.join(OUT, name + '.mp3')], check=True)


# ------------------------------------------------------------------ hooves

SURFACES = {
    # f = ground thud, knock = hoof wall and leg, grit = loose material (level, brightest Hz, seconds)
    'turf': dict(f=70, knock=0.80, grit=(0.10, 1500, 0.05)),
    'dirt': dict(f=78, knock=0.90, grit=(0.17, 2100, 0.07)),
    'wet': dict(f=66, knock=0.62, grit=(0.24, 2600, 0.10)),
}


def strike(rng, s, hind):
    n = int(SLOT * SR)
    t = np.arange(n) / SR
    f0 = s['f'] * rng.uniform(0.93, 1.07) * (0.94 if hind else 1.06)
    # The leg loads the ground over a few ms, then the ground rings down with a falling pitch.
    phase = 2 * np.pi * np.cumsum(f0 * (1 + 1.1 * np.exp(-t / 0.014))) / SR
    thud = np.sin(phase) * (1 - np.exp(-t / 0.003)) * np.exp(-t / (0.052 * rng.uniform(0.9, 1.15)))
    # A little saturation adds the overtones that let a phone speaker carry the thud.
    out = 0.75 * np.tanh(2.1 * thud)
    # "Ba-da-dum": the hollow knock between 170 and 700 Hz is what the ear reads as a hoof.
    tone = rng.uniform(0.93, 1.07) * (0.93 if hind else 1.05)
    for f, amp, decay in ((182, 0.95, 0.042), (296, 0.85, 0.030), (455, 0.55, 0.019), (690, 0.24, 0.011)):
        f *= tone * rng.uniform(0.98, 1.02)
        out += s['knock'] * amp * rng.uniform(0.85, 1.15) * np.sin(2 * np.pi * f * t + rng.uniform(0, 0.6)) * (1 - np.exp(-t / 0.0016)) * np.exp(-t / decay)
    # Turf and sand: one soft brush, thrown a second time when the hind feet push off.
    level, bright, tail = s['grit']
    brush = band(rng.normal(size=n), 260, bright, 2)
    env = (1 - np.exp(-t / 0.005)) * np.exp(-t / tail)
    env += (0.55 if hind else 0.25) * np.exp(-((t - 0.085) / 0.026) ** 2)
    out += level * 3.0 * brush * env
    out = band(out - band(out, 0, 45, 1), 0, 3000, 2)
    return out * np.clip((SLOT - 0.06 - t) / 0.08, 0, 1)


def hooves():
    for name, s in SURFACES.items():
        rng = np.random.default_rng(len(name) * 7 + 3)
        rows = [strike(rng, s, hind) for hind in (True, False) for _ in range(VARIANTS)]
        rows = [r / np.sqrt((r[: int(0.12 * SR)] ** 2).mean()) for r in rows]  # even strikes, no stray peaks
        lead = np.zeros(int(0.1 * SR))
        save('hoof_' + name, np.concatenate([lead] + rows), '96k')


def pack():
    """Eight or so horses heard from inside the field: no single hoof stands out."""
    rng = np.random.default_rng(11)
    n = int(LOOP * SR)
    out = np.zeros(n)
    for _ in range(9):
        strides = rng.choice([17, 18, 19])
        base = rng.uniform(0, 1)
        far = rng.uniform(0.35, 1)
        for k in range(strides):
            for beat, hind in ((0.0, True), (0.13, True), (0.25, False), (0.40, False)):
                at = ((k + base + beat + rng.normal(0, 0.012)) / strides) % 1
                h = strike(rng, SURFACES['turf'], hind) * far * rng.uniform(0.7, 1.1)
                idx = (int(at * n) + np.arange(len(h))) % n
                out[idx] += h
    spec = np.fft.rfft(out)
    f = np.fft.rfftfreq(n, 1 / SR)
    spec *= 1 / (1 + (f / 620) ** 2)  # distance and grass swallow the top end
    save('pack', wrap(np.fft.irfft(spec, n)), '56k')


# ------------------------------------------------------------------ grandstand

VOWELS = {'a': (760, 1250, 2600), 'e': (520, 1850, 2550), 'o': (480, 880, 2450), 'u': (340, 760, 2300), 'i': (300, 2200, 2950)}


def voice(rng, dur, excite, vowels='aaeo'):
    """One shout: glottal pulses with a pitch arc and jitter through three formants."""
    n = int(dur * SR)
    t = np.linspace(0, 1, n)
    male = rng.random() < 0.68
    f0 = (rng.uniform(125, 215) if male else rng.uniform(230, 370)) * (1 + 0.5 * excite * rng.uniform(0.4, 1))
    arc = f0 * (1 + rng.uniform(0.06, 0.3) * np.sin(np.pi * t ** rng.uniform(0.5, 1.2)) - rng.uniform(0, 0.2) * t ** 3)
    wobble = np.interp(t, np.linspace(0, 1, 12), rng.normal(0, 0.012, 12))
    phase = np.cumsum(arc * (1 + wobble)) / SR
    p = phase % 1
    src = np.where(p < 0.6, 0.5 - 0.5 * np.cos(np.pi * p / 0.6 * 2), 0) - 0.3
    src = np.diff(src, prepend=src[0]) * 6 + rng.normal(size=n) * (0.05 + 0.09 * excite)
    formants = VOWELS[rng.choice(list(vowels))]
    scale = 1.0 if male else 1.16
    out = np.zeros(n)
    for f, g, q in zip(formants, (1, 0.62, 0.26), (6, 8, 9)):
        f *= scale * rng.uniform(0.94, 1.07)
        out += g * band(src, f - f / q, f + f / q, 1)
    env = np.clip(t / rng.uniform(0.05, 0.2), 0, 1) * np.clip((1 - t) / rng.uniform(0.2, 0.5), 0, 1)
    return np.tanh(out * (1 + 2 * excite)) * env


def hall(x, circular=True, seconds=1.3):
    """Open-fronted stand: early slaps from roof and rail, then a dull tail."""
    rng = np.random.default_rng(5)
    m = int(seconds * SR)
    t = np.arange(m) / SR
    ir = rng.normal(size=m) * np.exp(-t / 0.30) * 0.03
    ir = band(ir, 180, 3200, 1)
    ir[0] = 1
    for d, g in ((0.021, 0.4), (0.043, 0.3), (0.071, 0.22), (0.118, 0.15)):
        ir[int(d * SR)] += g
    if not circular:
        return fftconvolve(x, ir)
    n = len(x)
    return np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(ir, n), n)


def wrap(x):
    k = int(PAD * SR)
    return np.concatenate([x[-k:], x, x[:k]])


def sprinkle(rng, n, out, count, make, gain=(0.25, 1.0)):
    for _ in range(count):
        v = make() * rng.uniform(*gain) ** 1.6
        idx = (rng.integers(n) + np.arange(len(v))) % n
        out[idx] += v


def clap(rng):
    m = int(0.05 * SR)
    t = np.arange(m) / SR
    c = rng.uniform(900, 1900)
    return band(rng.normal(size=m), c * 0.6, min(c * 1.7, 9000), 1) * np.exp(-t / 0.008) * 0.8


def whistle(rng):
    d = rng.uniform(0.35, 0.9)
    m = int(d * SR)
    t = np.linspace(0, 1, m)
    a, b = rng.uniform(1300, 1700), rng.uniform(1800, 2400)
    f = np.where(t < 0.45, a + (b - a) * (t / 0.45) ** 2, b - (b - a) * 0.75 * ((t - 0.45) / 0.55))
    return 0.03 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * t) ** 0.5


def stand(x):
    """Thousands of people a hundred metres away: warm, without sibilance."""
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) / (1 + (f / 1500) ** 2), n)


def crowd():
    n = int(LOOP * SR)
    # Murmur: hundreds of relaxed voices, no words to pick out.
    rng = np.random.default_rng(21)
    out = np.zeros(n)
    sprinkle(rng, n, out, 620, lambda: voice(rng, rng.uniform(0.16, 0.5), 0.05, 'aeoui'))
    sprinkle(rng, n, out, 14, lambda: voice(rng, rng.uniform(0.5, 0.9), 0.5))
    save('crowd_murmur', wrap(stand(hall(out))), '64k')
    # Roar: everyone on their feet for the finish.
    rng = np.random.default_rng(22)
    out = np.zeros(n)
    sprinkle(rng, n, out, 900, lambda: voice(rng, rng.uniform(0.6, 2.0), 0.75, 'aaaeo'))
    sprinkle(rng, n, out, 26, lambda: whistle(rng))
    sprinkle(rng, n, out, 900, lambda: 0.45 * clap(rng))
    save('crowd_roar', wrap(stand(hall(out))), '80k')
    # Surge: a swell that breaks as the field passes the stand.
    rng = np.random.default_rng(23)
    m = int(4.2 * SR)
    out = np.zeros(m)
    for _ in range(460):
        v = voice(rng, rng.uniform(0.7, 2.1), 0.95, 'aaaoe')
        at = int(np.clip(rng.normal(0.95, 0.55), 0.02, 2.1) * SR)
        v = v[: m - at]
        out[at:at + len(v)] += v * rng.uniform(0.3, 1) ** 1.6
    for _ in range(9):
        v = whistle(rng)
        at = int(rng.uniform(0.5, 2.8) * SR)
        out[at:at + len(v)] += v * 1.4
    out = stand(hall(out, False)[: int(4.9 * SR)])
    save('crowd_surge', out * np.clip((4.9 - np.arange(len(out)) / SR) / 1.6, 0, 1), '80k')


if __name__ == '__main__':
    for job in sys.argv[1:] or ['hooves', 'pack', 'crowd']:
        globals()[job]()
        print(job)
