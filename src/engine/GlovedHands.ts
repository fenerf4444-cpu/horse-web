import * as THREE from 'three';

/**
 * The rider's own hands as seen from the saddle: closed fists with every finger wrapped round the rein.
 * The hands of the body model are made for a camera metres away; these are carved from a distance field
 * once, at millimetre detail, and carried by the wrist bones.
 *
 * Hand space: wrist at the origin, +x along the forearm to the knuckles, +y out of the back of the hand,
 * the thumb on the -z side (a right hand).
 */
type P3 = [number, number, number];

interface Bone {
  a: P3;
  b: P3;
  ra: number;
  rb: number;
  /** Which part it belongs to; parts meet in a crease, pieces of one part flow into each other. */
  part: number;
}

const BACK = 0;
const THUMB = 5;
const WRIST = 6;

const BONES: Bone[] = [];
const bone = (part: number, a: P3, b: P3, ra: number, rb: number) => BONES.push({ part, a, b, ra, rb });

// Back of the hand: four rays from the wrist to the knuckles
const KNUCKLES: P3[] = [[0.086, 0.006, -0.0315], [0.0895, 0.0085, -0.0105], [0.0865, 0.0065, 0.0105], [0.079, 0.002, 0.03]];
KNUCKLES.forEach((k, i) => {
  bone(BACK, [0.006, -0.002, -0.015 + i * 0.0105], [k[0] - 0.006, k[1] - 0.0035, k[2]], 0.0165, 0.0122);
  const size = [1, 1.04, 0.98, 0.86][i];
  const p1: P3 = [k[0] + 0.0305 * size, k[1] - 0.0145 * size, k[2] * 0.97];
  const p2: P3 = [p1[0] - 0.0035, p1[1] - 0.0265 * size, p1[2]];
  const p3: P3 = [p2[0] - 0.0245 * size, p2[1] - 0.0015, p2[2]];
  bone(1 + i, k, p1, 0.0118 * size, 0.0104 * size);
  bone(1 + i, p1, p2, 0.0106 * size, 0.0098 * size);
  bone(1 + i, p2, p3, 0.0098 * size, 0.0088 * size);
});
// Heel of the palm behind the fingertips
bone(BACK, [0.03, -0.019, -0.012], [0.055, -0.021, 0.016], 0.015, 0.015);
// The thumb lies along the rein and presses it on the first finger
bone(THUMB, [0.018, -0.01, -0.026], [0.052, -0.017, -0.047], 0.0155, 0.0128);
bone(THUMB, [0.052, -0.017, -0.047], [0.083, -0.021, -0.0435], 0.0122, 0.0112);
bone(THUMB, [0.083, -0.021, -0.0435], [0.103, -0.02, -0.034], 0.0108, 0.0092);
// Wrist, wider than it is thick
for (const z of [-0.011, 0, 0.011]) bone(WRIST, [-0.052, -0.004, z], [0.012, -0.002, z], 0.0195, 0.018);

const PARTS = 7;
const near = new Float32Array(PARTS);

const segment = (x: number, y: number, z: number, s: Bone) => {
  const ax = x - s.a[0], ay = y - s.a[1], az = z - s.a[2];
  const bx = s.b[0] - s.a[0], by = s.b[1] - s.a[1], bz = s.b[2] - s.a[2];
  const t = Math.min(1, Math.max(0, (ax * bx + ay * by + az * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(ax - bx * t, ay - by * t, az - bz * t) - (s.ra + (s.rb - s.ra) * t);
};

const melt = (a: number, b: number, k: number) => {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/** Signed distance to the glove. */
function glove(x: number, y: number, z: number): number {
  near.fill(1);
  for (const s of BONES) near[s.part] = melt(near[s.part], segment(x, y, z, s), 0.006);
  // Cuts between the fingers stay sharp, the webbing over the knuckles is soft
  let fingers = near[1];
  for (let i = 2; i <= 4; i++) fingers = melt(fingers, near[i], 0.0016);
  let d = melt(near[BACK], fingers, 0.009);
  d = melt(d, near[THUMB], 0.007);
  d = melt(d, near[WRIST], 0.02);
  if (y > -0.004) {
    // Three raised seams on the back of the hand
    for (let i = 0; i < 3; i++) {
      const u = (x - 0.024) / 0.05;
      if (u < 0 || u > 1) continue;
      const line = -0.0105 + i * 0.0105 + (-0.0105 + i * 0.0105) * u;
      const w = Math.abs(z - line);
      if (w < 0.0022) d -= 0.0011 * (1 - (w / 0.0022) ** 2) * Math.min(1, 5 * Math.min(u, 1 - u));
    }
  }
  // Turned-back cuff with its strap
  if (x < -0.012) {
    const lip = Math.min(1, (-0.012 - x) / 0.004) * Math.min(1, Math.max(0, (x + 0.046) / 0.004));
    d -= 0.0032 * lip;
  }
  return d;
}

/** Naive surface nets over the hand's box. */
function carve(step: number): THREE.BufferGeometry {
  const lo: P3 = [-0.06, -0.05, -0.07];
  const hi: P3 = [0.136, 0.034, 0.05];
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / step) + 1);
  const at = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k);
  const grid = new Float32Array(n[0] * n[1] * n[2]).fill(1);
  // Coarse blocks first: most of the box is far from the glove
  const B = 4;
  const reach = step * B * 0.9 + 0.006;
  for (let k = 0; k < n[2]; k += B) for (let j = 0; j < n[1]; j += B) for (let i = 0; i < n[0]; i += B) {
    const c = glove(lo[0] + (i + 1.5) * step, lo[1] + (j + 1.5) * step, lo[2] + (k + 1.5) * step);
    const far = Math.abs(c) > reach;
    for (let kk = k; kk < Math.min(n[2], k + B); kk++) for (let jj = j; jj < Math.min(n[1], j + B); jj++) for (let ii = i; ii < Math.min(n[0], i + B); ii++) {
      grid[at(ii, jj, kk)] = far ? c : glove(lo[0] + ii * step, lo[1] + jj * step, lo[2] + kk * step);
    }
  }
  const pos: number[] = [];
  const cell = new Int32Array(grid.length).fill(-1);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let sx = 0, sy = 0, sz = 0, hits = 0;
    const corner = (q: number) => grid[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))];
    for (let q = 0; q < 8; q++) for (let axis = 1; axis < 8; axis <<= 1) {
      if (q & axis) continue;
      const a = corner(q), b = corner(q | axis);
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      sx += (q & 1) + (axis === 1 ? t : 0);
      sy += ((q >> 1) & 1) + (axis === 2 ? t : 0);
      sz += (q >> 2) + (axis === 4 ? t : 0);
      hits++;
    }
    if (!hits) continue;
    cell[at(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / hits) * step, lo[1] + (j + sy / hits) * step, lo[2] + (k + sz / hits) * step);
  }
  const index: number[] = [];
  const stride = [1, n[0], n[0] * n[1]];
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const o = at(i, j, k);
    for (let axis = 0; axis < 3; axis++) {
      const inside = grid[o] < 0;
      if (inside === grid[o + stride[axis]] < 0) continue;
      const u = stride[(axis + 1) % 3], v = stride[(axis + 2) % 3];
      const q = [cell[o - u - v], cell[o - v], cell[o], cell[o - u]];
      if (q.some((c) => c < 0)) continue;
      if (inside) index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      else index.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  const nor = new Float32Array(pos.length);
  /** x: open sky at this spot, y: 0 leather, 1 strap, 2 grip on the inside of the fingers. */
  const data = new Float32Array((pos.length / 3) * 2);
  const e = 0.0012;
  for (let v = 0; v < pos.length / 3; v++) {
    const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    const g = new THREE.Vector3(glove(x + e, y, z) - glove(x - e, y, z), glove(x, y + e, z) - glove(x, y - e, z), glove(x, y, z + e) - glove(x, y, z - e)).normalize();
    g.toArray(nor, v * 3);
    const open = (r: number) => Math.min(1, Math.max(0, glove(x + g.x * r, y + g.y * r, z + g.z * r) / r));
    data[v * 2] = open(0.004) * 0.45 + open(0.012) * 0.55;
    data[v * 2 + 1] = x < -0.014 && x > -0.046 ? 1 : y < -0.022 && x > 0.05 ? 2 : 0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aGlove', new THREE.BufferAttribute(data, 2));
  geo.setIndex(index);
  return geo;
}

let right: THREE.BufferGeometry | null = null;
let left: THREE.BufferGeometry | null = null;

function shapes() {
  if (!right || !left) {
    right = carve(0.0022);
    left = right.clone();
    // The other hand is its mirror image
    for (const name of ['position', 'normal']) {
      const a = left.getAttribute(name);
      for (let i = 0; i < a.count; i++) a.setZ(i, -a.getZ(i));
    }
    const ix = left.getIndex()!;
    for (let i = 0; i < ix.count; i += 3) {
      const b = ix.getX(i + 1);
      ix.setX(i + 1, ix.getX(i + 2));
      ix.setX(i + 2, b);
    }
  }
  return [left, right] as const;
}

export interface GlovedHands {
  /** Left, right. Placed by the pose solver. */
  hands: [THREE.Mesh, THREE.Mesh];
  dispose: () => void;
}

/** Pale race gloves with a strap in the colours of the stable. */
export function createGlovedHands(strapHex: string): GlovedHands {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStrap = { value: new THREE.Color(strapHex) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aGlove; varying vec2 vGlove; varying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vGlove = aGlove; vAt = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec2 vGlove; varying vec3 vAt; uniform vec3 uStrap;
        float gHash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float gNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(mix(mix(gHash(i), gHash(i + vec3(1,0,0)), f.x), mix(gHash(i + vec3(0,1,0)), gHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(gHash(i + vec3(0,0,1)), gHash(i + vec3(1,0,1)), f.x), mix(gHash(i + vec3(0,1,1)), gHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float strap = 1. - smoothstep(.0, .5, abs(vGlove.y - 1.));
        float grip = smoothstep(1.4, 1.9, vGlove.y);
        float worn = gNoise(vAt * 180.);
        vec3 hide = vec3(.56, .55, .53) * (.86 + .2 * worn);
        // Dust and rein grease settle where the leather bends
        hide = mix(hide * vec3(.46, .41, .36), hide, smoothstep(.15, .85, vGlove.x + .18 * (worn - .5)));
        hide = mix(hide, vec3(.045, .042, .04), grip);
        hide = mix(hide, uStrap * (.8 + .25 * worn), strap);
        diffuseColor.rgb = hide * mix(.34, 1., smoothstep(.0, .75, vGlove.x));`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          float h = (gNoise(vAt * 900.) * .35 + gNoise(vAt * vec3(150., 260., 210.)) * .65) * .0009;
          vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition);
          vec3 r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1);
          vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          normal = normalize(abs(det) * normal + grad);
        }`);
  };
  material.customProgramCacheKey = () => 'hrs-glove-1';
  const [l, r] = shapes();
  const make = (g: THREE.BufferGeometry, name: string) => {
    const m = new THREE.Mesh(g, material);
    m.name = name;
    m.matrixAutoUpdate = false;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = true;
    m.visible = false;
    return m;
  };
  return { hands: [make(l, 'ownHandL'), make(r, 'ownHandR')], dispose: () => material.dispose() };
}
