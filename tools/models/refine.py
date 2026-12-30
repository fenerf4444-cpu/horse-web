"""Second pass over the finished model file: a bridle that runs behind the eye instead of over it, a throat lash,
buckles, and lids round the horse's eyes. Reads and writes src/assets/thoroughbred.bin; running it twice changes nothing.
    python3 tools/models/refine.py"""
import json, struct, sys
from pathlib import Path
import numpy as np

PATH = Path(__file__).resolve().parents[2] / 'src/assets/thoroughbred.bin'
raw = PATH.read_bytes()
size = struct.unpack('<I', raw[4:8])[0]
head = json.loads(raw[8:8 + size]); base = 8 + size; S = head['scale']
if head.get('refined'): sys.exit('already refined')
FIELDS = {'pos': ('<i2', 3), 'nor': ('i1', 4), 'ji': ('u1', 4), 'jw': ('u1', 4), 'col': ('u1', 4), 'uv': ('<u2', 2)}

def read(name):
    m = head['meshes'][name]
    out = {k: np.frombuffer(raw, t, m['n'] * w, base + m[k]).reshape(-1, w).copy() for k, (t, w) in FIELDS.items() if k in m}
    out['idx'] = np.frombuffer(raw, '<u2', m['i'], base + m['idx']).reshape(-1, 3).copy()
    return out

body, lea = read('body0'), read('leather')
BV = body['pos'] * S
T = BV[body['idx']]

def cast(o, d, far=.4):
    """Where a ray from inside the horse leaves its skin for the last time."""
    e1, e2 = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    p = np.cross(d, e2); det = (e1 * p).sum(1); ok = np.abs(det) > 1e-12; inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
    s = o - T[:, 0]; u = (s * p).sum(1) * inv; q = np.cross(s, e1); v = (q * d).sum(1) * inv; t = (e2 * q).sum(1) * inv
    hit = ok & (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > 0) & (t < far)
    return t[hit].max() if hit.any() else None

new = {k: [] for k in ('V', 'F', 'C', 'J', 'W')}; count = 0
def add(P, part, skin=None, flip=False):
    """A grid of points; without `skin` every point goes with the hide under it."""
    global count
    a, b = P.shape[:2]; V = P.reshape(-1, 3)
    i = np.arange(a * b).reshape(a, b); q = [i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel()]
    F = np.concatenate([np.stack([q[0], q[1], q[2]], 1), np.stack([q[0], q[2], q[3]], 1)])
    if flip: F = F[:, ::-1]
    near = np.array([((BV - v) ** 2).sum(1).argmin() for v in V])
    J, W = body['ji'][near], body['jw'][near]
    if skin is not None: J = np.tile([skin, 0, 0, 0], (a * b, 1)); W = np.tile([255, 0, 0, 0], (a * b, 1))
    new['V'].append(V); new['F'].append(F + len(lea['pos']) + count); new['C'].append(np.tile([part, 0, 0, 0], (a * b, 1))); new['J'].append(J); new['W'].append(W); count += a * b

def smooth(pts, n):
    """Catmull-Rom through the corner points of a strap."""
    p = np.array(pts, float); p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
    for t in np.linspace(0, len(pts) - 1, n):
        i = min(int(t), len(pts) - 2); f = t - i; a, b, c, d = p[i:i + 4]
        out.append(b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))))
    return np.array(out)

def strap(pts, s, wide, n=20, part=0):
    """A leather strap laid on the side of the head: flat edges, a slightly raised middle."""
    L = smooth(pts, n); d = np.gradient(L, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); side = np.stack([-d[:, 1], d[:, 0]], 1); rows = []
    z = []
    for q in L:
        t = cast(np.array([q[0], q[1], 0.]), np.array([0, 0, float(s)])); z.append(t if t else (z[-1] if z else .07))
    z = np.convolve(np.pad(z, 1, mode='edge'), [.25, .5, .25], 'valid')
    for w, up in ((-1, .0028), (-.6, .0062), (.6, .0062), (1, .0028)):
        rows.append([[*(q + n_ * w * wide), s * (h + up)] for q, n_, h in zip(L, side, z)])
    add(np.array(rows), part, flip=s < 0)

for s in (1, -1):
    strap([(1.222, 1.762), (1.262, 1.695), (1.312, 1.612), (1.392, 1.520), (1.475, 1.455), (1.556, 1.408)], s, .0075)
    strap([(1.222, 1.762), (1.205, 1.68), (1.205, 1.59), (1.238, 1.50), (1.285, 1.452)], s, .0055, 16)      # throat lash
    # Buckles on cheekpiece and noseband
    for x, y in ((1.335, 1.583), (1.500, 1.440)):
        t = cast(np.array([x, y, 0.]), np.array([0, 0, float(s)])); u = np.array([.66, -.75]); n_ = np.array([.75, .66]); a = np.linspace(0, 2 * np.pi, 5) + np.pi / 4
        add(np.array([[[*(np.array([x, y]) + u * r * 1.25 * np.cos(k) + n_ * r * np.sin(k)), s * (t + .0085)] for k in a] for r in (.0085, .0125)]), 3, flip=s > 0)
    # Lids: a heavy upper one, a thin lower one, the opening almond-shaped and a little lower at the front
    eye = lea['pos'][(lea['col'][:, 0] == 4) & (np.sign(lea['pos'][:, 2]) == s)] * S
    c = (eye.min(0) + eye.max(0)) / 2; r = (eye[:, 2].max() - eye[:, 2].min()) / 2
    lon = np.radians(np.linspace(-88, 88, 15))
    def ball(lat, R): return np.stack([c[0] + r * R * 1.16 * np.cos(lat) * np.sin(lon), c[1] + r * R * np.sin(lat) - .06 * r * np.sin(lon), c[2] + s * r * R * np.cos(lat) * np.cos(lon)], -1)
    top = np.radians(-10 + 42 * np.cos(lon) + 5 * np.sin(lon)); low = np.radians(-9 - 32 * np.cos(lon))
    add(np.array([ball(top + np.radians(g) * np.cos(lon), R) for g, R in ((3, 1.02), (0, 1.09), (10, 1.17), (26, 1.20), (34, 1.13), (60, 1.10))]), 5, 6, flip=s > 0)
    add(np.array([ball(low - np.radians(g) * np.cos(lon), R) for g, R in ((-3, 1.02), (0, 1.08), (10, 1.13), (30, 1.06))]), 5, 6, flip=s < 0)
    # Lashes along the upper lid
    add(np.array([ball(top - np.radians(g), R) for g, R in ((0, 1.08), (9, 1.42))]), 6, 6)

# The old cheekpieces go, the browband ends where it meets the new ones
V0 = lea['pos'] * S; F0 = lea['idx']; keep = np.ones(len(F0), bool)
for a, b in ((629, 656), (800, 827)): keep &= ~((F0[:, 0] >= a) & (F0[:, 0] <= b))
band = (F0[:, 0] >= 579) & (F0[:, 0] <= 628); keep &= ~(band & (V0[F0].mean(1)[:, 1] < 1.675))

V = np.concatenate(new['V']); F = np.concatenate([F0[keep], *new['F']])
N = np.zeros((len(V0) + len(V), 3)); A = np.concatenate([V0, V]); f = np.cross(A[F[:, 1]] - A[F[:, 0]], A[F[:, 2]] - A[F[:, 0]])
for k in range(3): np.add.at(N, F[:, k], f)
N = N[len(V0):]; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
out = {'pos': np.concatenate([lea['pos'], np.round(V / S).astype('<i2')]), 'nor': np.concatenate([lea['nor'], np.c_[np.round(N * 127), np.zeros(len(N))].astype('i1')]),
       'ji': np.concatenate([lea['ji'], np.concatenate(new['J']).astype('u1')]), 'jw': np.concatenate([lea['jw'], np.concatenate(new['W']).astype('u1')]),
       'col': np.concatenate([lea['col'], np.concatenate(new['C']).astype('u1')]), 'idx': F.astype('<u2')}
if 'uv' in lea: out['uv'] = np.concatenate([lea['uv'], np.zeros((len(V), 2), '<u2')])

m = head['meshes']['leather']; data = bytearray(raw[base:])
for k, a in out.items():
    data += bytes(-len(data) % 4); m[k] = len(data); data += a.tobytes()
m['n'], m['i'] = len(out['pos']), out['idx'].size
head['refined'] = 1
text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
PATH.write_bytes(b'HRS1' + struct.pack('<I', len(text)) + text + bytes(data))
print('leather', len(V0), '->', m['n'], 'vertices;', len(raw), '->', PATH.stat().st_size, 'bytes')
