import { spentness } from './RaceSimulationEngine';
import * as THREE from 'three';
import { EquippedHorseGear, HorseSimState, RunningStyle, SurfaceType } from '../types/game';
import { sprayOn } from './Kickback';
import { Manners, mannersOf } from './afterRace';
import { BanterPose } from './BanterDirector';
import { buildHorseRig, HorseRig, updateHorseRigAnimation } from './HorseMeshBuilder';

/** Front-runners travel proud and high, closers low and long. */
const CARRIAGE: Record<RunningStyle, number> = { front_runner: 0.07, balanced: 0.02, stalker: -0.02, closer: -0.06 };
const SHADOW_METERS = 46;
const HALF_RATE_METERS = 78;

interface FieldPose {
  camera: THREE.Vector3;
  /** Race clock in seconds: whips and hands slow down together with the horses. */
  clock: number;
  remaining: number;
  wetness: number;
  /** Everybody gets a shadow and a full frame rate, as in the stalls and in a replay. */
  everyDetail: boolean;
  /** Rider whose own eyes the camera is looking through. */
  eyesOf?: string | null;
  /** Whoever has the poster taken at this moment. */
  composed?: string;
  /** Filled with where the nostrils are, for the breath in cold air. */
  muzzles?: Map<string, THREE.Vector3>;
  sink: number;
  surface: SurfaceType;
  talk?: (h: HorseSimState) => BanterPose;
}

/** The horses and riders on screen, posed from whatever state they are given: live race or tape. */
export class FieldRigs {
  readonly byId = new Map<string, HorseRig>();
  private readonly shadows = new Map<string, { meshes: THREE.Mesh[]; on: boolean }>();
  private readonly manners = new Map<string, Manners>();
  private frame = 0;

  constructor(
    scene: THREE.Scene,
    horses: readonly HorseSimState[],
    anisotropy: number,
    gearOf: (h: HorseSimState) => EquippedHorseGear | undefined,
    /** Numbers are written backwards for a picture that is shown mirrored. */
    mirrored = false
  ) {
    for (const h of horses) {
      const rig = buildHorseRig(h.profile, h.jockey, h.saddleNumber ?? h.gateNumber + 1, anisotropy, gearOf(h), {
        isPlayer: h.isPlayer,
        showNameplate: true,
        mirrored,
      });
      rig.root.position.set(h.worldX, h.worldY, h.worldZ);
      rig.root.rotation.y = -h.headingRad;
      const meshes: THREE.Mesh[] = [];
      rig.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.castShadow) meshes.push(o as THREE.Mesh);
      });
      scene.add(rig.root);
      this.byId.set(h.id, rig);
      this.shadows.set(h.id, { meshes, on: true });
    }
  }

  /** `only` poses one horse of the field again within the same frame. */
  pose(horses: readonly HorseSimState[], p: FieldPose, only?: string) {
    if (!only) this.frame += 1;
    for (const h of horses) {
      if (only && h.id !== only) continue;
      const rig = this.byId.get(h.id);
      if (!rig) continue;
      rig.jockeyHead.visible = h.id !== p.eyesOf;
      rig.root.position.set(h.worldX, h.worldY - p.sink, h.worldZ);
      rig.root.rotation.y = -h.headingRad;

      const dx = p.camera.x - h.worldX;
      const dz = p.camera.z - h.worldZ;
      const away = Math.hypot(dx, dz);
      // Nobody gallops through the lens, but a neighbour alongside it stays: only a horse the lens is really inside is dropped.
      const along = dx * Math.cos(h.headingRad) + dz * Math.sin(h.headingRad);
      const across = dz * Math.cos(h.headingRad) - dx * Math.sin(h.headingRad);
      const inside = Math.abs(along - 0.3) < 1.5 && Math.abs(across) < 0.42 && p.camera.y - h.worldY < 2.7;
      rig.root.visible = h.isPlayer || h.id === p.eyesOf || !inside;
      const shadow = this.shadows.get(h.id);
      const wanted = p.everyDetail || h.isPlayer || away <= SHADOW_METERS;
      if (shadow && shadow.on !== wanted) {
        shadow.on = wanted;
        for (const m of shadow.meshes) m.castShadow = wanted;
      }
      if (!p.everyDetail && !h.isPlayer && away > HALF_RATE_METERS && (this.frame + h.gateNumber) % 2 !== 0) continue;

      let manners: Manners | undefined;
      if (h.finished) {
        manners = this.manners.get(h.id) ?? mannersOf(h);
        this.manners.set(h.id, manners);
      }
      const talk = p.talk?.(h);
      updateHorseRigAnimation(rig, {
        animState: h.animState,
        stridePhase: h.stridePhase,
        speedKmh: h.speedKmh,
        curvature: h.curvature,
        jockeyLean: h.jockeyLean,
        jockeyLookYaw: h.jockeyLookYaw,
        jockeyCelebrate: h.jockeyCelebrate,
        isWet: p.wetness > 0.5,
        legLength: h.profile.morphology.legLength,
        bodyLength: h.profile.morphology.bodyLength,
        elapsedSec: p.clock,
        stamina: h.stamina,
        isCheckingRein: h.isCheckingRein,
        accelerationMs2: h.accelerationMs2,
        wetnessLevel: p.wetness,
        sprintRemaining: h.sprint.activeBoostRemaining,
        whipSide: h.whipSide ?? 'right',
        whipTriggerCount: h.whipTriggerCount ?? 0,
        headToHeadStretch: this.duelStretch(h, horses, p.remaining),
        carriage: CARRIAGE[h.profile.style],
        lateralVelocity: h.lateralVelocity,
        // A sulking horse throws its head about.
        horseLookYaw: h.ride.balk > 0 && !h.finished ? Math.sin(p.clock * 13) * 0.6 : talk?.horseLookYaw,
        horseTalk: h.ride.balk > 0 && !h.finished ? 1 : talk?.horseTalk,
        jockeyTaunt: talk?.jockeyTaunt,
        tauntSide: talk?.tauntSide,
        jockeyTalk: talk?.jockeyTalk,
        jockeySurprise: talk?.jockeySurprise,
        horseTongue: h.ride.burnout && !h.finished ? 1 : talk?.horseTongue,
        finished: h.finished,
        composed: p.composed === h.id,
        spent: h.finished ? spentness(h) : 0,
        urging: h.finished ? 0 : Math.min(1, Math.max(0, (h.pace.effort - 58) / 34)),
        ownEyes: h.id === p.eyesOf,
        jockeyGreet: h.jockeyGreet,
        stumble: h.stumble,
        sprayed: sprayOn(h, horses, p.surface, p.wetness),
        horseManner: manners?.horse,
        riderManner: manners?.rider,
      });
      if (p.muzzles && away < 60) {
        let at = p.muzzles.get(h.id);
        if (!at) p.muzzles.set(h.id, (at = new THREE.Vector3()));
        rig.root.updateMatrix();
        rig.noseAnchor.getWorldPosition(at);
      }
    }
  }

  /** How hard a horse stretches its neck against the one beside it, 0 to 1. */
  private duelStretch(h: HorseSimState, horses: readonly HorseSimState[], remaining: number): number {
    if (h.speedKmh < 42 || h.finished) return 0;
    let most = 0;
    for (const o of horses) {
      if (o === h || o.finished) continue;
      const along = Math.abs(h.distance - o.distance);
      const across = Math.abs(h.lane - o.lane);
      if (along < 2.6 && across <= 2.2) most = Math.max(most, (1 - along / 2.6) * (1 - across / 2.6));
    }
    return remaining < 450 ? Math.min(1, most * 1.28) : most;
  }

  draw(camera: THREE.PerspectiveCamera) {
    for (const rig of this.byId.values()) rig.updateLod?.(camera);
  }

  dispose() {
    for (const rig of this.byId.values()) rig.dispose();
  }
}
