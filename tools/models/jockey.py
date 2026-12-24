"""Jockey: a real body (see rider_pose.py) dressed in silks, breeches, boots, gloves and a helmet.

The clothes are cut from the signed distance field of the posed body, so they sit on real anatomy.
Part ids: 0 silk torso, 1 sleeve, 2 breeches, 3 boot, 4 skin, 5 helmet, 6 peak / straps / soles, 7 goggle lens, 8 glove, 9 eye, 10 white collar and cuffs, 11 teeth
"""
import os
import cv2
import fast_simplification as fs
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

from horse_sdf import Grid, smax, smin
from human import DATA
from jskel import JH, JI, JN
from paths import WORK
from rider_pose import MORPH, pose, spin

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
h, rest, posed, moves, ok = pose()
Q, QUV = h.body_quads()
used = np.unique(Q)

# ------------------------------------------------------------------ skin weights for the 17 jockey bones
def bone_groups():
    W = np.zeros((len(h.W), len(JN)))
    for i, b in enumerate(h.bones):
        w = (h.W * (h.J == i)).sum(1)
        S = b[-1] if b[-2:-1] == '.' else ''
        n = b.split('.')[0]
        if n in ('root', 'pelvis', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'breast'):
            k = 'torso'
        elif n.startswith('neck'):
            k = 'jnk'
        elif n in ('clavicle', 'shoulder01'):
            k = 'jch'
        elif n.startswith('upperarm'):
            k = 'jua' + S
        elif n.startswith('lowerarm'):
            k = 'jfa' + S
        elif n.startswith(('wrist', 'metacarpal', 'finger')):
            k = 'jha' + S
        elif n.startswith('upperleg'):
            k = 'jth' + S
        elif n.startswith('lowerleg'):
            k = 'jsh' + S
        elif n.startswith(('foot', 'toe')):
            k = 'jft' + S
        else:
            k = 'jhd'
        if k == 'torso':
            x = posed[: len(w), 0] + (posed[: len(w), 1] - 1.9) * 0.35
            a, b2 = ss(0.02, 0.16, x), ss(0.155, 0.315, x)
            W[:, JI['jpel']] += w * (1 - a)
            W[:, JI['jsp']] += w * a * (1 - b2)
            W[:, JI['jch']] += w * a * b2
        else:
            W[:, JI[k]] += w
    return W


W0 = bone_groups()
for _ in range(3):  # cloth bridges the joints a little more softly than skin
    acc, cnt = np.zeros_like(W0), np.zeros(len(W0))
    for a, b in ((0, 1), (1, 2), (2, 3), (3, 0)):
        for i, j in ((Q[:, a], Q[:, b]), (Q[:, b], Q[:, a])):
            np.add.at(acc, i, W0[j])
            np.add.at(cnt, i, 1)
    W0[used] = 0.5 * W0[used] + 0.5 * acc[used] / cnt[used, None]


# ------------------------------------------------------------------ dense surface samples
def subdivide(V, F, *attrs):
    e = {}
    E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 3]], F[:, [3, 0]]]), 1)
    E, inv = np.unique(E, axis=0, return_inverse=True)
    inv = inv.ravel().reshape(4, -1) + len(V)
    c = np.arange(len(F)) + len(V) + len(E)
    grow = lambda A: np.concatenate([A, A[E].mean(1), A[F].mean(1)])
    F2 = np.concatenate([np.stack([F[:, k], inv[k], c, inv[(k + 3) % 4]], 1) for k in range(4)])
    return (grow(V), F2) + tuple(grow(a) for a in attrs)


def normals(V, F):
    n = np.zeros_like(V)
    fn = np.cross(V[F[:, 2]] - V[F[:, 0]], V[F[:, 3]] - V[F[:, 1]])
    for k in range(4):
        np.add.at(n, F[:, k], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


mp = np.full(len(posed), -1)
mp[used] = np.arange(len(used))
BV, BF, BW = posed[used], mp[Q], W0[used]
label = np.argmax(BW, 1)


def along(a, b):
    a, b = JH[JI[a]], JH[JI[b]]
    return lambda p: (p - a) @ (b - a) / ((b - a) @ (b - a))


# How far past a hem each point is, in metres (negative = covered)
def hem(kind):
    c = np.full(len(BV), 0.2)
    name = np.array(JN)[label]
    for S in 'LR':
        fa, sh = along('jfa' + S, 'jha' + S)(BV), along('jsh' + S, 'jft' + S)(BV)
        LA, LS = np.linalg.norm(JH[JI['jha' + S]] - JH[JI['jfa' + S]]), np.linalg.norm(JH[JI['jft' + S]] - JH[JI['jsh' + S]])
        if kind == 'silk':
            c[name == 'jua' + S] = -0.2
            m = name == 'jfa' + S
            c[m] = ((fa - 0.93) * LA)[m]
        if kind == 'glove':
            m = name == 'jfa' + S
            c[m] = ((0.84 - fa) * LA)[m]
            c[name == 'jha' + S] = -0.2
        if kind == 'breeches':
            c[name == 'jth' + S] = -0.2
            m = name == 'jsh' + S
            c[m] = ((sh - 0.36) * LS)[m]
        if kind == 'boot':
            m = name == 'jsh' + S
            c[m] = ((0.27 - sh) * LS)[m]
            c[name == 'jft' + S] = -0.2
    tor = np.isin(name, ('jpel', 'jsp', 'jch'))
    d = JH[JI['jch']] - JH[JI['jpel']]
    s = (BV - JH[JI['jpel']]) @ d / np.linalg.norm(d)
    if kind == 'silk':
        c[tor] = (0.020 - s)[tor]
        neck = np.linalg.norm(BV - (JH[JI['jnk']] + [0.05, 0.03, 0]), axis=1)
        c[tor] = np.maximum(c, 0.050 - neck)[tor]
        m = name == 'jnk'
        c[m] = np.maximum(0.004, 0.050 - neck)[m]
        for S in 'LR':
            m = name == 'jth' + S
            c[m] = np.maximum(0.020 - s, along('jth' + S, 'jsh' + S)(BV) * 0.43 - 0.055)[m]
    if kind == 'breeches':
        c[tor] = (s - 0.068)[tor]
    return c


KIND = ('silk', 'glove', 'breeches', 'boot', 'arm', 'stock')
arm = BW[:, [JI[b + S] for b in ('jua', 'jfa', 'jha') for S in 'LR']].sum(1)
nk = along('jnk', 'jhd')(BV) * np.linalg.norm(JH[JI['jhd']] - JH[JI['jnk']])
stock = np.where(np.isin(np.array(JN)[label], ('jnk', 'jhd', 'jch')) & (np.abs(BV[:, 2]) < 0.10), np.abs(nk - 0.018) - 0.020, 0.2)
V, F, HE, WW = BV, BF, np.stack([hem(k) for k in KIND[:4]] + [(0.5 - arm) * 0.12, stock], 1), BW
for _ in range(2):
    V, F, HE, WW = subdivide(V, F, HE, WW)
VN = normals(V, F)
tree = cKDTree(V)
LO, HI = [-0.22, 1.06, -0.42], [0.92, 2.25, 0.42]


def field(kind, lo, hi, step, blur):
    """Signed distance to the skin and to the hem of one garment."""
    g = Grid(lo, hi, step)
    P = np.stack(np.meshgrid(*g.ax, indexing='ij'), -1).reshape(-1, 3)
    d, i = tree.query(P, k=3, distance_upper_bound=0.07, workers=4)
    near = np.isfinite(d[:, 0])
    i = np.where(np.isfinite(d), i, i[:, :1])
    sd = np.full(len(P), 0.07, np.float32)
    he = np.full(len(P), 0.2, np.float32)
    q = i[near]
    s = np.einsum('nkj,nkj->nk', P[near][:, None] - V[q], VN[q]).mean(1)
    sd[near] = np.where(np.abs(s) < 0.004, s, np.sign(s) * d[near, 0])
    he[near] = HE[q[:, 0], KIND.index(kind)]
    g.D = gaussian_filter(sd.reshape(g.n), blur / step)
    return g, gaussian_filter(he.reshape(g.n), 2.2 if kind == 'silk' else 0.7)


def side(S):
    return -1 if S == 'L' else 1


parts = {}
P_ = lambda n: JH[JI[n]]
# ---- silks: loose over the vest, a little air at the back
g, he = field('silk', LO, HI, 0.0055, 0.008)
X, Y, Z = np.meshgrid(*g.ax, indexing='ij')
chest = ss(0.05, 0.2, X) * (1 - ss(0.10, 0.17, np.abs(Z)))
armw = gaussian_filter((np.abs(Z) > 0.17).astype(np.float32), 3)
tuck = ss(0.0, 0.055, -he)
rng = np.random.default_rng(4)


def folds(sig):
    n = gaussian_filter(rng.normal(size=g.n).astype(np.float32), sig)
    n = n / n.std()
    return np.abs(n) - 0.8  # sharp valleys, soft ridges like creased satin


crease = (1 - armw) * folds((7, 3.4, 2.6)) + armw * folds((2.4, 2.4, 5))
loose = 0.0035 + 0.003 * armw + tuck * (0.006 + 0.010 * chest + 0.0021 * crease)
body = Grid(LO, HI, 0.0055)
body.D = g.D - loose
body.ell([0.13, 1.905, 0], [0.13, 0.058, 0.105], 24, 0.05, sides=(1,))
silk = smax(body.D, he, 0.006)
_, seam = field('arm', LO, HI, 0.0055, 0.008)
for pid, cut in ((0, -seam - 0.004), (1, seam)):
    q = Grid(LO, HI, 0.0055)
    q.D = np.maximum(silk + (0.0015 if pid else 0), cut)
    parts[pid] = q
# elastic cuffs and the white stock
g, he = field('silk', [0.4, 1.5, -0.2], [0.85, 1.8, 0.2], 0.004, 0.004)
q = Grid([0.4, 1.5, -0.2], [0.85, 1.8, 0.2], 0.004)
q.D = np.maximum(g.D - 0.0065, np.abs(he - 0.006) - 0.008)
cuffs = q
g, he = field('stock', [0.4, 1.88, -0.12], [0.70, 2.12, 0.12], 0.004, 0.006)
q = Grid([0.4, 1.88, -0.12], [0.70, 2.12, 0.12], 0.004)
q.D = smax(g.D - 0.0065, he, 0.004)
collar = q
# ---- breeches, boots, gloves
g, he = field('breeches', LO, [0.6, 2.1, 0.42], 0.0055, 0.006)
q = Grid(LO, [0.6, 2.1, 0.42], 0.0055)
q.D = smax(g.D - 0.006, he, 0.005)
parts[2] = q
BLO, BHI = [-0.05, 1.05, -0.40], [0.50, 1.62, 0.40]
g, he = field('boot', BLO, BHI, 0.0045, 0.010)
q = Grid(BLO, BHI, 0.0045)
q.D = smax(g.D - 0.0085, he, 0.004)
sole = Grid(BLO, BHI, 0.0045)
sole.D[:] = 9
for S in 'LR':
    m = moves['foot.' + S]
    foot = lambda p: m(np.array(p, float) * [1, 1, 1])
    a = np.array(m.a)
    f0, f1 = P_('jft' + S), m.M[:, 0]
    down = -m.M[:, 1]
    heel, ball, toe = f0 + down * 0.050 - f1 * 0.030, f0 + down * 0.058 + f1 * 0.095, f0 + down * 0.050 + f1 * 0.150
    q.cone(f0 + down * 0.012 - f1 * 0.012, heel + f1 * 0.012, 0.040, 0.031, 0.02, sides=(1,))
    q.cone(f0 + down * 0.020 + f1 * 0.04, ball - down * 0.012, 0.036, 0.034, 0.02, sides=(1,))
    q.cone(ball - down * 0.012, toe - down * 0.008, 0.034, 0.026, 0.02, sides=(1,))
    sole.cone(heel + down * 0.022, heel + down * 0.030, 0.027, 0.027, 0.004, sides=(1,))
    sole.cone(heel + down * 0.017 + f1 * 0.05, ball + down * 0.012, 0.020, 0.027, 0.01, sides=(1,))
    sole.cone(ball + down * 0.012, toe + down * 0.010, 0.029, 0.021, 0.01, sides=(1,))
parts[3] = q
GLO, GHI = [0.55, 1.50, -0.16], [0.84, 1.72, 0.16]
g, he = field('glove', GLO, GHI, 0.003, 0.0028)
q = Grid(GLO, GHI, 0.003)
q.D = smax(g.D - 0.0022, he, 0.003)
q.D = np.maximum(q.D, 0.0025 - np.abs(q.ax[2])[None, None])  # two separate hands
parts[8] = q

# ------------------------------------------------------------------ head: original topology, painted from the skin texture
top = posed[used][np.array(JN)[label] == 'jhd']
hl = JH[JI['jhd']] + [0.012, 0.012, 0]
R = spin([0, 0, 1], -7)
loc = (top - hl) @ R  # head space: x forward, y up
skull = loc[loc[:, 1] > 0.075]
c = np.array([(skull[:, 0].max() + skull[:, 0].min()) / 2, 0.078, 0])
r = np.array([np.ptp(skull[:, 0]) / 2, loc[:, 1].max() - 0.078, np.ptp(skull[:, 2]) / 2])
print('skull', c, r, 'chin', loc[:, 1].min(), 'nose', loc[:, 0].max())
nose = loc[np.argmax(loc[:, 0])]
at = lambda p: hl + np.asarray(p, float) @ R.T
HLO, HHI = [0.44, 1.95, -0.14], [0.84, 2.27, 0.14]
q = Grid(HLO, HHI, 0.004)
xyz = np.stack(np.meshgrid(*q.ax, indexing='ij'), -1)
L = (xyz - hl) @ R
u = (L - c) / (r + [0.021, 0.022, 0.017])
rad = np.sqrt((u ** 2).sum(-1))
shell = (rad - 1) * (r.min() + 0.02)
# the rim runs level above the eyes and dips behind the ears
rim = 0.078 - 0.045 * ss(0.03, -0.06, L[..., 0]) - L[..., 1]
q.D = smax(shell, rim, 0.006).astype(np.float32)
parts[5] = q
helmet = q
q = Grid(HLO, HHI, 0.0035)
xyz = np.stack(np.meshgrid(*q.ax, indexing='ij'), -1)
L = (xyz - hl) @ R
front = c[0] + r[0] + 0.012
px, pz = L[..., 0] - (front - 0.028), L[..., 2]
sheet = 0.0845 - 0.22 * np.clip(px, 0, 1) - 3.2 * pz ** 2
q.D = np.maximum((np.sqrt((px / 0.078) ** 2 + (pz / 0.079) ** 2) - 1) * 0.07, np.abs(L[..., 1] - sheet) - 0.0035)
q.D = np.maximum(q.D, -(px + 0.02)).astype(np.float32)
ear = loc[np.argmax(np.abs(loc[:, 2]))]
for sd in (-1, 1):
    j0, j1 = [c[0] - 0.012, 0.062, 0.079 * sd], [nose[0] - 0.050, loc[:, 1].min() + 0.012, 0.030 * sd]
    jm = [c[0] + 0.012, 0.004, 0.066 * sd]
    q.cone(at(j0), at(jm), 0.0045, 0.0045, 0.004, sides=(1,))
    q.cone(at(jm), at(j1), 0.0045, 0.0045, 0.004, sides=(1,))
q.cone(at([nose[0] - 0.050, loc[:, 1].min() + 0.010, -0.032]), at([nose[0] - 0.050, loc[:, 1].min() + 0.010, 0.032]), 0.0055, 0.0055, 0.004, sides=(1,))
parts[6] = q
# goggles: a wrapped lens in a soft frame, strap round the helmet
eye = nose + [-0.020, 0.040, 0]
q = Grid(HLO, HHI, 0.0035)
xyz = np.stack(np.meshgrid(*q.ax, indexing='ij'), -1)
L = (xyz - hl) @ R
bow = np.sqrt((L[..., 0] - (eye[0] - 0.080)) ** 2 + (L[..., 2] * 1.02) ** 2)  # cylinder round the face
high = L[..., 1] - eye[1] - 0.004
nosegap = 0.017 * np.exp(-(L[..., 2] / 0.012) ** 2) * (high < 0)
span = np.abs(np.arctan2(L[..., 2], L[..., 0] - (eye[0] - 0.080)))
edge = np.maximum(np.abs(high) + nosegap - 0.0205, (span - 0.92) * 0.08)
q.D = smax(np.abs(bow - 0.086) - 0.004, edge, 0.004).astype(np.float32)
q.D[L[..., 0] < 0.02] = 9
parts[7] = q
s = parts[6]
xyz = np.stack(np.meshgrid(*s.ax, indexing='ij'), -1)
L = (xyz - hl) @ R
bow = np.sqrt((L[..., 0] - (eye[0] - 0.080)) ** 2 + (L[..., 2] * 1.02) ** 2)
high = L[..., 1] - eye[1] - 0.004
nosegap = 0.017 * np.exp(-(L[..., 2] / 0.012) ** 2) * (high < 0)
span = np.abs(np.arctan2(L[..., 2], L[..., 0] - (eye[0] - 0.080)))
edge = np.maximum(np.abs(high) + nosegap - 0.0205, (span - 0.92) * 0.08)
frame_ = np.sqrt((bow - 0.0855) ** 2 + edge ** 2) - 0.0048
frame_[L[..., 0] < 0.02] = 9
rims = Grid(HLO, HHI, 0.0035)
rims.D = frame_.astype(np.float32)
U = (L - c) / (r + [0.022, 0.023, 0.018])
strap = np.maximum(np.abs((np.sqrt((U ** 2).sum(-1)) - 1) * 0.09) - 0.0022, np.abs(L[..., 1] - (eye[1] + 0.004 + 0.30 * np.clip(eye[0] - 0.055 - L[..., 0], 0, 0.12))) - 0.011)
strap[L[..., 0] > eye[0] - 0.045] = 9
s.D = np.minimum(s.D, strap).astype(np.float32)

SKIN = cv2.cvtColor(cv2.imread(os.path.join(DATA, 'skins/young_caucasian_male/textures/young_lightskinned_male_diffuse.png')), cv2.COLOR_BGR2RGB).astype(float) / 255


# Expressions: MakeHuman's own face units, carried over to the posed head as offsets per vertex
UNIT = 'expression/units/caucasian/'
FACES = {
    'smile': {'mouth-corner-puller': 1.0, 'mouth-part-later': 0.55, 'eye-left-slit': 0.35, 'eye-right-slit': 0.35, 'eyebrows-left-extern-up': 0.4, 'eyebrows-right-extern-up': 0.4},
    'open': {'mouth-open': 1.0},
    'effort': {'mouth-depression-retraction': 0.8, 'mouth-part-later': 0.6, 'eyebrows-left-down': 1.0, 'eyebrows-right-down': 1.0, 'nose-compression': 0.8, 'eye-left-slit': 0.5, 'eye-right-slit': 0.5},
    'blink': {'eye-left-closure': 1.0, 'eye-right-closure': 1.0},
    'surprise': {'eyebrows-left-up': 1.0, 'eyebrows-right-up': 1.0, 'eye-left-opened-up': 0.8, 'eye-right-opened-up': 0.8},
}
headv = used[np.array(JN)[label] == 'jhd']
FIT = np.linalg.lstsq(np.c_[rest[headv], np.ones(len(headv))], posed[headv], rcond=None)[0]
to_head = lambda p: p @ FIT[:3] + FIT[3]


def face_offsets(index):
    unit_scale = np.ptp(rest[used, 1]) / np.ptp(h.morph(MORPH)[used, 1])
    out = []
    for units in FACES.values():
        d = sum(w * 1e-3 * h.targets[h.names[UNIT + k]][index].astype(float) for k, w in units.items())
        out.append(np.stack([d[:, 2], d[:, 1], -d[:, 0]], 1) * unit_scale @ FIT[:3])
    return np.stack(out, 1)


def helper(name):
    q, _ = h.body_quads(name)
    ids = np.unique(q)
    m = np.zeros(len(rest), int)
    m[ids] = np.arange(len(ids))
    f = m[q]
    v = to_head(rest[ids])
    return v, f, face_offsets(ids)


def teeth():
    parts_, n0 = [], 0
    for name in ('helper-upper-teeth', 'helper-lower-teeth'):
        v, f, d = helper(name)
        v = v + (np.array([-0.002, -0.0025 if 'upper' in name else -0.0045, 0]) @ R.T)  # a natural smile shows the upper row
        parts_.append((v, np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]) + n0, normals(v, f), d))
        n0 += len(v)
    return [np.concatenate(x) for x in zip(*parts_)]


def eyes():
    """Two balls with rings at the pupil, the iris and the white; tone tells the shader how far out it is."""
    V_, F_, N_, T_ = [], [], [], []
    ring = np.radians([0, 9, 11, 24, 27, 45, 70, 95])
    n0 = 0
    for S in 'lr':
        v, *_ = helper(f'helper-{S}-eye')
        c0, r0 = (v.max(0) + v.min(0)) / 2, np.ptp(v[:, 2]) / 2
        a = np.linspace(0, 2 * np.pi, 15)
        t, p = np.meshgrid(ring, a, indexing='ij')
        d = np.stack([np.cos(t), np.sin(t) * np.sin(p), np.sin(t) * np.cos(p)], -1) @ R.T
        i = np.arange(t.size).reshape(t.shape)
        q = [x.ravel() for x in (i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:])]
        V_.append((c0 + d * r0).reshape(-1, 3))
        N_.append(d.reshape(-1, 3))
        F_.append(np.concatenate([np.stack([q[0], q[1], q[2]], 1), np.stack([q[0], q[2], q[3]], 1)]) + n0)
        T_.append((t / np.pi).ravel())
        n0 += t.size
    return [np.concatenate(x) for x in (V_, F_, N_, T_)]


def head_mesh():
    keep = np.isin(np.array(JN)[label], ('jhd', 'jnk'))
    f = BF[keep[BF].any(1)]
    uvf = QUV[keep[BF].any(1)]
    uv = np.zeros((len(BV), 2))
    uv[f.ravel()] = h.UV[uvf.ravel()]
    us = np.unique(f)
    m = np.full(len(BV), -1)
    m[us] = np.arange(len(us))
    v, f, uv, w = BV[us], m[f], uv[us], BW[us]
    d = face_offsets(used[us])
    hgt, wid = SKIN.shape[:2]
    rgb = np.stack([map_coordinates(SKIN[..., k], [(1 - uv[:, 1]) * hgt - 0.5, uv[:, 0] * wid - 0.5], order=1, mode='nearest') for k in range(3)], 1)
    n = normals(v, f)
    # what the helmet covers is never seen
    hid = map_coordinates(helmet.D, ((v - helmet.lo) / helmet.h).T, order=1, cval=1.0) < -0.012
    f = f[~hid[f].all(1)]
    t = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    return v, t, n, rgb, w, d


# ------------------------------------------------------------------ meshing
def surface(q):
    v, f, _, _ = marching_cubes(np.pad(q.D, 1, constant_values=1.0), 0.0)
    return (v - 1) * q.h + q.lo, f[:, ::-1]


samp = lambda q, P: map_coordinates(q.D, ((P - q.lo) / q.h).T, order=1, mode='constant', cval=0.05)


def grad(q, P, e):
    n = np.stack([samp(q, P + d) - samp(q, P - d) for d in np.eye(3) * e], 1)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


solid = list(parts.values()) + [cuffs, collar]


bare = [q for q in solid if q is not parts[7]]  # the face is lit as it is with the goggles pushed up


def shade(P, n, solid=solid):
    s = w = 0
    for d, k in ((0.012, 1.0), (0.03, 0.8), (0.06, 0.6)):
        near = np.min([samp(q, P + n * d) for q in solid] + [tree.query(P + n * d, workers=4)[0]], 0)
        s = s + k * np.clip(near / d, 0, 1)
        w += k
    return s / w


half, half_w = [], []
for S, O in ('LR', 'RL'):
    w = WW.copy()
    w[:, [JI[b + O] for b in ('jua', 'jfa', 'jha', 'jth', 'jsh', 'jft')]] = 0
    keep = w.sum(1) > 0.5
    half.append(cKDTree(V[keep]))
    half_w.append(w[keep] / w[keep].sum(1, keepdims=True))


def nearest(t, W, P):
    d, i = t.query(P, k=6)
    w = 1 / (d + 0.004)
    return np.einsum('nk,nkj->nj', w / w.sum(1, keepdims=True), W[i])


def skin_to(P, pid, name=''):
    W = nearest(tree, WW, P)
    if pid in (1, 2, 8) or name == 'cuffs':  # the hands touch each other: never bind a glove to the other arm
        for S, t, w in zip('LR', half, half_w):
            m = P[:, 2] * side(S) > 0
            W[m] = nearest(t, w, P[m])
    if pid in (5, 6, 7) and name != 'sole':
        W[:] = 0
        W[:, JI['jgog' if name == 'goggles' else 'jhd']] = 1
    if pid == 3 or name == 'sole':
        for S in 'LR':
            m = (P[:, 2] * side(S) > 0) & ((P[:, 1] < P_('jft' + S)[1] - 0.02) | (name == 'sole'))
            W[m] = 0
            W[m, JI['jft' + S]] = 1
    return W


jobs = [(0, parts[0], 2600), (1, parts[1], 2200), (2, parts[2], 2000), (3, parts[3], 1500), (6, sole, 420), (5, parts[5], 900), (6, parts[6], 700), (6, rims, 420), (7, parts[7], 420), (8, parts[8], 1500), (10, cuffs, 300), (10, collar, 160)]
raw = [surface(q) for _, q, _ in jobs]
out = {}
for k, sc in enumerate((1, 0.2, 0.075)):
    R_ = [[] for _ in range(6)]
    n0 = 0
    v, f, n, rgb, w, d = head_mesh()
    if k == 0:
        print('head', len(v), len(f))
    v2, f2 = fs.simplify(v.astype(np.float32), f.astype(np.int32), target_count=(5200, 800, 180)[k], agg=4)
    # upper and lower lip touch, so the match also looks at which way the surface faces
    fn = np.cross(v2[f2[:, 1]] - v2[f2[:, 0]], v2[f2[:, 2]] - v2[f2[:, 0]])
    n2 = np.zeros((len(v2), 3))
    for c_ in range(3):
        np.add.at(n2, f2[:, c_], fn)
    n2 /= np.maximum(np.linalg.norm(n2, axis=1, keepdims=True), 1e-12)
    i = cKDTree(np.c_[v, n * 0.008]).query(np.c_[v2, n2 * 0.008])[1]
    v, f, n, rgb, w, d = v2.astype(float), f2, n[i], rgb[i], w[i], d[i]
    mean = np.array([0.72, 0.53, 0.44])
    tone = np.clip(rgb.mean(1) / mean.mean() * 0.5, 0, 1)
    for S in 'lr':  # eyebrows
        e = helper(f'helper-{S}-eye')[0]
        q = (v - (e.max(0) + e.min(0)) / 2) @ R
        out_ = q[:, 2] * np.sign(e[:, 2].mean())
        arch = 0.0185 + 0.004 * ss(-0.016, 0.008, out_) - 0.006 * ss(0.010, 0.026, out_)
        tone *= 1 - 0.68 * np.exp(-((q[:, 1] - arch) / 0.0034) ** 2) * ss(-0.021, -0.013, out_) * (1 - ss(0.020, 0.028, out_)) * (n[:, 0] > 0.1)
    red = np.clip((rgb[:, 0] - rgb[:, 1]) / (mean[0] - mean[1]) * 0.5, 0, 1)
    rows = [(v, f, n, shade(v, n, bare), 4, w, tone, red)]
    if k == 0:
        only_head = lambda n_: np.tile(np.eye(len(JN))[JI['jhd']], (n_, 1))
        ev, ef, en, et = eyes()
        tv, tf, tn, td = teeth()
        rows += [(ev, ef, en, np.ones(len(ev)), 9, only_head(len(ev)), et, et), (tv, tf, tn, np.ones(len(tv)), 11, only_head(len(tv)), np.full(len(tv), 0.5), np.full(len(tv), 0.5))]
        out['D0'] = np.concatenate([d, np.zeros((len(ev),) + d.shape[1:]), td])
        print('face offsets', out['D0'].shape, np.abs(out['D0']).max((0, 2)))
    for (pid, q, budget), (V0, F0) in zip(jobs, raw):
        if k == 2 and (pid in (7, 10) or q is sole or q is rims):
            continue
        v, f = fs.simplify(V0.astype(np.float32), F0.astype(np.int32), target_count=max(40, int(budget * sc)), agg=5)
        v = v.astype(float)
        n = grad(q, v, q.h * (1.6 if pid in (0, 1, 2, 3) else 1.0))
        rows.append((v, f, n, shade(v, n), pid, skin_to(v, pid, 'sole' if q is sole else 'cuffs' if q is cuffs else 'goggles' if q is rims or pid == 7 else ''), np.full(len(v), 0.5), np.full(len(v), 0.5)))
    A = [np.concatenate(x) for x in zip(*[(v, n, a, np.full(len(v), pid), w, t, rd) for v, f, n, a, pid, w, t, rd in rows])]
    fs_, n0 = [], 0
    for v, f, *_ in rows:
        fs_.append(np.asarray(f) + n0)
        n0 += len(v)
    f = np.concatenate(fs_)
    v, n, a, pid, w, tone, red = A
    o = np.argsort(-w, 1)[:, :4]
    w4 = np.take_along_axis(w, o, 1)
    w4 /= w4.sum(1, keepdims=True)
    out.update({f'V{k}': v, f'F{k}': f, f'N{k}': n, f'A{k}': a, f'P{k}': pid, f'J{k}': o, f'W{k}': w4, f'T{k}': np.stack([tone, red], 1)})
    print(k, v.shape, f.shape)
C = np.array([[0.75, 0.05, 0.08], [0.95, 0.8, 0.1], [0.85, 0.85, 0.85], [0.03, 0.03, 0.03], [0.6, 0.35, 0.25], [0.75, 0.05, 0.08], [0.02, 0.02, 0.02], [0.05, 0.08, 0.12], [0.05, 0.05, 0.05], [0.1, 0.1, 0.1], [0.9, 0.9, 0.9], [0.9, 0.9, 0.85]])
out['V'], out['F'], out['C'] = out['V0'], out['F0'], C[out['P0']]
np.savez(WORK + '/jockey_rig.npz', **out)
