"""What lies under the skin: muscle bellies, tendons, ribs and veins of the horse, drawn from the side over the bind pose of
src/assets/thoroughbred.bin, with those of a real sculpture laid over them (sculpt_relief.py), and a tile of short hair. Red and green hold the slope of the surface, blue the shade in the furrows.
Writes src/assets/race/relief.webp and src/assets/race/fur.webp.
    python3 tools/models/relief.py [--preview out.png]"""
import os, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter, map_coordinates
import sculpt_relief

OUT = Path(__file__).resolve().parents[2] / 'src/assets/race'
X0, Y0, SX, SY, W, H = -.92, 0., 2.64, 1.98, 1024, 768      # the same frame as `RELIEF` in RaceMaterials.ts
PX = SX / W
X, Y = np.meshgrid(X0 + (np.arange(W) + .5) * PX, Y0 + SY - (np.arange(H) + .5) * PX)
rng = np.random.default_rng(5)

def path(pts, n=26):
    p = np.array(pts, float); t = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]
    return CubicSpline(t, p, axis=0)(np.linspace(0, t[-1], n)) if len(p) > 2 else p[0] + (p[1] - p[0]) * np.linspace(0, 1, n)[:, None]

def near(line, reach=.16):
    """Distance to a line and how far along it, for every pixel that can matter."""
    d = np.full(X.shape, 9., np.float32); k = np.zeros(X.shape, np.float32); side = np.zeros(X.shape, np.float32)
    lo, hi = line[:, :2].min(0) - reach, line[:, :2].max(0) + reach
    box = (slice(max(0, int((Y0 + SY - hi[1]) / PX)), max(0, int((Y0 + SY - lo[1]) / PX)) + 1), slice(max(0, int((lo[0] - X0) / PX)), max(0, int((hi[0] - X0) / PX)) + 1))
    x, y = X[box], Y[box]; db, kb, sb = d[box], k[box], side[box]
    for i in range(len(line) - 1):
        a, b = line[i, :2], line[i + 1, :2]; u = b - a; q = np.clip(((x - a[0]) * u[0] + (y - a[1]) * u[1]) / (u @ u), 0, 1)
        r = np.hypot(x - a[0] - q * u[0], y - a[1] - q * u[1]); m = r < db
        db[m] = r[m]; kb[m] = ((i + q) / (len(line) - 1))[m]; sb[m] = ((x - a[0]) * u[1] - (y - a[1]) * u[0])[m] / np.hypot(*u)
    return d, k, side

height = np.zeros(X.shape, np.float32)
def belly(pts, high, strands=.0):
    """A muscle along x, y, radius points: full in the middle, running out into its tendons."""
    global height
    L = path(pts); d, k, side = near(L); r = np.interp(k, np.linspace(0, 1, len(L)), np.maximum(L[:, 2], .004))
    q = np.clip(1 - (d / r) ** 2, 0, 1); e = high * q ** .8 * np.sin(np.pi * np.clip(k * .94 + .03, 0, 1)) ** .55
    if strands: e *= 1 + strands * np.sin(side / r * 11 + 2.2 * np.sin(k * 5)) * q
    # Two bellies meet in a furrow: the higher one wins, softly
    a, b = height, e; s = .0011; m = np.clip(.5 + .5 * (b - a) / s, 0, 1); height = a * (1 - m) + b * m + s * m * (1 - m)

mm = .001
# Trunk: long back muscle, the broad sheet behind the shoulder, the oblique belly muscle and its serrations
belly([(.22, 1.50, .06), (-.10, 1.49, .07), (-.36, 1.51, .07)], 5 * mm)
belly([(.34, 1.33, .06), (.08, 1.30, .13), (-.20, 1.38, .10)], 3.5 * mm, .05)
belly([(.16, 1.02, .05), (-.08, 1.05, .09), (-.30, 1.16, .07)], 3.5 * mm)
for i in range(6):
    x = .20 - i * .062; belly([(x + .045, 1.16 + i * .012, .014), (x - .005, 1.085 + i * .012, .022)], 3.4 * mm)
# Neck: the strap from poll to withers, the splenius under it, the long arm muscle, the throat muscle below the vein
belly([(1.14, 1.755, .022), (.92, 1.675, .034), (.66, 1.575, .045), (.42, 1.56, .05)], 5.5 * mm, .05)
belly([(1.12, 1.70, .032), (.90, 1.59, .062), (.68, 1.475, .070), (.56, 1.42, .05)], 7 * mm, .07)
belly([(.86, 1.475, .030), (.72, 1.40, .050), (.60, 1.33, .050)], 6 * mm, .08)
belly([(1.13, 1.61, .022), (.98, 1.505, .036), (.80, 1.36, .044), (.67, 1.22, .050), (.585, 1.10, .045)], 9 * mm, .06)
belly([(1.13, 1.505, .018), (.98, 1.375, .026), (.82, 1.22, .030), (.735, 1.13, .026)], 7 * mm, .05)
belly([(.52, 1.55, .030), (.44, 1.46, .045), (.40, 1.40, .030)], 5 * mm)
# Shoulder: both sides of the blade's spine, the deltoid, the three heads of the triceps, breast
belly([(.42, 1.47, .025), (.51, 1.35, .042), (.615, 1.19, .036)], 7 * mm, .05)
belly([(.33, 1.46, .028), (.41, 1.33, .045), (.53, 1.18, .032)], 5.5 * mm, .05)
belly([(.285, 1.36, .02), (.36, 1.25, .040), (.47, 1.13, .030)], 4.5 * mm)
belly([(.255, 1.27, .035), (.30, 1.15, .070), (.375, 1.02, .040)], 10 * mm, .05)
belly([(.46, 1.14, .025), (.41, 1.07, .045), (.38, .99, .026)], 9 * mm)
belly([(.665, 1.17, .035), (.66, 1.07, .058), (.60, .99, .040)], 7 * mm, .06)
belly([(.56, 1.10, .035), (.53, 1.02, .040), (.48, .96, .025)], 7 * mm)
# Forearm: extensors in front, a deep furrow, flexors behind; then tendons round the knee and down the cannon
belly([(.485, 1.01, .030), (.475, .87, .034), (.462, .73, .017), (.458, .60, .009)], 9 * mm)
belly([(.435, .98, .014), (.432, .84, .019), (.436, .70, .010), (.440, .58, .006)], 7.5 * mm)
belly([(.385, .99, .026), (.388, .86, .029), (.405, .70, .014), (.406, .57, .009)], 9 * mm)
for s, (cx, tx) in {'f': (.448, .416), 'h': (-.648, -.680)}.items():
    y1 = .47 if s == 'f' else .50
    belly([(cx, y1, .012), (cx, .24, .012)], 3.5 * mm); belly([(tx, y1, .009), (tx + .002, .22, .010)], 5.5 * mm); belly([(tx + .017, y1 - .03, .005), (tx + .020, .23, .005)], 3 * mm)
belly([(.447, .185, .014), (.485, .105, .016)], 3 * mm); belly([(-.645, .185, .014), (-.608, .105, .016)], 3 * mm)
# Quarters: gluteals, tensor in front of them, the two hamstrings, thigh and stifle
belly([(-.26, 1.47, .06), (-.44, 1.46, .11), (-.62, 1.40, .07)], 9 * mm, .05)
belly([(-.30, 1.40, .03), (-.315, 1.26, .055), (-.335, 1.10, .035)], 8 * mm, .06)
belly([(-.44, 1.32, .05), (-.40, 1.18, .08), (-.36, 1.03, .05)], 7 * mm)
belly([(-.60, 1.40, .04), (-.555, 1.24, .085), (-.47, 1.06, .070), (-.44, .97, .035)], 11 * mm, .06)
belly([(-.725, 1.40, .025), (-.70, 1.22, .048), (-.645, 1.03, .040), (-.60, .92, .022)], 10 * mm, .05)
belly([(-.79, 1.31, .022), (-.775, 1.17, .030), (-.72, 1.02, .024)], 6 * mm)
belly([(-.325, 1.01, .036), (-.345, .955, .030)], 6 * mm)
# Gaskin and hock
belly([(-.385, .95, .026), (-.45, .82, .032), (-.55, .69, .014), (-.60, .62, .008)], 9 * mm)
belly([(-.455, .95, .020), (-.51, .82, .024), (-.60, .68, .010), (-.63, .60, .006)], 8 * mm)
belly([(-.545, .97, .032), (-.59, .84, .032), (-.665, .70, .010), (-.70, .63, .009)], 9 * mm)
# Head: round cheek, the ridge under the eye, the straps that lift lip and nostril
belly([(1.20, 1.60, .05), (1.235, 1.52, .080), (1.30, 1.46, .040)], 6 * mm)
belly([(1.335, 1.585, .008), (1.41, 1.555, .012), (1.50, 1.508, .008)], 5 * mm)
belly([(1.42, 1.61, .010), (1.51, 1.575, .013), (1.60, 1.53, .008)], 3 * mm); belly([(1.45, 1.53, .008), (1.52, 1.505, .012), (1.59, 1.455, .009)], 2.6 * mm)
belly([(1.40, 1.475, .010), (1.47, 1.445, .014), (1.55, 1.405, .010)], 3 * mm)

# Skin and fascia lie over the big muscles and soften them; below elbow and stifle, and on the face, there is little between hair and sinew
warp = [gaussian_filter(rng.standard_normal(X.shape), 26) for _ in range(2)]; warp = [w / w.std() * 2.6 for w in warp]
r, c = np.mgrid[0:H, 0:W]; height = map_coordinates(height, [r + warp[0], c + warp[1]], order=1, mode='nearest')
thin = np.clip((1.02 - Y) / .12, 0, 1); thin = np.maximum(thin, np.clip((X - 1.25) / .08, 0, 1))
height = gaussian_filter(height, 5.) * (1 - thin) * 1.15 + gaussian_filter(height, 2.) * thin * .85
# Ribs, just to be guessed at behind the elbow
ribs = np.zeros_like(height)
for i in range(9):
    x = .17 - i * .050; d, k, _ = near(path([(x + .03, 1.36), (x - .012, 1.20), (x + .012, 1.04)])); ribs += np.exp(-(d / .013) ** 2) * np.sin(np.pi * np.clip(k, .001, .999)) ** .7 * (.4 + .09 * i)
height += gaussian_filter(ribs, 2.5) * 1.0 * mm

# Veins branch like rivers: each one a wandering line that thins out
veins = np.zeros_like(height)
def vein(pts, r=.0045, twigs=0):
    p = np.array(pts, float); L = path(np.c_[p, np.zeros(len(p))], 70)[:, :2]; n = np.gradient(L, axis=0); n = np.stack([-n[:, 1], n[:, 0]], 1); n /= np.linalg.norm(n, axis=1, keepdims=True)
    w = gaussian_filter(rng.standard_normal(70), 4) * .016 * np.sin(np.linspace(0, np.pi, 70)); L = L + n * w[:, None]
    d, k, _ = near(L, .02); rr = r * (1 - .45 * k); veins[:] = np.maximum(veins, np.exp(-(d / rr) ** 2) * (1 - .5 * k) * (r / .0045))
    for _ in range(twigs):
        i = rng.integers(12, 58); a = L[i]; g = L[min(i + 6, 69)] - a; g /= np.hypot(*g); s = rng.choice([-1, 1]) * rng.uniform(.5, .95); g = np.array([g[0] * np.cos(s) - g[1] * np.sin(s), g[0] * np.sin(s) + g[1] * np.cos(s)])
        l = rng.uniform(.05, .11); vein([a, a + g * l * .5 + rng.normal(0, .005, 2), a + g * l], r * .62)
vein([(1.10, 1.535), (.92, 1.37), (.76, 1.215), (.68, 1.13)], .0055)                       # jugular
vein([(.64, 1.12), (.56, 1.02), (.50, .90), (.47, .74)], .0042, 3)                         # cephalic
vein([(.36, 1.02), (.18, .965), (-.04, .985), (-.22, 1.045)], .0050, 5)                    # spur vein
vein([(.40, 1.24), (.33, 1.12), (.30, 1.02)], .0036, 3); vein([(.56, 1.28), (.50, 1.17), (.43, 1.08)], .0036, 3)
vein([(1.47, 1.53), (1.42, 1.49), (1.35, 1.435)], .0042, 2); vein([(1.47, 1.53), (1.44, 1.575), (1.40, 1.60)], .0032, 1); vein([(1.47, 1.53), (1.54, 1.525), (1.60, 1.51)], .0032, 2)
vein([(-.36, 1.0), (-.45, .86), (-.56, .74), (-.62, .60)], .0042, 4); vein([(-.60, 1.10), (-.56, .99), (-.52, .90)], .0034, 3)
vein([(.40, .90), (.41, .75), (.42, .62)], .0032, 2); vein([(.432, .49), (.430, .22)], .0026); vein([(-.665, .52), (-.662, .23)], .0026)
veins = gaussian_filter(veins, .7)

# The muscles of a real sculpture take the place of the drawn ones wherever it shows them well; the cannons stay as drawn
carved, sure = sculpt_relief.relief(X, Y, Path(os.environ.get('RACE_WORK', '/tmp/race-work')) / 'ping-pong.glb')
sure = gaussian_filter(sure * np.clip((Y - .78) / .12, 0, 1), 3)
# The point of its hip stands out as on a lean riding horse; ours is rounder there
sure *= 1 - .6 * np.exp(-((X + .27) / .07) ** 2) * np.clip((Y - 1.1) / .1, 0, 1)
limit = .010; carved = limit * np.tanh(carved / limit)
height = height * (1 - .55 * sure) + gaussian_filter(carved, 1.) * 1.35 * sure
height += veins * 1.5 * mm

gx = np.gradient(height, axis=1) / PX; gy = -np.gradient(height, axis=0) / PX
hollow = gaussian_filter(height, 9) - height                                                # + in a furrow, - on a belly
lap = hollow / (4 * mm)
shade = np.clip(.5 - lap * .5, 0, 1)
RANGE = .5                                                                                  # slope that fills a channel, `RELIEF_SLOPE`
print('slopes', np.percentile(np.abs(np.r_[gx.ravel(), gy.ravel()]), [90, 99, 99.9]).round(3))
enc = lambda a: np.round(np.clip(a / RANGE * .5 + .5, 0, 1) * 255).astype(np.uint8)
im = np.stack([enc(gx), enc(gy), np.round(shade * 255).astype(np.uint8)], 2)
Image.fromarray(im).save(OUT / 'relief.webp', quality=92, method=6, exact=True)

# A tile of hair lying along x: thousands of overlapping short strokes. Red and green slope, blue how light the hair is.
T = 512; h = np.zeros((T, T), np.float32); lum = np.full((T, T), .5, np.float32)
cv = rng.random((9000, 6)); cv = cv[np.argsort(cv[:, 2])]
for a, b, z, l, t, w in cv:
    n = int(26 + 46 * l); u = np.arange(n); s = u / n; cx = (a * T + u).astype(int) % T; mid = b * T + (t - .5) * 13 * s + 2.2 * np.sin(s * 3 + t * 9) * (w - .5)
    r = (1.0 + .9 * w) * (1 - s ** 3 * .85); lift = (.25 + .75 * z) * np.minimum(1, s * 5) * (1 - .5 * s)
    for o in (-2, -1, 0, 1, 2):
        yy = np.floor(mid + o).astype(int); q = np.clip(1 - ((yy + .5 - mid) / r) ** 2, 0, 1); hh = lift * (.55 + .45 * np.sqrt(q)); m = (q > 0) & (hh > h[yy % T, cx] * .82)
        h[yy[m] % T, cx[m]] = hh[m]; lum[yy[m] % T, cx[m]] = (.18 + .72 * ((w * 7.3 + t * 3.1) % 1)) * (.7 + .3 * q[m])
h = gaussian_filter(h, .6, mode='wrap'); lum = gaussian_filter(lum, .5, mode='wrap'); lum = np.clip((lum - lum.mean()) / lum.std() * .19 + .5, 0, 1)
fx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; fy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / 2
fe = lambda a: np.round(np.clip(a * 1.6 * .5 + .5, 0, 1) * 255).astype(np.uint8)
Image.fromarray(np.stack([fe(fx), fe(fy), np.round(lum * 255).astype(np.uint8)], 2)).save(OUT / 'fur.webp', quality=84, method=6)
print({p.name: p.stat().st_size for p in OUT.glob('*.webp') if p.name in ('relief.webp', 'fur.webp')})

if '--preview' in sys.argv:
    s = np.clip(.5 + (-gx * .5 + gy * .8) * 1.1, 0, 1) * (.4 + .6 * shade); p = Image.fromarray((s * 255).astype(np.uint8)).convert('RGB').resize((W * 2, H * 2)); d = ImageDraw.Draw(p)
    raw = (Path(__file__).resolve().parents[2] / 'src/assets/thoroughbred.bin').read_bytes(); import json, struct
    n = struct.unpack('<I', raw[4:8])[0]; hd = json.loads(raw[8:8 + n]); m = hd['meshes']['body1']; V = np.frombuffer(raw, '<i2', m['n'] * 3, 8 + n + m['pos']).reshape(-1, 3) * hd['scale']
    for v in V: x = (v[0] - X0) / PX * 2; y = (Y0 + SY - v[1]) / PX * 2; d.point((x, y), fill=(255, 60, 40)); d.point((x + 1, y), fill=(255, 60, 40))
    p.crop((0, 60, 2048, 1536)).save(sys.argv[-1])
