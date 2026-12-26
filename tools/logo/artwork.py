"""
Prepares the owner's icon picture for every place an icon goes.
`python3 tools/logo/artwork.py <icon.png>` writes icon.jpg (a full square, no black corners)
icon-wide.jpg (the same with room around it, for launchers that cut their own shape)
and public/brand/horsefun.webp (the name alone, cut out of the picture).

The picture arrives with rounded corners on black. Each corner is refilled with the picture itself,
mirrored outward over the arc, so colours and texture run on.
"""
import os
import sys

import cv2
import numpy as np

HERE = os.path.dirname(__file__)
RADIUS = 190  # of the rounded corners as delivered
RIM = 16      # the light edge line that goes with them
ART = 66 / 108  # share of the launcher canvas the picture takes, so its name survives a round mask


def square(img):
    img = img[RIM:-RIM, RIM:-RIM]
    n = img.shape[0]
    r = RADIUS - RIM
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    cx = np.where(xs < r, r, np.where(xs > n - 1 - r, n - 1 - r, xs))
    cy = np.where(ys < r, r, np.where(ys > n - 1 - r, n - 1 - r, ys))
    d = np.hypot(xs - cx, ys - cy)
    edge = r - 18
    out = (d > edge) & (cx != xs) & (cy != ys)
    k = np.where(out, (edge - np.minimum(d - edge, 24)) / np.maximum(d, 1), 1).astype(np.float32)
    mirrored = cv2.remap(img, (cx + (xs - cx) * k).astype(np.float32), (cy + (ys - cy) * k).astype(np.float32), cv2.INTER_LINEAR)
    # Further from the arc the mirror image is a guess, so it goes soft
    soft = cv2.GaussianBlur(mirrored, (0, 0), 9)
    w = np.clip((d - edge) / 40, 0, 1)[..., None] * out[..., None]
    return (mirrored * (1 - w) + soft * w).astype(np.uint8)


def wide(img):
    n = img.shape[0]
    pad = round((n / ART - n) / 2)
    big = cv2.copyMakeBorder(img, pad, pad, pad, pad, cv2.BORDER_REPLICATE)
    soft = cv2.GaussianBlur(big, (0, 0), 26)
    ys, xs = np.mgrid[0:big.shape[0], 0:big.shape[1]]
    away = np.maximum(np.maximum(pad - xs, xs - (pad + n)), np.maximum(pad - ys, ys - (pad + n)))
    w = np.clip(away / 24, 0, 1)[..., None]
    return (big * (1 - w) + soft * w).astype(np.uint8)


def name(img):
    """The lettering with its navy outline, on nothing."""
    top = img[:700].copy()
    # The rider's cap covers a bit of the outline under the "u"; draw that bit back
    bite = np.zeros(top.shape[:2], np.uint8)
    cv2.fillPoly(bite, [np.array([[662, 600], [670, 616], [700, 632], [735, 641], [775, 639], [806, 626], [806, 596]])], 1)
    letter = (top[..., 2] > 200) & (top[..., 1] > 60) & (top[..., 0] < 90)
    top[(bite > 0) & ~letter & (np.mgrid[0:700, 0:top.shape[1]][0] > 604)] = (38, 10, 4)
    h, s, v = cv2.split(cv2.cvtColor(top, cv2.COLOR_BGR2HSV))
    b, g, r = (c.astype(int) for c in cv2.split(top))
    navy = (v < 120) & (b > r + 8)
    gold = (h < 32) & (s > 140) & (v > 150)
    core = (navy | gold).astype(np.uint8)
    ys, xs = np.mgrid[0:700, 0:top.shape[1]]
    core[(np.hypot(xs - 690, ys - 700) < 84) & (bite == 0)] = 0  # cap
    core[(ys > 640) & (xs > 640)] = 0
    core[(ys > 420) & (xs > 1112)] = 0  # stand
    core = cv2.morphologyEx(core, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    _, label, stats, _ = cv2.connectedComponentsWithStats(core)
    core = (label == 1 + np.argmax(stats[1:, 4])).astype(np.uint8)
    core = cv2.morphologyEx(core, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) | bite
    around = cv2.copyMakeBorder(core, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=0)
    cv2.floodFill(around, None, (0, 0), 2)
    full = (around[1:-1, 1:-1] != 2).astype(np.uint8)
    sky = ((h > 96) & (h < 116) & (s > 135) & (v > 125) & (full > 0) & (core == 0)).astype(np.uint8)
    n, label, stats, middle = cv2.connectedComponentsWithStats(cv2.morphologyEx(sky, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)))
    for i in range(1, n):
        # Lower down the same blue is the shaded edge of the letters
        if stats[i, 4] > 900 and middle[i][1] < 270:
            full[cv2.dilate((label == i).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0] = 0
    full = cv2.erode(full, np.ones((3, 3), np.uint8))
    alpha = cv2.GaussianBlur(full * 255.0, (0, 0), 1.1)
    x, y, w, hh = cv2.boundingRect(full)
    return np.dstack([top, alpha.astype(np.uint8)])[max(0, y - 3):y + hh + 3, max(0, x - 3):x + w + 3]


if __name__ == '__main__':
    given = cv2.imread(sys.argv[1])
    art = square(given)
    cv2.imwrite(os.path.join(HERE, 'icon.jpg'), art, [cv2.IMWRITE_JPEG_QUALITY, 94])
    cv2.imwrite(os.path.join(HERE, 'icon-wide.jpg'), wide(art), [cv2.IMWRITE_JPEG_QUALITY, 90])
    cv2.imwrite(os.path.join(HERE, '../../public/brand/horsefun.webp'), name(given), [cv2.IMWRITE_WEBP_QUALITY, 90])
