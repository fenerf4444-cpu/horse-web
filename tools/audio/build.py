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
VARIANTS = 12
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

# Shaped after measurements of a real gallop recording: every strike is a short, dry knock (half gone within 10 ms)
# whose energy spreads evenly from 80 Hz to 1 kHz, not a ringing drum.
# Per band: centre Hz, level, decay seconds.
BODY = ((62, 0.62, 0.034), (100, 0.95, 0.026), (160, 1.0, 0.020), (255, 0.78, 0.015), (400, 0.80, 0.013), (640, 0.86, 0.011), (1000, 0.78, 0.009), (1650, 0.50, 0.007))
SURFACES = {
    # low / mid / top = tilt of the knock, grit = thrown material (level, brightest Hz, grains, seconds)
    # thud = weight of half a tonne going into the ground (level, start Hz, end Hz, seconds)
    # scuff = the hoof sliding and digging in (level, low Hz, high Hz, seconds)
    'turf': dict(low=1.12, mid=0.86, top=0.56, grit=(0.10, 2300, 26, 0.060), thud=(1.1, 104, 47, 0.058), scuff=(0.30, 240, 1500, 0.050)),
    'dirt': dict(low=1.0, mid=0.98, top=0.66, grit=(0.17, 3000, 44, 0.075), thud=(1.1, 112, 52, 0.050), scuff=(0.46, 380, 2600, 0.064)),
    'wet': dict(low=1.0, mid=0.74, top=0.46, grit=(0.26, 2800, 34, 0.110), thud=(1.0, 98, 45, 0.062), scuff=(0.62, 300, 1900, 0.092)),
}


def strike(rng, s, hind):
    n = int(SLOT * SR)
    t = np.arange(n) / SR
    size = rng.uniform(0.9, 1.12) * (0.93 if hind else 1.07)
    knock = np.zeros(n)
    for f, level, decay in BODY:
        tilt = s['low'] if f < 140 else s['mid'] if f < 500 else s['top']
        f = f * size * rng.uniform(0.94, 1.06)
        noise = band(rng.normal(size=n + 2000), f * 0.72, f * 1.4, 2)[2000:]
        noise /= noise[: int(0.08 * SR)].std() + 1e-9
        ring = np.sin(2 * np.pi * f * t + rng.uniform(0, 2 * np.pi)) * 1.2
        decay *= rng.uniform(0.85, 1.2)
        knock += level * tilt * (0.72 * noise + 0.45 * ring) * (1 - np.exp(-t / 0.0014)) * np.exp(-t / decay)
    # The hoof rolls over the toe and leaves the ground: a second, duller touch.
    late = int(rng.uniform(0.026, 0.040) * SR)
    push = np.concatenate([np.zeros(late), band(knock, 0, 420, 1)[:-late]])
    out = knock + (0.42 if hind else 0.24) * push
    # Under the knock the ground itself gives: a falling thump that is felt more than heard.
    level, f0, f1, decay = s['thud']
    decay *= rng.uniform(0.85, 1.2) * (1.12 if hind else 1)
    fall = f1 + (f0 - f1) * np.exp(-t / 0.018)
    out += level * np.sin(2 * np.pi * np.cumsum(fall * size) / SR) * (1 - np.exp(-t / 0.003)) * np.exp(-t / decay)
    # The toe digs and slides just after the landing, louder when the hind leg pushes off.
    level, lo, hi, long = s['scuff']
    rough = band(rng.normal(size=n + 2000), lo * size, hi * size, 1)[2000:]
    rough *= 0.55 + 0.45 * np.abs(band(rng.normal(size=n + 2000), 0, 90, 1)[2000:]) / 0.05
    late = rng.uniform(0.010, 0.022)
    rise = np.clip((t - late * 0.4) / late, 0, 1) ** 2
    rough *= rise * np.exp(-np.maximum(t - late, 0) / long)
    out += level * (1.25 if hind else 0.9) * rough / (np.abs(rough).max() + 1e-9) * 1.5
    # Turf crumbs and sand land one by one instead of hissing.
    level, bright, grains, spread = s['grit']
    for _ in range(int(grains * rng.uniform(0.75, 1.25))):
        at = int((0.006 + rng.exponential(spread)) * SR)
        m = int(rng.uniform(0.002, 0.007) * SR)
        if at + m >= n:
            continue
        f = rng.uniform(500, bright)
        grain = np.sin(2 * np.pi * f * np.arange(m) / SR + rng.uniform(0, 6)) * np.hanning(m)
        out[at:at + m] += level * rng.uniform(0.3, 1) ** 2 * 2.2 * grain * np.exp(-at / SR / spread)
    # First echoes off the rail, the track and the horse's own belly put the strike outdoors.
    for ms, g in ((7.3, 0.16), (13.1, 0.10), (23.7, 0.07), (41.0, 0.045)):
        d = int(ms * rng.uniform(0.92, 1.08) * SR / 1000)
        out[d:] += g * band(out, 0, 1400, 1)[:-d]
    out = band(np.tanh(out * 0.5), 38, 6500, 1)
    return out * np.clip((SLOT - 0.06 - t) / 0.08, 0, 1)


def hooves():
    for name, s in SURFACES.items():
        rng = np.random.default_rng(len(name) * 7 + 3)
        rows = [strike(rng, s, hind) for hind in (True, False) for _ in range(VARIANTS)]
        rows = [r / np.sqrt((r[: int(0.06 * SR)] ** 2).mean()) for r in rows]  # even strikes, no stray peaks
        rows = [np.tanh(r / 3.2) for r in rows]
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
    src = np.diff(src, prepend=src[0]) * 3.2 + rng.normal(size=n) * (0.16 + 0.10 * excite)  # breathy, so a crowd never drones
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
    """Thousands of people across the track: warm, without hum below or hiss above."""
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    shape = 1 / (1 + (f / 1150) ** 2) * (f / 260) ** 2 / (1 + (f / 260) ** 2)
    return np.fft.irfft(np.fft.rfft(x) * shape, n)


def crowd():
    n = int(LOOP * SR)
    breathe = 1 + 0.16 * np.sin(2 * np.pi * np.arange(n) / n) + 0.09 * np.sin(6 * np.pi * np.arange(n) / n + 1)
    # Murmur: a relaxed afternoon in the stand, no words to pick out.
    rng = np.random.default_rng(31)
    out = np.zeros(n)
    sprinkle(rng, n, out, 1100, lambda: voice(rng, rng.uniform(0.12, 0.4), 0.02, 'aeoui'), (0.35, 0.9))
    save('crowd_murmur', wrap(stand(hall(out, seconds=1.9)) * breathe), '64k')
    # Cheer: everyone on their feet for the finish, soft edged.
    rng = np.random.default_rng(32)
    out = np.zeros(n)
    sprinkle(rng, n, out, 1500, lambda: voice(rng, rng.uniform(0.5, 1.6), 0.4, 'aaaeo'), (0.35, 0.95))
    sprinkle(rng, n, out, 1500, lambda: 0.35 * clap(rng))
    save('crowd_roar', wrap(stand(hall(out, seconds=1.9)) * breathe), '80k')
    # Surge: a swell that breaks as the field passes the stand.
    rng = np.random.default_rng(33)
    m = int(4.2 * SR)
    out = np.zeros(m)
    for _ in range(760):
        v = voice(rng, rng.uniform(0.6, 1.8), 0.5, 'aaaoe')
        at = int(np.clip(rng.normal(1.15, 0.6), 0.02, 2.3) * SR)
        v = v[: m - at]
        out[at:at + len(v)] += v * rng.uniform(0.35, 1) ** 1.6
    out = stand(hall(out, False, 1.9)[: int(4.9 * SR)])
    fade = np.arange(len(out)) / SR
    save('crowd_surge', out * np.clip(fade / 0.5, 0, 1) * np.clip((4.9 - fade) / 1.8, 0, 1), '80k')


# ------------------------------------------------------------------ after the race

def pitch(name):
    return 440 * 2 ** (({'C': -9, 'D': -7, 'E': -5, 'F': -4, 'G': -2, 'A': 0, 'B': 2}[name[0]] + ('#' in name) + 12 * (int(name[-1]) - 4)) / 12)


def felt(rng, f, dur, level):
    """Felt piano: soft hammer, few overtones, long quiet tail."""
    n = int((dur + 2.6) * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for k, a in enumerate((1, 0.34, 0.12, 0.05), 1):
        for cents in (-1.6, 1.4):
            fk = f * k * np.sqrt(1 + 0.0004 * k * k) * 2 ** (cents / 1200)
            out += 0.5 * a * np.sin(2 * np.pi * fk * t + rng.uniform(0, 0.4)) * np.exp(-t * (0.55 + 0.45 * k) * (f / 260) ** 0.4)
    knock = band(rng.normal(size=n), 120, 500, 1) * np.exp(-t / 0.02) * 0.05
    return level * (out * (1 - np.exp(-t / 0.012)) + knock) * np.clip((t[-1] - t) / 0.6, 0, 1)


def pad(rng, f, dur, level):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = sum(np.sin(2 * np.pi * f * 2 ** (c / 1200) * k * t + rng.uniform(0, 6)) * a for k, a in ((1, 1), (2, 0.22), (3, 0.06)) for c in (-5, 0, 6))
    return level * out * np.clip(t / 1.8, 0, 1) * np.clip((dur - t) / 1.8, 0, 1)


def calm():
    """Slow, low lullaby for the results screen: eight bars at 60 bpm that loop without a seam."""
    rng = np.random.default_rng(41)
    beat, bars = 1.0, 8
    n = int(bars * 4 * beat * SR)
    out = np.zeros(n)

    def put(x, at):
        idx = (int(at * SR) + np.arange(len(x))) % n
        np.add.at(out, idx, x)

    chords = [('D2', 'A3 D4 F#4'), ('B2', 'F#3 B3 D4'), ('G2', 'G3 B3 D4'), ('A2', 'E3 A3 C#4'),
              ('D2', 'F#3 A3 D4'), ('F#2', 'F#3 A3 C#4'), ('G2', 'B3 D4 F#4'), ('A2', 'E3 A3 D4')]
    tune = [(0, 'F#4', 3), (3, 'E4', 1), (4, 'D4', 4), (9, 'B3', 1), (10, 'D4', 2), (12, 'E4', 4), (16, 'A4', 3), (19, 'F#4', 1),
            (20, 'E4', 2), (22, 'C#4', 2), (24, 'D4', 3), (27, 'B3', 1), (28, 'A3', 4)]
    for i, (root, notes) in enumerate(chords):
        at = i * 4 * beat
        put(felt(rng, pitch(root), 4, 0.34), at)
        for k, note in enumerate(notes.split()):
            put(pad(rng, pitch(note) / 2, 5.6, 0.045), at - 0.8)
            put(felt(rng, pitch(note), 2, 0.12), at + 1 + k * beat + rng.normal(0, 0.012))
    for at, note, dur in tune:
        put(felt(rng, pitch(note), dur, 0.24), at * beat + rng.normal(0, 0.012))
    room = np.random.default_rng(6).normal(size=int(2.4 * SR)) * np.exp(-np.arange(int(2.4 * SR)) / SR / 0.7) * 0.012
    room = band(room, 200, 2200, 1)
    room[0] = 1
    out = np.fft.irfft(np.fft.rfft(out) * np.fft.rfft(room, n), n)
    save('calm', wrap(out), '80k', 0.7)


if __name__ == '__main__':
    for job in sys.argv[1:] or ['hooves', 'pack', 'crowd', 'calm']:
        globals()[job]()
        print(job)
