import * as THREE from 'three';
import { CameraMode, HorseSimState } from '../types/game';
import { RAIL_POST_METERS } from './environment/structures';
import { TrackGeometryEngine } from './TrackGeometryEngine';

// Module-scope reusable math helpers (Zero GC in render loop)
const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _viewDir = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _resetOffset = new THREE.Vector3();
const _step = new THREE.Vector3();
const _jockeyLookOffset = new THREE.Vector3();
const _side = new THREE.Vector3();
const _top = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export type CinematicShot =
  /** Close two-shot of a duel; `speaker` tells the lens whom to favour. */
  | { kind: 'overtake'; subject: HorseSimState; rival: HorseSimState; variant: number; speaker: () => HorseSimState | null }
  | { kind: 'break'; subject: HorseSimState; origin: THREE.Vector3; headingRad: number }
  | { kind: 'home'; subject: HorseSimState }
  /** The winner pulling up, the rider standing in the stirrups; `railAt` metres inside of it runs the rail. */
  | { kind: 'winner'; subject: HorseSimState; railAt: number }
  /** One horse at a time cantering past the stands. */
  | { kind: 'parade'; subject: HorseSimState }
  /** A drone that drops in over the course and flies along the stands, past the faces of the crowd. */
  | { kind: 'grandstand'; focus: THREE.Vector3; headingRad: number; seconds: number }
  /** From behind, with the rider's horse on its way into the starting stalls. */
  | { kind: 'loading'; focus: THREE.Vector3; headingRad: number; side: number }
  | { kind: 'gates'; focus: THREE.Vector3; headingRad: number; span: number }
  | { kind: 'wire'; focus: THREE.Vector3; headingRad: number; halfWidth: number; subject: HorseSimState };

/**
 * The flight past the stands, metres from the winning post and from the outer edge of the track:
 * along, out to the side, height; then the same for the point the lens looks at.
 */
const FLIGHT = [
  [-205, -34, 34, -120, 20, 7],
  [-168, -8, 15, -112, 24, 7],
  [-122, 4, 6.4, -92, 20, 5.6],
  [-76, 5.5, 5.4, -46, 20, 5.2],
  [-32, 3, 6.6, 2, 16, 5],
  [4, -9, 10, 62, -6, 2],
];
/** Where the drone is at `t` 0..1, on one smooth line through the points. */
function flight(t: number): number[] {
  const u = THREE.MathUtils.clamp(t, 0, 1) * (FLIGHT.length - 1);
  const i = Math.min(FLIGHT.length - 2, Math.floor(u));
  const f = u - i;
  const at = (k: number) => FLIGHT[THREE.MathUtils.clamp(k, 0, FLIGHT.length - 1)];
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return b.map((p, k) => p + 0.5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * p + 4 * c[k] - d[k] + f * (3 * (p - c[k]) + d[k] - a[k]))));
}

/** The part of that flight a film shows: close along the faces. */
const FLIGHT_FACES = [0.4, 0.6];

const HELD_ANGLES: ReadonlySet<CameraMode> = new Set(['heli', 'front', 'rail', 'low', 'crane']);
export type DirectorAngle = 'chase' | 'crane' | 'rail' | 'front' | 'heli' | 'low' | 'jockey' | 'drone' | 'tv' | 'hero' | 'hooves' | 'arc' | 'flyby' | 'stands';
/** Angles that are cameras of their own; the rest are framed by the director. */
const FULL_CAMERAS: Partial<Record<DirectorAngle, CameraMode>> = { chase: 'follow', jockey: 'jockey', drone: 'drone', tv: 'tv' };

/** Running order of the broadcast. Views from behind get the most air time because the player is riding in them. */
const BROADCAST: [DirectorAngle, number][] = [
  ['chase', 5], ['hero', 3.4], ['jockey', 5], ['arc', 5], ['flyby', 3.2], ['chase', 5], ['hooves', 3], ['crane', 5],
  ['tv', 4.5], ['rail', 4], ['jockey', 5], ['heli', 4.5], ['chase', 4], ['front', 3.6], ['low', 5], ['drone', 5],
];
const BROADCAST_FINAL: [DirectorAngle, number][] = [['low', 4], ['hero', 2.8], ['jockey', 5], ['tv', 4.5], ['front', 3.4], ['chase', 5], ['hooves', 2.4], ['crane', 4], ['jockey', 4], ['chase', 8]];
/** The same views in another order every race: it still opens behind the rider and never shows one twice in a row. */
function shuffled(order: [DirectorAngle, number][]): [DirectorAngle, number][] {
  const [first, ...rest] = order;
  const last = rest.pop()!;
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const out = [first];
  while (rest.length) out.push(...rest.splice(Math.max(0, rest.findIndex((r) => r[0] !== out[out.length - 1][0])), 1));
  return [...out, last];
}
/** Views in which left on the screen is not left for the rider. */
const SIDE_ON: ReadonlySet<DirectorAngle> = new Set(['rail', 'front', 'heli', 'tv', 'hero', 'hooves', 'arc', 'flyby']);

/** Metres inside the edge of the track at which the camera car runs. */
const RAIL_CAR = 1.45;
/** Seconds between the start of a wipe and the moment it covers the whole picture. */
const WIPE_LEAD = 0.2;

export class CameraDirector {
  public mode: CameraMode = 'follow';
  public reducedMotion = false;

  // 360 Free Orbit state (never affects horse world orientation!)
  public orbitAzimuth = 0.42; // radians relative to behind-horse
  public orbitElevation = 0.22; // radians
  public orbitDistance = 4.2;
  public autoOrbitSpeed = 0; // gentle auto-sweep during post-finish showcase or replay
  public pauseAutoOrbit = false;

  private currentPos = new THREE.Vector3();
  private currentLook = new THREE.Vector3();
  private currentFov = 54;
  /** Lean of the horse under the rider, so the eyes stay over the neck through a bend. */
  private seatRoll = 0;
  private currentRoll = 0;
  /** Where the rider's eyes are, in radians to the right of straight on, and what they are after. */
  private glance = 0;
  private glanceTo = 0;
  private glanceLeft = 2;
  /** The picture is shown the other way round, on courses that are raced clockwise. */
  public mirrored = false;
  /** The player's own look round with a finger, radians to the right on the screen and down. */
  public headYaw = 0;
  private headPitch = 0;
  private headHeld = false;
  private headRest = 0;
  private initialized = false;
  private lastActiveMode: CameraMode | null = null;
  private tvAngleTimer = 0;
  private tvSubMode = 0;
  private droneElapsed = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private shakeLength = 1;
  private shot: CinematicShot | null = null;
  private shotTime = 0;
  private shotLength = 1;
  private cutPending = false;
  private heading = 0;
  private favour = 0;
  private angle: DirectorAngle = 'chase';
  private cued = false;
  private angleLeft = 5;
  private angleIndex = 0;
  private readonly broadcast = shuffled(BROADCAST);
  private readonly broadcastFinal = shuffled(BROADCAST_FINAL);
  /** Height of the camera that stands beside the track. */
  private postHeight = 1.55;
  /** Seconds the angle has been on air, and how long it was meant to be: its camera moves from one end of that to the other. */
  private angleAge = 0;
  private angleLength = 5;
  /** Which side of the horse the camera is on: -1 is the inside of the track. */
  private angleSide = -1;
  /** Where the camera beside the track stands as the field goes past. */
  private readonly post = new THREE.Vector3();

  /** The picture was composed round the bunch as it is, so nothing of it may trail. */
  private framed = false;
  /** Metres by which somebody near is in front of the rider, for the camera that waits ahead of them all. */
  private lead = 0;

  /** 0..1, how far the chase view has risen over a horse behind the rider. */
  private lift = 0;

  /** Where the followed horse was last frame, so the camera can travel along with it. */
  private readonly carriedFrom = new THREE.Vector3();
  private carriedId = '';

  private queued: { shot: CinematicShot; seconds: number; wait: number } | null = null;
  private outroWiped = false;
  /** Goes up a moment before every directed cut, so the overlay can hide it behind a wipe. */
  public wipeSeq = 0;

  /** Turns the rider's head, or swings the camera round the horse in the outside views. */
  public turnHead(yaw: number, pitch: number) {
    this.headHeld = true;
    this.headYaw = THREE.MathUtils.clamp(this.headYaw + yaw, -2.1, 2.1);
    this.headPitch = THREE.MathUtils.clamp(this.headPitch + pitch, -0.35, 0.45);
  }
  /** The eyes go back to the course a moment after the finger is gone. */
  public releaseHead() {
    this.headHeld = false;
    this.headRest = 0.45;
  }
  private restHead(dt: number) {
    if (this.headHeld || (this.headRest -= dt) > 0) return;
    this.headYaw = THREE.MathUtils.damp(this.headYaw, 0, 5, dt);
    this.headPitch = THREE.MathUtils.damp(this.headPitch, 0, 5, dt);
  }

  /** Cuts to a directed shot for `seconds` of wall time, then back to the selected camera. */
  public playShot(shot: CinematicShot, seconds: number, wipe = shot.kind === 'overtake' || shot.kind === 'home' || shot.kind === 'wire') {
    if (wipe) {
      this.wipeSeq += 1;
      this.queued = { shot, seconds, wait: WIPE_LEAD };
    } else this.startShot(shot, seconds);
  }

  private startShot(shot: CinematicShot, seconds: number) {
    this.queued = null;
    this.shot = shot;
    this.shotTime = 0;
    this.shotLength = seconds;
    this.outroWiped = false;
  }

  public endShot() {
    this.queued = null;
    if (!this.shot) return;
    this.shot = null;
    this.cutPending = true;
  }

  /** The next picture is a new one: nothing glides over from the last. */
  public cut() {
    this.endShot();
    this.cutPending = true;
  }

  public get activeShot(): CinematicShot['kind'] | null {
    return this.shot?.kind ?? null;
  }

  /** 0-1: opens the lens when the race gets under the rider's skin. */
  public rush = 0;

  /** 0-1: how fast it feels right now; drives the wind, the streaks and the lens. */
  public thrill = 0;
  /** 0-1: the air in the rider's face. It comes in gusts, and picture and sound follow the same ones. */
  public wind = 0;
  /** 0-1: how hard the present gust is. */
  private gust = 0;
  private windClock = 0;
  /** 0-1: the horse is picking up speed at this moment. */
  public push = 0;
  private kicked = 0;
  private speedBefore = 0;
  private gaining = 0;

  /** The lens on the post takes in the whole width of the finish, not just the first two. */
  wideLine = false;
  /** Metres the winner's nose is still short of the line while the lens on it pans home with them; 0 looks square along the line. */
  linePan = 0;

  /** The horse answers: a stroke, a crack of the whip, the gates. */
  public kick(size: number) {
    this.kicked = Math.max(this.kicked, size);
  }

  /** Looking through the rider's eyes, chosen by hand or by the director. */
  public get pov(): boolean {
    return !this.shot && this.lastActiveMode === 'jockey' && (this.mode === 'jockey' || (this.mode === 'director' && this.angle === 'jockey'));
  }

  /** The camera that is really on air, whoever chose it. */
  public get onAir(): CameraMode {
    return this.lastActiveMode ?? this.mode;
  }

  private feel(player: HorseSimState, dt: number) {
    const rate = THREE.MathUtils.clamp((player.speedKmh - this.speedBefore) / Math.max(dt, 0.004), -20, 20);
    this.speedBefore = player.speedKmh;
    this.gaining += (rate - this.gaining) * Math.min(1, dt * 5);
    this.kicked = Math.max(0, this.kicked - dt * 0.9);
    const want = player.finished ? 0 : Math.max(this.kicked, THREE.MathUtils.clamp((this.gaining - 0.35) / 2.4, 0, 1));
    this.push += (want - this.push) * Math.min(1, dt * (want > this.push ? 7 : 1.7));
    const quick = THREE.MathUtils.smoothstep(player.speedKmh, 50, 70);
    const all = player.finished ? 0 : quick * 0.42 + this.push * 0.6 + (player.sprint.activeBoostRemaining > 0 ? 0.35 : 0) + this.rush * 0.15;
    this.thrill += (Math.min(1, all) - this.thrill) * Math.min(1, dt * 5);
    // Air never blows evenly: long swells with short, sharp gusts riding on them
    const w = (this.windClock += dt);
    const swell = 0.5 + 0.3 * Math.sin(w * 0.9) + 0.2 * Math.sin(w * 2.3 + 1.7);
    const burst = Math.max(0, Math.sin(w * 1.37 + 2 * Math.sin(w * 0.31))) ** 4;
    this.gust = Math.min(1, swell * 0.6 + burst * 0.6);
    this.wind = Math.min(1, this.thrill * (0.72 + 0.62 * this.gust));
  }

  /** 0..1 progress of the running shot. */
  public get shotProgress(): number {
    return this.shot ? Math.min(1, this.shotTime / this.shotLength) : 0;
  }

  /**
   * Moves the camera with the horse before any smoothing. What is left to smooth is the change of framing,
   * so the picture neither trails at a gallop nor trembles when the frame rate does.
   */
  private carry(h: HorseSimState, position: boolean) {
    _step.set(h.worldX, h.worldY, h.worldZ).sub(this.carriedFrom);
    if (this.carriedId === h.id && _step.lengthSq() < 9) {
      if (position) this.currentPos.add(_step);
      this.currentLook.add(_step);
    }
    this.carriedFrom.set(h.worldX, h.worldY, h.worldZ);
    this.carriedId = h.id;
  }

  private updateShot(camera: THREE.PerspectiveCamera, dt: number, halfTrack: number): boolean {
    if (this.queued && (this.queued.wait -= dt) <= 0) this.startShot(this.queued.shot, this.queued.seconds);
    if (!this.shot) return false;
    this.shotTime += dt;
    if (!this.outroWiped && this.shot.kind !== 'grandstand' && this.shot.kind !== 'loading' && this.shot.kind !== 'parade' && this.shotLength - this.shotTime < WIPE_LEAD) {
      this.outroWiped = true;
      this.wipeSeq += 1;
    }
    if (this.shotTime >= this.shotLength) {
      this.endShot();
      return false;
    }
    const t = this.shotTime / this.shotLength;
    const ease = t * t * (3 - 2 * t);
    const portrait = (camera.aspect || 1) < 0.85;
    const s = this.shot;
    let fov = 40;
    if (s.kind === 'overtake') {
      const a = s.subject;
      const b = s.rival;
      const h = a.headingRad;
      _forward.set(Math.cos(h), 0, Math.sin(h));
      _right.set(-Math.sin(h), 0, Math.cos(h));
      const rivalSide = b.lane >= a.lane ? 1 : -1;
      // Even variants keep the player in the foreground, odd ones the rival being passed.
      const camSide = s.variant % 2 === 0 ? -rivalSide : rivalSide;
      const near = camSide === rivalSide ? b : a;
      const talker = s.speaker();
      this.favour += ((talker === a ? -1 : talker === b ? 1 : 0) - this.favour) * Math.min(1, dt * 3.2);
      // The further apart the two horses, the wider the lens and the less it leans to one of them.
      const apart = THREE.MathUtils.clamp((Math.hypot(a.worldX - b.worldX, a.worldZ - b.worldZ) - 2.6) / 3, 0, 1);
      const lean = 0.5 + this.favour * (portrait ? 0.34 : 0.22) * (1 - apart);
      const ahead = (portrait ? 4.7 : 4.1) - ease * 0.7;
      const wide = (portrait ? 2.6 : 2.9) + ease * 0.35;
      _desiredPos
        .set(near.worldX, near.worldY + 1.72 + Math.sin(t * Math.PI) * 0.14, near.worldZ)
        .addScaledVector(_forward, ahead)
        .addScaledVector(_right, camSide * wide);
      _desiredLook.set(a.worldX + (b.worldX - a.worldX) * lean, a.worldY + (portrait ? 1.42 : 1.62), a.worldZ + (b.worldZ - a.worldZ) * lean);
      _desiredLook.addScaledVector(_forward, 0.75);
      fov = (portrait ? 54 - ease * 4 : 38 - ease * 3) + apart * 12;
    } else if (s.kind === 'break') {
      // Lens in the sand right in front of the stalls as the field explodes out of them.
      const h = s.headingRad;
      _forward.set(Math.cos(h), 0, Math.sin(h));
      _right.set(-Math.sin(h), 0, Math.cos(h));
      _desiredPos.copy(s.origin).addScaledVector(_forward, 8.2 + ease * 3.2).addScaledVector(_right, 2.1 - ease * 0.7);
      _desiredPos.y = s.origin.y + 0.5 + ease * 0.35;
      _desiredLook.set(s.subject.worldX, s.subject.worldY + (portrait ? 1.35 : 1.5), s.subject.worldZ).addScaledVector(_right, 0.25);
      fov = portrait ? 50 : 36;
    } else if (s.kind === 'home') {
      // Crane swoops down in front of the field as it straightens up for the stand.
      const a = s.subject;
      _forward.set(Math.cos(a.headingRad), 0, Math.sin(a.headingRad));
      _right.set(-Math.sin(a.headingRad), 0, Math.cos(a.headingRad));
      _desiredPos.set(a.worldX, a.worldY + 5.6 - ease * 4, a.worldZ).addScaledVector(_forward, 15 - ease * 7.5).addScaledVector(_right, -5 + ease * 2.4);
      _desiredLook.set(a.worldX, a.worldY + 1.35, a.worldZ).addScaledVector(_forward, -2);
      fov = portrait ? 54 : 42;
    } else if (s.kind === 'grandstand') {
      _forward.set(Math.cos(s.headingRad), 0, Math.sin(s.headingRad));
      _right.set(-Math.sin(s.headingRad), 0, Math.cos(s.headingRad));
      // It sets off gently and hangs over the track for as long as the caller is still talking
      const f = this.shotTime / s.seconds;
      const at = f < 1 ? f * (0.72 + 0.56 * f - 0.28 * f * f) : 1;
      const [along, side, high, ahead, aside, level] = flight(at);
      const on = Math.max(0, this.shotTime - s.seconds) * 1.6;
      _desiredPos.copy(s.focus).addScaledVector(_forward, along + on).addScaledVector(_right, halfTrack + side);
      _desiredPos.y = s.focus.y + high + Math.sin(this.shotTime * 0.9) * 0.12;
      _desiredLook.copy(s.focus).addScaledVector(_forward, ahead + on).addScaledVector(_right, halfTrack + aside);
      _desiredLook.y = s.focus.y + level;
      fov = portrait ? 66 : 54;
    } else if (s.kind === 'parade') {
      // From the infield, a little ahead of the horse, so the stands stand behind it
      const a = s.subject;
      _forward.set(Math.cos(a.headingRad), 0, Math.sin(a.headingRad));
      _right.set(-Math.sin(a.headingRad), 0, Math.cos(a.headingRad));
      const past = Math.min(1, this.shotTime / 7);
      _desiredPos.set(a.worldX, a.worldY + 1.35, a.worldZ).addScaledVector(_forward, 4.4 - past * 2.8).addScaledVector(_right, -(portrait ? 5.2 : 4.7));
      // The card lies over the lower part of an upright phone and beside the horse on a wide screen
      _desiredLook.set(a.worldX, a.worldY + (portrait ? 0.55 : 1.25), a.worldZ).addScaledVector(_forward, portrait ? 0.35 : -1.1);
      fov = portrait ? 56 : 40;
    } else if (s.kind === 'winner') {
      // Low in front of the horse and rising past its shoulder to the raised arm, the stands behind
      const a = s.subject;
      _forward.set(Math.cos(a.headingRad), 0, Math.sin(a.headingRad));
      _right.set(-Math.sin(a.headingRad), 0, Math.cos(a.headingRad));
      _desiredPos.set(a.worldX, a.worldY + 0.95 + ease * 0.75, a.worldZ).addScaledVector(_forward, 5.4 - ease * 1.9).addScaledVector(_right, -Math.max(0.5, Math.min(portrait ? 2.6 : 3.1, s.railAt - 0.5)));
      _desiredLook.set(a.worldX, a.worldY + (portrait ? 1.55 : 1.8) + ease * 0.12, a.worldZ).addScaledVector(_forward, 0.2);
      fov = portrait ? 50 : 36;
    } else if (s.kind === 'loading') {
      // Over the quarters of the last horse, sinking towards the doors as they fall shut
      _forward.set(Math.cos(s.headingRad), 0, Math.sin(s.headingRad));
      _right.set(-Math.sin(s.headingRad), 0, Math.cos(s.headingRad));
      // First the whole field on its way to the stalls, then down to the rider's own horse and its door
      const near = THREE.MathUtils.smoothstep(t, 0.3, 0.92);
      const off = s.side * (portrait ? 1.9 : 3.1);
      _desiredPos.copy(s.focus).addScaledVector(_forward, THREE.MathUtils.lerp(-17.5, portrait ? -8.2 : -6.9, near)).addScaledVector(_right, THREE.MathUtils.lerp(s.side * (portrait ? 5 : 8.5), off - s.side * 0.7, near));
      _desiredPos.y += THREE.MathUtils.lerp(4.3, 1.65, near);
      _desiredLook.copy(s.focus).addScaledVector(_forward, THREE.MathUtils.lerp(-4, -1.6, near)).addScaledVector(_right, s.side * THREE.MathUtils.lerp(1.4, 0.25, near));
      _desiredLook.y += THREE.MathUtils.lerp(1.1, 1.45, near);
      fov = portrait ? 58 : 46;
    } else if (s.kind === 'gates') {
      _forward.set(Math.cos(s.headingRad), 0, Math.sin(s.headingRad));
      _right.set(-Math.sin(s.headingRad), 0, Math.cos(s.headingRad));
      const slide = s.span * (0.32 - ease * 0.5);
      _desiredPos.copy(s.focus).addScaledVector(_forward, 6.4 - ease * 1.2).addScaledVector(_right, slide);
      _desiredPos.y += 2.15;
      _desiredLook.copy(s.focus).addScaledVector(_right, slide - s.span * 0.12);
      _desiredLook.y += 1.55;
      fov = portrait ? 52 : 40;
    } else {
      // Fixed lens beside the winning post, looking back up the straight at the drive to the line.
      _forward.set(Math.cos(s.headingRad), 0, Math.sin(s.headingRad));
      _right.set(-Math.sin(s.headingRad), 0, Math.cos(s.headingRad));
      _desiredPos
        .copy(s.focus)
        .addScaledVector(_forward, 7.5)
        .addScaledVector(_right, -(s.halfWidth - 0.6));
      _desiredPos.y = 1.25;
      _desiredLook.set(s.subject.worldX, s.subject.worldY + 1.4, s.subject.worldZ);
      // Long lens while the field is far away, widening as it thunders in.
      const dist = _desiredPos.distanceTo(_desiredLook);
      const half = portrait ? 3 / Math.max(0.4, camera.aspect) : 3;
      fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(half / Math.max(1, dist))), 13, portrait ? 60 : 44);
    }
    const snap = this.shotTime <= dt * 1.5;
    if (snap) {
      if ('subject' in s) this.carry(s.subject, false);
      this.currentPos.copy(_desiredPos);
      this.currentLook.copy(_desiredLook);
    } else {
      if ('subject' in s) this.carry(s.subject, s.kind === 'overtake' || s.kind === 'home' || s.kind === 'parade' || s.kind === 'winner');
      const k = 1 - Math.exp(-(s.kind === 'overtake' ? 7 : 14) * dt);
      this.currentPos.lerp(_desiredPos, k);
      this.currentLook.lerp(_desiredLook, k);
    }
    this.currentRoll = 0;
    this.currentFov = fov;
    camera.up.set(0, 1, 0);
    camera.position.copy(this.currentPos);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.lookAt(this.currentLook);
    return true;
  }

  public reset(pos: THREE.Vector3, headingRad: number) {
    _forward.set(Math.cos(headingRad), 0, Math.sin(headingRad));
    _resetOffset.set(0, 3.2, 0);
    this.currentPos.copy(pos).addScaledVector(_forward, -8).add(_resetOffset);
    _resetOffset.set(0, 1.4, 0);
    this.currentLook.copy(pos).addScaledVector(_forward, 6).add(_resetOffset);
    this.currentRoll = 0;
    this.droneElapsed = 0;
    this.lastActiveMode = null;
    this.initialized = true;
  }

  public triggerShake(intensity = 0.16, duration = 0.28) {
    if (this.reducedMotion) return;
    this.shakeIntensity = intensity;
    this.shakeTimer = duration;
    this.shakeLength = duration;
  }

  public adjustOrbit(deltaYaw: number, deltaPitch: number, deltaZoom = 0) {
    this.orbitAzimuth += deltaYaw;
    this.orbitElevation = THREE.MathUtils.clamp(this.orbitElevation + deltaPitch, 0.08, 1.15);
    this.orbitDistance = THREE.MathUtils.clamp(this.orbitDistance + deltaZoom, 2.6, 10.5);
  }

  /**
   * Computes authentic trackside Photo-Finish Wire framing perpendicular to the Finish Line
   * locked tightly onto the leader's lateral lane & nose height along the wire so noses fill the frame.
   */
  public computePhotoFinishPose(params: {
    leader: HorseSimState;
    track: TrackGeometryEngine;
    finishLinePos: THREE.Vector3;
    finishLineHeading: number;
    noseWorldPos?: THREE.Vector3;
  }) {
    const { leader, track, finishLinePos, finishLineHeading, noseWorldPos } = params;
    const finFwdX = Math.cos(finishLineHeading);
    const finFwdZ = Math.sin(finishLineHeading);
    const finRightX = -finFwdZ;
    const finRightZ = finFwdX;
    const halfW = track.config.trackWidth * 0.5;

    const targetX = noseWorldPos ? noseWorldPos.x : leader.worldX;
    const targetZ = noseWorldPos ? noseWorldPos.z : leader.worldZ;
    const noseY = noseWorldPos ? noseWorldPos.y : 1.44;

    // Project target lateral lane offset onto finish cross-axis so camera sits dead-perpendicular to wire
    const dx = targetX - finishLinePos.x;
    const dz = targetZ - finishLinePos.z;
    const leaderLat = dx * finRightX + dz * finRightZ;

    // Inner-rail unobstructed telephoto lens (photoInnerPostGroup is hidden during capture)
    const camSideOffset = Math.min(-(halfW + 0.9), leaderLat - 10.6);
    _desiredPos.set(
      finishLinePos.x + finRightX * camSideOffset,
      Math.max(1.36, noseY + 0.08),
      finishLinePos.z + finRightZ * camSideOffset
    );
    _desiredLook.set(
      finishLinePos.x + finRightX * leaderLat,
      Math.max(1.22, noseY - 0.04),
      finishLinePos.z + finRightZ * leaderLat
    );
  }

  /**
   * Instantly places the Three.js camera on the official Photo-Finish wire without damping
   * so single-frame winner snapshots are razor-sharp and locked on the winner's nose at x=50%.
   */
  public applyInstantPhotoFinishPose(
    camera: THREE.PerspectiveCamera,
    params: {
      leader: HorseSimState;
      track: TrackGeometryEngine;
      finishLinePos: THREE.Vector3;
      finishLineHeading: number;
      noseWorldPos?: THREE.Vector3;
    }
  ) {
    this.computePhotoFinishPose(params);
    camera.up.set(0, 1, 0);
    camera.position.copy(_desiredPos);
    camera.fov = 18.5;
    camera.updateProjectionMatrix();
    camera.lookAt(_desiredLook);
    camera.updateMatrixWorld(true);
  }

  /**
   * Instantly places the camera at a dramatic 3/4 front-side victory angle for Trophy Gallery snapshots.
   */
  public applyVictorySnapshotPose(camera: THREE.PerspectiveCamera, winner: HorseSimState) {
    const fwdX = Math.cos(winner.headingRad);
    const fwdZ = Math.sin(winner.headingRad);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    camera.up.set(0, 1, 0);
    camera.position.set(
      winner.worldX + fwdX * 3.15 + rightX * 2.45,
      winner.worldY + 1.82,
      winner.worldZ + fwdZ * 3.15 + rightZ * 2.45
    );
    camera.fov = 38;
    camera.updateProjectionMatrix();
    camera.lookAt(winner.worldX + fwdX * 0.25, winner.worldY + 1.38, winner.worldZ + fwdZ * 0.25);
    camera.updateMatrixWorld(true);
  }

  /**
   * The picture for the rider's poster: low before the horse's shoulder on the infield side, the head and the rider against the stands.
   * `railAt` metres inside of the horse runs the rail; `side` -1 is the infield.
   */
  public applyPosterPose(camera: THREE.PerspectiveCamera, horse: HorseSimState, side: number, railAt: number) {
    _forward.set(Math.cos(horse.headingRad), 0, Math.sin(horse.headingRad));
    _right.set(-Math.sin(horse.headingRad), 0, Math.cos(horse.headingRad));
    camera.up.set(0, 1, 0);
    camera.position
      .set(horse.worldX, horse.worldY + 1.0, horse.worldZ)
      .addScaledVector(_forward, 5.0)
      .addScaledVector(_right, side * (side < 0 ? Math.min(2.7, Math.max(0.7, railAt - 0.4)) : 2.7));
    camera.fov = 46;
    camera.near = 0.14;
    camera.updateProjectionMatrix();
    // The lettering has the lower third
    camera.lookAt(_desiredLook.set(horse.worldX, horse.worldY + 1.02, horse.worldZ).addScaledVector(_forward, 0.75));
    camera.updateMatrixWorld(true);
  }

  /** A film cuts to this angle for so long; until `uncue` nobody else chooses. */
  public cue(angle: DirectorAngle, seconds: number, player: HorseSimState, field: readonly HorseSimState[], track: TrackGeometryEngine) {
    const lat = track.laneToLateralOffset(player.lane);
    const covered = (side: number) =>
      field.some((o) => {
        const ahead = o.distance - player.distance;
        const across = (track.laneToLateralOffset(o.lane) - lat) * side;
        return o !== player && ahead > -2.2 && ahead < 6.5 && across > 0.3 && across < (angle === 'hero' ? 2.8 : 4.2);
      });
    const room = lat + track.config.trackWidth * 0.5 > 4.4;
    this.angleSide = !covered(1) ? 1 : -1;
    // With horses on both sides there is no place beside the rider: the picture is taken from above, or from the car behind the rail
    if ((angle === 'hero' || angle === 'hooves') && covered(1) && (covered(-1) || !room)) angle = room ? 'crane' : 'rail';
    if (angle === 'low') {
      this.angleSide = room && !this.crowded('low', -1, player, field, track) ? -1 : 1;
      if (this.crowded('low', this.angleSide, player, field, track)) angle = 'crane';
    }
    if (angle === 'arc' && this.crowded('arc', 1, player, field, track)) angle = 'heli';
    if (angle === 'flyby') this.plant(player, seconds, track);
    this.mode = 'director';
    this.cued = true;
    this.angle = angle;
    this.angleLength = seconds;
    this.angleAge = 0;
    this.cutPending = true;
  }
  /** Where the film's camera is, if one is on. */
  public get cuedAngle(): DirectorAngle | null {
    return this.cued ? this.angle : null;
  }
  public uncue() {
    if (this.cued) this.cutPending = true;
    this.cued = false;
    this.angleLeft = 0;
  }

  /**
   * Composes the picture round the rider and whoever gallops near: aims between them and returns the lens that just holds them.
   * Horses drop out of the group gradually, so the picture never jumps when one of them does.
   */
  private group(player: HorseSimState, field: readonly HorseSimState[], reach: number, aspect: number, min: number, max: number, margin = 1.16): number {
    this.framed = true;
    // An upright picture has room for the nearest only
    if (aspect < 0.85) reach *= 0.55;
    let lo = 0, hi = 0, near = 0, far = 0;
    const each = (run: (along: number, across: number) => void) => {
      for (const o of field) {
        const x = o.worldX - player.worldX, z = o.worldZ - player.worldZ;
        const along = x * _forward.x + z * _forward.z;
        const w = 1 - THREE.MathUtils.smoothstep(Math.abs(along), reach * 0.65, reach);
        if (w > 0) run(along * w, (x * _right.x + z * _right.z) * w);
      }
    };
    each((along, across) => {
      lo = Math.min(lo, along);
      hi = Math.max(hi, along);
      near = Math.min(near, across);
      far = Math.max(far, across);
    });
    _desiredLook
      .set(player.worldX, player.worldY + 1.15, player.worldZ)
      .addScaledVector(_forward, (lo + hi) / 2 + 0.4)
      .addScaledVector(_right, (near + far) / 2);
    _viewDir.subVectors(_desiredLook, _desiredPos).normalize();
    _side.crossVectors(_viewDir, UP).normalize();
    _top.crossVectors(_side, _viewDir);
    let wide = 0, tall = 0;
    const hold = (along: number, across: number) => {
      for (const end of [-1.5, 1.7]) {
        for (const high of [0, 2.5]) {
          _step.set(player.worldX, player.worldY + high, player.worldZ).addScaledVector(_forward, along + end).addScaledVector(_right, across).sub(_desiredPos);
          const deep = Math.max(1, _step.dot(_viewDir));
          wide = Math.max(wide, Math.abs(_step.dot(_side)) / deep);
          tall = Math.max(tall, Math.abs(_step.dot(_top)) / deep);
        }
      }
    };
    hold(0, 0);
    each(hold);
    const need = Math.max(tall, wide / aspect) * margin;
    // More of them than the lens can hold: then it stays with the rider
    const has = Math.tan(THREE.MathUtils.degToRad(max / 2));
    if (need > has) _desiredLook.lerp(_step.set(player.worldX, player.worldY + 1.15, player.worldZ), Math.min(1, (1 - has / need) * 1.6));
    return THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(need)), min, max);
  }

  /** Whether a horse stands between the rider and the camera that films from behind or swings round on this side. */
  private crowded(angle: DirectorAngle, side: number, player: HorseSimState, field: readonly HorseSimState[], track: TrackGeometryEngine): boolean {
    const lat = track.laneToLateralOffset(player.lane);
    return field.some((o) => {
      const ahead = o.distance - player.distance;
      const across = (track.laneToLateralOffset(o.lane) - lat) * side;
      return o !== player && (angle === 'low' ? ahead > -8.5 && ahead < -0.6 && across > -0.9 && across < 3.4 : ahead > -7 && ahead < 5 && across > 0.5 && across < 7.5);
    });
  }

  /** Puts the camera beside the track where this horse will come past. */
  private plant(player: HorseSimState, seconds: number, track: TrackGeometryEngine) {
    const halfW = track.config.trackWidth * 0.5;
    // Half way between two posts of the rail, so none of them fills the lens
    const gap = track.lapLength / Math.floor(track.lapLength / RAIL_POST_METERS);
    const arc = track.raceDistanceToArcS(player.distance + player.speedMs * seconds * 0.6);
    const spot = track.sampleHorsePosition((Math.floor(arc / gap) + 0.5) * gap - track.startArcS, 0);
    // On its tripod behind the rail, or in the grass at the foot of it with the hooves coming down on the lens
    const inGrass = Math.random() < 0.5;
    this.postHeight = inGrass ? 0.46 : 1.55;
    // Low down it stands on the racing side, with nothing between it and the hooves, if the horse leaves it room
    const clear = track.laneToLateralOffset(player.lane) + halfW > 2.6;
    if (inGrass && !clear) this.postHeight = 1.75;
    const across = -halfW + (inGrass && clear ? 0.45 : -1.1) - track.laneToLateralOffset(0);
    this.post.set(spot.x + spot.normalX * across, spot.y + this.postHeight, spot.z + spot.normalZ * across);
  }

  /** Picks the next broadcast angle; never leaves the rider looking at the race from the side while steering out of trouble. */
  private direct(dt: number, player: HorseSimState, final: boolean, field: readonly HorseSimState[], track: TrackGeometryEngine) {
    this.angleLeft -= dt;
    const busy = Math.abs(player.lateralVelocity) > 0.5 || player.blockedAhead;
    const halfW = track.config.trackWidth * 0.5;
    const lat = track.laneToLateralOffset(player.lane);
    /** Whether a horse stands between a camera on this side, a little ahead, and the rider. */
    const covered = (side: number) =>
      field.some((o) => {
        const ahead = o.distance - player.distance;
        const across = (track.laneToLateralOffset(o.lane) - lat) * side;
        return o !== player && ahead > -2.2 && ahead < 6.5 && across > -0.8 && across < 4.8;
      });
    // Is another horse standing between this angle's camera and the rider?
    const hidden = (angle: DirectorAngle) =>
      angle === 'hero' || angle === 'hooves'
        ? covered(this.angleSide)
        : angle === 'low'
        ? this.crowded('low', this.angleSide, player, field, track)
        : angle === 'arc'
        ? this.angleAge < 0.1 && this.crowded('arc', 1, player, field, track)
        : angle === 'rail' &&
          field.some((o) => {
            const ahead = o.distance - player.distance;
            return o !== player && o.lane < player.lane + 0.4 && Math.abs(ahead) < 2.6;
          });
    if (this.angleLeft > 0 && !(busy && SIDE_ON.has(this.angle)) && !hidden(this.angle)) return;
    const list = final ? this.broadcastFinal : this.broadcast;
    let next = list[this.angleIndex++ % list.length];
    // There has to be room for the camera between the horse and the rail
    this.angleSide = lat + halfW > 4.4 && !covered(-1) ? -1 : 1;
    if ((busy && SIDE_ON.has(next[0])) || hidden(next[0])) next = ['chase', 3];
    if (next[0] !== this.angle) this.cutPending = true;
    if (next[0] === 'flyby') this.plant(player, next[1], track);
    [this.angle, this.angleLeft] = next;
    this.angleLength = next[1];
    this.angleAge = 0;
  }

  /** Now and then a slow look at the horse alongside. Small and seldom: a view that keeps turning is a race that does not flow. */
  private look(dt: number, player: HorseSimState, remaining: number, field: readonly HorseSimState[], track: TrackGeometryEngine) {
    this.glanceLeft -= dt;
    const eyesFront =
      this.reducedMotion || player.finished || player.distance < 60 || remaining < 90 || player.blockedAhead || Math.abs(player.lateralVelocity) > 0.7 || Math.abs(player.jockeyLookYaw) > 0.05;
    if (eyesFront) {
      this.glanceTo = 0;
      this.glanceLeft = Math.max(this.glanceLeft, 1.2);
    } else if (this.glanceLeft <= 0) {
      if (this.glanceTo !== 0) {
        this.glanceTo = 0;
        this.glanceLeft = 7 + Math.random() * 6;
      } else {
        const lat = track.laneToLateralOffset(player.lane);
        let beside: HorseSimState | null = null;
        for (const o of field) {
          const ahead = o.distance - player.distance;
          if (o !== player && ahead > -2.6 && ahead < 5 && Math.abs(track.laneToLateralOffset(o.lane) - lat) < 7 && (!beside || Math.abs(ahead) < Math.abs(beside.distance - player.distance))) beside = o;
        }
        if (beside) this.glanceTo = (track.laneToLateralOffset(beside.lane) > lat ? 1 : -1) * (beside.distance > player.distance + 1 ? 0.16 : 0.24);
        this.glanceLeft = beside ? 1.6 + Math.random() * 0.6 : 3;
      }
    }
    this.glance = THREE.MathUtils.damp(this.glance, this.glanceTo, 2.2, dt);
  }

  public update(params: {
    camera: THREE.PerspectiveCamera;
    dt: number;
    player: HorseSimState;
    leader: HorseSimState;
    runnerUp?: HorseSimState;
    track: TrackGeometryEngine;
    finishLinePos: THREE.Vector3;
    finishLineHeading: number;
    raceDistance: number;
    isReplay?: boolean;
    isPostFinish?: boolean;
    /** The field, so the chase view can rise over a rival galloping between it and the rider. */
    field?: readonly HorseSimState[];
  }) {
    const {
      camera,
      dt,
      player,
      leader,
      runnerUp,
      finishLinePos,
      finishLineHeading,
      raceDistance,
      isReplay,
      isPostFinish,
    } = params;

    if (!this.initialized) {
      _resetOffset.set(player.worldX, player.worldY, player.worldZ);
      this.reset(_resetOffset, player.headingRad);
    }

    this.feel(player, dt);
    this.restHead(dt);
    const headYaw = this.headYaw * (this.mirrored ? -1 : 1);
    if (this.updateShot(camera, dt, params.track.config.trackWidth * 0.5)) return;

    // The horse yaws when it drifts; the camera follows the course line more calmly.
    const turn = Math.atan2(Math.sin(player.headingRad - this.heading), Math.cos(player.headingRad - this.heading));
    this.heading = this.cutPending || Math.abs(turn) > 1.2 ? player.headingRad : this.heading + turn * Math.min(1, dt * 6);
    const h = this.heading;
    _forward.set(Math.cos(h), 0, Math.sin(h));
    _right.set(-Math.sin(h), 0, Math.cos(h));

    const isSprinting = player.sprint.activeBoostRemaining > 0;
    const speedFrac = Math.max(0, Math.min(1, (player.speedKmh - 48) / 20));
    const remaining = raceDistance - player.distance;
    const camAspect = Math.max(0.42, camera.aspect || 1.6);
    const portraitFovBoost = camAspect < 0.85 ? Math.min(10, (0.85 - camAspect) * 24) : 0;
    // Picking up speed the horse draws away for a moment and the lens opens; then the camera catches it again.
    const boost = this.reducedMotion || isReplay ? 0 : this.push;
    let targetFov = 54 + portraitFovBoost;
    let posDamp = 7.5;
    let lookDamp = 9.5;
    let targetRoll = 0;
    let travels = true;

    this.angleAge += dt;
    this.framed = false;
    // Respect the selected camera mode across the entire track, including last 100m 360° replay
    let activeMode: CameraMode = this.mode;
    if (HELD_ANGLES.has(activeMode)) {
      if (this.angle !== activeMode) this.cutPending = true;
      this.angle = activeMode as DirectorAngle;
      activeMode = 'director';
    } else if (this.cued && activeMode === 'director') {
      activeMode = FULL_CAMERAS[this.angle] ?? 'director';
    } else if (activeMode === 'director') {
      if (!isReplay && (player.finished || isPostFinish)) activeMode = 'tv';
      else {
        this.direct(dt, player, player.pace.stretch, params.field ?? [], params.track);
        activeMode = FULL_CAMERAS[this.angle] ?? 'director';
      }
    }

    if (activeMode === 'follow' || activeMode === 'sprint') {
      // Chase camera: low and close enough to feel the speed, always on the sunlit side of the horse.
      const portrait = camAspect < 0.85;
      const sprintBlend = isSprinting || activeMode === 'sprint' ? 1 : 0;
      const halfW = params.track.config.trackWidth * 0.5;
      const lat = params.track.laneToLateralOffset(player.lane);
      // Duck under the start gate's crossbar until the horse is clear of it.
      let shadowed = 0;
      for (const o of params.field ?? []) {
        const back = player.distance - o.distance;
        if (o !== player && back > 1.6 && back < 9 && Math.abs(o.lane - player.lane) < 1.6) shadowed = 1;
      }
      this.lift += (shadowed - this.lift) * Math.min(1, dt * 1.8);
      const inGate = isPostFinish ? 0 : THREE.MathUtils.clamp(1 - player.distance / 9, 0, 1);
      const distBack = (portrait ? 4.9 : 4.6) + speedFrac * 0.35 + boost * 1.05 - sprintBlend * 0.5 - inGate * 1.9 - this.lift * 0.5;
      const height = (portrait ? 2.42 : 2.1) - sprintBlend * 0.3 - speedFrac * 0.18 - boost * 0.22 - inGate * 0.55 + this.lift * 1.9;
      const side = Math.max(-halfW + 0.35 - lat, portrait ? -0.95 : -1.5) * (1 - inGate * 0.7);

      _desiredPos
        .set(player.worldX, player.worldY + height, player.worldZ)
        .addScaledVector(_forward, -distBack)
        .addScaledVector(_right, side);
      _desiredLook
        .set(player.worldX, player.worldY + (portrait ? 1.02 : 1.3), player.worldZ)
        .addScaledVector(_forward, portrait ? 4.4 : 6)
        .addScaledVector(_right, side * 0.12);
      // Lean into the bend and into lane changes.
      targetRoll = this.reducedMotion
        ? 0
        : THREE.MathUtils.clamp(-player.curvature * 7.5 + player.lateralVelocity * 0.018, -0.06, 0.06);
      targetFov = Math.min(portrait ? 82 : 74, (portrait ? 60 : 50) + speedFrac * 6 + sprintBlend * 6 + boost * 11);
      posDamp = sprintBlend ? 11 : 9.5;
    } else if (activeMode === 'director') {
      const portrait = camAspect < 0.85;
      const halfW = params.track.config.trackWidth * 0.5;
      const lat = params.track.laneToLateralOffset(player.lane);
      _desiredPos.set(player.worldX, player.worldY, player.worldZ);
      _desiredLook.set(player.worldX, player.worldY + 1.3, player.worldZ);
      // Every shot moves while it is on air; one the viewer holds on to drifts back and forth
      const run = HELD_ANGLES.has(this.mode) ? 0.5 - 0.5 * Math.cos(this.angleAge * 0.45) : Math.min(1, this.angleAge / this.angleLength);
      const t = this.reducedMotion ? 0.5 : run * run * (3 - 2 * run);
      posDamp = 11;
      lookDamp = 13;
      if (this.angle === 'crane') {
        // Rises from the horse's quarters until the whole field and the gaps in it lie below.
        _desiredPos.addScaledVector(_forward, -9 - t * (portrait ? 2 : 3)).addScaledVector(_right, Math.max(0.6 - halfW - lat, -2.2 + t * 2.6));
        _desiredPos.y += 3.8 + t * (portrait ? 3.9 : 3.4);
        targetFov = this.group(player, params.field ?? [], 13, camAspect, portrait ? 42 : 30, portrait ? 66 : 56);
      } else if (this.angle === 'low') {
        // Hooves and flying turf, a hand above the ground.
        _desiredPos.addScaledVector(_forward, (portrait ? -5.8 : -5.4) + t * 0.9).addScaledVector(_right, this.angleSide * (2.3 - t * 0.8));
        _desiredPos.y += 0.75 + t * 0.3;
        _desiredLook.addScaledVector(_forward, 5);
        _desiredLook.y += 0.35;
        targetFov = (portrait ? 62 : 52) + boost * 9;
      } else if (this.angle === 'rail') {
        // Camera car hard against the inside rail: from the quarters up past the rider until the field comes towards it,
        // the posts whipping through the foreground.
        const across = RAIL_CAR + halfW + lat;
        const along = (-0.62 + t * 1.42) * Math.max(4.6, across * 0.95);
        _desiredPos.addScaledVector(_forward, along).addScaledVector(_right, -across);
        // High enough on the roof of the car for the rail to run below the horses, not across them
        _desiredPos.y += 2.5;
        _desiredLook.addScaledVector(_forward, 0.5);
        _desiredLook.y -= 0.22;
        if (!this.reducedMotion) {
          // The car bounces over the grass; the operator holds on to the horse
          const c = this.angleAge * player.speedMs * 0.55;
          _desiredPos.y += Math.sin(c * 1.9) * 0.012 + Math.sin(c * 4.7 + 1) * 0.007;
          targetRoll = Math.sin(c * 1.1) * 0.006;
        }
        targetFov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan((portrait ? 3.9 : 2.3) / Math.max(3.4, Math.hypot(along, across)))), 20, portrait ? 74 : 56);
        posDamp = 24;
        lookDamp = 16;
      } else if (this.angle === 'front') {
        // The head-on camera: a long lens up the track on a stand, the whole bunch pressed together and charging at it.
        let first = 0;
        for (const o of params.field ?? []) {
          const ahead = o.distance - player.distance;
          if (ahead < 34) first = Math.max(first, ahead);
        }
        this.lead += (first - this.lead) * (this.angleAge <= dt * 1.5 ? 1 : Math.min(1, dt * 1.5));
        const spot = params.track.sampleHorsePosition(player.distance + this.lead + 27 - t * 8, player.lane);
        _desiredPos.set(spot.x, spot.y + 3.1 - t * 0.9, spot.z).addScaledVector(_right, -lat * 0.5 - 0.8);
        targetFov = this.group(player, params.field ?? [], 15, camAspect, portrait ? 15 : 9, portrait ? 34 : 26, 1.1);
        lookDamp = 16;
      } else if (this.angle === 'hero') {
        // Low in front of the shoulder, looking up at the horse's head and the rider against the sky.
        _desiredPos.addScaledVector(_forward, 5.6 - t * 1.7).addScaledVector(_right, this.angleSide * (2.1 + t * 0.7));
        _desiredPos.y += 0.85 + t * 0.35;
        _desiredLook.addScaledVector(_forward, 0.7);
        _desiredLook.y += portrait ? 0.12 : 0.3;
        targetFov = portrait ? 54 : 38;
        posDamp = 16;
        lookDamp = 16;
      } else if (this.angle === 'hooves') {
        // Runs along beside the legs, then climbs to the rider.
        _desiredPos.addScaledVector(_forward, 0.6 + t * 2.4).addScaledVector(_right, this.angleSide * (portrait ? 4.6 : 3.9));
        _desiredPos.y += 0.42 + t * 0.6;
        _desiredLook.addScaledVector(_forward, 1.2);
        _desiredLook.y += -0.3 + t * 0.35;
        targetFov = portrait ? 56 : 42;
        posDamp = 16;
        lookDamp = 16;
      } else if (this.angle === 'arc') {
        // Swings from behind the horse around its outer shoulder until it comes towards the lens.
        const around = 0.75 + t * 1.75;
        const away = (portrait ? 6.6 : 6) + Math.sin(t * Math.PI) * 1.2;
        _desiredPos.addScaledVector(_forward, -Math.cos(around) * away).addScaledVector(_right, Math.sin(around) * away);
        _desiredPos.y += 3.1 - t * 1.4;
        _desiredLook.addScaledVector(_forward, 1.4 - t * 1.4);
        targetFov = portrait ? 58 : 46;
      } else if (this.angle === 'stands') {
        // Along the front rows while they shout the horses home
        const [along, side, high, ahead, aside, level] = flight(THREE.MathUtils.lerp(FLIGHT_FACES[0], FLIGHT_FACES[1], this.reducedMotion ? 0.5 : run));
        _forward.set(Math.cos(finishLineHeading), 0, Math.sin(finishLineHeading));
        _right.set(-Math.sin(finishLineHeading), 0, Math.cos(finishLineHeading));
        _desiredPos.copy(finishLinePos).addScaledVector(_forward, along).addScaledVector(_right, halfW + side);
        _desiredPos.y = finishLinePos.y + high;
        _desiredLook.copy(finishLinePos).addScaledVector(_forward, ahead).addScaledVector(_right, halfW + aside);
        _desiredLook.y = finishLinePos.y + level;
        targetFov = portrait ? 58 : 44;
        posDamp = 60;
        lookDamp = 60;
        travels = false;
      } else if (this.angle === 'flyby') {
        // Stands at the rail while the field storms up, past and away.
        _desiredPos.copy(this.post);
        const far = Math.hypot(player.worldX - this.post.x, player.worldZ - this.post.z);
        targetFov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan((portrait ? 4.6 : 2.9) / Math.max(3, far))), 14, portrait ? 68 : 56);
        posDamp = 60;
        lookDamp = 18;
        travels = false;
      } else {
        // Helicopter off the outside shoulder, coming down and drawing level, the lens closed on the bunch.
        const off = isReplay ? 0.8 : 1;
        _desiredPos.addScaledVector(_forward, (-9 + t * 8) * off).addScaledVector(_right, (10.5 - t * 1.5) * off);
        _desiredPos.y += (8.6 - t * 3.2) * off;
        targetFov = this.group(player, params.field ?? [], 12, camAspect, portrait ? 30 : 20, portrait ? 62 : 44);
      }
    } else if (activeMode === 'drone') {
      // Aerial Broadcast Drone: sweeping low-mid altitude gimbal tracking the pack & oval curves
      this.droneElapsed += dt;
      const partner = player.id !== leader.id ? leader : (runnerUp ?? leader);
      const focusX = player.worldX * 0.62 + partner.worldX * 0.38;
      const focusY = player.worldY * 0.62 + partner.worldY * 0.38;
      const focusZ = player.worldZ * 0.62 + partner.worldZ * 0.38;
      const sep = Math.hypot(partner.worldX - player.worldX, partner.worldZ - player.worldZ);

      let avgFwdX = Math.cos(player.headingRad) + Math.cos(partner.headingRad);
      let avgFwdZ = Math.sin(player.headingRad) + Math.sin(partner.headingRad);
      const fwdLen = Math.hypot(avgFwdX, avgFwdZ);
      if (fwdLen > 0.001) {
        avgFwdX /= fwdLen;
        avgFwdZ /= fwdLen;
      } else {
        avgFwdX = _forward.x;
        avgFwdZ = _forward.z;
      }
      const avgRightX = -avgFwdZ;
      const avgRightZ = avgFwdX;

      const sweepPhase = this.droneElapsed * (this.reducedMotion ? 0.14 : 0.32);
      const lateralArc = Math.sin(sweepPhase) * (6.2 + Math.min(8.5, sep * 0.20));
      const trailDist = 9.2 + Math.min(15.0, sep * 0.38) - Math.cos(sweepPhase * 0.75) * 2.2;
      const droneAltitude =
        4.6 +
        Math.min(3.5, sep * 0.12) -
        (isSprinting ? 0.9 : 0) +
        Math.sin(this.droneElapsed * 0.48) * (this.reducedMotion ? 0.20 : 0.55);

      _desiredPos.set(
        focusX - avgFwdX * trailDist + avgRightX * lateralArc,
        focusY + droneAltitude,
        focusZ - avgFwdZ * trailDist + avgRightZ * lateralArc
      );
      _desiredLook.set(
        focusX + avgFwdX * (4.0 + speedFrac * 2.0),
        focusY + 1.15,
        focusZ + avgFwdZ * (4.0 + speedFrac * 2.0)
      );

      targetFov = this.group(player, params.field ?? [], 16, camAspect, 34, 56 + portraitFovBoost, 1.3) + (isSprinting ? 2.5 : 0);
      // The course ahead of them belongs in the picture from up here
      _desiredLook.addScaledVector(_forward, 2.5);
      posDamp = 4.6;
      lookDamp = 5.8;
    } else if (activeMode === 'orbit360') {
      if (this.autoOrbitSpeed !== 0 && !this.pauseAutoOrbit && !this.reducedMotion) {
        this.orbitAzimuth += dt * this.autoOrbitSpeed;
      }
      // Free 360 orbit around target horse (world heading completely unaffected)
      const portraitDistMult = camAspect < 0.85 ? 1 + (0.85 - camAspect) * 2.2 : 1.0;
      const effDist = this.orbitDistance * portraitDistMult;
      const angle = h + Math.PI + this.orbitAzimuth;
      const horiz = Math.cos(this.orbitElevation) * effDist;
      const vert = Math.sin(this.orbitElevation) * effDist;
      _desiredPos.set(
        player.worldX + Math.cos(angle) * horiz,
        player.worldY + 1.18 + vert,
        player.worldZ + Math.sin(angle) * horiz
      );
      _desiredLook.set(player.worldX, player.worldY + 1.22, player.worldZ);
      targetFov = (isReplay ? 47 : 49) + portraitFovBoost;
      posDamp = 12;
      lookDamp = 14;
    } else if (activeMode === 'jockey') {
      // Through the rider's goggles: over the crest, between the ears, both fists on the reins in the picture.
      const portrait = camAspect < 0.85;
      const crouch = THREE.MathUtils.clamp(player.jockeyLean, 0, 1);
      const { legLength = 1, bodyLength = 1 } = player.profile.morphology;
      const forward = ((player.isCheckingRein ? 0.33 : 0.4 + crouch * 0.04) + (isSprinting ? 0.03 : 0)) * THREE.MathUtils.lerp(1, bodyLength, 0.7);
      const eyeHeight = ((player.isCheckingRein ? 2.2 : 2.14 - crouch * 0.03) - (isSprinting ? 0.03 : 0)) * THREE.MathUtils.lerp(1, legLength, 0.7);

      // A good rider's back and knees take up the gallop: the horizon all but stands still and the horse works under it.
      // What is left is a slow breath of the stride, never a shake
      const strideRad = player.stridePhase * Math.PI * 2;
      const motionScale = (this.reducedMotion ? 0.2 : 1.0) * THREE.MathUtils.smoothstep(player.speedKmh, 8, 48) * (1 + boost * 0.2);
      // When the horse goes, the rider is left behind for a moment, then folds down over the neck
      const thrown = this.reducedMotion || isReplay ? 0 : THREE.MathUtils.clamp(this.gaining, -2, 4) * 0.022;
      const drop = (Math.sin(strideRad) * 0.014) * motionScale;
      const surge = Math.cos(strideRad) * 0.012 * motionScale;
      const sway = Math.sin(strideRad * 0.5) * 0.008 * motionScale;

      // A gust takes hold of the head: a fine tremble, never a rattle
      const buffet = this.reducedMotion || isReplay ? 0 : this.wind * this.gust * 0.0006;
      const shiver = (Math.sin(this.windClock * 41) + 0.7 * Math.sin(this.windClock * 67 + 1.3)) * buffet;
      const tug = Math.sin(this.windClock * 5.3) * buffet * 1.6;

      const bank = Math.atan((player.speedMs * player.speedMs * player.curvature) / 9.81) * 0.62;
      const lean = THREE.MathUtils.clamp(player.lateralVelocity, -4, 4) * 0.035 - THREE.MathUtils.clamp(bank, -0.22, 0.22);
      this.seatRoll = this.lastActiveMode === 'jockey' ? THREE.MathUtils.damp(this.seatRoll, lean, 5, dt) : lean;

      _desiredPos
        .set(player.worldX, player.worldY, player.worldZ)
        .addScaledVector(_forward, forward + surge - thrown + boost * 0.05)
        .addScaledVector(_right, sway + Math.sin(this.seatRoll) * eyeHeight * (portrait ? 0.35 : 0.6));
      _desiredPos.y += eyeHeight * Math.cos(this.seatRoll) + drop + shiver * 0.5 - boost * 0.05;

      const apexAnticipation = -player.curvature * 5.0;
      this.look(dt, player, isReplay ? 0 : remaining, params.field ?? [], params.track);
      const lookAngle = h + this.glance * (portrait ? 0.62 : 0.85) + headYaw + ((headYaw === 0 ? player.jockeyLookYaw * 1.15 : 0) + apexAnticipation) * (portrait ? 0.4 : 0.8) + Math.sin(strideRad * 0.5 + 0.6) * 0.001 * motionScale + tug * 0.6;
      // Eyes on the horses ahead; the nod of the head lags a little behind the seat
      const nod = Math.sin(strideRad - 0.9) * 0.022 * motionScale;
      const lookPitchDrop = (portrait ? -4.6 : isReplay ? -3.9 : -2.95) + nod + shiver * 7 - this.headPitch * 18;
      _jockeyLookOffset.set(Math.cos(lookAngle) * 18.5, lookPitchDrop, Math.sin(lookAngle) * 18.5);
      _desiredLook.copy(_desiredPos).add(_jockeyLookOffset);

      targetRoll = this.reducedMotion
        ? 0
        : THREE.MathUtils.clamp(-player.curvature * 16.0 - player.lateralVelocity * 0.032, -0.14, 0.14) + sway * 0.2 + tug + this.glance * 0.05;
      targetFov = (portrait ? 74 : 60) + speedFrac * 5.0 + (isSprinting ? 5.0 : 0) + boost * 11;
      posDamp = 32;
      lookDamp = 26;
    } else if (activeMode === 'tv') {
      // Inner-Rail Stadium TV Broadcast Director: shoots from the inside rail looking outward
      // across the track so the packed grandstands, floodlights, and finish arch frame the runners.
      this.tvAngleTimer -= dt;
      if (this.tvAngleTimer <= 0) {
        this.tvAngleTimer = isPostFinish ? 3.4 : remaining < 350 ? 4.8 : 6.4;
        this.tvSubMode = (this.tvSubMode + 1) % 4;
      }

      const partner = player.id !== leader.id ? leader : (runnerUp ?? leader);
      // Both horses while they fit in the picture; when they do not, the rider's own horse stays in it
      const apart = Math.hypot(partner.worldX - player.worldX, partner.worldZ - player.worldZ);
      const room = (camera.aspect || 1.6) < 0.85 ? 3 : 9;
      const share = Math.min(0.5, room / Math.max(0.01, apart));
      const midX = THREE.MathUtils.lerp(player.worldX, partner.worldX, share);
      const midY = THREE.MathUtils.lerp(player.worldY, partner.worldY, share);
      const midZ = THREE.MathUtils.lerp(player.worldZ, partner.worldZ, share);
      const sep = Math.min(apart, room * 2);

      // Average forward heading without ±PI wrap discontinuity
      let avgFwdX = Math.cos(player.headingRad) + Math.cos(partner.headingRad);
      let avgFwdZ = Math.sin(player.headingRad) + Math.sin(partner.headingRad);
      const fwdLen = Math.hypot(avgFwdX, avgFwdZ);
      if (fwdLen > 0.001) {
        avgFwdX /= fwdLen;
        avgFwdZ /= fwdLen;
      } else {
        avgFwdX = _forward.x;
        avgFwdZ = _forward.z;
      }
      // Outward normal (+avgRight = outer grandstand side; -avgRight = inner rail side)
      const avgRightX = -avgFwdZ;
      const avgRightZ = avgFwdX;
      const halfW = params.track.config.trackWidth * 0.5;

      const aspect = Math.max(0.45, camera.aspect || 1.6);
      const portraitBoost = aspect < 0.85 ? (0.85 - aspect) * 14 : 0;
      const baseFov = THREE.MathUtils.clamp((sep > 34 ? 42 : sep > 16 ? 37 : 32) + portraitBoost, 30, 48);
      const sepExpand = THREE.MathUtils.clamp(sep * 0.24, 0, 5.8);

      // Camera sits cleanly inside the inner rail (between halfW+3.4m and halfW+10.8m from centerline,
      // well clear of the infield tote board at halfW+14m) looking outward toward the grandstands.
      const innerRailClearance = halfW + 4.4 + sepExpand;

      _desiredLook.set(midX + avgFwdX * 1.1, midY + 1.32, midZ + avgFwdZ * 1.1);
      targetFov = baseFov;
      lookDamp = 7.8;

      // In a replay the live distance is already spent, so the pack itself must be near the post.
      const nearPost = Math.hypot(midX - finishLinePos.x, midZ - finishLinePos.z) < 215;
      if (remaining < 210 && nearPost && !isPostFinish && sep < 34) {
        // Final Stretch Inner-Rail Finish Tower Pan (grandstands & finish banner directly behind horses)
        const finFwdX = Math.cos(finishLineHeading);
        const finFwdZ = Math.sin(finishLineHeading);
        const finRightX = -finFwdZ;
        const finRightZ = finFwdX;
        const innerDist = halfW + 7.2 + Math.min(3.2, sep * 0.12);
        _desiredPos.set(
          finishLinePos.x + finFwdX * 14.5 - finRightX * innerDist,
          midY + 4.2 + Math.min(1.6, sep * 0.05),
          finishLinePos.z + finFwdZ * 14.5 - finRightZ * innerDist
        );
        const distToPack = Math.hypot(_desiredPos.x - midX, _desiredPos.z - midZ);
        const autoTeleFov = THREE.MathUtils.clamp(
          THREE.MathUtils.radToDeg(2 * Math.atan((sep * 0.65 + 4.8) / Math.max(12, distToPack * aspect))),
          24,
          44
        );
        targetFov = Math.min(autoTeleFov, this.group(player, params.field ?? [], 12, camAspect, 16, 44));
        posDamp = 4.8;
        travels = false;
      } else if (this.tvSubMode === 0) {
        // Inner-rail broadside tracking dolly (horses foreground, full grandstand towering behind)
        const innerDist = Math.min(halfW + 10.6, innerRailClearance + 2.8);
        _desiredPos.set(
          midX - avgRightX * innerDist + avgFwdX * (3.2 + sep * 0.14),
          midY + 3.1 + sepExpand * 0.24,
          midZ - avgRightZ * innerDist + avgFwdZ * (3.2 + sep * 0.14)
        );
        posDamp = 6.2;
      } else if (this.tvSubMode === 1) {
        // Inner-rail front three-quarter telephoto pan (horses charging diagonally toward inner lens)
        const innerDist = Math.min(halfW + 10.4, innerRailClearance + 1.6);
        const leadAhead = 11.5 + sep * 0.42;
        _desiredPos.set(
          midX - avgRightX * innerDist + avgFwdX * leadAhead,
          midY + 4.2 + sepExpand * 0.26,
          midZ - avgRightZ * innerDist + avgFwdZ * leadAhead
        );
        targetFov = Math.max(29, baseFov - 2);
        posDamp = 5.4;
      } else if (this.tvSubMode === 2) {
        // High inner-rail stadium mast angle looking across track & crowd
        const innerDist = Math.min(halfW + 10.8, innerRailClearance + 3.2);
        _desiredPos.set(
          midX - avgRightX * innerDist - avgFwdX * (4.8 + sep * 0.18),
          midY + 5.8 + sepExpand * 0.28,
          midZ - avgRightZ * innerDist - avgFwdZ * (4.8 + sep * 0.18)
        );
        targetFov = Math.min(46, baseFov + 2);
        posDamp = 5.2;
      } else {
        // Low-angle inner-rail sprint whip-pan (dramatic silhouette against bright grandstand & turf)
        const innerDist = halfW + 3.6 + sepExpand * 0.72;
        _desiredPos.set(
          midX - avgRightX * innerDist + avgFwdX * (6.8 + sep * 0.22),
          midY + 2.35 + sepExpand * 0.16,
          midZ - avgRightZ * innerDist + avgFwdZ * (6.8 + sep * 0.22)
        );
        posDamp = 5.8;
      }
      // The operator closes the lens until the bunch fills the picture
      if (travels) targetFov = Math.min(targetFov, this.group(player, params.field ?? [], 12, camAspect, 16, 48, 1.1));
    } else {
      // Photo-Finish Wire Camera: crisp tight telephoto frame perpendicular to the Finish Post
      this.computePhotoFinishPose({
        leader,
        track: params.track,
        finishLinePos,
        finishLineHeading,
      });
      travels = false;
      // From up in the judge's box, still square to the line, nothing on the infield hides the legs.
      if (isReplay) _desiredPos.y += 2.7;
      if (this.wideLine && camAspect < 1) {
        // An upright screen is narrow: the lens steps back to get the same stretch of track in
        const back = Math.hypot(_desiredPos.x - _desiredLook.x, _desiredPos.z - _desiredLook.z);
        _desiredPos.x += ((_desiredPos.x - _desiredLook.x) / back) * 3.5;
        _desiredPos.z += ((_desiredPos.z - _desiredLook.z) / back) * 3.5;
        _desiredPos.y += 0.8;
      }
      const across = Math.hypot(_desiredPos.x - _desiredLook.x, _desiredPos.z - _desiredLook.z);
      _desiredLook.x -= Math.cos(finishLineHeading) * this.linePan;
      _desiredLook.z -= Math.sin(finishLineHeading) * this.linePan;
      // They keep their size in the picture while they come nearer, growing a little as the line does
      const reach = across / Math.hypot(across, this.linePan * 0.85);
      // Wide enough for about eight metres of track at the line, whatever shape the screen has.
      targetFov = isReplay ? THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan((this.wideLine ? 7.5 : 4) / camAspect / across) * reach), this.linePan > 0 ? 9 : 24, this.wideLine ? 74 : 58) : 19.5;
      posDamp = this.linePan > 0 ? 24 : isReplay ? 5 : 42;
      lookDamp = posDamp;
    }

    if (Math.abs(this.headYaw) > 0.002 && (activeMode === 'follow' || activeMode === 'sprint')) {
      // Looking right from behind the horse means swinging round to its left
      const c = Math.cos(headYaw), sn = Math.sin(headYaw);
      for (const v of [_desiredPos, _desiredLook]) {
        const x = v.x - player.worldX, z = v.z - player.worldZ;
        v.x = player.worldX + x * c - z * sn;
        v.z = player.worldZ + x * sn + z * c;
      }
      posDamp = 14;
      lookDamp = 14;
    }

    if (travels) {
      // Framing was composed with the camera trailing a little at speed; keep that distance.
      if (activeMode !== 'orbit360' && activeMode !== 'jockey' && !this.framed) {
        _desiredPos.addScaledVector(_forward, -player.speedMs / posDamp);
        _desiredLook.addScaledVector(_forward, -player.speedMs / lookDamp);
      }
      this.carry(player, true);
    } else this.carriedId = '';

    const modeSwitched =
      this.lastActiveMode !== null &&
      this.lastActiveMode !== activeMode &&
      !(
        (this.lastActiveMode === 'follow' || this.lastActiveMode === 'sprint') &&
        (activeMode === 'follow' || activeMode === 'sprint')
      );
    this.lastActiveMode = activeMode;

    if (modeSwitched || this.cutPending) {
      this.cutPending = false;
      this.currentPos.copy(_desiredPos);
      this.currentLook.copy(_desiredLook);
      this.currentRoll = targetRoll;
      this.currentFov = targetFov;
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    } else {
      if (activeMode === 'jockey') {
        // Damping in world space would trail half a metre behind the helmet at a gallop.
        this.currentPos.copy(_desiredPos);
        this.currentLook.copy(_desiredLook);
      }
      this.currentPos.x = THREE.MathUtils.damp(this.currentPos.x, _desiredPos.x, posDamp, dt);
      this.currentPos.y = THREE.MathUtils.damp(this.currentPos.y, _desiredPos.y, posDamp, dt);
      this.currentPos.z = THREE.MathUtils.damp(this.currentPos.z, _desiredPos.z, posDamp, dt);

      this.currentLook.x = THREE.MathUtils.damp(this.currentLook.x, _desiredLook.x, lookDamp, dt);
      this.currentLook.y = THREE.MathUtils.damp(this.currentLook.y, _desiredLook.y, lookDamp, dt);
      this.currentLook.z = THREE.MathUtils.damp(this.currentLook.z, _desiredLook.z, lookDamp, dt);

      this.currentRoll = THREE.MathUtils.damp(this.currentRoll, targetRoll, activeMode === 'jockey' ? 9.0 : 12.0, dt);

      this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov + this.rush * 7 + (!this.reducedMotion && !isReplay && (activeMode === 'jockey' || activeMode === 'follow' || activeMode === 'sprint') ? this.thrill * 7 : 0), 6.0, dt);
      if (Math.abs(camera.fov - this.currentFov) > 0.05) {
        camera.fov = this.currentFov;
        camera.updateProjectionMatrix();
      }
    }

    camera.position.copy(this.currentPos);
    if (this.shakeTimer > 0) {
      // One soft bump that dies away, not a rattle.
      this.shakeTimer -= dt;
      const left = Math.max(0, this.shakeTimer / this.shakeLength);
      camera.position.y += Math.sin((1 - left) * Math.PI * 3) * this.shakeIntensity * (activeMode === 'jockey' ? 0.1 : 0.16) * left * left;
    } else if (
      !this.reducedMotion &&
      !isPostFinish &&
      !isReplay &&
      (activeMode === 'follow' || activeMode === 'sprint') &&
      player.speedKmh > 52
    ) {
      const speedShake = Math.min(1, (player.speedKmh - 52) / 14) * (isSprinting ? 0.008 : 0.005) + boost * 0.005;
      const gallopWave = Math.sin(player.stridePhase * Math.PI * 2);
      camera.position.y += gallopWave * speedShake;
      camera.position.x += Math.cos(player.stridePhase * Math.PI * 4) * speedShake * 0.45;
    }

    if (Math.abs(this.currentRoll) > 0.0005) {
      _viewDir.subVectors(this.currentLook, camera.position).normalize();
      _upVec.set(0, 1, 0).applyAxisAngle(_viewDir, this.currentRoll).normalize();
      camera.up.copy(_upVec);
    } else {
      camera.up.set(0, 1, 0);
    }
    camera.lookAt(this.currentLook);
  }
}
