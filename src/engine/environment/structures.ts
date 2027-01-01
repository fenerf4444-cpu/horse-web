import { createLandmark } from './landmarks';
import * as THREE from 'three';
import { HippodromeConfig } from '../../types/game';
import { TrackGeometryEngine } from '../TrackGeometryEngine';
import { hashString, MeshBuilder, seededRandom } from './meshBuilder';

export interface SeatSpot {
  x: number;
  y: number;
  z: number;
  shade: number;
  standing: boolean;
}

const WHITE = '#f1f1ec';
const STEEL = '#8b929a';
const RAIL_GREEN = '#0f5c40';

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** About how far apart the posts of the rails stand; the lap is divided evenly. */
export const RAIL_POST_METERS = 3.75;
/** Running rails: fat white top rail and a thin one under it, on green goose-neck posts. Split in chunks so culling works. */
export function createRails(track: TrackGeometryEngine, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const halfW = track.config.trackWidth * 0.5;
  const sides: { lat: number; lean: number }[] = [
    { lat: -halfW - 0.45, lean: 0.42 },
    { lat: halfW + 0.45, lean: -0.42 },
    { lat: -halfW - 3.6 - 13.4, lean: 0.3 },
  ];
  const total = Math.floor(track.lapLength / RAIL_POST_METERS);
  const perChunk = 20;
  for (const { lat, lean } of sides) {
    for (let c = 0; c < total; c += perChunk) {
      const b = new MeshBuilder();
      const point = (i: number, off: number, y: number): [number, number, number] => {
        const s = track.sampleCenterline((i % total) * (track.lapLength / total));
        const bank = track.getTurnBankFactor((i % total) * (track.lapLength / total)) * (lat > 0 ? 0.28 : 0);
        return [s.x + s.normalX * (lat + off), y + bank, s.z + s.normalZ * (lat + off)];
      };
      for (let i = c; i < Math.min(total, c + perChunk); i++) {
        b.tube(point(i, lean, 1.12), point(i + 1, lean, 1.12), 0.075, 0.075, WHITE, 10);
        // The sleeve that joins two lengths of rail, and the clip that carries the lower one
        const [jx, jy, jz] = point(i, lean, 1.12);
        const [kx, ky, kz] = point(i + 1, lean, 1.12);
        const reach = 0.13 / Math.hypot(kx - jx, kz - jz);
        b.tube([jx, jy, jz], [jx + (kx - jx) * reach, jy + (ky - jy) * reach, jz + (kz - jz) * reach], 0.083, 0.083, '#d3d5d2', 10, true);
        b.tube(point(i, lean * 0.3, 0.6), point(i, lean * 0.47, 0.72), 0.034, 0.034, '#c4c8c6', 6);
        b.tube(point(i, lean * 0.45, 0.66), point(i + 1, lean * 0.45, 0.66), 0.026, 0.026, WHITE, 5);
        b.tube(point(i, 0, 0), point(i, 0, 0.6), 0.06, 0.052, RAIL_GREEN, 6);
        b.tube(point(i, 0, 0.6), point(i, lean * 0.6, 0.95), 0.052, 0.045, RAIL_GREEN, 6);
        b.tube(point(i, lean * 0.6, 0.95), point(i, lean, 1.1), 0.045, 0.04, RAIL_GREEN, 5);
      }
      const m = new THREE.Mesh(b.build(), material);
      m.castShadow = true;
      m.receiveShadow = false;
      group.add(m);
    }
  }
  return group;
}

/** Where the stand is: most of it before the post, so the run home goes along a wall of people. */
function standSpan(track: TrackGeometryEngine) {
  const len = Math.min(290, track.straightLength * 0.74);
  return { len, cx: track.sampleCenterline(track.finishArcS).x - len * 0.31 };
}

/** Cantilevered grandstand; returns the seats so the crowd can fill them. */
export function createGrandstand(params: {
  track: TrackGeometryEngine;
  material: THREE.Material;
  glass: THREE.Material;
  night: boolean;
}): { group: THREE.Group; seats: SeatSpot[]; from: number; to: number; lamps: THREE.MeshBasicMaterial } {
  const { track, material, glass, night } = params;
  const hippo = track.config;
  const accent = hippo.adBoardColors[0];
  const second = hippo.adBoardColors[1];
  const group = new THREE.Group();
  const seats: SeatSpot[] = [];
  const rnd = seededRandom(hashString(hippo.id));
  const finish = track.sampleCenterline(track.finishArcS);
  const halfW = hippo.trackWidth * 0.5;
  const front = track.turnRadius + halfW + 15;
  const { len, cx } = standSpan(track);
  const curve = 9;
  const bend = (x: number) => -curve * Math.pow(Math.abs(x) / (len / 2), 2.4);
  const segs = Math.round(len / 7.7);
  const b = new MeshBuilder();
  const g = new MeshBuilder();
  const lampStrip = new MeshBuilder();

  type Row = { z: number; y: number; depth: number; rise: number; tier: number; color: string };
  const rows: Row[] = [];
  let z = front;
  let y = 1.9;
  for (let i = 0; i < 13; i++) {
    rows.push({ z, y, depth: 0.86, rise: 0.4, tier: 0, color: i % 5 === 4 ? second : accent });
    z += 0.86;
    y += 0.4;
  }
  const lowerEnd = { z, y };
  z -= 3.2;
  y += 4.4;
  const upperStart = { z, y };
  for (let i = 0; i < 14; i++) {
    rows.push({ z, y, depth: 0.84, rise: 0.56, tier: 1, color: i % 5 === 4 ? second : accent });
    z += 0.84;
    y += 0.56;
  }
  const back = z + 2.4;
  const roofY = y + 5.2;
  const roofFront = front - 5.5;

  for (let i = 0; i < segs; i++) {
    const x0 = -len / 2 + (i / segs) * len;
    const x1 = -len / 2 + ((i + 1) / segs) * len;
    const X0 = cx + x0;
    const X1 = cx + x1;
    const o0 = bend(x0);
    const o1 = bend(x1);
    // Panels are wound so that they face the track (-Z) or the sky.
    const wall = (za: number, ya: number, yb: number, color: string, lo = 1, hi = 1) =>
      b.quad([X1, ya, za + o1], [X0, ya, za + o0], [X0, yb, za + o0], [X1, yb, za + o1], color, [lo, lo, hi, hi]);
    const deck = (za: number, zb: number, ya: number, yb: number, color: string, sa = 1, sb = 1) =>
      b.quad([X0, ya, za + o0], [X0, yb, zb + o0], [X1, yb, zb + o1], [X1, ya, za + o1], color, [sa, sb, sb, sa]);
    const soffit = (za: number, zb: number, ya: number, yb: number, color: string, sa = 1, sb = 1) =>
      b.quad([X0, ya, za + o0], [X1, ya, za + o1], [X1, yb, zb + o1], [X0, yb, zb + o0], color, [sa, sa, sb, sb]);

    wall(front, 0, 1.9, '#d9d7cf', 0.8, 1);
    wall(front - 0.06, 1.3, 1.9, accent);
    b.quad([X1, 1.9, front - 0.3 + o1], [X0, 1.9, front - 0.3 + o0], [X0, 1.9, front + o0], [X1, 1.9, front + o1], WHITE);
    const aisle = i % 3 === 0;
    for (const r of rows) {
      const depthShade = r.tier === 0 ? 1 - THREE.MathUtils.clamp((r.z - upperStart.z + 3) / 7, 0, 1) * 0.45 : 1 - ((r.z - upperStart.z) / 14) * 0.38;
      deck(r.z, r.z + r.depth, r.y, r.y, '#b9b6ae', depthShade, depthShade * 0.7);
      wall(r.z + r.depth, r.y, r.y + r.rise, '#9d9a92', depthShade * 0.65, depthShade);
      const sx0 = aisle ? x0 + 1.5 : x0;
      const S0 = cx + sx0;
      const so = bend(sx0);
      // seat backs and pans
      b.quad([X1, r.y + 0.36, r.z + 0.62 + o1], [S0, r.y + 0.36, r.z + 0.62 + so], [S0, r.y + 0.82, r.z + 0.7 + so], [X1, r.y + 0.82, r.z + 0.7 + o1], r.color, depthShade * 0.95);
      b.quad([S0, r.y + 0.42, r.z + 0.24 + so], [S0, r.y + 0.4, r.z + 0.64 + so], [X1, r.y + 0.4, r.z + 0.64 + o1], [X1, r.y + 0.42, r.z + 0.24 + o1], r.color, depthShade * 1.08);
      for (let sx = sx0 + 0.35; sx < x1 - 0.2; sx += 0.56) {
        const fill = hippo.crowdBaseDensity * (r.tier === 0 ? 0.92 : 0.74) * (0.75 + 0.25 * Math.sin(sx * 0.21 + r.z));
        if (rnd() > fill) continue;
        seats.push({
          x: cx + sx + (rnd() - 0.5) * 0.12,
          y: r.y,
          z: r.z + 0.42 + bend(sx),
          shade: depthShade,
          standing: false,
        });
      }
    }
    // hospitality glass between tiers
    wall(lowerEnd.z, lowerEnd.y, lowerEnd.y + 0.7, '#e7e5de', 0.55, 0.7);
    g.quad(
      [X1, lowerEnd.y + 0.7, lowerEnd.z + o1],
      [X0, lowerEnd.y + 0.7, lowerEnd.z + o0],
      [X0, upperStart.y - 0.6, lowerEnd.z + o0],
      [X1, upperStart.y - 0.6, lowerEnd.z + o1],
      '#ffffff', 1, [i * 3, 0, i * 3 + 3, 1]
    );
    soffit(upperStart.z - 0.7, lowerEnd.z, upperStart.y - 0.7, upperStart.y - 0.6, '#cfcdc6', 0.8, 0.45);
    wall(upperStart.z - 0.7, upperStart.y - 0.7, upperStart.y + 0.75, WHITE, 0.9, 1);
    wall(upperStart.z - 0.74, upperStart.y - 0.1, upperStart.y + 0.5, accent);
    deck(upperStart.z - 0.7, upperStart.z, upperStart.y + 0.75, upperStart.y, '#cfcdc6', 1, 0.8);
    // rear wall and roof
    g.quad([X1, y, back + o1], [X0, y, back + o0], [X0, roofY - 1, back + o0], [X1, roofY - 1, back + o1], '#ffffff', 1, [i * 3, 0, i * 3 + 3, 1]);
    b.quad([X0, 0, back + 3 + o0], [X1, 0, back + 3 + o1], [X1, roofY, back + 3 + o1], [X0, roofY, back + 3 + o0], '#d6d3ca', [0.7, 0.7, 1, 1]);
    const sweep = (t: number) => 0.9 * Math.sin(t * Math.PI) + 2.2 * t;
    // One long, calm wing of sheet metal; a seam between two bays is all that breaks its edge
    const shell = (t: number, f: number) => roofY + sweep(t) + 0.1 * Math.sin(f * Math.PI) * t;
    const parts = 5;
    const ribs = 2;
    for (let k = 0; k < parts; k++) {
      const t0 = k / parts;
      const t1 = (k + 1) / parts;
      const z0 = THREE.MathUtils.lerp(back + 3, roofFront, t0);
      const z1 = THREE.MathUtils.lerp(back + 3, roofFront, t1);
      const th0 = THREE.MathUtils.lerp(1.3, 0.3, t0);
      const th1 = THREE.MathUtils.lerp(1.3, 0.3, t1);
      for (let j = 0; j < ribs; j++) {
        const f0 = j / ribs;
        const f1 = (j + 1) / ribs;
        const [xa, xb] = [X0 + (X1 - X0) * f0, X0 + (X1 - X0) * f1];
        const [oa, ob] = [o0 + (o1 - o0) * f0, o0 + (o1 - o0) * f1];
        const under = 1.35;
        b.quad([xa, shell(t0, f0), z0 + oa], [xb, shell(t0, f1), z0 + ob], [xb, shell(t1, f1), z1 + ob], [xa, shell(t1, f0), z1 + oa], j ? '#e6e9ea' : '#eef0f0', 1);
        b.quad(
          [xa, shell(t1, f0) - th1, z1 + oa], [xb, shell(t1, f1) - th1, z1 + ob], [xb, shell(t0, f1) - th0, z0 + ob], [xa, shell(t0, f0) - th0, z0 + oa],
          // Light from the pale steps below gets up here too
          j ? '#fff4f6' : '#f6e9ee', [under * (0.62 + 0.38 * t1), under * (0.62 + 0.38 * t1), under * (0.5 + 0.4 * t0), under * (0.5 + 0.4 * t0)]
        );
        if (k === parts - 1) {
          const edge = (y0: number, y1: number, out: number, color: string) =>
            b.quad([xb, shell(1, f1) + y0, roofFront - out + ob], [xa, shell(1, f0) + y0, roofFront - out + oa], [xa, shell(1, f0) + y1, roofFront - out + oa], [xb, shell(1, f1) + y1, roofFront - out + ob], color);
          edge(-0.75, 0.12, 0, WHITE);
          edge(-0.62, -0.3, 0.03, accent);
        }
      }
    }
    const yf = roofY + sweep(1);
    // Lights under the roof and along the hospitality level
    const xm = (X0 + X1) / 2;
    const om = (o0 + o1) / 2;
    for (const t of [0.34, 0.62]) {
      const zl = THREE.MathUtils.lerp(back + 3, roofFront, t) + om;
      const yl = shell(t, 0.5) - THREE.MathUtils.lerp(1.3, 0.3, t) - 0.08;
      lampStrip.quad([xm - 1.5, yl, zl - 0.12], [xm + 1.5, yl, zl - 0.12], [xm + 1.5, yl, zl + 0.12], [xm - 1.5, yl, zl + 0.12], '#ffffff');
    }
    lampStrip.quad([X1 - 0.5, upperStart.y - 0.98, lowerEnd.z - 0.05 + o1], [X0 + 0.5, upperStart.y - 0.98, lowerEnd.z - 0.05 + o0], [X0 + 0.5, upperStart.y - 0.84, lowerEnd.z - 0.05 + o0], [X1 - 0.5, upperStart.y - 0.84, lowerEnd.z - 0.05 + o1], '#ffffff');
    // structure
    if (i % 2 === 0) {
      b.tube([X0, 0, back - 0.4 + o0], [X0, roofY + 0.3, back - 0.4 + o0], 0.42, 0.34, WHITE, 10);
      b.tube([X0, roofY - 2.6, back - 0.4 + o0], [X0, yf - 0.55, roofFront + 1 + o0], 0.26, 0.12, WHITE, 8);
      for (let k = 1; k < 4; k++) {
        const t = 0.25 + k * 0.17;
        const zt = THREE.MathUtils.lerp(back + 3, roofFront, t) + o0;
        b.tube([X0, THREE.MathUtils.lerp(roofY - 2.6, yf - 0.55, t), zt], [X0, roofY + sweep(t) - 0.6, zt - 1.2], 0.08, 0.08, WHITE, 6);
      }
      b.tube([X0, lowerEnd.y - 0.2, lowerEnd.z - 0.4 + o0], [X0, upperStart.y - 0.6, lowerEnd.z - 1.6 + o0], 0.18, 0.22, WHITE, 8);
    }
  }
  for (const side of [-1, 1]) {
    const x = cx + (side * len) / 2;
    const o = bend(len / 2);
    for (const r of rows) {
      const q: [number, number, number][] = [
        [x, r.tier ? upperStart.y - 0.7 : 0, r.z + o],
        [x, r.tier ? upperStart.y - 0.7 : 0, r.z + r.depth + o],
        [x, r.y + 0.9, r.z + r.depth + o],
        [x, r.y + 0.9, r.z + o],
      ];
      if (side > 0) b.quad(q[1], q[0], q[3], q[2], '#dcdad2', [0.75, 0.75, 1, 1]);
      else b.quad(q[0], q[1], q[2], q[3], '#dcdad2', [0.75, 0.75, 1, 1]);
    }
  }
  // Weighing room and offices: a block of glass at the top of the stretch, closing the stand
  {
    const W = 24;
    const D = 20;
    const H = roofY + 1.5;
    const x1 = cx - len / 2 - 2.5;
    const x0 = x1 - W;
    const zf = front - 1 + bend(len / 2);
    const floors = Math.round(H / 3.6);
    const pane = (a: [number, number], c: [number, number], panes: number) => {
      for (let f = 0; f < floors; f++) {
        const y0 = (f / floors) * H;
        const y1 = ((f + 1) / floors) * H - 0.5;
        g.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], params.night && rnd() < 0.6 ? '#39424f' : '#ffffff', (params.night ? 0.3 : 0.8) + 0.25 * rnd(), [f * 3, 0, f * 3 + panes, 1]);
        // White floors that stand out from the glass and throw a shadow on it
        const out = 0.55;
        const nx = (a[1] - c[1]) / Math.hypot(a[0] - c[0], a[1] - c[1]);
        const nz = (c[0] - a[0]) / Math.hypot(a[0] - c[0], a[1] - c[1]);
        const s = (nx * ((a[0] + c[0]) / 2 - (x0 + x1) / 2) + nz * ((a[1] + c[1]) / 2 - (zf + D / 2))) > 0 ? out : -out;
        const lip = (p: [number, number], y: number, k: number): [number, number, number] => [p[0] + nx * s * k, y, p[1] + nz * s * k];
        b.quad(lip(a, y1, 1), lip(c, y1, 1), lip(c, y1 + 0.5, 1), lip(a, y1 + 0.5, 1), '#eceae3');
        b.quad(lip(c, y1, 0), lip(c, y1, 1), lip(a, y1, 1), lip(a, y1, 0), '#a9a69c', 0.7);
        b.quad(lip(a, y1 + 0.5, 1), lip(c, y1 + 0.5, 1), lip(c, y1 + 0.5, 0), lip(a, y1 + 0.5, 0), '#dcdad2');
      }
      for (let k = 0; k <= 5; k++) {
        const x = a[0] + (c[0] - a[0]) * (k / 5);
        const zz = a[1] + (c[1] - a[1]) * (k / 5);
        b.box(x, H / 2, zz, 0.34, H, 0.34, '#dfe1de');
      }
    };
    pane([x1, zf], [x0, zf], 9);
    pane([x0, zf], [x0, zf + D], 8);
    pane([x1, zf + D], [x1, zf], 8);
    b.box((x0 + x1) / 2, H + 0.4, zf + D / 2, W + 1.4, 0.8, D + 1.4, '#c9d0d6');
  }
  // roof flags
  for (let i = 0; i <= 6; i++) {
    const x = -len / 2 + (i / 6) * len;
    b.tube([cx + x, roofY + 1.6, roofFront + 1 + bend(x)], [cx + x, roofY + 7.5, roofFront + 1 + bend(x)], 0.07, 0.05, WHITE, 6);
  }
  const body = new THREE.Mesh(b.build(), material);
  body.receiveShadow = false;
  const lamps = new THREE.MeshBasicMaterial({ color: '#ffe2b0', side: THREE.DoubleSide });
  group.add(body, new THREE.Mesh(g.build(), glass), new THREE.Mesh(lampStrip.build(), lamps));

  // Standing crowd on the apron, close to the outside rail.
  const railZ = track.turnRadius + halfW;
  for (let i = 0; i < len * 5; i++) {
    const x = (rnd() - 0.5) * len * 1.12;
    const k = rnd();
    seats.push({ x: cx + x, y: 0, z: railZ + 3.4 + k * k * 8.5, shade: 1, standing: true });
  }
  if (night) {
    const lamp = new THREE.PointLight('#ffe8c4', 900, 90, 1.6);
    lamp.position.set(finish.x, roofY - 3, front - 3);
    group.add(lamp);
  }
  return { group, seats, lamps, from: cx - len / 2 + track.straightLength / 2 - 10, to: cx + len / 2 + track.straightLength / 2 + 10 };
}

type Wind = { uTime: { value: number }; uWind: { value: number } };

/** The Turkish flag, drawn to the proportions the flag law gives: the crescent, its cut and the star. */
function turkishFlag() {
  return canvasTexture(384, 256, (c) => {
    const g = 256;
    const disc = (x: number, r: number, fill: string) => {
      c.fillStyle = fill;
      c.beginPath();
      c.arc(x, g / 2, r, 0, 7);
      c.fill();
    };
    c.fillStyle = '#e30a17';
    c.fillRect(0, 0, 384, 256);
    disc(g * 0.5, g * 0.25, '#ffffff');
    disc(g * 0.5625, g * 0.2, '#e30a17');
    c.fillStyle = '#ffffff';
    c.beginPath();
    const at = g * (0.5625 - 0.2 + 1 / 3 + 0.125);
    for (let i = 0; i < 10; i++) {
      const a = Math.PI + (i * Math.PI) / 5;
      const r = g * (i % 2 ? 0.0478 : 0.125);
      c.lineTo(at + Math.cos(a) * r, g / 2 + Math.sin(a) * r);
    }
    c.fill();
  });
}

/**
 * Cloth on a pole at x = 0. Waves run from the pole to the free end and grow on the way, a slack belly hangs below, and the
 * light follows the folds. `long` is the length of the geometry, `slow` stretches the time of a big flag.
 */
function cloth(map: THREE.Texture, uniforms: Wind, long: number, slow = 1) {
  const mat = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.78 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = uniforms.uTime;
    s.uniforms.uWind = uniforms.uWind;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uWind; varying float vFold;
        float fold(vec2 p, float ph) {
          float k = clamp(p.x / ${long.toFixed(2)}, 0.0, 1.0), t = uTime * ${(1 / slow).toFixed(3)};
          float w = sin(k * 7.2 + p.y / ${long.toFixed(2)} * 1.9 - t * (4.6 + uWind * 1.8) + ph) * 0.105
            + sin(k * 14.5 - p.y / ${long.toFixed(2)} * 4.2 - t * (7.4 + uWind * 2.2) + ph * 1.7) * 0.034;
          return w * ${long.toFixed(2)} * smoothstep(0.0, 0.45, k) * (0.65 + 0.35 * sin(t * 0.9 + ph));
        }`)
      .replace('#include <beginnormal_vertex>', `
        float ph = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.11;
        float e = ${(long * 0.02).toFixed(4)};
        float f0 = fold(position.xy, ph);
        vec3 objectNormal = normalize(vec3(-(fold(position.xy + vec2(e, 0.0), ph) - f0) / e, -(fold(position.xy + vec2(0.0, e), ph) - f0) / e, 1.0));
        vFold = objectNormal.x;`)
      .replace('#include <begin_vertex>', `vec3 transformed = position;
        transformed.z += f0;
        float k = position.x / ${long.toFixed(2)};
        transformed.x -= abs(f0) * 0.22 * k;
        transformed.y -= k * k * ${(long * 0.16).toFixed(3)} / uWind;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFold;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 0.86 + 0.42 * clamp(0.5 + vFold * 0.9, 0.0, 1.0);')
      // Sun shines through thin cloth
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.10;');
  };
  mat.customProgramCacheKey = () => `cloth-${long}-${slow}`;
  return mat;
}

export function createFlags(track: TrackGeometryEngine, uniforms: Wind) {
  const tex = turkishFlag();
  const { len, cx } = standSpan(track);
  const front = track.turnRadius + track.config.trackWidth / 2 + 15;
  const roofTop = 1.9 + 13 * 0.4 + 4.4 + 14 * 0.56 + 5.2 + 7.4;
  const geo = new THREE.PlaneGeometry(2.7, 1.8, 16, 4).translate(1.35, -0.9, 0);
  const mat = cloth(tex, uniforms, 2.7);
  const mesh = new THREE.InstancedMesh(geo, mat, 7);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 7; i++) {
    const x = -len / 2 + (i / 6) * len;
    m.makeRotationY(-0.35);
    m.setPosition(cx + x, roofTop, front - 4.5 - 9 * Math.pow(Math.abs(x) / (len / 2), 2.4));
    mesh.setMatrixAt(i, m);
  }
  mesh.frustumCulled = false;
  return { mesh, texture: tex };
}

/** Advertising boards; one atlas, one mesh. */
export function createBoards(track: TrackGeometryEngine) {
  const hippo = track.config;
  const [a, b2] = hippo.adBoardColors;
  const [green, cream] = ['#0d4a35', '#efece0'];
  const labels: [string, string, string][] = [
    [hippo.name.toLocaleUpperCase('tr-TR'), green, cream],
    ['RÜZGÂRLA YARIŞ', cream, green],
    ['KOŞU HEYECANI', green, cream],
    ['TULPAR KOŞUSU', green, b2],
    ['DOĞUŞTAN HIZLI', cream, '#7d1022'],
    ['SAFKAN TUTKUSU', green, cream],
    ['SON DÜZLÜK', cream, green],
    [hippo.city.toLocaleUpperCase('tr-TR'), green, a],
  ];
  const texture = canvasTexture(1024, 1024, (c) => {
    labels.forEach(([text, bg, fg], i) => {
      c.fillStyle = bg;
      c.fillRect(0, i * 128, 1024, 128);
      c.fillStyle = fg;
      c.globalAlpha = 0.16;
      for (let k = 0; k < 9; k++) c.fillRect(820 + k * 24, i * 128, 10, 128);
      c.globalAlpha = 1;
      c.font = '800 78px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, 512, i * 128 + 68, 960);
    });
  });
  const b = new MeshBuilder();
  const halfW = hippo.trackWidth / 2;
  const L = track.straightLength;
  const place = (s: number, lat: number, facing: 1 | -1, i: number) => {
    const len = 6.6;
    const p = track.sampleCenterline(s);
    const q = track.sampleCenterline(s + len);
    const at = (r: typeof p, y: number): [number, number, number] => [r.x + r.normalX * lat, y, r.z + r.normalZ * lat];
    const v0 = 1 - ((i % 8) + 1) / 8 + 0.004;
    const v1 = 1 - (i % 8) / 8 - 0.004;
    const [l, r] = facing < 0 ? [q, p] : [p, q];
    b.quad(at(l, 0.08), at(r, 0.08), at(r, 1.0), at(l, 1.0), '#ffffff', 1, hippo.clockwise ? [1, v0, 0, v1] : [0, v0, 1, v1]);
    // Painted ply on timber battens, sampled from a blank corner of a light board.
    const blank: [number, number, number, number] = [0.01, 0.76, 0.02, 0.77];
    const behind = (t: number, y: number, off: number): [number, number, number] => {
      const x = (n: 'x' | 'z') => r[n] + (l[n] - r[n]) * t + (facing < 0 ? 1 : -1) * off * (n === 'x' ? p.normalX : p.normalZ);
      return [x('x') + p.normalX * lat, y, x('z') + p.normalZ * lat];
    };
    const panel = (t0: number, t1: number, y0: number, y1: number, off: number, color: string) =>
      b.quad(behind(t0, y0, off), behind(t1, y0, off), behind(t1, y1, off), behind(t0, y1, off), color, 1, blank);
    panel(0, 1, 0.08, 1, 0, '#24483a');
    for (let k = 0; k < 5; k++) panel(k * 0.2425, k * 0.2425 + 0.03, 0, 1.04, 0.05, '#8a7355');
    panel(0, 1, 0.78, 0.88, 0.04, '#6f5b42');
    panel(0, 1, 0.2, 0.3, 0.04, '#6f5b42');
  };
  let i = 0;
  for (let s = 6; s < L - 8; s += 7) place(s, halfW + 1.5, -1, i++);
  for (let s = L * 0.3; s < L - 8; s += 8.5) place(s, -halfW - 2.2, 1, i++ + 3);
  for (let s = L; s < track.lapLength - 10; s += 46) place(s, -halfW - 2.2, 1, i++);
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.55, vertexColors: true });
  const mesh = new THREE.Mesh(b.build(), material);
  mesh.receiveShadow = true;
  return { mesh, texture };
}

/** Winning post, remaining-distance posts and the finish gantry. */
export function createPosts(track: TrackGeometryEngine, material: THREE.Material) {
  const halfW = track.config.trackWidth / 2;
  const numbers = canvasTexture(1024, 256, (c) => {
    for (let i = 0; i < 16; i++) {
      const x = (i % 8) * 128 + 64;
      const y = Math.floor(i / 8) * 128 + 64;
      c.fillStyle = i < 15 ? '#b01c22' : '#d9b13b';
      c.beginPath();
      c.arc(x, y, 63, 0, 7);
      c.fill();
      c.fillStyle = i < 15 ? '#fbf8ef' : '#0c4a33';
      c.beginPath();
      c.arc(x, y, 55, 0, 7);
      c.fill();
      c.fillStyle = i < 15 ? '#c01d24' : '#fbf8ef';
      c.font = `800 ${i < 15 ? 84 : 38}px "Barlow Condensed", Arial, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(i < 15 ? String(i + 1) : 'FİNİŞ', x, y + (i < 15 ? 5 : 2));
    }
  });
  const b = new MeshBuilder();
  const disc = new MeshBuilder();
  const face = (x: number, y: number, z: number, nx: number, nz: number, r: number, cell: number) => {
    // disc facing direction (nx, nz)
    const rx = nz * r;
    const rz = -nx * r;
    const u = (cell % 8) / 8;
    const v = 1 - (Math.floor(cell / 8) + 1) / 2;
    disc.quad([x - rx, y - r, z - rz], [x + rx, y - r, z + rz], [x + rx, y + r, z + rz], [x - rx, y + r, z - rz], '#ffffff', 1, track.config.clockwise ? [u + 0.125, v, u, v + 0.5] : [u, v, u + 0.125, v + 0.5]);
  };
  for (let m = 100; m < Math.min(track.raceDistance, 1500); m += m < 600 ? 100 : 200) {
    const p = track.sampleCenterline(track.finishArcS - m);
    for (const lat of [-halfW - 1.1]) {
      const x = p.x + p.normalX * lat;
      const z = p.z + p.normalZ * lat;
      for (let k = 0; k < 7; k++) {
        b.tube([x, k * 0.44, z], [x, (k + 1) * 0.44, z], 0.11, 0.11, k % 2 ? WHITE : '#c01d24', 10);
      }
      face(x - p.tangentX * 0.13, 3.62, z - p.tangentZ * 0.13, -p.tangentX, -p.tangentZ, 0.62, m / 100 - 1);
      face(x + p.tangentX * 0.13, 3.62, z + p.tangentZ * 0.13, p.tangentX, p.tangentZ, 0.62, m / 100 - 1);
    }
  }
  // The post: a green tower with a golden disc on the rail, and its slimmer twin across the course
  const f = track.sampleCenterline(track.finishArcS);
  const PILLAR = '#0f5c40';
  const tower = (m: MeshBuilder, lat: number, h: number, w: number) => {
    const x = f.x + f.normalX * lat;
    const z = f.z + f.normalZ * lat;
    m.box(x, h / 2, z, w, h, w * 0.9, PILLAR);
    for (let k = -1; k <= 1; k++) m.box(x + k * w * 0.32, h / 2, z, w * 0.07, h * 0.985, w * 0.94, '#1c7a57');
    m.box(x, h + 0.08, z, w * 1.12, 0.16, w, '#d9b13b');
    return [x, z] as const;
  };
  const cell: [number, number, number, number] = track.config.clockwise ? [1, 0, 0.875, 0.5] : [0.875, 0, 1, 0.5];
  const roundel = (m: MeshBuilder, x: number, y: number, z: number, rad: number, off: number) => {
    m.quad([x - off, y - rad, z - rad], [x - off, y - rad, z + rad], [x - off, y + rad, z + rad], [x - off, y + rad, z - rad], '#ffffff', 1, cell);
    m.quad([x + off, y - rad, z + rad], [x + off, y - rad, z - rad], [x + off, y + rad, z - rad], [x + off, y + rad, z + rad], '#ffffff', 1, cell);
  };
  tower(b, halfW + 1.9, 7.2, 0.9);
  const structure = new THREE.Mesh(b.build(), material);
  structure.castShadow = true;
  const discs = new THREE.Mesh(disc.build(), new THREE.MeshStandardMaterial({ map: numbers, roughness: 0.5, alphaTest: 0.5 }));

  // Hidden while the photo-finish camera shoots across the line.
  const inner = new THREE.Group();
  const near = new MeshBuilder();
  const [px, pz] = tower(near, -halfW - 1.9, 4.6, 1.5);
  const sign = new MeshBuilder();
  roundel(sign, px, 5.95, pz, 1.15, 0.1);
  near.tube([px, 4.6, pz], [px, 5.2, pz], 0.12, 0.12, '#d9b13b', 8);
  inner.add(new THREE.Mesh(near.build(), material), new THREE.Mesh(sign.build(), discs.material));
  return { group: new THREE.Group().add(structure, discs), inner, textures: [numbers] };
}

/** Course flags on tall poles along the home stretch, in the colours of the day. */
export function createCourseFlags(track: TrackGeometryEngine, material: THREE.Material, uniforms: Wind) {
  const tex = canvasTexture(192, 128, (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 192, 128);
    c.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let i = 0; i < 3; i++) c.fillRect(0, i * 48 + 16, 192, 8);
    c.fillStyle = '#ffffff';
    c.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    c.lineWidth = 9;
    c.beginPath();
    c.arc(96, 64, 32, 0, 7);
    c.fill();
    c.stroke();
  });
  const national = turkishFlag();
  const L = track.straightLength;
  const halfW = track.config.trackWidth / 2;
  const spots: [number, number][] = [];
  for (let s = L * 0.12; s < L - 10; s += 46) spots.push([s, halfW + 2.6]);
  for (let s = L * 0.2; s < L - 10; s += 74) spots.push([s, -halfW - 4.4]);
  const b = new MeshBuilder();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const place = (s: number, lat: number) => {
    const p = track.sampleCenterline(((s % track.lapLength) + track.lapLength) % track.lapLength);
    return [p.x + p.normalX * lat, p.z + p.normalZ * lat] as const;
  };
  const group = new THREE.Group();
  const fly = (geo: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; y: number; z: number; turn: number; size: number; tint?: string }[]) => {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const tint = new THREE.Color();
    list.forEach((f, i) => {
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(f.x, f.y, f.z), q.setFromAxisAngle(up, f.turn), new THREE.Vector3(f.size, f.size, f.size)));
      if (f.tint) mesh.setColorAt(i, tint.set(f.tint));
    });
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  const colours = ['#d9a92f', '#0f6b46', '#f1efe6'];
  const day: Parameters<typeof fly>[2] = [];
  const red: Parameters<typeof fly>[2] = [];
  spots.forEach(([s, lat], i) => {
    const [x, z] = place(s, lat);
    // The wind blows home, so the cloth streams towards the post
    const turn = 0.7 + 0.25 * Math.sin(i * 2.3);
    const ours = i % 2 === 0;
    const tall = ours ? 9 : 7.6;
    b.tube([x, 0, z], [x, tall, z], 0.07, 0.045, WHITE, 7);
    if (ours) red.push({ x, y: tall - 0.08, z, turn, size: 1.35 });
    else day.push({ x, y: tall - 0.1, z, turn, size: 1, tint: colours[(i >> 1) % colours.length] });
  });
  const small = new THREE.PlaneGeometry(2.3, 1.5, 14, 4).translate(1.15, -0.75, 0);
  fly(small, cloth(tex, uniforms, 2.3), day);
  // Round the bends and down the back a flag at every furlong or so
  for (let s = L + 40; s < track.lapLength - 40; s += 95) {
    const [x, z] = place(s, halfW + 3.4);
    b.tube([x, 0, z], [x, 9, z], 0.07, 0.045, WHITE, 7);
    red.push({ x, y: 8.92, z, turn: 0.7 + 0.2 * Math.sin(s), size: 1.35 });
  }
  fly(small, cloth(national, uniforms, 2.3), red);
  // The great flags on their masts: over the infield by the post, at the top of the straight and across the course from the stands
  const great: Parameters<typeof fly>[2] = [];
  const masts: [number, number, number][] = [[L * 0.86, -halfW - 34, 34], [L * 0.1, halfW + 13, 26], [L + (track.lapLength - 2 * L) * 0.25, halfW + 12, 26], [L + (track.lapLength - 2 * L) * 0.5 + L * 0.5, halfW + 12, 30]];
  for (const [s, lat, tall] of masts) {
    const [x, z] = place(s, lat);
    b.tube([x, 0, z], [x, 1.1, z], 0.75, 0.6, '#b9b4a8', 14, true);
    b.tube([x, 0.9, z], [x, tall, z], 0.26, 0.12, WHITE, 12);
    b.tube([x, tall, z], [x, tall + 0.4, z], 0.22, 0.22, '#d9b13b', 10, true);
    great.push({ x, y: tall - 0.3, z, turn: 0.62, size: tall / 34 });
  }
  fly(new THREE.PlaneGeometry(13.5, 9, 40, 10).translate(6.75, -4.5, 0), cloth(national, uniforms, 13.5, 2.4), great);
  group.add(new THREE.Mesh(b.build(), material));
  return { group, texture: tex, textures: [national] };
}

export interface StartGate {
  group: THREE.Group;
  doors: THREE.Group[];
  /** Swings the tail doors of a stall, 0 shut to 1 wide open. */
  openTail: (stall: number, open: number) => void;
  home: THREE.Vector3;
  away: THREE.Vector3;
  textures: THREE.Texture[];
}

const PAD = '#1c5a44';
const PAD_SEAM = '#133f30';
const CREAM = '#d8d0b8';

/** One leaf of a stall door, hinged at z = 0 and reaching `width` towards `dir`: padded below, wire mesh above. */
const TAIL_OPEN_ANGLE = Math.PI * 0.56;

function stallDoor(b: MeshBuilder, x: number, z0: number, dir: number, width: number, low: number, inner: number, outer: number) {
  const at = (t: number) => z0 + dir * width * t;
  const top = (t: number) => outer + (inner - outer) * t;
  const waist = low + 0.62;
  b.box(x, (low + waist) / 2, at(0.5), 0.07, waist - low, width * 0.94, PAD);
  for (let i = 0; i < 3; i++) {
    const y = low + 0.11 + i * 0.2;
    b.tube([x, y, at(0.05)], [x, y, at(0.95)], 0.085, 0.085, i === 2 ? CREAM : PAD, 9);
  }
  b.tube([x, low, at(0.02)], [x, top(0.02), at(0.02)], 0.03, 0.03, WHITE, 7);
  b.tube([x, low, at(0.98)], [x, top(0.98), at(0.98)], 0.03, 0.03, WHITE, 7);
  b.tube([x, top(0.02), at(0.02)], [x, top(0.98), at(0.98)], 0.034, 0.034, WHITE, 7);
  b.tube([x, waist + 0.05, at(0.02)], [x, waist + 0.05, at(0.98)], 0.024, 0.024, WHITE, 6);
  for (let i = 1; i < 8; i++) b.tube([x, waist, at(i / 8)], [x, top(i / 8), at(i / 8)], 0.0075, 0.0075, STEEL, 4);
  for (let y = waist + 0.13; y < outer; y += 0.1) {
    const reach = y < inner ? 0.98 : Math.min(0.98, (outer - y) / Math.max(0.01, outer - inner));
    if (reach > 0.08) b.tube([x, y, at(0.02)], [x, y, at(reach)], 0.0075, 0.0075, STEEL, 4);
  }
}

export function createStartGate(track: TrackGeometryEngine, material: THREE.Material): StartGate {
  const hippo = track.config;
  const group = new THREE.Group();
  const start = track.sampleHorsePosition(0, (hippo.laneCount - 1) / 2);
  const width = track.laneWidth;
  const total = hippo.laneCount * width;
  const accent = '#0f6b46';
  const b = new MeshBuilder();
  const back = -2.05;
  const nose = 1.95;
  const roof = 2.78;
  for (let l = 0; l <= hippo.laneCount; l++) {
    const z = track.laneToLateralOffset(l - 0.5);
    // Partition: a quilted wall with rolled padding where the rider's knees go
    b.box((back + nose) / 2, 0.86, z, nose - back - 0.1, 1.02, 0.09, PAD);
    for (let x = back + 0.5; x < nose - 0.2; x += 0.5) b.box(x, 0.86, z, 0.02, 1.0, 0.1, PAD_SEAM);
    b.tube([back + 0.06, 0.42, z], [nose - 0.06, 0.42, z], 0.07, 0.07, PAD_SEAM, 9);
    b.tube([back + 0.06, 0.95, z], [nose - 0.06, 0.95, z], 0.085, 0.085, PAD, 10);
    b.tube([back + 0.06, 1.42, z], [nose - 0.06, 1.42, z], 0.105, 0.105, CREAM, 12);
    for (const x of [-1.15, -0.1, 0.95]) b.tube([x, 1.42, z], [x + 0.05, 1.42, z], 0.109, 0.109, PAD, 12);
    b.box((back + nose) / 2, 0.12, z, nose - back, 0.1, 0.18, '#2b2f33');
    // Uprights and rails
    for (const x of [back, nose]) {
      b.tube([x, 0, z], [x, roof, z], 0.06, 0.055, WHITE, 10);
      b.tube([x, 0.5, z], [x, 1.75, z], 0.095, 0.095, x > 0 ? accent : PAD, 11);
      b.tube([x, 1.75, z], [x, 1.8, z], 0.1, 0.1, CREAM, 11, true);
    }
    b.tube([-0.05, 1.45, z], [-0.05, roof, z], 0.035, 0.035, WHITE, 7);
    b.tube([back, 1.98, z], [nose, 1.98, z], 0.032, 0.032, WHITE, 7);
    b.tube([back, roof, z], [nose, roof, z], 0.045, 0.045, WHITE, 7);
    b.tube([nose, 2.02, z], [nose - 0.72, roof, z], 0.025, 0.025, WHITE, 6);
    b.tube([back, 2.02, z], [back + 0.72, roof, z], 0.025, 0.025, WHITE, 6);
  }
  // Header beams, with a lattice girder along the front that carries the whole gate
  for (const x of [back, nose]) b.box(x, 2.97, 0, 0.3, 0.4, total + 0.3, x > 0 ? accent : WHITE);
  b.box(nose, 3.19, 0, 0.34, 0.05, total + 0.4, WHITE);
  b.box(nose, 2.76, 0, 0.32, 0.04, total + 0.32, CREAM);
  const half = total / 2;
  b.tube([nose, 3.62, -half], [nose, 3.62, half], 0.05, 0.05, WHITE, 8);
  const bays = hippo.laneCount * 2;
  for (let i = 0; i < bays; i++) {
    const z0 = -half + (i / bays) * total;
    const z1 = -half + ((i + 1) / bays) * total;
    b.tube([nose, i % 2 ? 3.62 : 3.2, z0], [nose, i % 2 ? 3.2 : 3.62, z1], 0.022, 0.022, WHITE, 5);
  }
  // The starter's lamp
  b.box(nose, 3.86, 0, 0.3, 0.4, 0.5, '#23272b');
  for (const z of [-0.12, 0.12]) b.tube([nose + 0.15, 3.86, z], [nose + 0.18, 3.86, z], 0.085, 0.085, z < 0 ? '#ffcf3a' : '#47ff8a', 14, true);
  // Wheeled ends with a platform and steps for the handlers
  for (const side of [-1, 1]) {
    const z = side * (half + 0.95);
    b.box(-0.05, 1.05, z, 3.7, 0.12, 1.1, '#3a4046');
    b.box(-0.05, 0.8, z, 3.74, 0.38, 1.0, accent);
    b.box(-0.05, 0.98, z, 3.76, 0.05, 1.12, CREAM);
    for (const x of [-1.8, -0.05, 1.7]) b.tube([x, 1.1, z + side * 0.5], [x, 2.05, z + side * 0.5], 0.026, 0.026, WHITE, 7);
    for (const y of [1.6, 2.05]) b.tube([-1.8, y, z + side * 0.5], [1.7, y, z + side * 0.5], 0.026, 0.026, WHITE, 7);
    for (let i = 0; i < 3; i++) b.box(-2.15 - i * 0.24, 0.85 - i * 0.28, z, 0.26, 0.05, 0.7, STEEL);
    for (const x of [-1.25, 1.15]) {
      b.tube([x, 0.44, z - 0.52], [x, 0.44, z + 0.52], 0.44, 0.44, '#1b1c1e', 20, true);
      b.tube([x, 0.44, z + 0.52], [x, 0.44, z - 0.52], 0.44, 0.44, '#1b1c1e', 20, true);
      b.tube([x, 0.44, z], [x, 0.44, z + side * 0.54], 0.23, 0.23, '#c9ccd0', 14, true);
      b.tube([x, 0.44, z], [x, 0.44, z + side * 0.57], 0.07, 0.07, '#6d747b', 10, true);
    }
    b.tube([1.8, 0.7, z], [3.0, 0.45, z], 0.05, 0.05, STEEL, 8);
  }
  const frame = new THREE.Mesh(b.build(), material);
  frame.castShadow = true;
  frame.receiveShadow = true;
  group.add(frame);

  const numbers = canvasTexture(1024, 128, (c) => {
    c.fillStyle = accent;
    c.fillRect(0, 0, 1024, 128);
    for (let i = 0; i < 16; i++) {
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(i * 64 + 32, 64, 27, 0, 7);
      c.fill();
      c.fillStyle = '#14181d';
      c.font = '800 38px "Barlow Condensed", Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(i + 1), i * 64 + 32, 67);
    }
  });
  const nb = new MeshBuilder();
  const doors: THREE.Group[] = [];
  // Tail gates, shut behind the horses once they are in
  const tails = [1, -1].map((dir) => {
    const d = new MeshBuilder();
    stallDoor(d, 0, 0, dir, width * 0.46, 0.42, 1.62, 1.86);
    const mesh = new THREE.InstancedMesh(d.build(), material, hippo.laneCount);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const swing = new THREE.Matrix4();
  const openTail = (stall: number, open: number) => {
    const z = track.laneToLateralOffset(stall);
    tails.forEach((mesh, i) => {
      const side = i ? 1 : -1;
      swing.makeRotationY(side * open * TAIL_OPEN_ANGLE).setPosition(back, 0, z + side * width * 0.47);
      mesh.setMatrixAt(stall, swing);
      mesh.instanceMatrix.needsUpdate = true;
    });
  };
  for (let l = 0; l < hippo.laneCount; l++) openTail(l, 0);
  const [leftLeaf, rightLeaf] = [1, -1].map((dir) => {
    const d = new MeshBuilder();
    stallDoor(d, 0, 0, dir, width * 0.445, 0.4, 1.66, 2.02);
    return d.build();
  });
  for (let l = 0; l < hippo.laneCount; l++) {
    const z = track.laneToLateralOffset(l);
    const u = (l % 16) / 16;
    const digit: [number, number, number, number] = hippo.clockwise ? [u + 0.0625, 0.05, u, 0.95] : [u, 0.05, u + 0.0625, 0.95];
    for (const [x, d] of [[nose + 0.19, 1], [back - 0.19, -1]] as const) {
      const r = 0.2;
      if (d > 0) nb.quad([x, 2.75, z + r], [x, 2.75, z - r], [x, 3.15, z - r], [x, 3.15, z + r], '#ffffff', 1, digit);
      else nb.quad([x, 2.75, z - r], [x, 2.75, z + r], [x, 3.15, z + r], [x, 3.15, z - r], '#ffffff', 1, digit);
    }
    for (const side of [-1, 1]) {
      const hinge = new THREE.Group();
      hinge.position.set(nose, 0, z + side * width * 0.45);
      const leaf = new THREE.Mesh(side < 0 ? leftLeaf : rightLeaf, material);
      leaf.castShadow = true;
      hinge.add(leaf);
      group.add(hinge);
      doors.push(hinge);
    }
  }
  group.add(new THREE.Mesh(nb.build(), new THREE.MeshStandardMaterial({ map: numbers, roughness: 0.6 })));
  group.position.set(start.x, 0, start.z);
  group.rotation.y = -start.headingRad;
  const home = group.position.clone();
  const slide = hippo.trackWidth + 22;
  const away = home.clone().add(new THREE.Vector3(start.normalX * slide, 0, start.normalZ * slide));
  return { group, doors, openTail, home, away, textures: [numbers] };
}

export interface VideoBoard {
  group: THREE.Group;
  draw: (lines: { place: number; number: number; name: string; color: string }[], remaining: number, title: string) => void;
  texture: THREE.Texture;
  /** Shoots the leaders from the infield and puts them on the big screen. */
  broadcast: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, leader: { x: number; z: number; headingRad: number }) => void;
  dispose: () => void;
}

export function createVideoBoard(track: TrackGeometryEngine, material: THREE.Material): VideoBoard {
  const halfW = track.config.trackWidth / 2;
  const x = track.finishArcS - track.straightLength / 2 - 78;
  const z = track.turnRadius - halfW - 27;
  const b = new MeshBuilder();
  const W = 25;
  const H = 12.2;
  b.box(0, 8.9, -0.45, W + 0.9, H + 0.9, 0.7, '#1d2126');
  for (const s of [-1, 1]) {
    b.tube([s * 6.5, 0, -0.45], [s * 6.5, 4, -0.45], 0.34, 0.34, STEEL, 10);
    b.tube([s * 6.5, 0.2, -2.6], [s * 6.5, 2.4, -0.5], 0.14, 0.14, STEEL, 8);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (track.config.clockwise) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.repeat.x = -1;
  }
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(W, H),
    new THREE.MeshBasicMaterial({ map: texture, color: '#d8dce2', toneMapped: false })
  );
  screen.position.set(0, 8.9, -0.08);
  // The running picture covers all but the caption along the bottom of the standings
  const film = new THREE.WebGLRenderTarget(448, 176, { type: THREE.HalfFloatType, generateMipmaps: false });
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(W, H * 0.82), new THREE.MeshBasicMaterial({ map: film.texture, fog: false }));
  picture.position.set(0, 8.9 + H * 0.09, -0.05);
  picture.visible = false;
  // The same show for the riders pulling up behind it
  const backScreen = new THREE.Mesh(screen.geometry, screen.material);
  backScreen.position.set(0, 8.9, -0.82);
  const backPicture = new THREE.Mesh(picture.geometry, picture.material);
  backPicture.position.set(0, 8.9 + H * 0.09, -0.85);
  backPicture.visible = false;
  backScreen.rotation.y = backPicture.rotation.y = Math.PI;
  const lens = new THREE.PerspectiveCamera(20, 448 / 176, 1, 700);
  const group = new THREE.Group().add(new THREE.Mesh(b.build(), material), screen, picture, backScreen, backPicture);
  group.position.set(x, 0, z);
  group.rotation.y = -0.98;
  return {
    group,
    texture,
    broadcast: (renderer, scene, leader) => {
      const fx = Math.cos(leader.headingRad);
      const fz = Math.sin(leader.headingRad);
      lens.position.set(leader.x + fx * 7 + fz * 21, 2.6, leader.z + fz * 7 - fx * 21);
      lens.lookAt(leader.x - fx * 3.2, 1.35, leader.z - fz * 3.2);
      const before = renderer.getRenderTarget();
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      group.visible = false;
      renderer.setRenderTarget(film);
      renderer.render(scene, lens);
      renderer.setRenderTarget(before);
      renderer.shadowMap.autoUpdate = shadows;
      group.visible = picture.visible = backPicture.visible = true;
    },
    dispose: () => film.dispose(),
    draw: (lines, remaining, title) => {
      if (!ctx) return;
      ctx.fillStyle = '#081423';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = '#0f6b46';
      ctx.fillRect(0, 0, 512, 46);
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = '700 28px "Barlow Condensed", Arial, sans-serif';
      ctx.fillText(title, 14, 25, 330);
      ctx.textAlign = 'right';
      ctx.fillText(remaining > 0 ? `${remaining} m` : 'FİNİŞ', 498, 25);
      lines.slice(0, 5).forEach((l, i) => {
        const y = 68 + i * 41;
        ctx.fillStyle = i % 2 ? '#0c1c30' : '#10243d';
        ctx.fillRect(8, y - 19, 496, 38);
        ctx.fillStyle = l.color;
        ctx.fillRect(8, y - 19, 8, 38);
        ctx.fillStyle = '#f3c74e';
        ctx.textAlign = 'center';
        ctx.fillText(String(l.place), 40, y + 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(66, y - 15, 40, 30);
        ctx.fillStyle = '#10243d';
        ctx.fillText(String(l.number), 86, y + 1);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.fillText(l.name, 124, y + 1, 370);
      });
      if (picture.visible) {
        ctx.fillStyle = '#0a0d10';
        ctx.fillRect(0, 206, 512, 50);
        ctx.fillStyle = '#e8323a';
        ctx.beginPath();
        ctx.arc(24, 231, 8, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.fillText('CANLI', 42, 232);
        ctx.textAlign = 'center';
        ctx.fillText(lines[0] ? `${lines[0].number} ${lines[0].name}` : title, 256, 232, 240);
        ctx.textAlign = 'right';
        ctx.fillText(remaining > 0 ? `${remaining} m` : 'FİNİŞ', 498, 232);
      }
      texture.needsUpdate = true;
    },
  };
}

export function createFloodlights(track: TrackGeometryEngine, material: THREE.Material, night: boolean) {
  const b = new MeshBuilder();
  const lamps = new MeshBuilder();
  const halfW = track.config.trackWidth / 2;
  const glows: THREE.Vector3[] = [];
  const spots: [number, number][] = [
    [track.straightLength * 0.08, halfW + 44],
    [track.straightLength * 0.95, halfW + 44],
    [track.straightLength * 0.2, -halfW - 24],
    [track.straightLength * 0.62, -halfW - 24],
    [track.straightLength + (track.lapLength - 2 * track.straightLength) * 0.25, halfW + 18],
    [track.lapLength / 2 + track.straightLength * 0.3, halfW + 18],
    [track.lapLength / 2 + track.straightLength * 0.8, halfW + 18],
    [track.lapLength - (track.lapLength - 2 * track.straightLength) * 0.25, halfW + 18],
  ];
  for (const [s, lat] of spots) {
    const p = track.sampleCenterline(s);
    const x = p.x + p.normalX * lat;
    const z = p.z + p.normalZ * lat;
    const sign = lat > 0 ? -1 : 1;
    const nx = p.normalX * sign;
    const nz = p.normalZ * sign;
    const h = 31;
    b.tube([x, 0, z], [x, h, z], 0.5, 0.24, '#c3c8cc', 10);
    for (let r = 0; r < 4; r++) {
      const y = h - 1.2 + r * 0.95;
      const tx = -nz;
      const tz = nx;
      b.tube([x - tx * 3, y, z - tz * 3], [x + tx * 3, y, z + tz * 3], 0.06, 0.06, STEEL, 6);
      for (let k = -3; k <= 3; k++) {
        const cx = x + tx * k * 0.86 + nx * 0.25;
        const cz = z + tz * k * 0.86 + nz * 0.25;
        const w = 0.36;
        const tilt = 0.22;
        lamps.quad(
          [cx - tx * w - nx * tilt, y - w, cz - tz * w - nz * tilt],
          [cx + tx * w - nx * tilt, y - w, cz + tz * w - nz * tilt],
          [cx + tx * w + nx * tilt, y + w, cz + tz * w + nz * tilt],
          [cx - tx * w + nx * tilt, y + w, cz - tz * w + nz * tilt],
          '#ffffff'
        );
      }
    }
    glows.push(new THREE.Vector3(x + nx * 0.6, h + 0.4, z + nz * 0.6));
  }
  const group = new THREE.Group();
  group.add(new THREE.Mesh(b.build(), material));
  group.add(
    new THREE.Mesh(
      lamps.build(),
      new THREE.MeshBasicMaterial({ color: night ? '#fffbe8' : '#9fb0bd', side: THREE.DoubleSide, toneMapped: false })
    )
  );
  const textures: THREE.Texture[] = [];
  if (night) {
    const glow = canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,250,230,1)');
      g.addColorStop(0.14, 'rgba(240,240,255,.55)');
      g.addColorStop(0.45, 'rgba(150,180,255,.13)');
      g.addColorStop(1, 'rgba(120,150,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    });
    textures.push(glow);
    const mat = new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (const p of glows) {
      const s = new THREE.Sprite(mat);
      s.position.copy(p);
      s.scale.setScalar(22);
      group.add(s);
    }
  }
  return { group, textures, heads: glows };
}

/** Far silhouettes: hills everywhere, a skyline for the city tracks. */
/** Colour of the hills around the places that have their own. */
const LAND: Record<string, string> = { balloons: '#b08a5e', tea: '#3c7a3a', snowpeaks: '#5f6b62', lake: '#7a7458', sunflowers: '#7c8a3c', bay: '#6d7a4c' };

/** Woods, clearings and gullies on the far hills, so that no slope is one flat colour; under snow they are white between the trees. */
function hillside(snow: boolean) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHill;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHill = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vHill;
        float hHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float hNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hHash(i), hHash(i + vec2(1, 0)), f.x), mix(hHash(i + vec2(0, 1)), hHash(i + 1.0), f.x), f.y); }
        float hGully(vec2 at) { return hNoise(vec2(at.x * 0.012 + at.y * 0.006, at.y * 0.004)) * 0.6 + hNoise(vec2(at.x * 0.045 + at.y * 0.012, at.y * 0.013)) * 0.4; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 at = vec2(atan(vHill.z, vHill.x) * 700.0, vHill.y * 1.7);
        float gully = hGully(at), slope = hGully(at + vec2(7.0, 5.0)) - gully;
        float soft = length(fwidth(at));
        // Woods up close, a grain of them in the middle distance, never a shimmer
        float fine = hNoise(at * 1.9) * (1.0 - smoothstep(0.25, 0.7, soft)) + 0.5 * smoothstep(0.25, 0.7, soft);
        float crowns = hNoise(at * 0.30) * 0.34 + hNoise(at * 0.71) * 0.36 + fine * 0.30;
        float rock = smoothstep(0.62, 0.78, hNoise(at * vec2(0.05, 0.11) + 31.0) * 0.6 + hNoise(at * vec2(0.19, 0.42)) * 0.4);
        float wood = smoothstep(0.40, 0.56, gully * 0.55 + hNoise(at * 0.021) * 0.45);
        vec3 open = diffuseColor.rgb * vec3(1.42, 1.28, 0.98) * (0.80 + 0.24 * hNoise(at * 0.09) + 0.18 * hNoise(at * vec2(0.6, 1.3)));
        open = mix(open, vec3(0.30, 0.28, 0.25) * (0.7 + 0.6 * hNoise(at * vec2(0.9, 0.35))), rock * 0.55);
        vec3 trees = diffuseColor.rgb * vec3(0.62, 0.78, 0.62) * (0.30 + 1.35 * crowns);
        diffuseColor.rgb = mix(open, trees, wood) * (0.62 + 0.52 * gully) * clamp(1.0 + slope * 4.5, 0.55, 1.6);
        ${snow ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.84, 0.90), mix(0.92, 0.28 + 0.4 * smoothstep(0.55, 0.8, crowns), wood));' : ''}`);
    // The far range keeps some of its own shape and colour in the haze
    s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix(', 'fogFactor *= 0.80;\n gl_FragColor.rgb = mix('));
  };
  mat.customProgramCacheKey = () => `hillside-${snow}`;
  return mat;
}

export function createHorizon(track: TrackGeometryEngine, hippo: HippodromeConfig, night: boolean, snow = false) {
  const rnd = seededRandom(hashString(hippo.id) ^ 77);
  const group = new THREE.Group();
  const theme = hippo.environmentTheme;
  const high = theme === 'highland' ? 1.9 : theme === 'steppe' ? 1.1 : theme === 'coastal' ? 1.2 : theme === 'mediterranean' ? 1.4 : 0.7;
  const base = LAND[hippo.landmark ?? ''] ?? (theme === 'steppe' ? '#6f6c46' : theme === 'mediterranean' ? '#4f6140' : '#3f5a3c');
  const hills = hillside(snow);
  // Places with a landscape of their own only need the farthest line of hills
  for (let layer = hippo.landmark ? 2 : 0; layer < 3; layer++) {
    const b = new MeshBuilder();
    const r = 620 + layer * 170;
    const n = 420;
    const p = [rnd() * 6, rnd() * 6, rnd() * 6];
    const h = (i: number) => {
      const a = (i / n) * Math.PI * 2;
      const v = Math.sin(a * 3 + p[0]) * 0.5 + Math.sin(a * 7 + p[1]) * 0.3 + Math.sin(a * 17 + p[2]) * 0.14 + Math.sin(a * 37 + p[0] * 3) * 0.06 + Math.sin(a * 71 + p[1] * 5) * 0.03;
      const at = (k: number, seed: number) => {
        const x = (i / n) * k;
        const j = Math.floor(x);
        const f = x - j;
        const r = (m: number) => Math.abs((Math.sin(((m % k) + seed) * 127.1) * 43758.5453) % 1);
        return r(j) + (r(j + 1) - r(j)) * f * f * (3 - 2 * f);
      };
      // Ridges on the ridges: a far range never ends in one smooth curve
      const rough = (1 - Math.abs(at(26, p[0]) * 2 - 1)) * 0.5 + (1 - Math.abs(at(61, p[1]) * 2 - 1)) * 0.3 + at(134, p[2]) * 0.16;
      return Math.max(6, (20 + layer * 30 + v * (18 + layer * 14) + rough * (12 + layer * 24)) * high);
    };
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const c0: [number, number] = [Math.cos(a0) * r, Math.sin(a0) * r];
      const c1: [number, number] = [Math.cos(a1) * r, Math.sin(a1) * r];
      b.quad([c0[0], -2, c0[1]], [c1[0], -2, c1[1]], [c1[0] * 1.12, h(i + 1), c1[1] * 1.12], [c0[0] * 1.12, h(i), c0[1] * 1.12], base, [0.9, 0.9, 1.1, 1.1]);
    }
    const m = new THREE.Mesh(b.build(), hills);
    group.add(m);
  }
  if (hippo.landmark) group.add(createLandmark(hippo.landmark, track, rnd, night));
  const towers = hippo.landmark && hippo.landmark !== 'bay' ? 0 : theme === 'metropolis' ? 34 : theme === 'arena' ? 22 : theme === 'coastal' ? 16 : 6;
  // Blocks of flats: floors with balconies between the windows, curtains, awnings, washed-out plaster
  const facade = canvasTexture(256, 512, (c) => {
    c.fillStyle = night ? '#1a2130' : '#d8d5cc';
    c.fillRect(0, 0, 256, 512);
    if (!night) for (let i = 0; i < 90; i++) {
      c.fillStyle = `rgba(90, 80, 66, ${0.02 + rnd() * 0.05})`;
      c.fillRect(rnd() * 256, rnd() * 512, 2 + rnd() * 9, 30 + rnd() * 120);
    }
    for (let y = 0; y < 20; y++) {
      const top = y * 25.6;
      c.fillStyle = night ? '#141a27' : 'rgba(70, 66, 58, 0.35)';
      c.fillRect(0, top, 256, 1.6);
      for (let x = 0; x < 8; x++) {
        const on = rnd() < 0.42;
        const left = x * 32;
        const balcony = x % 4 === 1 || x % 4 === 2;
        const glass = night ? (on ? (rnd() < 0.6 ? '#ffd896' : '#dfe9ff') : '#0d1420') : ['#4c5c6b', '#5f7182', '#3e4b58', '#7d90a0'][Math.floor(rnd() * 4)];
        if (balcony) {
          c.fillStyle = night ? '#10151f' : '#7f7a70';
          c.fillRect(left, top + 3, 32, 20);
          c.fillStyle = glass;
          c.fillRect(left + 6, top + 6, 20, 13);
          c.fillStyle = night ? '#222b3b' : '#e9e6dd';
          c.fillRect(left, top + 16, 32, 7);
          if (!night && rnd() < 0.2) {
            c.fillStyle = ['#a9563c', '#3f6d8c', '#c79a4b', '#5d7a52'][Math.floor(rnd() * 4)];
            c.fillRect(left + 2, top + 3, 28, 4);
          }
        } else {
          c.fillStyle = night ? '#202838' : '#f0eee7';
          c.fillRect(left + 8, top + 5, 16, 15);
          c.fillStyle = glass;
          c.fillRect(left + 9.5, top + 6.5, 13, 12);
          if (!night && on) {
            c.fillStyle = 'rgba(240, 236, 226, 0.6)';
            c.fillRect(left + 9.5, top + 6.5, 5, 12);
          }
        }
      }
    }
  });
  const b = new MeshBuilder();
  const tints = ['#ffffff', '#efe2cf', '#d9dfe4', '#e8c9b2', '#cfd6cf'];
  for (let i = 0; i < towers; i++) {
    const a = Math.PI * 0.5 + (rnd() - 0.5) * (theme === 'metropolis' ? 4.6 : 3.2);
    const r = track.straightLength / 2 + track.turnRadius + 330 + rnd() * 240;
    const h = (theme === 'metropolis' ? 24 : 14) + Math.pow(rnd(), 3) * (theme === 'metropolis' ? 95 : 34);
    const w = 12 + rnd() * 14;
    const x = Math.cos(a) * r * 1.05;
    const z = Math.sin(a) * r;
    const t = tints[Math.floor(rnd() * tints.length)];
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const c = (u: number, v: number, y: number): [number, number, number] => [x + (-sa * u + ca * v) * w * 0.5, y, z + (ca * u + sa * v) * w * 0.5];
    const reps = w / 14;
    const rep = h / 60;
    b.quad(c(1, -1, 0), c(-1, -1, 0), c(-1, -1, h), c(1, -1, h), t, 1, [0, 0, reps, rep]);
    b.quad(c(-1, -1, 0), c(-1, 1, 0), c(-1, 1, h), c(-1, -1, h), t, 0.8, [0, 0, reps, rep]);
    b.quad(c(1, 1, 0), c(1, -1, 0), c(1, -1, h), c(1, 1, h), t, 0.86, [0, 0, reps, rep]);
    const plain: [number, number, number, number] = [0.05, 0.99, 0.06, 0.995];
    b.quad(c(1, -1, h), c(-1, -1, h), c(-1, 1, h), c(1, 1, h), '#8d8a84', 1, plain);
    // The lift house and the tank on the roof
    for (const [u, v, k, up] of [[0.3, 0.2, 0.3, 3.2], [-0.5, -0.1, 0.16, 2]]) {
      const e = (du: number, dv: number, y: number) => c(u + du * k, v + dv * k, h + y);
      b.quad(e(1, -1, 0), e(-1, -1, 0), e(-1, -1, up), e(1, -1, up), t, 0.95, plain);
      b.quad(e(-1, -1, 0), e(-1, 1, 0), e(-1, 1, up), e(-1, -1, up), t, 0.75, plain);
      b.quad(e(1, 1, 0), e(1, -1, 0), e(1, -1, up), e(1, 1, up), t, 0.8, plain);
      b.quad(e(1, -1, up), e(-1, -1, up), e(-1, 1, up), e(1, 1, up), '#9a968e', 1, plain);
    }
  }
  facade.wrapS = facade.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshLambertMaterial({ map: facade, vertexColors: true, side: THREE.DoubleSide });
  if (night) {
    mat.emissive.set('#ffffff');
    mat.emissiveMap = facade;
    mat.emissiveIntensity = 0.75;
  }
  group.add(new THREE.Mesh(b.build(), mat));
  return { group, textures: [facade] };
}

/**
 * Painted steel and plaster that have stood outside for years: uneven paint, rain streaks down the walls and, near the
 * ground, the mud and dust of the course.
 */
export function weathered(material: THREE.MeshStandardMaterial, soil: THREE.ColorRepresentation, streaks: number, cast = false) {
  const uSoil = { value: new THREE.Color(soil) };
  material.onBeforeCompile = (s) => {
    s.uniforms.uSoil = uSoil;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying float vUpright; varying float vLid;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz; vUpright = 1.0 - abs(normal.y); vLid = normal.y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt; varying float vUpright; varying float vLid; uniform vec3 uSoil;
        // A dark line every so many metres that melts into its average before it can shimmer
        float wSeam(float at, float every, float wide) { float w = fwidth(at) * 0.75 + wide, d = abs(fract(at / every + 0.5) - 0.5) * every;
          return (1.0 - smoothstep(wide * 0.5, w, d)) * wide / w; }
        float wHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float wNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + 1.0), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float along = vAt.x * 0.83 + vAt.z * 0.56, far = length(vViewPosition);
          float worn = wNoise(vec2(along * 0.7, vAt.y * 1.1)) * 0.6 + wNoise(vec2(along * 3.1, vAt.y * 4.3 + 7.0)) * 0.4;
          float streak = smoothstep(0.55, 0.85, wNoise(vec2(along * 5.0, vAt.y * 0.35))) * vUpright;
          diffuseColor.rgb *= 0.80 + 0.17 * worn - ${streaks.toFixed(2)} * streak;
          float splash = smoothstep(0.75, 0.05, vAt.y) * (0.35 + 0.65 * wNoise(vec2(along * 9.0, vAt.y * 11.0))) * 0.55;
          float specks = smoothstep(0.74, 0.86, wNoise(vec2(along * 31.0, vAt.y * 37.0)) * 0.55 + wNoise(vec2(along * 67.0 + 3.0, vAt.y * 71.0)) * 0.45);
          splash = max(splash, specks * smoothstep(1.7, 0.7, vAt.y) * (1.0 - smoothstep(4.0, 9.0, far)) * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, uSoil, splash);
          ${cast ? `
          // Cast concrete: pores and cloudy cement, the joints between the pours, rain marks running down from every edge
          float pores = smoothstep(0.66, 0.80, wNoise(vec2(along * 23.0, (vAt.y + vAt.z * 0.5) * 23.0))) * (1.0 - smoothstep(12.0, 34.0, far));
          float cloud = wNoise(vec2(along * 0.23, (vAt.y + vAt.z) * 0.31)) * 0.6 + wNoise(vec2(along * 1.7, (vAt.y + vAt.z) * 1.9)) * 0.4;
          float runs = smoothstep(0.48, 0.80, wNoise(vec2(vAt.x * 2.3, vAt.y * 0.12 + 5.0))) * vUpright;
          float high = step(17.0, vAt.y);
          diffuseColor.rgb *= 1.0 - 0.10 * pores - 0.16 * (1.0 - cloud) - 0.15 * runs * (1.0 - high);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.93, 0.95, 0.90), runs);
          diffuseColor.rgb *= 1.0 - 0.45 * wSeam(vAt.x, 3.85, 0.035) * vUpright * (1.0 - high);
          // The roof is folded sheet metal: standing seams along the fall, laps across it, water stains under the laps
          float lid = high * smoothstep(0.55, 0.9, abs(vLid));
          float lap = wSeam(vAt.z, 4.6, 0.04);
          float stain = smoothstep(0.50, 0.85, wNoise(vec2(vAt.x * 0.9, vAt.z * 0.16))) * wNoise(vec2(vAt.x * 0.11, vAt.z * 0.2 + 9.0));
          diffuseColor.rgb *= 1.0 - lid * (0.34 * wSeam(vAt.x, 0.62, 0.05) + 0.40 * lap + 0.22 * stain);` : ''}
        }`);
  };
  material.customProgramCacheKey = () => `weathered-${streaks}-${cast}`;
  return material;
}

export function createGlassMaterial(night: boolean) {
  const tex = canvasTexture(128, 128, (c) => {
    c.fillStyle = night ? '#ffdf9e' : '#35424c';
    c.fillRect(0, 0, 128, 128);
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, night ? 'rgba(255,240,200,.9)' : 'rgba(20,28,36,.9)');
    g.addColorStop(1, night ? 'rgba(180,120,50,.7)' : 'rgba(120,140,150,.5)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = '#e8e8e4';
    c.fillRect(0, 0, 5, 128);
    c.fillRect(0, 60, 128, 3);
  });
  tex.wrapS = THREE.RepeatWrapping;
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.16, metalness: 0.35, vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        float gHash1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float gFrame;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          // Behind every pane a room: its ceiling lamps, a drawn blind here and there, people standing at the glass
          vec2 uv_ = vMapUv, pane = vec2(floor(uv_.x), step(0.47, fract(uv_.y)));
          vec2 in_ = vec2(fract(uv_.x), fract(uv_.y));
          float blur = clamp(fwidth(uv_.x) * 6.0, 0.02, 0.5);
          gFrame = max(1.0 - smoothstep(0.03, 0.05 + blur * 0.3, in_.x), 1.0 - smoothstep(0.012, 0.03 + blur * 0.1, abs(in_.y - 0.525)));
          float r1 = gHash1(vec2(pane.x, 3.0)), r2 = gHash1(vec2(pane.x, 11.0));
          vec3 eye_ = normalize(vViewPosition);
          float deep = in_.x + eye_.x * 0.35;
          float body = 0.0;
          for (float k = 0.0; k < 2.0; k++) {
            float at = 0.28 + 0.46 * k + (gHash1(vec2(pane.x, 20.0 + k)) - 0.5) * 0.24, tall = 0.40 + 0.10 * gHash1(vec2(pane.x, 30.0 + k));
            float there = step(0.42, gHash1(vec2(pane.x, 40.0 + k)));
            vec2 q = vec2(deep - at, in_.y);
            float head_ = length((q - vec2(0.0, tall)) * vec2(1.25, 0.85)) - 0.044;
            float torso = max(abs(q.x) - 0.095 * sqrt(clamp((tall - 0.045 - q.y) * 14.0, 0.0, 1.0)), q.y - tall + 0.045);
            body = max(body, there * (1.0 - smoothstep(0.0, blur, min(head_, torso))));
          }
          vec3 room = diffuseColor.rgb * (0.55 + 0.75 * r1);
          ${night
            ? 'room *= 1.0 - 0.62 * body;'
            : `float lamp_ = (1.0 - smoothstep(0.02, 0.05 + blur * 0.3, abs(in_.y - 0.86))) * smoothstep(0.1, 0.2, fract(deep * 1.5)) * (1.0 - smoothstep(0.7, 0.8, fract(deep * 1.5)));
          room = room * (1.0 - 0.72 * body) + vec3(0.50, 0.42, 0.28) * lamp_ * step(0.35, r2);`}
          float blind = step(0.80, r2) * smoothstep(0.0, blur * 0.2 + 0.01, in_.y - 0.25 - 0.5 * r1);
          room = mix(room, vec3(0.42, 0.40, 0.36) * (0.86 + 0.14 * sin(in_.y * 190.0) * (1.0 - smoothstep(0.02, 0.08, blur))), blind * 0.8);
          diffuseColor.rgb = mix(room, diffuseColor.rgb, gFrame);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.07, 0.5, gFrame);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - gFrame;')
      // No two panes hang quite true: each one throws back its own piece of the sky
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal + (vec3(gHash1(vec2(floor(vMapUv.x), 51.0)), gHash1(vec2(floor(vMapUv.x), 52.0)), 0.5) - 0.5) * 0.07);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(diffuseColor.rgb / max(sampledDiffuseColor.rgb, vec3(0.02)), vec3(1.0), gFrame);');
  };
  m.customProgramCacheKey = () => `stand-glass-${night}`;
  if (night) {
    m.emissive.set('#ffffff');
    m.emissiveMap = tex;
    m.emissiveIntensity = 0.8;
  }
  return { material: m, texture: tex };
}
