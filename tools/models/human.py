"""Real human anatomy for the jockey and the story portraits.

Base mesh, morph targets, skins, hair and clothes come from MakeHuman, whose core assets are CC0
(https://static.makehumancommunity.org/about/license.html), through the npm package makehuman-data.
"""
import json, os, subprocess
import numpy as np
from paths import WORK

ROOT = os.path.join(WORK, 'mh', 'package')
DATA = os.path.join(ROOT, 'public', 'data')


def fetch():
    if os.path.isdir(DATA):
        return
    d = os.path.join(WORK, 'mh')
    os.makedirs(d, exist_ok=True)
    name = subprocess.run(['npm', 'pack', '--silent', 'makehuman-data@0.0.2'], cwd=d, check=True, capture_output=True, text=True).stdout.split()[-1]
    subprocess.run(['tar', 'xzf', name], cwd=d, check=True)


def quads(faces):
    """three.js JSON v3 quads with a material index and one uv layer: [11, a,b,c,d, mat, ua,ub,uc,ud]."""
    f = np.array(faces).reshape(-1, 10)
    assert (f[:, 0] == 11).all()
    return f[:, 1:5], f[:, 5], f[:, 6:10]


class Human:
    def __init__(self):
        fetch()
        j = json.load(open(os.path.join(DATA, 'models', 'human_full_size.json')))
        self.base = np.array(j['vertices'], float).reshape(-1, 3)
        self.Q, self.M, self.QUV = quads(j['faces'])
        self.UV = np.array(j['uvs'][0], float).reshape(-1, 2)
        self.groups = [m['DbgName'] for m in j['materials']]
        self.bones = [b['name'].replace('____head', '') for b in j['bones']]
        self.J = np.array(j['skinIndices']).reshape(-1, 4)
        self.W = np.array(j['skinWeights'], float).reshape(-1, 4)
        names = json.load(open(os.path.join(ROOT, 'src', 'json', 'targets', 'target-list.json')))['targets']
        self.names = {k.replace('data/targets/', '').replace('.target', ''): i for i, k in enumerate(sorted(names))}  # the binary is in sorted order
        self.targets = np.memmap(os.path.join(DATA, 'targets', 'targets.bin'), '<i2', 'r').reshape(len(names), -1, 3)

    def body_quads(self, group='body'):
        return self.Q[self.M == self.groups.index(group)], self.QUV[self.M == self.groups.index(group)]

    def morph(self, weights):
        v = self.base.copy()
        for k, w in weights.items():
            both = k.startswith('l-') or '/l-' in k
            for name in ((k, k.replace('/l-', '/r-')) if both else (k,)):
                v += w * 1e-3 * self.targets[self.names[name]].astype(float)
        return v

    def joint(self, v, name):
        g = self.groups.index('joint-' + name)
        return v[np.unique(self.Q[self.M == g])].mean(0)


def macro(sex='male', age='young', race='caucasian', muscle='average', weight='average'):
    m = f'{muscle}muscle-{weight}weight'
    return {f'macrodetails/{race}-{sex}-{age}': 1.0, f'macrodetails/universal-{sex}-{age}-{m}': 1.0}
