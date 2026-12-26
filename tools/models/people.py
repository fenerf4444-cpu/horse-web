"""Renders the story people (Cemal, Elif, Nevzat, and the two villains Rıza and Defne) as transparent portraits.

Bodies, skins, hair and clothes: MakeHuman core assets, CC0 (see human.py). Needs bpy, numpy and opencv.
Usage: python3 people.py [name ...] [--draft]
"""
import json, os, sys
import bpy, cv2
import numpy as np
from mathutils import Vector
from human import DATA, Human, macro, quads
from paths import WORK

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'people')
TMP = os.path.join(WORK, 'people')
FACE = 'expression/units/caucasian/'
H = Human()
SUIT = 'clothes/male_elegantsuit01'


# ------------------------------------------------------------------ textures (BGR, 0..1)

def read(path):
    im = cv2.imread(os.path.join(DATA, path), -1).astype(np.float32) / 255
    return im if im.shape[2] == 4 else np.dstack([im, np.ones(im.shape[:2], np.float32)])


def big(im, k=3):
    return cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC).clip(0, 1)


def suit(cloth, tie, weave):
    im = big(read('proxies/' + SUIT + '/textures/male_elegantsuit01_diffuse.png'), 4)
    c = im[..., :3]
    lum = c.mean(-1)
    y, x = np.mgrid[:2048, :2048] / 4
    knot = (x > 180) & (x < 216) & (y > 34) & (y < 94) & (c[..., 0] - c[..., 2] > 0.02) | ((x > 200) & (x < 216) & (y > 28) & (y < 44) & (lum < 0.45))
    shirt = (lum > 0.5) & ~knot
    out = np.clip(lum / 0.15, 0, 2.2)[..., None] * np.array(cloth[::-1], np.float32)
    out[knot] = (0.55 + 0.9 * lum[knot])[:, None] * np.array(tie[::-1], np.float32)
    out[shirt] = c[shirt] * [0.93, 0.97, 1.0]
    out = np.dstack([out, im[..., 3]]).astype(np.float32)
    if weave:
        n = np.random.default_rng(4).normal(size=out.shape[:2]).astype(np.float32)
        n = cv2.GaussianBlur(n, (0, 0), 1.1)
        dark = out[..., :3].mean(-1) < 0.45
        out[..., :3] *= (1 + weave * n / n.std() * dark)[..., None]
    return out.clip(0, 1)


def overalls():
    im = read('proxies/clothes/male_worksuit01/textures/male_worksuit01_diffuse.png')
    c = im[..., :3]
    white = np.clip((c.min(-1) - 0.72) / 0.2, 0, 1)[..., None]
    denim = c * [0.62, 0.55, 0.42]
    out = denim * (1 - white) + c * np.array([0.16, 0.60, 0.93]) * white
    return big(np.dstack([out, np.ones(im.shape[:2])]).astype(np.float32))


# ------------------------------------------------------------------ scene

def image(name, im):
    os.makedirs(TMP, exist_ok=True)
    path = os.path.join(TMP, name + '.png')
    cv2.imwrite(path, (im * 255).astype(np.uint8))
    return bpy.data.images.load(path)


class Stage:
    def __init__(s, spec):
        s.spec = spec
        s.v = H.morph(spec['morph'])
        s.shoulder = {d: H.joint(s.v, d + '-shoulder') for d in 'lr'}
        s.neck = H.joint(s.v, 'neck')
        s.eye = (H.joint(s.v, 'l-eye') + H.joint(s.v, 'r-eye')) / 2
        s.arm = {d: np.array([b.endswith(d.upper()) and b.startswith(('upperarm', 'lowerarm', 'wrist', 'metacarpal', 'finger')) for b in H.bones]) for d in 'lr'}
        low = ('spine', 'pelvis', 'root', 'breast', 'clavicle', 'shoulder', 'upperarm', 'lowerarm', 'wrist', 'metacarpal', 'finger', 'upperleg', 'lowerleg', 'foot', 'toe')
        s.head = np.array([0.35 if b == 'neck01' else 0.6 if b == 'neck02' else 0.85 if b == 'neck03' else 0.0 if b.startswith(low) else 1.0 for b in H.bones])
        bpy.ops.wm.read_factory_settings(use_empty=True)

    def pose(s, p, J, W):
        """Arms hang down and the head turns a little towards the reader."""
        p = p.copy()
        W = W / W.sum(1, keepdims=True)
        for d, sign in (('l', -1), ('r', 1)):
            w = (W * s.arm[d][J]).sum(1)[:, None]
            a = np.radians(s.spec.get('arms', 36)) * sign
            R = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
            p = p * (1 - w) + ((p - s.shoulder[d]) @ R.T + s.shoulder[d]) * w
        w = (W * s.head[J]).sum(1)
        yaw, nod, tilt = (np.radians(k) * w for k in s.spec['look'])
        q = p - s.neck
        x, y, z = q.T
        x, y = x * np.cos(tilt) - y * np.sin(tilt), x * np.sin(tilt) + y * np.cos(tilt)
        y, z = y * np.cos(nod) - z * np.sin(nod), y * np.sin(nod) + z * np.cos(nod)
        x, z = x * np.cos(yaw) + z * np.sin(yaw), -x * np.sin(yaw) + z * np.cos(yaw)
        return np.stack([x, y, z], 1) + s.neck

    def mesh(s, name, p, Q, UV, QUV, mat, sub=1):
        me = bpy.data.meshes.new(name)
        me.from_pydata(np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).tolist(), [], Q.tolist())
        if UV is not None:
            me.uv_layers.new().data.foreach_set('uv', UV[QUV].astype(np.float32).ravel())
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        me.materials.append(mat)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        if sub:
            m = o.modifiers.new('s', 'SUBSURF')
            m.levels = m.render_levels = sub
        return o

    def body(s, mat):
        Q, QUV = H.body_quads()
        p = s.pose(s.v, H.J, H.W)
        keep = p[Q].mean(1)
        neck = s.neck[1]
        ok = (keep[:, 1] > neck - s.spec.get('bare', 0.75)) & (np.abs(keep[:, 0]) < 1.15)
        s.mesh('body', p, Q[ok], H.UV, QUV[ok], mat, 2)

    def wear(s, path, mat, sub=1, move=None):
        folder = os.path.join(DATA, 'proxies', path)
        name = next(f for f in os.listdir(folder) if f.endswith('.json'))
        j = json.load(open(os.path.join(folder, name)))
        ref, w = np.array(j['ref_vIdxs']), np.array(j['weights'], float)
        fit = lambda v: (v[ref] * w[..., None]).sum(1)
        p = fit(s.v) + np.array(j['offsets'], float)
        # Skin follows whatever body point it is tied to.
        near = ref[np.arange(len(ref)), np.abs(w).argmax(1)]
        if move:
            p = move(p)
        Q, _, QUV = quads(j['faces'])
        return s.mesh(path, s.pose(p, H.J[near], H.W[near]), Q, np.array(j['uvs'][0]).reshape(-1, 2), QUV, mat, sub)

    def material(s, name, im=None, color=None, rough=0.6, sss=0.0, bump=None, alpha=False, spec=0.4, sheen=0.0, coat=0.0):
        mt = bpy.data.materials.new(name)
        mt.use_nodes = True
        N, L = mt.node_tree.nodes, mt.node_tree.links
        b = N['Principled BSDF']
        b.inputs['Roughness'].default_value = rough
        b.inputs['Specular IOR Level'].default_value = spec
        b.inputs['Sheen Weight'].default_value = sheen
        b.inputs['Coat Weight'].default_value = coat
        if im is not None:
            t = N.new('ShaderNodeTexImage')
            t.image = image(s.spec['name'] + '_' + name, im)
            L.new(t.outputs[0], b.inputs['Base Color'])
            if alpha:
                L.new(t.outputs[1], b.inputs['Alpha'])
        if color:
            for l in list(b.inputs['Base Color'].links):
                L.remove(l)
            b.inputs['Base Color'].default_value = (*color, 1)
        if sss:
            b.inputs['Subsurface Weight'].default_value = sss
            b.inputs['Subsurface Radius'].default_value = (1.0, 0.36, 0.2)
            b.inputs['Subsurface Scale'].default_value = 0.09
        last = None
        for scale, depth in bump or ():
            n = N.new('ShaderNodeTexNoise')
            n.inputs['Scale'].default_value = scale
            n.inputs['Detail'].default_value = 4
            co = N.new('ShaderNodeTexCoord')
            L.new(co.outputs['Object'], n.inputs['Vector'])
            u = N.new('ShaderNodeBump')
            u.inputs['Strength'].default_value = 1
            u.inputs['Distance'].default_value = depth
            L.new(n.outputs[0], u.inputs['Height'])
            if last:
                L.new(last.outputs[0], u.inputs['Normal'])
            last = u
        if last:
            L.new(last.outputs[0], b.inputs['Normal'])
        return mt

    def light(s, at, to, power, size, color):
        l = bpy.data.lights.new('l', 'AREA')
        l.energy, l.size, l.color = power, size, color
        o = bpy.data.objects.new('l', l)
        o.location = at
        o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.scene.collection.objects.link(o)

    def shoot(s, draft):
        sc = bpy.context.scene
        ex, ey, ez = s.eye[0], -s.eye[2], s.eye[1]
        w = bpy.data.worlds.new('w')
        sc.world = w
        w.use_nodes = True
        w.node_tree.nodes['Background'].inputs[0].default_value = (0.60, 0.72, 0.90, 1)
        w.node_tree.nodes['Background'].inputs[1].default_value = 0.42
        face = (ex, ey, ez - 0.4)
        s.light((-6 * s.spec['side'], ey - 8, ez + 4.5), face, 1500, 4.5, (1, 0.90, 0.77))
        s.light((7 * s.spec['side'], ey + 5, ez + 4), face, 1500, 3, (1, 0.93, 0.82))
        s.light((-6 * s.spec['side'], ey + 6, ez + 2), face, 500, 3, (0.72, 0.85, 1))
        cam = bpy.data.cameras.new('c')
        o = bpy.data.objects.new('c', cam)
        sc.collection.objects.link(o)
        sc.camera = o
        o.location = (ex, ey - 15, ez - 0.25)
        cam.sensor_fit = 'VERTICAL'
        cam.angle = 2 * np.arctan(2.42 / 15)
        o.rotation_euler = (Vector((ex, ey, ez - 0.95)) - o.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.engine = 'CYCLES'
        sc.cycles.samples = 24 if draft else 160
        sc.cycles.use_denoising = True
        sc.cycles.transparent_max_bounces = 24
        sc.render.film_transparent = True
        k = 0.5 if draft else 1
        sc.render.resolution_x, sc.render.resolution_y = int(900 * k), int(864 * k)
        sc.view_settings.view_transform = 'AgX'
        sc.view_settings.look = 'AgX - Medium High Contrast'
        sc.view_settings.exposure = 0.25
        path = os.path.join(TMP, s.spec['name'] + '_out.png')
        sc.render.image_settings.color_mode = 'RGBA'
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        im = cv2.imread(path, -1)
        if not draft:
            os.makedirs(OUT, exist_ok=True)
            cv2.imwrite(os.path.join(OUT, s.spec['name'] + '.webp'), im, [cv2.IMWRITE_WEBP_QUALITY, 86])


# ------------------------------------------------------------------ parts

def flat_cap(s, mat):
    """Tweed flat cap: a low crown pulled forward over a stiff peak."""
    top = H.joint(s.v, 'head-2')
    skull = s.v[np.unique(H.body_quads()[0])]
    skull = skull[skull[:, 1] > s.eye[1] + 0.45]
    lo, hi = skull.min(0), skull.max(0)
    c, half = (lo + hi) / 2, (hi - lo) / 2
    n, prof = 72, [(0.99, 0.02), (1.05, 0.0), (1.07, 0.08), (1.13, 0.26), (1.13, 0.42), (1.02, 0.60), (0.80, 0.76), (0.5, 0.85), (0.2, 0.88), (0.02, 0.885)]
    base, tall = s.eye[1] + 0.52, hi[1] - s.eye[1] - 0.52
    P = []
    for r, h in prof:
        for a in np.arange(n) / n * 2 * np.pi:
            front = np.cos(a)
            lean = 1 + 0.10 * max(front, 0) * min(1, h * 2)
            wob = 0.018 * np.sin(a * 5 + h * 9) * min(1, h * 3) * r
            y = base + h * (tall * 1.20 + 0.06) - (0.10 + 0.20 * h) * front * r
            P.append([c[0] + np.sin(a) * half[0] * r * 1.05 + wob, y + wob, c[2] + front * half[2] * r * 1.05 * lean])
    Q = [[i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k] for i in range(len(prof) - 1) for k in range(n)]
    start = len(P)
    m, d = 33, 7
    for side in (0, -0.045):
        for i in range(d):
            for a in np.linspace(-1.08, 1.08, m):
                out = i / (d - 1)
                reach = 0.62 * np.cos(a / 1.08 * np.pi / 2) ** 0.7 * out
                y = base + 0.02 - 0.095 * np.cos(a) - 0.30 * reach - 0.10 * (np.sin(a) ** 2) + side
                P.append([c[0] + np.sin(a) * half[0] * 1.10, y, c[2] + np.cos(a) * half[2] * 1.12 + reach])
    for sheet in range(2):
        o = start + sheet * m * d
        Q += [[o + i * m + k, o + i * m + k + 1, o + (i + 1) * m + k + 1, o + (i + 1) * m + k] for i in range(d - 1) for k in range(m - 1)]
    e = start + (d - 1) * m
    Q += [[e + k, e + k + 1, e + m * d + k + 1, e + m * d + k] for k in range(m - 1)]
    P = np.array(P)
    tie = np.full((len(P), 1), H.bones.index('head'))
    s.mesh('cap', s.pose(P, tie, np.ones((len(P), 1))), np.array(Q), None, None, mat, 1)


def hairband(s, hair, mat):
    """A cloth band over the hair from ear to ear, fitted to the hair it sits on."""
    c = s.eye + [0, -0.1, -0.62]
    lean = np.radians(-14)
    up, back = np.array([0, np.cos(lean), -np.sin(lean)]), np.array([0, np.sin(lean), np.cos(lean)])
    q = hair - c
    near = q[np.abs(q @ back) < 0.2]
    ang, rad = np.arctan2(near[:, 0], near @ up), np.hypot(near[:, 0], near @ up)
    A = np.linspace(-1.9, 1.9, 61)
    R = np.array([rad[np.abs(ang - a) < 0.14].max() for a in A])
    R = np.convolve(np.pad(R, 4, 'edge'), np.hanning(11)[1:-1] / np.hanning(11).sum(), 'valid')
    P = []
    for a, r in zip(A, R):
        for w, out in ((-0.14, -0.06), (-0.12, 0.012), (0, 0.03), (0.12, 0.012), (0.14, -0.06)):
            P.append(c + (up * np.cos(a) + np.array([1, 0, 0]) * np.sin(a)) * (r + out) + back * w)
    P = np.array(P)
    Q = np.array([[i * 5 + k, i * 5 + k + 1, i * 5 + k + 6, i * 5 + k + 5] for i in range(len(A) - 1) for k in range(4)])
    tie = np.full((len(P), 1), H.bones.index('head'))
    s.mesh('band', s.pose(P, tie, np.ones((len(P), 1))), Q, None, None, mat, 1)


def tint(path, rgb, gain=1.0):
    im = big(read('proxies/' + path), 2)
    lum = im[..., :3].mean(-1)
    seen = im[..., 3] > 0.3
    lum = lum / lum[seen].mean()
    return np.dstack([np.clip(lum ** gain, 0, 3)[..., None] * np.array(rgb[::-1]), im[..., 3]]).clip(0, 1).astype(np.float32)


PEOPLE = {
    'cemal': dict(side=1, look=(9, -5, -3), morph={
        **macro('male', 'old', 'caucasian', 'average', 'average'), 'head/head-age-more': 0.25, 'nose/nose-hump-morehump': 0.6, 'nose/nose-scale-vert-incr': 0.3,
        'cheek/l-cheek-bones-out': 0.4, 'armslegs/l-upperarm-skinny': 0.7, 'measure/measure-shoulder-decrease': 0.5, FACE + 'mouth-corner-puller': 1.35, FACE + 'mouth-retraction': 0.3, FACE + 'eye-left-slit': 0.35, FACE + 'eye-right-slit': 0.3, FACE + 'eyebrows-left-inner-up': 0.35, FACE + 'eyebrows-right-inner-up': 0.35}),
    'elif': dict(side=1, look=(10, 1, 5), bare=1.6, morph={
        **macro('female', 'young', 'caucasian', 'average', 'average'), 'head/head-oval': 0.5, 'armslegs/l-upperarm-skinny': 1.0, 'measure/measure-shoulder-decrease': 1.0, FACE + 'mouth-corner-puller': 1.4, FACE + 'mouth-retraction': 0.35, FACE + 'eyebrows-left-up': 0.3, FACE + 'eyebrows-right-up': 0.3,
        FACE + 'eye-left-slit': 0.25, FACE + 'eye-right-slit': 0.25}),
    'nevzat': dict(side=-1, look=(-11, -5, 2), morph={
        **macro('male', 'young', 'caucasian', 'average', 'max'), 'armslegs/l-upperarm-skinny': 0.5, 'measure/measure-shoulder-decrease': 0.5, 'chin/chin-prominent-more': 0.3, 'cheek/l-cheek-bones-out': 0.3, 'nose/nose-hump-morehump': 0.4,
        FACE + 'mouth-corner-puller': 0.95, 'asym/asym-mouth-1-l': 0.6, FACE + 'eyebrows-left-up': 0.6, FACE + 'eye-right-slit': 0.25}),
    # The villains: both smile too, just not with the eyes.
    'riza': dict(side=-1, look=(-10, -7, -4), morph={
        **macro('male', 'old', 'caucasian', 'max', 'max'), 'head/head-square': 0.6, 'nose/nose-hump-morehump': 0.7, 'nose/nose-scale-horiz-incr': 0.4, 'chin/chin-prominent-more': 0.4, 'armslegs/l-upperarm-skinny': 0.4,
        'measure/measure-shoulder-decrease': 0.4, FACE + 'mouth-corner-puller': 0.7, 'asym/asym-mouth-1-l': 0.9, FACE + 'eyebrows-left-down': 0.8, FACE + 'eyebrows-right-down': 0.8, FACE + 'nose-compression': 0.4,
        FACE + 'eye-left-slit': 0.55, FACE + 'eye-right-slit': 0.55}),
    'defne': dict(side=-1, look=(-12, 4, -4), morph={
        **macro('female', 'young', 'caucasian', 'average', 'average'), 'head/head-oval': 0.3, 'cheek/l-cheek-bones-out': 0.6, 'chin/chin-prominent-more': 0.2, 'armslegs/l-upperarm-skinny': 1.0, 'measure/measure-shoulder-decrease': 0.8,
        FACE + 'mouth-corner-puller': 0.75, 'asym/asym-mouth-1-l': 0.7, FACE + 'eyebrows-left-down': 0.45, FACE + 'eyebrows-right-extern-up': 0.8, FACE + 'eye-left-slit': 0.35, FACE + 'eye-right-slit': 0.35}),
}
SKIN = {'cemal': 'old_caucasian_male/textures/old_lightskinned_male_diffuse.png', 'elif': 'young_caucasian_female/textures/young_lightskinned_female_diffuse.png',
        'nevzat': 'middleage_caucasian_male/textures/middleage_lightskinned_male_diffuse.png',
        'riza': 'middleage_caucasian_male/textures/middleage_lightskinned_male_diffuse.png', 'defne': 'middleage_caucasian_female/textures/middleage_lightskinned_female_diffuse.png'}


def person(name, draft):
    s = Stage(dict(PEOPLE[name], name=name))
    skin = big(read('skins/' + SKIN[name]))
    tone = {'cemal': (0.86, 0.94, 1.0), 'elif': (0.84, 0.90, 1.0), 'nevzat': (0.86, 0.93, 1.0), 'riza': (0.78, 0.88, 0.98), 'defne': (0.92, 0.95, 1.0)}[name]
    skin[..., :3] = skin[..., :3] ** 1.12 * tone
    pores = [(26, 0.005), (9, 0.005)] if name in ('elif', 'defne') else [(26, 0.010), (7, 0.016)]
    s.body(s.material('skin', skin, rough=0.47, sss=0.5, bump=pores, spec=0.42))
    s.wear('eyes/HighPolyEyes', s.material('eyes', big(read('proxies/eyes/HighPolyEyes/textures/brown_eye.png'), 2), rough=0.06, alpha=True, spec=0.7, coat=0.6), 1)
    s.wear('eyelashes/Eyelashes01', s.material('lash', tint('eyelashes/Eyelashes01/textures/eyelashes01.png', (0.05, 0.04, 0.035)), alpha=True), 0)
    hair = {'cemal': (0.62, 0.61, 0.58), 'elif': (0.17, 0.085, 0.05), 'nevzat': (0.035, 0.032, 0.035), 'riza': (0.05, 0.045, 0.045), 'defne': (0.02, 0.016, 0.018)}[name]
    brow = {'cemal': 'eyebrow002', 'elif': 'eyebrow010', 'nevzat': 'eyebrow009', 'riza': 'eyebrow002', 'defne': 'eyebrow010'}[name]
    s.wear('eyebrows/' + brow, s.material('brow', tint(f'eyebrows/{brow}/textures/{brow}.png', [c * 0.8 for c in hair]), alpha=True), 1)
    strands = dict(rough=0.62, alpha=True, spec=0.18)
    if name == 'elif':
        mt = s.material('hair', tint('hair/long01/textures/long01_diffuse.png', hair, 1.3), **strands)
        rest = {}
        s.wear('hair/long01', mt, 1, move=lambda p: rest.setdefault('p', p))
        hairband(s, rest['p'], s.material('band', color=(0.55, 0.02, 0.025), rough=0.8, sheen=0.3))
        s.wear('clothes/male_worksuit01', s.material('cloth', overalls(), rough=0.85, bump=[(60, 0.02)], sheen=0.2), 1)
    elif name == 'defne':
        s.wear('hair/bob01', s.material('hair', tint('hair/bob01/textures/bob01_diffuse.png', hair, 1.3), **strands), 1)
        s.wear(SUIT, s.material('cloth', suit((0.15, 0.008, 0.028), (0.03, 0.03, 0.035), 0.02), rough=0.55, sheen=0.4), 1)
    elif name == 'riza':
        s.wear('hair/Full_beard', s.material('beard', tint('hair/Full_beard/textures/Full_beard_black_diff.png', hair, 0.8), **strands), 1)
        s.wear(SUIT, s.material('cloth', suit((0.022, 0.02, 0.024), (0.30, 0.22, 0.05), 0.02), rough=0.6, sheen=0.3), 1)
        s.wear('clothes/fedora_cocked', s.material('hat', color=(0.012, 0.011, 0.013), rough=0.9, bump=[(45, 0.03)], sheen=0.4), 1)
    else:
        under = s.eye[1] + 0.62 if name == 'cemal' else 99  # the cap presses the hair flat
        s.wear('hair/short04', s.material('hair', tint('hair/short04/textures/short04_diffuse.png', hair, 1.2), **strands), 1, move=lambda p: np.stack([p[:, 0], np.minimum(p[:, 1], under), p[:, 2]], 1))
        s.wear('hair/Moustache', s.material('tache', tint('hair/Moustache/textures/Moustache_black_diff.png', (0.80, 0.79, 0.76) if name == 'cemal' else hair, 0.6), **strands), 1)
        cloth = suit((0.20, 0.17, 0.10), (0.20, 0.09, 0.05), 0.16) if name == 'cemal' else suit((0.045, 0.06, 0.13), (0.42, 0.03, 0.05), 0.03)
        s.wear(SUIT, s.material('cloth', cloth, rough=0.85 if name == 'cemal' else 0.6, bump=[(70, 0.025)] if name == 'cemal' else None, sheen=0.3), 1)
    if name == 'cemal':
        flat_cap(s, s.material('cap', color=(0.085, 0.062, 0.036), rough=0.95, bump=[(45, 0.05)], sheen=0.4))
    if name == 'nevzat':
        s.wear('clothes/glasses', s.material('glasses', color=(0.012, 0.012, 0.015), rough=0.1, spec=0.8, coat=1.0), 1)
    s.shoot(draft)


if __name__ == '__main__':
    names = [a for a in sys.argv[1:] if not a.startswith('-')] or list(PEOPLE)
    for name in names:
        person(name, '--draft' in sys.argv)
