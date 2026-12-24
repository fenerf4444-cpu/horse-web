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

/** White running rails: rounded top rail on goose-neck posts, split in chunks so culling works. */
export function createRails(track: TrackGeometryEngine, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const halfW = track.config.trackWidth * 0.5;
  const sides: { lat: number; lean: number }[] = [
    { lat: -halfW - 0.45, lean: 0.42 },
    { lat: halfW + 0.45, lean: -0.42 },
    { lat: -halfW - 3.6 - 13.4, lean: 0.3 },
  ];
  const step = 3.75;
  const total = Math.floor(track.lapLength / step);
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
        b.tube(point(i, lean, 1.12), point(i + 1, lean, 1.12), 0.062, 0.062, WHITE, 7);
        b.tube(point(i, 0, 0), point(i, 0, 0.72), 0.038, 0.034, WHITE, 6);
        b.tube(point(i, 0, 0.72), point(i, lean * 0.6, 1.0), 0.034, 0.03, WHITE, 6);
        b.tube(point(i, lean * 0.6, 1.0), point(i, lean, 1.11), 0.03, 0.028, WHITE, 5);
      }
      const m = new THREE.Mesh(b.build(), material);
      m.castShadow = true;
      m.receiveShadow = false;
      group.add(m);
    }
  }
  return group;
}

/** Cantilevered grandstand; returns the seats so the crowd can fill them. */
export function createGrandstand(params: {
  track: TrackGeometryEngine;
  material: THREE.Material;
  glass: THREE.Material;
  night: boolean;
}): { group: THREE.Group; seats: SeatSpot[]; from: number; to: number } {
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
  const len = Math.min(170, track.straightLength * 0.62);
  const cx = finish.x - len * 0.32;
  const curve = 9;
  const bend = (x: number) => -curve * Math.pow(Math.abs(x) / (len / 2), 2.4);
  const segs = 22;
  const b = new MeshBuilder();
  const g = new MeshBuilder();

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
    const parts = 5;
    for (let k = 0; k < parts; k++) {
      const t0 = k / parts;
      const t1 = (k + 1) / parts;
      const z0 = THREE.MathUtils.lerp(back + 3, roofFront, t0);
      const z1 = THREE.MathUtils.lerp(back + 3, roofFront, t1);
      const y0 = roofY + sweep(t0);
      const y1 = roofY + sweep(t1);
      const th0 = THREE.MathUtils.lerp(1.3, 0.35, t0);
      const th1 = THREE.MathUtils.lerp(1.3, 0.35, t1);
      b.quad([X0, y0, z0 + o0], [X1, y0, z0 + o1], [X1, y1, z1 + o1], [X0, y1, z1 + o0], '#eef0f0', 1);
      soffit(z1, z0, y1 - th1, y0 - th0, '#e4e1d8', 0.95 - 0.1 * (1 - t1), 0.55 + 0.35 * t0);
    }
    const yf = roofY + sweep(1);
    wall(roofFront, yf - 0.6, yf + 0.12, accent, 1, 1);
    wall(roofFront - 0.02, yf - 0.36, yf - 0.24, second, 1, 1);
    // structure
    if (i % 2 === 0) {
      b.tube([X0, 0, back - 0.4 + o0], [X0, roofY + 0.3, back - 0.4 + o0], 0.42, 0.34, WHITE, 10);
      b.tube([X0, roofY - 2.6, back - 0.4 + o0], [X0, yf - 0.55, roofFront + 3 + o0], 0.2, 0.1, WHITE, 8);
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
  // roof flags
  for (let i = 0; i <= 6; i++) {
    const x = -len / 2 + (i / 6) * len;
    b.tube([cx + x, roofY + 2, roofFront + 1 + bend(x)], [cx + x, roofY + 7.5, roofFront + 1 + bend(x)], 0.06, 0.04, WHITE, 6);
  }
  const body = new THREE.Mesh(b.build(), material);
  body.receiveShadow = false;
  group.add(body, new THREE.Mesh(g.build(), glass));

  // Standing crowd on the apron, close to the outside rail.
  const railZ = track.turnRadius + halfW;
  for (let i = 0; i < 620; i++) {
    const x = (rnd() - 0.5) * len * 1.12;
    const k = rnd();
    seats.push({ x: cx + x, y: 0, z: railZ + 3.4 + k * k * 8.5, shade: 1, standing: true });
  }
  if (night) {
    const lamp = new THREE.PointLight('#ffe8c4', 900, 90, 1.6);
    lamp.position.set(finish.x, roofY - 3, front - 3);
    group.add(lamp);
  }
  return { group, seats, from: cx - len / 2 + track.straightLength / 2 - 10, to: cx + len / 2 + track.straightLength / 2 + 10 };
}

export function createFlags(track: TrackGeometryEngine, uniforms: { uTime: { value: number }; uWind: { value: number } }) {
  const tex = canvasTexture(192, 128, (c) => {
    c.fillStyle = '#e30a17';
    c.fillRect(0, 0, 192, 128);
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(64, 64, 32, 0, 7);
    c.fill();
    c.fillStyle = '#e30a17';
    c.beginPath();
    c.arc(72, 64, 25.6, 0, 7);
    c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = Math.PI + (i * Math.PI) / 5;
      const r = i % 2 ? 6.1 : 16;
      c.lineTo(107 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    }
    c.fill();
  });
  const finish = track.sampleCenterline(track.finishArcS);
  const len = Math.min(170, track.straightLength * 0.62);
  const cx = finish.x - len * 0.32;
  const front = track.turnRadius + track.config.trackWidth / 2 + 15;
  const roofTop = 1.9 + 13 * 0.4 + 4.4 + 14 * 0.56 + 5.2 + 7.4;
  const geo = new THREE.PlaneGeometry(2.7, 1.8, 10, 3).translate(1.35, -0.9, 0);
  const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = uniforms.uTime;
    s.uniforms.uWind = uniforms.uWind;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float k = position.x / 2.7; float ph = instanceMatrix[3][0];
        transformed.z += sin(position.x * 3.2 - uTime * (5.0 + uWind * 2.0) + ph) * 0.24 * k;
        transformed.y -= k * k * 0.5 / uWind;`
      );
  };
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
  const labels: [string, string, string][] = [
    [hippo.name.toLocaleUpperCase('tr-TR'), a, '#ffffff'],
    ['RÜZGÂRLA YARIŞ', '#f4f2ea', a],
    ['KOŞU HEYECANI', b2, '#14181d'],
    ['TULPAR KOŞUSU', '#13294b', '#ffffff'],
    ['DOĞUŞTAN HIZLI', '#7d1022', '#ffffff'],
    ['SAFKAN TUTKUSU', '#f4f2ea', '#13294b'],
    ['SON DÜZLÜK', '#0c5b3b', '#ffffff'],
    [hippo.city.toLocaleUpperCase('tr-TR'), '#14181d', b2],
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
    b.quad(at(l, 0.08), at(r, 0.08), at(r, 1.0), at(l, 1.0), '#ffffff', 1, [0, v0, 1, v1]);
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
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(x, y, 63, 0, 7);
      c.fill();
      c.fillStyle = '#c8102e';
      c.beginPath();
      c.arc(x, y, 56, 0, 7);
      c.fill();
      c.fillStyle = '#ffffff';
      c.font = '800 74px "Barlow Condensed", Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      if (i < 15) c.fillText(String(i + 1), x, y + 5);
      else {
        c.beginPath();
        c.arc(x, y, 30, 0, 7);
        c.fill();
      }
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
    disc.quad([x - rx, y - r, z - rz], [x + rx, y - r, z + rz], [x + rx, y + r, z + rz], [x - rx, y + r, z - rz], '#ffffff', 1, [u, v, u + 0.125, v + 0.5]);
  };
  for (let m = 100; m < Math.min(track.raceDistance, 1500); m += m < 600 ? 100 : 200) {
    const p = track.sampleCenterline(track.finishArcS - m);
    for (const lat of [-halfW - 1.1]) {
      const x = p.x + p.normalX * lat;
      const z = p.z + p.normalZ * lat;
      for (let k = 0; k < 7; k++) {
        b.tube([x, k * 0.42, z], [x, (k + 1) * 0.42, z], 0.07, 0.07, k % 2 ? WHITE : '#0f7a45', 10);
      }
      face(x - p.tangentX * 0.09, 3.3, z - p.tangentZ * 0.09, -p.tangentX, -p.tangentZ, 0.42, m / 100 - 1);
      face(x + p.tangentX * 0.09, 3.3, z + p.tangentZ * 0.09, p.tangentX, p.tangentZ, 0.42, m / 100 - 1);
    }
  }
  const f = track.sampleCenterline(track.finishArcS);
  const outer: [number, number] = [f.x + f.normalX * (halfW + 1.2), f.z + f.normalZ * (halfW + 1.2)];
  const innerPos: [number, number] = [f.x - f.normalX * (halfW + 1.2), f.z - f.normalZ * (halfW + 1.2)];
  // gantry over the line
  const innerLeg = new MeshBuilder();
  for (const [leg, [x, z]] of [[b, outer], [innerLeg, innerPos]] as const) {
    leg.tube([x - 0.35, 0, z], [x - 0.35, 7.4, z], 0.1, 0.1, WHITE, 10);
    leg.tube([x + 0.35, 0, z], [x + 0.35, 7.4, z], 0.1, 0.1, WHITE, 10);
    for (let y = 0.6; y < 7; y += 0.8) leg.tube([x - 0.35, y, z], [x + 0.35, y + 0.4, z], 0.03, 0.03, STEEL, 5);
  }
  for (const y of [6.3, 7.4]) {
    b.tube([outer[0] - 0.35, y, outer[1]], [innerPos[0] - 0.35, y, innerPos[1]], 0.07, 0.07, WHITE, 8);
    b.tube([outer[0] + 0.35, y, outer[1]], [innerPos[0] + 0.35, y, innerPos[1]], 0.07, 0.07, WHITE, 8);
  }
  const structure = new THREE.Mesh(b.build(), material);
  structure.castShadow = true;
  const discs = new THREE.Mesh(disc.build(), new THREE.MeshStandardMaterial({ map: numbers, roughness: 0.5, alphaTest: 0.5 }));

  const bannerTex = canvasTexture(1024, 64, (c) => {
    c.fillStyle = '#a40f26';
    c.fillRect(0, 0, 1024, 64);
    for (let i = 0; i < 64; i++) {
      c.fillStyle = i % 2 ? '#ffffff' : '#14181d';
      c.fillRect(i * 16, 0, 16, 7);
      c.fillStyle = i % 2 ? '#14181d' : '#ffffff';
      c.fillRect(i * 16, 57, 16, 7);
    }
    c.fillStyle = '#ffffff';
    c.font = '800 42px "Barlow Condensed", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const x of [170, 512, 854]) c.fillText('FİNİŞ', x, 34);
  });
  const ban = new MeshBuilder();
  for (const d of [-0.4, 0.4]) {
    const o: [number, number, number] = [outer[0] + d, 6.3, outer[1]];
    const i: [number, number, number] = [innerPos[0] + d, 6.3, innerPos[1]];
    const up = (p: [number, number, number]): [number, number, number] => [p[0], 7.4, p[2]];
    if (d < 0) ban.quad(i, o, up(o), up(i), '#ffffff');
    else ban.quad(o, i, up(i), up(o), '#ffffff');
  }
  const banner = new THREE.Mesh(ban.build(), new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.7 }));
  banner.castShadow = true;

  // The winning post itself and the near leg of the gantry, hidden while the photo-finish camera shoots across the line.
  const inner = new THREE.Group();
  inner.add(new THREE.Mesh(innerLeg.build(), material));
  const w = new MeshBuilder();
  const wx = f.x - f.normalX * (halfW + 0.95);
  const wz = f.z - f.normalZ * (halfW + 0.95);
  for (let k = 0; k < 9; k++) w.tube([wx, k * 0.5, wz], [wx, (k + 1) * 0.5, wz], 0.09, 0.09, k % 2 ? WHITE : '#c8102e', 12);
  inner.add(new THREE.Mesh(w.build(), material));
  const wd = new MeshBuilder();
  for (const d of [-1, 1]) {
    const r = 0.62;
    const x = wx + d * 0.1;
    if (d < 0) wd.quad([x, 4.6, wz - r], [x, 4.6, wz + r], [x, 4.6 + 2 * r, wz + r], [x, 4.6 + 2 * r, wz - r], '#ffffff', 1, [0.875, 0, 1, 0.5]);
    else wd.quad([x, 4.6, wz + r], [x, 4.6, wz - r], [x, 4.6 + 2 * r, wz - r], [x, 4.6 + 2 * r, wz + r], '#ffffff', 1, [0.875, 0, 1, 0.5]);
  }
  inner.add(new THREE.Mesh(wd.build(), discs.material));
  return { group: new THREE.Group().add(structure, discs, banner), inner, textures: [numbers, bannerTex] };
}

export interface StartGate {
  group: THREE.Group;
  doors: THREE.Group[];
  home: THREE.Vector3;
  away: THREE.Vector3;
  textures: THREE.Texture[];
}

export function createStartGate(track: TrackGeometryEngine, material: THREE.Material): StartGate {
  const hippo = track.config;
  const group = new THREE.Group();
  const start = track.sampleHorsePosition(0, (hippo.laneCount - 1) / 2);
  const width = track.laneWidth;
  const total = hippo.laneCount * width;
  const accent = '#0f6b46';
  const b = new MeshBuilder();
  const back = -2.0;
  const nose = 1.75;
  for (let l = 0; l <= hippo.laneCount; l++) {
    const z = track.laneToLateralOffset(l - 0.5);
    b.box((back + nose) / 2, 0.98, z, nose - back, 1.05, 0.16, '#d8ddd8');
    b.box((back + nose) / 2, 1.0, z, nose - back - 0.5, 0.7, 0.22, accent);
    b.tube([back, 0, z], [back, 2.75, z], 0.06, 0.06, WHITE, 8);
    b.tube([nose, 0, z], [nose, 2.75, z], 0.07, 0.07, WHITE, 8);
    b.tube([back, 2.1, z], [nose, 2.1, z], 0.04, 0.04, WHITE, 6);
    b.tube([back, 2.75, z], [nose, 2.75, z], 0.05, 0.05, WHITE, 6);
    b.box(back - 0.05, 0.35, z, 0.5, 0.12, 0.3, '#2b2f33');
  }
  for (const x of [back, nose]) b.box(x, 2.95, 0, 0.35, 0.42, total + 0.5, x > 0 ? accent : WHITE);
  b.box(nose + 0.01, 3.28, 0, 0.25, 0.1, total + 0.5, WHITE);
  for (const z of [-total / 2 - 0.9, total / 2 + 0.9]) {
    b.box(-0.2, 1.2, z, 3.9, 1.5, 0.9, WHITE);
    b.box(-0.2, 0.75, z, 3.94, 0.35, 0.94, accent);
    for (const x of [-1.4, 1.1]) {
      b.tube([x, 0.42, z - 0.5], [x, 0.42, z + 0.5], 0.42, 0.42, '#1b1c1e', 16, true);
      b.tube([x, 0.42, z + 0.5], [x, 0.42, z - 0.5], 0.2, 0.2, '#c9ccd0', 12, true);
    }
  }
  const frame = new THREE.Mesh(b.build(), material);
  frame.castShadow = true;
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
  const doorMesh = new MeshBuilder();
  doorMesh.box(0, 0, 0, 0.08, 1.05, width * 0.46, '#e9ecea');
  doorMesh.box(0.01, 0, 0, 0.12, 0.68, width * 0.36, accent);
  const doorGeo = doorMesh.build();
  for (let l = 0; l < hippo.laneCount; l++) {
    const z = track.laneToLateralOffset(l);
    const u = (l % 16) / 16;
    for (const [x, d] of [[nose + 0.19, 1], [back - 0.19, -1]] as const) {
      const r = 0.2;
      if (d > 0) nb.quad([x, 2.75, z + r], [x, 2.75, z - r], [x, 3.15, z - r], [x, 3.15, z + r], '#ffffff', 1, [u, 0.05, u + 0.0625, 0.95]);
      else nb.quad([x, 2.75, z - r], [x, 2.75, z + r], [x, 3.15, z + r], [x, 3.15, z - r], '#ffffff', 1, [u, 0.05, u + 0.0625, 0.95]);
    }
    for (const side of [-1, 1]) {
      const hinge = new THREE.Group();
      hinge.position.set(nose, 1.0, z + side * width * 0.47);
      const leaf = new THREE.Mesh(doorGeo, material);
      leaf.position.z = -side * width * 0.235;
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
  return { group, doors, home, away, textures: [numbers] };
}

export interface VideoBoard {
  group: THREE.Group;
  draw: (lines: { place: number; number: number; name: string; color: string }[], remaining: number, title: string) => void;
  texture: THREE.Texture;
}

export function createVideoBoard(track: TrackGeometryEngine, material: THREE.Material): VideoBoard {
  const halfW = track.config.trackWidth / 2;
  const x = track.finishArcS - track.straightLength / 2 + 46;
  const z = track.turnRadius - halfW - 27;
  const b = new MeshBuilder();
  const W = 19;
  const H = 9.4;
  b.box(0, 8.2, -0.45, W + 0.9, H + 0.9, 0.7, '#1d2126');
  for (const s of [-1, 1]) {
    b.tube([s * 6.5, 0, -0.5], [s * 6.5, 4, -0.5], 0.32, 0.32, STEEL, 10);
    b.tube([s * 6.5, 0, -3.6], [s * 6.5, 11, -0.9], 0.14, 0.14, STEEL, 8);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(W, H),
    new THREE.MeshBasicMaterial({ map: texture, color: '#d8dce2', toneMapped: false })
  );
  screen.position.set(0, 8.2, -0.08);
  const group = new THREE.Group().add(new THREE.Mesh(b.build(), material), screen);
  group.position.set(x, 0, z);
  group.rotation.y = -0.42;
  return {
    group,
    texture,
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
    [track.straightLength + Math.PI * track.turnRadius * 0.5, halfW + 18],
    [track.straightLength + Math.PI * track.turnRadius + track.straightLength * 0.3, halfW + 18],
    [track.straightLength + Math.PI * track.turnRadius + track.straightLength * 0.8, halfW + 18],
    [track.lapLength - Math.PI * track.turnRadius * 0.5, halfW + 18],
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
  return { group, textures };
}

/** Far silhouettes: hills everywhere, a skyline for the city tracks. */
export function createHorizon(track: TrackGeometryEngine, hippo: HippodromeConfig, night: boolean) {
  const rnd = seededRandom(hashString(hippo.id) ^ 77);
  const group = new THREE.Group();
  const theme = hippo.environmentTheme;
  const high = theme === 'highland' ? 1.9 : theme === 'steppe' ? 1.1 : theme === 'coastal' ? 1.2 : theme === 'mediterranean' ? 1.4 : 0.7;
  const base = theme === 'steppe' ? '#8a7c58' : theme === 'mediterranean' ? '#6f7550' : '#55694a';
  for (let layer = 0; layer < 2; layer++) {
    const b = new MeshBuilder();
    const r = 720 + layer * 190;
    const n = 96;
    const p = [rnd() * 6, rnd() * 6, rnd() * 6];
    const h = (i: number) => {
      const a = (i / n) * Math.PI * 2;
      const v = Math.sin(a * 3 + p[0]) * 0.5 + Math.sin(a * 7 + p[1]) * 0.3 + Math.sin(a * 17 + p[2]) * 0.14;
      return Math.max(6, (24 + layer * 34 + v * (22 + layer * 18)) * high);
    };
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const c0: [number, number] = [Math.cos(a0) * r, Math.sin(a0) * r];
      const c1: [number, number] = [Math.cos(a1) * r, Math.sin(a1) * r];
      b.quad([c0[0], -2, c0[1]], [c1[0], -2, c1[1]], [c1[0] * 1.12, h(i + 1), c1[1] * 1.12], [c0[0] * 1.12, h(i), c0[1] * 1.12], base, [0.9, 0.9, 1.1, 1.1]);
    }
    const m = new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    m.scale.setScalar(1 - 0.0 * layer);
    group.add(m);
  }
  const towers = theme === 'metropolis' ? 90 : theme === 'arena' ? 60 : theme === 'coastal' ? 46 : 22;
  const facade = canvasTexture(128, 256, (c) => {
    c.fillStyle = night ? '#1a2130' : '#d8d5cc';
    c.fillRect(0, 0, 128, 256);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 12; x++) {
        const on = rnd() < 0.42;
        c.fillStyle = night ? (on ? (rnd() < 0.6 ? '#ffd896' : '#dfe9ff') : '#0d1420') : rnd() < 0.5 ? '#6d7f90' : '#8496a5';
        c.fillRect(x * 10.6 + 2, y * 8 + 2, 6.8, 4.6);
      }
    }
  });
  const b = new MeshBuilder();
  const tints = ['#ffffff', '#efe2cf', '#d9dfe4', '#e8c9b2', '#cfd6cf'];
  for (let i = 0; i < towers; i++) {
    const a = Math.PI * 0.5 + (rnd() - 0.5) * (theme === 'metropolis' ? 4.6 : 3.2);
    const r = track.straightLength / 2 + track.turnRadius + 120 + rnd() * 260;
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
    b.quad(c(1, -1, h), c(-1, -1, h), c(-1, 1, h), c(1, 1, h), '#8d8a84', 1, [0, 0, 0.01, 0.01]);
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
  if (night) {
    m.emissive.set('#ffffff');
    m.emissiveMap = tex;
    m.emissiveIntensity = 0.8;
  }
  return { material: m, texture: tex };
}
