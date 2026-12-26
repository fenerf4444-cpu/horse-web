import { HorseSimState, ReplayFrame, ReplayHorseSnapshot } from '../types/game';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpAngle = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
/** Stride phases run 0 to 1 and wrap. */
const lerpPhase = (a: number, b: number, t: number) => (a + (b < a - 0.5 ? b + 1 - a : b - a) * t + 1) % 1;

const SMOOTH = ['worldX', 'worldY', 'worldZ', 'distance', 'lane', 'lateralVelocity', 'speedMs', 'speedKmh', 'curvature', 'jockeyLean'] as const;
type SmoothState = Record<(typeof SMOOTH)[number] | 'headingRad' | 'stridePhase', number>;

const blank = (): SmoothState => ({
  worldX: 0, worldY: 0, worldZ: 0, distance: 0, lane: 0, lateralVelocity: 0, speedMs: 0, speedKmh: 0, curvature: 0, jockeyLean: 0, headingRad: 0, stridePhase: 0,
});

/**
 * What the picture is drawn from. The simulation moves in fixed steps of a sixtieth of a second; shown as they are,
 * those steps are visible as trembling, above all in slow motion where one step has to fill several frames.
 * Each view inherits everything from its simulated horse and overrides the moving parts with the in-between position.
 * Nothing is ever written back to the simulation.
 */
export class RaceView {
  readonly horses: HorseSimState[];
  private readonly before: SmoothState[];
  /** The views carry more than `live` writes, left there by a replay or by the parade. */
  private borrowed = false;

  constructor(private readonly source: readonly HorseSimState[]) {
    this.horses = source.map((h) => Object.create(h) as HorseSimState);
    this.before = source.map(blank);
    this.mark();
  }

  of(h: HorseSimState): HorseSimState {
    return this.horses[this.source.indexOf(h)] ?? h;
  }

  /** Call right before every simulation step. */
  mark() {
    this.source.forEach((h, i) => {
      const b = this.before[i];
      for (const k of SMOOTH) b[k] = h[k];
      b.headingRad = h.headingRad;
      b.stridePhase = h.stridePhase;
    });
  }

  /** `t` runs from 0, the marked state, to 1, the current one. */
  live(t: number) {
    if (this.borrowed) {
      this.borrowed = false;
      for (const v of this.horses) for (const k of Object.keys(v)) delete (v as unknown as Record<string, unknown>)[k];
    }
    this.source.forEach((h, i) => this.blend(this.horses[i], this.before[i], h, t));
  }

  /** Lets somebody pose the views until the next `live`. */
  borrow(pose: () => void) {
    this.borrowed = true;
    pose();
  }

  /** Shows a moment between two recorded frames. */
  replay(a: ReplayFrame, b: ReplayFrame, t: number, totalMeters: number) {
    this.borrowed = true;
    this.horses.forEach((v, i) => {
      const from = a.horses[i];
      const to = b.horses[i] ?? from;
      if (!from) return;
      const now = t < 0.5 ? from : to;
      this.blend(v, state(from, a, totalMeters), state(to, b, totalMeters), t);
      v.stamina = lerp(from.stamina, to.stamina, t);
      v.accelerationMs2 = lerp(from.accelerationMs2, to.accelerationMs2, t);
      v.rank = now.rank;
      v.animState = now.animState;
      v.isCheckingRein = now.isCheckingRein;
      v.whipSide = now.whipSide ?? 'right';
      v.whipTriggerCount = now.whipTriggerCount ?? 0;
      v.sprint = { ...this.source[i].sprint, activeBoostRemaining: now.isSprinting ? 1.15 : 0 };
      v.finished = v.distance >= totalMeters;
      v.jockeyLookYaw = 0;
      v.jockeyGreet = 0;
      v.jockeyCelebrate = now.celebrate ?? 0;
      v.blockedAhead = false;
    });
  }

  private blend(v: HorseSimState, a: SmoothState, b: SmoothState, t: number) {
    for (const k of SMOOTH) v[k] = lerp(a[k], b[k], t);
    v.headingRad = lerpAngle(a.headingRad, b.headingRad, t);
    v.stridePhase = lerpPhase(a.stridePhase, b.stridePhase, t);
  }
}

function state(s: ReplayHorseSnapshot, f: ReplayFrame, totalMeters: number): SmoothState {
  return {
    worldX: s.worldX, worldY: s.worldY, worldZ: s.worldZ, headingRad: s.headingRad, stridePhase: s.stridePhase, curvature: s.curvature, jockeyLean: s.jockeyLean,
    speedKmh: s.speedKmh, speedMs: s.speedKmh / 3.6, lateralVelocity: 0,
    // Replays saved by older versions carry no positions along the course.
    distance: s.distance ?? totalMeters - f.leaderRemainingMeters, lane: s.lane ?? 3,
  };
}
