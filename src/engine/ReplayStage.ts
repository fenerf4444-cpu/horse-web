import * as THREE from 'three';
import { CameraMode, HorseSimState, ReplayFrame, SurfaceType } from '../types/game';
import { CameraDirector } from './CameraDirector';
import { FieldRigs } from './FieldRigs';
import { RaceView } from './RaceView';
import { RaceEnvironment } from './RaceEnvironment';
import { ReplayCut, ReplayPlayer, ReplayScope } from './ReplayPlayer';
import { TrackGeometryEngine } from './TrackGeometryEngine';

export interface ReplayHud {
  progress: number;
  /** Race seconds from one end of the bar to the other. */
  seconds: number;
  paused: boolean;
  speed: number;
  autoSpeed: boolean;
  scope: ReplayScope;
  focus: 'player' | 'leader';
  camera: CameraMode;
  autoCamera: boolean;
  raceTimeSec: number;
  remaining: number;
  /** Placing at this moment of the tape. */
  order: { id: string; name: string; silk: string; isPlayer: boolean }[];
}

export interface ReplayControls {
  restart: () => void;
  togglePause: () => void;
  /** `null` gives the speed back to the tape. */
  setSpeed: (speed: number | null) => void;
  seek: (frac: number) => void;
  nudge: (delta: -1 | 1) => void;
  setScope: (scope: ReplayScope) => void;
  setFocus: (focus: 'player' | 'leader') => void;
  /** Shows the whole race, stopped at the present picture, to pick a stretch from. */
  widen: () => { at: number; seconds: number };
  /** Controls lie over the lower part of the picture. */
  setCovered: (covered: boolean) => void;
  /** `null` gives the cameras back to the director. */
  setCamera: (mode: CameraMode | null) => void;
}

/** Metres left at which the director changes camera, first match wins. */
const PROGRAMME: [number, CameraMode][] = [
  [760, 'heli'], [620, 'rail'], [500, 'crane'], [390, 'front'], [280, 'low'], [170, 'rail'], [55, 'front'],
];

/** The same for the film of the last 400 metres, which is upright and wants the field in it. */
const CLIP_PROGRAMME: [number, CameraMode][] = [[330, 'crane'], [250, 'front'], [180, 'low'], [110, 'rail'], [13, 'front']];

/** The television replay: down in the grass, head on, and then the wide lens on the post as they come into it. */
const LINE_PROGRAMME: [number, CameraMode][] = [[66, 'low'], [40, 'rail'], [12, 'front']];
/** Seconds the picture stands still with the first nose on the line. */
export const LINE_HOLD = 2.6;

interface StageParams {
  frames: readonly ReplayFrame[];
  horses: readonly HorseSimState[];
  view: RaceView;
  rigs: FieldRigs;
  scene: RaceEnvironment;
  director: CameraDirector;
  camera: THREE.PerspectiveCamera;
  track: TrackGeometryEngine;
  distanceMeters: number;
  surface: SurfaceType;
  wetness: number;
  onFrame?: (horses: readonly HorseSimState[]) => void;
}

const _focus = new THREE.Vector3();

/** Shows recorded frames on the race's own stage. Used right after the race and for saved replays alike. */
export class ReplayStage {
  readonly tape: ReplayPlayer;
  private autoCamera = true;
  private clock = 0;
  private covered = false;
  /** Seconds the finished tape has been standing on its last picture. */
  held = 0;

  constructor(private readonly p: StageParams) {
    this.tape = new ReplayPlayer(p.frames, p.distanceMeters, p.track.lastBendMeters, p.horses.find((h) => h.isPlayer)?.id);
  }

  /** Films the picked stretch with the camera, the speed and the horse the viewer had chosen. */
  startCut(cut: ReplayCut) {
    this.tape.start('cut', cut);
    this.p.director.endShot();
  }

  start(scope: ReplayScope, focus: 'player' | 'leader' = 'player') {
    this.tape.start(scope);
    this.held = 0;
    this.tape.autoSpeed = true;
    this.tape.speed = 1;
    this.tape.focus = focus;
    this.autoCamera = true;
    const d = this.p.director;
    d.endShot();
    d.orbitAzimuth = 0.9;
    d.orbitElevation = 0.2;
    d.orbitDistance = 5;
    d.autoOrbitSpeed = 0;
  }

  readonly controls: ReplayControls = {
    restart: () => this.tape.restart(),
    togglePause: () => {
      if (this.tape.paused && this.tape.progress >= 1) this.tape.restart();
      else this.tape.paused = !this.tape.paused;
    },
    setSpeed: (speed) => {
      this.tape.autoSpeed = speed === null;
      if (speed !== null) this.tape.speed = Math.max(0.05, Math.min(4, speed));
      if (this.tape.progress < 1) this.tape.paused = false;
    },
    seek: (frac) => this.tape.seek(frac),
    nudge: (delta) => this.tape.nudge(delta),
    setScope: (scope) => this.tape.start(scope),
    widen: () => this.tape.widen(),
    setCovered: (covered) => {
      this.covered = covered;
    },
    setFocus: (focus) => (this.tape.focus = focus),
    setCamera: (mode) => {
      this.autoCamera = mode === null;
      if (mode) this.p.director.mode = mode;
      this.p.director.autoOrbitSpeed = 0;
    },
  };

  leave() {
    this.p.scene.photoInnerPostGroup.visible = true;
    this.p.camera.clearViewOffset();
  }

  /** The viewer dragged the picture: from now on the camera is theirs. */
  takeCamera() {
    this.autoCamera = false;
  }

  frame(dt: number) {
    const { view, rigs, scene, director, camera, track, distanceMeters } = this.p;
    const step = this.tape.advance(dt, view);
    this.clock += step;
    if (this.tape.progress >= 1) this.held += dt;
    const horses = view.horses;
    const order = this.order();
    const leader = order[0];
    const player = horses.find((h) => h.isPlayer) ?? leader;
    const subject = this.tape.focus === 'leader' ? leader : player;
    const remaining = this.tape.frame.leaderRemainingMeters;
    const programme = this.tape.scope === 'line' ? LINE_PROGRAMME : this.filming && remaining < 400 ? CLIP_PROGRAMME : PROGRAMME;
    if (this.autoCamera) director.mode = programme.find(([m]) => remaining > m)?.[1] ?? 'photofinish';

    // The finish-line lens stands behind the inner post, as the real one does; take the post out of its way.
    director.wideLine = this.tape.scope === 'line';
    scene.photoInnerPostGroup.visible = director.mode !== 'photofinish';
    camera.near = director.mode === 'photofinish' ? 1.6 : director.mode === 'jockey' ? 0.08 : 0.14;

    rigs.pose(horses, {
      camera: camera.position, clock: this.clock, remaining, wetness: this.p.wetness, everyDetail: true,
      eyesOf: director.mode === 'jockey' ? subject.id : null, sink: scene.hoofSink, surface: this.p.surface,
    });
    scene.seenBy(director.mode === 'jockey' ? subject.id : null);
    _focus.set(subject.worldX, subject.worldY, subject.worldZ);
    if (director.mode === 'photofinish') _focus.copy(scene.finishLinePos);
    scene.updateWeatherAndEffects(step, horses, _focus, true, undefined, true);
    director.update({
      camera, dt, player: subject, leader, runnerUp: order[1], track, raceDistance: distanceMeters, isReplay: true, field: horses,
      finishLinePos: scene.finishLinePos, finishLineHeading: scene.finishLineHeading,
    });
    // While the controls cover the lower part of an upright phone the picture is centred above them.
    // The film has no controls over it and goes in closer.
    if (this.filming) camera.setViewOffset(camera.aspect, 1, camera.aspect * 0.12, 0.1, camera.aspect * 0.76, 0.76);
    else if (this.covered && camera.aspect < 0.85) camera.setViewOffset(camera.aspect, 1, 0, director.mode === 'jockey' ? 0.18 : 0.11, camera.aspect, 1);
    else camera.clearViewOffset();
    this.p.onFrame?.(horses);
  }

  private get filming(): boolean {
    return this.tape.scope === 'clip' || this.tape.scope === 'cut';
  }

  private order(): HorseSimState[] {
    return [...this.p.view.horses].sort((a, b) => a.rank - b.rank);
  }

  hud(): ReplayHud {
    const t = this.tape;
    return {
      progress: t.progress, seconds: t.seconds, paused: t.paused, speed: t.speed, autoSpeed: t.autoSpeed, scope: t.scope, focus: t.focus,
      camera: this.p.director.mode, autoCamera: this.autoCamera,
      raceTimeSec: t.frame.raceTimeSec, remaining: Math.round(t.frame.leaderRemainingMeters),
      order: this.order().map((h) => ({ id: h.id, name: h.profile.name, silk: h.jockey.silkPrimary, isPlayer: h.isPlayer })),
    };
  }
}
