import * as THREE from 'three';
import type { HorseSimState } from '../types/game';
import { Ghost, GHOST_STEP, ghostAt } from './ghost';
import { buildHorseRig, HorseRig, updateHorseRigAnimation } from './HorseMeshBuilder';
import { getRaceModelsSync } from './RaceModelLoader';
import type { TrackGeometryEngine } from './TrackGeometryEngine';

/** Only the lens of the live race looks at this layer: the big screen, the shadows and the finish photo never see a ghost. */
export const GHOST_LAYER = 1;

/** What is worn on the ghost; number cloth, hood and bandages only add clutter to something you look through. */
const WORN = ['body0', 'jockey0', 'hair', 'leather'];
/** From the post it runs on for this long while it dissolves. */
const RUN_OUT_SEC = 1.6;

const VERTEX = /* glsl */ `
  #include <common>
  #include <skinning_pars_vertex>
  #include <fog_pars_vertex>
  varying vec3 vN, vEye; varying vec2 vStrand;
  void main() {
    vStrand = uv;
    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    vN = transformedNormal; vEye = -mvPosition.xyz;
    #include <fog_vertex>
  }`;

const FRAGMENT = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform float uShow; uniform vec3 uCore, uRim; uniform sampler2D tStrand;
  varying vec3 vN, vEye; varying vec2 vStrand;
  void main() {
    #ifdef HAIR
      if (texture2D(tStrand, vStrand).a < .34) discard;
    #endif
    vec3 n = normalize(vN);
    float edge = pow(1. - abs(dot(n, normalize(vEye))), 1.7);
    // A little light from above keeps the shape of the muscles
    vec3 c = mix(uCore * (.72 + .4 * n.y), uRim, edge);
    float a = mix(.58, .95, edge) * uShow;
    #ifdef FOG_EXP2
      a *= .35 + .65 * exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #endif
    gl_FragColor = vec4(c, a);
    #include <colorspace_fragment>
  }`;

const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;
const _at = new THREE.Vector3();
const _own = new THREE.Vector3();
const _ray = new THREE.Vector3();
const _seen = new THREE.Vector3();

export interface GhostView {
  /** Race clock of the picture being drawn, between two steps of the simulation. */
  raceTimeSec: number;
  /** Real seconds since the last picture. */
  dt: number;
  camera: THREE.Camera;
  /** The player's horse as drawn. */
  player: HorseSimState;
  sink: number;
  /** False in the stalls, in the replay and while the winner is shown. */
  on: boolean;
}

/**
 * A friend's recorded run as a see-through horse and rider beside the player. It is a picture only: the simulation,
 * the cameras and the sound know nothing of it. The skeleton is that of any other runner, the materials are its own.
 */
export class GhostHorse {
  private readonly rig: HorseRig;
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly show = { value: 0 };
  private readonly end: { sec: number; distance: number; speedMs: number };
  private phase = 0;
  private clock = 0;

  /** The race models must be loaded. */
  constructor(private readonly scene: THREE.Scene, private readonly ghost: Ghost, private readonly track: TrackGeometryEngine, player: HorseSimState) {
    const sec = (ghost.trail.length - 1) * GHOST_STEP;
    const { distance } = ghostAt(ghost, sec);
    this.end = { sec, distance, speedMs: distance - ghostAt(ghost, sec - 1).distance };
    this.rig = buildHorseRig(player.profile, player.jockey, 1);
    this.dress();
    this.rig.root.visible = false;
    scene.add(this.rig.root);
  }

  /** Takes the runner's own meshes off the skeleton and puts the ghost's on. */
  private dress() {
    const { root, bodyPivot } = this.rig;
    const geometries = getRaceModelsSync()?.geometries;
    root.children.filter((o) => o !== bodyPivot).forEach((o) => root.remove(o));
    const worn = bodyPivot.children.filter((o): o is THREE.SkinnedMesh => (o as THREE.SkinnedMesh).isSkinnedMesh);
    worn.forEach((o) => bodyPivot.remove(o));
    const made = (core: string, hair: THREE.Texture | null, colorWrite: boolean) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        defines: hair ? { HAIR: '' } : {},
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          uShow: this.show,
          uCore: { value: new THREE.Color(core) },
          uRim: { value: new THREE.Color('#d6f4ff') },
          tStrand: { value: hair },
        },
        fog: true,
        transparent: true,
        toneMapped: false,
        side: THREE.DoubleSide,
        // First only the depth, then the colour of what lies in front: no legs and ribs showing through each other
        colorWrite,
        depthWrite: !colorWrite,
      });
      this.materials.push(m);
      return m;
    };
    const pair = (core: string, hair: THREE.Texture | null = null) => [made(core, hair, false), made(core, hair, true)];
    const skin = pair('#3f9be0');
    for (const from of worn) {
      if (!WORN.includes(from.name)) continue;
      // The rider is paler than the horse, or the two melt together from behind
      const use = from.name === 'jockey0' ? pair('#b4e2fa') : from.name === 'hair' ? pair('#6db9ee', (from.material as THREE.MeshStandardMaterial).map) : skin;
      // The middle level of detail is plenty for something half transparent
      const geometry = (from.name.endsWith('0') && geometries?.[from.name.replace('0', '1')]) || from.geometry;
      use.forEach((material, pass) => {
        const mesh = new THREE.SkinnedMesh(geometry, material);
        mesh.bindMode = THREE.DetachedBindMode;
        mesh.bind(from.skeleton, from.bindMatrix);
        mesh.boundingSphere = from.boundingSphere;
        mesh.layers.set(GHOST_LAYER);
        // Over the marks on the ground, under the dust
        mesh.renderOrder = 10 + pass;
        bodyPivot.add(mesh);
      });
    }
  }

  private runAt(sec: number) {
    const over = sec - this.end.sec;
    const at = ghostAt(this.ghost, sec);
    if (over > 0) at.distance = this.end.distance + this.end.speedMs * over;
    return at;
  }

  hide() {
    this.show.value = 0;
    this.rig.root.visible = false;
  }

  update(v: GhostView) {
    const { root } = this.rig;
    const t = v.raceTimeSec;
    const over = t - this.end.sec;
    if (!v.on || over > RUN_OUT_SEC) {
      this.hide();
      return;
    }
    // The trail has five points a second; the mean of two moments rounds off its corners
    const a = this.runAt(t - 0.1);
    const b = this.runAt(t + 0.1);
    const distance = (a.distance + b.distance) / 2;
    const lane = (a.lane + b.lane) / 2;
    const speedMs = clamp((b.distance - a.distance) / 0.2, 0, 22);
    const spot = this.track.sampleHorsePosition(distance, lane);
    root.position.set(spot.x, spot.y - v.sink, spot.z);
    root.rotation.y = -spot.headingRad;

    const ran = clamp(t - this.clock, 0, 0.1);
    this.clock = t;
    this.phase = (this.phase + (1.1 + ((speedMs * 3.6) / 65) * 1.6) * v.player.profile.morphology.strideFrequencyBias * ran) % 1;

    const wanted = this.clearOf(v, spot.headingRad) * smooth(distance, 6, 22) * (1 - smooth(over, 0, RUN_OUT_SEC));
    this.show.value += (wanted - this.show.value) * (1 - Math.exp(-v.dt * 7));
    root.visible = this.show.value > 0.02;
    if (!root.visible) return;
    const left = this.end.distance - distance;
    updateHorseRigAnimation(this.rig, {
      animState: left < 300 ? 'finish_drive' : 'cruise',
      stridePhase: this.phase,
      speedKmh: speedMs * 3.6,
      curvature: spot.curvature,
      jockeyLean: left < 300 ? 0.9 : 0.65,
      jockeyLookYaw: 0,
      jockeyCelebrate: 0,
      isWet: false,
      elapsedSec: t,
      lateralVelocity: ((b.lane - a.lane) * this.track.laneWidth) / 0.2,
      urging: left < 300 ? 0.9 : 0.2,
    });
  }

  /** 1 when it stands free, 0 when it covers the player's horse, or stands between it and the lens. */
  private clearOf(v: GhostView, heading: number): number {
    const p = v.player;
    const eye = v.camera.position;
    const fx = Math.cos(heading);
    const fz = Math.sin(heading);
    const { x, y, z } = this.rig.root.position;
    // Side by side is fine, inside each other is not
    const dx = x - p.worldX;
    const dz = z - p.worldZ;
    const along = Math.abs(dx * fx + dz * fz);
    const across = Math.abs(dz * fx - dx * fz);
    let clear = Math.max(smooth(along, 2.3, 3.6), smooth(across, 0.55, 1.15));
    _own.set(p.worldX, p.worldY + 1.4, p.worldZ);
    _ray.subVectors(_own, eye);
    const reach = _ray.length();
    _ray.divideScalar(Math.max(reach, 0.001));
    for (const k of [-1.2, 0, 1.2]) {
      _at.set(x + fx * k, y + 1.3, z + fz * k);
      _seen.subVectors(_at, eye);
      clear = Math.min(clear, smooth(_seen.length(), 1.6, 3.4));
      const deep = _seen.dot(_ray);
      // In front of the lens but not yet at the player's horse: how far off the line of sight?
      if (deep > 0 && deep < reach - 0.8) clear = Math.min(clear, 0.12 + 0.88 * smooth(_seen.addScaledVector(_ray, -deep).length(), 0.7, 1.5));
    }
    return clear;
  }

  /** Has the graphics chip build the two programs ahead of the race instead of at first sight. */
  prepare(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    this.rig.root.visible = true;
    renderer.compile(this.rig.root, camera, this.scene);
    this.rig.root.visible = false;
  }

  dispose() {
    this.scene.remove(this.rig.root);
    this.materials.forEach((m) => m.dispose());
    this.rig.dispose();
  }
}
