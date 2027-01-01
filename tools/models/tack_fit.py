"""Fifth pass over src/assets/thoroughbred.bin: the tack is fitted to the finished horse.

Saddle cloth, girth, breast strap, hood and bridle were cut for the first body and carried by weights of their own, so at a
gallop the skin came up through them and the hems stood away. Here every piece is laid on the body as it is now: each
vertex takes the weights of the very spot of skin below it, keeps a fixed height above it, and the hems are drawn smooth.

    python3 tack_fit.py
"""
import json, struct, sys
import numpy as np, scipy.sparse as sp
from pathlib import Path
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

PATH = Path(__file__).resolve().parents[2] / 'src/assets/thoroughbred.bin'
raw = PATH.read_bytes(); size = struct.unpack('<I', raw[4:8])[0]; head = json.loads(raw[8:8 + size]); base = 8 + size; S = head['scale']
if head.get('fitted'): sys.exit('already done')
out = bytearray(raw[base:]); BONES = len(head['bones'])

def get(name):
    m = head['meshes'][name]; n = m['n']; read = lambda k, t, c: np.frombuffer(raw, t, n * c, base + m[k]).reshape(-1, c)
    return read('pos', '<i2', 3) * S, np.frombuffer(raw, '<u2', m['i'], base + m['idx']).reshape(-1, 3).astype(int), read('nor', 'i1', 4).copy(), read('ji', 'u1', 4).copy(), read('jw', 'u1', 4).copy(), read('col', 'u1', 4)

B, BF, BN, BJ, BW = get('body0')[:5]
full = np.zeros((len(B), BONES)); np.add.at(full, (np.arange(len(B))[:, None], BJ), BW / 255.); BN = BN[:, :3] / 127.
# The tongue and the inside of the mouth carry nothing
mouth = get('body0')[5][:, 1] > 0
BF = BF[~mouth[BF].any(1)]; A, AB, AC = B[BF[:, 0]], B[BF[:, 1]] - B[BF[:, 0]], B[BF[:, 2]] - B[BF[:, 0]]
near = cKDTree(A + (AB + AC) / 3)

def skin(P):
    """Nearest spot of skin: its place, its outward normal and its weights."""
    _, T = near.query(P, k=40); best = np.full(len(P), np.inf); bar = np.zeros((len(P), 3)); tri = np.zeros(len(P), int)
    for k in range(T.shape[1]):
        t = T[:, k]; a, ab, ac = A[t], AB[t], AC[t]; d = P - a
        d00, d01, d11 = (ab * ab).sum(1), (ab * ac).sum(1), (ac * ac).sum(1); d20, d21 = (d * ab).sum(1), (d * ac).sum(1)
        q = np.maximum(d00 * d11 - d01 * d01, 1e-14); v, w = (d11 * d20 - d01 * d21) / q, (d00 * d21 - d01 * d20) / q
        c = np.stack([1 - v - w, v, w], 1)
        # Outside the triangle: nearest point of its rim
        o = (c < 0).any(1)
        if o.any():
            cand = []
            for i, j in ((0, 1), (1, 2), (2, 0)):
                p, r = B[BF[t[o], i]], B[BF[t[o], j]]; e = r - p; u = np.clip(((P[o] - p) * e).sum(1) / np.maximum((e * e).sum(1), 1e-14), 0, 1)
                x = np.zeros((o.sum(), 3)); x[:, i], x[:, j] = 1 - u, u; cand.append((((p + e * u[:, None] - P[o]) ** 2).sum(1), x))
            pick = np.argmin([z[0] for z in cand], 0); c[o] = np.array([z[1] for z in cand])[pick, np.arange(o.sum())]
        at = (B[BF[t]] * c[:, :, None]).sum(1); dist = ((at - P) ** 2).sum(1); m = dist < best
        best[m], bar[m], tri[m] = dist[m], c[m], t[m]
    f = BF[tri]; n = (BN[f] * bar[:, :, None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True)
    return (B[f] * bar[:, :, None]).sum(1), n, (full[f] * bar[:, :, None]).sum(1)

def height(P):
    at, n, _ = skin(P); return ((P - at) * n).sum(1), n

def clear(P, F, floor):
    """Lifts whatever lies lower than `floor` over the skin: corners, the middles of edges and of triangles."""
    P = P.copy()
    for _ in range(14):
        low = np.zeros(len(P)); dirs = np.zeros_like(P)
        for pick in ((0,), (1,), (2,), (0, 1), (1, 2), (2, 0), (0, 1, 2)):
            h, n = height(P[F[:, pick]].mean(1)); need = np.maximum(0, floor - h)
            for i in pick: np.maximum.at(low, F[:, i], need); np.add.at(dirs, F[:, i], n * (need[:, None] + 1e-9))
        if low.max() < 2e-4: break
        dirs /= np.maximum(np.linalg.norm(dirs, axis=1, keepdims=True), 1e-12); P += dirs * low[:, None]
    return P

def weld(P):
    key = np.unique(np.round(P, 4), axis=0, return_inverse=True)[1].ravel(); return key, key.max() + 1

def hem(P, F, rounds):
    """Draws the open edges smooth, each along itself."""
    key, n = weld(P); G = key[F]; E = np.concatenate([G[:, [0, 1]], G[:, [1, 2]], G[:, [2, 0]]]); E = np.sort(E[E[:, 0] != E[:, 1]], 1)
    u, c = np.unique(E, axis=0, return_counts=True); u = u[c == 1]; M = sp.coo_matrix((np.ones(2 * len(u)), (np.r_[u[:, 0], u[:, 1]], np.r_[u[:, 1], u[:, 0]])), (n, n)).tocsr()
    Q = np.zeros((n, 3)); Q[key] = P; deg = np.asarray(M.sum(1)).ravel(); on = deg == 2
    # Corners stay corners
    i = np.where(on)[0]; nb = M[i].indices.reshape(-1, 2); a, b = Q[nb[:, 0]] - Q[i], Q[nb[:, 1]] - Q[i]
    turn = (a * b).sum(1) / np.maximum(np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1), 1e-12); i, nb = i[turn < -.35], nb[turn < -.35]
    for _ in range(rounds):
        for k in (.5, -.52): Q[i] += k * (Q[nb].mean(1) - Q[i])
    return Q[key]

def normals(P, F, old):
    key, m = weld(P); n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); N = np.zeros((m, 3))
    for k in range(3): np.add.at(N, key[F[:, k]], n)
    N = N[key] / np.maximum(np.linalg.norm(N[key], axis=1, keepdims=True), 1e-12)
    return N * np.where((N * old).sum(1, keepdims=True) < 0, -1, 1)

def write(name, P, N, W, J0, W0, touched):
    m = head['meshes'][name]; J = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, J, 1); w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    w = np.round(w * 255).astype(int); w[:, 0] += 255 - w.sum(1); J, w = np.where(touched[:, None], J, J0), np.where(touched[:, None], w, W0)
    n4 = np.frombuffer(raw, 'i1', m['n'] * 4, base + m['nor']).reshape(-1, 4).copy(); n4[:, :3] = np.round(np.where(touched[:, None], N, n4[:, :3] / 127.) * 127)
    for k, v in (('pos', np.round(P / S).astype('<i2')), ('nor', n4), ('ji', J.astype('u1')), ('jw', w.astype('u1'))): out[m[k]:m[k] + v.nbytes] = v.tobytes()

def throat(side, count):
    """The strap under the throat, from the poll down one cheek to the middle: places on the skin and their normals."""
    a = np.radians(np.linspace(66, -90, count)); D = np.stack([np.zeros(count), np.sin(a), side * np.cos(a)], 1); hit = np.zeros(count)
    t = np.linspace(0, 1, count); O = np.stack([1.216 - .05 * t * t * (3 - 2 * t), np.full(count, 1.56), np.zeros(count)], 1)
    for i, d in enumerate(D):
        h = np.cross(d, AC); det = (AB * h).sum(1); ok = np.abs(det) > 1e-12; f = np.where(ok, 1 / np.where(ok, det, 1), 0); w = O[i] - A
        u = f * (w * h).sum(1); q = np.cross(w, AB); v = f * (q * d).sum(1); t = f * (AC * q).sum(1); t = t[ok & (u > -1e-6) & (v > -1e-6) & (u + v < 1 + 1e-6) & (t > 0) & (t < .3)]
        hit[i] = t.max() if len(t) else 0
    for _ in range(3): hit[1:-1] = np.maximum(hit[1:-1], (hit[:-2] + hit[2:]) / 2)
    P = O + D * hit[:, None]; return P, D

def report(name, before, P): print(name, 'lowest %.1f mm, was %.1f mm' % (height(P)[0].min() * 1000, height(before)[0].min() * 1000))

for name, floor, rounds in (('cloth', .009, 12), ('hood', .0055, 30)):
    P, F, n, J, W, _ = get(name); Q = clear(hem(P, F, rounds), F, floor); w = skin(Q)[2]
    report(name, P, Q); write(name, Q, normals(Q, F, n[:, :3] / 127.), w, J, W, np.ones(len(P), bool))

P, F, n, J, W, col = get('leather'); key, count = weld(P); G = key[F]; part = col[:, 0]
label = connected_components(sp.coo_matrix((np.ones(2 * len(G)), (np.r_[G[:, 0], G[:, 1]], np.r_[G[:, 1], G[:, 2]])), (count, count)))[1][key]
Q, w, N, touched = P.copy(), np.zeros((len(P), BONES)), n[:, :3] / 127., np.zeros(len(P), bool)
for c in range(label.max() + 1):
    on = label == c; lo, hi = P[on].min(0), P[on].max(0)
    if on.sum() < 8: continue
    f = F[on[F].all(1)]; renum = np.cumsum(on) - 1; f = renum[f]; p = P[on].copy(); kind = part[on][0]
    girth = kind == 1; strap = kind == 2; saddle = kind == 0 and lo[0] < 0; bridle = kind == 0 and lo[0] > 1.1; metal = kind == 3 and lo[0] > 1.2
    if not (girth or strap or saddle or bridle or metal): continue
    if strap:
        # One straight line from the breast back and down, well below the rider's boot, until it disappears under the girth
        q = np.linspace(lo[0], hi[0], 12); mid = np.array([p[np.argsort(abs(p[:, 0] - v))[:8], 1].mean() for v in q]); mid = np.interp(p[:, 0], q, mid)
        k = np.clip((.60 - p[:, 0]) / (.60 - lo[0]), 0, 1); p[:, 1] += np.interp(p[:, 0], [lo[0], .768], [.985, 1.105]) - mid; p[:, 0] -= k * (lo[0] - .125)
        at, up, _ = skin(p); p = at + up * (.0065 + .0015 * (np.arange(len(p)) % 2))[:, None] * 1.0
    if bridle and on.sum() == 64 and lo[0] > 1.19 and hi[0] < 1.30:
        mid, up = throat(np.sign(p[0, 2]), 16); rail = np.array([(-.005, .005), (-.005, .012), (.005, .012), (.005, .005)])
        p = (mid[None] + up[None] * rail[:, None, 1:] + np.array([1., 0, 0]) * rail[:, None, :1]).reshape(-1, 3); ww = skin(np.tile(mid, (4, 1)))[2]
        Q[on], w[on], touched[on] = p, ww, True; N[on] = normals(p, f, np.tile(up, (4, 1))); continue
    if metal:
        # Buckles and rings are stiff: the whole piece sits on the head, clear of the lips
        h, up = height(p); d = up.mean(0); d /= np.linalg.norm(d); p += d * max(0, (.012 if lo[0] > 1.52 else .009) - h.min()); ww = skin(p.mean(0, keepdims=True))[2].repeat(len(p), 0)
    else:
        p = clear(p, f, .015 if girth else .0065 if strap else .020 if saddle else .006); ww = skin(p)[2]
    Q[on], w[on], touched[on] = p, ww, True
    if not metal: N[on] = normals(p, f, N[on])
report('leather', P[touched], Q[touched]); write('leather', Q, N, w, J, W, touched)
head['fitted'] = 1
text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
PATH.write_bytes(b'HRS1' + struct.pack('<I', len(text)) + text + bytes(out))
