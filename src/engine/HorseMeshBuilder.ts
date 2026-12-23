import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import horseGlbUrl from '../../Horse.glb?url';
import { resolveEquippedGearItems } from '../data/cosmetics';
import { EquippedHorseGear, HorseAnimState, HorseProfile, JockeyProfile } from '../types/game';
import {
  createContactShadowTexture,
  createHorseCoatNormalTexture,
  createHorseCoatRoughnessTexture,
  createJockeyBreechesTexture,
  createJockeyFaceTexture,
  createJockeySilkNormalTexture,
  createJockeySilkTexture,
  createJockeySleeveTexture,
  createSaddleClothTexture,
  releaseTexture,
  retainTexture,
} from './ProceduralTextures';

export interface LegRig {
  hip: THREE.Group;
  knee: THREE.Group;
  ankle: THREE.Group;
  hoofMesh: THREE.Mesh;
  upperLimb?: THREE.LOD;
}

export interface DynamicCoatShaderUniforms {
  uStridePhase: { value: number };
  uEffort: { value: number };
  uSweat: { value: number };
  uWetness: { value: number };
  uTime: { value: number };
  uRimColor: { value: THREE.Color };
  uMusL: { value: THREE.Vector4 };
  uMusR: { value: THREE.Vector4 };
}

export interface HorseRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  chestGroup: THREE.Group;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  noseAnchor?: THREE.Object3D;
  earL: THREE.Group;
  earR: THREE.Group;
  maneSegments: THREE.Mesh[];
  tailSegments: THREE.Group[];
  legs: {
    FL: LegRig;
    FR: LegRig;
    RL: LegRig;
    RR: LegRig;
  };
  jockeyPivot: THREE.Group;
  jockeyTorso: THREE.Group;
  jockeyHead: THREE.Group;
  jockeyArmL: THREE.Group;
  jockeyArmR: THREE.Group;
  whipPivot: THREE.Group;
  whipPivotL?: THREE.Group;
  nameplateSprite?: THREE.Sprite;
  contactShadow: THREE.Mesh;
  coatMaterials: THREE.MeshPhysicalMaterial[];
  coatShaderUniforms: DynamicCoatShaderUniforms[];
  jockeySilkMaterial: THREE.MeshPhysicalMaterial;
  lodGroup?: THREE.LOD;
  updateLod?: (camera: THREE.Camera) => void;
  dispose: () => void;
}

/* ============================================================================
 * HORSE.GLB SINGLETON LOADER, NORMALS & MORPH LANDMARK TABLE
 * ============================================================================ */

// Verified vertex indices in Horse.glb (796 verts, 15 morph targets, cm scale)
const GLB_IDX = {
  saddle: 681, // (0, 138.9, 5.4)
  withers: 682, // (0, 140.8, 11.6)
  rearBack: 67, // (0, 137.2, -29.8)
  croup: 66, // (0, 143.9, -55.5)
  belly: 683, // (0, 73.4, 0.9)
  neckCrest: 83, // (-0.5, 167.0, 55.4)
  muzzle: 115, // (3.4, 128.7, 127.7)
  earL: 612, // (-5.9, 183.1, 118.2) -> rotatedY(+PI/2): left side (-Z is +glbX, wait x=-5.9 is +Z!)
  earR: 267, // (7.2, 179.6, 120.7)
  eyeL: 617, // (-9.2, 155.7, 110.6)
  eyeR: 784, // (9.3, 155.3, 113.0)
} as const;

// Horse.glb is exported in centimeters (~140.8 cm withers). 0.01 maps directly to meters!
const GLB_TO_METERS = 0.0101;

interface LandmarkFrames {
  base: THREE.Vector3;
  deltas: THREE.Vector3[]; // 15 morph target deltas
}

interface GlbHorseTemplate {
  geometry: THREE.BufferGeometry;
  clip: THREE.AnimationClip;
  targetCount: number;
  minHoofYFrames: Float32Array; // [base + 15 target combined frame minY]
  landmarks: {
    saddle: LandmarkFrames;
    withers: LandmarkFrames;
    rearBack: LandmarkFrames;
    croup: LandmarkFrames;
    belly: LandmarkFrames;
    neckCrest: LandmarkFrames;
    muzzle: LandmarkFrames;
    earL: LandmarkFrames;
    earR: LandmarkFrames;
    eyeL: LandmarkFrames;
    eyeR: LandmarkFrames;
  };
}

let cachedGlbTemplate: GlbHorseTemplate | null = null;
let glbLoadPromise: Promise<GlbHorseTemplate | null> | null = null;

function extractLandmark(
  posAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  morphPositions: Array<THREE.BufferAttribute | THREE.InterleavedBufferAttribute>,
  idx: number
): LandmarkFrames {
  const safeIdx = Math.min(Math.max(0, idx), posAttr.count - 1);
  const base = new THREE.Vector3(posAttr.getX(safeIdx), posAttr.getY(safeIdx), posAttr.getZ(safeIdx));
  const deltas: THREE.Vector3[] = [];
  for (let t = 0; t < morphPositions.length; t++) {
    const mp = morphPositions[t];
    deltas.push(new THREE.Vector3(mp.getX(safeIdx), mp.getY(safeIdx), mp.getZ(safeIdx)));
  }
  return { base, deltas };
}

function computeSeamSmoothedNormals(geo: THREE.BufferGeometry): void {
  geo.computeVertexNormals();
  const posAttr = geo.attributes.position;
  const normAttr = geo.attributes.normal;
  if (!posAttr || !normAttr) return;

  const count = posAttr.count;
  const groups = new Map<string, number[]>();
  for (let i = 0; i < count; i++) {
    const qx = Math.round(posAttr.getX(i) * 100);
    const qy = Math.round(posAttr.getY(i) * 100);
    const qz = Math.round(posAttr.getZ(i) * 100);
    const key = `${qx}_${qy}_${qz}`;
    let arr = groups.get(key);
    if (!arr) {
      arr = [];
      groups.set(key, arr);
    }
    arr.push(i);
  }

  const origNormals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    origNormals[i * 3] = normAttr.getX(i);
    origNormals[i * 3 + 1] = normAttr.getY(i);
    origNormals[i * 3 + 2] = normAttr.getZ(i);
  }

  for (const indices of groups.values()) {
    if (indices.length < 2) continue;
    for (const idxA of indices) {
      const nax = origNormals[idxA * 3];
      const nay = origNormals[idxA * 3 + 1];
      const naz = origNormals[idxA * 3 + 2];
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const idxB of indices) {
        const nbx = origNormals[idxB * 3];
        const nby = origNormals[idxB * 3 + 1];
        const nbz = origNormals[idxB * 3 + 2];
        // Blend across body/muscle/neck seams while keeping crisp hard creases on hoof soles
        const dot = nax * nbx + nay * nby + naz * nbz;
        if (dot >= 0.25) {
          sx += nbx;
          sy += nby;
          sz += nbz;
        }
      }
      const len = Math.hypot(sx, sy, sz);
      if (len > 1e-5) {
        normAttr.setXYZ(idxA, sx / len, sy / len, sz / len);
      }
    }
  }
  normAttr.needsUpdate = true;
}

export function preloadHorseGlbModel(): Promise<GlbHorseTemplate | null> {
  if (cachedGlbTemplate) return Promise.resolve(cachedGlbTemplate);
  if (glbLoadPromise) return glbLoadPromise;
  if (typeof window === 'undefined') return Promise.resolve(null);

  glbLoadPromise = new Promise<GlbHorseTemplate | null>((resolve) => {
    const loader = new GLTFLoader();
    loader.load(
      horseGlbUrl,
      (gltf) => {
        let sourceMesh: THREE.Mesh | null = null;
        gltf.scene.traverse((obj) => {
          if (!sourceMesh && (obj as THREE.Mesh).isMesh) {
            sourceMesh = obj as THREE.Mesh;
          }
        });

        if (!sourceMesh) {
          resolve(null);
          return;
        }

        const mesh = sourceMesh as THREE.Mesh;
        const geo = mesh.geometry;
        computeSeamSmoothedNormals(geo);
        geo.computeBoundingBox();
        geo.computeBoundingSphere();

        const posAttr = geo.attributes.position;
        const morphPositions = geo.morphAttributes.position ?? [];
        const targetCount = morphPositions.length;

        // Precompute minY in base + each morph target frame
        const minHoofYFrames = new Float32Array(targetCount + 1);
        let baseMinY = 9999;
        for (let i = 0; i < posAttr.count; i++) {
          const y = posAttr.getY(i);
          if (y < baseMinY) baseMinY = y;
        }
        minHoofYFrames[0] = baseMinY;
        for (let t = 0; t < targetCount; t++) {
          const mp = morphPositions[t];
          let fMinY = 9999;
          for (let i = 0; i < posAttr.count; i++) {
            const y = posAttr.getY(i) + mp.getY(i);
            if (y < fMinY) fMinY = y;
          }
          minHoofYFrames[t + 1] = fMinY;
        }

        const clip =
          gltf.animations.find((a) => a.name.toLowerCase().includes('horse')) ??
          gltf.animations[0] ??
          new THREE.AnimationClip('horse_A_', 1.5, []);

        const template: GlbHorseTemplate = {
          geometry: geo,
          clip,
          targetCount,
          minHoofYFrames,
          landmarks: {
            saddle: extractLandmark(posAttr, morphPositions, GLB_IDX.saddle),
            withers: extractLandmark(posAttr, morphPositions, GLB_IDX.withers),
            rearBack: extractLandmark(posAttr, morphPositions, GLB_IDX.rearBack),
            croup: extractLandmark(posAttr, morphPositions, GLB_IDX.croup),
            belly: extractLandmark(posAttr, morphPositions, GLB_IDX.belly),
            neckCrest: extractLandmark(posAttr, morphPositions, GLB_IDX.neckCrest),
            muzzle: extractLandmark(posAttr, morphPositions, GLB_IDX.muzzle),
            earL: extractLandmark(posAttr, morphPositions, GLB_IDX.earL),
            earR: extractLandmark(posAttr, morphPositions, GLB_IDX.earR),
            eyeL: extractLandmark(posAttr, morphPositions, GLB_IDX.eyeL),
            eyeR: extractLandmark(posAttr, morphPositions, GLB_IDX.eyeR),
          },
        };

        cachedGlbTemplate = template;
        resolve(template);
      },
      undefined,
      () => {
        resolve(null);
      }
    );
  });

  return glbLoadPromise;
}

if (typeof window !== 'undefined') {
  void preloadHorseGlbModel();
}

/* ============================================================================
 * MATH & GEOMETRY UTILITIES
 * ============================================================================ */

function smoothstep01(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function smoothWindow(t: number, start: number, end: number): number {
  if (t <= start || t >= end) return 0;
  return Math.sin(((t - start) / (end - start)) * Math.PI);
}

/** Smooth organic Lathe limb / torso sculptor (bottom -> top profile [radius, y]) */
function buildLatheProfile(
  profile: ReadonlyArray<readonly [number, number]>,
  radialSegs: number,
  heightScale = 1,
  radiusScaleX = 1,
  radiusScaleZ = 1,
  centerOffsetY = 0
): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y * heightScale + centerOffsetY));
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  if (radiusScaleX !== 1 || radiusScaleZ !== 1) {
    geo.scale(radiusScaleX, 1, radiusScaleZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted athletic racing saddle seat + pommel + cantle + twin saddle flaps */
function buildRacingSaddleGeometry(): {
  seatGeo: THREE.BufferGeometry;
  flapGeo: THREE.BufferGeometry;
  girthGeo: THREE.BufferGeometry;
} {
  // Deep-seat racing saddle profile extruded symmetrically
  const seatShape = new THREE.Shape();
  seatShape.moveTo(-0.24, 0.045);
  seatShape.bezierCurveTo(-0.18, 0.095, -0.09, 0.042, -0.01, 0.015);
  seatShape.bezierCurveTo(0.09, -0.005, 0.16, 0.032, 0.23, 0.068);
  seatShape.bezierCurveTo(0.245, 0.048, 0.22, 0.005, 0.14, -0.024);
  seatShape.bezierCurveTo(0.02, -0.042, -0.14, -0.024, -0.22, 0.012);
  seatShape.closePath();

  const seatGeo = new THREE.ExtrudeGeometry(seatShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.028,
    bevelSegments: 5,
    curveSegments: 18,
  });
  seatGeo.translate(0, 0, -0.14);
  seatGeo.computeVertexNormals();

  // Contoured forward-cut jumping/racing saddle flap
  const flapShape = new THREE.Shape();
  flapShape.moveTo(0.02, 0.02);
  flapShape.bezierCurveTo(0.15, 0.01, 0.21, -0.10, 0.16, -0.25);
  flapShape.bezierCurveTo(0.12, -0.34, 0.01, -0.34, -0.06, -0.23);
  flapShape.bezierCurveTo(-0.11, -0.14, -0.08, -0.01, 0.02, 0.02);

  const flapGeo = new THREE.ExtrudeGeometry(flapShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.007,
    bevelSegments: 3,
    curveSegments: 16,
  });
  flapGeo.translate(0, 0, -0.009);
  flapGeo.computeVertexNormals();

  // Elasticated girth ring centered at saddle barrel
  const girthGeo = new THREE.TorusGeometry(0.32, 0.019, 10, 32);
  girthGeo.rotateY(Math.PI / 2);
  girthGeo.scale(1.0, 1.0, 0.72);
  girthGeo.computeVertexNormals();

  return { seatGeo, flapGeo, girthGeo };
}

/** Sculpted anatomical jockey human rig geometries (cached across rigs) */
interface SharedJockeyAndTackGeos {
  unitRodGeo: THREE.BufferGeometry;
  saddleSeatGeo: THREE.BufferGeometry;
  saddleFlapGeo: THREE.BufferGeometry;
  girthGeo: THREE.BufferGeometry;
  saddleClothGeo: THREE.BufferGeometry;
  stirrupIronGeo: THREE.BufferGeometry;
  jPelvisGeo: THREE.BufferGeometry;
  jTorsoGeo: THREE.BufferGeometry;
  jNeckGeo: THREE.BufferGeometry;
  jCollarGeo: THREE.BufferGeometry;
  jBackPatchGeo: THREE.BufferGeometry;
  jShoulderGeo: THREE.BufferGeometry;
  jUpperArmGeo: THREE.BufferGeometry;
  jElbowGeo: THREE.BufferGeometry;
  jForearmGeo: THREE.BufferGeometry;
  jHandGeo: THREE.BufferGeometry;
  jThighGeo: THREE.BufferGeometry;
  jKneeGeo: THREE.BufferGeometry;
  jBootCalfGeo: THREE.BufferGeometry;
  jBootCuffGeo: THREE.BufferGeometry;
  jBootFootGeo: THREE.BufferGeometry;
  jHeadGeo: THREE.BufferGeometry;
  jHelmShellGeo: THREE.BufferGeometry;
  jHelmStripeGeo: THREE.BufferGeometry;
  jHelmVisorGeo: THREE.BufferGeometry;
  jGoggleFrameGeo: THREE.BufferGeometry;
  jGoggleLensGeo: THREE.BufferGeometry;
  jGoggleStrapGeo: THREE.BufferGeometry;
  jChinStrapGeo: THREE.BufferGeometry;
  whipGripGeo: THREE.BufferGeometry;
  whipShaftGeo: THREE.BufferGeometry;
  whipTipGeo: THREE.BufferGeometry;
  bitRingGeo: THREE.BufferGeometry;
  nosebandGeo: THREE.BufferGeometry;
  browbandGeo: THREE.BufferGeometry;
  blinkerCupGeo: THREE.BufferGeometry;
  blinkerRimGeo: THREE.BufferGeometry;
  bonnetCapGeo: THREE.BufferGeometry;
  bonnetEarGeo: THREE.BufferGeometry;
  shadowRollGeo: THREE.BufferGeometry;
}

let sharedTackCache: SharedJockeyAndTackGeos | null = null;

function getSharedTackGeometries(): SharedJockeyAndTackGeos {
  if (sharedTackCache) return sharedTackCache;

  const { seatGeo: saddleSeatGeo, flapGeo: saddleFlapGeo, girthGeo } = buildRacingSaddleGeometry();

  // Contoured curved saddlecloth draping tightly over upper ribcage behind saddle flaps (never baggy under belly)
  const clothGeo = new THREE.CylinderGeometry(0.232, 0.246, 0.42, 24, 2, true, 0.34, Math.PI * 2 - 0.68);
  clothGeo.rotateZ(Math.PI / 2);
  clothGeo.scale(1.0, 1.08, 0.94);
  clothGeo.computeVertexNormals();

  // Athletic sculpted jockey torso (pelvis flare -> tapered waist -> broad sculpted shoulders & arched spine)
  const jTorsoGeo = buildLatheProfile(
    [
      [0.01, 0.0],
      [0.122, 0.04],
      [0.114, 0.14],
      [0.140, 0.27],
      [0.160, 0.38],
      [0.142, 0.44],
      [0.064, 0.47],
      [0.01, 0.48],
    ],
    24,
    1.0,
    0.84,
    1.16
  );

  // Pelvis/hips seat cradling onto saddle
  const jPelvisGeo = new THREE.SphereGeometry(0.130, 18, 14);
  jPelvisGeo.scale(1.10, 0.80, 1.18);

  // Tapered athletic limbs (origin at top joint, pointing down -Y)
  const jUpperArmGeo = buildLatheProfile(
    [
      [0.036, 0.0],
      [0.042, 0.08],
      [0.050, 0.18],
      [0.054, 0.27],
      [0.045, 0.30],
    ],
    14,
    1,
    1,
    1,
    -0.30
  );
  const jForearmGeo = buildLatheProfile(
    [
      [0.029, 0.0],
      [0.035, 0.10],
      [0.043, 0.22],
      [0.041, 0.29],
      [0.033, 0.305],
    ],
    14,
    1,
    1,
    1,
    -0.305
  );
  const jThighGeo = buildLatheProfile(
    [
      [0.056, 0.0],
      [0.068, 0.12],
      [0.086, 0.26],
      [0.092, 0.38],
      [0.076, 0.415],
    ],
    16,
    1,
    1.06,
    0.96,
    -0.415
  );
  const jBootCalfGeo = buildLatheProfile(
    [
      [0.038, 0.0],
      [0.042, 0.10],
      [0.053, 0.25],
      [0.056, 0.38],
      [0.054, 0.435],
    ],
    16,
    1,
    1.02,
    0.96,
    -0.435
  );

  // Boot top cuff trim (brown/tan top band on racing boot)
  const jBootCuffGeo = new THREE.CylinderGeometry(0.057, 0.056, 0.062, 16);
  jBootCuffGeo.translate(0, -0.032, 0);

  // Sculpted leather riding boot foot with defined heel & pointed toe
  const jBootFootGeo = new THREE.CapsuleGeometry(0.039, 0.12, 6, 14);
  jBootFootGeo.rotateZ(Math.PI / 2);
  jBootFootGeo.scale(1.08, 0.68, 0.86);

  // Sculpted human jockey head (balanced athletic proportions)
  const jHeadGeo = new THREE.SphereGeometry(0.106, 22, 18);
  jHeadGeo.scale(1.05, 1.06, 0.94);

  // Sleek domed aerodynamic racing helmet shell
  const jHelmShellGeo = new THREE.SphereGeometry(0.122, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.60);
  jHelmShellGeo.scale(1.08, 1.02, 1.0);

  // Sculpted peak visor
  const jHelmVisorGeo = new THREE.CylinderGeometry(0.122, 0.136, 0.017, 18, 1, false, -Math.PI * 0.40, Math.PI * 0.80);
  jHelmVisorGeo.rotateY(Math.PI / 2);

  // Blinker eye cup (open forward)
  const blinkerCupGeo = new THREE.SphereGeometry(0.044, 16, 12, 0, Math.PI * 1.15, 0.18, Math.PI * 0.78);
  const blinkerRimGeo = new THREE.TorusGeometry(0.040, 0.0045, 8, 18, Math.PI * 1.05);

  // Tapered ear bonnet sleeve
  const bonnetEarGeo = buildLatheProfile(
    [
      [0.025, 0.0],
      [0.022, 0.04],
      [0.014, 0.085],
      [0.004, 0.115],
    ],
    12,
    1,
    0.84,
    1.08,
    0
  );

  // Whip tapered handle & flexible shaft
  const whipGripGeo = new THREE.CylinderGeometry(0.011, 0.009, 0.16, 10);
  whipGripGeo.translate(0, 0.07, 0);
  const whipShaftGeo = new THREE.CylinderGeometry(0.0038, 0.0085, 0.50, 10);
  whipShaftGeo.translate(0, 0.25, 0);
  const whipTipGeo = new THREE.BoxGeometry(0.022, 0.125, 0.006);
  whipTipGeo.translate(0, 0.06, 0);

  sharedTackCache = {
    unitRodGeo: new THREE.CylinderGeometry(1, 1, 1, 8),
    saddleSeatGeo,
    saddleFlapGeo,
    girthGeo,
    saddleClothGeo: clothGeo,
    stirrupIronGeo: new THREE.TorusGeometry(0.056, 0.0085, 8, 18),
    jPelvisGeo,
    jTorsoGeo,
    jNeckGeo: new THREE.CylinderGeometry(0.048, 0.062, 0.09, 14),
    jCollarGeo: new THREE.CylinderGeometry(0.068, 0.082, 0.048, 16),
    jBackPatchGeo: new THREE.BoxGeometry(0.086, 0.086, 0.008),
    jShoulderGeo: new THREE.SphereGeometry(0.051, 12, 10),
    jUpperArmGeo,
    jElbowGeo: new THREE.SphereGeometry(0.038, 10, 8),
    jForearmGeo,
    jHandGeo: new THREE.SphereGeometry(0.037, 12, 10),
    jThighGeo,
    jKneeGeo: new THREE.SphereGeometry(0.057, 12, 10),
    jBootCalfGeo,
    jBootCuffGeo,
    jBootFootGeo,
    jHeadGeo,
    jHelmShellGeo,
    jHelmStripeGeo: new THREE.TorusGeometry(0.120, 0.0115, 8, 28),
    jHelmVisorGeo,
    jGoggleFrameGeo: new THREE.TorusGeometry(0.035, 0.0068, 8, 18),
    jGoggleLensGeo: new THREE.SphereGeometry(0.032, 14, 12),
    jGoggleStrapGeo: new THREE.TorusGeometry(0.112, 0.007, 8, 24),
    jChinStrapGeo: new THREE.TorusGeometry(0.102, 0.006, 6, 20, Math.PI * 1.12),
    whipGripGeo,
    whipShaftGeo,
    whipTipGeo,
    bitRingGeo: new THREE.TorusGeometry(0.023, 0.0042, 8, 18),
    nosebandGeo: new THREE.TorusGeometry(1, 0.0085, 8, 24),
    browbandGeo: new THREE.TorusGeometry(0.084, 0.0068, 8, 20, Math.PI * 1.06),
    blinkerCupGeo,
    blinkerRimGeo,
    bonnetCapGeo: new THREE.SphereGeometry(0.092, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    bonnetEarGeo,
    shadowRollGeo: new THREE.CylinderGeometry(0.025, 0.025, 0.145, 14),
  };

  return sharedTackCache;
}

/* ============================================================================
 * SUBTLE OVERHEAD HORSE NAMEPLATE SPRITE (Non-distracting 3D Canvas Badge)
 * ============================================================================ */

function createHorseNameplateTexture(
  name: string,
  raceNumber: number,
  isPlayer: boolean,
  silkHex: string
): THREE.CanvasTexture {
  const w = 384;
  const h = 88;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    const upper = name.toUpperCase();
    ctx.font = '700 26px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const textW = ctx.measureText(upper).width;
    const pillW = Math.min(w - 16, Math.max(150, textW + 96));
    const pillH = 54;
    const px = (w - pillW) * 0.5;
    const py = (h - pillH) * 0.5;
    const r = 14;

    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, r);
    ctx.fillStyle = isPlayer ? 'rgba(20, 15, 6, 0.80)' : 'rgba(10, 15, 28, 0.64)';
    ctx.fill();

    ctx.lineWidth = isPlayer ? 2.5 : 1.5;
    ctx.strokeStyle = isPlayer ? 'rgba(251, 191, 36, 0.90)' : 'rgba(226, 232, 240, 0.34)';
    ctx.stroke();

    // Saddle number & silk color chip
    const badgeX = px + 14;
    const badgeY = py + 11;
    ctx.beginPath();
    ctx.roundRect(badgeX, badgeY, 32, 32, 8);
    ctx.fillStyle = silkHex;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 19px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 3;
    ctx.fillText(String(raceNumber), badgeX + 16, badgeY + 17);

    // Horse Name
    ctx.font = '700 25px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isPlayer ? '#fde68a' : '#f8fafc';
    ctx.fillText(upper, badgeX + 42, py + pillH * 0.5 + 1, pillW - 68);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/* ============================================================================
 * GLB HORSE COAT / SWEAT / POLO WRAP SHADER MATERIAL
 * ============================================================================ */

interface GlbHorseMaterialParams {
  horse: HorseProfile;
  wrapEnabled: boolean;
  wrapColorHex: string;
  wrapTrimHex: string;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  uniformsOut: DynamicCoatShaderUniforms[];
}

function createGlbHorseMaterial(params: GlbHorseMaterialParams): THREE.MeshPhysicalMaterial {
  const { horse, wrapEnabled, wrapColorHex, wrapTrimHex, normalMap, roughnessMap, uniformsOut } = params;
  const v = horse.visuals;

  const coatPrimary = new THREE.Color(v.coatHex);
  const coatSecondary = new THREE.Color(v.secondaryCoatHex);
  const maneCol = new THREE.Color(v.maneHex);
  const muzzleCol = new THREE.Color(v.muzzleHex);
  const wrapCol = new THREE.Color(wrapColorHex);
  const wrapTrimCol = new THREE.Color(wrapTrimHex);

  const isLightCoat = v.coat === 'kir' || v.coat === 'boz' || v.coat === 'kula';
  const baseRoughness = isLightCoat ? 0.44 : 0.37;
  const baseClearcoat = isLightCoat ? 0.30 : 0.42;
  const baseSheen = 0.66;

  const shaderUniforms: DynamicCoatShaderUniforms & {
    uCoatPrimary: { value: THREE.Color };
    uCoatSecondary: { value: THREE.Color };
    uManeColor: { value: THREE.Color };
    uMuzzleColor: { value: THREE.Color };
    uHasBlaze: { value: number };
    uDappleAmount: { value: number };
    uSockMask: { value: THREE.Vector4 };
    uWrapEnabled: { value: number };
    uWrapColor: { value: THREE.Color };
    uWrapTrimColor: { value: THREE.Color };
  } = {
    uStridePhase: { value: 0 },
    uEffort: { value: 0.25 },
    uSweat: { value: 0 },
    uWetness: { value: 0 },
    uTime: { value: 0 },
    uRimColor: { value: new THREE.Color(0xfff1d6) },
    uMusL: { value: new THREE.Vector4() },
    uMusR: { value: new THREE.Vector4() },
    uCoatPrimary: { value: coatPrimary },
    uCoatSecondary: { value: coatSecondary },
    uManeColor: { value: maneCol },
    uMuzzleColor: { value: muzzleCol },
    uHasBlaze: { value: v.hasBlaze ? 1 : 0 },
    uDappleAmount: { value: v.dappleIntensity ?? 0 },
    uSockMask: {
      value: new THREE.Vector4(
        v.socks[0] ? 1 : 0,
        v.socks[1] ? 1 : 0,
        v.socks[2] ? 1 : 0,
        v.socks[3] ? 1 : 0
      ),
    },
    uWrapEnabled: { value: wrapEnabled ? 1 : 0 },
    uWrapColor: { value: wrapCol },
    uWrapTrimColor: { value: wrapTrimCol },
  };

  uniformsOut.push(shaderUniforms);

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap,
    roughness: baseRoughness,
    metalness: 0.04,
    clearcoat: baseClearcoat,
    clearcoatRoughness: 0.26,
    sheen: baseSheen,
    sheenRoughness: 0.36,
    sheenColor: coatPrimary.clone().lerp(new THREE.Color(0xffffff), 0.38),
    envMapIntensity: 0.46,
  });

  mat.customProgramCacheKey = () => 'glb-horse-coat-v3';

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shaderUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vHorseRestPos;
         uniform float uStridePhase;
         uniform float uEffort;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vHorseRestPos = position;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vHorseRestPos;
         uniform vec3 uCoatPrimary;
         uniform vec3 uCoatSecondary;
         uniform vec3 uManeColor;
         uniform vec3 uMuzzleColor;
         uniform float uHasBlaze;
         uniform float uDappleAmount;
         uniform vec4 uSockMask;
         uniform float uWrapEnabled;
         uniform vec3 uWrapColor;
         uniform vec3 uWrapTrimColor;
         uniform float uStridePhase;
         uniform float uEffort;
         uniform float uSweat;
         uniform float uWetness;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         vec3 vc = diffuseColor.rgb;
         float dPrim = distance(vc, vec3(0.65, 0.36, 0.22));
         float dSec  = distance(vc, vec3(0.35, 0.16, 0.10));
         float dMuz  = distance(vc, vec3(0.36, 0.22, 0.21));
         float dMane = distance(vc, vec3(0.24, 0.12, 0.09));
         float dEye  = distance(vc, vec3(0.22, 0.11, 0.09));
         float dHigh = distance(vc, vec3(0.75, 0.57, 0.42));

         float wPrim = exp(-dPrim * dPrim * 42.0);
         float wSec  = exp(-dSec * dSec * 55.0);
         float wMuz  = exp(-dMuz * dMuz * 70.0);
         float wMane = exp(-dMane * dMane * 95.0);
         float wEye  = exp(-dEye * dEye * 140.0);
         float wHigh = exp(-dHigh * dHigh * 48.0);
         float wSum  = max(0.0001, wPrim + wSec + wMuz + wMane + wEye + wHigh);

         float faceRegion = step(82.0, vHorseRestPos.z);
         float hoofRegion = 1.0 - smoothstep(6.0, 12.0, vHorseRestPos.y);
         vec3 eyeCol = vec3(0.025, 0.020, 0.018);
         vec3 blazeCol = mix(uManeColor * 1.12, mix(uCoatPrimary, vec3(0.95, 0.94, 0.91), uHasBlaze), faceRegion);
         vec3 muzzleHoofCol = mix(uMuzzleColor, vec3(0.11, 0.10, 0.09), hoofRegion);

         // Dapple spots on barrel & hindquarters for KIR / BOZ coats
         float dappleCell = sin(vHorseRestPos.z * 0.22) * cos(vHorseRestPos.y * 0.26) * sin(vHorseRestPos.x * 0.32 + 0.7);
         float dappleSpot = smoothstep(0.18, 0.72, dappleCell) * uDappleAmount * (1.0 - hoofRegion);
         vec3 remappedCoat = mix(uCoatPrimary, uCoatSecondary * 0.86, dappleSpot * 0.55);

         // Directional hair luster, shoulder & hindquarter muscle sculpting synced with stride
         float hairRipple = sin(vHorseRestPos.z * 1.85 + vHorseRestPos.y * 0.45) * 0.025;
         float shoulderBulge = exp(-pow((vHorseRestPos.z - 34.0) / 15.0, 2.0)) * (0.5 + 0.5 * sin(uStridePhase * 6.28318));
         float haunchBulge = exp(-pow((vHorseRestPos.z + 44.0) / 17.0, 2.0)) * (0.5 - 0.5 * sin(uStridePhase * 6.28318));
         float underbellyAO = mix(0.84, 1.04, smoothstep(70.0, 125.0, vHorseRestPos.y));
         remappedCoat *= underbellyAO * (1.0 + hairRipple + (shoulderBulge + haunchBulge) * uEffort * 0.07);

         vec3 finalCoat = (
           wPrim * remappedCoat +
           wSec  * uCoatSecondary +
           wMuz  * muzzleHoofCol +
           wMane * uManeColor +
           wEye  * eyeCol +
           wHigh * blazeCol
         ) / wSum;

         // Lower leg socks & morph-locked racing polo wraps (using stable rest coordinates)
         float inLegY = 1.0 - smoothstep(32.0, 38.0, vHorseRestPos.y);
         float isFore = step(0.0, vHorseRestPos.z);
         float isLeft = step(0.0, vHorseRestPos.x);
         float legSock = mix(
           mix(uSockMask.w, uSockMask.z, isLeft),
           mix(uSockMask.y, uSockMask.x, isLeft),
           isFore
         );
         float sockZone = smoothstep(5.0, 8.0, vHorseRestPos.y) * (1.0 - smoothstep(20.0, 25.0, vHorseRestPos.y));
         finalCoat = mix(finalCoat, vec3(0.92, 0.91, 0.88), sockZone * legSock * inLegY * (1.0 - hoofRegion));

         if (uWrapEnabled > 0.5) {
           float wrapMask = smoothstep(12.8, 14.2, vHorseRestPos.y) * (1.0 - smoothstep(29.0, 31.2, vHorseRestPos.y)) * inLegY;
           float trimBand = smoothstep(14.0, 15.0, vHorseRestPos.y) * (1.0 - smoothstep(16.2, 17.2, vHorseRestPos.y))
                          + smoothstep(26.8, 27.8, vHorseRestPos.y) * (1.0 - smoothstep(29.0, 30.0, vHorseRestPos.y));
           vec3 wrapShade = mix(uWrapColor, uWrapTrimColor, clamp(trimBand, 0.0, 1.0));
           finalCoat = mix(finalCoat, wrapShade, wrapMask);
         }

         // Sweat darkening along neck/flank creases
         float sweatMask = clamp(uSweat * 0.85 + uWetness * 0.45, 0.0, 1.0);
         float neckFlank = smoothstep(70.0, 145.0, vHorseRestPos.y) * (1.0 - hoofRegion);
         finalCoat *= mix(1.0, 0.86, sweatMask * neckFlank * 0.55);

         diffuseColor.rgb = finalCoat;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float wetGloss = clamp(uSweat * 0.55 + uWetness * 0.72, 0.0, 1.0);
         float eyeGloss = exp(-distance(diffuseColor.rgb, vec3(0.025, 0.020, 0.018)) * 18.0);
         float hoofGloss = (1.0 - smoothstep(6.0, 11.0, vHorseRestPos.y)) * 0.35;
         roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.58, wetGloss);
         roughnessFactor = mix(roughnessFactor, 0.24, hoofGloss);
         roughnessFactor = mix(roughnessFactor, 0.05, eyeGloss);`
      );
  };

  return mat;
}

/* ============================================================================
 * INTERNAL RIG ANIMATION STATE EXTRAS (Zero-allocation WeakMap per HorseRig)
 * ============================================================================ */

interface JockeyLimbRig {
  side: -1 | 1;
  hip: THREE.Group;
  knee: THREE.Group;
  ankle: THREE.Group;
}

interface JockeyArmRig {
  side: -1 | 1;
  shoulder: THREE.Group;
  elbow: THREE.Group;
  hand: THREE.Group;
}

interface RigAnimExtras {
  isPlayer: boolean;
  showNameplate: boolean;
  torsoMeshRef: THREE.Mesh;
  bodyLength: number;
  legLength: number;
  bulkScale: number;
  blinkSeed: number;
  baseRoughness: number;
  baseClearcoat: number;
  baseSheen: number;
  baseEnv: number;
  animInitialized: boolean;
  prevElapsedSec: number;

  // GLB morph tracking (zero-allocation direct morphTargetInfluences driver)
  glbMesh: THREE.Mesh | null;
  glbTargetCount: number;
  glbMount: THREE.Group;
  glbScaleVec: THREE.Vector3;
  morphWeightsScratch: number[];

  // Live morph-synced tack anchors
  saddleAnchor: THREE.Group;
  girthMesh: THREE.Mesh;
  stirrupAnchorL: THREE.Object3D;
  stirrupAnchorR: THREE.Object3D;
  headAnchor: THREE.Group;
  bitAnchorL: THREE.Object3D;
  bitAnchorR: THREE.Object3D;
  reinL: THREE.Mesh;
  reinR: THREE.Mesh;
  nameplateSprite: THREE.Sprite;

  // Sculpted Jockey Parts
  jPelvis: THREE.Group;
  jLegL: JockeyLimbRig;
  jLegR: JockeyLimbRig;
  jArmL: JockeyArmRig;
  jArmR: JockeyArmRig;
  whipPivotR: THREE.Group;
  whipTipR: THREE.Group;
  whipPivotL: THREE.Group;
  whipTipL: THREE.Group;

  // Springs & damped animation channels
  pelvisSpringPos: number;
  pelvisSpringVel: number;
  prevRawBob: number;
  smoothMovingBlend: number;
  smoothSpeedKmh: number;
  smoothSprintBlend: number;
  smoothCooldownBlend: number;
  smoothFatigueBlend: number;
  smoothReinBlend: number;
  smoothGateBreakBlend: number;
  smoothCelebrateBlend: number;
  smoothAmpScale: number;
  smoothBodyY: number;
  smoothBodyPitch: number;
  smoothBodyRoll: number;
  smoothBodyYaw: number;
  smoothJPelvisY: number;
  smoothJTorsoCrouch: number;
  smoothJTorsoYaw: number;
  smoothJHeadYaw: number;
  smoothJHeadPitch: number;
  smoothJArmLX: number;
  smoothJArmLZ: number;
  smoothJElbowL: number;
  smoothJArmRX: number;
  smoothJArmRZ: number;
  smoothJElbowR: number;
  prevSprintRemaining: number;
  lastWhipTriggerCount: number;
  whipCooldown: number;
  whipPhase: number;
  whipHit: boolean;
  whipKick: number;
  whipTipDir: THREE.Vector3;
}

const rigAnimExtrasMap = new WeakMap<HorseRig, RigAnimExtras>();

function orientSpanMesh(
  mesh: THREE.Mesh,
  startWorld: THREE.Vector3,
  endWorld: THREE.Vector3,
  parentInvMatrix: THREE.Matrix4,
  radius: number
) {
  _vStart.copy(startWorld).applyMatrix4(parentInvMatrix);
  _vEnd.copy(endWorld).applyMatrix4(parentInvMatrix);
  _vDelta.subVectors(_vEnd, _vStart);
  const len = _vDelta.length();
  if (len < 0.001) return;
  mesh.position.copy(_vStart).add(_vEnd).multiplyScalar(0.5);
  mesh.scale.set(radius, len, radius);
  _vDelta.divideScalar(len);
  _vXAxis.crossVectors(_vDelta, _vUp);
  if (_vXAxis.lengthSq() < 1e-6) _vXAxis.set(0, 0, 1);
  else _vXAxis.normalize();
  _vZAxis.crossVectors(_vXAxis, _vDelta).normalize();
  _reinBasis.makeBasis(_vXAxis, _vDelta, _vZAxis);
  mesh.quaternion.setFromRotationMatrix(_reinBasis);
}

/** Exact sagittal 2-bone IK solver */
function solveSagittal2BoneIK(
  hx: number,
  hy: number,
  tx: number,
  ty: number,
  l1: number,
  l2: number,
  bendSign: number,
  out: [number, number]
) {
  const dx = tx - hx;
  const dy = ty - hy;
  const th = Math.atan2(dy, dx);
  const minD = Math.abs(l1 - l2) + 1e-3;
  const maxD = l1 + l2 - 1e-3;
  const rawD = Math.hypot(dx, dy);
  const d = rawD < minD ? minD : rawD > maxD ? maxD : rawD;
  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const a = Math.acos(cosA);
  const p1 = th + bendSign * a;
  const kx = hx + l1 * Math.cos(p1);
  const ky = hy + l1 * Math.sin(p1);
  out[0] = p1;
  out[1] = Math.atan2(hy + Math.sin(th) * d - ky, hx + Math.cos(th) * d - kx);
}

/* ============================================================================
 * BUILD HORSE & JOCKEY RIG (Horse.glb + Sculpted Jockey + Tack + Nameplate)
 * ============================================================================ */

export function buildHorseRig(
  horse: HorseProfile,
  jockey: JockeyProfile,
  raceNumber: number,
  maxAnisotropy = 4,
  equippedGear?: EquippedHorseGear,
  options?: { isPlayer?: boolean; showNameplate?: boolean }
): HorseRig {
  const g = getSharedTackGeometries();
  const gear = resolveEquippedGearItems(equippedGear ?? horse.defaultGear);

  const disposableMaterials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];
  const retainedTextures: THREE.Texture[] = [];
  const coatShaderUniforms: DynamicCoatShaderUniforms[] = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };
  const trackRetained = <T extends THREE.Texture>(t: T): T => {
    retainedTextures.push(retainTexture(t));
    return t;
  };
  const trackOwnedTex = <T extends THREE.Texture>(t: T): T => {
    ownedTextures.push(t);
    return t;
  };

  const bodyLength = horse.morphology.bodyLength ?? 1.0;
  const legLength = horse.morphology.legLength ?? 1.0;
  const bulkScale = horse.morphology.muscleBulk ?? 1.0;

  const isPlayer = options?.isPlayer ?? (horse.id === 'player_custom' || horse.name.includes('SEN'));
  const showNameplate = options?.showNameplate ?? true;

  // Root & Body Pivot
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const glbMount = new THREE.Group();
  // Rotate +PI/2 so +Z (horse nose in GLB) points along +X (simulation forward)
  glbMount.rotation.y = Math.PI / 2;
  const sx = GLB_TO_METERS * bulkScale;
  const sy = GLB_TO_METERS * legLength;
  const sz = GLB_TO_METERS * bodyLength;
  glbMount.scale.set(sx, sy, sz);
  bodyPivot.add(glbMount);

  // Soft Ground Contact Shadow
  const shadowTex = trackRetained(createContactShadowTexture());
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const shadowGeo = new THREE.PlaneGeometry(2.55 * bodyLength, 1.05 * bulkScale);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.014, 0);
  root.add(contactShadow);

  // Horse GLB Coat Material (with coat normal/roughness maps, morph-locked socks, dapples, polo wraps, sweat)
  const coatNormalTex = trackRetained(createHorseCoatNormalTexture(maxAnisotropy));
  const coatRoughTex = trackRetained(createHorseCoatRoughnessTexture(maxAnisotropy));
  const coatMat = trackMat(
    createGlbHorseMaterial({
      horse,
      wrapEnabled: true,
      wrapColorHex: gear.leg_wraps?.primaryColor ?? jockey.silkPrimary,
      wrapTrimHex: gear.leg_wraps?.accentColor ?? '#ffffff',
      normalMap: coatNormalTex,
      roughnessMap: coatRoughTex,
      uniformsOut: coatShaderUniforms,
    })
  );
  const baseRoughness = coatMat.roughness;
  const baseClearcoat = coatMat.clearcoat;
  const baseSheen = coatMat.sheen;
  const baseEnv = coatMat.envMapIntensity;

  // Placeholder legacy rig groups for full HorseRig interface compatibility
  const chestGroup = new THREE.Group();
  const neckPivot = new THREE.Group();
  const headPivot = new THREE.Group();
  const earL = new THREE.Group();
  const earR = new THREE.Group();
  bodyPivot.add(chestGroup);
  chestGroup.add(neckPivot);
  neckPivot.add(headPivot);
  headPivot.add(earL, earR);

  const makeDummyLeg = (): LegRig => ({
    hip: new THREE.Group(),
    knee: new THREE.Group(),
    ankle: new THREE.Group(),
    hoofMesh: new THREE.Mesh(),
  });

  // Materials for Equestrian Tack & Sculpted Jockey
  const leatherColor = '#28170d';
  const saddlePadBorderColor = gear.saddle_pad?.primaryColor ?? jockey.silkPrimary;

  const saddleLeatherMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: leatherColor,
      roughness: 0.42,
      metalness: 0.05,
      clearcoat: 0.24,
      clearcoatRoughness: 0.36,
    })
  );
  const girthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e5e7eb',
      roughness: 0.65,
      metalness: 0.04,
    })
  );
  const saddleClothTex = trackOwnedTex(createSaddleClothTexture(raceNumber, saddlePadBorderColor));
  const saddleClothMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: saddleClothTex,
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );
  const bridleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: gear.bridle?.primaryColor ?? '#1f2937',
      roughness: 0.44,
      metalness: 0.10,
    })
  );
  const reinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: gear.bridle?.accentColor ?? '#3b2416',
      roughness: 0.48,
      metalness: 0.06,
    })
  );
  const metalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.16,
      metalness: 0.94,
    })
  );

  // Jockey Silk, Breeches, Boots, Helmet & Goggle Materials
  const silkTex = trackRetained(createJockeySilkTexture(jockey, maxAnisotropy));
  const silkNorm = trackRetained(createJockeySilkNormalTexture(maxAnisotropy));
  const sleeveTex = trackRetained(createJockeySleeveTexture(jockey, maxAnisotropy));
  const breechesTex = trackRetained(createJockeyBreechesTexture(maxAnisotropy));
  const faceTex = trackRetained(createJockeyFaceTexture(maxAnisotropy));

  const jockeySilkMaterial = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: silkTex,
      normalMap: silkNorm,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.34,
      metalness: 0.02,
      sheen: 0.62,
      sheenRoughness: 0.32,
      sheenColor: new THREE.Color(jockey.silkPrimary).lerp(new THREE.Color(0xffffff), 0.32),
    })
  );
  const jockeySleeveMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: sleeveTex,
      normalMap: silkNorm,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.36,
      sheen: 0.52,
    })
  );
  const jockeySecondaryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: jockey.silkSecondary,
      roughness: 0.36,
    })
  );
  const helmetMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: jockey.helmetColor,
      roughness: 0.18,
      metalness: 0.08,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    })
  );
  const breechesMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: breechesTex,
      roughness: 0.72,
      metalness: 0.01,
    })
  );
  const bootMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#161311',
      roughness: 0.24,
      metalness: 0.06,
      clearcoat: 0.56,
      clearcoatRoughness: 0.24,
    })
  );
  const bootCuffMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8b5a2b',
      roughness: 0.52,
    })
  );
  const gloveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.62,
    })
  );
  const faceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.58,
      metalness: 0.01,
    })
  );
  const goggleFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.38,
      metalness: 0.22,
    })
  );
  const goggleLensMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#0c4a6e',
      emissive: '#0284c7',
      emissiveIntensity: 0.10,
      roughness: 0.06,
      metalness: 0.32,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.82,
    })
  );
  const whipShaftMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.34,
      metalness: 0.20,
    })
  );
  const whipPopperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#09090b',
      roughness: 0.65,
    })
  );

  /* ============================================================================
   * SADDLE ANCHOR (Locked to Horse.glb Spine & Barrel)
   * ============================================================================ */

  const saddleAnchor = new THREE.Group();
  saddleAnchor.position.set(0.055 * bodyLength, 1.40 * legLength, 0);
  bodyPivot.add(saddleAnchor);

  const saddleClothMesh = new THREE.Mesh(g.saddleClothGeo, saddleClothMat);
  saddleClothMesh.position.set(-0.04, -0.185, 0);
  saddleClothMesh.scale.set(1.0, 1.0, bulkScale);
  saddleClothMesh.castShadow = true;
  saddleAnchor.add(saddleClothMesh);

  const saddleSeatMesh = new THREE.Mesh(g.saddleSeatGeo, saddleLeatherMat);
  saddleSeatMesh.position.set(0, 0.02, 0);
  saddleSeatMesh.scale.set(1.0, 1.0, bulkScale);
  saddleSeatMesh.castShadow = true;
  saddleAnchor.add(saddleSeatMesh);

  for (const zSign of [-1, 1] as const) {
    const flap = new THREE.Mesh(g.saddleFlapGeo, saddleLeatherMat);
    flap.position.set(0.02, -0.02, zSign * 0.185 * bulkScale);
    flap.rotation.x = zSign * -0.22;
    flap.castShadow = true;
    saddleAnchor.add(flap);

    const stirrupLeather = new THREE.Mesh(g.unitRodGeo, saddleLeatherMat);
    stirrupLeather.position.set(0.02, -0.19, zSign * 0.212 * bulkScale);
    stirrupLeather.scale.set(0.0085, 0.34, 0.0085);
    saddleAnchor.add(stirrupLeather);

    const stirrupIron = new THREE.Mesh(g.stirrupIronGeo, metalMat);
    stirrupIron.position.set(0.02, -0.365, zSign * 0.218 * bulkScale);
    stirrupIron.rotation.y = Math.PI / 2;
    stirrupIron.castShadow = true;
    saddleAnchor.add(stirrupIron);
  }

  const stirrupAnchorL = new THREE.Object3D();
  stirrupAnchorL.position.set(0.02, -0.365, -0.218 * bulkScale);
  saddleAnchor.add(stirrupAnchorL);

  const stirrupAnchorR = new THREE.Object3D();
  stirrupAnchorR.position.set(0.02, -0.365, 0.218 * bulkScale);
  saddleAnchor.add(stirrupAnchorR);

  const girthMesh = new THREE.Mesh(g.girthGeo, girthMat);
  girthMesh.position.set(0.02, -0.32, 0);
  girthMesh.castShadow = true;
  saddleAnchor.add(girthMesh);

  /* ============================================================================
   * HEAD TACK ANCHOR (Bridle, Bit Rings, Nose Anchor, Blinkers KG & Bonnet K)
   * Calibrated to exact Horse.glb eye/ear/muzzle deltas from headMid (1.13, 1.57)
   * ============================================================================ */

  const headAnchor = new THREE.Group();
  headAnchor.position.set(1.13 * bodyLength, 1.57 * legLength, 0);
  bodyPivot.add(headAnchor);

  // Nose tip anchor in headAnchor local coordinates (facing +X forward, -Y sloped muzzle)
  const noseAnchor = new THREE.Object3D();
  noseAnchor.position.set(0.165, -0.27, 0);
  headAnchor.add(noseAnchor);

  const bitAnchors: THREE.Object3D[] = [];
  for (const zSign of [-1, 1] as const) {
    // Cheek strap from poll down toward muzzle bit
    const cheek = new THREE.Mesh(g.unitRodGeo, bridleMat);
    cheek.position.set(0.06, -0.05, zSign * 0.088 * bulkScale);
    cheek.rotation.z = 0.56;
    cheek.scale.set(0.0055, 0.27, 0.0055);
    headAnchor.add(cheek);

    // Throatlatch
    const throat = new THREE.Mesh(g.unitRodGeo, bridleMat);
    throat.position.set(-0.04, -0.04, zSign * 0.088 * bulkScale);
    throat.rotation.z = -0.35;
    throat.scale.set(0.0045, 0.22, 0.0045);
    headAnchor.add(throat);

    // Silver D-ring bit at mouth corner
    const bitRing = new THREE.Mesh(g.bitRingGeo, metalMat);
    bitRing.position.set(0.128, -0.215, zSign * 0.064 * bulkScale);
    bitRing.rotation.y = Math.PI * 0.45;
    headAnchor.add(bitRing);

    const anchor = new THREE.Object3D();
    anchor.position.set(0.128, -0.215, zSign * 0.068 * bulkScale);
    headAnchor.add(anchor);
    bitAnchors.push(anchor);
  }

  // Noseband & Browband
  const noseband = new THREE.Mesh(g.nosebandGeo, bridleMat);
  noseband.position.set(0.098, -0.145, 0);
  noseband.rotation.set(0, Math.PI / 2, -0.96);
  noseband.scale.set(0.072 * bulkScale, 0.088, 1);
  headAnchor.add(noseband);

  const browMat = gear.bridle?.accentColor
    ? trackMat(new THREE.MeshStandardMaterial({ color: gear.bridle.accentColor, roughness: 0.34, metalness: 0.35 }))
    : bridleMat;
  const browband = new THREE.Mesh(g.browbandGeo, browMat);
  browband.position.set(0.015, 0.115, 0);
  browband.rotation.set(Math.PI / 2, -0.42, Math.PI * 0.54);
  headAnchor.add(browband);

  // Optional Headgear (Blinkers KG / Ear Bonnet K / Both KG+K / Shadow Roll YP)
  if (gear.headgear) {
    const hgVariant = gear.headgear.styleVariant;
    const hgPrimary = trackMat(
      new THREE.MeshStandardMaterial({
        color: gear.headgear.primaryColor,
        roughness: 0.54,
        side: THREE.DoubleSide,
      })
    );
    const hgAccent = trackMat(
      new THREE.MeshStandardMaterial({
        color: gear.headgear.accentColor,
        roughness: 0.36,
      })
    );

    if (hgVariant === 'shadow_roll') {
      const sRoll = new THREE.Mesh(g.shadowRollGeo, hgPrimary);
      sRoll.position.set(0.095, -0.115, 0);
      sRoll.rotation.set(Math.PI / 2, 0, -0.96);
      headAnchor.add(sRoll);
    } else {
      const hasBonnet = hgVariant === 'ear_bonnet' || hgVariant === 'blinker_bonnet';
      const hasBlinkers = hgVariant === 'blinker' || hgVariant === 'blinker_bonnet';

      const cap = new THREE.Mesh(g.bonnetCapGeo, hgPrimary);
      cap.position.set(-0.01, 0.125, 0);
      cap.scale.set(1.08, 0.88, 0.96);
      cap.rotation.z = -0.42;
      headAnchor.add(cap);

      const trim = new THREE.Mesh(g.browbandGeo, hgAccent);
      trim.position.set(0.022, 0.118, 0);
      trim.rotation.set(Math.PI / 2, -0.42, Math.PI * 0.54);
      headAnchor.add(trim);

      if (hasBonnet) {
        for (const zSign of [-1, 1] as const) {
          const earSleeve = new THREE.Mesh(g.bonnetEarGeo, hgPrimary);
          earSleeve.position.set(0.015, 0.155, zSign * 0.062 * bulkScale);
          earSleeve.rotation.set(zSign * 0.18, 0, -0.22);
          headAnchor.add(earSleeve);
        }
      }

      if (hasBlinkers) {
        for (const zSign of [-1, 1] as const) {
          const cupGrp = new THREE.Group();
          cupGrp.position.set(-0.010, 0.006, zSign * 0.096 * bulkScale);
          cupGrp.rotation.y = zSign < 0 ? Math.PI - 0.34 : 0.34;
          cupGrp.rotation.x = zSign * 0.14;

          const cup = new THREE.Mesh(g.blinkerCupGeo, hgPrimary);
          cup.scale.set(1.06, 0.96, 0.85);
          cup.castShadow = true;
          cupGrp.add(cup);

          const cupRim = new THREE.Mesh(g.blinkerRimGeo, hgAccent);
          cupRim.rotation.y = Math.PI * 0.5;
          cupRim.scale.set(0.85, 0.96, 1.0);
          cupGrp.add(cupRim);

          headAnchor.add(cupGrp);
        }
      }
    }
  }

  /* ============================================================================
   * SUBTLE OVERHEAD NAMEPLATE SPRITE
   * ============================================================================ */

  const nameplateTex = trackOwnedTex(
    createHorseNameplateTexture(horse.name, raceNumber, isPlayer, jockey.silkPrimary)
  );
  const nameplateMat = trackMat(
    new THREE.SpriteMaterial({
      map: nameplateTex,
      transparent: true,
      opacity: isPlayer ? 0.86 : 0.72,
      depthWrite: false,
      depthTest: true,
    })
  );
  const nameplateSprite = new THREE.Sprite(nameplateMat);
  nameplateSprite.scale.set(1.22, 0.275, 1);
  nameplateSprite.position.set(1.12 * bodyLength, 2.46 * legLength, 0);
  nameplateSprite.renderOrder = 12;
  nameplateSprite.visible = showNameplate;
  bodyPivot.add(nameplateSprite);

  /* ============================================================================
   * SCULPTED ATHLETIC JOCKEY ASSEMBLY (Anchored to Saddle Anchor, 2-Point Crouch)
   * ============================================================================ */

  const jockeyPivot = new THREE.Group();
  jockeyPivot.position.set(-0.02, 0.21, 0);
  saddleAnchor.add(jockeyPivot);

  const jPelvis = new THREE.Group();
  jockeyPivot.add(jPelvis);

  const pelvisMesh = new THREE.Mesh(g.jPelvisGeo, breechesMat);
  pelvisMesh.castShadow = true;
  jPelvis.add(pelvisMesh);

  const BASE_LEAN = 0.76;
  const TR_BASE = -(Math.PI * 0.5 - BASE_LEAN);

  const jockeyTorso = new THREE.Group();
  jockeyTorso.rotation.z = TR_BASE;
  jPelvis.add(jockeyTorso);

  const torsoMesh = new THREE.Mesh(g.jTorsoGeo, jockeySilkMaterial);
  torsoMesh.castShadow = true;
  jockeyTorso.add(torsoMesh);

  const collarMesh = new THREE.Mesh(g.jCollarGeo, jockeySecondaryMat);
  collarMesh.position.y = 0.455;
  jockeyTorso.add(collarMesh);

  const neckColumn = new THREE.Mesh(g.jNeckGeo, faceMat);
  neckColumn.position.set(0.015, 0.495, 0);
  neckColumn.rotation.z = -0.14;
  jockeyTorso.add(neckColumn);

  const backDiamond = new THREE.Mesh(g.jBackPatchGeo, jockeySecondaryMat);
  backDiamond.position.set(-0.135, 0.27, 0);
  backDiamond.rotation.set(0, -Math.PI / 2, Math.PI / 4);
  jockeyTorso.add(backDiamond);

  const makeJockeyLeg = (sideZ: -1 | 1): JockeyLimbRig => {
    const hip = new THREE.Group();
    hip.position.set(0.015, -0.02, sideZ * 0.142);
    jPelvis.add(hip);

    const thighMesh = new THREE.Mesh(g.jThighGeo, breechesMat);
    thighMesh.castShadow = true;
    hip.add(thighMesh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.405, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(g.jKneeGeo, breechesMat);
    knee.add(kneeCap);

    const bootCalf = new THREE.Mesh(g.jBootCalfGeo, bootMat);
    bootCalf.castShadow = true;
    knee.add(bootCalf);

    const bootCuff = new THREE.Mesh(g.jBootCuffGeo, bootCuffMat);
    knee.add(bootCuff);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.43, 0);
    knee.add(ankle);

    const bootFoot = new THREE.Mesh(g.jBootFootGeo, bootMat);
    bootFoot.position.set(0.052, -0.014, 0);
    bootFoot.castShadow = true;
    ankle.add(bootFoot);

    return { side: sideZ, hip, knee, ankle };
  };

  const jLegL = makeJockeyLeg(-1);
  const jLegR = makeJockeyLeg(1);

  // Whip Pivots (Grip + Tapered Carbon Shaft + Flexible Leather Popper)
  const buildWhipPivot = (visible: boolean): { pivot: THREE.Group; tip: THREE.Group } => {
    const pivot = new THREE.Group();
    const grip = new THREE.Mesh(g.whipGripGeo, whipPopperMat);
    const shaft = new THREE.Mesh(g.whipShaftGeo, whipShaftMat);
    shaft.castShadow = true;
    const tip = new THREE.Group();
    tip.position.set(0, 0.50, 0);
    const popper = new THREE.Mesh(g.whipTipGeo, whipPopperMat);
    tip.add(popper);
    pivot.add(grip, shaft, tip);
    pivot.visible = visible;
    return { pivot, tip };
  };

  const rightWhip = buildWhipPivot(true);
  const leftWhip = buildWhipPivot(false);
  const whipPivot = rightWhip.pivot;
  const whipPivotL = leftWhip.pivot;

  const makeJockeyArm = (sideZ: -1 | 1): JockeyArmRig => {
    const sh = new THREE.Group();
    sh.position.set(0.015, 0.40, sideZ * 0.180);
    jockeyTorso.add(sh);

    const shCap = new THREE.Mesh(g.jShoulderGeo, jockeySleeveMat);
    shCap.castShadow = true;
    sh.add(shCap);

    const upperArm = new THREE.Mesh(g.jUpperArmGeo, jockeySleeveMat);
    upperArm.castShadow = true;
    sh.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.30, 0);
    sh.add(elbow);

    const elbowCap = new THREE.Mesh(g.jElbowGeo, jockeySleeveMat);
    elbow.add(elbowCap);

    const forearm = new THREE.Mesh(g.jForearmGeo, jockeySleeveMat);
    forearm.castShadow = true;
    elbow.add(forearm);

    const hand = new THREE.Group();
    hand.position.set(0, -0.305, 0);
    elbow.add(hand);

    const glove = new THREE.Mesh(g.jHandGeo, gloveMat);
    glove.castShadow = true;
    hand.add(glove);

    if (sideZ === 1) hand.add(whipPivot);
    else hand.add(whipPivotL);

    return { side: sideZ, shoulder: sh, elbow, hand };
  };

  const jArmL = makeJockeyArm(-1);
  const jArmR = makeJockeyArm(1);

  // Jockey Head, Racing Helmet & Wraparound Polycarbonate Goggles
  const jockeyHead = new THREE.Group();
  jockeyHead.position.set(0.032, 0.565, 0);
  jockeyTorso.add(jockeyHead);

  const headMesh = new THREE.Mesh(g.jHeadGeo, faceMat);
  headMesh.castShadow = true;
  jockeyHead.add(headMesh);

  const helmetShell = new THREE.Mesh(g.jHelmShellGeo, helmetMat);
  helmetShell.position.y = 0.018;
  helmetShell.castShadow = true;
  jockeyHead.add(helmetShell);

  const helmetStripe = new THREE.Mesh(g.jHelmStripeGeo, jockeySecondaryMat);
  helmetStripe.rotation.x = Math.PI / 2;
  helmetStripe.position.y = 0.048;
  jockeyHead.add(helmetStripe);

  const helmetVisor = new THREE.Mesh(g.jHelmVisorGeo, helmetMat);
  helmetVisor.scale.set(1.04, 0.16, 0.90);
  helmetVisor.position.set(0.114, 0.032, 0);
  helmetVisor.castShadow = true;
  jockeyHead.add(helmetVisor);

  for (const zSign of [-1, 1] as const) {
    const frame = new THREE.Mesh(g.jGoggleFrameGeo, goggleFrameMat);
    frame.position.set(0.100, 0.005, zSign * 0.037);
    frame.rotation.y = Math.PI / 2 - zSign * 0.24;
    frame.scale.set(1.04, 0.86, 1);
    jockeyHead.add(frame);

    const lens = new THREE.Mesh(g.jGoggleLensGeo, goggleLensMat);
    lens.position.set(0.095, 0.005, zSign * 0.037);
    lens.rotation.y = -zSign * 0.24;
    lens.scale.set(0.36, 0.80, 0.95);
    jockeyHead.add(lens);
  }

  const goggleStrap = new THREE.Mesh(g.jGoggleStrapGeo, goggleFrameMat);
  goggleStrap.rotation.x = Math.PI / 2;
  goggleStrap.position.set(-0.004, 0.018, 0);
  jockeyHead.add(goggleStrap);

  const chinStrap = new THREE.Mesh(g.jChinStrapGeo, goggleFrameMat);
  chinStrap.rotation.x = Math.PI * 0.56;
  chinStrap.position.set(0.008, -0.008, 0);
  jockeyHead.add(chinStrap);

  // Taut Dynamic Reins inside bodyPivot
  const reinL = new THREE.Mesh(g.unitRodGeo, reinMat);
  reinL.castShadow = true;
  bodyPivot.add(reinL);
  const reinR = new THREE.Mesh(g.unitRodGeo, reinMat);
  reinR.castShadow = true;
  bodyPivot.add(reinR);

  // LOD reference
  const lodGroup = new THREE.LOD();
  lodGroup.addLevel(new THREE.Object3D(), 0);

  const builtRig: HorseRig = {
    root,
    bodyPivot,
    chestGroup,
    neckPivot,
    headPivot,
    noseAnchor,
    earL,
    earR,
    maneSegments: [],
    tailSegments: [],
    legs: {
      FL: makeDummyLeg(),
      FR: makeDummyLeg(),
      RL: makeDummyLeg(),
      RR: makeDummyLeg(),
    },
    jockeyPivot,
    jockeyTorso,
    jockeyHead,
    jockeyArmL: jArmL.shoulder,
    jockeyArmR: jArmR.shoulder,
    whipPivot,
    whipPivotL,
    nameplateSprite,
    contactShadow,
    coatMaterials: [coatMat],
    coatShaderUniforms,
    jockeySilkMaterial,
    lodGroup,
    updateLod: () => {},
    dispose() {
      for (const m of disposableMaterials) m.dispose();
      shadowGeo.dispose();
      for (const t of ownedTextures) t.dispose();
      for (const t of retainedTextures) releaseTexture(t);
    },
  };

  const extras: RigAnimExtras = {
    isPlayer,
    showNameplate,
    torsoMeshRef: torsoMesh,
    bodyLength,
    legLength,
    bulkScale,
    blinkSeed: ((raceNumber * 1.73 + horse.id.length * 0.47) % 3.4) + 0.1,
    baseRoughness,
    baseClearcoat,
    baseSheen,
    baseEnv,
    animInitialized: false,
    prevElapsedSec: 0,
    glbMesh: null,
    glbTargetCount: 15,
    glbMount,
    glbScaleVec: new THREE.Vector3(sx, sy, sz),
    morphWeightsScratch: new Array(15).fill(0),
    saddleAnchor,
    girthMesh,
    stirrupAnchorL,
    stirrupAnchorR,
    headAnchor,
    bitAnchorL: bitAnchors[0],
    bitAnchorR: bitAnchors[1],
    reinL,
    reinR,
    nameplateSprite,
    jPelvis,
    jLegL,
    jLegR,
    jArmL,
    jArmR,
    whipPivotR: whipPivot,
    whipTipR: rightWhip.tip,
    whipPivotL,
    whipTipL: leftWhip.tip,
    pelvisSpringPos: 0,
    pelvisSpringVel: 0,
    prevRawBob: 0,
    smoothMovingBlend: 0,
    smoothSpeedKmh: 0,
    smoothSprintBlend: 0,
    smoothCooldownBlend: 0,
    smoothFatigueBlend: 0,
    smoothReinBlend: 0,
    smoothGateBreakBlend: 0,
    smoothCelebrateBlend: 0,
    smoothAmpScale: 1,
    smoothBodyY: 0,
    smoothBodyPitch: 0,
    smoothBodyRoll: 0,
    smoothBodyYaw: 0,
    smoothJPelvisY: 0,
    smoothJTorsoCrouch: TR_BASE,
    smoothJTorsoYaw: 0,
    smoothJHeadYaw: 0,
    smoothJHeadPitch: 0.42,
    smoothJArmLX: -0.06,
    smoothJArmLZ: 0.65,
    smoothJElbowL: 0.9,
    smoothJArmRX: 0.06,
    smoothJArmRZ: 0.65,
    smoothJElbowR: 0.9,
    prevSprintRemaining: 0,
    lastWhipTriggerCount: -1,
    whipCooldown: 0,
    whipPhase: 2,
    whipHit: false,
    whipKick: 0,
    whipTipDir: new THREE.Vector3(-0.6, -0.35, 0).normalize(),
  };

  rigAnimExtrasMap.set(builtRig, extras);

  const attachGlbTemplate = (template: GlbHorseTemplate) => {
    const glbMesh = new THREE.Mesh(template.geometry, coatMat);
    glbMesh.castShadow = torsoMesh.castShadow;
    glbMesh.receiveShadow = true;
    glbMesh.updateMorphTargets();
    if (glbMesh.morphTargetInfluences && glbMesh.morphTargetInfluences.length > 0) {
      glbMesh.morphTargetInfluences.fill(0);
      glbMesh.morphTargetInfluences[0] = 1;
    }
    glbMount.add(glbMesh);

    extras.glbMesh = glbMesh;
    extras.glbTargetCount = Math.max(1, template.targetCount);
    if (extras.morphWeightsScratch.length !== template.targetCount) {
      extras.morphWeightsScratch = new Array(template.targetCount).fill(0);
    }
  };

  if (cachedGlbTemplate) {
    attachGlbTemplate(cachedGlbTemplate);
  } else {
    void preloadHorseGlbModel().then((tmpl) => {
      if (tmpl && !extras.glbMesh) {
        attachGlbTemplate(tmpl);
      }
    });
  }

  return builtRig;
}

/* ============================================================================
 * EXPOSED HELPERS (Preserving External Engine Contracts)
 * ============================================================================ */

export const HorseMaterials = {
  updateSweatAndWetness(rig: HorseRig, stamina: number, surfaceWet: number) {
    const extras = rigAnimExtrasMap.get(rig);
    const baseRough = extras?.baseRoughness ?? 0.46;
    const baseClear = extras?.baseClearcoat ?? 0.28;
    const baseSheen = extras?.baseSheen ?? 0.52;
    const baseEnv = extras?.baseEnv ?? 0.38;
    const sweatLevel = Math.max(0, Math.min(1, (68 - stamina) / 56));
    const coatSheenBoost = Math.max(surfaceWet * 0.84, sweatLevel * 0.72);
    for (const m of rig.coatMaterials) {
      m.roughness = Math.max(0.24, baseRough - coatSheenBoost * 0.24);
      m.clearcoat = Math.min(0.55, baseClear + coatSheenBoost * 0.26);
      m.sheen = baseSheen + sweatLevel * 0.18;
      m.envMapIntensity = baseEnv + coatSheenBoost * 0.20;
    }
    return { sweatLevel, coatSheenBoost };
  },
};

export const ManeTailPhysics = {
  update() {
    // Morph targets in Horse.glb animate mane and tail fluidly across every stride
  },
};

/* ============================================================================
 * PREALLOCATED SCRATCH OBJECTS -> ZERO PER-FRAME GC ALLOCATIONS
 * ============================================================================ */

const _invBodyWorld = new THREE.Matrix4();
const _invSaddleWorld = new THREE.Matrix4();
const _reinBasis = new THREE.Matrix4();
const _vStart = new THREE.Vector3();
const _vEnd = new THREE.Vector3();
const _vDelta = new THREE.Vector3();
const _vXAxis = new THREE.Vector3();
const _vZAxis = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _vWhipDirTarget = new THREE.Vector3();
const _vKneeWorld = new THREE.Vector3();
const _vAnkleWorld = new THREE.Vector3();
const _vStirL = new THREE.Vector3();
const _vStirR = new THREE.Vector3();
const _vSaddlePos = new THREE.Vector3();
const _vWithersPos = new THREE.Vector3();
const _vRearBackPos = new THREE.Vector3();
const _vBellyPos = new THREE.Vector3();
const _vMuzzlePos = new THREE.Vector3();
const _vEarLPos = new THREE.Vector3();
const _vEarRPos = new THREE.Vector3();
const _vEyeLPos = new THREE.Vector3();
const _vEyeRPos = new THREE.Vector3();
const _vPollPos = new THREE.Vector3();
const _vHeadMidPos = new THREE.Vector3();
const _ikOut: [number, number] = [0, 0];

/** Sample deformed GLB landmark mapped into bodyPivot local meters (zero GC) */
function sampleGlbLandmark(
  lm: LandmarkFrames,
  weights: readonly number[],
  morphBlend: number,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
  out: THREE.Vector3
) {
  let lx = lm.base.x;
  let ly = lm.base.y;
  let lz = lm.base.z;
  const count = Math.min(weights.length, lm.deltas.length);
  if (morphBlend > 0.0001) {
    for (let t = 0; t < count; t++) {
      const w = weights[t] * morphBlend;
      if (w > 0.0001) {
        const d = lm.deltas[t];
        lx += d.x * w;
        ly += d.y * w;
        lz += d.z * w;
      }
    }
  }
  // Map GLB (x, y, z) rotated +PI/2 around Y -> bodyPivot (+Z_glb -> +X, +Y_glb -> +Y, -X_glb -> +Z)
  out.set(lz * scaleZ, ly * scaleY, -lx * scaleX);
}

/** Sample lowest hoof height in meters across blended morph frames */
function sampleGlbMinHoofMeters(
  tmpl: GlbHorseTemplate,
  weights: readonly number[],
  morphBlend: number,
  scaleY: number
): number {
  const baseMin = tmpl.minHoofYFrames[0];
  let blendedDelta = 0;
  let totalWeight = 0;
  const count = Math.min(weights.length, tmpl.targetCount);
  for (let t = 0; t < count; t++) {
    const w = weights[t];
    if (w > 0.0001) {
      blendedDelta += (tmpl.minHoofYFrames[t + 1] - baseMin) * w;
      totalWeight += w;
    }
  }
  const minUnits = baseMin + (totalWeight > 0 ? blendedDelta * morphBlend : 0);
  return minUnits * scaleY;
}

/* ============================================================================
 * REBUILT UNIFIED GLB + JOCKEY ANIMATION ENGINE
 * ============================================================================ */

export function updateHorseRigAnimation(
  rig: HorseRig,
  params: {
    animState: HorseAnimState;
    stridePhase: number;
    speedKmh: number;
    curvature: number;
    jockeyLean: number;
    jockeyLookYaw: number;
    jockeyCelebrate: number;
    isWet: boolean;
    legLength: number;
    elapsedSec: number;
    stamina?: number;
    isCheckingRein?: boolean;
    accelerationMs2?: number;
    wetnessLevel?: number;
    bodyLength?: number;
    sprintRemaining?: number;
    whipSide?: 'left' | 'right';
    whipTriggerCount?: number;
    headToHeadStretch?: number;
  }
) {
  const {
    animState,
    stridePhase,
    speedKmh,
    curvature,
    jockeyLean,
    jockeyLookYaw,
    jockeyCelebrate,
    isWet,
    legLength,
    elapsedSec,
    stamina = 100,
    isCheckingRein = false,
    accelerationMs2 = 0,
    wetnessLevel,
    bodyLength = 1.0,
    sprintRemaining,
    whipSide = 'right',
    whipTriggerCount,
    headToHeadStretch = 0,
  } = params;

  const extras = rigAnimExtrasMap.get(rig);
  if (!extras) return;

  const effBodyLen = extras.bodyLength ?? bodyLength;
  const effLegLen = extras.legLength ?? legLength;
  const bulkScale = extras.bulkScale ?? 1.0;
  const duelStretch = Math.max(0, Math.min(1, headToHeadStretch));
  const surfaceWet = wetnessLevel ?? (isWet ? 1.0 : 0.0);

  const { sweatLevel } = HorseMaterials.updateSweatAndWetness(rig, stamina, surfaceWet);
  const effortLevel = Math.max(
    0.08,
    Math.min(1, speedKmh / 62 + (animState === 'sprint' || animState === 'finish_drive' ? 0.22 : 0))
  );

  for (let i = 0; i < rig.coatShaderUniforms.length; i++) {
    const u = rig.coatShaderUniforms[i];
    u.uStridePhase.value = stridePhase;
    u.uEffort.value = effortLevel;
    u.uSweat.value = sweatLevel;
    u.uWetness.value = surfaceWet;
    u.uTime.value = elapsedSec;
  }

  const dt = extras.animInitialized
    ? Math.max(0.001, Math.min(0.05, elapsedSec - extras.prevElapsedSec || 0.016))
    : 0.016;
  extras.prevElapsedSec = elapsedSec;

  const rawIsMoving = animState !== 'gate_wait' && speedKmh >= 1.5;
  const targetMovingBlend = rawIsMoving ? 1 : 0;
  const targetSpeedKmh = rawIsMoving ? speedKmh : 0;
  const targetSprintBlend = rawIsMoving && (animState === 'sprint' || animState === 'finish_drive') ? 1 : 0;
  const targetCooldownBlend = rawIsMoving && animState === 'cooldown' ? 1 : 0;
  const targetFatigueBlend =
    rawIsMoving && targetCooldownBlend < 0.5 && (animState === 'fatigued' || stamina < 24) ? 1 : 0;
  const targetReinBlend = rawIsMoving && isCheckingRein ? 1 : 0;
  const targetGateBreakBlend =
    rawIsMoving && (animState === 'gate_break' || (speedKmh < 38 && accelerationMs2 > 2.2)) ? 1 : 0;
  const targetCelebrateBlend = rawIsMoving ? THREE.MathUtils.clamp(jockeyCelebrate, 0, 1) : 0;

  if (!extras.animInitialized) {
    extras.smoothMovingBlend = targetMovingBlend;
    extras.smoothSpeedKmh = targetSpeedKmh;
    extras.smoothSprintBlend = targetSprintBlend;
    extras.smoothCooldownBlend = targetCooldownBlend;
    extras.smoothFatigueBlend = targetFatigueBlend;
    extras.smoothReinBlend = targetReinBlend;
    extras.smoothGateBreakBlend = targetGateBreakBlend;
    extras.smoothCelebrateBlend = targetCelebrateBlend;
  } else {
    extras.smoothMovingBlend = THREE.MathUtils.damp(extras.smoothMovingBlend, targetMovingBlend, 7.5, dt);
    extras.smoothSpeedKmh = THREE.MathUtils.damp(extras.smoothSpeedKmh, targetSpeedKmh, 8.5, dt);
    extras.smoothSprintBlend = THREE.MathUtils.damp(extras.smoothSprintBlend, targetSprintBlend, 7.5, dt);
    extras.smoothCooldownBlend = THREE.MathUtils.damp(extras.smoothCooldownBlend, targetCooldownBlend, 4.8, dt);
    extras.smoothFatigueBlend = THREE.MathUtils.damp(extras.smoothFatigueBlend, targetFatigueBlend, 4.2, dt);
    extras.smoothReinBlend = THREE.MathUtils.damp(extras.smoothReinBlend, targetReinBlend, 8.5, dt);
    extras.smoothGateBreakBlend = THREE.MathUtils.damp(extras.smoothGateBreakBlend, targetGateBreakBlend, 7.0, dt);
    extras.smoothCelebrateBlend = THREE.MathUtils.damp(extras.smoothCelebrateBlend, targetCelebrateBlend, 5.5, dt);
  }

  const movingBlend = extras.smoothMovingBlend;
  const effSpeedKmh = extras.smoothSpeedKmh;
  const sprintBlend = extras.smoothSprintBlend;
  const cooldownBlend = extras.smoothCooldownBlend;
  const fatigueBlend = extras.smoothFatigueBlend;
  const reinBlend = extras.smoothReinBlend;
  const gateBreakBlend = extras.smoothGateBreakBlend;
  const celebrateBlend = extras.smoothCelebrateBlend;

  const twoPi = Math.PI * 2;
  const speedRatio = Math.max(0.0, Math.min(1.25, effSpeedKmh / 62));
  const turnSign = THREE.MathUtils.clamp(curvature * 24, -1, 1);
  const seedPhase = extras.blinkSeed;
  const idleT = elapsedSec + seedPhase * 1.4;

  // Whip impulse state update before body dynamics so horse visibly surges on whip crack!
  extras.whipCooldown = Math.max(0, extras.whipCooldown - dt);
  const sprintNow = sprintRemaining ?? 0;
  const sprintTriggered = sprintNow > extras.prevSprintRemaining + 0.12 && sprintNow > 0.25;
  extras.prevSprintRemaining = sprintNow;

  const triggerNow = whipTriggerCount ?? 0;
  const manualWhipPressed =
    extras.animInitialized &&
    extras.lastWhipTriggerCount >= 0 &&
    triggerNow > extras.lastWhipTriggerCount;
  extras.lastWhipTriggerCount = triggerNow;

  if (manualWhipPressed && celebrateBlend < 0.25) {
    extras.whipPhase = 0.12;
    extras.whipHit = false;
    extras.whipCooldown = 0.40;
  } else if (
    extras.whipPhase >= 1 &&
    celebrateBlend < 0.25 &&
    reinBlend < 0.25 &&
    (sprintTriggered || (sprintBlend > 0.68 && extras.whipCooldown <= 0))
  ) {
    extras.whipPhase = 0.08;
    extras.whipHit = false;
    extras.whipCooldown = 0.78 + (seedPhase % 0.30);
  }
  if (extras.whipPhase < 1) {
    extras.whipPhase = Math.min(1, extras.whipPhase + dt / 0.34);
  }
  if (extras.whipPhase >= 0.56 && extras.whipPhase < 1 && !extras.whipHit) {
    extras.whipHit = true;
    extras.whipKick = 1;
  }
  extras.whipKick = Math.max(0, extras.whipKick - dt / 1.35);

  /* ============================================================================
   * POWER-WARPED GLB MORPH TARGET ENGINE
   * ============================================================================ */

  // Non-linear power warp gives explosive rear push-off and extended mid-air suspension arc!
  const warpStrength = (0.045 + sprintBlend * 0.045 + gateBreakBlend * 0.035) * movingBlend;
  const warpedPhase = (((stridePhase + warpStrength * Math.sin(twoPi * (stridePhase - 0.14))) % 1) + 1) % 1;
  const p = warpedPhase * twoPi;

  // Morph amplitude: gentle breathing/stance shift in gate_wait -> full powerful stride at gallop/sprint
  const targetMorphAmp =
    movingBlend < 0.03
      ? 0.08
      : THREE.MathUtils.clamp(
          (0.56 + smoothstepRange(6, 42, effSpeedKmh) * 0.44) * movingBlend,
          0.08,
          1.0
        );
  const morphBlend = extras.animInitialized
    ? (extras.smoothAmpScale = THREE.MathUtils.damp(extras.smoothAmpScale, targetMorphAmp, 7.5, dt))
    : (extras.smoothAmpScale = targetMorphAmp);

  let sampledMinHoofY = 0.01;
  const sx = GLB_TO_METERS * bulkScale;
  const sy = GLB_TO_METERS * effLegLen;
  const sz = GLB_TO_METERS * effBodyLen;

  if (extras.glbMesh && cachedGlbTemplate) {
    const inf = extras.glbMesh.morphTargetInfluences;
    if (inf && inf.length > 0) {
      const targetCount = Math.min(inf.length, extras.glbTargetCount);
      for (let t = 0; t < inf.length; t++) inf[t] = 0;

      if (movingBlend < 0.03) {
        // Idle standing in gate: gentle breathing & weight shift around rest pose F0 -> F1
        const breathWave = 0.5 + 0.5 * Math.sin(idleT * 1.9);
        const w1 = breathWave * 0.08;
        inf[0] = 1 - w1;
        if (targetCount > 1) inf[1] = w1;
      } else {
        // Direct zero-allocation cyclic linear morph interpolation across all 15 gallop frames
        const f = warpedPhase * targetCount;
        const i0 = Math.floor(f) % targetCount;
        const i1 = (i0 + 1) % targetCount;
        const frac = f - Math.floor(f);
        inf[i0] += (1 - frac) * morphBlend;
        inf[i1] += frac * morphBlend;
        inf[0] += 1 - morphBlend;
      }

      for (let t = 0; t < targetCount; t++) {
        extras.morphWeightsScratch[t] = inf[t];
      }
    }

    sampledMinHoofY = sampleGlbMinHoofMeters(cachedGlbTemplate, extras.morphWeightsScratch, 1.0, sy);

    // Sample deformed body & head landmarks in bodyPivot local space
    sampleGlbLandmark(cachedGlbTemplate.landmarks.saddle, extras.morphWeightsScratch, 1.0, sx, sy, sz, _vSaddlePos);
    sampleGlbLandmark(cachedGlbTemplate.landmarks.withers, extras.morphWeightsScratch, 1.0, sx, sy, sz, _vWithersPos);
    sampleGlbLandmark(cachedGlbTemplate.landmarks.rearBack, extras.morphWeightsScratch, 1.0, sx, sy, sz, _vRearBackPos);
    sampleGlbLandmark(cachedGlbTemplate.landmarks.belly, extras.morphWeightsScratch, 1.0, sx, sy, sz, _vBellyPos);
    sampleGlbLandmark(cachedGlbTemplate.landmarks.muzzle, extras.morphWeightsScratch, 1.0, sx, sy, sz, _vMuzzlePos);
    sampleGlbLandmark(cachedGlbTemplate.landmarks.earL, extras.morphWeightsScratch, 1.0, sx, sy, sz, _vEarLPos);
    sampleGlbLandmark(cachedGlbTemplate.landmarks.earR, extras.morphWeightsScratch, 1.0, sx, sy, sz, _vEarRPos);
    sampleGlbLandmark(cachedGlbTemplate.landmarks.eyeL, extras.morphWeightsScratch, 1.0, sx, sy, sz, _vEyeLPos);
    sampleGlbLandmark(cachedGlbTemplate.landmarks.eyeR, extras.morphWeightsScratch, 1.0, sx, sy, sz, _vEyeRPos);

    // Sync Saddle Anchor tightly onto the flexing spine
    const spineDx = Math.max(0.05, _vWithersPos.x - _vRearBackPos.x);
    const spineDy = _vWithersPos.y - _vRearBackPos.y;
    const spineSlope = THREE.MathUtils.clamp(Math.atan2(spineDy, spineDx), -0.25, 0.25);

    extras.saddleAnchor.position.set(
      _vSaddlePos.x * 0.72 + _vWithersPos.x * 0.28,
      _vSaddlePos.y * 0.85 + _vWithersPos.y * 0.15 - 0.015,
      0
    );
    extras.saddleAnchor.rotation.z = spineSlope;

    // Girth vertical scale synced cleanly to ribcage height
    const barrelHalfH = Math.max(0.24, (extras.saddleAnchor.position.y - _vBellyPos.y) * 0.5);
    extras.girthMesh.position.y = -barrelHalfH + 0.01;
    extras.girthMesh.scale.set(1.0, barrelHalfH / 0.315, bulkScale * 1.02);

    // Sync Head Tack Anchor cleanly to flexing Poll/Eyes/Muzzle vector
    _vPollPos.addVectors(_vEarLPos, _vEarRPos).multiplyScalar(0.5);
    _vHeadMidPos.addVectors(_vEyeLPos, _vEyeRPos).multiplyScalar(0.5);
    const headFwdX = _vMuzzlePos.x - _vHeadMidPos.x;
    const headFwdY = _vMuzzlePos.y - _vHeadMidPos.y;
    const headBasePitch = Math.atan2(headFwdY, Math.max(0.04, headFwdX)) + 1.035;
    const idleHeadNod = (1 - movingBlend) * Math.sin(idleT * 1.8) * 0.04;
    const idleHeadYaw = (1 - movingBlend) * Math.sin(idleT * 0.9) * 0.12;
    const reinHeadLift = reinBlend * 0.14;

    extras.headAnchor.position.copy(_vHeadMidPos);
    extras.headAnchor.rotation.set(
      0,
      idleHeadYaw + turnSign * 0.06 * movingBlend,
      THREE.MathUtils.clamp(headBasePitch + idleHeadNod + reinHeadLift, -0.55, 0.45)
    );

    // Subtle overhead nameplate hovers cleanly above helmet crest without obscuring face
    const plateY = Math.max(_vPollPos.y + 0.44, extras.saddleAnchor.position.y + 1.08);
    extras.nameplateSprite.position.set(_vHeadMidPos.x * 0.46 + extras.saddleAnchor.position.x * 0.54, plateY, 0);
  }

  /* ============================================================================
   * POWERFUL MACRO-BODY DYNAMICS (Suspension Vault, Launch Pitch, Corner Lean)
   * ============================================================================ */

  // Suspension hang-time impulse (F05..F10 airborne phase gets athletic lift)
  const suspensionArc = smoothWindow(warpedPhase, 0.34, 0.72) * movingBlend;
  const vaultLift =
    suspensionArc * (0.04 + speedRatio * 0.085 + sprintBlend * 0.055 + gateBreakBlend * 0.04 + extras.whipKick * 0.03);
  const breathY = (1 - movingBlend) * Math.sin(idleT * 2.15) * 0.008;

  // Ground clamp + athletic vault loft
  const groundLiftY = Math.max(0, -sampledMinHoofY) + vaultLift + breathY;
  extras.smoothBodyY = extras.animInitialized
    ? THREE.MathUtils.damp(extras.smoothBodyY, groundLiftY, 22, dt)
    : groundLiftY;
  rig.bodyPivot.position.y = extras.smoothBodyY;

  // Dynamic pitch rock, explosive gate-break coil, duel head-stretch & rein collection
  const gallopPitchWave =
    -Math.cos(p - 0.35) * (0.042 + speedRatio * 0.045 + sprintBlend * 0.025) * movingBlend;
  const gateLaunchTilt = -0.09 * gateBreakBlend;
  const sprintForwardTilt = -0.028 * sprintBlend - 0.022 * duelStretch - 0.024 * extras.whipKick;
  const reinCollectPitch = 0.045 * reinBlend;
  const idlePitch = Math.sin(idleT * 0.95) * 0.008 * (1 - movingBlend);
  const targetBodyPitch = gallopPitchWave + gateLaunchTilt + sprintForwardTilt + reinCollectPitch + idlePitch;

  // Athletic corner lean & rhythmic gallop weave
  const cornerBank = Math.abs(curvature) > 0.0004
    ? -THREE.MathUtils.clamp(curvature * 24.0 * speedRatio, -0.24, 0.24)
    : 0;
  const gallopSwayRoll = Math.sin(p - 0.9) * 0.018 * movingBlend;
  const targetBodyRoll = cornerBank + gallopSwayRoll + (1 - movingBlend) * Math.sin(idleT * 0.7) * 0.01;
  const targetBodyYaw = turnSign * 0.045 * movingBlend + Math.sin(p) * 0.014 * movingBlend;

  if (!extras.animInitialized) {
    extras.smoothBodyPitch = targetBodyPitch;
    extras.smoothBodyRoll = targetBodyRoll;
    extras.smoothBodyYaw = targetBodyYaw;
  } else {
    extras.smoothBodyPitch = THREE.MathUtils.damp(extras.smoothBodyPitch, targetBodyPitch, 14, dt);
    extras.smoothBodyRoll = THREE.MathUtils.damp(extras.smoothBodyRoll, targetBodyRoll, 9.5, dt);
    extras.smoothBodyYaw = THREE.MathUtils.damp(extras.smoothBodyYaw, targetBodyYaw, 10, dt);
  }

  rig.bodyPivot.rotation.set(extras.smoothBodyRoll, extras.smoothBodyYaw, extras.smoothBodyPitch);
  // Subtle forward surge + stretch lunge in photo-finish duel / whip kick
  rig.bodyPivot.position.x = (duelStretch * 0.045 + extras.whipKick * 0.032) * movingBlend;

  // Dynamic Contact Shadow synced with airborne suspension height
  const totalHeightOffGround = Math.max(0, extras.smoothBodyY + sampledMinHoofY);
  const shadowScale = Math.max(0.68, 1.0 - totalHeightOffGround * 0.65);
  rig.contactShadow.scale.set(shadowScale, 1, shadowScale);
  (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
    0.20,
    0.55 - totalHeightOffGround * 0.52
  );

  // Subtle breathing & muscle flex on GLB body width
  const ribBreath = 1 + (movingBlend > 0.1 ? Math.sin(p) * 0.022 * effortLevel : Math.sin(idleT * 2.15) * 0.014);
  extras.glbMount.scale.set(sx * ribBreath, sy, sz * (1 + duelStretch * 0.025));

  // Sync glbMesh shadow casting with LOD state and honor showNameplate + 1st-person visibility
  if (extras.glbMesh) {
    extras.glbMesh.castShadow = extras.torsoMeshRef.castShadow;
  }
  extras.nameplateSprite.visible = extras.showNameplate && rig.jockeyHead.visible;

  /* ============================================================================
   * JOCKEY SPRING SUSPENSION, 2-BONE STIRRUP & ARM IK, TAUT REINS & WHIP
   * ============================================================================ */

  const rawBob = vaultLift + (extras.saddleAnchor.position.y - 1.40 * effLegLen);
  extras.prevRawBob = rawBob;

  // Critically damped shock-absorbing rider pelvis spring
  const wn = twoPi * 2.0;
  const dtSpring = Math.min(dt, 0.02);
  const springTarget = rawBob * 0.30;
  extras.pelvisSpringVel +=
    (wn * wn * (springTarget - extras.pelvisSpringPos) - 2 * 0.72 * wn * extras.pelvisSpringVel) * dtSpring;
  extras.pelvisSpringPos += extras.pelvisSpringVel * dtSpring;

  const wu = extras.whipPhase;
  const whipBump = wu < 1 ? Math.sin(Math.PI * Math.min(1, wu * 1.15)) : 0;

  const shockAbsorbY = (extras.pelvisSpringPos - rawBob * 0.52) * movingBlend;
  const crouchDrop = THREE.MathUtils.lerp(0.0, -0.032, sprintBlend * movingBlend + jockeyLean * 0.04);
  const targetPelvisY = shockAbsorbY + crouchDrop + reinBlend * 0.055 + celebrateBlend * 0.085;

  const pump = movingBlend * Math.sin(p) * (0.030 + sprintBlend * 0.022);
  const leanExtra =
    jockeyLean * 0.14 * movingBlend +
    sprintBlend * 0.14 +
    gateBreakBlend * 0.08 -
    reinBlend * 0.26 -
    celebrateBlend * 0.38;
  // Classic 2-point racing crouch (~42° cruise, ~28° sprint) keeping chest & helmet cleanly above mane
  const targetTorsoZ = -(Math.PI * 0.5 - 0.72 - leanExtra) + pump - 0.07 * whipBump;
  const targetTorsoYaw =
    jockeyLookYaw * 0.16 +
    turnSign * 0.09 * movingBlend +
    (wu < 1 ? Math.sin(Math.PI * wu) * (whipSide === 'left' ? -0.18 : 0.18) : 0);
  const targetHeadYaw = jockeyLookYaw * 0.85 + turnSign * 0.12 * movingBlend;
  const targetHeadPitch = THREE.MathUtils.clamp(-(targetTorsoZ + Math.PI * 0.5) * 0.86 + 0.12, -0.20, 0.72);

  if (!extras.animInitialized) {
    extras.smoothJPelvisY = targetPelvisY;
    extras.smoothJTorsoCrouch = targetTorsoZ;
    extras.smoothJTorsoYaw = targetTorsoYaw;
    extras.smoothJHeadYaw = targetHeadYaw;
    extras.smoothJHeadPitch = targetHeadPitch;
  } else {
    extras.smoothJPelvisY = THREE.MathUtils.damp(extras.smoothJPelvisY, targetPelvisY, 15, dt);
    extras.smoothJTorsoCrouch = THREE.MathUtils.damp(extras.smoothJTorsoCrouch, targetTorsoZ, 13, dt);
    extras.smoothJTorsoYaw = THREE.MathUtils.damp(extras.smoothJTorsoYaw, targetTorsoYaw, 13, dt);
    extras.smoothJHeadYaw = THREE.MathUtils.damp(extras.smoothJHeadYaw, targetHeadYaw, 12, dt);
    extras.smoothJHeadPitch = THREE.MathUtils.damp(extras.smoothJHeadPitch, targetHeadPitch, 12, dt);
  }

  extras.jPelvis.position.set(0, extras.smoothJPelvisY, turnSign * -0.04 * movingBlend);
  extras.jPelvis.rotation.set(extras.smoothBodyRoll * 0.55 * movingBlend, 0, -extras.smoothBodyPitch * 0.25);

  // Lock Jockey Legs cleanly into Stirrup Irons via 2-bone IK (heels down, compact racing stirrups)
  const stirX = extras.stirrupAnchorL.position.x - rig.jockeyPivot.position.x - extras.jPelvis.position.x;
  const stirY = extras.stirrupAnchorL.position.y - rig.jockeyPivot.position.y - extras.jPelvis.position.y;
  for (const jLeg of [extras.jLegL, extras.jLegR]) {
    solveSagittal2BoneIK(0.015, -0.02, stirX, stirY, 0.405, 0.43, 1, _ikOut);
    const a1 = _ikOut[0];
    const a2 = _ikOut[1];
    jLeg.hip.rotation.z = a1 + Math.PI * 0.5;
    jLeg.knee.rotation.z = a2 - a1;
    jLeg.ankle.rotation.z = -0.04 - (a2 + Math.PI * 0.5);
  }

  rig.jockeyTorso.rotation.set(extras.smoothBodyRoll * 0.22 * movingBlend, extras.smoothJTorsoYaw, extras.smoothJTorsoCrouch);
  rig.jockeyHead.rotation.set(-extras.smoothBodyRoll * 0.18, extras.smoothJHeadYaw, extras.smoothJHeadPitch);

  // Arm IK targets positioned along the horse's neck crest / reins (in jockeyPivot space)
  const torsoZ = extras.smoothJTorsoCrouch;
  const shOffX = extras.jPelvis.position.x + 0.015 - Math.sin(torsoZ) * 0.40;
  const shOffY = extras.jPelvis.position.y + Math.cos(torsoZ) * 0.40;

  const baseHandX = 0.46 - reinBlend * 0.22 + movingBlend * Math.sin(p + 0.4) * (0.04 + sprintBlend * 0.03);
  const baseHandY = 0.14 + reinBlend * 0.11 + movingBlend * Math.cos(p + 0.4) * 0.025;

  const isLeftWhip = whipSide === 'left';
  extras.whipPivotL.visible = isLeftWhip;
  extras.whipPivotR.visible = !isLeftWhip;

  const armDamp = wu < 1 ? 38 : 22;
  const solveArm = (arm: JockeyArmRig, isWhipArm: boolean): number => {
    let hx = baseHandX;
    let hy = baseHandY;
    let abductOut = 0;

    if (isWhipArm && wu < 1) {
      // Crisp 3-stage whip swing: raise back -> explosive snap along flank -> recover
      const wx = shOffX - 0.12;
      const wy = shOffY + 0.24;
      const kx = shOffX - 0.34;
      const ky = shOffY - 0.26;
      let ax = hx;
      let ay = hy;
      let bx = wx;
      let by = wy;
      let pStage = 0;
      if (wu < 0.28) {
        pStage = smoothstep01(wu / 0.28);
      } else if (wu < 0.54) {
        ax = wx;
        ay = wy;
        bx = kx;
        by = ky;
        const u2 = (wu - 0.28) / 0.26;
        pStage = u2 * u2;
      } else {
        ax = kx;
        ay = ky;
        bx = hx;
        by = hy;
        pStage = smoothstep01((wu - 0.54) / 0.46);
      }
      hx = THREE.MathUtils.lerp(ax, bx, pStage);
      hy = THREE.MathUtils.lerp(ay, by, pStage);
      abductOut = Math.sin(Math.PI * wu) * 0.30;
    }

    solveSagittal2BoneIK(shOffX, shOffY, hx, hy, 0.30, 0.305, -1, _ikOut);
    const a1 = _ikOut[0];
    const a2 = _ikOut[1];
    const targetArmZ = a1 + Math.PI * 0.5 - torsoZ;
    const targetElbowZ = a2 - a1;
    const targetArmX = arm.side * 0.055 - arm.side * abductOut;

    if (arm.side === -1) {
      extras.smoothJArmLX = THREE.MathUtils.damp(extras.smoothJArmLX, targetArmX, armDamp, dt);
      extras.smoothJArmLZ = THREE.MathUtils.damp(extras.smoothJArmLZ, targetArmZ, armDamp, dt);
      extras.smoothJElbowL = THREE.MathUtils.damp(extras.smoothJElbowL, targetElbowZ, armDamp, dt);
      arm.shoulder.rotation.set(extras.smoothJArmLX, 0, extras.smoothJArmLZ);
      arm.elbow.rotation.set(0, 0, extras.smoothJElbowL);
      return torsoZ + extras.smoothJArmLZ - Math.PI * 0.5 + extras.smoothJElbowL;
    } else {
      extras.smoothJArmRX = THREE.MathUtils.damp(extras.smoothJArmRX, targetArmX, armDamp, dt);
      extras.smoothJArmRZ = THREE.MathUtils.damp(extras.smoothJArmRZ, targetArmZ, armDamp, dt);
      extras.smoothJElbowR = THREE.MathUtils.damp(extras.smoothJElbowR, targetElbowZ, armDamp, dt);
      arm.shoulder.rotation.set(extras.smoothJArmRX, 0, extras.smoothJArmRZ);
      arm.elbow.rotation.set(0, 0, extras.smoothJElbowR);
      return torsoZ + extras.smoothJArmRZ - Math.PI * 0.5 + extras.smoothJElbowR;
    }
  };

  const handSagittalL = solveArm(extras.jArmL, isLeftWhip);
  const handSagittalR = solveArm(extras.jArmR, !isLeftWhip);

  if (celebrateBlend > 0.001) {
    const wave = Math.sin(elapsedSec * 5.6);
    extras.jArmR.shoulder.rotation.x = THREE.MathUtils.lerp(extras.jArmR.shoulder.rotation.x, -0.22 + wave * 0.14, celebrateBlend);
    extras.jArmR.shoulder.rotation.z = THREE.MathUtils.lerp(extras.jArmR.shoulder.rotation.z, 1.90 + wave * 0.18, celebrateBlend);
    extras.jArmR.elbow.rotation.z = THREE.MathUtils.lerp(extras.jArmR.elbow.rotation.z, 0.40 + wave * 0.12, celebrateBlend);
  }

  // Flexible Whip Shaft + Trailing Popper Tip
  const activeHandSagittal = isLeftWhip ? handSagittalL : handSagittalR;
  const activeWhipPivot = isLeftWhip ? extras.whipPivotL : extras.whipPivotR;
  const activeWhipTip = isLeftWhip ? extras.whipTipL : extras.whipTipR;
  const activeSideZ = isLeftWhip ? -1 : 1;

  let ax0 = -0.85;
  let ay0 = -0.35;
  let bx0 = -0.85;
  let by0 = -0.35;
  let wp = 0;
  if (wu < 0.28) {
    bx0 = -0.25;
    by0 = 0.96;
    wp = smoothstep01(wu / 0.28);
  } else if (wu < 0.54) {
    ax0 = -0.25;
    ay0 = 0.96;
    bx0 = -0.78;
    by0 = -0.68;
    const u2 = (wu - 0.28) / 0.26;
    wp = u2 * u2;
  } else if (wu < 1) {
    ax0 = -0.78;
    ay0 = -0.68;
    bx0 = -0.85;
    by0 = -0.35;
    wp = smoothstep01((wu - 0.54) / 0.46);
  }

  _vWhipDirTarget
    .set(THREE.MathUtils.lerp(ax0, bx0, wp), THREE.MathUtils.lerp(ay0, by0, wp), 0)
    .normalize();
  extras.whipTipDir.lerp(_vWhipDirTarget, 1 - Math.exp(-16 * dt)).normalize();

  const shaftAngle = Math.atan2(_vWhipDirTarget.y, _vWhipDirTarget.x);
  const tipAngle = Math.atan2(extras.whipTipDir.y, extras.whipTipDir.x);
  let tipDelta = tipAngle - shaftAngle;
  while (tipDelta > Math.PI) tipDelta -= twoPi;
  while (tipDelta < -Math.PI) tipDelta += twoPi;
  tipDelta = THREE.MathUtils.clamp(tipDelta, -0.78, 0.78);

  const whipOutYaw = activeSideZ * (-0.28 - (wu < 1 ? 0.38 * Math.sin(Math.PI * wu) : 0));
  let targetWhipRotZ = shaftAngle - Math.PI * 0.5 - activeHandSagittal;
  if (celebrateBlend > 0.001) {
    targetWhipRotZ = THREE.MathUtils.lerp(targetWhipRotZ, -0.35 + Math.cos(elapsedSec * 5.6) * 0.14, celebrateBlend);
  }
  activeWhipPivot.rotation.set(0, whipOutYaw, targetWhipRotZ);
  activeWhipTip.rotation.set(0, 0, tipDelta);

  // Sync Taut Reins from live Bit Anchors to Jockey Gloves
  rig.bodyPivot.updateWorldMatrix(true, true);
  _invBodyWorld.copy(rig.bodyPivot.matrixWorld).invert();
  _invSaddleWorld.copy(extras.saddleAnchor.matrixWorld).invert();

  extras.bitAnchorL.getWorldPosition(_vKneeWorld);
  extras.jArmL.hand.getWorldPosition(_vAnkleWorld);
  orientSpanMesh(extras.reinL, _vKneeWorld, _vAnkleWorld, _invBodyWorld, 0.0055);

  extras.bitAnchorR.getWorldPosition(_vKneeWorld);
  extras.jArmR.hand.getWorldPosition(_vAnkleWorld);
  orientSpanMesh(extras.reinR, _vKneeWorld, _vAnkleWorld, _invBodyWorld, 0.0055);

  // Unused scratch guard (keeps _vStirL/_vStirR reserved for future stirrup leather micro-tilt)
  extras.stirrupAnchorL.getWorldPosition(_vStirL);
  extras.stirrupAnchorR.getWorldPosition(_vStirR);

  extras.animInitialized = true;
}

export const createHorse = buildHorseRig;
export const legacyHorse = buildHorseRig;
export const HorseAnimator = {
  update: updateHorseRigAnimation,
};
