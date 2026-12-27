"""Bright daytime skies in 4K: fair weather clouds, a cumulus noon, a breezy afternoon and high cirrus.

Source: Poly Haven pure skies, CC0. Rows run from +90 deg to -5.6 deg, like every other panorama in the game.
"""
import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np

from paths import REPO, WORK

SKIES = {  # name: (source, exposure, saturation)
    'day': ('kloofendal_48d_partly_cloudy_puresky', 0.60, 1.05),
    'cumulus': ('sunflowers_puresky', 0.66, 1.22),
    'breezy': ('table_mountain_1_puresky', 0.62, 1.06),
    'cirrus': ('rocky_ridge_puresky', 0.62, 1.1),
}
WIDTH, ROWS = 4096, 1088


def build(item):
    name, (source, gain, saturation) = item
    path = f'{WORK}/dl/hdr/{source}_4k.hdr'
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        info = json.loads(subprocess.check_output(['curl', '-s', f'https://api.polyhaven.com/files/{source}']))
        subprocess.check_call(['curl', '-s', '-o', path, info['hdri']['4k']['hdr']['url']])
    a = np.nan_to_num(cv2.imread(path, cv2.IMREAD_ANYDEPTH | cv2.IMREAD_COLOR), posinf=6e4)
    light = cv2.GaussianBlur(a.mean(-1), (0, 0), 8)[: WIDTH // 4]
    v, u = np.unravel_index(light.argmax(), light.shape)
    print(f'{name}: sun at u = {u / WIDTH:.4f}, elevation {90 - v / WIDTH * 360:.1f}')
    a = a[:ROWS]
    lum = a.mean(-1, keepdims=True)
    a = a * (gain * 0.62 / np.median(lum[: WIDTH // 4]))
    grey = a.mean(-1, keepdims=True)
    a = np.maximum(grey + (a - grey) * saturation, 0)
    a = np.clip((a * (2.51 * a + 0.03)) / (a * (2.43 * a + 0.59) + 0.14), 0, 1) ** (1 / 2.2)
    # A trace of noise keeps the smooth blue from banding
    a = a * 255 + np.random.default_rng(0).uniform(-0.5, 0.5, a.shape)
    cv2.imwrite(f'{REPO}/src/assets/race/sky_{name}.webp', a.clip(0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 84])


with ThreadPoolExecutor(4) as pool:
    list(pool.map(build, SKIES.items()))
