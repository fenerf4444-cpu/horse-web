"""The relief of a real sculpture, laid over the muscles that relief.py draws: "1801005 - Ping Pong" by Arty Lobster
(https://sketchfab.com/3d-models/1801005-ping-pong-f753ec2a20c24063ac0b9bccd04329b2), CC BY 4.0, here from the open Objaverse
archive. The sculpture stands still and is built like a riding horse, so only what lies under its skin is taken: seen from
the side, warped landmark by landmark onto our galloper, without its overall roundness, which our model has of its own."""
import json, struct, urllib.request
from pathlib import Path
import numpy as np
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import binary_erosion, distance_transform_edt, gaussian_filter, map_coordinates, median_filter

URL = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-115/f753ec2a20c24063ac0b9bccd04329b2.glb'
HEIGHT = 1.98
# From the sculpture, metres with the hooves on the ground, to the bind pose of thoroughbred.bin
MARKS = np.array([
    (1.13, 1.44, 1.62, 1.46), (1.05, 1.36, 1.57, 1.33), (.95, 1.70, 1.366, 1.631), (.82, 1.87, 1.20, 1.80), (.74, 1.56, 1.14, 1.44), (.97, 1.77, 1.35, 1.73),
    (1.05, 1.60, 1.50, 1.60), (.93, 1.47, 1.36, 1.40), (.83, 1.65, 1.24, 1.58), (.50, 1.76, .90, 1.73), (.62, 1.40, .90, 1.30), (.54, 1.15, .70, 1.12),
    (.54, 1.00, .68, 1.00), (.10, 1.47, .42, 1.62), (-.20, 1.40, .00, 1.55), (-.45, 1.42, -.22, 1.58), (-.55, 1.44, -.35, 1.585), (-.85, 1.42, -.73, 1.50),
    (-1.0, 1.15, -.80, 1.20), (-.92, .88, -.68, .90), (-.58, .94, -.26, 1.01), (-.20, .80, .05, .90), (.15, .83, .30, .86), (.17, .93, .33, .92), (.40, .80, .56, .88),
    (.19, .43, .44, .56), (.14, .29, .43, .37), (.11, .16, .43, .17), (.17, .04, .53, .04), (.23, .65, .45, .75),
    (-.84, .50, -.66, .60), (-.79, .30, -.65, .37), (-.77, .13, -.66, .17), (-.66, .04, -.55, .04), (-.78, .70, -.55, .78), (-.67, .70, -.45, .78)])


def load(cache):
    if not cache.exists(): cache.parent.mkdir(parents=True, exist_ok=True); cache.write_bytes(urllib.request.urlopen(URL).read())
    b = cache.read_bytes(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); B = b[28 + n:]
    def acc(i, c, t):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.ndarray((a['count'], c), t, B, o, (v.get('byteStride', 4 * c), 4))
    V, T, k = [], [], 0
    for m in j['meshes']:
        p = m['primitives'][0]; q = acc(p['attributes']['POSITION'], 3, '<f4').astype(float); V.append(q); T.append(acc(p['indices'], 1, '<u4').reshape(-1, 3).astype(int) + k); k += len(q)
    V = np.vstack(V); s = HEIGHT / V[:, 2].max()
    return np.c_[(-V[:, 1] - 73.6) * s, V[:, 2] * s, (V[:, 0] - 18.7) * s], np.vstack(T)


def relief(X, Y, cache):
    """Height of the sculpture's muscles at every point of our side view, in metres, and how far it can be trusted, 0 to 1."""
    V, T = load(cache); px = X[0, 1] - X[0, 0]; w, h = 1060, 800; x0, y1 = -1.34, 2.
    D = np.full((h, w), -9.)
    for u in np.linspace(0, 1, 6):
        for v in np.linspace(0, 1 - u, max(1, round((1 - u) * 5) + 1)):
            q = V[T[:, 0]] * (1 - u - v) + V[T[:, 1]] * u + V[T[:, 2]] * v
            np.maximum.at(D, (((y1 - q[:, 1]) / px).astype(int).clip(0, h - 1), ((q[:, 0] - x0) / px).astype(int).clip(0, w - 1)), q[:, 2])
    body = D > -8; D = D[tuple(distance_transform_edt(~body, return_distances=False, return_indices=True))]; D = gaussian_filter(median_filter(D, 5), .8)
    # Without the roundness of the body; the finer the part, the smaller what counts as detail
    def detail(s):
        m = gaussian_filter(body * 1., s); return D - gaussian_filter(np.where(body, D, 0), s) / np.maximum(m, 1e-3)
    gx, gy = np.gradient(gaussian_filter(D, 3)); steep = np.hypot(gx, gy) / px
    gone = np.minimum(distance_transform_edt(binary_erosion(body, iterations=3)) / 9, 1) * np.clip((1.5 - steep) / .7, 0, 1)
    to = RBFInterpolator(MARKS[:, 2:], MARKS[:, :2], kernel='thin_plate_spline', smoothing=1e-4)
    s = to(np.c_[X[::4, ::4].ravel(), Y[::4, ::4].ravel()]).reshape(*X[::4, ::4].shape, 2)
    r, c = np.mgrid[0:X.shape[0], 0:X.shape[1]] / 4.; s = [map_coordinates(s[..., i], [r, c], order=1, mode='nearest') for i in (0, 1)]
    at = [(y1 - s[1]) / px, (s[0] - x0) / px]
    take = lambda a: map_coordinates(a, at, order=1, mode='constant')
    fine = np.maximum(np.clip((1.0 - Y) / .2, 0, 1), np.clip((X - 1.12) / .1, 0, 1))
    return take(detail(16)) * (1 - fine) + take(detail(9)) * fine, take(gone)
