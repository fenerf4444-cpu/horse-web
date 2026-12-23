import * as THREE from 'three';

const _c = new THREE.Color();
const _v = new THREE.Vector3();

/** Accumulates flat-shaded, vertex-coloured primitives into one draw call. */
export class MeshBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private uv: number[] = [];
  private idx: number[] = [];
  public readonly matrix = new THREE.Matrix4();

  private vertex(p: THREE.Vector3, n: THREE.Vector3, color: THREE.Color, shade: number, u = 0, v = 0) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(color.r * shade, color.g * shade, color.b * shade);
    this.uv.push(u, v);
  }

  /** Quad a-b-c-d, counter-clockwise when seen from the front. */
  quad(
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    color: THREE.ColorRepresentation,
    shade: [number, number, number, number] | number = 1,
    uv: [number, number, number, number] = [0, 0, 1, 1]
  ) {
    const pts = [a, b, c, d].map((p) => new THREE.Vector3(...p).applyMatrix4(this.matrix));
    const n = new THREE.Vector3()
      .subVectors(pts[1], pts[0])
      .cross(_v.subVectors(pts[2], pts[0]))
      .normalize();
    const s = typeof shade === 'number' ? [shade, shade, shade, shade] : shade;
    const base = this.pos.length / 3;
    _c.set(color);
    this.vertex(pts[0], n, _c, s[0], uv[0], uv[1]);
    this.vertex(pts[1], n, _c, s[1], uv[2], uv[1]);
    this.vertex(pts[2], n, _c, s[2], uv[2], uv[3]);
    this.vertex(pts[3], n, _c, s[3], uv[0], uv[3]);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  box(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    color: THREE.ColorRepresentation,
    shade = 1
  ) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2;
    const y0 = cy - sy / 2, y1 = cy + sy / 2;
    const z0 = cz - sz / 2, z1 = cz + sz / 2;
    const lo = shade * 0.82;
    const side: [number, number, number, number] = [lo, lo, shade, shade];
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color, side);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color, side);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color, side);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color, side);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color, shade);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color, shade * 0.6);
  }

  /** Smooth-shaded tube between two points. */
  tube(
    a: [number, number, number],
    b: [number, number, number],
    r0: number,
    r1: number,
    color: THREE.ColorRepresentation,
    sides = 8,
    cap = false
  ) {
    const A = new THREE.Vector3(...a).applyMatrix4(this.matrix);
    const B = new THREE.Vector3(...b).applyMatrix4(this.matrix);
    const dir = new THREE.Vector3().subVectors(B, A).normalize();
    const u = new THREE.Vector3(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0).cross(dir).normalize();
    const w = new THREE.Vector3().crossVectors(dir, u);
    const base = this.pos.length / 3;
    _c.set(color);
    const n = new THREE.Vector3();
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2;
      n.copy(u).multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t));
      this.vertex(new THREE.Vector3().copy(A).addScaledVector(n, r0), n, _c, 1);
      this.vertex(new THREE.Vector3().copy(B).addScaledVector(n, r1), n, _c, 1);
    }
    for (let i = 0; i < sides; i++) {
      const k = base + i * 2;
      this.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
    if (cap) {
      const c = this.pos.length / 3;
      this.vertex(B, dir, _c, 1);
      for (let i = 0; i <= sides; i++) {
        const t = (i / sides) * Math.PI * 2;
        n.copy(u).multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t));
        this.vertex(new THREE.Vector3().copy(B).addScaledVector(n, r1), dir, _c, 1);
      }
      for (let i = 0; i < sides; i++) this.idx.push(c, c + 1 + i, c + 2 + i);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

/** Deterministic PRNG so every visit to a track shows the same scenery. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
