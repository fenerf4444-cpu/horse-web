import * as THREE from 'three';
import type { HippodromeConfig } from '../../types/game';

type Landmark = NonNullable<HippodromeConfig['landmark']>;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

/** Many of one shape in one draw call. */
function scatter(
  geo: THREE.BufferGeometry, mat: THREE.Material, count: number,
  place: (i: number, p: THREE.Vector3, s: THREE.Vector3) => { turn?: number; color?: string } | void
) {
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  for (let i = 0; i < count; i++) {
    _s.set(1, 1, 1);
    const o = place(i, _p, _s);
    mesh.setMatrixAt(i, _m.compose(_p, _q.setFromAxisAngle(_up, o?.turn ?? 0), _s));
    mesh.setColorAt(i, _c.set(o?.color ?? '#ffffff'));
  }
  mesh.frustumCulled = false;
  return mesh;
}

/** A calm sheet of water in a half ring around the back of the course. */
function water(from: number, to: number, start: number, length: number, color: string, night: boolean) {
  const geo = new THREE.RingGeometry(from, to, 72, 1, start, length).rotateX(Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: night ? '#0b1a2a' : color, roughness: 0.2, metalness: 0.1, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSea;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vSea = position.xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSea;')
      // Long quiet swell that breaks up the reflection, and a pale line of foam at the shore
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 w = vec2(sin(vSea.x * .21 + sin(vSea.y * .13) * 2.), sin(vSea.y * .19 + sin(vSea.x * .11) * 2.));
        normal = normalize(normal + mat3(viewMatrix) * vec3(w.x, 0., w.y) * .06);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float shore = length(vSea) - ${from.toFixed(1)};
        diffuseColor.rgb = mix(vec3(.62, .82, .80), diffuseColor.rgb, smoothstep(0., 70., shore));
        diffuseColor.rgb = mix(vec3(.93, .95, .94), diffuseColor.rgb, smoothstep(1., 5. + 2. * sin(vSea.x * .1), shore));`);
  };
  mat.customProgramCacheKey = () => `sea-${from}`;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.35;
  return mesh;
}

/** What a place is known for, beyond the trees of the course. The back of the course lies towards negative z. */
export function createLandmark(kind: Landmark, rnd: () => number, night: boolean): THREE.Group {
  const group = new THREE.Group();
  const flat = (o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ roughness: 0.95, ...o });
  /** Somewhere round the course, on the ground. */
  const around = (p: THREE.Vector3, near: number, far: number, from = 0, to = Math.PI * 2) => {
    const a = from + rnd() * (to - from);
    const r = near + rnd() * (far - near);
    p.set(Math.cos(a) * r * 1.1, 0, Math.sin(a) * r);
    return a;
  };

  if (kind === 'balloons') {
    // Fairy chimneys: slim cones of tuff under a dark cap
    const spots: [THREE.Vector3, number][] = [];
    group.add(
      scatter(new THREE.CylinderGeometry(0.16, 0.5, 1, 9, 4).translate(0, 0.5, 0), flat({ color: '#d9bd94' }), 90, (_, p, s) => {
        around(p, 430, 600);
        const h = 16 + rnd() * 34;
        s.set(h * (0.5 + rnd() * 0.25), h, h * (0.5 + rnd() * 0.25));
        spots.push([p.clone(), h]);
        return { turn: rnd() * 6, color: rnd() < 0.5 ? '#fff4e2' : '#f1d6b4' };
      }),
      scatter(new THREE.ConeGeometry(0.27, 0.3, 9), flat({ color: '#8d6a4a' }), 90, (i, p, s) => {
        const [at, h] = spots[i];
        p.set(at.x, h * 1.1, at.z);
        s.setScalar(h * 0.62);
      })
    );
    const profile = [[0.02, -0.62], [0.12, -0.6], [0.3, -0.3], [0.46, 0.05], [0.5, 0.3], [0.42, 0.56], [0.24, 0.74], [0, 0.8]].map(([x, y]) => new THREE.Vector2(x, y));
    const envelope = new THREE.LatheGeometry(profile, 24).toNonIndexed();
    const at = envelope.getAttribute('position');
    const tone = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i += 3) {
      const a = Math.atan2(at.getZ(i) + at.getZ(i + 1) + at.getZ(i + 2), at.getX(i) + at.getX(i + 1) + at.getX(i + 2));
      const v = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 12) % 2 ? 1 : 0.42;
      tone.fill(v, i * 3, i * 3 + 9);
    }
    envelope.setAttribute('color', new THREE.BufferAttribute(tone, 3));
    envelope.computeVertexNormals();
    const colours = ['#ff5a3c', '#ffd23c', '#3ca0ff', '#ff8ad0', '#7bd84a', '#ffffff', '#b06cff', '#ff9a2e'];
    const bases: [THREE.Vector3, number][] = [];
    const balloons = new THREE.Group();
    balloons.add(
      scatter(envelope, flat({ vertexColors: true, roughness: 0.6, emissive: night ? '#5a2a10' : '#000000' }), 26, (i, p, s) => {
        around(p, 260, 560);
        p.y = 70 + rnd() * 130;
        const k = 17 + rnd() * 9;
        s.setScalar(k);
        bases.push([p.clone(), k]);
        return { turn: rnd() * 6, color: colours[i % colours.length] };
      }),
      scatter(new THREE.BoxGeometry(0.13, 0.1, 0.13), flat({ color: '#6b4526' }), 26, (i, p, s) => {
        p.copy(bases[i][0]).y -= bases[i][1] * 0.78;
        s.setScalar(bases[i][1]);
      })
    );
    // They drift together on the morning air
    const start = performance.now();
    balloons.children[0].onBeforeRender = () => {
      const t = (performance.now() - start) / 1000;
      balloons.position.set(t * 0.8 % 120, Math.sin(t * 0.21) * 4, Math.sin(t * 0.13) * 8);
      balloons.updateMatrixWorld();
    };
    group.add(balloons);
  }

  if (kind === 'lake' || kind === 'bay') {
    const start = Math.PI * 0.95;
    const length = Math.PI * 1.1;
    group.add(water(400, 760, start, length, kind === 'lake' ? '#1c6fa6' : '#1487b4', night));
    const hulls: [THREE.Vector3, number][] = [];
    const boats = kind === 'bay' ? 26 : 8;
    const sail = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0.12, 0, 0, 1.3, 0, -0.55, 0.12, 0, 0.05, 0.14, 0, 0.05, 1.1, 0, 0.5, 0.14, 0], 3));
    sail.computeVertexNormals();
    group.add(
      scatter(new THREE.SphereGeometry(0.5, 10, 6, 0, 6.3, Math.PI / 2, Math.PI / 2).scale(1.3, 0.3, 0.4).translate(0, 0.14, 0), flat({ color: '#f6f5f0' }), boats, (_, p, s) => {
        const a = start + 0.2 + rnd() * (length - 0.4);
        const r = 430 + rnd() * 200;
        p.set(Math.cos(a) * r, 0.3, Math.sin(a) * r);
        const k = 9 + rnd() * 8;
        s.setScalar(k);
        hulls.push([p.clone(), rnd() * 6]);
        return { turn: hulls[hulls.length - 1][1] };
      }),
    );
    group.add(scatter(sail, flat({ side: THREE.DoubleSide, roughness: 0.8 }), boats, (i, p, s) => {
      p.copy(hulls[i][0]);
      s.setScalar(13);
      return { turn: hulls[i][1], color: ['#ffffff', '#ffffff', '#ffd9a8', '#ff7a5c', '#9ed8ff'][i % 5] };
    }));
    if (kind === 'bay') {
      // Whitewashed cubes climbing the hill behind the stands
      group.add(scatter(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), flat({ emissive: night ? '#3a2a12' : '#000000' }), 150, (_, p, s) => {
        const a = around(p, 480, 640, 0.1, Math.PI - 0.1);
        p.y = Math.max(0, (Math.hypot(p.x, p.z) - 500) * 0.22);
        s.set(9 + rnd() * 9, 7 + rnd() * 9, 9 + rnd() * 8);
        return { turn: -a, color: ['#ffffff', '#fbfaf5', '#f2efe6', '#e8f2f8'][Math.floor(rnd() * 4)] };
      }));
    } else {
      // The small island with its old chapel
      const isle = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 8).scale(60, 16, 34), flat({ color: '#8b8257' }));
      isle.position.set(150, 0, -560);
      const nave = new THREE.Mesh(new THREE.BoxGeometry(13, 10, 9), flat({ color: '#b9805a' }));
      nave.position.set(150, 19, -556);
      const dome = new THREE.Mesh(new THREE.ConeGeometry(5, 9, 12).translate(0, 4.5, 0), flat({ color: '#a86f4c' }));
      dome.position.set(150, 24, -556);
      group.add(isle, nave, dome);
    }
  }

  if (kind === 'sunflowers') {
    // Fields in bloom all the way to the hills, in rows, with a hedge here and there
    const field = new THREE.Mesh(new THREE.RingGeometry(390, 720, 80, 6).rotateX(-Math.PI / 2), flat({ color: '#ffffff', side: THREE.DoubleSide }));
    const mat = field.material as THREE.MeshStandardMaterial;
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vField;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vField = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vField;').replace('#include <color_fragment>', `#include <color_fragment>
        vec2 plot = floor(vField / vec2(140., 90.));
        float kind = fract(sin(dot(plot, vec2(12.9, 78.2))) * 43758.5);
        float row = .5 + .5 * sin(vField.y * 2.1 + sin(vField.x * .05));
        vec3 bloom = mix(vec3(.20, .26, .05), vec3(.92, .62, .04), .45 + .5 * row);
        vec3 crop = mix(vec3(.24, .36, .09), vec3(.55, .50, .20), step(.8, kind)) * (.8 + .3 * row);
        diffuseColor.rgb = kind < .62 ? bloom : crop;`);
    };
    mat.customProgramCacheKey = () => 'sunflower-field';
    field.position.y = 1.2;
    group.add(field);
    const mast = flat({ color: '#f2f4f5', roughness: 0.6 });
    const hubs: [THREE.Vector3, number][] = [];
    group.add(scatter(new THREE.CylinderGeometry(0.9, 1.6, 74, 10).translate(0, 37, 0), mast, 9, (_, p) => {
      const a = around(p, 560, 680, Math.PI, Math.PI * 2);
      hubs.push([p.clone(), -a - Math.PI / 2]);
    }));
    // Wind turbines, all turned to the same wind
    const blade = new THREE.BoxGeometry(1.5, 30, 0.4).translate(0, 15, 0);
    for (const [at, turn] of hubs) {
      const rotor = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const b = new THREE.Mesh(blade, mast);
        b.rotation.z = (k * Math.PI * 2) / 3;
        rotor.add(b);
      }
      rotor.position.set(at.x, 74, at.z);
      rotor.rotation.y = turn;
      const phase = at.x;
      rotor.children[0].onBeforeRender = () => {
        rotor.rotation.z = performance.now() * 0.0011 + phase;
      };
      group.add(rotor);
    }
  }

  if (kind === 'tea') {
    // Round tea bushes in terraces up the slopes, and low cloud caught between them
    group.add(scatter(new THREE.SphereGeometry(1, 8, 5, 0, 6.3, 0, Math.PI / 2), flat(), 900, (i, p, s) => {
      const terrace = i % 9;
      around(p, 430 + terrace * 24, 440 + terrace * 24);
      p.y = terrace * 7.5;
      s.set(9 + rnd() * 5, 5 + rnd() * 2, 9 + rnd() * 5);
      return { color: ['#2f7a2c', '#3f8f35', '#59a13e', '#2a6a30'][Math.floor(rnd() * 4)] };
    }));
    const wisp = document.createElement('canvas');
    wisp.width = wisp.height = 128;
    const g = wisp.getContext('2d')!;
    const r = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    r.addColorStop(0, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    const mist = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(wisp), color: night ? '#39424c' : '#e8eef0', depthWrite: false, opacity: 0.6 });
    for (let i = 0; i < 26; i++) {
      const sprite = new THREE.Sprite(mist);
      around(sprite.position, 400, 560);
      sprite.position.y = 26 + rnd() * 46;
      sprite.scale.set(150 + rnd() * 120, 26 + rnd() * 24, 1);
      group.add(sprite);
    }
  }
  return group;
}
