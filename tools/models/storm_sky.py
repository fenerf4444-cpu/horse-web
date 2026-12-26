"""Two grades of one cloudscape: the storm at the off and the gold it breaks into.

Both files share their clouds pixel for pixel, so the game can fade from one to the other during a race.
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
ROWS = 544  # +90 deg .. -5.6 deg, like every other panorama in the game
SRC = f'{WORK}/dl/hdr/{NAME}.hdr'
OUT = f'{REPO}/src/assets/race/'


def fetch():
    if os.path.exists(SRC):
        return
    os.makedirs(os.path.dirname(SRC), exist_ok=True)
    info = json.loads(subprocess.check_output(['curl', '-s', f'https://api.polyhaven.com/files/{NAME}']))
    subprocess.check_call(['curl', '-s', '-o', SRC, info['hdri']['2k']['hdr']['url']])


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
    warm = blur(lum[: h // 2 + 20], 6)
    sun_u = np.unravel_index(warm[h // 4 :].argmax(), warm[h // 4 :].shape)[1] / w
    print('sun at u =', round(sun_u, 4))
    a, lum = a[:ROWS], np.log(np.maximum(lum[:ROWS], 1e-4))
    # Clouds as relief: how bright a spot is for the part of the sky it stands in
    fine = lum - blur(lum, 26)
    broad = blur(lum, 26) - blur(lum, 120)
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

    rng = np.random.default_rng(0)
    for name, img in (('storm', storm), ('gold', gold)):
        c = np.clip(1 - np.exp(-1.25 * img), 0, 1)
        grey = c.mean(-1, keepdims=True)
        c = np.clip(grey + (c - grey) * 1.3, 0, 1) ** (1 / 2.2)
        c = (c * 255 + rng.uniform(-0.5, 0.5, c.shape)).clip(0, 255).astype(np.uint8)
        cv2.imwrite(OUT + f'sky_{name}.jpg', c[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 84])
        if '--preview' in sys.argv:
            x = int(sun_u * w)
            cv2.imwrite(f'/tmp/sky/p_{name}.jpg', np.roll(c, w // 2 - x, 1)[230:, w // 2 - 420 : w // 2 + 420, ::-1])


main()
