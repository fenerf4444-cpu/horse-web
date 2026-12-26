"""Builds public/brand/horsefun.svg: the two words of the name, with a horseshoe for the u of "fun".

Usage: pip install fonttools brotli
       python3 tools/logo/build.py node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-900-italic.woff2
"""
import math
import os
import sys

from fontTools.misc.transform import Transform
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
NAVY = '#0b1b2d'


def num(v):
    return f'{v:.1f}'.rstrip('0').rstrip('.')


def word(font, text, size, x, y, own=None):
    """Outlines of the text and where it ends; `own` draws a letter itself: letter -> function(x, y, scale)."""
    glyphs, cmap, s, d = font.getGlyphSet(), font.getBestCmap(), size / font['head'].unitsPerEm, ''
    for ch in text:
        g = glyphs[cmap[ord(ch)]]
        if own and ch in own:
            d += own[ch](x, y, s)
        else:
            pen = SVGPathPen(glyphs, num)
            g.draw(TransformPen(pen, Transform(s, 0, 0, -s, x, y)))
            d += pen.getCommands()
        x += g.width * s
    return d, x


def horseshoe(font):
    glyphs = font.getGlyphSet()
    box = BoundsPen(glyphs)
    glyphs[font.getBestCmap()[ord('u')]].draw(box)
    x0, _, x1, top = box.bounds
    lean = math.tan(math.radians(-font['post'].italicAngle))
    left, width = x0 + 6, x1 - x0 - top * lean - 6

    def draw(x, y, s):
        def at(u, v):
            """u across and v up, in shares of the letter's own width and height."""
            return x + (left + u * width + v * top * lean) * s, y - v * top * s

        def p(*points):
            return ' '.join(f'{num(a)} {num(b)}' for a, b in (at(*q) for q in points))

        d = (f'M{p((.07, 1.0))}L{p((.37, 1.0))}L{p((.37, .90))}L{p((.335, .88))}'
             f'C{p((.27, .62), (.29, .27), (.5, .27))}C{p((.71, .27), (.73, .62), (.665, .88))}'
             f'L{p((.63, .90))}L{p((.63, 1.0))}L{p((.93, 1.0))}'
             f'C{p((1.10, .56), (1.02, -.03), (.5, -.03))}C{p((-.02, -.03), (-.10, .56), (.07, 1.0))}Z')
        return d

    def nails(x, y, s):
        d = ''
        for u, v, turn in ((.13, .74, 4), (.125, .50, -4), (.21, .26, -36), (.87, .74, -4), (.875, .50, 4), (.79, .26, 36)):
            cx, cy = x + (left + u * width + v * top * lean) * s, y - v * top * s
            d += f'<rect x="-5" y="-13" width="10" height="26" rx="4" transform="translate({num(cx)} {num(cy)}) rotate({turn + 5})"/>'
        return d

    return draw, nails


def main():
    font = TTFont(sys.argv[1])
    top, end = word(font, 'horse', 330, 60, 330)
    shoe, nails = horseshoe(font)
    low, low_end = word(font, 'fun', 430, 392, 650, {'u': shoe})
    holes = nails(word(font, 'f', 430, 392, 650)[1], 650, 430 / font['head'].unitsPerEm)
    lines = ''.join(f'M{a} {y}H{b}l{-t * .2:.1f} {t}H{a - t * .2:.1f}z' for a, b, y, t in ((70, 372, 452, 26), (150, 362, 502, 18), (232, 352, 544, 12)))
    whole = top + low + lines
    W, H = int(max(end, low_end) + 60), 730
    body = (
        '<defs>'
        '<linearGradient id="w" x1="0" y1="90" x2="0" y2="335" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#fff"/><stop offset="1" stop-color="#cfe2f7"/></linearGradient>'
        '<linearGradient id="y" x1="0" y1="350" x2="0" y2="660" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffe27a"/><stop offset=".5" stop-color="#ffc52e"/><stop offset="1" stop-color="#ff8a1f"/></linearGradient>'
        '</defs>'
        f'<g transform="rotate(-4 {W / 2:.0f} {H / 2:.0f})">'
        f'<path fill="{NAVY}" stroke="{NAVY}" stroke-width="40" stroke-linejoin="round" d="{whole}"/>'
        f'<path transform="translate(0 16)" fill="{NAVY}" stroke="{NAVY}" stroke-width="40" stroke-linejoin="round" d="{whole}"/>'
        f'<path transform="translate(0 11)" fill="#5f86b3" d="{top}"/><path transform="translate(0 13)" fill="#b4460c" d="{low}{lines}"/>'
        f'<path fill="url(#w)" d="{top}"/><path fill="url(#y)" d="{low}{lines}"/><g fill="#8a3408">{holes}</g></g>')
    with open(os.path.join(ROOT, 'public/brand/horsefun.svg'), 'w') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="18 78 {W - 36} {H - 60}" role="img" aria-label="horsefun">{body}</svg>\n')


main()
