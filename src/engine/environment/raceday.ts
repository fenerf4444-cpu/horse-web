import * as THREE from 'three';
import type { TrackGeometryEngine } from '../TrackGeometryEngine';
import { MeshBuilder, seededRandom } from './meshBuilder';

const CANVAS_WHITE = '#f4f2ea';

function blossoms(seed: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  const rnd = seededRandom(seed);
  c.fillStyle = '#24461d';
  c.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 900; i++) {
    c.fillStyle = ['#2f5b25', '#1b3716', '#3d6d2c', '#4c7f35'][Math.floor(rnd() * 4)];
    c.beginPath();
    c.ellipse(rnd() * 512, rnd() * 128, 3 + rnd() * 6, 2 + rnd() * 3, rnd() * 3, 0, 7);
    c.fill();
  }
  // Blooms in drifts of one colour, denser towards the top of the bed
  const colours = ['#d8232c', '#f6f1e6', '#f0b521', '#d8232c', '#e4639a', '#f6f1e6'];
  for (let i = 0; i < 620; i++) {
    const x = rnd() * 512;
    const y = 128 * Math.pow(rnd(), 1.5);
    const r = 2.4 + rnd() * 3.4;
    c.fillStyle = colours[Math.floor(((x / 512) * colours.length + rnd() * 0.7) % colours.length)];
    for (const wrap of [0, 512, -512]) {
      c.beginPath();
      c.arc(x + wrap, y, r, 0, 7);
      c.fill();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** What makes it a race day: flower beds along the rails of the straight and a row of white hospitality tents. */
export function createRaceday(track: TrackGeometryEngine, material: THREE.Material, stand: { from: number; to: number }) {
  const halfW = track.config.trackWidth / 2;
  const finish = track.finishArcS;
  const beds = new MeshBuilder();
  const at = (s: number, lat: number): [number, number] => {
    const p = track.sampleCenterline(s);
    return [p.x + p.normalX * lat, p.z + p.normalZ * lat];
  };
  /** A low bank of flowers, `from` to `to` metres before the post. */
  const bed = (from: number, to: number, lat: number, wide: number) => {
    const LEN = 6;
    const high = 0.62;
    for (let d = from; d > to; d -= LEN) {
      const end = Math.max(to, d - LEN);
      const [ax, az] = at(finish - d, lat - wide / 2);
      const [bx, bz] = at(finish - end, lat - wide / 2);
      const [cx, cz] = at(finish - end, lat + wide / 2);
      const [dx, dz] = at(finish - d, lat + wide / 2);
      const [kx, kz] = at(finish - d, lat);
      const [lx, lz] = at(finish - end, lat);
      const u = (from - d) / LEN;
      const v = u + (d - end) / LEN;
      beds.quad([ax, 0.02, az], [bx, 0.02, bz], [lx, high, lz], [kx, high, kz], '#ffffff', [0.7, 0.7, 1, 1], [u, 0, v, 1]);
      beds.quad([cx, 0.02, cz], [dx, 0.02, dz], [kx, high, kz], [lx, high, lz], '#ffffff', [0.7, 0.7, 1, 1], [v, 0, u, 1]);
      beds.quad([ax, 0.02, az], [kx, high, kz], [lx, high, lz], [bx, 0.02, bz], '#ffffff', 0.6, [u, 0, v, 1]);
      beds.quad([cx, 0.02, cz], [lx, high, lz], [kx, high, kz], [dx, 0.02, dz], '#ffffff', 0.6, [v, 0, u, 1]);
    }
  };
  const run = Math.min(track.straightLength * 0.7, 260);
  for (let d = run; d > 12; d -= 34) bed(d, d - 22, -halfW - 2.5, 1.3);
  bed(9, 3, -halfW - 3.6, 1.6);
  bed(-3, -9, -halfW - 3.6, 1.6);
  for (let d = run; d > 0; d -= 44) bed(d, d - 26, halfW + 2.2, 1.1);
  const texture = blossoms(track.config.adBoardColors.length + 41);
  const flowers = new THREE.Mesh(beds.build(), new THREE.MeshStandardMaterial({ map: texture, vertexColors: true, roughness: 0.95, emissive: '#ffffff', emissiveMap: texture, emissiveIntensity: 0.1 }));
  flowers.receiveShadow = true;

  // Peaked marquees where the stand ends, on the way into the straight and past the post
  const b = new MeshBuilder();
  const lat = halfW + 19;
  const SIZE = 9;
  const tent = (s: number) => {
    const p = track.sampleCenterline(s);
    b.matrix.makeRotationY(-p.headingRad).setPosition(p.x + p.normalX * lat, 0, p.z + p.normalZ * lat);
    const h = SIZE / 2;
    const EAVE = 3.1;
    const PEAK = 6.4;
    for (const [x, z] of [[-h, -h], [h, -h], [-h, h], [h, h]]) b.tube([x, 0, z], [x, EAVE, z], 0.07, 0.07, '#d9d7cf', 6);
    // The roof sags between eave and peak like stretched canvas
    const ring = (r: number, y: number): [number, number, number][] => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]];
    const rings = [ring(h, EAVE - 0.55), ring(h, EAVE), ring(h * 0.48, EAVE + 1.0), ring(h * 0.13, EAVE + 2.3), ring(0.03, PEAK)];
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let k = 0; k < 4; k++) {
        const n = (k + 1) % 4;
        const shade = i === 0 ? 0.9 : 1;
        b.quad(rings[i][n], rings[i][k], rings[i + 1][k], rings[i + 1][n], i === 0 ? track.config.adBoardColors[0] : CANVAS_WHITE, shade);
      }
    }
    b.quad([h, 0, h], [-h, 0, h], [-h, EAVE - 0.5, h], [h, EAVE - 0.5, h], CANVAS_WHITE, 0.78);
    b.quad([-h, 0, h], [h, 0, h], [h, EAVE - 0.5, h], [-h, EAVE - 0.5, h], CANVAS_WHITE, 0.62);
    b.tube([0, PEAK, 0], [0, PEAK + 1.1, 0], 0.03, 0.02, '#d9d7cf', 5);
    b.quad([0, PEAK + 0.55, 0], [1.3, PEAK + 0.7, 0], [1.3, PEAK + 0.95, 0], [0, PEAK + 1.1, 0], track.config.adBoardColors[1]);
    b.quad([1.3, PEAK + 0.7, 0], [0, PEAK + 0.55, 0], [0, PEAK + 1.1, 0], [1.3, PEAK + 0.95, 0], track.config.adBoardColors[1]);
    b.matrix.identity();
  };
  const origin = track.sampleCenterline(finish).x;
  const before = origin - stand.from + SIZE;
  const after = stand.to - origin + SIZE;
  for (let i = 0; i < 9 && finish - before - i * (SIZE + 0.6) > 6; i++) tent(finish - before - i * (SIZE + 0.6));
  for (let i = 0; i < 4 && finish + after + i * (SIZE + 0.6) < track.straightLength - 4; i++) tent(finish + after + i * (SIZE + 0.6));
  const tents = new THREE.Mesh(b.build(), material);
  tents.castShadow = true;
  tents.receiveShadow = true;
  return { group: new THREE.Group().add(flowers, tents), texture };
}
