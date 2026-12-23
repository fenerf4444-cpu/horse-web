import * as THREE from 'three';
import { CameraMode, HorseSimState } from '../types/game';
import { TrackGeometryEngine } from './TrackGeometryEngine';

// Module-scope reusable math helpers (Zero GC in render loop)
const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _viewDir = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _resetOffset = new THREE.Vector3();
const _jockeyLookOffset = new THREE.Vector3();

export type CinematicShot =
  | { kind: 'overtake'; subject: HorseSimState; rival: HorseSimState; variant: number }
  | { kind: 'break'; subject: HorseSimState; origin: THREE.Vector3; headingRad: number }
  | { kind: 'home'; subject: HorseSimState }
  | { kind: 'grandstand'; focus: THREE.Vector3; headingRad: number }
  | { kind: 'gates'; focus: THREE.Vector3; headingRad: number; span: number }
  | { kind: 'wire'; focus: THREE.Vector3; headingRad: number; halfWidth: number; subject: HorseSimState };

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
  private currentRoll = 0;
  private initialized = false;
  private lastActiveMode: CameraMode | null = null;
  private tvAngleTimer = 0;
  private tvSubMode = 0;
  private droneElapsed = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private shot: CinematicShot | null = null;
  private shotTime = 0;
  private shotLength = 1;
  private cutPending = false;
  private heading = 0;

  private queued: { shot: CinematicShot; seconds: number; wait: number } | null = null;
  private outroWiped = false;
  /** Goes up a moment before every directed cut, so the overlay can hide it behind a wipe. */
  public wipeSeq = 0;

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

  public get activeShot(): CinematicShot['kind'] | null {
    return this.shot?.kind ?? null;
  }

  /** 0..1 progress of the running shot. */
  public get shotProgress(): number {
    return this.shot ? Math.min(1, this.shotTime / this.shotLength) : 0;
  }

  private updateShot(camera: THREE.PerspectiveCamera, dt: number, halfTrack: number): boolean {
    if (this.queued && (this.queued.wait -= dt) <= 0) this.startShot(this.queued.shot, this.queued.seconds);
    if (!this.shot) return false;
    this.shotTime += dt;
    if (!this.outroWiped && this.shot.kind !== 'grandstand' && this.shotLength - this.shotTime < WIPE_LEAD) {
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
      _desiredLook.set((a.worldX + b.worldX) / 2, 0, (a.worldZ + b.worldZ) / 2);
      const low = s.variant % 3 === 2;
      const ahead = (portrait ? 5.6 : 4.9) - ease * 1.5;
      const wide = (portrait ? 3.7 : 3.9) + ease * 0.5;
      _desiredPos
        .set(near.worldX, near.worldY + (low ? 0.75 : 1.55) + ease * 0.2, near.worldZ)
        .addScaledVector(_forward, ahead)
        .addScaledVector(_right, camSide * wide);
      _desiredLook.y = a.worldY + (portrait ? 1.08 : 1.4);
      // Narrow screens favour the player, whose jockey is doing the talking.
      if (portrait) _desiredLook.lerp(_viewDir.set(a.worldX, _desiredLook.y, a.worldZ), 0.12);
      _desiredLook.addScaledVector(_forward, portrait ? 0.2 : 0.35);
      fov = portrait ? 60 - ease * 5 : 44 - ease * 4;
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
      _desiredPos
        .copy(s.focus)
        .addScaledVector(_forward, 34 - ease * 26)
        .addScaledVector(_right, -(halfTrack + 6) + ease * 5);
      _desiredPos.y = 15 - ease * 10.5;
      _desiredLook.copy(s.focus).addScaledVector(_forward, -46).addScaledVector(_right, halfTrack + 6);
      _desiredLook.y = 7;
      fov = portrait ? 62 : 48;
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
      this.currentPos.copy(_desiredPos);
      this.currentLook.copy(_desiredLook);
    } else {
      const k = 1 - Math.exp(-14 * dt);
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
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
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
    let targetFov = 54 + portraitFovBoost;
    let posDamp = 7.5;
    let lookDamp = 9.5;
    let targetRoll = 0;

    // Respect the selected camera mode across the entire track, including last 100m 360° replay
    const activeMode: CameraMode = this.mode;

    if (activeMode === 'follow' || activeMode === 'sprint') {
      // Chase camera: low and close enough to feel the speed, always on the sunlit side of the horse.
      const portrait = camAspect < 0.85;
      const sprintBlend = isSprinting || activeMode === 'sprint' ? 1 : 0;
      const halfW = params.track.config.trackWidth * 0.5;
      const lat = params.track.laneToLateralOffset(player.lane);
      // Duck under the start gate's crossbar until the horse is clear of it.
      const inGate = isPostFinish ? 0 : THREE.MathUtils.clamp(1 - player.distance / 9, 0, 1);
      const distBack = (portrait ? 4.9 : 4.6) + speedFrac * 0.35 - sprintBlend * 0.5 - inGate * 1.9;
      const height = (portrait ? 2.42 : 2.1) - sprintBlend * 0.3 - inGate * 0.55;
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
      targetFov = (portrait ? 60 : 50) + speedFrac * 5 + sprintBlend * 7;
      posDamp = sprintBlend ? 11 : 9.5;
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
        6.2 +
        Math.min(7.5, sep * 0.18) -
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

      targetFov = 52 + portraitFovBoost + speedFrac * 3.5 + (isSprinting ? 3.5 : 0);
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
      // Pro Broadcast Helmet-Cam POV: visor-stabilized over the withers, showing neck crest,
      // tossing mane, pricked ears, dynamic curve banking, and high-speed sprint tuck.
      const fwdAnchor = player.isCheckingRein
        ? 0.5
        : isSprinting
          ? 0.72
          : 0.6 + player.jockeyLean * 0.1;
      const eyeHeight = player.isCheckingRein
        ? 2.5
        : isSprinting
          ? 2.32
          : 2.44 - player.jockeyLean * 0.12;

      const strideRad = player.stridePhase * Math.PI * 2;
      const motionScale = this.reducedMotion ? 0.22 : 1.0;
      const gallopBob = Math.sin(strideRad) * (isSprinting ? 0.026 : 0.034) * motionScale;
      const gallopSurge = Math.cos(strideRad) * (isSprinting ? 0.020 : 0.014) * motionScale;
      const lateralSway = Math.sin(strideRad * 0.5) * 0.012 * motionScale;

      _desiredPos
        .set(player.worldX, player.worldY, player.worldZ)
        .addScaledVector(_forward, fwdAnchor + gallopSurge)
        .addScaledVector(_right, lateralSway);
      _desiredPos.y += eyeHeight + gallopBob;

      // Subtle corner apex anticipation + jockey left/right glance (zero heap allocation)
      const apexAnticipation = -player.curvature * 12.0;
      const lookAngle = h + player.jockeyLookYaw * 1.15 + apexAnticipation;
      const lookPitchDrop = isSprinting ? -1.05 : -0.88;
      _jockeyLookOffset.set(Math.cos(lookAngle) * 18.5, lookPitchDrop, Math.sin(lookAngle) * 18.5);
      _desiredLook.copy(_desiredPos).add(_jockeyLookOffset);

      targetRoll = this.reducedMotion
        ? 0
        : THREE.MathUtils.clamp(-player.curvature * 16.0 - player.lateralVelocity * 0.032, -0.14, 0.14);
      targetFov = 62 + portraitFovBoost * 0.8 + speedFrac * 5.0 + (isSprinting ? 6.0 : 0);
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
      const midX = (player.worldX + partner.worldX) * 0.5;
      const midY = (player.worldY + partner.worldY) * 0.5;
      const midZ = (player.worldZ + partner.worldZ) * 0.5;
      const sep = Math.hypot(partner.worldX - player.worldX, partner.worldZ - player.worldZ);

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
        targetFov = autoTeleFov;
        posDamp = 4.8;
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
    } else {
      // Photo-Finish Wire Camera: crisp tight telephoto frame perpendicular to the Finish Post
      this.computePhotoFinishPose({
        leader,
        track: params.track,
        finishLinePos,
        finishLineHeading,
      });
      targetFov = 19.5;
      posDamp = 42;
      lookDamp = 42;
    }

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

      this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 6.0, dt);
      if (Math.abs(camera.fov - this.currentFov) > 0.05) {
        camera.fov = this.currentFov;
        camera.updateProjectionMatrix();
      }
    }

    camera.position.copy(this.currentPos);
    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      const amp = this.shakeIntensity * (this.shakeTimer / 0.28);
      camera.position.x += (Math.random() - 0.5) * amp;
      camera.position.y += (Math.random() - 0.5) * amp;
    } else if (
      !this.reducedMotion &&
      !isPostFinish &&
      !isReplay &&
      (activeMode === 'follow' || activeMode === 'sprint') &&
      player.speedKmh > 52
    ) {
      const speedShake = Math.min(1, (player.speedKmh - 52) / 14) * (isSprinting ? 0.022 : 0.011);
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
