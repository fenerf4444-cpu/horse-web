import * as THREE from 'three';
import { resolveEquippedGearItems } from '../data/cosmetics';
import { EquippedHorseGear, HorseAnimState, HorseProfile, JockeyProfile } from '../types/game';
import {
  createClothMaterial,
  createCoatMaterial,
  createHairMaterial,
  createHoodMaterial,
  createJockeyMaterial,
  createLeatherMaterial, makeFlexible,
  createNumberClothTexture,
  createRigUniforms,
  createWrapMaterial,
  maneColor,
  RigUniforms,
} from './RaceMaterials';
import { NATURAL } from '../data/look';
import type { CharmStyle } from '../types/game';
import { WALKS, WalkWay, walkLegs } from './walkGait';
import { turnOut } from './ManeStyles';
import { createContactMaterial } from './contactShade';
import { LegBlur } from './LegBlur';
import { createSaddleView, type SaddleView } from './SaddleView';
import { createGlovedHands, GlovedHands } from './GlovedHands';
import type { HorseManner, RiderManner } from './afterRace';
import { getRaceModelsSync, loadRaceModels, RaceModelData } from './RaceModelLoader';

/**
 * Horse + jockey rig: one 62-bone skeleton shared by all meshes of a runner.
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
  /** After the post: 0 still full of itself, 1 out on its feet. */
  spent?: number;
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
  /** 0..1 while the rider is saying something, which moves the mouth. */
  jockeyTalk?: number;
  /** 0..1 the rider has just been teased and can't believe it. */
  jockeySurprise?: number;
  /** 0..1 how far the horse's tongue hangs out. */
  horseTongue?: number;
  /** Posing for the poster: no tongue, no gaping mouth. */
  composed?: boolean;
  /** Goggles on the helmet instead of over the eyes. */
  gogglesUp?: boolean;
  /** Past the post: the rider stands up and lets the horse run out. */
  finished?: boolean;
  /** 0..1 how hard the rider drives with hands and shoulders. */
  urging?: number;
  /** The picture is taken through this rider's eyes: arms out over the neck, nothing of the body in the way. */
  ownEyes?: boolean;
  /** Reaching out to the rider alongside: size 0..1, sign = side (+ right). */
  jockeyGreet?: number;
  /** 0..1 the horse has put a foot wrong and is catching itself. */
  stumble?: number;
  /** 0..1 how much sand or mud the horses in front throw at this pair. */
  sprayed?: number;
  /** What the two of them do after the post. */
  horseManner?: HorseManner;
  riderManner?: RiderManner;
}

/* ------------------------------------------------------------ pose solver */

type Side = 'L' | 'R';
const SIDES: Side[] = ['L', 'R'];
const TAU = Math.PI * 2;
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _grown = new THREE.Matrix4();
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
  /** The line of each neck bone, along which a neck is drawn out. */
  neck: { bone: number; along: THREE.Vector3; long: number; slim: number }[];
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
  const bone = (n: string) => new THREE.Vector3(...data.bones[index[n]].h);
  const neck = ([['neck1', 'neck2', 1.08, 1], ['neck2', 'neck3', 1.13, 1], ['neck3', 'head', 1.1, 0.98]] as const).map(([from, to, long, slim]) => ({
    bone: index[from], along: bone(to).sub(bone(from)).normalize(), long, slim,
  }));
  template = {
    data,
    neck,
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
  /** Bones drawn out along their own line: each horse has its own length of neck. */
  shape: (THREE.Matrix3 | null)[];
  /** The rider's own way: how much they move, how deep they sit, how wide the elbows are and how high the whip goes. */
  habit: { drive: number; crouch: number; elbow: number; whip: number };
  pitch: Float32Array;
  yaw: Float32Array;
  u: RigUniforms;
  /** Seconds since the gates opened, -1 before. */
  leap: number;
  /** Where each foot stands under the pair, and how near the ground it is. */
  hoofShade: { value: THREE.Vector3[] };
  sprayed: number;
  stumble: number;
  blur?: LegBlur;
  meshes: { body?: THREE.SkinnedMesh; jockey?: THREE.SkinnedMesh; near: THREE.SkinnedMesh[]; whipL?: THREE.SkinnedMesh; whipR?: THREE.SkinnedMesh };
  lod: number;
  /** The lens is close enough to look at the hands. */
  near: boolean;
  init: boolean;
  lastT: number;
  seed: number;
  move: number;
  /** 0..1 going at a walk instead of a canter. */
  walk: number;
  way: WalkWay;
  speed: number;
  sprint: number;
  urge: number;
  fatigue: number;
  rein: number;
  lean: number;
  celebrate: number;
  taunt: number;
  tauntSide: number;
  greet: number;
  /** Seconds since the post, for the run-out routine. */
  sinceHome: number;
  /** 0..1 per hand: how far it has let go of the reins, handing them to the other. */
  free: [number, number];
  /** Loop of spare rein, swinging a moment behind the hands. */
  loop: THREE.Vector3;
  loopV: THREE.Vector3;
  talk: number;
  jtalk: number;
  shock: number;
  tongue: number;
  goggles: number;
  /** Lower jaw of the horse, radians. */
  gape: number;
  lookH: number;
  lookJ: number;
  /** 0..1 standing in the irons after the post. */
  stand: number;
  roll: number;
  duel: number;
  sway: number;
  swayV: number;
  bodyY: number;
  /** Mean height of the trunk over the last strides. */
  trunkY: number;
  seatY: number;
  seatV: number;
  whipT: number;
  whipSide: number;
  /** 0..1 while the whip is handed across the neck. */
  swapT: number;
  whipCount: number;
  whipKick: number;
  /** Left and right whip: where it is held, the way it points at rest, and how far the tip lags behind. */
  sticks: { uGrip: { value: THREE.Vector3 }; uShaft: { value: THREE.Vector3 }; uFlex: { value: THREE.Vector3 } }[];
  stickAim: THREE.Vector3;
  flex: THREE.Vector3;
  flexV: THREE.Vector3;
  dirt: number;
  attach: (() => void) | null;
  /** The rider's own hands, made the first time somebody looks through these eyes. */
  own: GlovedHands | null;
  makeOwn: () => GlovedHands;
  /** Loose mane, reins and stick under the rider's own eyes. */
  view: SaddleView | null;
  makeView: () => SaddleView;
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
  const grown = s.shape[p];
  s.pos[child].subVectors(t.bind[child], t.bind[p]);
  if (grown) s.pos[child].applyMatrix3(grown);
  s.pos[child].applyQuaternion(s.rot[p]).add(s.pos[p]);
}

/** Two-bone IK. Root position must already be in s.pos[a]; writes rotations of a & b and positions of b & c */
/** One stroke, and the share of it after which the stick lands. */
const WHIP_SEC = 0.6;
const CONTACT = 0.46;
/**
 * The stroke as riders do it: the hand slips back off the rein and pulls the stick through, the arm swings up behind the
 * shoulder, the elbow leads it down and the wrist snaps it onto the quarter; it springs off and the hand finds the rein again.
 * Per moment: hand from the hips (forwards, up, out), and the way the stick points.
 */
const STROKE: readonly { at: number; hand: readonly [number, number, number]; stick: readonly [number, number, number] }[] = [
  { at: 0, hand: [0.36, 0.2, 0.26], stick: [-0.9, 0.35, 0.2] },
  { at: 0.12, hand: [0.2, 0.36, 0.42], stick: [-0.62, 0.76, 0.18] },
  { at: 0.3, hand: [-0.04, 0.62, 0.5], stick: [-0.12, 0.98, 0.16] },
  { at: 0.36, hand: [-0.06, 0.56, 0.52], stick: [-0.05, 0.99, 0.2] },
  { at: CONTACT, hand: [-0.18, 0.02, 0.43], stick: [-0.93, -0.35, -0.1] },
  { at: 0.52, hand: [-0.19, -0.01, 0.42], stick: [-0.91, -0.42, -0.08] },
  { at: 0.64, hand: [-0.08, 0.2, 0.45], stick: [-0.93, 0.2, 0.28] },
  { at: 1, hand: [0.36, 0.2, 0.26], stick: [-0.96, 0.2, 0.12] },
];
function strokeAt(w: number, sd: number, high: number, hand: THREE.Vector3, stick: THREE.Vector3) {
  let i = 1;
  while (i < STROKE.length - 1 && w > STROKE[i].at) i++;
  const [a, b] = [STROKE[i - 1], STROKE[i]];
  const k = clamp((w - a.at) / (b.at - a.at), 0, 1);
  // The way down gathers speed to the last; everything else eases in and out
  const e = b.at === CONTACT ? k * k : k * k * (3 - 2 * k);
  const lift = high * 0.1 * smooth(0.1, 0.3, w) * (1 - smooth(0.36, CONTACT, w));
  hand.set(lerp(a.hand[0], b.hand[0], e) - lift * 0.6, lerp(a.hand[1], b.hand[1], e) + lift, lerp(a.hand[2], b.hand[2], e) * sd);
  stick.set(lerp(a.stick[0], b.stick[0], e), lerp(a.stick[1], b.stick[1], e), lerp(a.stick[2], b.stick[2], e) * sd).normalize();
}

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
    const grown = s.shape[i];
    if (grown) _m.multiply(_grown.setFromMatrix3(grown));
    const e = _m.elements;
    const b = t.bind[i];
    // M * T(-bind)
    e[12] -= e[0] * b.x + e[4] * b.y + e[8] * b.z;
    e[13] -= e[1] * b.x + e[5] * b.y + e[9] * b.z;
    e[14] -= e[2] * b.x + e[6] * b.y + e[10] * b.z;
    if (hideHead && (i === head || i === t.index.jgog || i === t.index.jpel || i === t.index.jsp || i === t.index.jch || i === t.index.jnk)) {
      e.fill(0);
      e[12] = s.pos[i].x - 0.4;
      e[13] = s.pos[i].y;
      e[14] = s.pos[i].z;
      e[15] = 1;
    }
    out.set(e, i * 16);
  }
}

/** 0 most of the time, and a swell to 1 for the first `share` of every turn. */
function burst(turns: number, share: number): number {
  const at = turns - Math.floor(turns);
  return at < share ? Math.sin((at / share) * Math.PI) ** 0.6 : 0;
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

/**
 * Both reins run from the bit to the fists. A hand that lets go passes its rein to the other one,
 * the curve between hand and bit takes up the slack, and the spare loop swings on the neck.
 */
function poseReins(s: RigState, dt: number) {
  const t = s.t!;
  const ix = t.index;
  const fist = (out: THREE.Vector3, side: Side) =>
    out.subVectors(t.bind[ix[`rn${side}`]], t.bind[ix[`jha${side}`]]).applyQuaternion(s.rot[ix[`jha${side}`]]).add(s.pos[ix[`jha${side}`]]);
  const gl = s.pos[ix.rnL];
  const gr = s.pos[ix.rnR];
  fist(gl, 'L');
  fist(gr, 'R');
  _v.copy(gl);
  gl.lerp(gr, s.free[0]);
  gr.lerp(_v, s.free[1] * (1 - s.free[0]));
  // Nobody holds them: they lie on the withers
  const loose = s.free[0] * s.free[1];
  if (loose > 0.01) {
    _v.set(0.18, 0.27, 0).applyQuaternion(s.rot[ix.neck1]).add(s.pos[ix.neck1]);
    gl.lerp(_v, loose);
    gr.lerp(_v, loose);
  }
  gl.y += 0.012 * s.free[0];
  gr.y += 0.012 * s.free[1];
  for (const side of SIDES) {
    const sd = side === 'L' ? -1 : 1;
    const grip = s.pos[ix[`rn${side}`]];
    _v.set(1.559, 1.402, 0.082 * sd).sub(t.bind[ix.head]).applyQuaternion(s.rot[ix.head]).add(s.pos[ix.head]);
    const slack = clamp((0.86 - _v.distanceTo(grip)) * 1.1, 0.012, 0.16);
    const mid = s.pos[ix[`rm${side}`]].addVectors(grip, _v).multiplyScalar(0.5);
    mid.y -= slack;
    // Lies along the side of the neck instead of running through it
    mid.z = Math.max(0.262, Math.abs(grip.z) * 0.72) * sd;
  }
  const rest = _v.addVectors(gl, gr).multiplyScalar(0.5).add(_v2.set(0.07, -0.30, 0.20));
  if (!s.init || s.loop.distanceToSquared(rest) > 0.5) s.loop.copy(rest);
  s.loopV.addScaledVector(_v2.subVectors(rest, s.loop), 130 * Math.min(dt, 0.02)).multiplyScalar(Math.exp(-7 * dt));
  s.loop.addScaledVector(s.loopV, Math.min(dt, 0.02));
  s.pos[ix.rb].copy(s.loop);
}

const OWN_GRIP = new THREE.Vector3(0.099, -0.014, 0);

/** From this near, metres at a 50 degree lens, the fingers can be told apart. */
const HANDS_METERS = 7.5;

/** Fine hands on the wrists, fists turned half over with the thumbs on the reins. */
function poseOwnHands(s: RigState, on: boolean) {
  s.u.uFine.value = on ? 1 : 0;
  if (on && !s.own) s.own = s.makeOwn();
  if (!s.own) return;
  const ix = s.t!.index;
  SIDES.forEach((side, i) => {
    const mesh = s.own!.hands[i];
    mesh.visible = on;
    if (!on) return;
    const sd = side === 'L' ? -1 : 1;
    const wrist = ix[`jha${side}`];
    // A hand off the reins follows its own forearm; the stick turns in the grip
    const off = s.free[i];
    _q.copy(s.rot[wrist]);
    if (off > 0) _q.slerp(_q2.setFromUnitVectors(X_AXIS, _v.subVectors(s.pos[wrist], s.pos[ix[`jfa${side}`]]).normalize()), off);
    _q.multiply(_q2.setFromEuler(_e.set(0.62 * sd, 0, 0, 'XYZ')));
    // The rein leaves the fist where the rein bone is
    _v.subVectors(s.t!.bind[ix[`rn${side}`]], s.t!.bind[wrist]).applyQuaternion(s.rot[wrist]).add(s.pos[wrist]);
    _v.sub(_v2.copy(OWN_GRIP).applyQuaternion(_q)).lerp(s.pos[wrist], off * 0.7);
    mesh.matrix.compose(_v, _q, _one);
    mesh.matrixWorldNeedsUpdate = true;
  });
}

const _hand = new THREE.Vector3();
const _stick = new THREE.Vector3();
const _r = new THREE.Vector3();
const _r2 = new THREE.Vector3();
const _bits = [new THREE.Vector3(), new THREE.Vector3()] as const;

/** Mane, reins and stick as the rider sees them, driven by the pose just solved. */
function poseSaddleView(s: RigState, on: boolean, dt: number, time: number, phase: number, lateral: number) {
  if (on && !s.view) s.view = s.makeView();
  if (!s.view) return;
  s.view.group.visible = on;
  if (!on) return;
  const t = s.t!;
  const ix = t.index;
  const chain = [ix.chest, ix.neck1, ix.neck2, ix.neck3, ix.head];
  const from = [-9, 0.5, 0.76, 1.0, 1.165];
  const carried = (out: THREE.Vector3, bind: THREE.Vector3, bone: number) => {
    out.subVectors(bind, t.bind[bone]);
    const grown = s.shape[bone];
    if (grown) out.applyMatrix3(grown);
    return out.applyQuaternion(s.rot[bone]).add(s.pos[bone]);
  };
  SIDES.forEach((side, i) => carried(_bits[i], _r.set(1.559, 1.402, side === 'L' ? -0.082 : 0.082), ix.head));
  s.view.update({
    dt,
    time,
    phase,
    speedMs: s.speed / 3.6,
    drive: s.move * clamp(Math.max(s.sprint, s.urge), 0, 1) * (1 - s.rein),
    lateral,
    wet: s.u.uWet.value,
    grips: [s.pos[ix.rnL], s.pos[ix.rnR]],
    bits: _bits,
    free: s.free,
    stroke: s.whipT,
    stickHand: s.whipSide,
    follow: (out, bind, skin) => {
      if (skin) {
        out.set(0, 0, 0);
        skin.bone.forEach((bone, k) => skin.share[k] > 0 && out.addScaledVector(carried(_r, bind, bone), skin.share[k]));
        return out;
      }
      let i = chain.length - 1;
      while (i > 0 && bind.x < from[i]) i--;
      // The skin of the neck is shared between two neighbouring bones around every joint
      const next = Math.min(i + 1, chain.length - 1);
      const share = next === i ? 0 : smooth(from[next] - 0.1, from[next] + 0.02, bind.x);
      carried(_r, bind, chain[i]);
      return share > 0 ? out.copy(_r).lerp(carried(_r2, bind, chain[next]), share) : out.copy(_r);
    },
  });
}

/* --------------------------------------------------------------- builder */

const EMPTY = {} as ReturnType<typeof resolveEquippedGearItems>;

export function buildHorseRig(
  horse: HorseProfile,
  jockey: JockeyProfile,
  raceNumber: number,
  _maxAnisotropy = 4,
  equippedGear?: EquippedHorseGear,
  _options?: { isPlayer?: boolean; showNameplate?: boolean; mirrored?: boolean }
): HorseRig {
  const gear = resolveEquippedGearItems(equippedGear ?? horse.defaultGear) ?? EMPTY;
  const u = createRigUniforms();
  const materials: THREE.Material[] = [];
  const ownGeometries: THREE.BufferGeometry[] = [];
  const look = horse.look ?? NATURAL;
  /** Cut or plaited: the rider sees the same mane as everybody else, not loose locks. */
  const tied = !['loose', 'wavy', 'parted', 'short'].includes(look.mane);
  u.uManePaint.value = tied || look.mane === 'parted' || look.mane === 'short' ? 0 : 1;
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

  const hoofShade = { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) };
  const shadowMat = createContactMaterial(hoofShade);
  materials.push(shadowMat);
  const shadowGeo = new THREE.PlaneGeometry(4.2, 1.9);
  shadowGeo.rotateX(-Math.PI / 2);
  const contact = new THREE.Mesh(shadowGeo, shadowMat);
  contact.position.y = 0.025;
  contact.renderOrder = 1;
  root.add(contact);

  let seed = 0;
  for (let i = 0; i < horse.id.length; i++) seed = (seed * 31 + horse.id.charCodeAt(i)) % 1009;

  let own = 0;
  for (let i = 0; i < jockey.id.length; i++) own = (own * 31 + jockey.id.charCodeAt(i)) % 9973;
  const trait = (k: number) => ((own * k) % 97) / 96;

  const state: RigState = {
    t: null,
    shape: [],
    habit: { drive: 0.84 + 0.4 * trait(7), crouch: (trait(13) - 0.5) * 0.09, elbow: (trait(19) - 0.4) * 0.3, whip: trait(29) },
    leap: -1,
    hoofShade,
    sprayed: 0,
    stumble: 0,
    skeleton: null,
    rot: [],
    pos: [],
    pitch: new Float32Array(72),
    yaw: new Float32Array(72),
    u,
    meshes: { near: [] },
    lod: 0,
    near: false,
    init: false,
    lastT: 0,
    seed: (seed % 100) * 0.063,
    move: 0,
    walk: 0,
    way: WALKS[(seed * 7) % WALKS.length],
    speed: 0,
    sprint: 0,
    urge: 0,
    fatigue: 0,
    rein: 0,
    lean: 0.5,
    celebrate: 0,
    taunt: 0,
    tauntSide: 1,
    greet: 0,
    sinceHome: 0,
    free: [0, 0],
    loop: new THREE.Vector3(),
    loopV: new THREE.Vector3(),
    talk: 0,
    jtalk: 0,
    shock: 0,
    tongue: 0,
    goggles: 0,
    gape: 0,
    lookH: 0,
    lookJ: 0,
    stand: 0,
    roll: 0,
    duel: 0,
    sway: 0,
    swayV: 0,
    bodyY: 0,
    trunkY: 0,
    seatY: 0,
    seatV: 0,
    whipT: 1,
    whipSide: 1,
    swapT: 1,
    whipCount: -1,
    whipKick: 0,
    sticks: [0, 1].map(() => ({ uGrip: { value: new THREE.Vector3() }, uShaft: { value: new THREE.Vector3(-1, 0, 0) }, uFlex: { value: new THREE.Vector3() } })),
    stickAim: new THREE.Vector3(-1, 0, 0),
    flex: new THREE.Vector3(),
    flexV: new THREE.Vector3(),
    dirt: 0,
    attach: null,
    own: null,
    makeOwn: () => {
      const own = createGlovedHands(jockey.silkPrimary);
      bodyPivot.add(...own.hands);
      return own;
    },
    view: null,
    makeView: () => {
      const view = createSaddleView(state.t!.data.geometries.body0, maneColor(horse), jockey.silkPrimary, look.mane === 'short' ? 0.5 : 1);
      view.looseMane(!tied);
      bodyPivot.add(view.group);
      return view;
    },
  };
  // Carved while the race loads, not in the first look through the rider's eyes
  if (_options?.isPlayer) state.own = state.makeOwn();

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
    state.shape = t.bind.map(() => null);
    const length = 0.965 + 0.07 * ((seed * 13) % 89) / 88;
    for (const { bone, along: a, long, slim } of t.neck) {
      const d = long * length - slim;
      state.shape[bone] = new THREE.Matrix3().set(
        slim + d * a.x * a.x, d * a.x * a.y, d * a.x * a.z,
        d * a.y * a.x, slim + d * a.y * a.y, d * a.y * a.z,
        d * a.z * a.x, d * a.z * a.y, slim + d * a.z * a.z
      );
    }
    writeMatrices(state, false);

    const add = (what: string | THREE.BufferGeometry, mat: THREE.Material, cast: boolean, name = String(what)) => {
      if (!materials.includes(mat)) materials.push(mat);
      const geometry = typeof what === 'string' ? t.data.geometries[what] : what;
      const mesh = new THREE.SkinnedMesh(geometry, mat);
      mesh.name = name;
      mesh.bindMode = THREE.DetachedBindMode;
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.boundingSphere = geometry.boundingSphere!.clone();
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      bodyPivot.add(mesh);
      return mesh;
    };

    // Race cloths are black with a white number; only the player's own pad brings its colours
    const pad = _options?.isPlayer || horse.ownCloth ? gear.saddle_pad : undefined;
    const clothHex = pad?.primaryColor ?? '#0c0d10';
    const clothTrim = pad?.accentColor ?? '#f4f4f0';
    const bridleHex = gear.bridle?.primaryColor ?? '#17110d';
    state.meshes.body = add('body0', createCoatMaterial(horse, u), true);
    const jockeyMat = createJockeyMaterial(jockey, u);
    state.meshes.jockey = add('jockey0', jockeyMat, true);
    const leather = createLeatherMaterial(gear.bridle?.accentColor ?? jockey.silkSecondary, bridleHex, u, ['rnL', 'rnR', 'rmL', 'rmR', 'rb'].map((b) => t.index[b]));
    const near = state.meshes.near;
    near.push(add('leather', leather, false));
    const charm = gear.charm && { style: gear.charm.styleVariant as CharmStyle, primary: gear.charm.primaryColor, accent: gear.charm.accentColor };
    const turnout = turnOut(t.data.geometries, look, maneColor(horse), u, charm);
    near.push(add(turnout?.hair ?? t.data.geometries.hair, createHairMaterial(horse, tied ? { ...u, uOwn: { value: 0 } } : u), true, 'hair'));
    if (turnout?.solids) near.push(add(turnout.solids.geometry, turnout.solids.material, true, 'plaits'));
    if (turnout) ownGeometries.push(...[turnout.hair, turnout.solids?.geometry].filter((g) => g && g !== t.data.geometries.hair) as THREE.BufferGeometry[]);
    near.push(add('cloth', createClothMaterial(createNumberClothTexture(raceNumber, clothHex, clothTrim, _options?.mirrored), u), false));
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
    const wrapped = gear.leg_wraps || seed % 3 === 0;
    state.blur = new LegBlur(t.data.geometries.body1, skeleton, {
      ...(state.meshes.body.material as THREE.Material).userData.legs, wrap: wrapped ? new THREE.Color(gear.leg_wraps?.primaryColor ?? '#ecece6') : null,
    });
    bodyPivot.add(state.blur.mesh);
    for (const [i, side] of (['L', 'R'] as const).entries()) {
      const at = t.data.geometries[`whip${side}`].getAttribute('position');
      const stick = state.sticks[i];
      stick.uGrip.value.copy(t.bind[t.index[`jha${side}`]]);
      let far = 0;
      for (let v = 0; v < at.count; v++) {
        _v.fromBufferAttribute(at, v).sub(stick.uGrip.value);
        if (_v.length() > far) stick.uShaft.value.copy(_v).normalize();
        far = Math.max(far, _v.length());
      }
      const mat = makeFlexible(createLeatherMaterial(gear.bridle?.accentColor ?? jockey.silkSecondary, bridleHex, u), stick);
      state.meshes[`whip${side}`] = add(`whip${side}`, mat, true);
    }
    state.meshes.whipL!.visible = false;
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
      state.near = d < HANDS_METERS;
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
      state.blur?.dispose();
      state.own?.dispose();
      state.view?.dispose();
      materials.forEach((mat) => mat.dispose());
      shadowGeo.dispose();
      ownGeometries.forEach((g) => g.dispose());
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
  const blurFrom = s.lastT;
  const dt = s.init ? clamp(p.elapsedSec - s.lastT, 0, 0.1) : 1;
  s.lastT = p.elapsedSec;
  const time = p.elapsedSec;
  const k = (cur: number, to: number, rate: number) => (s.init ? damp(cur, to, rate, dt) : to);

  /* ---- smoothed drivers */
  const moving = p.animState !== 'gate_wait' && p.speedKmh > 1.5 ? 1 : 0;
  s.move = k(s.move, moving, 7);
  s.speed = k(s.speed, moving ? p.speedKmh : 0, 8);
  s.walk = k(s.walk, moving && (p.finished || p.animState === 'cooldown') ? 1 - smooth(8.5, 12, p.speedKmh) : 0, 4);
  const walk = s.walk * s.move;
  const sprinting = p.animState === 'sprint' || p.animState === 'finish_drive' || (p.sprintRemaining ?? 0) > 0;
  s.sprint = k(s.sprint, moving && sprinting ? 1 : 0, 5);
  s.urge = k(s.urge, moving ? clamp(p.urging ?? 0, 0, 1) : 0, 4);
  s.fatigue = k(s.fatigue, moving && (p.animState === 'fatigued' || (p.stamina ?? 100) < 22) ? 1 : 0, 2.5);
  s.rein = k(s.rein, p.isCheckingRein ? 1 : 0, 7);
  s.lean = k(s.lean, moving ? p.jockeyLean : 0.42, 5);
  s.celebrate = k(s.celebrate, clamp(p.jockeyCelebrate, 0, 1), 4);
  s.sinceHome = p.finished ? s.sinceHome + dt : 0;
  s.stand = k(s.stand, p.finished ? 1 : 0, 1.6);
  s.greet = k(s.greet, clamp(p.jockeyGreet ?? 0, -1, 1), 5);
  s.taunt = k(s.taunt, clamp(p.jockeyTaunt ?? 0, 0, 1), 8);
  if ((p.jockeyTaunt ?? 0) > 0.05) s.tauntSide = p.tauntSide === 'left' ? -1 : 1;
  s.talk = k(s.talk, clamp(p.horseTalk ?? 0, 0, 1), 8);
  s.jtalk = k(s.jtalk, clamp(p.jockeyTalk ?? 0, 0, 1), 10);
  s.shock = k(s.shock, clamp(p.jockeySurprise ?? 0, 0, 1), 7);
  s.goggles = k(s.goggles, p.gogglesUp || (p.finished && s.sinceHome > 2.6) ? 1 : 0, 5);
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
    s.whipT = Math.min(1, s.whipT + dt / WHIP_SEC);
    if (before < CONTACT && s.whipT >= CONTACT) s.whipKick = 1;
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
  s.u.uSweat.value = clamp((88 - (p.stamina ?? 100)) / 70, 0, 1) * (p.finished ? lerp(0.5, 1, p.spent ?? 0.5) : 0.9);
  s.u.uWet.value = p.wetnessLevel ?? (p.isWet ? 1 : 0);
  if (moving) s.dirt = Math.min(1, s.dirt + (dt * (0.35 + s.u.uWet.value + 3.2 * (p.sprayed ?? 0))) / 45);
  s.sprayed = k(s.sprayed, moving ? (p.sprayed ?? 0) : 0, 3);
  s.u.uDirt.value = s.dirt;
  // Out as the forehand lands, in as it leaves the ground; after the race the flanks pump on their own
  s.u.uBreath.value = p.finished ? Math.sin(time * lerp(6.4, 9.2, p.spent ?? 0) + s.seed) * lerp(0.5, 1, p.spent ?? 0) : Math.sin(TAU * (p.stridePhase - 0.3)) * s.move;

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
    let a = c.isLeg ? c.mean * lerp(0.75, 1, reach) + (raw - c.mean) * reach : raw * torsoAmp;
    // A rider sways with the trunk under them, so from the saddle only a part of its rocking is seen
    if (p.ownEyes && !c.isLeg) a *= 0.25;
    // The neck works like a pendulum with every stride, more so the harder it goes
    else if (c.bone >= ix.neck1 && c.bone <= ix.neck3) a *= 1.2 + 0.18 * s.sprint;
    pitch[c.bone] += a * s.move;
  }
  if (walk > 0.01) {
    const legs = walkLegs(p.stridePhase);
    const to = (name: string, a: number) => (pitch[ix[name]] = lerp(pitch[ix[name]], a, walk));
    for (let i = 0; i < t.horseBoneCount; i++) if (i < ix.scapL || i >= ix.hjaw) pitch[i] *= 1 - walk;
    for (const [i, side] of SIDES.entries()) {
      const f = legs.fore[i];
      const h = legs.hind[i];
      to(`scap${side}`, f.upper * 0.22);
      to(`hum${side}`, f.upper);
      to(`rad${side}`, f.middle);
      to(`fcan${side}`, f.cannon);
      to(`fpas${side}`, f.pastern);
      to(`fhoof${side}`, f.hoof);
      to(`fem${side}`, h.upper);
      to(`tib${side}`, h.middle);
      to(`hcan${side}`, h.cannon);
      to(`hpas${side}`, h.pastern);
      to(`hhoof${side}`, h.hoof);
    }
    // The head goes down with every forefoot that lands, the quarters swing from side to side
    const nods = Math.sin(TAU * (p.stridePhase * 2 + 0.3));
    const toss = s.way === 'shake' ? burst(time * 0.21 + s.seed, 0.3) : 0;
    const w = walk * (1 - s.stand);
    const nod = (s.way === 'nod' ? 0.11 : 0.035) * walk;
    const neck = (s.way === 'arched' ? 0.27 : s.way === 'low' ? -0.36 : s.way === 'look' ? 0.12 : 0.04) * w;
    pitch[ix.body] += 0.008 * nods * walk;
    pitch[ix.neck1] += nod * 0.6 * nods + neck;
    pitch[ix.neck2] += nod * nods + neck * (s.way === 'arched' ? 0.7 : 1.1);
    pitch[ix.neck3] += nod * nods + neck * (s.way === 'arched' ? -0.25 : 1.1);
    pitch[ix.head] += nod * 0.8 * nods + (s.way === 'arched' ? -0.42 : s.way === 'low' ? -0.12 : -0.05) * w + toss * w * 0.3 * Math.sin(time * 16);
    for (const [name, a] of [['neck2', 0.05], ['neck3', 0.12], ['head', 0.24]] as const) yaw[ix[name]] = a * toss * w * Math.sin(time * 14);
  }
  // Racing outline: neck lowers and stretches as effort rises; checked rein lifts the head
  let stretch = s.move * (1 - walk) * (0.10 + 0.16 * s.sprint + 0.10 * s.duel + 0.10 * s.whipKick + 0.08 * s.fatigue - 0.26 * s.rein - (p.carriage ?? 0));
  // Between a rider's own hands the neck stays in the picture, whatever the effort
  if (p.ownEyes) stretch = s.move * (0.24 + 0.05 * s.sprint - 0.05 * s.rein);
  pitch[ix.neck1] -= stretch * 0.75;
  pitch[ix.neck2] -= stretch;
  pitch[ix.neck3] -= stretch * 0.9;
  // Pulling up: a spent horse hangs its neck and heaves, a fresh one carries its head high and tosses it
  const spent = p.spent ?? 0;
  const worn = s.stand * smooth(0.35, 0.95, spent);
  const proud = s.stand * (1 - smooth(0.1, 0.45, spent)) * (1 - smooth(9, 14, s.sinceHome) * 0.6);
  const heave = Math.sin(time * lerp(6.4, 9.2, spent) + s.seed) * s.stand * (0.012 + 0.04 * worn);
  // From here on every horse is itself
  const own = smooth(1.6, 3.4, s.sinceHome) * s.stand;
  const manner = p.horseManner;
  const shiver = manner === 'shake' ? own * burst(time * 0.23 + s.seed, 0.24) : 0;
  const toss = manner === 'toss' ? own * burst(time * 0.3 + s.seed, 0.45) * Math.max(0, Math.sin(time * 8.2)) : 0;
  const prance = manner === 'prance' ? own : 0;
  const reachDown = manner === 'stretch' ? own * smooth(0.15, 0.4, (time * 0.11 + s.seed) % 1) * (1 - smooth(0.8, 0.95, (time * 0.11 + s.seed) % 1)) : 0;
  const gaze = manner === 'gaze' ? own : 0;
  const hang = manner === 'hang' ? own * 0.6 : 0;
  // A blown horse lets the neck sink from the withers and hangs its face from the poll: the nose drops, it is never poked out in front
  const nod = s.stand * (0.35 + 0.65 * worn) * 0.05 * Math.sin(time * 1.25 + s.seed * 2);
  pitch[ix.neck1] += proud * 0.12 - worn * 0.2 + heave;
  pitch[ix.neck2] += proud * 0.1 - worn * 0.29 + heave * 0.6 + nod;
  pitch[ix.neck3] += proud * (0.05 + 0.13 * Math.max(0, Math.sin(time * 2.3 + s.seed * 4)) ** 3) - worn * 0.4 + nod;
  pitch[ix.head] += -worn * 0.34 - heave * 0.9 + nod * 1.4;
  pitch[ix.neck1] += toss * 0.16 + prance * 0.16 + gaze * 0.14 - reachDown * 0.2 - hang * 0.12;
  pitch[ix.neck2] += toss * 0.24 + prance * 0.15 + gaze * 0.12 - reachDown * 0.26 - hang * 0.12 - shiver * 0.12;
  pitch[ix.neck3] += toss * 0.3 + prance * 0.02 - reachDown * 0.34 - hang * 0.18 - shiver * 0.12;
  // A prancing horse arches its neck and tucks its chin; one that asks for rein pokes its nose out
  pitch[ix.head] += toss * 0.55 - prance * 0.22 - reachDown * 0.26 - hang * 0.16;
  // Catching itself: the head goes down with the forehand and is thrown up again
  s.stumble = k(s.stumble, clamp(p.stumble ?? 0, 0, 1), 9);
  const slip = Math.sin(clamp(s.stumble, 0, 1) * Math.PI);
  pitch[ix.neck1] -= s.stumble * 0.3 - slip * 0.1;
  pitch[ix.neck2] -= s.stumble * 0.34;
  pitch[ix.neck3] -= s.stumble * 0.2;
  pitch[ix.head] += s.move * ((0.16 * s.sprint + 0.10 * s.duel) * (p.ownEyes ? 0.3 : 1) + 0.06) - s.rein * 0.24 * s.move;
  if (s.talk > 0.01) {
    pitch[ix.head] += s.talk * 0.13 * Math.sin(time * 17 + s.seed);
    pitch[ix.neck3] += s.talk * 0.06 * Math.sin(time * 8.5);
  }
  // A horse turns its face a little out of the sand
  pitch[ix.head] += s.sprayed * 0.1 * Math.sin(time * 5.1 + s.seed);
  const waiting = p.animState === 'gate_wait' ? 1 : 0;
  // In the stalls nobody stands still: a toss of the head, a look at the neighbour, a shift from foot to foot
  const fret = waiting * burst(time * 0.27 + s.seed * 1.9, 0.3);
  pitch[ix.neck2] += fret * 0.2 * Math.abs(Math.sin(time * 5.3 + s.seed));
  pitch[ix.neck3] += fret * 0.26 * Math.abs(Math.sin(time * 5.3 + s.seed));
  pitch[ix.head] += fret * 0.4 * Math.sin(time * 5.3 + s.seed + 0.6);
  const look = s.lookH + (1 - s.move) * 0.22 * Math.sin(time * 0.55 + s.seed * 3) + gaze * 0.62 * Math.sin(time * 0.5 + s.seed * 2) + shiver * 0.5 * Math.sin(time * 27);
  if (p.ownEyes) {
    // Neck up in the bridle, so the ears stand in the picture the way a rider sees them
    pitch[ix.neck1] += 0.11 * s.move;
    pitch[ix.neck2] += 0.08 * s.move;
    pitch[ix.neck3] += 0.02 * s.move;
    pitch[ix.head] -= 0.05 * s.move;
  }
  const about = look + (s.way === 'look' ? 0.4 * Math.sin(time * 0.8 + s.seed * 3) : 0) * walk * (1 - s.stand);
  yaw[ix.neck1] = about * 0.22;
  yaw[ix.neck2] += about * 0.5;
  yaw[ix.neck3] += about * 0.78;
  yaw[ix.head] += about;
  // Ears flick at rest, pin back at full effort or when arguing
  const pin = -0.25 * (gaze + prance) + clamp(s.sprint * 0.5 + s.duel * 0.4 + s.talk * 0.4 + s.whipKick * 0.3, 0, 1);
  const flick = Math.max(0, Math.sin(time * 2.1 + s.seed * 5)) ** 12 * 0.5;
  for (const side of SIDES) {
    const e = ix[`ear${side}`];
    pitch[e] = pitch[ix.head] + pin * 0.85 + flick * (side === 'L' ? 1 : 0.3);
    yaw[e] = yaw[ix.head];
  }
  // Mouth: chews the words while talking, breathes through it when spent, and the tongue lolls to one side
  const horseTired = Math.max(s.fatigue * 0.8, s.stand * lerp(0.05, 1, spent) * (1 - smooth(lerp(5, 14, spent), lerp(9, 20, spent), s.sinceHome)));
  s.tongue = k(s.tongue, Math.max(clamp(p.horseTongue ?? 0, 0, 1), horseTired), 6);
  // Before the photographer it keeps its mouth shut
  const tongue = p.composed ? 0 : s.tongue;
  const chew = s.talk * (0.10 + 0.13 * Math.sin(time * 15 + s.seed) + 0.07 * Math.sin(time * 23.7));
  s.gape = Math.max(0, chew, tongue * (0.20 + 0.03 * Math.sin(time * 5)), (p.composed ? 0 : horseTired) * (0.09 + 0.03 * Math.sin(time * 6)), s.rein * s.move * 0.08);
  const jaw = ix.hjaw;
  const loll = (s.seed * 10) % 2 < 1 ? -1 : 1;
  const flap = tongue * (0.10 * Math.sin(time * 9.5 + s.seed) + 0.12 * s.move * Math.sin(TAU * p.stridePhase));
  pitch[jaw] = pitch[ix.head] - s.gape;
  yaw[jaw] = yaw[ix.head] + s.talk * 0.05 * Math.sin(time * 11);
  pitch[ix.tng1] = pitch[jaw] + tongue * 0.06;
  yaw[ix.tng1] = yaw[jaw] + loll * tongue * 0.16;
  pitch[ix.tng2] = pitch[jaw] - tongue * 0.62 + flap;
  yaw[ix.tng2] = yaw[jaw] + loll * tongue * 0.42;
  pitch[ix.tng3] = pitch[jaw] - tongue * 1.25 + flap * 1.8;
  yaw[ix.tng3] = yaw[jaw] + loll * tongue * 0.62;
  // Tail streams with speed and lags lateral motion
  s.swayV += (-lateral * 0.22 - s.sway) * 42 * dt - s.swayV * 6 * dt;
  s.sway = clamp(s.sway + s.swayV * dt, -0.8, 0.8);
  const stream = clamp(s.speed / 60, 0, 1);
  for (let i = 1; i <= 4; i++) {
    const b = ix[`tail${i}`];
    const wave = Math.sin(TAU * p.stridePhase - i * 0.85) * 0.10 * i * 0.6 * stream;
    const idle = Math.sin(time * 1.1 + s.seed - i * 0.5) * 0.05 * i * (1 - stream);
    pitch[b] = -stream * (0.42 + 0.17 * i) + wave + pitch[ix.pelvis] * 0.4 - prance * 0.5 + shiver * 0.12 * Math.sin(time * 20 + i);
    // A swish of the tail answers the stick
    pitch[b] -= 0.1 * i * s.whipKick * Math.sin(s.whipKick * 9);
    yaw[b] = s.whipKick * 0.16 * i * Math.sin(s.whipKick * 11) + s.sway * (0.4 + 0.25 * i) + idle * 2 + Math.sin(time * 3.1 + i) * 0.03 * i * stream;
  }

  const setRot = (i: number) => {
    s.rot[i].setFromAxisAngle(Z_AXIS, pitch[i]);
    if (yaw[i] !== 0) {
      _q.setFromAxisAngle(_v.set(0, -1, 0), yaw[i]);
      s.rot[i].premultiply(_q);
    }
  };
  const body = ix.body;
  const airborne = lerp(0.35, 1, smooth(14, 50, s.speed)) * s.move * (1 - walk);
  s.pos[body].copy(t.bind[body]);
  s.pos[body].x += sampleKeys(g.x, frame) * airborne;
  s.pos[body].y += sampleKeys(g.y, frame) * airborne;
  for (let i = 0; i < t.horseBoneCount; i++) {
    setRot(i);
    if (t.parent[i] >= 0) placeChild(s, i);
    if (i === ix.tng1) s.pos[i].add(_v.set(0.088, -0.034, 0).multiplyScalar(tongue).applyQuaternion(s.rot[jaw]));
  }
  // Ground contact: lowest hoof follows the measured clearance curve, never sinks into the track
  const floorOf = (h: Template['hoofs'][number]) => {
    let y = 9;
    for (const pt of [h.tip, h.heel]) {
      _v.subVectors(pt, t.bind[h.bone]).applyQuaternion(s.rot[h.bone]);
      y = Math.min(y, _v.y + s.pos[h.bone].y);
    }
    return y;
  };
  let lowest = 9;
  for (const h of t.hoofs) lowest = Math.min(lowest, floorOf(h));
  const clear = Math.max(0, sampleKeys(g.clear, frame)) * airborne;
  // A leg that takes the weight sinks in the fetlock and sets its hoof flat; the free ones fold up
  const landed = 1 - smooth(0.02, 0.12, clear);
  const planted = lowest;
  lowest = 9;
  for (const h of t.hoofs) {
    const load = landed * (1 - smooth(0.015, 0.075, floorOf(h) - planted)) * (0.35 + 0.65 * s.move) * (1 - walk);
    const pastern = t.parent[h.bone];
    if (load > 0.01) {
      pitch[pastern] += 0.36 * load * s.move;
      pitch[h.bone] = lerp(pitch[h.bone], Math.min(pitch[h.bone], 0) * 0.5, load);
      setRot(pastern);
      setRot(h.bone);
      placeChild(s, h.bone);
    }
    lowest = Math.min(lowest, floorOf(h));
  }
  const lift = clear - lowest;
  s.bodyY = s.init ? damp(s.bodyY, lift, lift > s.bodyY ? 60 : 22, dt) : lift;
  if (s.bodyY < -lowest) s.bodyY = -lowest;
  // The rider's seat rides out most of the rise and fall: seen from the saddle the neck stays in its place in the picture
  const trunk = s.pos[body].y + s.bodyY;
  s.trunkY = s.init ? damp(s.trunkY, trunk, 1.6, dt) : trunk;
  if (p.ownEyes) s.bodyY = lerp(s.trunkY, trunk, lerp(1, 0.12, s.move)) - s.pos[body].y;
  for (let i = 0; i < t.horseBoneCount; i++) s.pos[i].y += s.bodyY;
  t.hoofs.forEach((h, i) => {
    _v.addVectors(h.tip, h.heel).multiplyScalar(0.5).sub(t.bind[h.bone]).applyQuaternion(s.rot[h.bone]).add(s.pos[h.bone]);
    s.hoofShade.value[i].set(_v.x, _v.z, 1 - smooth(0, 0.3, _v.y));
  });

  /* ================= JOCKEY ================= */
  const cel = s.celebrate;
  const drive = s.move * clamp(0.3 + Math.max(0.8 * s.sprint, 0.85 * s.urge) + 0.3 * s.duel - 0.5 * s.rein, 0, 1.35) * (1 - cel) * (1 - s.stand) * s.habit.drive;
  // A quick shove as the neck reaches out, a slower gather as it comes back
  const swing = TAU * (p.stridePhase + 0.12);
  const beat = Math.sin(swing + 0.45 * Math.cos(swing));
  const stand = s.stand;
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
  s.seatY = clamp(s.seatY, saddleDy - 0.055, saddleDy + 0.13);

  const jp = ix.jpel;
  const greet = Math.abs(s.greet);
  const greetSide = s.greet < 0 ? -1 : 1;
  const upright = clamp(0.52 - 0.26 * s.move * (1 - s.rein) - s.lean + s.habit.crouch * s.move, -0.42, 0.5) * (1 - cel) * (1 - stand);
  s.pos[jp].copy(t.bind[jp]);
  s.pos[jp].y += s.seatY + 0.03 * cel + upright * 0.05 - s.sprint * 0.02 - 0.018 * drive * beat - s.rein * 0.03 * (1 - stand) + stand * 0.045 - walk * (1 - stand) * 0.05;
  s.pos[jp].x += saddleDx * 0.6 - s.rein * 0.05 * (1 - stand) - upright * 0.03 + 0.042 * drive * beat - cel * 0.02 + stand * 0.03;
  s.pos[jp].z = 0.03 * s.greet;
  const horsePitch = pitch[ix.chest];
  // Nobody sits like a statue: the back gives with the stride and the chest heaves after the race
  const breath = s.stand * 0.022 * Math.sin(time * 5.2 + s.seed);
  const rider = p.riderManner;
  const act = s.stand * (1 - cel) * (1 - greet) * smooth(2, 2.9, s.sinceHome) * (1 - smooth(7.6, 9, s.sinceHome));
  const hug = rider === 'hug' ? cel : 0;
  const slump = rider === 'slump' ? act : 0;
  const doubt = rider === 'shakehead' ? act : 0;
  const back = rider === 'lookback' ? act * Math.sin(Math.PI * clamp((s.sinceHome - 2) / 4, 0, 1)) * (s.seed % 2 < 1 ? 1 : -1) : 0;
  const torso =
    upright + horsePitch * 0.25 + cel * 0.34 - hug * 1.3 - slump * 0.3 + 0.12 * drive * beat + s.rein * 0.2 * (1 - stand) - 0.08 * s.sprint * (1 - cel) + stand * 0.5 + breath - greet * 0.06;
  // The shoulders open with the arm and close through the stroke
  const twist = s.whipT < 1 ? s.whipSide * (0.5 * smooth(0.04, 0.28, s.whipT) * (1 - smooth(0.36, CONTACT + 0.02, s.whipT)) - 0.16 * smooth(0.4, 0.52, s.whipT) * (1 - smooth(0.6, 0.95, s.whipT))) : 0;
  const tauntTwist = s.taunt * s.tauntSide * 0.32 + glance * 0.3 + s.greet * 0.34 + back * 0.5;
  const setJ = (name: string, pz: number, yw: number, rx = 0) => {
    const i = ix[name];
    _e.set(rx, -yw, pz, 'YXZ');
    s.rot[i].setFromEuler(_e);
    if (i !== jp) placeChild(s, i);
  };
  const leanOver = s.greet * 0.16 - s.roll * 0.2;
  setJ('jpel', torso * 0.55, twist * 0.15, leanOver * 0.3);
  setJ('jsp', torso * 0.85, (twist + tauntTwist) * 0.4, leanOver * 0.7);
  setJ('jch', torso, (twist + tauntTwist) * 0.85, leanOver);
  // Beaten riders drop their eyes for a moment before they look up again
  const downcast = s.stand * (1 - cel) * (1 - greet) * smooth(0.8, 1.8, s.sinceHome) * (1 - smooth(3.4, 4.8, s.sinceHome)) * 0.3 + slump * 0.42 + doubt * 0.16;
  const headYaw = s.lookJ + s.taunt * s.tauntSide * 0.85 + glance * 1.05 + s.greet * 0.75 + back * 1.1 + doubt * 0.4 * Math.sin(time * 6.2) + (rider === 'wings' ? cel * 0.5 * Math.sin(time * 1.9) : 0) + hug * 0.55;
  setJ('jnk', torso * 0.7 + 0.02 - downcast * 0.4, headYaw * 0.45);
  setJ(
    'jhd',
    torso * 0.25 - 0.06 * drive * beat - 0.05 - s.sprayed * 0.2 + stand * 0.1 - downcast - Math.abs(glance) * 0.18 + s.taunt * 0.05 * Math.sin(time * 13) + cel * (rider === 'sky' ? 0.52 : 0.12) + hug * 0.7,
    headYaw,
    s.taunt * 0.12 * Math.sin(time * 9) + s.greet * 0.08
  );

  // Goggles go up on the helmet once there is nothing left to see but the winner's enclosure
  const gog = ix.jgog;
  s.rot[gog].copy(s.rot[ix.jhd]).multiply(_q.setFromAxisAngle(Z_AXIS, s.goggles * 0.42));
  placeChild(s, gog);
  s.pos[gog].add(_v.set(0.055 * Math.sin(Math.PI * s.goggles) + 0.004 * s.goggles, 0.084 * s.goggles, 0).applyQuaternion(s.rot[ix.jhd]));

  // The face
  const face = s.u.uFace.value;
  const strike = s.whipT < 1 ? smooth(0.1, 0.4, s.whipT) * (1 - smooth(0.65, 1, s.whipT)) : 0;
  const words = s.jtalk * (0.30 + 0.28 * Math.sin(time * 14 + s.seed) + 0.18 * Math.sin(time * 22.3));
  const cheer = cel * (0.45 + 0.35 * Math.sin(time * 6.5));
  const blinkAt = (time * 0.31 + s.seed * 3) % 1;
  face[0] = clamp(Math.max(cel, s.taunt * 0.85, greet * 0.9) - s.shock * 0.5, 0, 1);
  face[1] = clamp(Math.max(words, cheer, strike * 0.55, s.shock * 0.75, s.stand * (1 - cel) * 0.16 * (1 + Math.sin(time * 5.2))), 0, 1);
  face[2] = clamp(Math.max(s.move * (0.25 + 0.55 * s.sprint + 0.35 * s.duel) * (1 - stand), strike, downcast * 2.4) * (1 - face[0]) - s.shock * 0.4, 0, 1);
  face[3] = Math.max(0, 1 - Math.abs(blinkAt - 0.5) * 34);
  face[4] = clamp(Math.max(s.shock, cel * 0.6, s.taunt * 0.4), 0, 1);

  // Legs: the ball of the foot stays in the iron, the heel gives with every landing
  for (const side of SIDES) {
    const sd = side === 'L' ? -1 : 1;
    const th = ix[`jth${side}`];
    const ft = ix[`jft${side}`];
    placeChild(s, th);
    _target.subVectors(t.bind[ft], t.bind[ix.chest]).applyQuaternion(s.rot[ix.chest]).add(s.pos[ix.chest]);
    const give = clamp((saddleDy - s.seatY) * 0.5, -0.03, 0.03) * s.move;
    _target.y += give;
    _target.x -= 0.018 * drive * beat;
    // The boot hangs beside the barrel, not in it
    _target.z += 0.062 * sd;
    _pole.set(0.9, 0.35, (0.34 + 0.05 * drive * beat) * sd);
    solveLimb(s, th, ix[`jsh${side}`], ft, _target, _pole.clone());
    s.rot[ft].setFromAxisAngle(Z_AXIS, horsePitch * 0.5 + 0.04 - give * 6 + 0.05 * drive * beat);
  }

  // Arms: both fists carry the reins low over the crest and go with the head on every stride
  const neck = ix.neck1;
  for (const side of SIDES) {
    const sd = side === 'L' ? -1 : 1;
    const at = side === 'L' ? 0 : 1;
    const ua = ix[`jua${side}`];
    const hd = ix[`jha${side}`];
    placeChild(s, ua);
    _target.subVectors(t.bind[hd], t.bind[neck]).applyQuaternion(s.rot[neck]).add(s.pos[neck]);
    _target.x += -0.075 + 0.14 * drive * beat + 0.022 * s.move * Math.sin(swing) + 0.045 * s.sprint * (1 - stand) - s.rein * 0.14 * (1 - stand) - stand * 0.13;
    _target.y += 0.062 + 0.012 * drive * beat + s.rein * 0.05 * (1 - stand) + upright * 0.03 + stand * 0.05;
    if (s.swapT < 1) _target.z -= sd * 0.06 * Math.sin(Math.PI * s.swapT);
    // Hands close together and well up the neck: a short rein
    _target.x += 0.05 * (1 - stand);
    _target.y += 0.02 * (1 - stand);
    _target.z = lerp(_target.z * 1.12, _target.z + 0.022 * sd, stand);
    if (p.ownEyes) {
      // Hands either side of the crest, giving and taking with the neck; one closes up when the horse is steered
      s.pos[ua].set(0.27 + 0.03 * drive * beat, 1.76 + s.bodyY * 0.4, 0.31 * sd);
      const take = clamp(lateral * sd, -1, 1);
      _target.set(
        // Riding a finish the hands punch up the neck with every stride; on a hold they come back to the chest
        0.83 + 0.03 * s.move * Math.sin(swing) + 0.07 * drive * beat + 0.03 * s.sprint - 0.11 * s.rein - 0.035 * take,
        1.808 + 0.018 * s.move * Math.sin(swing + 1.1 + 0.25 * sd) + 0.03 * drive * Math.sin(swing + 1.6) + 0.035 * s.rein,
        (0.165 + 0.03 * s.rein + 0.02 * Math.max(0, take)) * sd
      );
    }
    let handZ = 0;
    let handX = 0;
    let high = 0;
    let free = 0;
    const active = s.whipT < 1 && s.whipSide === sd;
    if (active) {
      const w = s.whipT;
      free = smooth(0, 0.12, w) * (1 - smooth(0.7, 1, w));
      strokeAt(w, sd, s.habit.whip, _hand, _stick);
      _target.lerp(_hand.add(_v2.set(s.pos[jp].x, s.pos[jp].y, 0)), free);
      high = smooth(0.08, 0.28, w) * (1 - smooth(0.38, 0.6, w));
    } else if (s.taunt > 0.02 && s.tauntSide === sd) {
      const wag = Math.sin(time * 12) * 0.05;
      _v2.set(s.pos[ix.jch].x + 0.10, s.pos[ix.jch].y + 0.10 + wag, 0.60 * sd);
      _target.lerp(_v2, s.taunt);
      handZ = 0.5 * s.taunt + wag * 4;
      free = s.taunt;
    } else if (greet > 0.02 && greetSide === sd) {
      // Hand out to the rider alongside: a clasp and a shake
      const shake = 0.035 * Math.sin(time * 14) * smooth(0.7, 1, greet);
      _v2.set(s.pos[ix.jch].x + 0.18, s.pos[ix.jch].y - 0.10 + shake, 0.74 * sd);
      _target.lerp(_v2, greet);
      free = greet;
    } else if (cel > 0.02 && rider === 'wings') {
      // Both arms spread like wings, rocking with the canter
      _v2.set(s.pos[ix.jch].x + 0.02, s.pos[ix.jch].y + 0.1 + 0.07 * Math.sin(time * 2.6 + (sd > 0 ? 0 : 0.5)), 0.66 * sd);
      _target.lerp(_v2, smooth(0.1, 0.8, cel));
      handX = sd * 0.5 * cel;
      free = smooth(0.05, 0.4, cel);
    } else if (hug > 0.02) {
      // Down over the neck, both arms round it
      _v2.set(0.44, 0.17, 0.2 * sd).applyQuaternion(s.rot[neck]).add(s.pos[neck]);
      _target.lerp(_v2, smooth(0.1, 0.8, hug));
      free = smooth(0.05, 0.4, hug);
    } else if (cel > 0.02 && sd === s.whipSide && rider === 'sky') {
      // One finger to the sky and the eyes after it
      _v2.set(s.pos[ix.jch].x + 0.1, s.pos[ix.jch].y + 0.56, 0.17 * sd);
      _target.lerp(_v2, smooth(0.15, 0.8, cel));
      handZ = 1.35 * cel;
      free = smooth(0.05, 0.4, cel);
    } else if (cel > 0.02 && sd === s.whipSide && rider === 'twirl') {
      // The whip goes round over the head like a lasso
      const round = time * 11;
      _v2.set(s.pos[ix.jch].x + 0.1 + 0.07 * Math.cos(round), s.pos[ix.jch].y + 0.42, (0.24 + 0.07 * Math.sin(round)) * sd);
      _target.lerp(_v2, smooth(0.15, 0.8, cel));
      handZ = (0.9 + 0.55 * Math.cos(round)) * cel;
      handX = 0.75 * Math.sin(round) * cel;
      free = smooth(0.05, 0.4, cel);
    } else if (rider === 'wave' && act > 0.02 && sd === -s.whipSide) {
      _v2.set(s.pos[ix.jch].x + 0.12, s.pos[ix.jch].y + 0.34, (0.42 + 0.09 * Math.sin(time * 7.5)) * sd);
      _target.lerp(_v2, act);
      handZ = 1.1 * act;
      free = act;
    } else if (cel > 0.02 && sd === s.whipSide) {
      // Fist driven up two or three times, then held high
      const pump = 0.5 + 0.5 * Math.cos(s.sinceHome * 9.5);
      const high = 1 - 0.55 * pump * (1 - smooth(1.6, 2.2, s.sinceHome));
      _v2.set(s.pos[ix.jch].x + 0.16, s.pos[ix.jch].y + 0.16 + 0.36 * high, 0.30 * sd);
      _target.lerp(_v2, smooth(0.15, 0.7, cel));
      handZ = 1.0 * cel;
      free = smooth(0.05, 0.4, cel);
    } else if (stand > 0.3 && sd === -s.whipSide) {
      // Well done: a few pats on the neck on the way to pulling up
      const pat = (rider === 'slump' || rider === 'shakehead' ? 0 : 1) * smooth(0.3, 0.9, stand) * (1 - cel) * (1 - greet) * smooth(4.2, 4.8, s.sinceHome) * smooth(0.45, 0.55, (s.sinceHome * 0.16 + s.seed * 0.4) % 1) * (1 - smooth(0.92, 1, (s.sinceHome * 0.16 + s.seed * 0.4) % 1));
      _v2.copy(s.pos[neck]).add(_v.set(0.22, 0.10 + 0.035 * Math.sin(time * 14), 0.15 * sd));
      _target.lerp(_v2, pat);
      free = pat;
    }
    s.free[at] = free;
    const spread = s.taunt + greet + cel;
    solveLimb(s, ua, ix[`jfa${side}`], hd, _target, _pole.set(-0.42 - 0.5 * high, -0.72 + 0.75 * high, (0.46 + 0.4 * high + s.habit.elbow * (1 - free) * s.move + 0.3 * free * Math.min(1, spread)) * sd).clone());
    // The fist lines up with the rein, not with the forearm
    _q.setFromAxisAngle(Z_AXIS, clamp(pitch[neck] * 0.7 + 0.05 * drive * beat - stand * 0.12, -0.5, 0.5));
    s.rot[hd].copy(s.rot[ix[`jfa${side}`]]).slerp(_q, 0.72 * (1 - free));
    if (handZ !== 0 || handX !== 0) {
      _q2.setFromEuler(_e.set(handX, 0, handZ, 'XYZ'));
      s.rot[hd].slerp(_q2, 0.75);
    }
    if (active) {
      // The wrist turns the stick, whatever the forearm does
      const stick = s.sticks[at];
      s.rot[hd].slerp(_q2.setFromUnitVectors(stick.uShaft.value, _stick), free);
      // A light shaft lags behind a quick hand, whips past it when the hand stops, and quivers out
      const now = _stick.copy(stick.uShaft.value).applyQuaternion(s.rot[hd]);
      const h = clamp(dt, 0.001, 0.034);
      if (dt > 0) s.flexV.addScaledVector(_v2.subVectors(now, s.stickAim), -9 * free);
      s.stickAim.copy(now);
      for (let n = 0; n < 4; n++) {
        s.flexV.addScaledVector(s.flex, (-2600 * h) / 4).multiplyScalar(Math.exp((-22 * h) / 4));
        s.flex.addScaledVector(s.flexV, h / 4);
      }
      s.flex.clampLength(0, 0.17);
      stick.uFlex.value.copy(s.flex).applyQuaternion(_q2.copy(s.rot[hd]).invert());
    } else if (s.whipSide === sd) {
      s.stickAim.copy(s.sticks[at].uShaft.value).applyQuaternion(s.rot[hd]);
      s.flex.multiplyScalar(0.8);
      s.flexV.set(0, 0, 0);
      s.sticks[at].uFlex.value.copy(s.flex);
    }
  }
  poseReins(s, dt);
  s.u.uOwn.value = p.ownEyes ? 1 : 0;
  poseOwnHands(s, !!p.ownEyes || s.near);

  poseSaddleView(s, !!p.ownEyes, dt, time, p.stridePhase, lateral);

  if (s.meshes.whipL && s.meshes.whipR) {
    s.meshes.whipL.visible = s.whipSide < 0 && s.lod < 2 && !p.ownEyes;
    s.meshes.whipR.visible = s.whipSide > 0 && s.lod < 2 && !p.ownEyes;
  }

  // Bank the whole pair around the ground contact line
  // The gates open: weight on the quarters, the forehand comes up and the first bound throws the pair out
  if (p.animState === 'gate_wait') s.leap = 0;
  else if (s.leap >= 0) s.leap = s.leap > 1.4 || p.animState !== 'gate_break' ? -1 : s.leap + dt;
  const since = s.leap - 0.05 - 0.12 * ((s.seed * 7) % 1);
  const rear = s.leap < 0 ? 0 : (0.1 + 0.1 * ((s.seed * 11) % 1)) * smooth(0, 0.16, since) * (1 - smooth(0.24, 0.62, since)) - 0.06 * smooth(0.4, 0.62, since) * (1 - smooth(0.7, 1, since));
  const tip = p.ownEyes ? rear * 0.4 : rear - 0.13 * slip;
  const pivot = rig.bodyPivot;
  pivot.rotation.set(
    s.roll + shiver * 0.03 * Math.sin(time * 27) + waiting * 0.012 * Math.sin(time * 1.7 + s.seed * 4),
    prance * 0.2 * Math.sin(time * 0.8 + s.seed) + fret * 0.03 * Math.sin(time * 3.1),
    tip
  );
  pivot.position.set(fret * 0.05 * Math.sin(time * 4.4), Math.max(tip * 0.6, -tip * 0.35) + prance * 0.035 * Math.abs(Math.sin(TAU * p.stridePhase)), 0);
  rig.noseAnchor.position
    .set(1.66, 1.445, 0)
    .sub(t.bind[ix.head])
    .applyQuaternion(s.rot[ix.head])
    .add(s.pos[ix.head]);
  rig.jockeyAnchor.position.copy(s.pos[ix.jhd]);
  rig.jockeyAnchor.position.y += 0.32;
  rig.horseAnchor.position.copy(s.pos[ix.head]).add(_v.set(0.15, 0.32, 0));
  writeMatrices(s, !rig.jockeyHead.visible);
  // Through the rider's own eyes his horse's legs are out of sight; far off a streak is thinner than a pixel
  s.blur?.step(p.elapsedSec - blurFrom, !p.ownEyes && s.lod < 2 && s.speed > 18);
  s.init = true;
}
