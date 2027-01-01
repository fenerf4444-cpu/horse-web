import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TrackGeometryEngine } from '../TrackGeometryEngine';
import { INNER_COURSE_GAP, INNER_COURSE_WIDTH } from './ground';
import { hashString, MeshBuilder, seededRandom } from './meshBuilder';

/** Bodywork whose windows, pillars, door gaps and stripe are drawn per pixel: clean edges, and glass that mirrors the sky. */
function bodywork(paint: THREE.Color, stripe: THREE.Color, band: [number, number], glass: [number, number], wheels: number[], van: boolean) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0, envMapIntensity: 1.1 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uPaint: { value: paint }, uStripe: { value: stripe }, uBand: { value: new THREE.Vector2(...band) }, uGlass: { value: new THREE.Vector2(...glass) }, uAxles: { value: new THREE.Vector2(wheels[0], wheels[1]) },
    });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec2 vShell;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vShell = uv;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec2 vShell; uniform vec3 uPaint, uStripe; uniform vec2 uBand, uGlass, uAxles; float pane = 0.0, hollow = 0.0;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        if (vShell.x > 5.0) {
          float roof = vShell.x - 10.0, side = abs(vShell.y), w = fwidth(vAt.y) + 0.004, wx = fwidth(vAt.x) + 0.004;
          float tall = smoothstep(uGlass.x - w, uGlass.x + w, vAt.y) * (1.0 - smoothstep(uGlass.y - w, uGlass.y + w, vAt.y));
          float run = vAt.x - ${van ? '0.62' : '-0.72'};
          float pillar = smoothstep(0.045 - wx, 0.045 + wx, abs(mod(run + 0.58, 1.16) - 0.58));
          float doors = ${van ? 'smoothstep(0.55, 0.6, vAt.x)' : 'smoothstep(-1.95, -1.9, vAt.x)'};
          pane = tall * pillar * doors * step(1.42, roof) * smoothstep(0.72, 0.76, side);
          pane = max(pane, smoothstep(uGlass.x - w, uGlass.x + w, vAt.y) * smoothstep(1.16, 1.2, roof) * (1.0 - smoothstep(1.66, 1.7, roof)) * (1.0 - smoothstep(0.84, 0.88, side)));
          vec3 c = mix(uPaint, uStripe, smoothstep(uBand.x - w, uBand.x + w, vAt.y) * (1.0 - smoothstep(uBand.y - w, uBand.y + w, vAt.y)) * step(0.6, side));
          // Gaps round the doors, and the handle under each window
          float gap = (1.0 - smoothstep(0.008, 0.008 + wx, abs(mod(run + 0.58, 1.16) - 0.58))) * step(0.72, side) * doors * step(0.45, vAt.y) * (1.0 - step(uGlass.x, vAt.y));
          c *= 1.0 - 0.6 * gap;
          c = mix(c, vec3(0.03), step(abs(mod(run + 0.58, 1.16) - 0.20), 0.07) * step(abs(vAt.y - uGlass.x + 0.13), 0.014) * step(0.72, side) * doors);
          float arch = min(length(vec2(vAt.x - uAxles.x, vAt.y - 0.36)), length(vec2(vAt.x - uAxles.y, vAt.y - 0.36)));
          hollow = max(1.0 - smoothstep(0.415 - w, 0.415 + w, arch), 1.0 - smoothstep(0.40, 0.42, vAt.y));
          c = mix(c, vec3(0.012), hollow);
          c *= 1.0 - 0.25 * smoothstep(0.9, 0.35, vAt.y);
          diffuseColor.rgb = mix(c, vec3(0.012, 0.018, 0.022), pane);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vShell.x > 5.0) roughnessFactor = mix(mix(0.30, 0.95, hollow), 0.06, pane);');
  };
  mat.customProgramCacheKey = () => `bodywork-${van}`;
  return mat;
}

const TYRE = '#15171a';
const GLASS = '#26333f';

/** A pressed-steel shell: rounded sections strung along x, each `[x, sill, roof, half width at the waist]`; glass between `glassAt` heights. */
function shell(sections: [number, number, number, number][], colours: { body: string; stripe: string; band: [number, number]; glass: [number, number] }, wheels: number[]) {
  const ring = 84;
  const pos: number[] = [];
  const idx: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const [body, stripe, glass, dark] = [colours.body, colours.stripe, GLASS, '#1b1e22'].map((c) => new THREE.Color(c));
  const fine: [number, number, number, number][] = [];
  sections.forEach((a, i) => {
    const b = sections[i + 1];
    const parts = b ? 14 : 1;
    for (let k = 0; k < parts; k++) fine.push(a.map((v, c) => v + ((b ?? a)[c] - v) * (k / parts)) as [number, number, number, number]);
  });
  const waist = 1.02;
  fine.forEach(([x, sill, roof, half], i) => {
    for (let k = 0; k < ring; k++) {
      const t = (k / ring) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      // Between a box and an oval, drawn in towards the roof
      const u = Math.sign(c) * Math.pow(Math.abs(c), 0.32);
      const v = Math.sign(s) * Math.pow(Math.abs(s), 0.42);
      const y = (sill + roof) / 2 + (v * (roof - sill)) / 2;
      const tuck = y > waist ? 1 - 0.2 * ((y - waist) / 0.85) : 1 - 0.08 * ((waist - y) / 0.7);
      pos.push(x, y, u * half * tuck);
      const window = y > colours.glass[0] && y < colours.glass[1] && roof > 1.45 && Math.abs(u) > 0.35;
      const screen = roof > 1.2 && roof < 1.72 && y > colours.glass[0];
      const arch = wheels.some((w) => Math.hypot(x - w, y - 0.36) < 0.44);
      const tone = arch || y < sill + 0.06 ? dark : window || screen ? glass : y > colours.band[0] && y < colours.band[1] ? stripe : body;
      col.push(tone.r, tone.g, tone.b);
      uv.push(10 + roof, u);
      if (i) {
        const a = (i - 1) * ring + k;
        const b = (i - 1) * ring + ((k + 1) % ring);
        idx.push(a, a + ring, b, b, a + ring, b + ring);
      }
    }
  });
  for (const at of [0, fine.length - 1]) {
    const mid = pos.length / 3;
    pos.push(fine[at][0], (fine[at][1] + fine[at][2]) / 2, 0);
    col.push(body.r, body.g, body.b);
    uv.push(12, 0);
    for (let k = 0; k < ring; k++) {
      const a = at * ring + k;
      const b = at * ring + ((k + 1) % ring);
      idx.push(...(at ? [mid, b, a] : [mid, a, b]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Nose towards +x, standing on y = 0. */
function vehicle(kind: 'camera' | 'ambulance') {
  const b = new MeshBuilder();
  const van = kind === 'ambulance';
  const axles = van ? [-1.55, 1.6] : [-1.4, 1.45];
  const body = van
    ? shell(
        [[-2.65, 0.5, 2.3, 0.94], [-2.55, 0.34, 2.46, 0.98], [0.75, 0.32, 2.48, 0.98], [1.2, 0.32, 2.3, 0.97], [1.85, 0.32, 1.36, 0.95], [2.5, 0.36, 1.14, 0.9], [2.66, 0.46, 0.92, 0.82]],
        { body: '#f4f5f2', stripe: '#c8102e', band: [1.0, 1.24], glass: [1.36, 1.98] }, axles)
    : shell(
        [[-2.32, 0.52, 1.1, 0.84], [-2.22, 0.4, 1.42, 0.9], [-1.85, 0.34, 1.7, 0.92], [0.25, 0.32, 1.74, 0.93], [0.55, 0.32, 1.68, 0.93], [1.15, 0.32, 1.12, 0.93], [1.95, 0.34, 1.0, 0.9], [2.28, 0.44, 0.82, 0.8]],
        { body: '#e9ecef', stripe: '#c8871a', band: [0.72, 0.84], glass: [1.1, 1.58] }, axles);
  const nose = van ? 2.6 : 2.2;
  const tail = van ? -2.62 : -2.28;
  for (const side of [-1, 1]) {
    b.box(nose, 0.74, side * 0.6, 0.14, 0.13, 0.3, '#fdfbe8');
    b.box(tail, 0.86, side * 0.7, 0.08, 0.24, 0.16, '#a5141b');
    b.box(van ? 1.5 : 0.92, 1.22, side * 1.06, 0.12, 0.17, 0.24, TYRE);
  }
  b.box(nose + 0.02, 0.56, 0, 0.1, 0.14, 0.9, TYRE);
  if (van) {
    b.box(0.5, 2.54, 0, 0.32, 0.13, 1.3, '#2f6fe0');
    b.box(-0.9, 1.7, 0, 0.62, 0.17, 1.965, '#c8102e');
    b.box(-0.9, 1.7, 0, 0.17, 0.62, 1.965, '#c8102e');
  } else {
    // stabilised camera on the roof, turned at the field
    b.box(-0.6, 1.76, 0, 1.7, 0.04, 1.3, '#2a2e33');
    for (const x of [-1.35, 0.15]) b.tube([x, 1.76, -0.62], [x, 1.76, 0.62], 0.025, 0.025, '#8d949b', 6);
    b.tube([-0.6, 1.74, 0], [-0.6, 2.3, 0], 0.07, 0.05, '#8d949b', 10);
    b.tube([-0.6, 2.28, 0], [-0.6, 2.42, 0], 0.17, 0.17, TYRE, 14, true);
    b.tube([-0.6, 2.62, -0.2], [-0.6, 2.62, 0.3], 0.2, 0.2, '#30353b', 14, true);
    b.tube([-0.6, 2.62, 0.3], [-0.6, 2.62, 0.62], 0.11, 0.14, '#0b0c0e', 14, true);
  }
  for (const x of axles) for (const side of [-1, 1]) {
    b.tube([x, 0.35, side * 0.7], [x, 0.35, side * 0.93], 0.35, 0.35, TYRE, 20, true);
    b.tube([x, 0.35, side * 0.92], [x, 0.35, side * 0.945], 0.215, 0.2, '#aab1b8', 16, true);
    b.tube([x, 0.35, side * 0.94], [x, 0.35, side * 0.96], 0.06, 0.05, '#5b6168', 10, true);
  }
  return mergeGeometries([body, b.build()])!;
}

/** What moves around a race besides the horses: the camera car, the following ambulance and a flock of birds. */
export function createTrackLife(track: TrackGeometryEngine, uTime: { value: number }, night: boolean) {
  const group = new THREE.Group();
  const lat = -track.config.trackWidth / 2 - INNER_COURSE_GAP - INNER_COURSE_WIDTH / 2 - 2.5; // well behind the inner cameras
  const cars = (['camera', 'ambulance'] as const).map((kind) => {
    const mesh = new THREE.Mesh(
      vehicle(kind),
      kind === 'ambulance'
        ? bodywork(new THREE.Color('#e4e6e3'), new THREE.Color('#c8102e'), [1.0, 1.24], [1.36, 1.98], [-1.55, 1.6], true)
        : bodywork(new THREE.Color('#dfe3e6'), new THREE.Color('#c8871a'), [0.72, 0.8], [1.1, 1.58], [-1.4, 1.45], false)
    );
    mesh.castShadow = true;
    // Broadcast lenses share this ground; a car right in front of one is left out of its picture.
    mesh.onBeforeRender = (_r, _s, camera) => {
      const near = Math.hypot(camera.position.x - mesh.position.x, camera.position.z - mesh.position.z) < 16;
      mesh.geometry.setDrawRange(0, near ? 0 : Infinity);
    };
    group.add(mesh);
    return mesh;
  });
  const place = (mesh: THREE.Mesh, raceDistance: number) => {
    const p = track.sampleCenterline(track.raceDistanceToArcS(raceDistance));
    mesh.position.set(p.x + p.normalX * lat, 0, p.z + p.normalZ * lat);
    mesh.rotation.y = -p.headingRad;
  };

  if (!night) {
    const rnd = seededRandom(hashString(track.config.id));
    const pos: number[] = [];
    const bird: number[] = [];
    for (let i = 0; i < 26; i++) {
      const at = [rnd() * 26 - 13, rnd() * 5, rnd() * 20 - 10, rnd() * 6.3];
      for (const side of [-1, 1]) for (const v of [[0.22, 0], [-0.18, 0], [-0.12, side * 0.62]]) {
        pos.push(v[0], 0, v[1]);
        bird.push(...at);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('bird', new THREE.Float32BufferAttribute(bird, 4));
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uTime, uHome: { value: track.sampleCenterline(track.finishArcS) } },
      vertexShader: /* glsl */ `
        attribute vec4 bird; uniform float uTime; uniform vec3 uHome;
        void main() {
          float a = uTime * 0.085 + 1.2;
          vec3 p = position;
          p.y += abs(p.z) * sin(uTime * 9.0 + bird.w * 3.0) * smoothstep(-0.4, 0.3, sin(uTime * 0.7 + bird.w));
          p += bird.xyz + vec3(sin(uTime * 0.6 + bird.w), 0.5 * sin(uTime * 0.9 + bird.w * 2.0), 0.0);
          vec2 d = vec2(-sin(a), cos(a));
          vec3 w = vec3(d.x * p.x - d.y * p.z, p.y, d.y * p.x + d.x * p.z);
          w += vec3(uHome.x + cos(a) * 120.0, 34.0, uHome.z + 20.0 + sin(a) * 75.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: `void main() { gl_FragColor = vec4(0.13, 0.15, 0.18, 1.0); }`,
    });
    const flock = new THREE.Mesh(geo, mat);
    flock.frustumCulled = false;
    group.add(flock);
  }

  return {
    group,
    /** `lead` and `tail` are metres run by the first and last horse. */
    update(lead: number, tail: number) {
      place(cars[0], lead - 2);
      place(cars[1], tail - 16);
    },
  };
}
