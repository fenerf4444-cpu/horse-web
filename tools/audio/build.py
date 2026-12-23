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
    # weight = sub thump, clop = hoof-wall knock, grit = loose material, lp = how soft the ground is
    'turf': dict(f=62, weight=1.0, clop=0.46, grit=0.34, lp=2300, tail=0.13, grain=(500, 2600)),
    'dirt': dict(f=74, weight=0.92, clop=0.5, grit=0.62, lp=4200, tail=0.17, grain=(900, 5200)),
    'wet': dict(f=66, weight=0.85, clop=0.22, grit=0.95, lp=5200, tail=0.24, grain=(700, 6500)),
}


def strike(rng, s, hind):
    n = int(SLOT * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    f0 = s['f'] * rng.uniform(0.9, 1.1) * (0.92 if hind else 1.05)
    # The leg loads the ground over ~10 ms, then the ground rings down with a falling pitch.
    phase = 2 * np.pi * np.cumsum(f0 * (1 + 1.5 * np.exp(-t / 0.011))) / SR
    env = (1 - np.exp(-t / 0.0022)) * np.exp(-t / (0.050 * rng.uniform(0.85, 1.2)))
    out += s['weight'] * np.sin(phase) * env
    phase2 = 2 * np.pi * np.cumsum(f0 * 2.35 * (1 + 0.7 * np.exp(-t / 0.008))) / SR
    out += 0.34 * s['weight'] * np.sin(phase2 + rng.uniform(0, 6)) * (1 - np.exp(-t / 0.0015)) * np.exp(-t / 0.026)
    # Hoof wall and shoe: a few short, dull modes excited by a noise burst.
    knock = np.zeros(n)
    burst = rng.normal(size=n) * np.exp(-t / 0.0035)
    for mode, q in ((rng.uniform(250, 330), 7), (rng.uniform(480, 620), 6), (rng.uniform(900, 1250), 5)):
        w = mode / q
        knock += band(burst, mode - w / 2, mode + w / 2, 1) * (330 / mode) ** 0.35
    out += s['clop'] * 5.0 * knock
    # Soil: hundreds of tiny grains, dense at impact and thinning as the clod is thrown behind.
    grains = np.zeros(n)
    count = int(520 * s['grit'] * (1.25 if hind else 0.85))
    lag = rng.exponential(s['tail'] * 0.34, count) + 0.002
    # Hind feet push off a moment after landing, which gives the scraping second half.
    push = rng.random(count) < (0.42 if hind else 0.2)
    lag = np.where(push, rng.normal(0.075, 0.018, count), lag)
    for a, amp in zip(lag, rng.lognormal(-1.2, 0.8, count)):
        i = int(max(0.001, a) * SR)
        m = int(rng.uniform(0.0006, 0.004) * SR)
        if i + m < n:
            grains[i:i + m] += amp * rng.normal(size=m) * np.hanning(m)
    out += s['grit'] * 0.75 * band(grains, *s['grain'], 1) * np.exp(-t / (s['tail'] * 1.3))
    if s is SURFACES['wet']:
        for _ in range(9):  # drops and bubbles
            a = rng.uniform(0.02, 0.22)
            i = int(a * SR)
            m = int(0.016 * SR)
            tt = np.arange(m) / SR
            out[i:i + m] += 0.10 * np.sin(2 * np.pi * (rng.uniform(700, 1900) * tt + 9000 * tt ** 2)) * np.hanning(m)
    out = band(out, 28, SR) if False else out - band(out, 0, 26, 1)
    soft = band(out, 0, s['lp'], 1)
    fade = np.clip((SLOT - t) / 0.05, 0, 1)
    return np.tanh(soft * 1.5) * fade


def hooves():
    for name, s in SURFACES.items():
        rng = np.random.default_rng(len(name) * 7 + 3)
        rows = [strike(rng, s, hind) for hind in (True, False) for _ in range(VARIANTS)]
        rows = [r / np.sqrt((r[: int(0.12 * SR)] ** 2).mean()) for r in rows]
        lead = np.zeros(int(0.1 * SR))
        save('hoof_' + name, np.concatenate([lead] + rows), '80k')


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
    spec *= 1 / (1 + (f / 750) ** 2)  # distance and grass swallow the top end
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
    a, b = rng.uniform(1700, 2300), rng.uniform(2500, 3300)
    f = np.where(t < 0.45, a + (b - a) * (t / 0.45) ** 2, b - (b - a) * 0.75 * ((t - 0.45) / 0.55))
    return 0.10 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * t) ** 0.5


def crowd():
    n = int(LOOP * SR)
    # Murmur: hundreds of relaxed voices, no words to pick out.
    rng = np.random.default_rng(21)
    out = np.zeros(n)
    sprinkle(rng, n, out, 620, lambda: voice(rng, rng.uniform(0.16, 0.5), 0.05, 'aeoui'))
    sprinkle(rng, n, out, 14, lambda: voice(rng, rng.uniform(0.5, 0.9), 0.5))
    save('crowd_murmur', wrap(hall(out)), '64k')
    # Roar: everyone on their feet for the finish.
    rng = np.random.default_rng(22)
    out = np.zeros(n)
    sprinkle(rng, n, out, 900, lambda: voice(rng, rng.uniform(0.6, 2.0), 0.75, 'aaaeo'))
    sprinkle(rng, n, out, 26, lambda: whistle(rng))
    sprinkle(rng, n, out, 700, lambda: clap(rng))
    save('crowd_roar', wrap(hall(out)), '80k')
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
    out = hall(out, False)[: int(4.9 * SR)]
    save('crowd_surge', out * np.clip((4.9 - np.arange(len(out)) / SR) / 1.6, 0, 1), '80k')


if __name__ == '__main__':
    for job in sys.argv[1:] or ['hooves', 'pack', 'crowd']:
        globals()[job]()
        print(job)
