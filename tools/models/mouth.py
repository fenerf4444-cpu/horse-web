"""Opens the horse's mouth: cuts the closed muzzle along the lips, binds the lower half to a jaw bone
and builds what shows inside (palate, tongue, incisors). Reads horse_rig.npz, writes horse_mouth.npz.

Colour channel M marks the parts: 0 coat, 1 inside of the mouth, 2 tongue, 3 teeth
"""
import numpy as np
from paths import WORK
from skel import IX, N

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
CORNER = 1.552
LIP = 1.622
line = lambda x: 1.390 + (x - CORNER) * (1.3585 - 1.390) / (LIP - CORNER)
over = lambda P: P[:, 1] - line(P[:, 0])


def split(V, F, NN, A, W):
    """Slits the mesh along the lips. The two sides share their end point at each corner of the mouth."""
    s = over(V)
    s[np.abs(s) < 1e-5] = 1e-5
    near = V[:, 0] > CORNER - 0.05
    V, NN, A, W, s = [list(x) for x in (V, NN, A, W, s)]
    side = [None] * len(V)  # True upper lip, False lower lip, None not cut
    made = {}

    def point(a, b):
        k = (min(a, b), max(a, b))
        if k not in made:
            t = s[a] / (s[a] - s[b])
            mix = lambda q: q[a] + (q[b] - q[a]) * t
            p = mix(V)
            ids = []
            for up in (True, False) if p[0] > CORNER else (None,):
                ids.append(len(V))
                V.append(p); NN.append(unit(mix(NN))); A.append(mix(A)); W.append(mix(W)); s.append(0.0); side.append(up)
            made[k] = (ids * 2)[:2]
        return made[k]

    crossing = lambda a, b: near[a] and near[b] and s[a] * s[b] < 0
    cut = {tuple(sorted(e)) for t in F for e in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))
           if crossing(*e) and (V[e[0]] + (V[e[1]] - V[e[0]]) * (s[e[0]] / (s[e[0]] - s[e[1]])))[0] > CORNER}
    touched = set(cut)
    for t in F:
        es = [tuple(sorted(e)) for e in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))]
        if any(e in cut for e in es):
            touched |= {e for e in es if crossing(*e)}
    out, seam = [], []
    for t in F:
        hit = [tuple(sorted((t[i], t[(i + 1) % 3]))) in touched for i in range(3)]
        if sum(hit) == 0:
            out.append(tuple(t))
            continue
        if sum(hit) == 1:
            i = hit.index(True)
            a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]
            p = point(a, b)
            out += [(a, p[0 if s[a] > 0 else 1], c), (p[0 if s[b] > 0 else 1], b, c)]
            continue
        i = next(i for i in range(3) if hit[i] and hit[(i + 2) % 3])
        a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]  # a stands alone on its side
        p, q = point(a, b), point(a, c)
        k = 0 if s[a] > 0 else 1
        out += [(a, p[k], q[k]), (p[1 - k], b, c), (p[1 - k], c, q[1 - k])]
        seam.append((p, q))
    return [np.array(x) for x in (V, out, NN, A, W)] + [side, seam]


def jaw_weights(V, W, side):
    """The lower jaw swings as one piece; the cheek behind the corner of the mouth stretches."""
    s = over(V)
    width = 0.012 + 0.055 * (1 - ss(1.44, CORNER, V[:, 0]))
    w = ss(width, -width * 0.35, s) * ss(1.385, 1.545, V[:, 0])
    front = V[:, 0] > CORNER
    w = np.where(front, (s < 0).astype(float), w)
    for i, up in enumerate(side):
        if up is not None:
            w[i] = 0.0 if up else 1.0
    w = w * W[:, IX['head']]
    W = W.copy()
    W[:, IX['head']] -= w
    W[:, IX['hjaw']] += w
    return W


def loop_of(seam, k):
    """The lip line of one side as a chain from corner to corner."""
    nxt = {}
    for p, q in seam:
        nxt.setdefault(p[k], []).append(q[k])
        nxt.setdefault(q[k], []).append(p[k])
    ends = [a for a, b in nxt.items() if len(b) == 1]
    at, chain = ends[0], [ends[0]]
    while True:
        on = [b for b in nxt[at] if b not in chain]
        if not on:
            return chain
        at = on[0]
        chain.append(at)


class Extra:
    def __init__(self):
        self.V, self.F, self.N, self.W, self.M, self.n = [], [], [], [], [], 0

    def grid(self, P, normal, W, part):
        a, b = P.shape[:2]
        i = np.arange(a * b).reshape(a, b)
        q = [i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]]
        q = [x.ravel() for x in q]
        self.V.append(P.reshape(-1, 3))
        self.N.append(unit(normal.reshape(-1, 3)))
        self.W.append(W.reshape(a * b, -1))
        self.M.append(np.full(a * b, part))
        self.F.append(np.concatenate([np.stack([q[0], q[1], q[2]], 1), np.stack([q[0], q[2], q[3]], 1)]) + self.n)
        self.n += a * b


def bind(n, **w):
    W = np.zeros((n, len(N)))
    for k, v in w.items():
        W[:, IX[k]] = v
    return W


def inside(V, seam, detail):
    x = Extra()
    for k, bone, up in ((0, 'head', 1), (1, 'hjaw', -1)):
        c = V[loop_of(seam, k)]
        rows = []
        for shrink, depth in ((1.0, 0.0), (0.86, 0.006), (0.55, 0.017), (0.0, 0.021)):
            p = c.copy()
            p[:, 2] *= shrink
            p[:, 0] = CORNER - 0.02 + (p[:, 0] - CORNER + 0.02) * (0.93 + 0.07 * shrink)
            p[:, 1] = p[:, 1] + up * depth * ss(CORNER - 0.02, CORNER + 0.03, p[:, 0])  # both halves meet at the back
            rows.append(p)
        P = np.stack(rows)
        x.grid(P, np.broadcast_to([0.0, -up, 0.0], P.shape), bind(P.shape[0] * P.shape[1], **{bone: 1}), 1)
        # incisors: a curved row of six, slightly uneven like real ones
        z = np.linspace(-0.024, 0.024, 19 if detail else 7)
        xf = (1.607 if up > 0 else 1.601) - 26 * z ** 2
        gap = 0.0014 * (np.arange(len(z)) % 3 == 0) * detail
        root, tip = line(xf) + up * 0.012, line(xf) - up * 0.008
        P = np.stack([np.stack([xf - gap - 0.004, root, z], 1), np.stack([xf - gap, (root + tip) / 2, z], 1), np.stack([xf - gap - 0.001, tip, z], 1), np.stack([xf - gap - 0.008, tip, z], 1)])
        nn = np.broadcast_to(np.stack([np.ones_like(z), 0 * z, 52 * z], 1), P.shape).copy()
        nn[3] = [0, -up, 0]
        x.grid(P, nn, bind(P.shape[0] * P.shape[1], **{bone: 1}), 3)
    # tongue: a flat muscle with a groove, lying on the lower jaw
    n, ring = (13, 12) if detail else (7, 6)
    t = np.linspace(0, 1, n)
    along = 1.462 + 0.146 * t
    half = 0.0205 * np.sqrt(np.clip(1 - ss(0.80, 1.0, t) * 0.92, 0, 1)) * (0.88 + 0.16 * ss(0.3, 0.8, t))
    thick = 0.0075 * (1 - 0.55 * ss(0.6, 1.0, t))
    a = np.linspace(0, 2 * np.pi, ring + 1)
    P = np.zeros((n, ring + 1, 3))
    P[..., 0] = along[:, None]
    P[..., 1] = (line(along) - 0.009)[:, None] + thick[:, None] * np.sin(a) - 0.0035 * np.exp(-(np.cos(a) / 0.3) ** 2) * (np.sin(a) > 0)
    P[..., 2] = half[:, None] * np.cos(a)
    nn = np.stack([np.broadcast_to(0.9 * ss(0.85, 1, t)[:, None], P.shape[:2]), np.broadcast_to(np.sin(a), P.shape[:2]), 0.35 * np.broadcast_to(np.cos(a), P.shape[:2])], -1)
    w2, w3 = ss(1.50, 1.565, P[..., 0]).ravel(), ss(1.555, 1.60, P[..., 0]).ravel()
    x.grid(P, nn, bind(n * (ring + 1), tng1=1 - w2, tng2=w2 * (1 - w3), tng3=w2 * w3), 2)
    return x


rig = dict(np.load(WORK + '/horse_rig.npz'))
for k in range(3):
    V, F, NN, A = rig[f'V{k}'], rig[f'F{k}'], rig[f'N{k}'], rig[f'A{k}']
    W = np.zeros((len(V), len(N)))
    np.put_along_axis(W, rig[f'J{k}'], rig[f'W{k}'], 1)
    M = np.zeros(len(V))
    if k < 2:
        V, F, NN, A, W, side, seam = split(V, F, NN, A, W)
        W = jaw_weights(V, W, side)
        x = inside(V, seam, k == 0)
        M = np.r_[np.zeros(len(V)), np.concatenate(x.M)]
        F = np.concatenate([F, np.concatenate(x.F) + len(V)])
        V, NN, W = np.concatenate([V, *x.V]), np.concatenate([NN, *x.N]), np.concatenate([W, *x.W])
        A = np.r_[A, np.ones(x.n)]
    o = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, o, 1)
    rig.update({f'V{k}': V, f'F{k}': F, f'N{k}': NN, f'A{k}': A, f'M{k}': M, f'J{k}': o, f'W{k}': w / w.sum(1, keepdims=True)})
    print('mouth', k, len(V), len(F))
np.savez(WORK + '/horse_mouth.npz', **rig)
