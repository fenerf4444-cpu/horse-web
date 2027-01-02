import * as THREE from 'three';
import { CameraMode, HorseSimState, ReplayFrame, SurfaceType } from '../types/game';
import { CameraDirector, DirectorAngle } from './CameraDirector';
import { FieldRigs } from './FieldRigs';
import { RaceView } from './RaceView';
import { RaceEnvironment } from './RaceEnvironment';
import { NOSE_METERS, ReplayCut, ReplayPlayer, ReplayScope } from './ReplayPlayer';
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
  /** Counts the shots of a film. */
  shot: number;
  /** The film has reached the camera on the line. */
  mirror: boolean;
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
  [760, 'heli'], [620, 'tv'], [500, 'front'], [390, 'rail'], [280, 'crane'], [170, 'tv'], [55, 'front'],
];

/** A shot of the film: until how many metres from the post, from where, of whom, and how much slower than life. */
type Take = [until: number, angle: DirectorAngle, of?: 'leader', ramp?: number];
/** Metres from the post at which the lens on the line takes over and pans home with the first of them. */
const HOME = 30;
/** Metres of a ride in the saddle between two looks up from it. */
const RIDES = [42, 44, 46, 46, 54, 74];
/** The looks up from the saddle, last one first: the whole field, the stands on their feet, and once each from the air and for television. */
const LOOKS: [DirectorAngle, number][][] = [
  [['crane', 34], ['stands', 32], ['heli', 36], ['tv', 36]],
  [['tv', 34], ['stands', 32], ['heli', 36], ['crane', 36]],
  [['tv', 34], ['stands', 32], ['crane', 36], ['heli', 36]],
];
/** What a longer film sees before that; the helicopter and the stands come only once. */
const BEFORE: [DirectorAngle, number][] = [['front', 38], ['crane', 42], ['hero', 32], ['tv', 44], ['flyby', 36], ['rail', 36]];
/** A shot shorter than this would be a flicker. */
const SHORTEST = 26;

/** Cuts a film between two places of the race, from its end backwards. Most of it is seen from the saddle, mud, rain and all. */
function edit(from: number, to: number, atPost: boolean): Take[] {
  const looks = LOOKS[Math.floor(Math.random() * LOOKS.length)];
  const end = atPost ? HOME : to;
  const takes: Take[] = [];
  let at = end;
  for (let i = 0; at < from; i++) {
    const saddle = i % 2 === 0;
    const n = i >> 1;
    const [angle, metres]: [DirectorAngle, number] = saddle ? ['jockey', RIDES[Math.min(n, RIDES.length - 1)]] : (looks[n] ?? BEFORE[(n - looks.length) % BEFORE.length]);
    // What is left over at the start goes to the first shot
    if (from - at < SHORTEST && takes.length) break;
    takes.unshift([at, angle]);
    at += metres;
  }
  // It opens on the horse's back
  if (takes.length > 1 && takes[0][1] !== 'jockey') takes[0][1] = 'jockey';
  if (!atPost && takes.length) takes[takes.length - 1][0] = -Infinity;
  return takes.length ? takes : [[atPost ? HOME : -Infinity, 'jockey']];
}

/** The television replay of the last 100 metres: three pictures, and then the wide lens on the post as they come into it. */
const LINE_FILMS: Take[][] = [
  [[70, 'heli', 'leader'], [40, 'hero'], [11, 'front', 'leader']],
  [[72, 'arc'], [40, 'rail'], [11, 'front', 'leader']],
  [[72, 'crane'], [42, 'hooves'], [11, 'front', 'leader']],
];
/** How much of life's speed that replay has on average, for the length of its camera moves. */
const LINE_PACE = 0.48;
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
  onFrame?: (horses: readonly HorseSimState[], subject: HorseSimState, inSaddle: boolean) => void;
}

/** Where the line stands in the film's last picture, from 0 at the left to 1, and how much of the lens it uses. */
export const MIRROR_LINE = 0.34;
const MIRROR_ZOOM = 0.55;

const _focus = new THREE.Vector3();

/** Shows recorded frames on the race's own stage. Used right after the race and for saved replays alike. */
export class ReplayStage {
  readonly tape: ReplayPlayer;
  private autoCamera = true;
  private clock = 0;
  private covered = false;
  private takes: Take[] = [];
  private take = '';
  private shots = 0;
  private takeOf: 'player' | 'leader' = 'player';
  /** Seconds the finished tape has been standing on its last picture. */
  held = 0;

  constructor(private readonly p: StageParams) {
    this.tape = new ReplayPlayer(p.frames, p.distanceMeters, p.track.lastBendMeters, p.horses.find((h) => h.isPlayer)?.id);
  }

  /** Films the picked stretch with the camera, the speed and the horse the viewer had chosen. */
  startCut(cut: ReplayCut) {
    this.tape.start('cut', cut);
    this.takes = edit(...this.tape.stretch, this.tape.atPost);
    this.take = '';
    this.held = 0;
    this.p.director.endShot();
  }

  start(scope: ReplayScope, focus: 'player' | 'leader' = 'player') {
    this.tape.start(scope);
    this.takes = scope === 'line' ? LINE_FILMS[Math.floor(Math.random() * LINE_FILMS.length)] : edit(...this.tape.stretch, this.tape.atPost);
    this.take = '';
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
    this.p.director.uncue();
    this.tape.ramp = 1;
    this.p.director.linePan = 0;
    this.p.scene.rouse(0);
    this.p.scene.photoInnerPostGroup.visible = true;
    this.p.camera.clearViewOffset();
  }

  /** The film is among the crowd at this moment. */
  get stands(): boolean {
    return this.take !== '' && this.p.director.cuedAngle === 'stands';
  }

  /** The director cuts the film himself; the viewer has not picked a camera. */
  get directed(): boolean {
    return this.autoCamera;
  }

  /** The horse whose rider's eyes the picture is taken through, if it is. */
  get saddle(): HorseSimState | null {
    const { director, view } = this.p;
    if (this.autoCamera && this.take ? director.cuedAngle !== 'jockey' : director.mode !== 'jockey') return null;
    return (this.take ? this.takeOf : this.tape.focus) === 'leader' ? this.order()[0] : (view.horses.find((h) => h.isPlayer) ?? this.order()[0]);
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
    const remaining = this.tape.frame.leaderRemainingMeters;
    const cut = this.filming || this.tape.scope === 'line';
    if (this.take && !(cut && this.autoCamera)) {
      this.take = '';
      this.tape.ramp = 1;
      director.uncue();
    }
    const directed = cut && this.autoCamera && this.shoot(remaining, player, leader, horses);
    const subject = (directed ? this.takeOf : this.tape.focus) === 'leader' ? leader : player;
    if (this.autoCamera && !directed) director.mode = PROGRAMME.find(([m]) => remaining > m && this.tape.scope !== 'line')?.[1] ?? 'photofinish';

    // The finish-line lens stands behind the inner post, as the real one does; take the post out of its way.
    director.wideLine = this.tape.atPost;
    // Film and line meet: the lens picks the leader up thirty metres out and comes to rest as the nose does
    director.linePan = this.filming && this.tape.atPost ? Math.max(0, distanceMeters - leader.distance - NOSE_METERS) : 0;
    const stands = directed && director.cuedAngle === 'stands';
    scene.rouse(stands ? 1 : 0);
    const inSaddle = directed ? director.cuedAngle === 'jockey' : director.mode === 'jockey';
    scene.photoInnerPostGroup.visible = director.mode !== 'photofinish';
    camera.near = director.mode === 'photofinish' ? 1.6 : inSaddle ? 0.08 : 0.14;

    rigs.pose(horses, {
      camera: camera.position, clock: this.clock, remaining, wetness: this.p.wetness, everyDetail: true,
      eyesOf: inSaddle ? subject.id : null, sink: scene.hoofSink, muzzles: scene.muzzles, surface: this.p.surface,
    });
    scene.seenBy(inSaddle ? subject.id : null);
    _focus.set(subject.worldX, subject.worldY, subject.worldZ);
    if (stands || director.mode === 'photofinish') _focus.copy(scene.finishLinePos);
    scene.updateWeatherAndEffects(step, horses, _focus, true, undefined, true);
    director.update({
      camera, dt, player: subject, leader, runnerUp: order[1], track, raceDistance: distanceMeters, isReplay: true, field: horses,
      finishLinePos: scene.finishLinePos, finishLineHeading: scene.finishLineHeading,
    });
    // While the controls cover the lower part of an upright phone the picture is centred above them.
    // The film has no controls over it and goes in closer.
    if (this.filming && this.tape.atPost && director.mode === 'photofinish') {
      // They come from the right; two thirds of the picture are for whoever is beaten by a nose
      const z = MIRROR_ZOOM;
      camera.setViewOffset(camera.aspect, 1, camera.aspect * (0.5 - MIRROR_LINE * z), 0.53 - 0.5 * z, camera.aspect * z, z);
    } else if (this.filming && camera.aspect < 1 && !inSaddle && director.mode !== 'photofinish') camera.setViewOffset(camera.aspect, 1, camera.aspect * 0.12, 0.1, camera.aspect * 0.76, 0.76);
    else if (this.covered && camera.aspect < 0.85) camera.setViewOffset(camera.aspect, 1, 0, director.mode === 'jockey' ? 0.18 : 0.11, camera.aspect, 1);
    else camera.clearViewOffset();
    this.p.onFrame?.(horses, subject, inSaddle);
  }

  /** Gives the film its next shot when the race reaches it; false in the mirror on the line, which is a camera of its own. */
  private shoot(remaining: number, player: HorseSimState, leader: HorseSimState, field: readonly HorseSimState[]): boolean {
    const { director, track } = this.p;
    const i = this.takes.findIndex(([until]) => remaining > until);
    if (i < 0) {
      if (this.take) {
        director.uncue();
        this.shots += 1;
      }
      this.take = '';
      this.tape.ramp = 1;
      return false;
    }
    const [until, angle, of, ramp]: Take = this.takes[i];
    const id = `${until}`;
    if (id !== this.take) {
      this.take = id;
      this.tape.ramp = ramp ?? 1;
      // Still in the same saddle: no cut
      if (angle === 'jockey' && director.cuedAngle === 'jockey') return true;
      this.shots += 1;
      // Far behind the others the rider would be alone in every picture: then some of them belong to the winner
      this.takeOf = angle === 'jockey' ? 'player' : of ?? (leader.distance - player.distance > 30 && i % 2 ? 'leader' : 'player');
      const who = this.takeOf === 'leader' ? leader : player;
      director.cue(angle, Math.max(1.2, (remaining - Math.max(until, this.tape.stretch[1])) / Math.max(8, leader.speedMs) / (this.tape.scope === 'line' ? LINE_PACE : this.tape.ramp)), who, field, track);
    }
    return true;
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
      shot: this.shots, mirror: this.filming && this.tape.atPost && this.p.director.mode === 'photofinish',
      order: this.order().map((h) => ({ id: h.id, name: h.profile.name, silk: h.jockey.silkPrimary, isPlayer: h.isPlayer })),
    };
  }
}
