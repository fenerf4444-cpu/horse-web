import * as THREE from 'three';
import { resolveEquippedGearItems } from '../data/cosmetics';
import { EquippedHorseGear, HorseAnimState, HorseProfile, JockeyProfile } from '../types/game';
import {
  createClothMaterial,
  createCoatMaterial,
  createHairMaterial,
  createHoodMaterial,
  createJockeyMaterial,
  createLeatherMaterial,
  createNumberClothTexture,
  createRigUniforms,
  createWrapMaterial,
  RigUniforms,
} from './RaceMaterials';
import { createContactShadowTexture } from './ProceduralTextures';
import { getRaceModelsSync, loadRaceModels, RaceModelData } from './RaceModelLoader';

/**
 * Horse + jockey rig: one 46-bone skeleton shared by all meshes of a runner.
 *
 * Bones have identity bind rotations, so every pose is written as world rotations in model space
 * (X forward, Y up, Z right). We solve FK/IK ourselves and write straight into the skeleton's matrix
 * buffer, which keeps a 12 horse field cheap on phones (no Object3D bones to traverse).
 */

export interface HorseRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  /** Muzzle tip in world space, used for photo finish */
  noseAnchor: THREE.Object3D;
  /** Proxy: set visible=false to hide the jockey's head in first person */
  jockeyHead: THREE.Object3D;
  /** Where speech bubbles attach */
  jockeyAnchor: THREE.Object3D;
  horseAnchor: THREE.Object3D;
  updateLod: (camera: THREE.Camera) => void;
  dispose: () => void;
}

export const preloadHorseGlbModel = loadRaceModels;

if (typeof window !== 'undefined') void loadRaceModels();

export interface HorseAnimParams {
  animState: HorseAnimState;
  stridePhase: number;
  speedKmh: number;
  curvature: number;
  jockeyLean: number;
  jockeyLookYaw: number;
  jockeyCelebrate: number;
  isWet: boolean;
  legLength?: number;
  bodyLength?: number;
  elapsedSec: number;
  stamina?: number;
  isCheckingRein?: boolean;
  accelerationMs2?: number;
  wetnessLevel?: number;
  sprintRemaining?: number;
  whipSide?: 'left' | 'right';
  whipTriggerCount?: number;
  headToHeadStretch?: number;
  /** Natural way of going: + carries the head high, - reaches low and long. */
  carriage?: number;
  /** m/s sideways, + = right. Leans horse and rider into a lane change */
  lateralVelocity?: number;
  /** Radians, + = right. Horse turns its head at a rival */
  horseLookYaw?: number;
  /** 0..1 while talking; opens the head nod and pins the ears */
  horseTalk?: number;
  /** 0..1 jockey gesturing at a rival on `tauntSide` */
  jockeyTaunt?: number;
  tauntSide?: 'left' | 'right';
  /** Past the post: the rider stands up and lets the horse run out. */
  finished?: boolean;
}

/* ------------------------------------------------------------ pose solver */

type Side = 'L' | 'R';
const SIDES: Side[] = ['L', 'R'];
const TAU = Math.PI * 2;
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _hip = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _target = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _rootPos = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);

const clamp = THREE.MathUtils.clamp;
const damp = THREE.MathUtils.damp;
const lerp = THREE.MathUtils.lerp;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Periodic Catmull-Rom over the 15 gallop keys */
function sampleKeys(keys: number[], f: number): number {
  const n = keys.length;
  const i = Math.floor(f);
  const t = f - i;
  const p0 = keys[(i - 1 + n) % n];
  const p1 = keys[i % n];
  const p2 = keys[(i + 1) % n];
  const p3 = keys[(i + 2) % n];
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}

interface GaitChannel {
  bone: number;
  keys: number[];
  mean: number;
  isLeg: boolean;
}

interface Template {
  data: RaceModelData;
  index: Record<string, number>;
  parent: Int16Array;
  bind: THREE.Vector3[];
  channels: GaitChannel[];
  hoofs: { bone: number; tip: THREE.Vector3; heel: THREE.Vector3 }[];
  horseBoneCount: number;
}

let template: Template | null = null;

function getTemplate(): Template | null {
  if (template) return template;
  const data = getRaceModelsSync();
  if (!data) return null;
  const index: Record<string, number> = {};
  data.bones.forEach((b, i) => (index[b.n] = i));
  const channels = Object.entries(data.gait.ch).map(([name, keys]) => ({
    bone: index[name],
    keys,
    mean: keys.reduce((a, b) => a + b, 0) / keys.length,
    isLeg: /^(hum|rad|fcan|fpas|fhoof|fem|tib|hcan|hpas|hhoof)/.test(name),
  }));
  const hoofs = SIDES.flatMap((s) => {
    const z = s === 'L' ? -0.146 : 0.146;
    return [
      { bone: index[`fhoof${s}`], tip: new THREE.Vector3(0.59, 0, z), heel: new THREE.Vector3(0.475, 0, z) },
      { bone: index[`hhoof${s}`], tip: new THREE.Vector3(-0.505, 0, z), heel: new THREE.Vector3(-0.62, 0, z) },
    ];
  });
  template = {
    data,
    index,
    parent: Int16Array.from(data.bones.map((b) => b.p)),
    bind: data.bones.map((b) => new THREE.Vector3(...b.h)),
    channels,
    hoofs,
    horseBoneCount: index.jpel,
  };
  return template;
}

class RaceSkeleton extends THREE.Skeleton {
  // Matrices are written by the solver; three must not overwrite them from Bone objects.
  override update(): void {
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}

interface RigState {
  t: Template | null;
  skeleton: RaceSkeleton | null;
  rot: THREE.Quaternion[];
  pos: THREE.Vector3[];
  pitch: Float32Array;
  yaw: Float32Array;
  u: RigUniforms;
  meshes: { body?: THREE.SkinnedMesh; jockey?: THREE.SkinnedMesh; near: THREE.SkinnedMesh[]; whipL?: THREE.SkinnedMesh; whipR?: THREE.SkinnedMesh };
  lod: number;
  init: boolean;
  lastT: number;
  seed: number;
  move: number;
  speed: number;
  sprint: number;
  fatigue: number;
  rein: number;
  lean: number;
  celebrate: number;
  taunt: number;
  tauntSide: number;
  talk: number;
  lookH: number;
  lookJ: number;
  /** 0..1 standing in the irons after the post. */
  stand: number;
  roll: number;
  duel: number;
  sway: number;
  swayV: number;
  bodyY: number;
  seatY: number;
  seatV: number;
  whipT: number;
  whipSide: number;
  /** 0..1 while the whip is handed across the neck. */
  swapT: number;
  whipCount: number;
  whipKick: number;
  dirt: number;
  attach: (() => void) | null;
}

const states = new WeakMap<HorseRig, RigState>();

/** Rotates `out` so the bind direction a→b points along `dir` */
function aim(out: THREE.Quaternion, bindA: THREE.Vector3, bindB: THREE.Vector3, dir: THREE.Vector3) {
  _v3.subVectors(bindB, bindA).normalize();
  out.setFromUnitVectors(_v3, dir);
}

function placeChild(s: RigState, child: number) {
  const t = s.t!;
  const p = t.parent[child];
  s.pos[child].subVectors(t.bind[child], t.bind[p]).applyQuaternion(s.rot[p]).add(s.pos[p]);
}

/** Two-bone IK. Root position must already be in s.pos[a]; writes rotations of a & b and positions of b & c */
function solveLimb(s: RigState, a: number, b: number, c: number, target: THREE.Vector3, pole: THREE.Vector3) {
  const t = s.t!;
  const l1 = t.bind[a].distanceTo(t.bind[b]);
  const l2 = t.bind[b].distanceTo(t.bind[c]);
  _hip.copy(s.pos[a]);
  _v.subVectors(target, _hip);
  const d = clamp(_v.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.996);
  _v.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  _v2.copy(pole).addScaledVector(_v, -pole.dot(_v)).normalize();
  _knee.copy(_hip).addScaledVector(_v, along).addScaledVector(_v2, h);
  const end = _pole.copy(_hip).addScaledVector(_v, d);
  _v.subVectors(_knee, _hip).normalize();
  aim(s.rot[a], t.bind[a], t.bind[b], _v);
  s.pos[b].copy(_knee);
  _v.subVectors(end, _knee).normalize();
  aim(s.rot[b], t.bind[b], t.bind[c], _v);
  s.pos[c].copy(end);
}

function writeMatrices(s: RigState, hideHead: boolean) {
  const t = s.t!;
  const out = s.skeleton!.boneMatrices as Float32Array;
  const head = t.index.jhd;
  for (let i = 0; i < t.bind.length; i++) {
    _m.compose(s.pos[i], s.rot[i], _one);
    const e = _m.elements;
    const b = t.bind[i];
    // M * T(-bind)
    e[12] -= e[0] * b.x + e[4] * b.y + e[8] * b.z;
    e[13] -= e[1] * b.x + e[5] * b.y + e[9] * b.z;
    e[14] -= e[2] * b.x + e[6] * b.y + e[10] * b.z;
    if (hideHead && i === head) {
      e.fill(0);
      e[12] = s.pos[i].x;
      e[13] = s.pos[i].y;
      e[14] = s.pos[i].z;
      e[15] = 1;
    }
    out.set(e, i * 16);
  }
}

function idlePitch(name: string, time: number, seed: number): number {
  switch (name) {
    case 'neck1':
      return 0.10 + 0.05 * Math.sin(time * 0.9 + seed);
    case 'neck2':
      return 0.20 + 0.07 * Math.sin(time * 0.9 + seed + 0.4);
    case 'neck3':
      return 0.16 + 0.08 * Math.sin(time * 0.9 + seed + 0.7);
    case 'head':
      return -0.12 + 0.12 * Math.sin(time * 1.3 + seed);
    default:
      return 0;
  }
}

/* --------------------------------------------------------------- builder */

const EMPTY = {} as ReturnType<typeof resolveEquippedGearItems>;

export function buildHorseRig(
  horse: HorseProfile,
  jockey: JockeyProfile,
  raceNumber: number,
  _maxAnisotropy = 4,
  equippedGear?: EquippedHorseGear,
  _options?: { isPlayer?: boolean; showNameplate?: boolean }
): HorseRig {
  const gear = resolveEquippedGearItems(equippedGear ?? horse.defaultGear) ?? EMPTY;
  const u = createRigUniforms();
  const materials: THREE.Material[] = [];
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const m = horse.morphology;
  bodyPivot.scale.set(
    lerp(1, m.bodyLength ?? 1, 0.7),
    lerp(1, m.legLength ?? 1, 0.7),
    lerp(1, m.muscleBulk ?? 1, 0.6)
  );

  const anchor = (parent: THREE.Object3D) => {
    const o = new THREE.Object3D();
    parent.add(o);
    return o;
  };
  const noseAnchor = anchor(bodyPivot);
  noseAnchor.position.set(1.76, 1.45, 0);
  const jockeyHead = new THREE.Object3D();
  const jockeyAnchor = anchor(bodyPivot);
  jockeyAnchor.position.set(0.6, 2.35, 0);
  const horseAnchor = anchor(bodyPivot);
  horseAnchor.position.set(1.5, 1.75, 0);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: createContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.4,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  materials.push(shadowMat);
  const shadowGeo = new THREE.PlaneGeometry(3.3, 1.35);
  shadowGeo.rotateX(-Math.PI / 2);
  const contact = new THREE.Mesh(shadowGeo, shadowMat);
  contact.position.y = 0.025;
  contact.renderOrder = 1;
  root.add(contact);

  let seed = 0;
  for (let i = 0; i < horse.id.length; i++) seed = (seed * 31 + horse.id.charCodeAt(i)) % 1009;

  const state: RigState = {
    t: null,
    skeleton: null,
    rot: [],
    pos: [],
    pitch: new Float32Array(64),
    yaw: new Float32Array(64),
    u,
    meshes: { near: [] },
    lod: 0,
    init: false,
    lastT: 0,
    seed: (seed % 100) * 0.063,
    move: 0,
    speed: 0,
    sprint: 0,
    fatigue: 0,
    rein: 0,
    lean: 0.5,
    celebrate: 0,
    taunt: 0,
    tauntSide: 1,
    talk: 0,
    lookH: 0,
    lookJ: 0,
    stand: 0,
    roll: 0,
    duel: 0,
    sway: 0,
    swayV: 0,
    bodyY: 0,
    seatY: 0,
    seatV: 0,
    whipT: 1,
    whipSide: 1,
    swapT: 1,
    whipCount: -1,
    whipKick: 0,
    dirt: 0,
    attach: null,
  };

  const attach = () => {
    const t = getTemplate();
    if (!t || state.t) return;
    state.t = t;
    const bones = t.bind.map(() => new THREE.Bone());
    const inverses = t.bind.map(() => new THREE.Matrix4());
    const skeleton = new RaceSkeleton(bones, inverses);
    state.skeleton = skeleton;
    state.rot = t.bind.map(() => new THREE.Quaternion());
    state.pos = t.bind.map((b) => b.clone());
    writeMatrices(state, false);

    const add = (name: string, mat: THREE.Material, cast: boolean) => {
      if (!materials.includes(mat)) materials.push(mat);
      const mesh = new THREE.SkinnedMesh(t.data.geometries[name], mat);
      mesh.name = name;
      mesh.bindMode = THREE.DetachedBindMode;
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.boundingSphere = t.data.geometries[name].boundingSphere!.clone();
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      bodyPivot.add(mesh);
      return mesh;
    };

    const clothHex = gear.saddle_pad?.primaryColor ?? jockey.silkPrimary;
    const clothTrim = gear.saddle_pad?.accentColor ?? '#f4f4f0';
    const bridleHex = gear.bridle?.primaryColor ?? '#17110d';
    state.meshes.body = add('body0', createCoatMaterial(horse, u), true);
    const jockeyMat = createJockeyMaterial(jockey, u);
    state.meshes.jockey = add('jockey0', jockeyMat, true);
    const leather = createLeatherMaterial(gear.bridle?.accentColor ?? jockey.silkSecondary, bridleHex, u);
    const near = state.meshes.near;
    near.push(add('leather', leather, false));
    near.push(add('hair', createHairMaterial(horse, u), true));
    near.push(add('cloth', createClothMaterial(createNumberClothTexture(raceNumber, clothHex, clothTrim), u), false));
    if (gear.headgear || seed % 5 === 0) {
      near.push(
        add(
          'hood',
          createHoodMaterial(gear.headgear?.primaryColor ?? jockey.silkPrimary, gear.headgear?.accentColor ?? '#f4f4f0', u),
          false
        )
      );
    }
    if (gear.leg_wraps || seed % 3 === 0) {
      near.push(
        add('wraps', createWrapMaterial(gear.leg_wraps?.primaryColor ?? '#ecece6', gear.leg_wraps?.accentColor ?? jockey.silkPrimary, u), false)
      );
    }
    state.meshes.whipL = add('whipL', leather, false);
    state.meshes.whipR = add('whipR', leather, false);
    state.meshes.whipL.visible = false;
  };
  state.attach = attach;
  attach();
  if (!state.t) void loadRaceModels().then(attach);

  const rig: HorseRig = {
    root,
    bodyPivot,
    noseAnchor,
    jockeyHead,
    jockeyAnchor,
    horseAnchor,
    updateLod: (camera) => {
      const t = state.t;
      if (!t || !state.meshes.body || !state.meshes.jockey) return;
      _camPos.setFromMatrixPosition(camera.matrixWorld);
      const fov = (camera as THREE.PerspectiveCamera).fov ?? 50;
      const d = _camPos.distanceTo(root.getWorldPosition(_rootPos)) * (fov / 50);
      const lod = d < 15 ? 0 : d < 42 ? 1 : 2;
      if (lod === state.lod) return;
      state.lod = lod;
      state.meshes.body.geometry = t.data.geometries[`body${lod}`];
      state.meshes.jockey.geometry = t.data.geometries[`jockey${lod}`];
      state.meshes.near[0].visible = lod < 2; // thin straps alias badly when far
      const far = d > 95;
      for (let i = 2; i < state.meshes.near.length; i++) state.meshes.near[i].visible = !far;
    },
    dispose: () => {
      state.skeleton?.dispose();
      materials.forEach((mat) => mat.dispose());
      shadowGeo.dispose();
      states.delete(rig);
    },
  };
  states.set(rig, state);
  return rig;
}

/* ------------------------------------------------------------- animation */

export function updateHorseRigAnimation(rig: HorseRig, p: HorseAnimParams): void {
  const s = states.get(rig);
  if (!s) return;
  if (!s.t) {
    s.attach?.();
    if (!s.t) return;
  }
  const t = s.t;
  const ix = t.index;
  const dt = s.init ? clamp(p.elapsedSec - s.lastT, 0, 0.1) : 1;
  s.lastT = p.elapsedSec;
  const time = p.elapsedSec;
  const k = (cur: number, to: number, rate: number) => (s.init ? damp(cur, to, rate, dt) : to);

  /* ---- smoothed drivers */
  const moving = p.animState !== 'gate_wait' && p.speedKmh > 1.5 ? 1 : 0;
  s.move = k(s.move, moving, 7);
  s.speed = k(s.speed, moving ? p.speedKmh : 0, 8);
  const sprinting = p.animState === 'sprint' || p.animState === 'finish_drive' || (p.sprintRemaining ?? 0) > 0;
  s.sprint = k(s.sprint, moving && sprinting ? 1 : 0, 5);
  s.fatigue = k(s.fatigue, moving && (p.animState === 'fatigued' || (p.stamina ?? 100) < 22) ? 1 : 0, 2.5);
  s.rein = k(s.rein, p.isCheckingRein ? 1 : 0, 7);
  s.lean = k(s.lean, moving ? p.jockeyLean : 0.42, 5);
  s.celebrate = k(s.celebrate, clamp(p.jockeyCelebrate, 0, 1), 4);
  s.stand = k(s.stand, p.finished ? 1 : 0, 1.6);
  s.taunt = k(s.taunt, clamp(p.jockeyTaunt ?? 0, 0, 1), 8);
  if ((p.jockeyTaunt ?? 0) > 0.05) s.tauntSide = p.tauntSide === 'left' ? -1 : 1;
  s.talk = k(s.talk, clamp(p.horseTalk ?? 0, 0, 1), 8);
  s.lookH = k(s.lookH, clamp(p.horseLookYaw ?? 0, -0.9, 0.9), 6);
  s.lookJ = k(s.lookJ, clamp(p.jockeyLookYaw, -1, 1) * 0.95, 7);
  s.duel = k(s.duel, clamp(p.headToHeadStretch ?? 0, 0, 1), 4);
  const v = s.speed / 3.6;
  // Bank angle balances centripetal force: tan(a) = v²·k / g
  const bank = Math.atan((v * v * p.curvature) / 9.81) * 0.62;
  const lateral = clamp(p.lateralVelocity ?? 0, -4, 4);
  s.roll = k(s.roll, lateral * 0.035 - clamp(bank, -0.22, 0.22), 5);

  /* ---- whip */
  const count = p.whipTriggerCount ?? 0;
  if (s.whipCount >= 0 && count > s.whipCount && s.celebrate < 0.3) {
    s.whipT = 0;
    s.whipSide = p.whipSide === 'left' ? -1 : 1;
  }
  s.whipCount = count;
  if (s.whipT < 1) {
    const before = s.whipT;
    s.whipT = Math.min(1, s.whipT + dt / 0.58);
    if (before < 0.55 && s.whipT >= 0.55) s.whipKick = 1;
  } else if (s.taunt < 0.05) {
    const side = p.whipSide === 'left' ? -1 : 1;
    if (side !== s.whipSide && s.swapT >= 1) s.swapT = 0;
    if (s.swapT < 1) {
      s.swapT = Math.min(1, s.swapT + dt / 0.42);
      if (s.swapT >= 0.5) s.whipSide = side;
    }
  }
  s.whipKick = Math.max(0, s.whipKick - dt * 1.6);

  /* ---- uniforms */
  s.u.uTime.value = time % 1000;
  s.u.uSpeed.value = clamp(s.speed / 58, 0, 1.15);
  s.u.uPhase.value = p.stridePhase;
  s.u.uSweat.value = clamp((88 - (p.stamina ?? 100)) / 70, 0, 1) * 0.9;
  s.u.uWet.value = p.wetnessLevel ?? (p.isWet ? 1 : 0);
  if (moving) s.dirt = Math.min(1, s.dirt + (dt * (0.35 + s.u.uWet.value)) / 45);
  s.u.uDirt.value = s.dirt;

  /* ================= HORSE ================= */
  const g = t.data.gait;
  const n = g.y.length;
  const frame = (((10.5 + p.stridePhase * n) % n) + n) % n;
  // Stride opens with speed; whip and sprint add reach, fatigue shortens it
  const reach =
    lerp(0.42, 1.0, smooth(10, 56, s.speed)) + 0.10 * s.sprint + 0.07 * s.whipKick - 0.14 * s.fatigue - 0.06 * s.rein;
  const torsoAmp = lerp(0.35, 0.95, smooth(12, 55, s.speed)) * (1 + 0.18 * s.fatigue);
  const pitch = s.pitch;
  const yaw = s.yaw;
  yaw.fill(0);
  for (let i = 0; i < t.horseBoneCount; i++) {
    pitch[i] = (1 - s.move) * idlePitch(t.data.bones[i].n, time, s.seed);
  }
  for (const c of t.channels) {
    const raw = sampleKeys(c.keys, frame);
    // Upper mean bias keeps short strides under the body instead of frozen mid-reach
    const a = c.isLeg ? c.mean * lerp(0.75, 1, reach) + (raw - c.mean) * reach : raw * torsoAmp;
    pitch[c.bone] += a * s.move;
  }
  // Racing outline: neck lowers and stretches as effort rises; checked rein lifts the head
  const stretch = s.move * (0.10 + 0.16 * s.sprint + 0.10 * s.duel + 0.10 * s.whipKick + 0.08 * s.fatigue - 0.26 * s.rein - (p.carriage ?? 0));
  pitch[ix.neck1] -= stretch * 0.75;
  pitch[ix.neck2] -= stretch;
  pitch[ix.neck3] -= stretch * 0.9;
  pitch[ix.head] += s.move * (0.16 * s.sprint + 0.10 * s.duel + 0.06) - s.rein * 0.24 * s.move;
  if (s.talk > 0.01) {
    pitch[ix.head] += s.talk * 0.13 * Math.sin(time * 17 + s.seed);
    pitch[ix.neck3] += s.talk * 0.06 * Math.sin(time * 8.5);
  }
  const look = s.lookH + (1 - s.move) * 0.22 * Math.sin(time * 0.55 + s.seed * 3);
  yaw[ix.neck1] = look * 0.22;
  yaw[ix.neck2] = look * 0.5;
  yaw[ix.neck3] = look * 0.78;
  yaw[ix.head] = look;
  // Ears flick at rest, pin back at full effort or when arguing
  const pin = clamp(s.sprint * 0.5 + s.duel * 0.4 + s.talk * 0.4 + s.whipKick * 0.3, 0, 1);
  const flick = Math.max(0, Math.sin(time * 2.1 + s.seed * 5)) ** 12 * 0.5;
  for (const side of SIDES) {
    const e = ix[`ear${side}`];
    pitch[e] = pitch[ix.head] + pin * 0.85 + flick * (side === 'L' ? 1 : 0.3);
    yaw[e] = yaw[ix.head];
  }
  // Tail streams with speed and lags lateral motion
  s.swayV += (-lateral * 0.22 - s.sway) * 42 * dt - s.swayV * 6 * dt;
  s.sway = clamp(s.sway + s.swayV * dt, -0.8, 0.8);
  const stream = clamp(s.speed / 60, 0, 1);
  for (let i = 1; i <= 4; i++) {
    const b = ix[`tail${i}`];
    const wave = Math.sin(TAU * p.stridePhase - i * 0.85) * 0.10 * i * 0.6 * stream;
    const idle = Math.sin(time * 1.1 + s.seed - i * 0.5) * 0.05 * i * (1 - stream);
    pitch[b] = -stream * (0.42 + 0.17 * i) + wave + pitch[ix.pelvis] * 0.4;
    yaw[b] = s.sway * (0.4 + 0.25 * i) + idle * 2 + Math.sin(time * 3.1 + i) * 0.03 * i * stream;
  }

  const setRot = (i: number) => {
    s.rot[i].setFromAxisAngle(Z_AXIS, pitch[i]);
    if (yaw[i] !== 0) {
      _q.setFromAxisAngle(_v.set(0, -1, 0), yaw[i]);
      s.rot[i].premultiply(_q);
    }
  };
  const body = ix.body;
  const airborne = lerp(0.35, 1, smooth(14, 50, s.speed)) * s.move;
  s.pos[body].copy(t.bind[body]);
  s.pos[body].x += sampleKeys(g.x, frame) * airborne;
  s.pos[body].y += sampleKeys(g.y, frame) * airborne;
  for (let i = 0; i < t.horseBoneCount; i++) {
    setRot(i);
    if (t.parent[i] >= 0) placeChild(s, i);
  }
  // Ground contact: lowest hoof follows the measured clearance curve, never sinks into the track
  let lowest = 9;
  for (const h of t.hoofs) {
    for (const pt of [h.tip, h.heel]) {
      _v.subVectors(pt, t.bind[h.bone]).applyQuaternion(s.rot[h.bone]);
      lowest = Math.min(lowest, _v.y + s.pos[h.bone].y);
    }
  }
  const clear = Math.max(0, sampleKeys(g.clear, frame)) * airborne;
  const lift = clear - lowest;
  s.bodyY = s.init ? damp(s.bodyY, lift, lift > s.bodyY ? 60 : 22, dt) : lift;
  if (s.bodyY < -lowest) s.bodyY = -lowest;
  for (let i = 0; i < t.horseBoneCount; i++) s.pos[i].y += s.bodyY;

  /* ================= JOCKEY ================= */
  const cel = s.celebrate;
  const drive = s.move * clamp(0.35 + 0.75 * s.sprint + 0.3 * s.duel - 0.5 * s.rein, 0, 1.25) * (1 - cel) * (1 - s.stand);
  // A quick shove as the neck reaches out, a slower gather as it comes back
  const swing = TAU * (p.stridePhase + 0.12);
  const beat = Math.sin(swing + 0.45 * Math.cos(swing));
  const stand = s.stand * (1 - cel * 0.6);
  // Every few seconds a rider checks what is coming, under the arm on alternating sides
  const round = time * 0.13 + s.seed * 7;
  const turn = round % 1;
  const glance = s.move * (1 - s.taunt) * (s.whipT < 1 ? 0 : 1) * (1 - 0.8 * s.sprint) * smooth(0, 0.05, turn) * (1 - smooth(0.1, 0.16, turn)) * (Math.floor(round) % 2 ? 1 : -1);
  // Seat rides on a damped spring above the saddle: the jockey floats while the horse moves underneath
  const saddle = _target.subVectors(_v2.set(0.12, 1.55, 0), t.bind[ix.chest]).applyQuaternion(s.rot[ix.chest]).add(s.pos[ix.chest]);
  const saddleDy = saddle.y - 1.55;
  const saddleDx = saddle.x - 0.12;
  if (!s.init) s.seatY = saddleDy;
  const steps = Math.max(1, Math.ceil(dt / 0.016));
  for (let i = 0; i < Math.min(steps, 7); i++) {
    const h = dt > 0.1 ? 0.016 : dt / steps;
    s.seatV += ((saddleDy - s.seatY) * 95 - s.seatV * 13) * h;
    s.seatY += s.seatV * h;
  }
  s.seatY = clamp(s.seatY, saddleDy - 0.10, saddleDy + 0.13);

  const jp = ix.jpel;
  const upright = clamp((0.58 - s.lean) * 1.1, -0.42, 0.55) * (1 - cel);
  s.pos[jp].copy(t.bind[jp]);
  s.pos[jp].y += s.seatY + 0.09 * cel + upright * 0.05 - s.sprint * 0.045 - 0.02 * drive * beat - s.rein * 0.03 + stand * 0.085;
  s.pos[jp].x += saddleDx * 0.6 - s.rein * 0.05 - upright * 0.03 + 0.036 * drive * beat - cel * 0.02;
  s.pos[jp].z = 0;
  const horsePitch = pitch[ix.chest];
  const torso = upright + horsePitch * 0.25 + cel * 0.95 + 0.085 * drive * beat + s.rein * 0.2 - 0.07 * s.sprint * (1 - cel) + stand * 0.62;
  const twist = s.whipT < 1 ? s.whipSide * Math.sin(Math.min(1, s.whipT * 1.7) * Math.PI) * 0.44 : 0;
  const tauntTwist = s.taunt * s.tauntSide * 0.32 + glance * 0.3;
  const setJ = (name: string, pz: number, yw: number, rx = 0) => {
    const i = ix[name];
    _e.set(rx, -yw, pz, 'YXZ');
    s.rot[i].setFromEuler(_e);
    if (i !== jp) placeChild(s, i);
  };
  setJ('jpel', torso * 0.55, twist * 0.15);
  setJ('jsp', torso * 0.85, (twist + tauntTwist) * 0.4);
  setJ('jch', torso, (twist + tauntTwist) * 0.85, -s.roll * 0.2);
  const headYaw = s.lookJ + s.taunt * s.tauntSide * 0.85 + glance * 1.05;
  setJ('jnk', torso * 0.7 + 0.02, headYaw * 0.45);
  setJ('jhd', torso * 0.25 - 0.06 * drive * beat - 0.05 + stand * 0.12 - Math.abs(glance) * 0.18 + s.taunt * 0.05 * Math.sin(time * 13), headYaw, s.taunt * 0.12 * Math.sin(time * 9));

  // Legs: feet stay in the irons
  for (const side of SIDES) {
    const sd = side === 'L' ? -1 : 1;
    const th = ix[`jth${side}`];
    const ft = ix[`jft${side}`];
    placeChild(s, th);
    _target.subVectors(t.bind[ft], t.bind[ix.chest]).applyQuaternion(s.rot[ix.chest]).add(s.pos[ix.chest]);
    _pole.set(0.9, 0.35, 0.34 * sd);
    solveLimb(s, th, ix[`jsh${side}`], ft, _target, _pole.clone());
    s.rot[ft].setFromAxisAngle(Z_AXIS, horsePitch * 0.5 - 0.06);
  }

  // Arms: hands follow the neck, pushing with every stride
  const neck = ix.neck1;
  for (const side of SIDES) {
    const sd = side === 'L' ? -1 : 1;
    const ua = ix[`jua${side}`];
    const hd = ix[`jha${side}`];
    placeChild(s, ua);
    _target.subVectors(t.bind[hd], t.bind[neck]).applyQuaternion(s.rot[neck]).add(s.pos[neck]);
    _target.x += 0.085 * drive * beat + 0.045 * s.sprint * (1 - stand) - s.rein * 0.17 - stand * 0.1;
    _target.y += 0.022 * drive * beat + s.rein * 0.07 + upright * 0.03 + stand * 0.09;
    if (s.swapT < 1) _target.z -= sd * 0.07 * Math.sin(Math.PI * s.swapT);
    let handZ = 0;
    let handX = 0;
    const active = s.whipT < 1 && s.whipSide === sd;
    if (active) {
      // wind-up → crack on the quarter → follow through back to the reins
      const w = s.whipT;
      const up = smooth(0, 0.34, w) * (1 - smooth(0.40, 0.56, w));
      const hit = smooth(0.40, 0.56, w) * (1 - smooth(0.66, 1, w));
      _v2.set(s.pos[jp].x + 0.16, s.pos[jp].y + 0.55, 0.50 * sd);
      _target.lerp(_v2, up);
      _v2.set(s.pos[jp].x - 0.24, s.pos[jp].y - 0.08, 0.42 * sd);
      _target.lerp(_v2, hit);
      handZ = -1.35 * up + 0.72 * hit;
      handX = sd * 0.15 * hit;
    } else if (s.taunt > 0.02 && s.tauntSide === sd) {
      const wag = Math.sin(time * 12) * 0.05;
      _v2.set(s.pos[ix.jch].x + 0.10, s.pos[ix.jch].y + 0.10 + wag, 0.60 * sd);
      _target.lerp(_v2, s.taunt);
      handZ = 0.5 * s.taunt + wag * 4;
    }
    else if (stand > 0.3 && sd === -1 && cel < 0.1) {
      // Well done: a few pats on the neck on the way to pulling up
      const pat = smooth(0.3, 0.9, stand) * smooth(0.35, 0.5, (time * 0.21 + s.seed) % 1);
      _v2.copy(s.pos[neck]).add(_v.set(0.2, 0.12 + 0.045 * Math.sin(time * 15), -0.13));
      _target.lerp(_v2, pat);
    }
    if (cel > 0.02 && sd === 1) {
      _v2.set(s.pos[ix.jch].x + 0.06 + 0.05 * Math.sin(time * 6), s.pos[ix.jch].y + 0.62, 0.30 + 0.07 * Math.sin(time * 6));
      _target.lerp(_v2, smooth(0.3, 0.8, cel));
      handZ -= 1.0 * cel;
    }
    solveLimb(s, ua, ix[`jfa${side}`], hd, _target, _pole.set(-0.45, -0.72, 0.52 * sd).clone());
    s.rot[hd].copy(s.rot[ix[`jfa${side}`]]);
    if (handZ !== 0 || handX !== 0) {
      _q2.setFromEuler(_e.set(handX, 0, handZ, 'XYZ'));
      s.rot[hd].slerp(_q2, 0.75);
    }
  }

  if (s.meshes.whipL && s.meshes.whipR) {
    s.meshes.whipL.visible = s.whipSide < 0 && s.lod < 2;
    s.meshes.whipR.visible = s.whipSide > 0 && s.lod < 2;
  }

  // Bank the whole pair around the ground contact line
  rig.bodyPivot.rotation.x = s.roll;
  rig.noseAnchor.position
    .set(1.66, 1.445, 0)
    .sub(t.bind[ix.head])
    .applyQuaternion(s.rot[ix.head])
    .add(s.pos[ix.head]);
  rig.jockeyAnchor.position.copy(s.pos[ix.jhd]);
  rig.jockeyAnchor.position.y += 0.32;
  rig.horseAnchor.position.copy(s.pos[ix.head]).add(_v.set(0.15, 0.32, 0));
  writeMatrices(s, !rig.jockeyHead.visible);
  s.init = true;
}
