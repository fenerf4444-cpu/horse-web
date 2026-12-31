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

/** Bunches of blossom seen from the side, one colour to a cell. */
function bunches(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  const rnd = seededRandom(77);
  ['#c81f2a', '#f1ece0', '#e9ab1e', '#d9558f'].forEach((colour, k) => {
    for (let i = 0; i < 70; i++) {
      const x = k * 128 + 14 + rnd() * 100;
      const h = 30 + rnd() * 62;
      c.strokeStyle = ['#2c5522', '#1d3b17', '#41722d', '#527f38'][Math.floor(rnd() * 4)];
      c.lineWidth = 2.5 + rnd() * 3.5;
      c.beginPath();
      c.moveTo(x, 128);
      c.quadraticCurveTo(x + (rnd() - 0.5) * 8, 128 - h * 0.6, x + (rnd() - 0.5) * 22, 128 - h);
      c.stroke();
    }
    for (let i = 0; i < 26; i++) {
      const x = k * 128 + 14 + rnd() * 100;
      const y = 18 + Math.pow(rnd(), 1.4) * 70;
      const r = 5 + rnd() * 5;
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2 + i;
        c.fillStyle = colour;
        c.globalAlpha = 1;
        c.beginPath();
        c.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.45, r * 0.55, r * 0.42, a, 0, 7);
        c.fill();
        c.fillStyle = p % 2 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.14)';
        c.fill();
      }
      c.fillStyle = k === 1 ? '#d9a92f' : 'rgba(50,20,10,0.55)';
      c.beginPath();
      c.arc(x, y, r * 0.24, 0, 7);
      c.fill();
    }
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** What makes it a race day: flower beds along the rails of the straight and a row of white hospitality tents. */
export function createRaceday(track: TrackGeometryEngine, material: THREE.Material, stand: { from: number; to: number }, detail = 1) {
  const halfW = track.config.trackWidth / 2;
  const finish = track.finishArcS;
  const beds = new MeshBuilder();
  const plants: { x: number; y: number; z: number; colour: number }[][] = [[], [], [], []];
  const rnd = seededRandom(1907);
  const at = (s: number, lat: number): [number, number] => {
    const p = track.sampleCenterline(s);
    return [p.x + p.normalX * lat, p.z + p.normalZ * lat];
  };
  /** A low bank of flowers, `from` to `to` metres before the post. */
  const bed = (from: number, to: number, lat: number, wide: number) => {
    const LEN = 3;
    const high = 0.42;
    for (let d = from - 0.2; d > to + 0.1 && detail > 0.3; d -= 0.42 / Math.min(1, detail)) {
      const drift = Math.floor((from - d) / 2.7 + rnd() * 0.5) % 4;
      for (const off of [-0.34, 0, 0.34]) {
        const o = (off + (rnd() - 0.5) * 0.22) * wide;
        const [x, z] = at(finish - d + (rnd() - 0.5) * 0.4, lat + o);
        plants[drift].push({ x, y: high * (1 - (2 * Math.abs(o)) / wide) - 0.05, z, colour: 0.72 + rnd() * 0.36 });
      }
    }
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

  const group = new THREE.Group().add(flowers);
  const tufts = bunches();
  const petals = new THREE.MeshLambertMaterial({ map: tufts, alphaTest: 0.5, side: THREE.DoubleSide });
  // Light falls on a bunch from above, whichever side of it is seen
  petals.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  const m = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  plants.forEach((list, k) => {
    if (!list.length) return;
    const geo = new THREE.BufferGeometry();
    const w = 0.34;
    const h = 0.44;
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, w, h, 0, -w, h, 0, 0, 0, -w, 0, 0, w, 0, h, w, 0, h, -w], 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const [u0, u1] = [k / 4 + 0.004, (k + 1) / 4 - 0.004];
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([u0, 0, u1, 0, u1, 1, u0, 1, u0, 0, u1, 0, u1, 1, u0, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const mesh = new THREE.InstancedMesh(geo, petals, list.length);
    const tint = new THREE.Color();
    list.forEach((f, i) => {
      const size = 0.75 + rnd() * 0.5;
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(f.x, f.y, f.z), turn.setFromAxisAngle(up, rnd() * 3.14), new THREE.Vector3(size, size, size)));
      mesh.setColorAt(i, tint.setScalar(f.colour));
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
  });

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
  return { group: group.add(tents), texture, tufts };
}
