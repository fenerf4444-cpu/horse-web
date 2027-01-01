"""Fourth pass over the finished model file: legs that carry half a ton. Forearm and gaskin get the muscle of a fit racehorse,
the thigh runs into the gaskin instead of sitting on it like a cuff, knee, hock and fetlock get bone, and the tendon stands
clear behind the cannon. Measures are those of a thoroughbred 1.63 m at the withers. Skinning and triangles stay as they are.
Reads and writes src/assets/thoroughbred.bin; running it twice changes nothing.
    python3 tools/models/limbs.py"""
import json, struct, sys
from pathlib import Path
import numpy as np
import scipy.sparse as sp
from scipy.interpolate import PchipInterpolator as Curve
from scipy.ndimage import gaussian_filter1d

PATH = Path(__file__).resolve().parents[2] / 'src/assets/thoroughbred.bin'
raw = PATH.read_bytes()
size = struct.unpack('<I', raw[4:8])[0]
head = json.loads(raw[8:8 + size]); base = 8 + size; S = head['scale']
if head.get('limbs'): sys.exit('already done')
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def get(name):
    m = head['meshes'][name]
    return (np.frombuffer(raw, '<i2', m['n'] * 3, base + m['pos']).reshape(-1, 3) * S,
            np.frombuffer(raw, '<u2', m['i'], base + m['idx']).reshape(-1, 3).astype(int),
            np.frombuffer(raw, 'i1', m['n'] * 4, base + m['nor']).reshape(-1, 4).copy(),
            np.frombuffer(raw, 'u1', m['n'] * 4, base + m['ji']).reshape(-1, 4), np.frombuffer(raw, 'u1', m['n'] * 4, base + m['jw']).reshape(-1, 4) / 255.)

BONE = {b['n']: i for i, b in enumerate(head['bones'])}
ZC = .146
# Height: front, back (x) and half the width (z) the limb should have there
FORE = np.array([(.13, 0, 0, 1.06), (.20, .480, .386, .0385), (.26, .474, .392, .030), (.35, .472, .391, .0285), (.44, .473, .391, .031), (.50, .486, .382, .046),
                 (.56, .492, .378, .050), (.62, .489, .381, .050), (.68, .500, .362, .056), (.74, .518, .333, .068), (.80, .536, .306, .081), (.86, .550, .290, .090), (.92, .562, .284, .094)])
HIND = np.array([(.13, 0, 0, 1.06), (.20, -.612, -.706, .0385), (.26, -.618, -.699, .030), (.35, -.617, -.700, .0285), (.44, -.614, -.702, .031), (.50, -.606, -.709, .041),
                 (.56, -.590, -.722, .049), (.62, -.580, -.735, .051), (.68, -.520, -.706, .056), (.74, -.452, -.686, .067), (.80, -.392, -.680, .077), (.86, -.335, -.700, .087), (.91, -.290, -.724, .094), (.96, -.262, -.738, .105)])

P0, F0, _, J0, W0 = get('body0')
def share(J, W, names):
    return sum((W * (J == BONE[n])).sum(1) for n in names)

def outline(hind):
    """What the limb measures now, every centimetre: front, back, half width."""
    ys = np.arange(.12, .98, .01); T = P0[F0]; T = T[T[:, :, 2].mean(1) > .02]
    own = share(J0, W0, ['tibR', 'hcanR', 'hpasR', 'hhoofR', 'femR'] if hind else ['radR', 'fcanR', 'fpasR', 'fhoofR'])
    keep = own[F0].min(1)[P0[F0][:, :, 2].mean(1) > .02] > (.25 if hind else .45); T = T[keep]; out = []
    for y in ys:
        c = []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            A, B = T[:, a], T[:, b]; h = (A[:, 1] - y) * (B[:, 1] - y) < 0; t = (y - A[h, 1]) / (B[h, 1] - A[h, 1]); c.append(A[h] + (B[h] - A[h]) * t[:, None])
        c = np.concatenate(c); out.append((c[:, 0].max(), c[:, 0].min(), np.abs(c[:, 2] - ZC).max()) if len(c) else out[-1])
    return ys, gaussian_filter1d(np.array(out), 1.2, axis=0, mode='nearest')

LIMB = {}
for hind, want in ((0, FORE), (1, HIND)):
    ys, now = outline(hind); f = []
    for k in range(3):
        w = want[1:, [0, k + 1]]; f.append((Curve(w[:, 0], w[:, 1]), Curve(ys, now[:, k])))
    LIMB[hind] = f

def field(P, leg):
    """`leg` 0..1: how much of the point belongs to a limb."""
    x, y, z = P.T; Q = P.copy()
    for hind in (0, 1):
        on = (x < 0) if hind else (x > 0)
        top = .96 if hind else .92; u = np.clip(y, .20, top)
        f0, b0, h0 = [c[1](u) for c in LIMB[hind]]; f1, b1, h1 = [c[0](u) for c in LIMB[hind]]
        fade = ss(.10, .19, y) * (ss(1.07, .90, y) if hind else ss(1.04, .87, y) * ss(.68, .57, x)) * on * leg
        m0, m1 = (f0 + b0) / 2, (f1 + b1) / 2
        nx = m1 + (x - m0) * (f1 - b1) / np.maximum(f0 - b0, .02)
        Q[:, 0] += (nx - x) * fade
        s = np.sign(z); c = np.abs(z) - ZC
        Q[:, 2] += s * c * (np.clip(h1 / np.maximum(h0, .015), .9, 1.7) - 1) * fade * (1 if not hind else ss(1.05, .9, y))
    return Q

# Muscles that root the foreleg in the breast: centre (x, y, |z|), reach along each axis, swelling in metres
MUSCLE = [((.585, .945, .100), (.120, .100, .080), .017),   # descending pectoral, the full breast above the forearm
          ((.520, .865, .165), (.070, .100, .050), .016),   # extensor of the knee, the round front of the forearm
          ((.545, 1.030, .190), (.110, .110, .080), .010),  # brachialis, upper arm into forearm
          ((.330, .985, .190), (.085, .080, .060), .016),   # triceps down to the point of the elbow
          ((.440, .840, .085), (.080, .090, .040), .010)]   # inner forearm, where the pectorals end
def swell(P, N):
    d = np.zeros(len(P))
    for c, r, h in MUSCLE:
        d += h * np.exp(-(((np.c_[P[:, :2], np.abs(P[:, 2])] - c) / r) ** 2).sum(1))
    return P + N * d[:, None]

def weld(P):
    key = np.unique(np.round(P, 4), axis=0, return_inverse=True)[1].ravel(); return key, key.max() + 1

def relax(P, F, zone, rounds, steps=(.5, -.52)):
    """Evens out the steps where thigh meets gaskin, without shrinking (Taubin), or pulls a ledge flat with one plain step."""
    key, m = weld(P); E = key[np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])]; E = E[E[:, 0] != E[:, 1]]
    A = sp.coo_matrix((np.ones(2 * len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (m, m)).tocsr(); A.data[:] = 1; A = sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
    c = np.bincount(key)[:, None]; Q = np.zeros((m, 3)); np.add.at(Q, key, P); Q /= c; z = np.zeros(m); np.maximum.at(z, key, zone); z = z[:, None]
    for _ in range(rounds):
        for k in steps: Q = Q + k * z * (A @ Q - Q)
    return P + (Q[key] - P) * (zone > 0)[:, None]

def normals(P, F, key_from):
    key, m = weld(key_from); T = P[F]; n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); N = np.zeros((m, 3))
    for k in range(3): np.add.at(N, key[F[:, k]], n)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); return N[key]

NAMES = [b + s for b in ('hum', 'rad', 'fcan', 'fpas', 'fhoof', 'fem', 'tib', 'hcan', 'hpas', 'hhoof') for s in 'LR']
out = bytearray(raw[base:])
for name in ('body0', 'body1', 'body2', 'wraps', 'leather'):
    m = head['meshes'][name]; P, F, n, J, W = get(name)
    if name == 'leather':
        # The breast girth goes out with the muscle below it
        part = np.frombuffer(raw, 'u1', m['n'] * 4, base + m['col']).reshape(-1, 4)[:, 0]; on = part == 2
        w = np.exp(-((P[on][:, None] - P0[None]) ** 2).sum(2) / (2 * .05 ** 2)); push = w @ MOVE / w.sum(1, keepdims=True)
        Q = P.copy(); Q[on] += (push * [1.15, 0, 1.15] + .003 * np.sign(push) * [1, 0, 1]) * ss(.22, .36, P[on][:, :1])
        out[m['pos']:m['pos'] + m['n'] * 6] = np.round(Q / S).astype('<i2').tobytes(); continue
    # Belly and breast between the legs stay out of it
    leg = ss(.15, .75, share(J, W, NAMES)) if name != 'wraps' else np.ones(len(P))
    leg = np.maximum(leg, ss(.84, .80, P[:, 1]))
    Q = field(P, leg) if name != 'wraps' else field(np.c_[P[:, 0], np.clip(P[:, 1], .24, .425), P[:, 2]], leg) * [1, 0, 1] + P * [0, 1, 0]
    if name != 'wraps':
        x, y, _ = P.T; zone = np.maximum(ss(.76, .83, y) * ss(1.10, .98, y) * ss(-.26, -.36, x), .8 * ss(.76, .82, y) * ss(1.0, .92, y) * (x > .25)) * leg
        Q = relax(Q, F, zone, {'body0': 45, 'body1': 10, 'body2': 2}[name])
        # The lower edge of the buttock fades into the back of the gaskin
        ledge = np.exp(-((y - .90) / .065) ** 2) * ss(-.52, -.60, x) * leg
        Q = relax(Q, F, ledge, {'body0': 22, 'body1': 5, 'body2': 1}[name], (.5,))
        up = normals(Q, F, P); up *= np.sign((up * n[:, :3]).sum())
        if name != 'body2': Q = swell(Q, up)
        # One breast: what was added and what was there run into each other
        breast = ss(.26, .36, x) * ss(.80, .88, y) * ss(1.20, 1.06, y)
        Q = relax(Q, F, breast, {'body0': 10, 'body1': 2, 'body2': 0}[name], (.5,)); Q = relax(Q, F, breast, {'body0': 25, 'body1': 6, 'body2': 0}[name])
        if name == 'body0': MOVE = Q - P
    else:
        # The bandage lies on the new tendon with a little air, or the skin cuts through it
        Q = Q + normals(Q, F, P) * np.sign((normals(Q, F, P) * n[:, :3]).sum()) * .0055
    moved = ss(.0005, .003, np.linalg.norm(Q - P, axis=1))[:, None]
    N = normals(Q, F, P); N0 = normals(P, F, P); o = n[:, :3] / 127.
    if (N0 * o).sum() < 0: N, N0 = -N, -N0
    # The old normals carry detail of the full sculpture: keep what they had over the bare triangles
    v = o * (1 - moved) + (N + .6 * (o - N0)) * moved; v /= np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    n[:, :3] = np.round(v * 127)
    out[m['pos']:m['pos'] + m['n'] * 6] = np.round(Q / S).astype('<i2').tobytes()
    out[m['nor']:m['nor'] + m['n'] * 4] = n.astype('i1').tobytes()
    print(name, 'moved up to %.1f cm' % (np.linalg.norm(Q - P, axis=1).max() * 100))
head['limbs'] = 1
text = json.dumps(head, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
PATH.write_bytes(b'HRS1' + struct.pack('<I', len(text)) + text + bytes(out))
