/**
 * What a rider has under their own eyes at the gallop: loose locks of mane that lift and slap down
 * with every stride, the tuft between the ears, thin reins that swing, and the stick in the hand.
 * Everything lives in the space of the horse: x forwards, y up, z to its right.
 */
import * as THREE from 'three';

const POINTS = 7;
const MANE = 170;
const FORELOCK = 26;
const LOCKS = MANE + FORELOCK;
const REIN_POINTS = 14;
const REIN_SIDES = 5;
const STEP = 1 / 90;

const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;

/** Moves a point of the standing model along with the bones. */
export type Follow = (out: THREE.Vector3, bind: THREE.Vector3) => THREE.Vector3;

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
const EYE = new THREE.Vector3(0.42, 2.2, 0);

/** Highest line of the neck, withers to poll, read from the body itself. */
function crestLine(body: THREE.BufferGeometry): (x: number) => number {
  const at = body.getAttribute('position');
  const from = 0.4;
  const to = 1.2;
  const n = 20;
  const top = new Float32Array(n + 1);
  for (let i = 0; i < at.count; i++) {
    if (Math.abs(at.getZ(i)) > 0.022) continue;
    const k = Math.round(((at.getX(i) - from) / (to - from)) * n);
    if (k >= 0 && k <= n) top[k] = Math.max(top[k], at.getY(i));
  }
  for (let i = 1; i <= n; i++) if (!top[i]) top[i] = top[i - 1];
  return (x) => {
    const u = clamp((x - from) / (to - from), 0, 1) * n;
    const i = Math.min(n - 1, Math.floor(u));
    return top[i] + (top[i + 1] - top[i]) * (u - i);
  };
}

function hairMaterial(color: THREE.Color): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.66, side: THREE.DoubleSide, envMapIntensity: 0.45 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHair = { value: color };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aLock; varying vec3 vLock;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLock = aLock;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vLock; uniform vec3 uHair;
        float lHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float lNoise(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(mix(lHash(i), lHash(i + vec2(1, 0)), f.x), mix(lHash(i + vec2(0, 1)), lHash(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        // Hairs run the length of the lock; towards the tip they part and end one by one
        float run = vLock.y;
        float hair = lNoise(vec2(vLock.x * 13. + vLock.z * 91., run * 1.7)) * .55 + lNoise(vec2(vLock.x * 34. + vLock.z * 37., run * 3.)) * .45;
        float rim = 1. - abs(vLock.x);
        if (hair * .5 + rim < .95 * smoothstep(.55, 1., run)) discard;
        diffuseColor.rgb = uHair * (.2 + .95 * hair * hair) * (.5 + .4 * run) * (.75 + .5 * fract(vLock.z * 7.));`)
      // Hair shades as one mass that faces the sky, with only a little of the single lock in it
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normalize(mat3(viewMatrix) * vec3(0., 1., 0.)), normal, .4));`);
  };
  mat.customProgramCacheKey = () => 'hrs-saddle-hair-3';
  return mat;
}

export function createSaddleView(body: THREE.BufferGeometry, hair: THREE.Color, strap: string): SaddleView {
  const group = new THREE.Group();
  const crest = crestLine(body);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  /* ---- hair */
  const roots: THREE.Vector3[] = [];
  const rest: THREE.Vector3[] = [];
  const link = new Float32Array(LOCKS);
  const width = new Float32Array(LOCKS);
  const swing = new Float32Array(LOCKS);
  for (let i = 0; i < LOCKS; i++) {
    const tuft = i >= MANE;
    if (tuft) {
      roots.push(new THREE.Vector3(1.165 + rnd() * 0.03, crest(1.165) - 0.006, (rnd() - 0.5) * 0.07));
      rest.push(new THREE.Vector3(-0.1 + rnd() * 0.75, 0.75, (rnd() - 0.5) * 1.1).normalize());
      link[i] = (0.1 + rnd() * 0.07) / (POINTS - 1);
      width[i] = 0.003 + rnd() * 0.0035;
    } else {
      const x = 0.5 + ((i + rnd() * 0.8) / MANE) * 0.66;
      roots.push(new THREE.Vector3(x, crest(x) - 0.008, (rnd() - 0.35) * 0.03));
      // Nearly all of it falls to the right, as a mane is trained
      const over = rnd() < 0.88 ? 1 : -1;
      rest.push(new THREE.Vector3(-0.45 - rnd() * 0.3, 0.28 + rnd() * 0.3, over * (0.75 + rnd() * 0.3)).normalize());
      link[i] = (0.15 + rnd() * 0.12) / (POINTS - 1);
      width[i] = 0.0035 + rnd() * 0.005;
    }
    // Neighbouring hairs belong to one lock and move together
    swing[i] = Math.floor(i / 6) * 2.4 + rnd() * 0.7;
  }
  const now = new Float32Array(LOCKS * POINTS * 3);
  const old = new Float32Array(LOCKS * POINTS * 3);
  const hairPos = new Float32Array(LOCKS * POINTS * 2 * 3);
  const hairNor = new Float32Array(LOCKS * POINTS * 2 * 3);
  const lock = new Float32Array(LOCKS * POINTS * 2 * 3);
  const hairIndex: number[] = [];
  for (let i = 0; i < LOCKS; i++) {
    for (let j = 0; j < POINTS; j++) {
      const v = (i * POINTS + j) * 2;
      for (let e = 0; e < 2; e++) lock.set([e ? 1 : -1, j / (POINTS - 1), (i * 0.618) % 1], (v + e) * 3);
      if (j) hairIndex.push(v - 2, v - 1, v, v, v - 1, v + 1);
    }
  }
  const hairGeo = new THREE.BufferGeometry();
  hairGeo.setAttribute('position', new THREE.BufferAttribute(hairPos, 3).setUsage(THREE.DynamicDrawUsage));
  hairGeo.setAttribute('normal', new THREE.BufferAttribute(hairNor, 3).setUsage(THREE.DynamicDrawUsage));
  hairGeo.setAttribute('aLock', new THREE.BufferAttribute(lock, 3));
  hairGeo.setIndex(hairIndex);
  const hairMat = hairMaterial(hair);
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
  const shaftMat = new THREE.MeshStandardMaterial({ color: '#17181b', roughness: 0.35 });
  const flapMat = new THREE.MeshStandardMaterial({ color: strap, roughness: 0.7 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0062, 0.52, 7).translate(0, 0.22, 0), shaftMat);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0088, 0.0098, 0.17, 8).translate(0, -0.03, 0), shaftMat);
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.006).translate(0, 0.55, 0), flapMat);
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
    const lift = go * (beat * 17 + 3) * (1 - 0.35 * f.wet);
    const keep = Math.exp(-(4.5 + 3 * f.wet) * h);
    for (let i = 0; i < LOCKS; i++) {
      const o = i * POINTS * 3;
      const tuft = i >= MANE;
      f.follow(_a, roots[i]);
      now[o] = _a.x;
      now[o + 1] = _a.y;
      now[o + 2] = _a.z;
      // The first link stands the way the hair grows
      _dir.copy(rest[i]);
      const gust = Math.sin(t * (11 + (Math.floor(i / 6) % 7)) + swing[i]);
      const flick = Math.sin(t * 5.3 + swing[i] * 0.5);
      for (let j = 1; j < POINTS; j++) {
        const p = o + j * 3;
        const k = j / (POINTS - 1);
        const ax = -wind * (0.55 + 0.45 * k) * (1 + 0.35 * gust);
        const ay = -9.8 + lift * (0.4 + 0.6 * k) + go * 5 * gust;
        const az = (tuft ? 0 : 5 * Math.sign(rest[i].z)) + go * (9 * flick + 6 * gust) - f.lateral * 4;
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
    for (let i = 0; i < LOCKS; i++) {
      for (let j = 0; j < POINTS; j++) {
        const p = (i * POINTS + j) * 3;
        const a = j ? p - 3 : p;
        const b = j < POINTS - 1 ? p + 3 : p;
        _dir.set(now[b] - now[a], now[b + 1] - now[a + 1], now[b + 2] - now[a + 2]).normalize();
        _a.set(now[p], now[p + 1], now[p + 2]);
        _side.subVectors(EYE, _a).normalize().cross(_dir).normalize();
        const k = j / (POINTS - 1);
        const w = width[i] * (0.75 + 1.3 * k * (1 - k) * 1.6) * (1 - 0.72 * k * k);
        // Rounded across: the two edges lean away from each other
        _b.crossVectors(_dir, _side);
        for (let e = 0; e < 2; e++) {
          const s = e ? 1 : -1;
          const v = p * 2 + e * 3;
          hairPos[v] = _a.x + _side.x * w * s;
          hairPos[v + 1] = _a.y + _side.y * w * s;
          hairPos[v + 2] = _a.z + _side.z * w * s;
          hairNor[v] = _b.x + _side.x * s * 0.7;
          hairNor[v + 1] = _b.y + _side.y * s * 0.7;
          hairNor[v + 2] = _b.z + _side.z * s * 0.7;
        }
      }
    }
    hairGeo.attributes.position.needsUpdate = true;
    hairGeo.attributes.normal.needsUpdate = true;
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
        f.follow(_a, roots[i]);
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
      const up = smooth(w, 0, 0.3) * (1 - smooth(w, 0.38, 0.54));
      const hit = smooth(w, 0.38, 0.54) * (1 - smooth(w, 0.7, 1));
      _want.lerp(_b.set(0.34, 0.9, 0.3 * sd), up).lerp(_b.set(-0.92, 0.02, 0.12 * sd), hit);
    }
    aim.lerp(_want.normalize(), 1 - Math.exp(-(f.stroke < 1 ? 38 : 13) * dt)).normalize();
    stick.position.copy(hand);
    stick.quaternion.setFromUnitVectors(_up, aim);
  };

  return {
    group,
    looseMane: (on) => { hairMesh.visible = on; },
    update,
    dispose: () => {
      for (const g of [hairGeo, reinGeo, shaft.geometry, handle.geometry, flap.geometry]) g.dispose();
      for (const m of [hairMat, reinMat, shaftMat, flapMat]) m.dispose();
    },
  };
}
