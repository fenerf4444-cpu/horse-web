"""Sixth pass over src/assets/thoroughbred.bin: the rider and the irons.

A flat-race jockey is a small, lean person of some fifty kilos: arms, trunk and thighs are drawn in around their own bones,
jacket and breeches by the same amount, so neither comes through the other. The irons are made as wide and as deep as the
boot needs, with the tread under the sole instead of through it.

    python3 rider_fit.py
"""
import json, struct, sys
import numpy as np, scipy.sparse as sp
from pathlib import Path
from scipy.sparse.csgraph import connected_components

PATH = Path(__file__).resolve().parents[2] / 'src/assets/thoroughbred.bin'
raw = PATH.read_bytes(); size = struct.unpack('<I', raw[4:8])[0]; head = json.loads(raw[8:8 + size]); base = 8 + size; S = head['scale']
if head.get('rider'): sys.exit('already done')
out = bytearray(raw[base:]); IX = {b['n']: i for i, b in enumerate(head['bones'])}; AT = [np.array(b['h']) for b in head['bones']]

def read(name, k, t, c):
    m = head['meshes'][name]; return np.frombuffer(raw, t, m['n'] * c, base + m[k]).reshape(-1, c)

def put(name, P):
    m = head['meshes'][name]; v = np.round(P / S).astype('<i2'); out[m['pos']:m['pos'] + v.nbytes] = v.tobytes()

def ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def drawn_in(P, a, b, start, end, full):
    """Moves points towards the line a-b: by `start` of their distance at a, `end` from `full` of the way on."""
    d = b - a; t = ((P - a) @ d) / (d @ d); foot = a + np.clip(t, 0, 1)[:, None] * d; k = start + (end - start) * ease(0, full, t)
    off = P - foot; off -= np.outer((off @ d) / (d @ d), d); return -off * (1 - k)[:, None]

for name in ('jockey0', 'jockey1', 'jockey2'):
    P = read(name, 'pos', '<i2', 3) * S; J, W = read(name, 'ji', 'u1', 4), read(name, 'jw', 'u1', 4) / 255.; kind = read(name, 'col', 'u1', 4)[:, 1]
    full = np.zeros((len(P), len(AT))); np.add.at(full, (np.arange(len(P))[:, None], J), W); D = np.zeros_like(P)
    for side in 'LR':
        ua, fa, ha, th, sh = (IX[k + side] for k in ('jua', 'jfa', 'jha', 'jth', 'jsh'))
        D += full[:, [ua]] * drawn_in(P, AT[ua], AT[fa], .90, .78, .45)
        D += full[:, [fa]] * drawn_in(P, AT[fa], AT[ha], .78, .86, .9)
        D += full[:, [th]] * drawn_in(P, AT[th], AT[sh], .97, .90, .5)
    # The trunk: flatter from back to belly, a little narrower, the waist most of all. Its middle is that of the jacket, not the spine
    trunk = full[:, [IX['jpel'], IX['jsp'], IX['jch']]].sum(1); ax = np.array([.816, .578, 0]); ax /= np.linalg.norm(ax); up = np.array([-ax[1], ax[0], 0]); s = P @ ax
    body = (trunk > .6) & (kind < 3); bins = np.linspace(s[body].min(), s[body].max(), 14); mid = [(np.percentile((P @ up)[body & (abs(s - q) < .04)], [3, 97])).mean() for q in bins]
    for _ in range(2): mid = np.convolve(np.pad(mid, 1, 'edge'), [.25, .5, .25], 'valid')
    h = P @ up - np.interp(s, bins, mid); waist = np.exp(-((s - 1.19) / .10) ** 2); on = trunk * (kind < 3)
    D += (-h * (.07 + .07 * waist) * on)[:, None] * up; D[:, 2] -= P[:, 2] * (.05 + .05 * waist) * on
    put(name, P + D); print(name, 'moved at most %.0f mm' % (np.linalg.norm(D, axis=1).max() * 1000))

P = read('leather', 'pos', '<i2', 3) * S; m = head['meshes']['leather']; F = np.frombuffer(raw, '<u2', m['i'], base + m['idx']).reshape(-1, 3).astype(int)
key = np.unique(np.round(P, 4), axis=0, return_inverse=True)[1].ravel(); G = key[F]; n = key.max() + 1
label = connected_components(sp.coo_matrix((np.ones(2 * len(G)), (np.r_[G[:, 0], G[:, 1]], np.r_[G[:, 1], G[:, 2]])), (n, n)))[1][key]; Q = P.copy()
J, W = read('leather', 'ji', 'u1', 4), read('leather', 'jw', 'u1', 4); foot = ((J == IX['jftL']) | (J == IX['jftR'])) & (W > 128)
for c in np.unique(label):
    on = label == c
    if not foot[on].any(1).all(): continue
    p = P[on]; side = np.sign(p[:, 2].mean()); z = np.abs(p[:, 2])
    if p[:, 1].max() > 1.2: p = np.stack([p[:, 0], 1.262 - (1.259 - p[:, 1]) * 1.38, side * (.272 + (z - .270) * 1.10)], 1)
    else: p = np.stack([.186 + (p[:, 0] - .190) * 2.0, p[:, 1] - .047, side * (.272 + (z - .270) * 1.16)], 1)
    Q[on] = p; print('iron', on.sum(), p.min(0).round(3), p.max(0).round(3))
put('leather', Q)
head['rider'] = 1; text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
PATH.write_bytes(b'HRS1' + struct.pack('<I', len(text)) + text + bytes(out))
