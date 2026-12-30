import * as THREE from 'three';
import { ForelockId, HorseLook, ManeId, TIES } from '../data/look';
import type { CharmStyle } from '../types/game';
import type { RigUniforms } from './RaceMaterials';

/**
 * Manes, forelocks and ornaments, grown on the crest and the forehead of the sculpted horse. Everything is modelled in
 * the bind pose and carried by the bones of neck and head, so it follows every pose without being animated itself.
 */

type V3 = THREE.Vector3;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

function randomFrom(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/* ------------------------------------------------------------ the skin the hair lies on */

const STEP = 0.01;
const X0 = 0.2;
const NX = 150;
const Y0 = 0.9;
const NY = 100;
const Z0 = -0.2;
const NZ = 41;

interface Skin {
  /** Height of the topline at x, z. */
  top: (x: number, z: number) => number;
  /** How far the neck reaches out to one side at x, y; negative above the crest. */
  side: (x: number, y: number, right: boolean) => number;
  /** Bones and weights of the skin nearest to a point. */
  weights: (p: V3) => { index: number[]; weight: number[] };
}
const skins = new WeakMap<THREE.BufferGeometry, Skin>();

function skinOf(body: THREE.BufferGeometry): Skin {
  const known = skins.get(body);
  if (known) return known;
  const pos = body.getAttribute('position');
  const index = body.getIndex()!;
  const ji = body.getAttribute('skinIndex');
  const jw = body.getAttribute('skinWeight');
  const top = new Float32Array(NX * NZ).fill(-1);
  const sides = [new Float32Array(NX * NY).fill(-1), new Float32Array(NX * NY).fill(-1)];
  const p = [v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0)];
  /** Draws a triangle into a grid, keeping the outermost value. */
  const raster = (grid: Float32Array, columns: number, u: (q: V3) => number, w: (q: V3) => number, value: (q: V3) => number) => {
    const [a, b, c] = p;
    const [ua, ub, uc] = [u(a), u(b), u(c)];
    const [wa, wb, wc] = [w(a), w(b), w(c)];
    const det = (ub - ua) * (wc - wa) - (uc - ua) * (wb - wa);
    if (Math.abs(det) < 1e-9) return;
    for (let i = Math.max(0, Math.ceil(Math.min(ua, ub, uc))); i <= Math.min(NX - 1, Math.max(ua, ub, uc)); i++) {
      for (let j = Math.max(0, Math.ceil(Math.min(wa, wb, wc))); j <= Math.min(columns - 1, Math.max(wa, wb, wc)); j++) {
        const s = ((i - ua) * (wc - wa) - (uc - ua) * (j - wa)) / det;
        const t = ((ub - ua) * (j - wa) - (i - ua) * (wb - wa)) / det;
        if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
        const k = i * columns + j;
        grid[k] = Math.max(grid[k], value(a) + s * (value(b) - value(a)) + t * (value(c) - value(a)));
      }
    }
  };
  const gx = (q: V3) => (q.x - X0) / STEP;
  for (let i = 0; i < index.count; i += 3) {
    // Ears stand in the way of nothing that grows here
    if ([0, 1, 2].some((k) => ji.getX(index.getX(i + k)) === 7 || ji.getX(index.getX(i + k)) === 8)) continue;
    for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, index.getX(i + k));
    if (Math.max(p[0].x, p[1].x, p[2].x) < X0) continue;
    raster(top, NZ, gx, (q) => (q.z - Z0) / STEP, (q) => q.y);
    raster(sides[0], NY, gx, (q) => (q.y - Y0) / STEP, (q) => -q.z);
    raster(sides[1], NY, gx, (q) => (q.y - Y0) / STEP, (q) => q.z);
  }
  const read = (grid: Float32Array, columns: number, u: number, w: number) => {
    const fu = clamp(u, 0, NX - 1.001);
    const fw = clamp(w, 0, columns - 1.001);
    const i = Math.floor(fu);
    const j = Math.floor(fw);
    const [a, b, c, d] = [grid[i * columns + j], grid[(i + 1) * columns + j], grid[i * columns + j + 1], grid[(i + 1) * columns + j + 1]];
    if (Math.min(a, b, c, d) <= -0.9) return Math.max(a, b, c, d);
    return lerp(lerp(a, b, fu - i), lerp(c, d, fu - i), fw - j);
  };
  const near: number[] = [];
  for (let i = 0; i < pos.count; i++) if (pos.getX(i) > 0.25 && pos.getY(i) > 0.95) near.push(i);
  const skin: Skin = {
    top: (x, z) => read(top, NZ, (x - X0) / STEP, (z - Z0) / STEP),
    side: (x, y, right) => read(sides[right ? 1 : 0], NY, (x - X0) / STEP, (y - Y0) / STEP),
    weights: (q) => {
      let best = near[0];
      let least = Infinity;
      for (const i of near) {
        const d = (pos.getX(i) - q.x) ** 2 + (pos.getY(i) - q.y) ** 2 + (pos.getZ(i) - q.z) ** 2;
        if (d < least) {
          least = d;
          best = i;
        }
      }
      return { index: [0, 1, 2, 3].map((k) => ji.getComponent(best, k)), weight: [0, 1, 2, 3].map((k) => jw.getComponent(best, k)) };
    },
  };
  skins.set(body, skin);
  return skin;
}

/* ------------------------------------------------------------ building */

type Weights = ReturnType<Skin['weights']>;
const HEAD: Weights = { index: [6, 0, 0, 0], weight: [1, 0, 0, 0] };

/** Vertices of one skinned mesh while it is being put together. */
class Shaper {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  /** Cards: rootiness, chance, tail. Solids: how far it hangs, chance, plaited. All 0 to 255. */
  readonly data: number[] = [];
  readonly color: number[] = [];
  readonly si: number[] = [];
  readonly sw: number[] = [];
  readonly idx: number[] = [];

  get count() {
    return this.pos.length / 3;
  }

  vertex(p: V3, n: V3, u: number, v: number, data: [number, number, number], w: Weights, c?: THREE.Color) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.data.push(...data.map((d) => clamp(Math.round(d * 255), 0, 255)), 0);
    this.si.push(...w.index);
    this.sw.push(...w.weight);
    if (c) this.color.push(c.r, c.g, c.b);
  }

  geometry(sphere: THREE.Sphere): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aData', new THREE.BufferAttribute(new Uint8Array(this.data), 4));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(this.si), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    if (this.color.length > 0) g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setIndex(this.idx);
    g.boundingSphere = sphere.clone();
    return g;
  }

  /** A flat lock of hair along a line. `end` below 1 cuts it off square before the tips thin out. */
  card(line: V3[], across: V3, width: number, w: Weights, rnd: () => number, blow = 1, end = 1, facing?: V3) {
    const first = this.count;
    const column = Math.floor(rnd() * 4) / 4;
    const chance = rnd();
    const normal = v3(0, 0, 0);
    const along = v3(0, 0, 0);
    line.forEach((p, i) => {
      along.subVectors(line[Math.min(i + 1, line.length - 1)], line[Math.max(i - 1, 0)]).normalize();
      normal.crossVectors(across, along).normalize();
      // Hair on the right side looks right, on the left side left, on the crest up
      if (normal.z * p.z < 0 || (Math.abs(p.z) < 0.01 && normal.y < 0)) normal.negate();
      if (facing) normal.copy(facing);
      const k = i / (line.length - 1);
      for (const e of [-1, 1]) {
        this.vertex(p.clone().addScaledVector(across, (e * width) / 2), normal, column + (e > 0 ? 0.25 : 0), k * end, [k * blow, chance, 0], w);
      }
      if (i > 0) {
        const v = first + i * 2;
        this.idx.push(v - 2, v - 1, v, v, v - 1, v + 1);
      }
    });
  }

  /** A round strand along a line; `plaits` greater than 0 braids it. */
  tube(line: V3[], radius: (k: number) => number, color: THREE.Color, w: Weights | ((p: V3) => Weights), o: { sides?: number; plaits?: number; hang?: number; flat?: number } = {}) {
    const { sides = 6, plaits = 0, hang = 0, flat = 1 } = o;
    const first = this.count;
    const t = v3(0, 0, 0);
    const a = v3(0, 0, 0);
    const b = v3(0, 0, 0);
    const n = v3(0, 0, 0);
    line.forEach((p, i) => {
      const k = i / (line.length - 1);
      t.subVectors(line[Math.min(i + 1, line.length - 1)], line[Math.max(i - 1, 0)]).normalize();
      a.crossVectors(t, Math.abs(t.z) > 0.8 ? v3(0, 1, 0) : v3(0, 0, 1)).normalize();
      b.crossVectors(t, a).normalize();
      const weights = typeof w === 'function' ? w(p) : w;
      for (let s = 0; s <= sides; s++) {
        const angle = (s / sides) * Math.PI * 2;
        n.copy(a).multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle) * flat);
        // The three strands bulge out in turn, left and right
        const bulge = plaits > 0 ? 1 + 0.22 * Math.sin(k * plaits * Math.PI * 2 + (Math.cos(angle) > 0 ? 0 : Math.PI)) : 1;
        const at = p.clone().addScaledVector(n, radius(k) * bulge);
        this.vertex(at, n.clone().normalize(), s / sides, k * Math.max(1, plaits), [hang * k, 0.5, plaits > 0 ? 1 : 0], weights, color);
      }
      if (i > 0) {
        for (let s = 0; s < sides; s++) {
          const v = first + i * (sides + 1) + s;
          this.idx.push(v - sides - 1, v - sides, v, v, v - sides, v + 1);
        }
      }
    });
  }

  ball(c: V3, r: V3, color: THREE.Color, w: Weights, o: { plaited?: boolean; hang?: number; rings?: number } = {}) {
    const rings = o.rings ?? 6;
    const first = this.count;
    const cols = rings * 2;
    for (let i = 0; i <= rings; i++) {
      const th = (i / rings) * Math.PI;
      for (let j = 0; j <= cols; j++) {
        const ph = (j / cols) * Math.PI * 2;
        const n = v3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
        this.vertex(n.clone().multiply(r).add(c), n.clone().divide(r).normalize(), j / cols, (i / rings) * 3, [o.hang ?? 0, 0.5, o.plaited ? 1 : 0], w, color);
        if (i > 0 && j > 0) {
          const v = first + i * (cols + 1) + j;
          this.idx.push(v - cols - 2, v - cols - 1, v - 1, v - 1, v - cols - 1, v);
        }
      }
    }
  }
}

/* ------------------------------------------------------------ manes */

const WITHERS = 0.4;
const POLL = 1.17;
const RIGHT = 1;

/** The way a lock takes over the crest and down the side of the neck. */
function drape(skin: Skin, x0: number, side: number, length: number, o: { points?: number; back?: number; lay?: number; wave?: number; phase?: number; from?: number; off?: number } = {}): V3[] {
  const { points = 7, back = 0.3, lay = 0.012, wave = 0, phase = 0, from = 0, off = 0 } = o;
  const crest = skin.top(x0, 0);
  const line: V3[] = [];
  for (let i = 0; i < points; i++) {
    const s = from + (i / (points - 1)) * length;
    const over = Math.min(1, s / 0.035);
    const x = x0 - back * s + wave * Math.sin(s * 46 + phase) * Math.min(1, s * 9);
    const y = crest + 0.008 * Math.sin(over * Math.PI * 0.6) - Math.max(0, s - 0.012);
    const wall = Math.max(0, skin.side(x, y, side > 0));
    line.push(v3(x, y, side * (Math.max(0.003 + 0.02 * over, wall) + lay * over + off * s + wave * 0.35 * Math.sin(s * 38 + phase * 2) * over)));
  }
  return line;
}

const ALONG = v3(0.88, 0.47, 0).normalize();

function growMane(style: ManeId, skin: Skin, cards: Shaper, solids: Shaper, hair: THREE.Color, tie: THREE.Color, rnd: () => number) {
  const at = (k: number) => lerp(WITHERS, POLL, k);
  const root = (x: number) => skin.weights(v3(x, skin.top(x, 0), 0));
  const fall = (n: number, side: (i: number) => number, length: (k: number) => number, width: number, o: Parameters<typeof drape>[4], blow = 1, end = 1) => {
    for (let i = 0; i < n; i++) {
      const k = (i + rnd()) / n;
      const x = at(k);
      cards.card(drape(skin, x, side(i), length(k) * (0.82 + 0.3 * rnd()), { ...o, lay: (o?.lay ?? 0.012) * (0.4 + 1.1 * rnd()), phase: Math.floor(k * 13) * 1.7 + rnd() * 0.8 }), ALONG, width * (0.8 + 0.5 * rnd()), root(x), rnd, blow, end);
    }
  };
  /** Short hair that runs from the crest into whatever has been tied. */
  const gathered = (n: number, length: number) => fall(n, () => RIGHT, () => length, 0.036, { points: 4, lay: 0.004, back: 0.12 }, 0.12, 0.55);
  const tassel = (p: V3, w: Weights, length: number) => {
    for (let i = 0; i < 3; i++) {
      const line = [0, 1, 2, 3].map((j) => v3(p.x - 0.012 * j * (0.4 + rnd()), p.y - (length * j) / 3, p.z + Math.sign(p.z || 1) * 0.003 * (i + 1)));
      cards.card(line, ALONG, 0.022 + 0.012 * rnd(), w, rnd, 0.9);
    }
  };
  switch (style) {
    case 'loose':
      // Under the sculpted locks a full head of hair: a long layer against the neck, a finer one over it, wisps along the crest
      fall(150, (i) => (i % 13 === 0 ? -RIGHT : RIGHT), (k) => lerp(0.17, 0.27, Math.sin(k * Math.PI)), 0.046, { points: 9, back: 0.3, lay: 0.012, wave: 0.005, off: 0.14 }, 0.75);
      fall(130, (i) => (i % 7 === 0 ? -RIGHT : RIGHT), (k) => lerp(0.13, 0.23, Math.sin(k * Math.PI)), 0.03, { points: 9, back: 0.42, lay: 0.022, wave: 0.009, off: 0.2 }, 1);
      break;
    case 'wavy':
      fall(150, (i) => (i % 9 === 0 ? -RIGHT : RIGHT), (k) => lerp(0.21, 0.27, Math.sin(k * Math.PI)), 0.044, { points: 11, back: 0.26, lay: 0.02, wave: 0.012 }, 0.85, 1);
      break;
    case 'parted':
      fall(140, (i) => (i % 2 ? 1 : -1), () => 0.17, 0.044, { points: 7, back: 0.32, lay: 0.012 }, 0.9);
      break;
    case 'short':
      fall(130, (i) => (i % 8 === 0 ? -RIGHT : RIGHT), () => 0.072, 0.036, { points: 5, back: 0.4, lay: 0.012 }, 0.25, 0.8);
      break;
    case 'roached':
      for (let i = 0; i < 520; i++) {
        const k = (i + rnd()) / 520;
        const x = at(k);
        const z = (rnd() + rnd() - 1) * 0.015;
        const y = skin.top(x, 0) - 0.008;
        const h = 0.072 * (0.8 + 0.3 * rnd()) * Math.min(1, 0.45 + 5 * k, 0.55 + 7 * (1 - k));
        const lean = 0.12 + 0.2 * rnd();
        const line = [0, 0.5, 1].map((q) => v3(x - lean * h * q, y + h * q, z * (1 + 1.6 * q)));
        const turn = rnd() * 1.2 - 0.6;
        cards.card(line, v3(Math.cos(turn), 0.3, Math.sin(turn)).normalize(), 0.011 + 0.006 * rnd(), root(x), rnd, 0.1, 1, v3(-0.2, 0.75, Math.sign(z) * 0.6).normalize());
      }
      break;
    case 'braids':
      gathered(60, 0.03);
      for (let i = 0; i < 22; i++) {
        const k = (i + 0.5) / 22;
        const x = at(k);
        const w = root(x);
        const length = 0.17 * (0.92 + 0.14 * rnd()) * (k < 0.1 ? 0.75 : 1);
        const line = drape(skin, x, RIGHT, length, { points: 13, back: 0.22, lay: 0.006 });
        solids.tube(line, (q) => 0.0098 - 0.003 * q, hair, w, { plaits: 8, hang: 0.45 });
        const end = line[line.length - 1];
        solids.tube([end.clone().add(v3(0.001, 0.006, 0)), end.clone().add(v3(-0.001, -0.006, 0))], () => 0.0092, tie, w, { hang: 0.45 });
        tassel(end, w, 0.045);
      }
      break;
    case 'running': {
      gathered(110, 0.05);
      const line: V3[] = [];
      for (let i = 0; i <= 44; i++) {
        const x = lerp(POLL - 0.01, WITHERS + 0.03, i / 44);
        const y = skin.top(x, 0) - 0.036;
        line.push(v3(x, y, Math.max(0.02, skin.side(x, y, true)) + 0.009));
      }
      solids.tube(line, (q) => 0.012 + 0.007 * q, hair, skin.weights, { sides: 8, plaits: 26 });
      // The rest of the plait hangs down over the shoulder
      const start = line[line.length - 1];
      const w = skin.weights(start);
      const tail: V3[] = [];
      for (let i = 0; i <= 14; i++) {
        const s = (i / 14) * 0.17;
        const x = start.x - 0.35 * s;
        const y = start.y - s;
        tail.push(v3(x, y, Math.max(start.z, skin.side(x, y, true) + 0.012)));
      }
      solids.tube(tail, (q) => 0.018 - 0.008 * q, hair, w, { sides: 8, plaits: 6, hang: 0.55 });
      const end = tail[14];
      solids.tube([end.clone().add(v3(0.003, 0.009, 0)), end.clone().add(v3(-0.003, -0.009, 0))], () => 0.013, tie, w, { sides: 8, hang: 0.55 });
      tassel(end, w, 0.075);
      tassel(end, w, 0.06);
      break;
    }
    case 'net': {
      const n = 19;
      gathered(50, 0.024);
      const rows = 3;
      const down = [0.012, 0.058, 0.104, 0.146];
      const node = (row: number, i: number) => {
        const x = at((i + (row % 2 ? 1 : 0.5)) / (n + 0.5));
        const line = drape(skin, x, RIGHT, down[row], { points: 5, back: 0.25, lay: 0.004 });
        return { p: line[4], w: root(x) };
      };
      for (let row = 0; row < rows; row++) {
        for (let i = 0; i < n; i++) {
          const a = node(row, i);
          for (const d of row % 2 ? [0, 1] : [-1, 0]) {
            if (i + d < 0 || i + d >= n) continue;
            const b = node(row + 1, i + d);
            const mid = a.p.clone().lerp(b.p, 0.5);
            mid.z = Math.max(mid.z, skin.side(mid.x, mid.y, true) + 0.007);
            solids.tube([a.p, mid, b.p], () => 0.0062, hair, a.w, { sides: 5, plaits: 2.5 });
          }
        }
      }
      for (let row = 1; row <= rows; row++) {
        for (let i = 0; i < n; i++) {
          const { p, w } = node(row, i);
          solids.ball(p, v3(0.0095, 0.0075, 0.0085), tie, w, { rings: 4 });
          if (row === rows) tassel(p, w, 0.06);
        }
      }
      break;
    }
    case 'buns':
      gathered(70, 0.018);
      for (let i = 0; i < 13; i++) {
        const x = at((i + 0.5) / 13);
        const w = root(x);
        const c = v3(x, skin.top(x, 0) + 0.012, 0.006);
        solids.ball(c, v3(0.019, 0.017, 0.019), hair, w, { plaited: true, rings: 7 });
        solids.tube(Array.from({ length: 11 }, (_, j) => v3(c.x + 0.0175 * Math.cos((j / 10) * Math.PI * 2), c.y - 0.009, c.z + 0.0175 * Math.sin((j / 10) * Math.PI * 2))), () => 0.0042, tie, w, { sides: 5 });
      }
      break;
  }
}

/* ------------------------------------------------------------ forelocks */

/** Forward from between the ears and down the forehead. */
function brow(skin: Skin, z0: number, length: number, o: { aside?: number; spread?: number; lay?: number; points?: number } = {}): V3[] {
  const { aside = 0, spread = 1, lay = 0.008, points = 7 } = o;
  const line: V3[] = [];
  let x = 1.222;
  const step = length / (points - 1);
  for (let i = 0; i < points; i++) {
    const k = i / (points - 1);
    const z = z0 * (1 + (spread - 1) * k) + aside * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.5);
    // Hair bridges the hollows of the forehead
    const ground = Math.max(...[-0.02, -0.01, 0, 0.01, 0.02].map((d) => skin.top(x + d, z) - Math.abs(d) * 0.35));
    line.push(v3(x, ground + lay * (0.6 + k) + 0.013 * Math.sin(Math.min(1, k * 2.4) * Math.PI), z));
    const slope = (skin.top(x + 0.012, z) - skin.top(x, z)) / 0.012;
    x += step / Math.hypot(1, clamp(slope, -3, 1));
  }
  return line;
}

function growForelock(style: ForelockId, skin: Skin, cards: Shaper, solids: Shaper, hair: THREE.Color, tie: THREE.Color, rnd: () => number) {
  const across = v3(0, 0, 1);
  const fall = (n: number, length: number, o: { root?: number; spread?: number; aside?: number; width?: number; end?: number; lay?: number } = {}) => {
    const { root = 0.056, spread = 1.7, aside = 0, width = 0.028, end = 1, lay = 0.011 } = o;
    for (let i = 0; i < n; i++) {
      const z = ((i + rnd()) / n - 0.5) * root;
      const even = end < 1 ? 1 : 0.78 + 0.32 * rnd();
      cards.card(brow(skin, z, length * even, { spread, aside: aside * (0.8 + 0.4 * rnd()), lay: lay * (0.4 + rnd()) }), across, width * (0.8 + 0.5 * rnd()), HEAD, rnd, 0.4, end);
    }
  };
  const knot = skin.top(1.225, 0);
  switch (style) {
    case 'normal':
      return fall(13, 0.17);
    case 'short':
      return fall(14, 0.12, { spread: 1.3 });
    case 'long':
      return fall(20, 0.28);
    case 'longest':
      return fall(30, 0.38, { spread: 2, width: 0.032 });
    case 'swept':
      return fall(20, 0.25, { aside: 0.062, spread: 1 });
    case 'parted':
      fall(12, 0.23, { aside: 0.058, spread: 1 });
      return fall(12, 0.23, { aside: -0.058, spread: 1 });
    case 'bushy':
      return fall(36, 0.23, { root: 0.07, spread: 1.9, width: 0.036, lay: 0.024 });
    case 'thin':
      return fall(5, 0.25, { root: 0.022, spread: 2.4, width: 0.015 });
    case 'blunt':
      return fall(30, 0.17, { root: 0.066, spread: 1.6, width: 0.034, end: 0.5, lay: 0.014 });
    case 'braid': {
      fall(9, 0.05, { spread: 0.6, end: 0.6 });
      const line = brow(skin, 0, 0.25, { lay: 0.012, points: 15 });
      solids.tube(line, (q) => 0.0135 - 0.005 * q, hair, HEAD, { plaits: 8, sides: 8, hang: 0.3 });
      const end = line[14];
      const before = line[13];
      solids.tube([before.clone().lerp(end, 0.3), end.clone().addScaledVector(end.clone().sub(before), 0.4)], () => 0.0115, tie, HEAD, { sides: 8, hang: 0.3 });
      const way = end.clone().sub(before).normalize();
      for (let i = 0; i < 3; i++) cards.card([0, 1, 2].map((j) => end.clone().addScaledVector(way, 0.022 * j).add(v3(0, 0.002, (i - 1) * 0.003 * j))), across, 0.026, HEAD, rnd, 0.4);
      return;
    }
    case 'topknot':
      fall(8, 0.04, { spread: 0.5, end: 0.6 });
      solids.tube([v3(1.236, knot - 0.004, 0), v3(1.243, knot + 0.03, 0)], (q) => 0.017 - 0.004 * q, tie, HEAD, { sides: 9 });
      for (let i = 0; i < 26; i++) {
        const angle = (i / 26) * Math.PI * 2 + rnd() * 0.2;
        const out = 0.35 + 0.75 * rnd();
        const dir = v3(Math.cos(angle) * out + 0.15, 1, Math.sin(angle) * out).normalize();
        const line = [0, 0.35, 0.7, 1].map((q) => v3(1.242, knot + 0.024, 0).addScaledVector(dir, 0.085 * q).add(v3(0, -0.035 * q * q * out, 0)));
        cards.card(line, v3(-Math.sin(angle), 0, Math.cos(angle)), 0.022, HEAD, rnd, 0.45, 1, v3(0, 1, 0));
      }
      return;
    case 'bun':
      fall(10, 0.045, { spread: 0.5, end: 0.6 });
      solids.ball(v3(1.252, knot + 0.014, 0), v3(0.026, 0.022, 0.026), hair, HEAD, { plaited: true, rings: 9 });
      solids.tube(Array.from({ length: 13 }, (_, j) => v3(1.25 + 0.024 * Math.cos((j / 12) * Math.PI * 2), knot + 0.003, 0.024 * Math.sin((j / 12) * Math.PI * 2))), () => 0.005, tie, HEAD, { sides: 5 });
      return;
  }
}

/* ------------------------------------------------------------ ornaments */

/** A loop around the neck, a little off the skin: down both sides from the crest at x, forward by `tilt` as it goes. */
function collar(skin: Skin, x: number, tilt: number, off: number, slack = 0.02): V3[] {
  const top = skin.top(x, 0);
  let low = top - 0.1;
  while (low > 0.95 && skin.side(x + tilt * (top - low), low, true) > 0.03) low -= 0.008;
  const line: V3[] = [];
  const n = 44;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = (1 - Math.cos(a)) / 2;
    const y = lerp(top + off, low - off - slack, k);
    const px = x + tilt * (top - y);
    const right = Math.sin(a) > 0;
    const wall = Math.max(0, skin.side(px, clamp(y, low + 0.012, top - 0.012), right));
    line.push(v3(px + 0.4 * slack * k, y, (right ? 1 : -1) * (wall + off) * Math.min(1, Math.abs(Math.sin(a)) * 3.2)));
  }
  return line;
}

function addCharm(style: CharmStyle, skin: Skin, solids: Shaper, primary: THREE.Color, accent: THREE.Color, rnd: () => number) {
  const color = (hex: string) => new THREE.Color(hex);
  /** Down the middle of the forehead, the given way from the poll. */
  const forehead = (way: number) => brow(skin, 0, way, { lay: 0, points: 9 })[8];
  /** The bead: a disc facing forward and up from the forehead. */
  const bead = (p: V3, size: number, w: Weights, face: V3, hang = 0) => {
    const rings: [number, string][] = [[1, '#0d3fa8'], [0.68, '#f6f8fa'], [0.46, '#4aa9e0'], [0.24, '#0b1220']];
    rings.forEach(([r, hex], i) => {
      const c = p.clone().addScaledVector(face, size * 0.16 * i);
      // Each ring is a flat button turned to look along `face`
      const line = [c.clone().addScaledVector(face, -size * 0.12), c.clone().addScaledVector(face, size * 0.1), c.clone().addScaledVector(face, size * 0.13)];
      solids.tube(line, (k) => (k < 0.9 ? size * r : 0.0001), color(hex), w, { sides: 18, hang });
    });
  };
  switch (style) {
    case 'nazar': {
      const p = forehead(0.1);
      const face = v3(0.62, 0.78, 0).normalize();
      const strap: V3[] = [];
      for (let i = 0; i <= 14; i++) {
        const z = lerp(-0.075, 0.075, i / 14);
        strap.push(v3(p.x - 0.02 + 0.02 * Math.cos((z / 0.075) * 1.5), skin.top(p.x, z) + 0.004, z));
      }
      solids.tube(strap, () => 0.0045, accent, HEAD, { sides: 6 });
      for (const z of [-0.05, -0.026, 0.026, 0.05]) solids.ball(v3(p.x, skin.top(p.x, z) + 0.009, z), v3(0.008, 0.008, 0.008), primary, HEAD, { rings: 5 });
      bead(p.clone().addScaledVector(face, 0.012), 0.026, HEAD, face);
      return;
    }
    case 'plume': {
      const base = v3(1.235, skin.top(1.235, 0) + 0.004, 0);
      solids.ball(base.clone().add(v3(0, 0.006, 0)), v3(0.017, 0.013, 0.017), accent, HEAD, { rings: 6 });
      for (let i = 0; i < 15; i++) {
        const angle = (i / 15) * Math.PI * 2;
        const out = i < 5 ? 0.12 : 0.42;
        const line = Array.from({ length: 7 }, (_, j) => {
          const q = j / 6;
          return v3(base.x + Math.cos(angle) * out * 0.12 * q - 0.055 * q * q, base.y + 0.17 * q - 0.06 * out * q * q, Math.sin(angle) * out * 0.12 * q);
        });
        solids.tube(line, (q) => 0.0012 + 0.0125 * Math.sin(Math.min(1, q * 1.08) * Math.PI) ** 0.7, i % 3 === 0 ? accent : primary, HEAD, { sides: 6, hang: 0.55, flat: 0.45 });
      }
      return;
    }
    case 'garland': {
      const line = collar(skin, 0.6, 0.32, 0.016);
      solids.tube(line, () => 0.012, color('#2f6b2c'), skin.weights, { sides: 6 });
      const way = new THREE.CatmullRomCurve3(line, true);
      for (let i = 0; i < 70; i++) {
        const c = way.getPoint((i + 0.3 * rnd()) / 70);
        const w = skin.weights(c);
        const outward = v3(0, (c.y - 1.32) * 1.2, c.z).normalize();
        c.addScaledVector(outward, 0.01).add(v3(i % 2 ? 0.013 : -0.011, 0, 0));
        const petals = i % 3 === 0 ? accent : primary;
        const size = 0.017 + 0.007 * rnd();
        for (let q = 0; q < 4; q++) {
          const angle = (q / 4) * Math.PI * 2 + rnd();
          const side = v3(-outward.y, outward.x, 0).normalize();
          const up = outward.clone().cross(side);
          solids.ball(c.clone().addScaledVector(side.lengthSq() > 0.1 ? side : v3(1, 0, 0), Math.cos(angle) * size * 0.62).addScaledVector(up, Math.sin(angle) * size * 0.62), v3(size * 0.6, size * 0.6, size * 0.6), petals, w, { rings: 3 });
        }
        solids.ball(c.clone().addScaledVector(outward, size * 0.45), v3(size * 0.38, size * 0.38, size * 0.38), color('#ffd23f'), w, { rings: 3 });
      }
      return;
    }
    case 'collar': {
      // A woven breast collar with tassels, as worn by the horses of the Anatolian plateau
      const line = collar(skin, 0.56, 0.42, 0.01);
      solids.tube(line, () => 0.011, primary, skin.weights, { sides: 6, plaits: 30 });
      const way = new THREE.CatmullRomCurve3(line, true);
      for (let i = 0; i < 17; i++) {
        const c = way.getPoint(0.17 + (0.66 * i) / 16);
        const w = skin.weights(c);
        const thread = i % 2 ? accent : primary;
        const down = [0, 1, 2, 3].map((j) => v3(c.x, c.y - 0.012 - 0.018 * j, c.z + Math.sign(c.z) * 0.006));
        solids.ball(c.clone().add(v3(0, -0.01, Math.sign(c.z) * 0.006)), v3(0.0095, 0.0095, 0.0095), accent, w, { rings: 4 });
        solids.tube(down, (q) => 0.0065 + 0.0065 * q, thread, w, { sides: 7, hang: 0.5 });
      }
      bead(way.getPoint(0.5).add(v3(0.03, 0.03, 0)), 0.026, skin.weights(way.getPoint(0.5)), v3(1, 0.05, 0).normalize());
      return;
    }
    case 'bells': {
      const line = collar(skin, 0.86, 0.1, 0.009);
      solids.tube(line, () => 0.0085, primary, skin.weights, { sides: 6 });
      const way = new THREE.CatmullRomCurve3(line, true);
      for (let i = 0; i < 15; i++) {
        const c = way.getPoint(0.2 + (0.6 * i) / 14);
        solids.ball(c.clone().add(v3(0, -0.02, Math.sign(c.z) * 0.005)), v3(0.0145, 0.0155, 0.0145), accent, skin.weights(c), { rings: 6, hang: 0.25 });
      }
      return;
    }
  }
}

/* ------------------------------------------------------------ material and assembly */

function plaitMaterial(u: RigUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: u.uTime, uSpeed: u.uSpeed, uPhase: u.uPhase });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aData; uniform float uTime, uSpeed, uPhase; varying vec2 vStrand; varying float vPlait;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vStrand = uv; vPlait = aData.z / 255.;
        float hang = aData.x / 255.; hang *= hang;
        float swing = sin(6.2832 * uPhase + position.x * 9.);
        transformed += hang * mix(vec3(.004 * sin(uTime * 1.2 + position.x * 20.), 0., .006 * sin(uTime + position.x * 14.)), vec3(-.07 + .02 * swing, .05 + .05 * swing, sign(position.z) * .03 * (1. + sin(uTime * 11. + position.x * 30.))), uSpeed);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStrand; varying float vPlait;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Strands cross over in a herringbone; fine lines follow each of them
        float arm = abs(fract(vStrand.x * 2.) - .5) * 2.;
        float weave = fract(vStrand.y + arm * .55 + step(.5, fract(vStrand.x * 2.)) * .5);
        float strand = smoothstep(0., .22, weave) * smoothstep(1., .7, weave);
        float fine = .82 + .18 * sin((vStrand.y * 5. - arm * 7.) * 6.2832);
        diffuseColor.rgb *= mix(1., (.22 + 1.15 * strand) * fine, vPlait);`);
  };
  mat.customProgramCacheKey = () => 'hrs-plait-1';
  return mat;
}

export interface Turnout {
  /** Loose hair, tail included, for the hair material. */
  hair: THREE.BufferGeometry;
  /** Braids, bands and ornaments with their own material; null when there are none. */
  solids: { geometry: THREE.BufferGeometry; material: THREE.Material } | null;
}

/** The tail, and what stays of the sculpted hair, copied into cards of our own. */
function keep(from: THREE.BufferGeometry, cards: Shaper, wanted: (tail: boolean, head: boolean) => boolean) {
  const [pos, nor, uv, data, si, sw] = ['position', 'normal', 'uv', 'aData', 'skinIndex', 'skinWeight'].map((n) => from.getAttribute(n));
  const index = from.getIndex()!;
  const moved = new Map<number, number>();
  for (let i = 0; i < index.count; i += 3) {
    const tri = [0, 1, 2].map((k) => index.getX(i + k));
    // The forelock hangs in front of the poll and moves with the head alone
    if (!tri.every((v) => wanted(data.getZ(v) > 127, pos.getX(v) > 1.19 && si.getX(v) === 6 && sw.getX(v) > 0.99))) continue;
    for (const v of tri) {
      if (!moved.has(v)) {
        moved.set(v, cards.count);
        cards.vertex(
          v3(pos.getX(v), pos.getY(v), pos.getZ(v)), v3(nor.getX(v), nor.getY(v), nor.getZ(v)), uv.getX(v), uv.getY(v),
          [data.getX(v) / 255, data.getY(v) / 255, data.getZ(v) / 255],
          { index: [0, 1, 2, 3].map((k) => si.getComponent(v, k)), weight: [0, 1, 2, 3].map((k) => sw.getComponent(v, k)) }
        );
      }
      cards.idx.push(moved.get(v)!);
    }
  }
}

/** Null for a horse as nature made it: then the sculpted hair stays as it is. */
export function turnOut(
  geometries: Record<string, THREE.BufferGeometry>, look: HorseLook, hair: THREE.Color, u: RigUniforms,
  charm?: { style: CharmStyle; primary: string; accent: string }
): Turnout | null {
  const natural = look.mane === 'loose' && look.forelock === 'normal';
  const skin = skinOf(geometries.body0);
  const cards = new Shaper();
  const solids = new Shaper();
  const rnd = randomFrom(4711);
  const tie = new THREE.Color(TIES[look.tie].hex);
  // Plaited hair lies tight and catches more light than loose hair
  const plait = hair.clone().lerp(new THREE.Color('#6b5646'), 0.16);
  {
    keep(geometries.hair, cards, (tail, head) => tail || (head ? look.forelock === 'normal' : look.mane === 'loose'));
    growMane(look.mane, skin, cards, solids, plait, tie, rnd);
    if (look.forelock !== 'normal') growForelock(look.forelock, skin, cards, solids, plait, tie, rnd);
  }
  if (charm) addCharm(charm.style, skin, solids, new THREE.Color(charm.primary), new THREE.Color(charm.accent), rnd);
  const sphere = geometries.hair.boundingSphere!;
  return {
    hair: cards.geometry(sphere),
    solids: solids.count > 0 ? { geometry: solids.geometry(sphere), material: plaitMaterial(u) } : null,
  };
}
