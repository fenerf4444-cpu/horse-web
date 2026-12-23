import * as THREE from 'three';
import { TrackGeometryEngine } from '../TrackGeometryEngine';
import { INNER_COURSE_GAP, INNER_COURSE_WIDTH } from './ground';
import { hashString, MeshBuilder, seededRandom } from './meshBuilder';

const TYRE = '#15171a';
const GLASS = '#26333f';

/** Nose towards +x, standing on y = 0. */
function vehicle(kind: 'camera' | 'ambulance') {
  const b = new MeshBuilder();
  const van = kind === 'ambulance';
  const body = van ? '#f4f5f2' : '#e9ecef';
  b.box(0, 0.78, 0, 4.7, 0.72, 1.86, body);
  if (van) {
    b.box(-0.7, 1.75, 0, 3.2, 1.35, 1.86, body);
    b.box(1.15, 1.55, 0, 0.7, 0.85, 1.72, GLASS);
    b.box(-0.7, 1.35, 0, 3.24, 0.24, 1.9, '#c8102e');
    b.box(0.5, 2.5, 0, 0.35, 0.16, 1.3, '#2f6fe0');
  } else {
    b.box(-0.3, 1.42, 0, 2.6, 0.62, 1.66, GLASS);
    b.box(-0.3, 1.78, 0, 2.3, 0.1, 1.66, body);
    b.box(0, 0.86, 0, 4.74, 0.16, 1.9, '#f59e0b');
    // stabilised camera on the roof, turned at the field
    b.tube([-0.3, 1.8, 0], [-0.3, 2.5, 0], 0.09, 0.07, TYRE, 8);
    b.box(-0.3, 2.68, 0.1, 0.42, 0.4, 0.85, TYRE);
    b.tube([-0.3, 2.68, 0.5], [-0.3, 2.68, 0.85], 0.15, 0.17, '#0b0c0e', 12);
  }
  for (const x of [-1.5, 1.5]) for (const side of [-1, 1]) {
    b.tube([x, 0.36, side * 0.7], [x, 0.36, side * 0.96], 0.36, 0.36, TYRE, 16, true);
    b.tube([x, 0.36, side * 0.95], [x, 0.36, side * 0.97], 0.19, 0.19, '#b9c0c6', 12, true);
  }
  return b.build();
}

/** What moves around a race besides the horses: the camera car, the following ambulance and a flock of birds. */
export function createTrackLife(track: TrackGeometryEngine, paint: THREE.Material, uTime: { value: number }, night: boolean) {
  const group = new THREE.Group();
  const lat = -track.config.trackWidth / 2 - INNER_COURSE_GAP - INNER_COURSE_WIDTH / 2 - 2.5; // well behind the inner cameras
  const cars = (['camera', 'ambulance'] as const).map((kind) => {
    const mesh = new THREE.Mesh(vehicle(kind), paint);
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
