"""Third pass over the finished model file: the neck and the topline of a fit racehorse. The neck becomes a wedge that
grows out of withers and breast instead of a pipe set on the chest, the crest arches, the withers sit over the shoulder
and the back runs into the loins without a dent. Everything strapped to or growing on the horse moves with it.
Reads and writes src/assets/thoroughbred.bin; running it twice changes nothing.
    python3 tools/models/sculpt.py"""
import json, struct, sys
from pathlib import Path
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from scipy.interpolate import PchipInterpolator as Curve

PATH = Path(__file__).resolve().parents[2] / 'src/assets/thoroughbred.bin'
raw = PATH.read_bytes()
size = struct.unpack('<I', raw[4:8])[0]
head = json.loads(raw[8:8 + size]); base = 8 + size; S = head['scale']
if head.get('sculpted'): sys.exit('already sculpted')

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def curve(*pts):
    p = np.array(pts, float); f = Curve(p[:, 0], p[:, 1]); return lambda x: f(np.clip(x, p[0, 0], p[-1, 0]))

# How far the topline rises, by x (metres, bind pose)
TOP = curve((-.75, 0), (-.5, 0), (-.38, .008), (-.26, .034), (-.14, .057), (-.03, .056), (.1, .034), (.22, .016), (.34, .014), (.44, .004),
            (.55, -.020), (.66, -.016), (.78, .008), (.92, .021), (1.03, .017), (1.13, .003), (1.17, 0))
# Neck frame: from the root of the neck to the poll
A, B = np.array([.50, 1.33]), np.array([1.165, 1.70])
L = np.linalg.norm(B - A); U = (B - A) / L; N = np.array([-U[1], U[0]])
# How far the underline drops away from the axis, by the share of the neck's length
LOW = curve((-.12, 0), (0, .012), (.1, .040), (.2, .064), (.3, .062), (.4, .049), (.5, .036), (.6, .024), (.7, .012), (.79, 0))
# Width: full where the neck leaves the shoulder, lean behind the jaw
WIDE = curve((-.05, 1), (.08, 1.03), (.22, 1.10), (.35, 1.13), (.5, 1.05), (.65, .98), (.8, 1))

def field(P):
    x, y, z = P.T; Q = P.copy()
    Q[:, 1] += TOP(x) * ss(1.30, 1.56, y - .40 * np.clip(x - .62, 0, .5))
    q = P[:, :2] - A; t = q @ U / L; v = q @ N
    # Only the neck: neither the upper arm below it nor the jaw in front of it
    d = LOW(t) * ss(.06, -.20, v) * ss(.93, 1.10, y)
    Q[:, 0] -= N[0] * d; Q[:, 1] -= N[1] * d
    m = ss(-.42, -.20, v) * ss(.24, .10, v)
    Q[:, 2] = z * (1 + (WIDE(t) - 1) * m)
    # The point of the breast is a rounded edge, not a ball
    b = np.exp(-((x - .70) / .09) ** 2 - ((y - 1.06) / .10) ** 2); Q[:, 0] -= .016 * b
    return Q

def bend(P, n):
    """Normals of a surface carried by the field: the inverse transpose of its slope."""
    e = 1e-3; J = np.stack([(field(P + np.eye(3)[k] * e) - field(P - np.eye(3)[k] * e)) / (2 * e) for k in range(3)], 2)
    o = np.linalg.solve(np.transpose(J, (0, 2, 1)), n[..., None])[..., 0]
    return o / np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-9)

def even_out(P, F, ji, jw):
    """Hangs the skin of the quarters between what stays with the trunk and what goes with the leg, like a stretched
    membrane: a hind leg at full reach then pulls the whole flank instead of folding it at the hip."""
    n = len(P); W = np.zeros((n, 64))
    for k in range(4): np.add.at(W, (np.arange(n), ji[:, k]), jw[:, k] / 255.)
    key = np.unique(np.round(P, 4), axis=0, return_inverse=True)[1].ravel(); m = key.max() + 1; c = np.bincount(key)[:, None]
    G = np.zeros((m, 64)); np.add.at(G, key, W); G /= c; Q = np.zeros((m, 3)); np.add.at(Q, key, P); Q /= c
    E = key[np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])]; w = 1 / np.maximum(np.linalg.norm(Q[E[:, 0]] - Q[E[:, 1]], axis=1), 1e-3)
    A = sp.coo_matrix((np.r_[w, w], (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (m, m)).tocsr(); L = sp.diags(np.asarray(A.sum(1)).ravel()) - A
    x, y, z = Q.T; free = (x < .16) & (y > .90) & (y < 1.47)
    # A little of the old weights is kept so that the stifle still belongs to its leg
    keep = 6. * np.exp(-((x + .34) / .07) ** 2 - ((y - .98) / .07) ** 2)
    M = (L + sp.diags(keep))[free]; rhs = -(L[free][:, ~free] @ G[~free]) + keep[free, None] * G[free]
    G[free] = np.maximum(spsolve(M[:, free].tocsc(), rhs), 0)
    W = G[key]; o = np.argsort(-W, 1)[:, :4]; q = np.take_along_axis(W, o, 1); q = np.round(q / q.sum(1, keepdims=True) * 255).astype(int); q[:, 0] += 255 - q.sum(1)
    return o.astype('u1'), q.astype('u1')

def reach(T, o, d):
    """Where a ray from inside the horse leaves its skin for the last time."""
    e1, e2 = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]; p = np.cross(d, e2); det = (e1 * p).sum(1); inv = np.where(np.abs(det) > 1e-12, 1 / np.where(det == 0, 1, det), 0)
    s = o - T[:, 0]; u = (s * p).sum(1) * inv; q = np.cross(s, e1); v = (q * d).sum(1) * inv; t = (e2 * q).sum(1) * inv
    hit = (inv != 0) & (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > 0); return t[hit].max() if hit.any() else None

out = bytearray(raw[base:])
for name in ('body0', 'body1', 'body2', 'hair', 'hood', 'leather', 'cloth'):
    m = head['meshes'][name]
    P = np.frombuffer(raw, '<i2', m['n'] * 3, base + m['pos']).reshape(-1, 3) * S
    n = np.frombuffer(raw, 'i1', m['n'] * 4, base + m['nor']).reshape(-1, 4)
    Q = field(P); q = n.copy(); q[:, :3] = np.round(bend(P, n[:, :3] / 127.) * 127)
    if name.startswith('body'):
        F = np.frombuffer(raw, '<u2', m['i'], base + m['idx']).reshape(-1, 3).astype(int)
        skin = [np.frombuffer(raw, 'u1', m['n'] * 4, base + m[k]).reshape(-1, 4) for k in ('ji', 'jw')]
        J, G = even_out(P, F, *skin)
        for k, a in (('ji', J), ('jw', G)): out[m[k]:m[k] + m['n'] * 4] = a.tobytes()
        if name == 'body0': hide, tree, pull = Q[F], cKDTree(P), (J, G)
    if name == 'cloth':
        i = tree.query(P)[1]
        for k, a in zip(('ji', 'jw'), pull): out[m[k]:m[k] + m['n'] * 4] = a[i].tobytes()
    if name == 'leather':
        # The breast girth lies on the new skin
        part = np.frombuffer(raw, 'u1', m['n'] * 4, base + m['col']).reshape(-1, 4)[:, 0]; near = hide[(hide[:, :, 1].max(1) > 1.0) & (hide[:, :, 1].min(1) < 1.35) & (hide[:, :, 0].max(1) > .2)]
        for i in np.where(part == 2)[0]:
            o = np.array([.36, Q[i, 1], 0]); d = Q[i] - o; d /= np.linalg.norm(d); t = reach(near, o, d)
            if t: Q[i] = o + d * (t + .008)
    out[m['pos']:m['pos'] + m['n'] * 6] = np.round(Q / S).astype('<i2').tobytes()
    out[m['nor']:m['nor'] + m['n'] * 4] = q.astype('i1').tobytes()
    print(name, 'moved up to %.1f cm' % (np.linalg.norm(Q - P, axis=1).max() * 100))
head['sculpted'] = 1
text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
PATH.write_bytes(b'HRS1' + struct.pack('<I', len(text)) + text + bytes(out))
