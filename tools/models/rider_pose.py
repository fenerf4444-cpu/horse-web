"""Puts the MakeHuman body into the racing crouch that the jockey bones are bound in."""
import numpy as np
from scipy.interpolate import PchipInterpolator
from human import Human, macro
from jskel import JH, JI

STATURE = 1.63
MORPH = {
    **macro('male', 'young', 'caucasian', 'average', 'average'),
    'head/head-oval': 0.35, 'cheek/l-cheek-bones-out': 0.35, 'chin/chin-prominent-more': 0.25, 'chin/chin-width-min': 0.15,
    'nose/nose-hump-morehump': 0.35, 'nose/nose-scale-horiz-decr': 0.2, 'mouth/mouth-scale-horiz-incr': 0.15,
}


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def frame(axis, side):
    a = unit(axis)
    s = unit(np.asarray(side, float) - a * np.dot(a, side))
    return np.stack([a, s, np.cross(a, s)], 1)


def spin(axis, deg):
    a = unit(axis)
    t = np.radians(deg)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


class Move:
    """p -> R S (p - a) + b, S stretches along the limb and scales the girth."""

    def __init__(s, a, b, F0, F1, along=1.0, girth=1.0):
        s.a, s.b, s.F0, s.F1 = np.asarray(a, float), np.asarray(b, float), F0, F1
        s.M = F1 @ np.diag([along, girth, girth]) @ F0.T

    def __call__(s, p):
        return (p - s.a) @ s.M.T + s.b


def pose():
    """Returns posed vertices, rest vertices (metres), one label per vertex and its position along that part."""
    h = Human()
    v = h.morph(MORPH)
    used = np.unique(h.body_quads()[0])
    scale = STATURE / np.ptp(v[used, 1])
    to_game = lambda p: np.stack([p[..., 2], p[..., 1], -p[..., 0]], -1) * scale
    rest = to_game(v)
    J = lambda n: to_game(h.joint(v, n))
    B = lambda n: JH[JI[n]]
    moves = {}
    names = h.bones
    # ---- spine: bend the torso along a curve through pelvis, back, chest and neck
    mid = lambda n: J(n) * [1, 1, 0]
    hip = (J('l-upper-leg') + J('r-upper-leg')) / 2
    hipT = (B('jthL') + B('jthR')) / 2
    knots = np.array([hipT, B('jsp') + [0.0, 0.0, 0], B('jch'), B('jnk') + [0, 0.0, 0]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(knots, axis=0), axis=1))]
    ys = hip[1] + (mid('neck')[1] - hip[1]) * s / s[-1]
    line = PchipInterpolator(ys, knots)
    slope = line.derivative()
    bones = [('pelvis.L', 'spine-4'), ('spine05', 'spine-4'), ('spine04', 'spine-3'), ('spine03', 'spine-2'), ('spine02', 'spine-1'), ('spine01', 'spine-1')]
    up = frame([0, 1, 0], [0, 0, 1])

    def torso(y):
        y = np.clip(y, ys[0], ys[-1])
        d = slope(y)
        return Move([0.0, y, 0], line(y), up, frame(d, [0, 0, 1]), np.linalg.norm(d), 1.0)

    for name in names:
        if name == 'root' or name.startswith('pelvis'):
            moves[name] = torso(hip[1] + 0.03)
    for b, j in (('spine05', 'spine-4'), ('spine04', 'spine-3'), ('spine03', 'spine-2'), ('spine02', 'spine-1')):
        moves[b] = torso(J(j)[1])
    moves['spine01'] = torso((J('spine-1')[1] + mid('neck')[1]) / 2 + 0.03)
    moves['breast.L'] = moves['breast.R'] = moves['spine01']
    # ---- neck and head look ahead
    neck0, head0 = mid('neck'), mid('head')
    neck1, head1 = moves['spine01'](neck0), B('jhd') + [0.012, 0.012, 0]
    look = spin([0, 0, 1], -7)
    Fn = Move(neck0, neck1, frame(head0 - neck0, [0, 0, 1]), frame(head1 - neck1, [0, 0, 1]), np.linalg.norm(head1 - neck1) / np.linalg.norm(head0 - neck0))
    moves['neck01'] = moves['neck02'] = moves['neck03'] = Fn
    head = Move(head0, head1, np.eye(3), look)
    for sd, S, q in ((-1, 'L', 'l'), (1, 'R', 'r')):
        j = lambda n: J(f'{q}-{n}')
        # shoulder girdle reaches forward to the bound shoulder
        c0, s0 = j('clavicle'), j('shoulder')
        c1, s1 = moves['spine01'](c0), B(f'jua{S}')
        g = Move(c0, c1, frame(s0 - c0, [0, 1, 0]), frame(s1 - c1, moves['spine01'].M @ [0, 1, 0]), np.linalg.norm(s1 - c1) / np.linalg.norm(s0 - c0))
        moves[f'clavicle.{S}'] = moves[f'shoulder01.{S}'] = g
        # arm
        e0, w0 = j('elbow'), j('hand')
        e1, w1 = B(f'jfa{S}'), B(f'jha{S}')
        n0, n1 = np.cross(e0 - s0, w0 - e0), np.cross(e1 - s1, w1 - e1)
        L = lambda a, b, a1, b1: np.linalg.norm(b1 - a1) / np.linalg.norm(b - a)
        ua = Move(s0, s1, frame(e0 - s0, n0), frame(e1 - s1, n1), L(s0, e0, s1, e1))
        moves[f'upperarm01.{S}'] = moves[f'upperarm02.{S}'] = ua
        moves[f'lowerarm01.{S}'] = Move(e0, e1, frame(w0 - e0, n0), frame(w1 - e1, n1), L(e0, w0, e1, w1))
        # hand: knuckles forward, thumb side up, palm in; fingers closed on the rein
        k2, k3, k5 = j('finger-2-1'), j('finger-3-1'), j('finger-5-1')
        side0 = k2 - k5
        H0 = frame(k3 - w0, side0)
        H1 = frame([0.93, -0.20, -0.16 * sd], [0.10, 0.80, -0.52 * sd])
        hand = Move(w0, w1, H0, H1)
        moves[f'wrist.{S}'] = hand
        # the forearm shares half of the hand's turn
        half = unit(frame(w1 - e1, n1)[:, 1] + 1.4 * (H1 @ H0.T @ frame(w0 - e0, n0)[:, 1]))
        moves[f'lowerarm02.{S}'] = Move(e0, e1, frame(w0 - e0, n0), frame(w1 - e1, half), L(e0, w0, e1, w1))
        for i in range(1, 5):
            moves[f'metacarpal{i}.{S}'] = hand
        lateral, normal = H1[:, 1], H1[:, 2]
        tip = hand(j('finger-3-4')) - hand(k3)
        palm = np.sign(tip @ normal) * normal
        turn = np.sign(np.cross(lateral, H1[:, 0]) @ palm)
        for f in range(2, 6):
            at, M = hand(j(f'finger-{f}-1')), hand.M
            for k, bend in enumerate((78 + 3 * (f == 5), 92, 58), 1):
                M = spin(lateral, turn * bend) @ M
                a0 = j(f'finger-{f}-{k}')
                m = Move(a0, at, np.eye(3), M)
                moves[f'finger{f}-{k}.{S}'] = m
                at = m(j(f'finger-{f}-{k + 1}'))
        at, M = hand(j('finger-1-1')), hand.M
        for k, bend in enumerate((18, 34, 40), 1):
            # thumb closes across the first finger
            M = spin(lateral, turn * bend * 0.5) @ M
            m = Move(j(f'finger-1-{k}'), at, np.eye(3), M)
            moves[f'finger1-{k}.{S}'] = m
            at = m(j(f'finger-1-{k + 1}'))
        # leg
        h0, k0, a0 = j('upper-leg'), j('knee'), j('ankle')
        h1, k1, a1 = B(f'jth{S}'), B(f'jsh{S}'), B(f'jft{S}')
        n1 = np.cross(k1 - h1, a1 - k1)
        fwd = np.array([1.0, 0, 0])
        hinge0 = lambda d: np.cross(d, -fwd)
        thigh = Move(h0, h1, frame(k0 - h0, hinge0(k0 - h0)), frame(k1 - h1, n1), L(h0, k0, h1, k1))
        shin = Move(k0, k1, frame(a0 - k0, hinge0(a0 - k0)), frame(a1 - k1, n1), L(k0, a0, k1, a1))
        moves[f'upperleg01.{S}'] = moves[f'upperleg02.{S}'] = thigh
        moves[f'lowerleg01.{S}'] = moves[f'lowerleg02.{S}'] = shin
        foot = Move(a0, a1, np.eye(3), frame([0.985, -0.10, 0.14 * sd], [0, 1, 0]))
        for name in names:
            if name.endswith('.' + S) and name.startswith(('foot', 'toe')):
                moves[name] = foot
    out = np.zeros((len(rest), 3))
    total = np.zeros(len(rest))
    for i, name in enumerate(names):
        w = (h.W * (h.J == i)).sum(1)
        m = w > 0
        if m.any():
            out[: len(w)][m] += w[m, None] * moves.get(name, head)(rest[: len(w)][m])
            total[: len(w)][m] += w[m]
    ok = total > 0
    out[ok] /= total[ok, None]
    return h, rest, out, moves, ok

