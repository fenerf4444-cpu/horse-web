import { WALK_STRIDE_METERS } from './walkGait';
import { HorseSimState } from '../types/game';
import { TrackGeometryEngine } from './TrackGeometryEngine';

/** Seconds the picture stays with the horses going into their stalls. */
export const ENTRY_SECONDS = 3;
const WALK_KMH = 6.4;
const WALK = WALK_KMH / 3.6;
/** The door swings shut behind the tail in this time. */
const SHUT_SEC = 0.34;
/** The stall is this long; a horse walks in from a good length behind it. */
const RUN_IN = 3.5;

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** The last three seconds of loading: the field walks into the starting stalls and the tail doors close, the rider's own horse last. */
export class GateEntry {
  private time = 0;
  private readonly inAt: Map<HorseSimState, number>;
  private readonly shutHeard = new Set<HorseSimState>();
  readonly player: HorseSimState | undefined;

  constructor(private readonly field: readonly HorseSimState[], private readonly track: TrackGeometryEngine) {
    this.player = field.find((h) => h.isPlayer);
    const others = field.filter((h) => !h.isPlayer);
    // Odd stalls first, as it is done; the first few are in already when the picture starts
    others.sort((a, b) => (a.gateNumber % 2) - (b.gateNumber % 2) || a.gateNumber - b.gateNumber);
    this.inAt = new Map(others.map((h, i) => [h, -0.8 + (i / Math.max(1, others.length - 1)) * 2.9]));
    if (this.player) this.inAt.set(this.player, 2.25);
  }

  /** Returns the horses whose door has just fallen shut. */
  advance(dt: number): HorseSimState[] {
    this.time += dt;
    return this.field.filter((h) => {
      if (this.shutHeard.has(h) || this.time < (this.inAt.get(h) ?? 0) + SHUT_SEC) return false;
      this.shutHeard.add(h);
      return this.time - dt > 0;
    });
  }

  /** Metres the horse still has to walk; the last step is a short one. */
  private toGo(h: HorseSimState): number {
    const left = (this.inAt.get(h) ?? 0) - this.time;
    if (left <= 0) return 0;
    return left < 0.6 ? (left * left * WALK) / 1.2 : (left - 0.3) * WALK;
  }

  /** How far the tail doors of a stall stand open, 0..1. */
  doorOf(stall: number): number {
    const h = this.field.find((o) => o.gateNumber === stall);
    return h ? 1 - smooth((this.time - (this.inAt.get(h) ?? 0)) / SHUT_SEC) : 0;
  }

  pose() {
    for (const h of this.field) {
      const back = this.toGo(h);
      const at = this.track.sampleHorsePosition(0, h.lane);
      const fx = Math.cos(at.headingRad);
      const fz = Math.sin(at.headingRad);
      // Until its shoulders are between the walls it comes from a little to one side
      const side = Math.max(0, back - RUN_IN) * 0.12 * (h.gateNumber % 2 ? 1 : -1);
      h.worldX = at.x - fx * back - fz * side;
      h.worldY = at.y;
      h.worldZ = at.z - fz * back + fx * side;
      h.headingRad = at.headingRad - (back > RUN_IN ? 0.1 * (h.gateNumber % 2 ? 1 : -1) * Math.min(1, (back - RUN_IN) / 1.5) : 0);
      if (back < 0.02) continue;
      h.curvature = 0;
      h.speedMs = WALK;
      h.speedKmh = WALK_KMH;
      h.jockeyLean = 0.08;
      h.stridePhase = (((-back / WALK_STRIDE_METERS + h.gateNumber * 0.37) % 1) + 1) % 1;
      h.animState = 'cooldown';
    }
  }
}
