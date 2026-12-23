"""Builds the horsetjk logo files from the game's own runner.

silhouette.jpg is a cut-out of the 3D horse and jockey (tools/qa/rig.html, `mask: true`).
Usage: pip install opencv-python-headless numpy fonttools
       python3 tools/logo/build.py path/to/barlow-condensed-latin-900-italic.woff
"""
import os
import sys

import cv2
import numpy as np
from fontTools.misc.transform import Transform
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..')
NAVY, GOLD, WHITE = '#0b1b2d', '#ffc52e', '#ffffff'


def trace(mask, scale, dx, dy, detail=1.6, smallest=150):
    """Smooth closed curves around a mask, as one even-odd SVG path."""
    contours, _ = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in contours:
        if cv2.contourArea(c) < smallest:
            continue
        p = cv2.approxPolyDP(c, detail, True)[:, 0].astype(float) * scale + [dx, dy]
        n = len(p)
        d = f'M{p[0][0]:.1f} {p[0][1]:.1f}'
        for i in range(n):
            a, b, e, f = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]
            v1, v2, v3 = b - a, e - b, f - e

            def corner(u, v):
                return np.dot(u, v) < 0.55 * np.linalg.norm(u) * np.linalg.norm(v)

            reach = np.linalg.norm(v2) / 3
            t1 = v2 if corner(v1, v2) else e - a
            t2 = v2 if corner(v2, v3) else f - b
            c1 = b + t1 / np.linalg.norm(t1) * reach
            c2 = e - t2 / np.linalg.norm(t2) * reach
            d += f'C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {e[0]:.1f} {e[1]:.1f}'
        out.append(d + 'Z')
    return ''.join(out)


def runner():
    img = cv2.imread(os.path.join(HERE, 'silhouette.jpg'), 0)
    mask = (cv2.GaussianBlur(img, (0, 0), 2.2) < 128).astype(np.uint8) * 255
    k = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (r, r))
    body = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k(9))
    # Whiskers of the tail and mane become one clean brush stroke.
    body = cv2.morphologyEx(body, cv2.MORPH_CLOSE, k(17))
    x, y, w, h = cv2.boundingRect(body)
    return body[y:y + h, x:x + w]


def word(font, text, size, x, y):
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    s = size / font['head'].unitsPerEm
    d = ''
    for ch in text:
        g = glyphs[cmap[ord(ch)]]
        pen = SVGPathPen(glyphs, lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
        g.draw(TransformPen(pen, Transform(s, 0, 0, -s, x, y)))
        d += pen.getCommands()
        x += g.width * s
    return d, x


def svg(w, h, body, title='horsetjk'):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="{title}">{body}</svg>\n'


def write(path, text):
    with open(os.path.join(ROOT, path), 'w') as f:
        f.write(text)


def main():
    font = TTFont(sys.argv[1])
    body = runner()
    h, w = body.shape
    # Rider: everything above the withers line, lifted off the horse by a thin gap.
    split = np.zeros_like(body)
    poly = np.array([[0.462, 0.0], [0.73, 0.0], [0.73, 0.105], [0.70, 0.172], [0.60, 0.175], [0.49, 0.19], [0.462, 0.17]])
    cv2.fillPoly(split, [(poly * [w, h]).astype(np.int32)], 255)
    rider = cv2.bitwise_and(body, split)
    gap = cv2.dilate(rider, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    horse = cv2.bitwise_and(body, cv2.bitwise_not(gap))

    def mark(scale, x, y, horse_fill, rider_fill):
        return (f'<path fill="{horse_fill}" fill-rule="evenodd" d="{trace(horse, scale, x, y)}"/>'
                f'<path fill="{rider_fill}" fill-rule="evenodd" d="{trace(rider, scale, x, y)}"/>')

    # Lockup: runner galloping over the word, speed lines trailing from its tail.
    size = 330
    d1, x = word(font, 'horse', size, 20, 560)
    d2, end = word(font, 'tjk', size, x, 560)
    W = int(end + 22)
    s = 470 / w
    rx = W - 470 - 40
    lines = ''.join(f'<path fill="{GOLD}" d="M{a} {y}H{b}l-{t * 0.25:.1f} {t}H{a - t * 0.25:.1f}z"/>'
                    for a, b, y, t in ((40, rx - 14, 214, 13), (130, rx + 26, 247, 9), (250, rx + 8, 276, 6)))
    lock = lines + mark(s, rx, 14, GOLD, WHITE) + f'<path fill="{WHITE}" d="{d1}"/><path fill="{GOLD}" d="{d2}"/>'
    # The descender of the j is the lowest point.
    write('public/brand/horsetjk.svg', svg(W, 640, lock))

    # App icon: head, neck and rider only, so it still reads at 32 px.
    sc = 900 / w
    icon = (f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#15508a"/><stop offset="1" stop-color="{NAVY}"/></linearGradient>'
            f'<clipPath id="c"><rect width="512" height="512" RADIUS/></clipPath></defs><g clip-path="url(#c)"><rect width="512" height="512" fill="url(#g)"/>'
            f'{mark(sc, 474 - 900, 122, GOLD, WHITE)}</g>')
    write('public/brand/icon.svg', svg(512, 512, icon.replace('RADIUS', 'rx="112"')))
    write('public/brand/icon-maskable.svg', svg(512, 512, icon.replace(' RADIUS', '')))


main()
