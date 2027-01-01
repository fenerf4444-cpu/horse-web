"""Five moods of one cloudscape: storm, gold, crimson, plain grey and a starry night.

All files share their clouds pixel for pixel, so the game can fade between them during a race.
Source: Poly Haven "Citrus Orchard (Pure Sky)", CC0.
"""
import json
import os
import subprocess
import sys

import cv2
import numpy as np

from paths import REPO, WORK

NAME = 'citrus_orchard_puresky'
K = 2  # twice the first 2K edition
ROWS = 544 * K  # +90 deg .. -5.6 deg, like every other panorama in the game
SRC = f'{WORK}/dl/hdr/{NAME}_4k.hdr'
OUT = f'{REPO}/src/assets/race/'


def fetch():
    if os.path.exists(SRC):
        return
    os.makedirs(os.path.dirname(SRC), exist_ok=True)
    info = json.loads(subprocess.check_output(['curl', '-s', f'https://api.polyhaven.com/files/{NAME}']))
    subprocess.check_call(['curl', '-s', '-o', SRC, info['hdri']['4k']['hdr']['url']])


def blur(a, s):
    pad = int(s * 3)
    b = cv2.copyMakeBorder(np.hstack([a[:, -pad:], a, a[:, :pad]]), pad, pad, 0, 0, cv2.BORDER_REPLICATE)
    return cv2.GaussianBlur(b, (0, 0), s)[pad:-pad, pad:-pad]


def ramp(t, stops):
    xs = [s[0] for s in stops]
    return np.dstack([np.interp(t, xs, [s[1][k] for s in stops]) for k in range(3)]).astype(np.float32)


def main():
    fetch()
    a = np.nan_to_num(cv2.imread(SRC, cv2.IMREAD_ANYDEPTH | cv2.IMREAD_COLOR)[..., ::-1], posinf=6e4).astype(np.float32)
    h, w = a.shape[:2]
    lum = a @ np.float32([0.25, 0.6, 0.15])
    warm = blur(lum[: h // 2 + 20 * K], 6 * K)
    sun_u = np.unravel_index(warm[h // 4 :].argmax(), warm[h // 4 :].shape)[1] / w
    print('sun at u =', round(sun_u, 4))
    a, lum = a[:ROWS], np.log(np.maximum(lum[:ROWS], 1e-4))
    # Clouds as relief: how bright a spot is for the part of the sky it stands in
    fine = lum - blur(lum, 26 * K)
    broad = blur(lum, 26 * K) - blur(lum, 120 * K)
    relief = np.clip(0.5 + 0.62 * fine / fine.std() / 2.6 + 0.30 * broad / broad.std() / 2.2, 0, 1)
    # Cloud decks look flatter and more banded towards the horizon
    v, u = np.mgrid[0:ROWS, 0:w].astype(np.float32)
    el = 90 - (v + 0.5) / h * 180
    az = ((u + 0.5) / w - sun_u + 0.5) % 1 * 360 - 180
    dist = np.hypot(az * 0.62, (el - 5) * 1.5)
    low = np.clip(1 - el / 34, 0, 1)
    gap = np.clip((relief - 0.42) / 0.45, 0, 1)

    slate = ramp(relief, [(0, (0.020, 0.028, 0.050)), (0.45, (0.050, 0.066, 0.104)), (0.8, (0.125, 0.148, 0.200)), (1, (0.25, 0.27, 0.32))])
    glow = np.exp(-((dist / 30) ** 2))
    band = np.exp(-(((el - 7) / 7.5) ** 2)) * np.exp(-((az / 75) ** 2))
    storm = slate * (0.85 + 0.35 * low[..., None])
    storm += (gap**1.2 * (0.55 * glow + 0.50 * band))[..., None] * np.float32([1.0, 0.50, 0.24]) * 0.42
    storm += (band * 0.10)[..., None] * np.float32([1.0, 0.72, 0.52])

    mauve = ramp(relief, [(0, (0.040, 0.036, 0.056)), (0.45, (0.085, 0.072, 0.098)), (0.8, (0.22, 0.165, 0.165)), (1, (0.42, 0.31, 0.26))])
    wide = np.exp(-((dist / 62) ** 2))
    core = np.exp(-((dist / 17) ** 2))
    belt = np.exp(-(((el - 6) / 8) ** 2)) * (0.30 + 0.70 * np.exp(-((az / 95) ** 2)))
    lit = np.clip(0.30 + 0.95 * gap, 0, 1.2)
    gold = mauve * (0.72 + 0.5 * wide[..., None])
    gold += (lit * wide)[..., None] * np.float32([1.0, 0.42, 0.10]) * 0.30
    gold += (lit * belt)[..., None] * np.float32([1.0, 0.50, 0.13]) * 0.62
    gold += (np.clip(gap + 0.35, 0, 1) * core)[..., None] * np.float32([1.0, 0.74, 0.32]) * 1.5

    ember = ramp(relief, [(0, (0.030, 0.018, 0.032)), (0.45, (0.085, 0.036, 0.052)), (0.8, (0.26, 0.085, 0.080)), (1, (0.52, 0.17, 0.11))])
    red = ember * (0.75 + 0.55 * wide[..., None])
    red += (lit * wide)[..., None] * np.float32([1.0, 0.16, 0.05]) * 0.36
    red += (lit * belt)[..., None] * np.float32([1.0, 0.24, 0.05]) * 0.70
    red += (np.clip(gap + 0.35, 0, 1) * core)[..., None] * np.float32([1.0, 0.50, 0.16]) * 1.35

    grey_ = ramp(relief, [(0, (0.085, 0.095, 0.110)), (0.45, (0.170, 0.185, 0.205)), (0.8, (0.30, 0.32, 0.34)), (1, (0.44, 0.455, 0.47))])
    grey_ = grey_ * (0.80 + 0.35 * low[..., None]) + (gap * wide)[..., None] * np.float32([0.95, 0.95, 0.90]) * 0.10

    rng = np.random.default_rng(7)
    # Night: thin moonlit cloud over a field of stars, the moon a little above the end of the home stretch
    night = np.float32([0.007, 0.012, 0.034]) * (0.55 + 1.25 * low[..., None])
    stars = np.zeros((ROWS, w), np.float32)
    for share, size, power in ((9000, 0.45, 0.45), (420, 0.45, 1.2), (45, 0.55, 4.0)):
        layer = np.zeros_like(stars)
        # Evenly spread over the dome, not over the picture: fewer towards the zenith rows
        z = rng.uniform(0.02, 1, share)
        layer[np.clip(((90 - np.degrees(np.arcsin(z))) / 180 * h).astype(int), 0, ROWS - 1), rng.integers(0, w, share)] = rng.uniform(0.35, 1, share)
        stars += cv2.GaussianBlur(layer, (0, 0), size * K) * power * 2 * np.pi * (size * K) ** 2
    way = np.exp(-(((el - 42 - 26 * np.sin(np.radians(az + 40))) / 11) ** 2))
    dust = blur(rng.normal(size=(ROWS, w)).astype(np.float32), 9 * K)
    way *= np.clip(0.6 + dust / dust.std() * 0.28, 0, 1.4)
    clear = (1 - np.clip((relief - 0.46) / 0.4, 0, 1) ** 0.8 * 0.92) * np.clip((el - 1) / 10, 0, 1)
    tint = 0.85 + 0.15 * np.sin(az * 7)[..., None] * np.float32([1, 0, -1])
    night += (stars * clear)[..., None] * tint + (way * clear)[..., None] * np.float32([0.060, 0.062, 0.095])
    moon_d = np.hypot((az + 9) * np.cos(np.radians(el)), el - 17)
    halo = np.exp(-moon_d / 9) * 0.5 + np.exp(-moon_d / 30) * 0.20
    night += (halo * (0.22 + 0.62 * gap))[..., None] * np.float32([0.55, 0.70, 1.0])
    night += (gap**1.3 * 0.05)[..., None] * np.float32([0.40, 0.52, 0.85])
    night += np.clip((1.25 - moon_d) / 0.18, 0, 1)[..., None] * np.float32([2.2, 2.2, 2.0]) * (0.85 + 0.3 * relief[..., None])

    rng = np.random.default_rng(0)
    for name, img in (('storm', storm), ('gold', gold), ('red', red), ('grey', grey_), ('stars', night)):
        c = np.clip(1 - np.exp(-1.25 * img), 0, 1)
        grey = c.mean(-1, keepdims=True)
        c = np.clip(grey + (c - grey) * (1.0 if name == 'grey' else 1.3), 0, 1) ** (1 / 2.2)
        c = (c * 255 + rng.uniform(-0.5, 0.5, c.shape)).clip(0, 255).astype(np.uint8)
        cv2.imwrite(OUT + f'sky_{name}.webp', c[..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, 82])
        if '--preview' in sys.argv:
            x = int(sun_u * w)
            cv2.imwrite(f'/tmp/sky/p_{name}.jpg', np.roll(c, w // 2 - x, 1)[230:, w // 2 - 420 : w // 2 + 420, ::-1])


main()
