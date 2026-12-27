import * as THREE from 'three';
import type { HippodromeConfig } from '../../types/game';
import type { TrackGeometryEngine } from '../TrackGeometryEngine';

type Landmark = NonNullable<HippodromeConfig['landmark']>;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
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

/** A strip that runs along the outside of the course, `near` to `far` metres from the rail; x of aAcross is that distance. */
function belt(track: TrackGeometryEngine, near: number, far: number, from: number, to: number, y: number) {
  const n = 90;
  const pos: number[] = [];
  const across: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const c = track.sampleCenterline((from + ((to - from) * i) / n) * track.lapLength);
    const half = track.config.trackWidth / 2;
    for (const d of [near, near + 40, far]) {
      pos.push(c.x + c.normalX * (half + d), y, c.z + c.normalZ * (half + d));
      across.push(d - near);
    }
    if (i) for (let k = 0; k < 2; k++) {
      const v = i * 3 + k;
      idx.push(v - 3, v, v + 1, v - 3, v + 1, v - 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setAttribute('aAcross', new THREE.Float32BufferAttribute(across, 1));
  geo.setIndex(idx);
  return geo;
}

const fract = (v: number) => v - Math.floor(v);
const hash = (x: number, y: number) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function noise(x: number, y: number) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}
/** Ridges: sharp along the top, gullies down the sides. */
const ridged = (x: number, y: number) => {
  let sum = 0;
  let k = 0.5;
  for (let o = 0; o < 5; o++) {
    sum += k * (1 - Math.abs(noise(x, y) * 2 - 1));
    x = x * 2.03 + 11.3;
    y = y * 2.03 + 4.7;
    k *= 0.5;
  }
  return sum;
};

interface Land {
  near: number;
  far: number;
  height: number;
  /** 0 rolling country, 1 a jagged range. */
  rough: number;
  /** Colour in GLSL from `at` (metres), `h` (height), `steep` (0..1) and `n` (noise). */
  paint: string;
}

/** Real relief around the course, instead of a painted backdrop. */
function relief(track: TrackGeometryEngine, land: Land, seed: number, night: boolean) {
  const rows = 16;
  const cols = 220;
  const pos: number[] = [];
  const idx: number[] = [];
  const half = track.config.trackWidth / 2;
  const home = track.straightLength / track.lapLength;
  for (let i = 0; i <= cols; i++) {
    const u = i / cols;
    const c = track.sampleCenterline((u % 1) * track.lapLength);
    // Lower behind the stands, where the town lies
    const town = Math.min(1, Math.min(Math.abs(u - home / 2), 1 - Math.abs(u - home / 2)) / (home * 0.7));
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const d = half + land.near + (land.far - land.near) * v;
      const x = c.x + c.normalX * d;
      const z = c.z + c.normalZ * d;
      const swell = noise(x * 0.006 + seed, z * 0.006);
      const crags = ridged(x * 0.0052 + seed, z * 0.0052 + seed);
      const rise = Math.pow(v, 1.25) * (0.35 + 0.65 * town);
      const y = j ? land.height * rise * ((1 - land.rough) * (0.55 + 0.7 * swell) + land.rough * (0.15 + 1.15 * crags * crags * 1.4)) : -1;
      pos.push(x, y, z);
      if (i && j) {
        const p = i * (rows + 1) + j;
        idx.push(p - rows - 2, p - 1, p, p - rows - 2, p, p - rows - 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const n = geo.getAttribute('normal');
  if (n.getY(5) < 0) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLand; varying float vSteep;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLand = position; vSteep = 1. - normal.y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLand; varying float vSteep;
        float lHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float lNoise(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(mix(lHash(i), lHash(i + vec2(1, 0)), f.x), mix(lHash(i + vec2(0, 1)), lHash(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 at = vLand.xz; float h = vLand.y, steep = vSteep;
        float n = lNoise(at * .035) * .5 + lNoise(at * .13) * .3 + lNoise(at * .5) * .2;
        vec3 c; ${land.paint}
        diffuseColor.rgb = c;`)
      // Light from the open sky also reaches the slopes that face away from the sun
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * ${night ? '.03' : '.3'};`);
  };
  mat.customProgramCacheKey = () => `land-${night}-${land.paint.length}-${land.height}`;
  // Both sides are drawn, and both are lit from above
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  const at = geo.getAttribute('position');
  /** Height of the ground at a point, from the nearest corner of the mesh. */
  const heightAt = (x: number, z: number) => {
    let best = 1600;
    let y = 0;
    for (let i = 0; i < at.count; i++) {
      const d = (at.getX(i) - x) ** 2 + (at.getZ(i) - z) ** 2;
      if (d < best) [best, y] = [d, at.getY(i)];
    }
    return Math.max(0, y);
  };
  return { mesh, heightAt };
}

const LANDS: Record<Landmark, Land> = {
  balloons: {
    near: 70, far: 520, height: 92, rough: 0.35,
    // Tuff in pale bands, scrub in the hollows
    paint: 'c = mix(vec3(.52, .36, .22), vec3(.80, .64, .45), .5 + .5 * sin(h * .55 + n * 5.)) * (.78 + .4 * n); c = mix(c, vec3(.25, .28, .12), smoothstep(.52, .66, n) * (1. - smoothstep(.2, .5, steep)));',
  },
  tea: {
    near: 40, far: 520, height: 210, rough: 0.18,
    // Clipped rows of tea along the contour lines, woods on the tops
    paint: 'float row = .5 + .5 * sin(h * 2.1 + n * 3.); c = mix(vec3(.09, .24, .05), vec3(.32, .62, .14), row) * (.8 + .4 * n); float plot = lNoise(at * .012); c = mix(c, vec3(.09, .24, .08) * (.7 + .8 * lNoise(at * .3)), smoothstep(.5, .58, plot + h * .0016));',
  },
  snowpeaks: {
    near: 90, far: 560, height: 260, rough: 0.85,
    paint: 'c = mix(vec3(.20, .24, .16), vec3(.30, .29, .28), smoothstep(20., 90., h)) * (.75 + .5 * n); float snow = smoothstep(26., 62., h + (n - .5) * 60.) * (1. - .75 * smoothstep(.50, .74, steep + (n - .5) * .2)); c = mix(c, vec3(.86, .90, .96), snow);',
  },
  lake: {
    near: 440, far: 700, height: 210, rough: 0.8,
    paint: 'c = mix(vec3(.33, .30, .17), vec3(.38, .33, .27), smoothstep(30., 110., h)) * (.75 + .5 * n); c = mix(c, vec3(.86, .90, .96), smoothstep(92., 128., h + (n - .5) * 50.));',
  },
  sunflowers: {
    near: 400, far: 620, height: 60, rough: 0,
    paint: 'c = mix(vec3(.22, .30, .10), vec3(.42, .40, .16), smoothstep(.4, .6, lNoise(at * .01))) * (.8 + .4 * n);',
  },
  bay: {
    near: 440, far: 660, height: 150, rough: 0.55,
    paint: 'c = mix(vec3(.34, .30, .20), vec3(.16, .21, .09), smoothstep(.42, .6, n)) * (.85 + .3 * n);',
  },
};

/** A calm sheet of water along the back of the course. */
function water(geo: THREE.BufferGeometry, color: string, night: boolean) {
  const mat = new THREE.MeshStandardMaterial({ color: night ? '#0b1a2a' : color, roughness: 0.3, envMapIntensity: 0.45, emissive: night ? '#000000' : color, emissiveIntensity: 0.3, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAcross; varying vec2 vSea; varying float vShore;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vSea = position.xz; vShore = aAcross;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSea; varying float vShore;')
      // Long quiet swell that breaks up the reflection, and a pale line of foam at the shore
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 w = vec2(sin(vSea.x * .21 + sin(vSea.y * .13) * 2.), sin(vSea.y * .19 + sin(vSea.x * .11) * 2.));
        normal = normalize(normal + mat3(viewMatrix) * vec3(w.x, 0., w.y) * .035 * (1. - smoothstep(60., 260., length(vViewPosition))));`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(vec3(.62, .82, .80), diffuseColor.rgb, smoothstep(0., 70., vShore));
        diffuseColor.rgb = mix(vec3(.93, .95, .94), diffuseColor.rgb, smoothstep(1., 5. + 2. * sin(vSea.x * .1), vShore));`);
  };
  mat.customProgramCacheKey = () => 'landmark-sea';
  const mesh = new THREE.Mesh(geo, mat);
  return mesh;
}

/** What a place is known for, beyond the trees of the course. */
export function createLandmark(kind: Landmark, track: TrackGeometryEngine, rnd: () => number, night: boolean): THREE.Group {
  const group = new THREE.Group();
  const flat = (o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ roughness: 0.95, ...o });
  const half = track.config.trackWidth / 2;
  // The lap begins with the home straight; the far side is everything between the middles of the two bends
  const bend = (1 - (2 * track.straightLength) / track.lapLength) / 2;
  const back: [number, number] = [track.straightLength / track.lapLength + bend * 0.45, 1 - bend * 0.45];
  const stands: [number, number] = [0.02, track.straightLength / track.lapLength];
  /** Somewhere outside the course, `near` to `far` metres from it. Returns the way it faces. */
  const around = (p: THREE.Vector3, near: number, far: number, part: [number, number] = [0, 1]) => {
    const c = track.sampleCenterline((part[0] + rnd() * (part[1] - part[0])) * track.lapLength);
    const d = half + near + rnd() * (far - near);
    p.set(c.x + c.normalX * d, 0, c.z + c.normalZ * d);
    return Math.atan2(c.normalZ, c.normalX);
  };

  const land = relief(track, LANDS[kind], rnd() * 40, night);
  group.add(land.mesh);

  if (kind === 'balloons') {
    // Fairy chimneys: weathered cones of tuff in pale bands under a dark cap
    const cone = new THREE.CylinderGeometry(0.13, 0.42, 1, 11, 12).translate(0, 0.5, 0);
    const body = cone.getAttribute('position');
    const bands = new Float32Array(body.count * 3);
    for (let i = 0; i < body.count; i++) {
      const [x, y, z] = [body.getX(i), body.getY(i), body.getZ(i)];
      const a = Math.atan2(z, x);
      const worn = 0.86 + 0.3 * noise(Math.cos(a) * 2 + 9, y * 5 + Math.sin(a) * 2) - 0.16 * Math.sin(y * Math.PI);
      body.setXYZ(i, x * worn + 0.05 * Math.sin(y * 3), y, z * worn);
      const tone = 0.72 + 0.28 * noise(3, y * 14);
      bands.set([tone, tone * 0.97, tone * 0.92], i * 3);
    }
    cone.setAttribute('color', new THREE.BufferAttribute(bands, 3));
    cone.computeVertexNormals();
    const spots: [THREE.Vector3, number][] = [];
    group.add(
      scatter(cone, flat({ color: '#c9ad8a', vertexColors: true }), 150, (i, p, s) => {
        // In families, with room between them
        if (i % 6) p.copy(spots[i - (i % 6)][0]).add(_v.set((rnd() - 0.5) * 34, 0, (rnd() - 0.5) * 34));
        else around(p, 62, 230, back);
        p.y = land.heightAt(p.x, p.z) - 3;
        const h = (12 + rnd() * 17) * (i % 6 ? 0.75 : 1.2);
        s.set(h * (0.7 + rnd() * 0.3), h, h * (0.7 + rnd() * 0.3));
        spots.push([p.clone(), h]);
        return { turn: rnd() * 6, color: rnd() < 0.5 ? '#fff4e2' : '#f1d6b4' };
      }),
      scatter(new THREE.SphereGeometry(0.24, 8, 6).scale(1, 0.62, 0.9), flat({ color: '#7a5f49' }), 150, (i, p, s) => {
        const [at, h] = spots[i];
        p.set(at.x + h * 0.01, at.y + h * 1.02, at.z);
        s.setScalar(h * 0.95);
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
        around(p, 60, 420, back);
        p.y = 55 + rnd() * 120;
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
    group.add(water(belt(track, 46, 460, back[0], back[1], 0.4), kind === 'lake' ? '#0a5fa6' : '#0a86bd', night));
    const hulls: [THREE.Vector3, number][] = [];
    const boats = kind === 'bay' ? 26 : 8;
    const sail = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0.12, 0, 0, 1.3, 0, -0.55, 0.12, 0, 0.05, 0.14, 0, 0.05, 1.1, 0, 0.5, 0.14, 0], 3));
    sail.computeVertexNormals();
    group.add(
      scatter(new THREE.SphereGeometry(0.5, 10, 6, 0, 6.3, Math.PI / 2, Math.PI / 2).scale(1.3, 0.3, 0.4).translate(0, 0.14, 0), flat({ color: '#f6f5f0' }), boats, (_, p, s) => {
        around(p, 90, 320, back);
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
        const a = around(p, 150, 330, stands);
        p.y = Math.max(0, (p.z - track.turnRadius - 200) * 0.22);
        s.set(9 + rnd() * 9, 7 + rnd() * 9, 9 + rnd() * 8);
        return { turn: -a, color: ['#ffffff', '#fbfaf5', '#f2efe6', '#e8f2f8'][Math.floor(rnd() * 4)] };
      }));
    } else {
      // The small island with its old chapel
      const isle = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 8).scale(60, 16, 34), flat({ color: '#8b8257' }));
      const mid = track.sampleCenterline(track.straightLength * 1.5 + track.lapLength * bend);
      const [ix, iz] = [mid.x + mid.normalX * 230, mid.z + mid.normalZ * 230];
      isle.position.set(ix, 0, iz);
      const nave = new THREE.Mesh(new THREE.BoxGeometry(13, 10, 9), flat({ color: '#b9805a' }));
      nave.position.set(ix, 19, iz);
      const dome = new THREE.Mesh(new THREE.ConeGeometry(5, 9, 12).translate(0, 4.5, 0), flat({ color: '#a86f4c' }));
      dome.position.set(ix, 24, iz);
      group.add(isle, nave, dome);
    }
  }

  if (kind === 'sunflowers') {
    // Fields in bloom all the way to the hills, in rows, with a hedge here and there
    const field = new THREE.Mesh(belt(track, 26, 420, back[0] - bend * 0.4, back[1] + bend * 0.4, 0.5), flat({ color: '#ffffff', side: THREE.DoubleSide }));
    const mat = field.material as THREE.MeshStandardMaterial;
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vField;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vField = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vField;').replace('#include <color_fragment>', `#include <color_fragment>
        vec2 plot = floor(vField / vec2(140., 90.));
        float kind = fract(sin(dot(plot, vec2(12.9, 78.2))) * 43758.5);
        float row = .5 + .5 * sin(vField.y * 2.1 + sin(vField.x * .05));
        vec3 bloom = mix(vec3(.20, .26, .05), vec3(.92, .62, .04), .45 + .5 * row);
        vec3 crop = mix(vec3(.24, .36, .09), vec3(.55, .50, .20), step(.8, kind)) * (.8 + .3 * row);
        diffuseColor.rgb = kind < .62 ? bloom : crop;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * ${night ? '.02' : '.3'};`);
    };
    mat.customProgramCacheKey = () => 'sunflower-field';
    group.add(field);
    const mast = flat({ color: '#f2f4f5', roughness: 0.6 });
    const hubs: [THREE.Vector3, number][] = [];
    group.add(scatter(new THREE.CylinderGeometry(0.9, 1.6, 74, 10).translate(0, 37, 0), mast, 9, (_, p) => {
      const a = around(p, 160, 330, back);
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
    // Low cloud caught on the slopes
    const wisp = document.createElement('canvas');
    wisp.width = wisp.height = 128;
    const g = wisp.getContext('2d')!;
    const r = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    r.addColorStop(0, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    const mist = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(wisp), color: night ? '#39424c' : '#e8eef0', depthWrite: false, opacity: 0.42 });
    for (let i = 0; i < 26; i++) {
      const sprite = new THREE.Sprite(mist);
      around(sprite.position, 60, 240, back);
      sprite.position.y = 34 + rnd() * 70;
      sprite.scale.set(150 + rnd() * 120, 26 + rnd() * 24, 1);
      group.add(sprite);
    }
  }
  return group;
}
