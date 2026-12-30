/**
 * What a rider has under their own eyes at the gallop: loose locks of mane that lift and slap down
 * with every stride, the tuft between the ears, thin reins that swing, and the stick in the hand.
 * Everything lives in the space of the horse: x forwards, y up, z to its right.
 */
import * as THREE from 'three';
import { HAIR_SHINE, makeFlexible } from './RaceMaterials';

const POINTS = 7;
const MANE = 300;
const FORELOCK = 44;
const LOCKS = MANE + FORELOCK;
const REIN_POINTS = 14;
const REIN_SIDES = 5;
const STEP = 1 / 90;

const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;

/** Moves a point of the standing model along with the bones. */
export type Follow = (out: THREE.Vector3, bind: THREE.Vector3, skin?: SkinPoint) => THREE.Vector3;
/** The bones a point of the skin hangs on. */
export interface SkinPoint {
  bone: number[];
  share: number[];
}

export interface SaddleFrame {
  dt: number;
  time: number;
  /** 0..1 of a stride. */
  phase: number;
  speedMs: number;
  /** 0..1 how hard the rider pushes. */
  drive: number;
  /** Sideways speed over the ground, metres a second. */
  lateral: number;
  wet: number;
  follow: Follow;
  /** Where the reins leave the left and the right fist, and where they meet the bit. */
  grips: readonly [THREE.Vector3, THREE.Vector3];
  bits: readonly [THREE.Vector3, THREE.Vector3];
  /** 0..1 per hand while it is off the reins. */
  free: readonly [number, number];
  /** 0..1 through a stroke, 1 when the stick rests. */
  stroke: number;
  /** -1 left hand, 1 right hand. */
  stickHand: number;
}

export interface SaddleView {
  group: THREE.Group;
  /** Off for a mane that is cut or plaited; the rider then sees that one. */
  looseMane: (on: boolean) => void;
  update: (f: SaddleFrame) => void;
  dispose: () => void;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _side = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _want = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _turn = new THREE.Quaternion();
const EYE = new THREE.Vector3(0.42, 2.2, 0);

/** Highest line of the neck, withers to poll, read from the body itself. */
function crestLine(body: THREE.BufferGeometry): (x: number) => number {
  const at = body.getAttribute('position');
  const from = 0.4;
  const to = 1.2;
  const n = 20;
  const top = new Float32Array(n + 1);
  const index = body.getIndex()!;
  const cut: [number, number][] = [];
  // Where the skin itself crosses the middle of the horse; its corners alone leave gaps on a long neck
  for (let i = 0; i < index.count; i += 3) {
    cut.length = 0;
    for (let e = 0; e < 3; e++) {
      const [p, q] = [index.getX(i + e), index.getX(i + ((e + 1) % 3))];
      const [zp, zq] = [at.getZ(p), at.getZ(q)];
      if (zp * zq > 0 || zp === zq) continue;
      const k = zp / (zp - zq);
      cut.push([at.getX(p) + (at.getX(q) - at.getX(p)) * k, at.getY(p) + (at.getY(q) - at.getY(p)) * k]);
    }
    if (cut.length < 2) continue;
    for (let j = 0; j <= 8; j++) {
      const k = Math.round(((cut[0][0] + ((cut[1][0] - cut[0][0]) * j) / 8 - from) / (to - from)) * n);
      if (k >= 0 && k <= n) top[k] = Math.max(top[k], cut[0][1] + ((cut[1][1] - cut[0][1]) * j) / 8);
    }
  }
  // Where nothing falls into a slice the line runs straight from the last to the next that has one
  const known = [...top.keys()].filter((i) => top[i] > 0);
  for (let i = 0; i <= n; i++) {
    if (top[i]) continue;
    const next = known.find((k) => k > i) ?? known[known.length - 1];
    const last = [...known].reverse().find((k) => k < i) ?? next;
    top[i] = next === last ? top[next] : top[last] + ((top[next] - top[last]) * (i - last)) / (next - last);
  }
  return (x) => {
    const u = clamp((x - from) / (to - from), 0, 1) * n;
    const i = Math.min(n - 1, Math.floor(u));
    return top[i] + (top[i + 1] - top[i]) * (u - i);
  };
}

/** Hairs drawn for every lock that is simulated, and the steps along each of them. */
const HAIRS = 18;
const STEPS = 10;
/** So many neighbouring locks make one wisp: they fall the same way and run together towards the tip. */
const WISP = 6;

/**
 * The locks move as chains of a few points; the graphics card lays a sheaf of single, tapering hairs along each chain.
 * `chains` holds one row per lock, one texel per point.
 */
function hairMaterial(color: THREE.Color, chains: THREE.DataTexture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide, envMapIntensity: 0.4 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHair = { value: color };
    shader.uniforms.tChain = { value: chains };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        // aHair: edge, way along, lock, chance. aSheaf: place across, place in depth, length, half width of the lock.
        attribute vec4 aHair, aSheaf; varying vec3 vLock; varying float vShade; uniform sampler2D tChain; vec3 hairAt;
        vec3 link(int j) { return texelFetch(tChain, ivec2(clamp(j, 0, ${POINTS - 1}), int(aHair.z)), 0).xyz; }
        vec3 chain(float t) {
          float f = t * ${(POINTS - 1).toFixed(1)}; int j = int(min(floor(f), ${(POINTS - 2).toFixed(1)})); float k = f - float(j);
          vec3 b = link(j), c = link(j + 1), a = j > 0 ? link(j - 1) : 2. * b - c, d = j < ${POINTS - 2} ? link(j + 2) : 2. * c - b;
          return .5 * (2. * b + (c - a) * k + (2. * a - 5. * b + 4. * c - d) * k * k + (3. * b - a - 3. * c + d) * k * k * k);
        }`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        float t = aHair.y, run = t * aSheaf.z;
        hairAt = chain(run); vec3 thread = normalize(chain(min(run + .04, 1.)) - chain(max(run - .04, 0.)) + vec3(0., 1e-6, 0.));
        vec3 toEye = normalize(vec3(${EYE.x}, ${EYE.y}, ${EYE.z}) - hairAt), across = normalize(cross(toEye, thread)), out_ = cross(thread, across);
        // Bound at the root, open in the middle, drawn together again towards the tip; no hair runs quite like the next
        float open = aSheaf.w * (.6 + 1.7 * t - 1.35 * t * t);
        float wisp = floor(aHair.z / float(${WISP}));
        float wave = sin(t * 6.5 + wisp * 2.1) * t * .7 + sin(t * (7. + 5. * aHair.w) + aHair.w * 40.) * t * .4;
        hairAt += across * (aSheaf.x * open + wave * .0032) + out_ * (aSheaf.y * open * .8 * smoothstep(0., .22, t) + cos(t * 9. + aHair.w * 60.) * t * .0012);
        float thick = (.00032 + .00034 * fract(aHair.w * 7.3)) * (1. - .8 * t * t);
        // Hairs at the bottom of the sheaf lie in the shade of those above
        vShade = mix(.6, 1., smoothstep(-.8, .5, aSheaf.y)) * (.92 + .16 * fract(sin(wisp * 12.99) * 43.7));
        hairAt += across * aHair.x * thick;
        vLock = vec3(aHair.x * .5, run, aHair.w);
        // Thin where it leaves the skin, so the parting is a soft line
        hairAt -= across * aHair.x * thick * .7 * (1. - smoothstep(0., .1, t));
        vec3 objectNormal = normalize(out_ + across * (aSheaf.x * .75 + aHair.x * .3));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = hairAt;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${HAIR_SHINE}`)
      .replace('#include <opaque_fragment>', 'outgoingLight += hairShine(normal, vLock.xy, uHair, hStrand) * smoothstep(.0, .3, vLock.y);\n#include <opaque_fragment>')
      .replace('#include <common>', '#include <common>\n varying vec3 vLock; varying float vShade; uniform vec3 uHair; float hStrand;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float run = vLock.y; hStrand = fract(vLock.z * 11.7);
        // Deep shade between the roots; now and then a hair that the sun has bleached
        diffuseColor.rgb = uHair * (.62 + .5 * hStrand) * (.5 + .55 * run) * vShade;
        diffuseColor.rgb += (uHair * .28 + vec3(.006, .004, .002)) * run * step(.88, fract(vLock.z * 17.));`)
      // Hair shades as one mass that faces the sky, with only a little of the single lock in it
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normalize(mat3(viewMatrix) * vec3(0., 1., 0.)), normal, .3));`);
  };
  mat.customProgramCacheKey = () => 'hrs-saddle-hair-8';
  return mat;
}

export function createSaddleView(body: THREE.BufferGeometry, hair: THREE.Color, strap: string, cut = 1): SaddleView {
  const group = new THREE.Group();
  const crest = crestLine(body);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  /* ---- hair */
  const roots: THREE.Vector3[] = [];
  const rest: THREE.Vector3[] = [];
  /** Every root moves with the very piece of skin it grows from. */
  const skins: SkinPoint[] = [];
  const [bodyAt, bodyBone, bodyShare] = [body.getAttribute('position'), body.getAttribute('skinIndex'), body.getAttribute('skinWeight')];
  const ridge: number[] = [];
  for (let v = 0; v < bodyAt.count; v++) if (bodyAt.getX(v) > 0.3 && bodyAt.getX(v) < 1.35 && Math.abs(bodyAt.getZ(v)) < 0.06 && bodyAt.getY(v) > crest(bodyAt.getX(v)) - 0.05) ridge.push(v);
  const skinAt = (p: THREE.Vector3): SkinPoint => {
    let best = ridge[0];
    let least = Infinity;
    for (const v of ridge) {
      const d = (bodyAt.getX(v) - p.x) ** 2 + (bodyAt.getY(v) - p.y) ** 2 + (bodyAt.getZ(v) - p.z) ** 2;
      if (d < least) [least, best] = [d, v];
    }
    return { bone: [0, 1, 2, 3].map((k) => bodyBone.getComponent(best, k)), share: [0, 1, 2, 3].map((k) => bodyShare.getComponent(best, k)) };
  };
  const link = new Float32Array(LOCKS);
  const width = new Float32Array(LOCKS);
  const swing = new Float32Array(LOCKS);
  // What the locks of one wisp have in common
  let fallBack = 0, fallUp = 0, fallOver = 1, length = 0;
  for (let i = 0; i < LOCKS; i++) {
    const tuft = i >= MANE;
    if (i % WISP === 0) [fallBack, fallUp, fallOver, length] = [rnd(), rnd(), rnd() < 0.96 ? 1 : -1, rnd()];
    if (tuft) {
      roots.push(new THREE.Vector3(1.165 + rnd() * 0.03, crest(1.165) - 0.002, (rnd() - 0.5) * 0.07));
      rest.push(new THREE.Vector3(-0.1 + rnd() * 0.75, 0.75, (rnd() - 0.5) * 1.1).normalize());
      link[i] = (0.1 + rnd() * 0.07) / (POINTS - 1);
      width[i] = 0.004 + rnd() * 0.004;
    } else {
      const x = 0.5 + ((i + rnd() * 0.8) / MANE) * 0.66;
      roots.push(new THREE.Vector3(x, crest(x) - 0.004, (rnd() - 0.4) * 0.03));
      // Nearly all of it falls to the right, as a mane is trained
      rest.push(new THREE.Vector3(-0.32 - fallBack * 0.3 - rnd() * 0.08, 0.2 + fallUp * 0.16 + rnd() * 0.08, fallOver * (0.9 + rnd() * 0.12)).normalize());
      // Here and there a few hairs will not lie with the rest
      const stray = i % 25 === 0;
      link[i] = (0.16 + length * 0.05 + rnd() * 0.09) / (POINTS - 1);
      width[i] = stray ? 0.009 : 0.005 + rnd() * 0.005;
      if (stray) rest[i].y += 0.22;
    }
    skins.push(skinAt(roots[i]));
    // A trimmed mane keeps its body and loses its length
    link[i] *= cut;
    // Neighbouring hairs belong to one lock and move together
    swing[i] = Math.floor(i / WISP) * 2.4 + rnd() * 0.25;
  }
  const now = new Float32Array(LOCKS * POINTS * 3);
  const old = new Float32Array(LOCKS * POINTS * 3);
  const texels = new Float32Array(LOCKS * POINTS * 4);
  const chains = new THREE.DataTexture(texels, POINTS, LOCKS, THREE.RGBAFormat, THREE.FloatType);
  const aHair = new Float32Array(LOCKS * HAIRS * STEPS * 2 * 4);
  const aSheaf = new Float32Array(LOCKS * HAIRS * STEPS * 2 * 4);
  const hairIndex: number[] = [];
  for (let i = 0, v = 0; i < LOCKS; i++) {
    for (let n = 0; n < HAIRS; n++) {
      const chance = rnd();
      const across = (n + 0.5 + (rnd() - 0.5) * 0.9) / HAIRS * 2 - 1;
      const deep = (rnd() - 0.5) * 1.6;
      const long = 0.6 + 0.4 * rnd();
      for (let j = 0; j < STEPS; j++) {
        for (const e of [-1, 1]) {
          aHair.set([e, j / (STEPS - 1), i, chance], v * 4);
          aSheaf.set([across, deep, long, width[i]], v * 4);
          v++;
        }
        if (j) hairIndex.push(v - 4, v - 3, v - 2, v - 2, v - 3, v - 1);
      }
    }
  }
  const hairGeo = new THREE.BufferGeometry();
  // Where a vertex stands is worked out on the card; three.js only wants to know how many there are
  hairGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LOCKS * HAIRS * STEPS * 2 * 3), 3));
  hairGeo.setAttribute('aHair', new THREE.BufferAttribute(aHair, 4));
  hairGeo.setAttribute('aSheaf', new THREE.BufferAttribute(aSheaf, 4));
  hairGeo.setIndex(hairIndex);
  const hairMat = hairMaterial(hair, chains);
  const hairMesh = new THREE.Mesh(hairGeo, hairMat);

  /* ---- reins: bit to fist on both sides, and the bight across the neck from fist to fist */
  const strands = 3;
  const reinPos = new Float32Array(strands * REIN_POINTS * REIN_SIDES * 3);
  const reinNor = new Float32Array(strands * REIN_POINTS * REIN_SIDES * 3);
  const reinIndex: number[] = [];
  for (let s = 0; s < strands; s++) {
    for (let i = 1; i < REIN_POINTS; i++) {
      for (let k = 0; k < REIN_SIDES; k++) {
        const a = (s * REIN_POINTS + i) * REIN_SIDES + k;
        const b = (s * REIN_POINTS + i) * REIN_SIDES + ((k + 1) % REIN_SIDES);
        reinIndex.push(a - REIN_SIDES, a, b, a - REIN_SIDES, b, b - REIN_SIDES);
      }
    }
  }
  const reinGeo = new THREE.BufferGeometry();
  reinGeo.setAttribute('position', new THREE.BufferAttribute(reinPos, 3).setUsage(THREE.DynamicDrawUsage));
  reinGeo.setAttribute('normal', new THREE.BufferAttribute(reinNor, 3).setUsage(THREE.DynamicDrawUsage));
  reinGeo.setIndex(reinIndex);
  const reinMat = new THREE.MeshStandardMaterial({ color: '#2a1a10', roughness: 0.44, side: THREE.DoubleSide });
  const reinMesh = new THREE.Mesh(reinGeo, reinMat);
  const belly = [0, 1, 2].map(() => new THREE.Vector3());
  const bellyV = [0, 1, 2].map(() => new THREE.Vector3());

  /* ---- the stick: a slim shaft that bends a little, a grip and a soft flap */
  const stick = new THREE.Group();
  const flexible = { uGrip: { value: new THREE.Vector3() }, uShaft: { value: new THREE.Vector3(0, 1, 0) }, uFlex: { value: new THREE.Vector3() } };
  const shaftMat = makeFlexible(new THREE.MeshStandardMaterial({ color: '#17181b', roughness: 0.35 }), flexible);
  const flapMat = makeFlexible(new THREE.MeshStandardMaterial({ color: strap, roughness: 0.7 }), flexible);
  const bend = new THREE.Vector3();
  const bendV = new THREE.Vector3();
  const lastAim = new THREE.Vector3(-0.6, -0.4, 0.4).normalize();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0062, 0.52, 7, 12).translate(0, 0.22, 0), shaftMat);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0088, 0.0098, 0.17, 8).translate(0, -0.03, 0), shaftMat);
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.006, 1, 4, 1).translate(0, 0.55, 0), flapMat);
  stick.add(shaft, handle, flap);
  const aim = new THREE.Vector3(-0.6, -0.4, 0.4).normalize();

  for (const m of [hairMesh, reinMesh, shaft, handle, flap]) {
    m.frustumCulled = false;
    m.receiveShadow = true;
  }
  group.add(hairMesh, reinMesh, stick);

  let started = false;
  let rest01 = 0;

  const stepHair = (f: SaddleFrame, h: number, t: number) => {
    const wind = Math.min(26, 0.085 * f.speedMs * f.speedMs) * (1 - 0.45 * f.wet);
    const go = smooth(f.speedMs, 1, 14);
    const beat = Math.sin(f.phase * Math.PI * 2 + 0.6);
    // Carried up as the forehand rises, thrown back down as it lands
    const lift = go * (beat * 9 + 0.5) * (1 - 0.35 * f.wet);
    const keep = Math.exp(-(4.5 + 3 * f.wet) * h);
    for (let i = 0; i < LOCKS; i++) {
      const o = i * POINTS * 3;
      const tuft = i >= MANE;
      f.follow(_a, roots[i], skins[i]);
      now[o] = _a.x;
      now[o + 1] = _a.y;
      now[o + 2] = _a.z;
      // The first link stands the way the hair grows
      _dir.copy(rest[i]);
      const gust = Math.sin(t * (11 + (Math.floor(i / WISP) % 7)) + swing[i]);
      const flick = Math.sin(t * 5.3 + swing[i] * 0.5);
      for (let j = 1; j < POINTS; j++) {
        const p = o + j * 3;
        const k = j / (POINTS - 1);
        const ax = -wind * (0.55 + 0.45 * k) * (0.62 + 0.2 * gust);
        const ay = -9.8 + lift * (0.4 + 0.6 * k) + go * 2.5 * gust;
        const az = (tuft ? 0 : 10 * Math.sign(rest[i].z)) + go * (3.5 * flick + 2 * gust) - f.lateral * 4;
        const vx = (now[p] - old[p]) * keep;
        const vy = (now[p + 1] - old[p + 1]) * keep;
        const vz = (now[p + 2] - old[p + 2]) * keep;
        old[p] = now[p];
        old[p + 1] = now[p + 1];
        old[p + 2] = now[p + 2];
        now[p] += vx + ax * h * h;
        now[p + 1] += vy + ay * h * h;
        now[p + 2] += vz + az * h * h;
        if (j === 1) {
          now[p] += (_a.x + _dir.x * link[i] - now[p]) * 0.35;
          now[p + 1] += (_a.y + _dir.y * link[i] - now[p + 1]) * 0.35;
          now[p + 2] += (_a.z + _dir.z * link[i] - now[p + 2]) * 0.35;
        }
        // Lies on the neck, never in it
        const deep = _a.y - now[p + 1];
        if (deep > -0.004 && !tuft) {
          const half = Math.min(0.105, 0.016 + deep * 0.62);
          if (Math.abs(now[p + 2]) < half) now[p + 2] = (now[p + 2] < 0 ? -1 : 1) * half;
        }
      }
      // The hairs of a wisp cling to its middle one, the more so the nearer to the tip
      const lead = (Math.floor(i / WISP) * WISP + (WISP >> 1)) * POINTS * 3;
      if (lead !== o && lead < now.length) {
        for (let j = 2; j < POINTS; j++) {
          const k = j / (POINTS - 1);
          const apart = 1 - 0.35 * k;
          for (let a = 0; a < 3; a++) now[o + j * 3 + a] += (now[lead + j * 3 + a] + (now[o + a] - now[lead + a]) * apart - now[o + j * 3 + a]) * 0.1 * k;
        }
      }
      for (let it = 0; it < 2; it++) {
        for (let j = 1; j < POINTS; j++) {
          const p = o + j * 3;
          const dx = now[p] - now[p - 3];
          const dy = now[p + 1] - now[p - 2];
          const dz = now[p + 2] - now[p - 1];
          const d = Math.hypot(dx, dy, dz) || 1e-5;
          const fix = (d - link[i]) / d;
          const mine = j === 1 ? 1 : 0.62;
          now[p] -= dx * fix * mine;
          now[p + 1] -= dy * fix * mine;
          now[p + 2] -= dz * fix * mine;
          if (j > 1) {
            now[p - 3] += dx * fix * 0.38;
            now[p - 2] += dy * fix * 0.38;
            now[p - 1] += dz * fix * 0.38;
          }
        }
      }
    }
  };

  const drawHair = () => {
    for (let i = 0, p = 0; i < LOCKS * POINTS; i++, p += 3) {
      texels[i * 4] = now[p];
      texels[i * 4 + 1] = now[p + 1];
      texels[i * 4 + 2] = now[p + 2];
    }
    chains.needsUpdate = true;
  };

  const strand = (which: number, from: THREE.Vector3, to: THREE.Vector3, mid: THREE.Vector3, neckTop: number) => {
    const at = (out: THREE.Vector3, k: number) => {
      const q = 1 - k;
      out.set(0, 0, 0).addScaledVector(from, q * q).addScaledVector(mid, 2 * q * k).addScaledVector(to, k * k);
      if (which === 2 && Math.abs(out.z) < 0.07) out.y = Math.max(out.y, neckTop - out.z * out.z * 5);
      return out;
    };
    for (let i = 0; i < REIN_POINTS; i++) {
      const k = i / (REIN_POINTS - 1);
      at(_a, k);
      _dir.subVectors(at(_b, Math.min(1, k + 0.03)), at(_want, Math.max(0, k - 0.03))).normalize();
      _side.crossVectors(_dir, _up).normalize();
      _b.crossVectors(_side, _dir);
      for (let e = 0; e < REIN_SIDES; e++) {
        const t = (e / REIN_SIDES) * Math.PI * 2;
        // A strap standing on its edge: wider than it is thick
        const c = Math.cos(t);
        const s = Math.sin(t);
        const v = ((which * REIN_POINTS + i) * REIN_SIDES + e) * 3;
        reinPos[v] = _a.x + _side.x * c * 0.0036 + _b.x * s * 0.0078;
        reinPos[v + 1] = _a.y + _side.y * c * 0.0036 + _b.y * s * 0.0078;
        reinPos[v + 2] = _a.z + _side.z * c * 0.0036 + _b.z * s * 0.0078;
        reinNor[v] = _side.x * c + _b.x * s;
        reinNor[v + 1] = _side.y * c + _b.y * s;
        reinNor[v + 2] = _side.z * c + _b.z * s;
      }
    }
  };

  const update = (f: SaddleFrame) => {
    const go = smooth(f.speedMs, 1, 14);
    const dt = clamp(f.dt, 0, 0.1);
    if (!started || f.dt > 0.4) {
      started = true;
      for (let i = 0; i < LOCKS; i++) {
        f.follow(_a, roots[i], skins[i]);
        for (let j = 0; j < POINTS; j++) {
          const p = (i * POINTS + j) * 3;
          _b.copy(_a).addScaledVector(rest[i], link[i] * j);
          now[p] = old[p] = _b.x;
          now[p + 1] = old[p + 1] = _b.y;
          now[p + 2] = old[p + 2] = _b.z;
        }
      }
      for (const b of belly) b.set(0, 0, 0);
      for (let n = 0; n < 30; n++) stepHair(f, STEP, f.time - (30 - n) * STEP);
    }
    rest01 += dt;
    let n = 0;
    while (rest01 >= STEP && n < 8) {
      stepHair(f, STEP, f.time - rest01);
      rest01 -= STEP;
      n++;
    }
    if (n === 8) rest01 = 0;
    drawHair();

    /* reins */
    const wave = Math.sin(f.phase * Math.PI * 2 - 0.9);
    f.follow(_side, _b.set(0.78, crest(0.78) + 0.012, 0));
    const neckTop = _side.y;
    for (let i = 0; i < 3; i++) {
      const bridge = i === 2;
      const from = bridge ? f.grips[0] : f.bits[i];
      const to = bridge ? f.grips[1] : f.grips[i];
      const sd = i === 0 ? -1 : 1;
      _want.addVectors(from, to).multiplyScalar(0.5);
      if (bridge) {
        _want.x -= 0.07;
        _want.y -= 0.035 - 0.03 * go * wave;
      } else {
        const loose = 0.055 + 0.075 * (1 - f.drive) + 0.05 * go * wave + 0.16 * f.free[i];
        _want.y -= loose * 1.5;
        _want.z = sd * Math.max(Math.abs(_want.z) + 0.05 + 0.04 * go * wave, 0.17);
      }
      if (belly[i].lengthSq() === 0 || dt >= 0.1) belly[i].copy(_want);
      const steps = Math.max(1, Math.ceil(dt / 0.012));
      for (let k = 0; k < steps; k++) {
        const h = dt / steps;
        bellyV[i].addScaledVector(_b.subVectors(_want, belly[i]), 420 * h).multiplyScalar(Math.exp(-11 * h));
        belly[i].addScaledVector(bellyV[i], h);
      }
      strand(i, from, to, belly[i], neckTop);
    }
    reinGeo.attributes.position.needsUpdate = true;
    reinGeo.attributes.normal.needsUpdate = true;

    /* the stick */
    const sd = f.stickHand < 0 ? -1 : 1;
    const hand = f.grips[sd < 0 ? 0 : 1];
    // At an easy gallop it lies back along the thigh; riding hard it is twirled up beside the neck every other stride
    const show = f.stroke >= 1 ? smooth(f.drive, 0.35, 0.8) * go * smooth(Math.sin(f.time * 6.1), -0.25, 0.75) : 0;
    _want.set(-0.62, -0.34, 0.42 * sd).lerp(_b.set(0.5, 0.78, 0.42 * sd), show);
    if (f.stroke < 1) {
      const w = f.stroke;
      const up = smooth(w, 0, 0.28) * (1 - smooth(w, 0.36, 0.46));
      const hit = smooth(w, 0.36, 0.46) * (1 - smooth(w, 0.62, 1));
      _want.lerp(_b.set(0.34, 0.9, 0.3 * sd), up).lerp(_b.set(-0.92, 0.02, 0.12 * sd), hit);
    }
    aim.lerp(_want.normalize(), 1 - Math.exp(-(f.stroke < 1 ? 38 : 13) * dt)).normalize();
    stick.position.copy(hand);
    stick.quaternion.setFromUnitVectors(_up, aim);
    // The shaft gives: it trails a quick hand and quivers when the hand stops
    if (dt > 0) bendV.addScaledVector(_b.subVectors(aim, lastAim), -7);
    lastAim.copy(aim);
    for (let i = 0; i < 4; i++) {
      const h = Math.min(dt, 0.034) / 4;
      bendV.addScaledVector(bend, -2400 * h).multiplyScalar(Math.exp(-20 * h));
      bend.addScaledVector(bendV, h);
    }
    bend.clampLength(0, 0.15);
    flexible.uFlex.value.copy(bend).applyQuaternion(_turn.copy(stick.quaternion).invert());
  };

  return {
    group,
    looseMane: (on) => { hairMesh.visible = on; },
    update,
    dispose: () => {
      for (const g of [hairGeo, reinGeo, shaft.geometry, handle.geometry, flap.geometry]) g.dispose();
      chains.dispose();
      for (const m of [hairMat, reinMat, shaftMat, flapMat]) m.dispose();
    },
  };
}
