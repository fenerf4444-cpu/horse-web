"""Spectator sprite atlas, src/assets/race/crowd.webp: 8 x 4 people, R = top, G = trousers, B = skin, each as
linear light without its colour (the game dyes them), A = coverage. Row 0 sits, row 1 stands, rows 2 and 3 cheer.

The people are made with Crayon Humans by Crayon (https://github.com/hyp3rclaw/crayon-humans), CC BY 4.0: start its
editor (PORT=8090 node serve.mjs), run `node crowd.cjs <out>` and then `python3 crowd.py <out>`.
"""
import os, sys
import cv2
import numpy as np

SRC = sys.argv[1]
W, H = 192, 384
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'race', 'crowd.webp')
atlas = np.zeros((4 * H, 8 * W, 4), np.float32)
for i in range(32):
    beauty = cv2.imread(f'{SRC}/{i}_b.png', -1).astype(np.float32) / 255
    mask = cv2.imread(f'{SRC}/{i}_m.png', -1).astype(np.float32)[..., 2::-1] / 255
    a = beauty[..., 3]
    # Skin that pokes through the cloth in a fold: give those specks back to the garment around them
    n, lab, stat, _ = cv2.connectedComponentsWithStats((mask[..., 2] > 0.5).astype(np.uint8))
    for k in range(1, n):
        if stat[k, 4] < 700:
            speck = lab == k
            ring = cv2.dilate(speck.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & ~speck
            near = mask[ring][:, :2].sum(0)
            if near.max() > 0.4 * ring.sum():
                mask[speck] = np.eye(3, dtype=np.float32)[near.argmax()]
    light = (beauty[..., :3] ** 2.2) @ np.array([0.15, 0.55, 0.30], np.float32)
    out = np.zeros(beauty.shape, np.float32)
    for k, (mean, top) in enumerate([(0.56, 1.0), (0.50, 1.0), (0.62, 1.0)]):
        on = mask[..., k] > 0.5
        if on.sum() > 50:
            # Skin is measured on its lit half: beard and hair lie on it too and should stay dark
            ref = np.percentile(light[on], 65) if k == 2 else light[on].mean()
            # A deeper fold than the soft studio light gives: the stand is lit from the front and above
            out[..., k] = np.where(on, np.clip(mean * (light / max(ref, 1e-4)) ** 1.15, 0, top), 0)
    rest = (mask.max(-1) < 0.5) & (a > 0.05)
    out[..., 2] = np.where(rest, light * 0.30, out[..., 2])
    out[..., :3] *= a[..., None]
    out[..., 3] = a
    x, y = i % 8 * W, i // 8 * H
    atlas[y:y + H, x:x + W] = cv2.resize(out, (W, H), interpolation=cv2.INTER_AREA)
# Colour runs out past the edges, so that smaller mip levels do not pick up a black rim
rgb, a = atlas[..., :3].copy(), atlas[..., 3:].copy()
acc, w = rgb.copy(), a.copy()
for s in (1, 2, 4, 8):
    acc += cv2.GaussianBlur(rgb, (0, 0), s) * 0.02
    w += cv2.GaussianBlur(a, (0, 0), s)[..., None] * 0.02
full = np.where(a > 0.5, rgb / np.maximum(a, 1e-3), acc / np.maximum(w, 1e-4))
im = np.dstack([full[..., ::-1], a]).clip(0, 1)
cv2.imwrite(OUT, (im * 255).round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 86])
print(os.path.getsize(OUT))
