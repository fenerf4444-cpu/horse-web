import { HippodromeConfig } from '../types/game';

export interface TrackSample {
  x: number;
  y: number;
  z: number;
  headingRad: number; // angle in XZ plane, direction of travel (dx = cos(h), dz = sin(h))
  tangentX: number;
  tangentZ: number;
  normalX: number; // points outward from track center (toward outer rail)
  normalZ: number;
  curvature: number; // 0 on straights, +1/R on turns (positive = left turn)
  isHomeStraight: boolean;
}

/** A bend of the course: centre and radius of the circle it follows, in metres. */
export type Bend = readonly [x: number, y: number, radius: number];

/** One stretch of constant curvature: where it begins, how long it is and which way it sets out. */
interface Piece {
  from: number;
  length: number;
  x: number;
  /** Up on a map, so -Z in the world. */
  y: number;
  heading: number;
  curvature: number;
}

/**
 * The rail pulled tight around the circles of the bends, given counter-clockwise on a map and beginning with the one
 * after the winning post. The home straight comes first and lies along +X.
 */
function layOut(bends: readonly Bend[]): Piece[] {
  const n = bends.length;
  const tangents = bends.map(([x, y, r], i) => {
    const [x2, y2, r2] = bends[(i + 1) % n];
    const d = Math.hypot(x2 - x, y2 - y);
    return { heading: Math.atan2(y2 - y, x2 - x) + Math.asin((r - r2) / d), length: Math.sqrt(d * d - (r - r2) ** 2) };
  });
  const home = tangents[n - 1];
  let heading = 0;
  let from = 0;
  const pieces: Piece[] = [{ from, length: home.length, x: 0, y: 0, heading, curvature: 0 }];
  from += home.length;
  bends.forEach(([, , r], i) => {
    const before = tangents[(i + n - 1) % n].heading;
    const turn = (((tangents[i].heading - before) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    pieces.push({ from, length: turn * r, x: 0, y: 0, heading, curvature: 1 / r });
    from += turn * r;
    heading += turn;
    if (i === n - 1) return;
    pieces.push({ from, length: tangents[i].length, x: 0, y: 0, heading, curvature: 0 });
    from += tangents[i].length;
  });
  for (let i = 1; i < pieces.length; i++) Object.assign(pieces[i], along(pieces[i - 1], pieces[i - 1].length));
  // The middle of the home straight is x = 0, the middle of the oval y = 0
  let top = 0;
  for (const p of pieces) for (let k = 0; k <= 8; k++) top = Math.max(top, along(p, (p.length * k) / 8).y);
  for (const p of pieces) {
    p.x -= home.length / 2;
    p.y -= top / 2;
  }
  return pieces;
}

function along(p: Piece, u: number): { x: number; y: number } {
  if (p.curvature === 0) return { x: p.x + Math.cos(p.heading) * u, y: p.y + Math.sin(p.heading) * u };
  const r = 1 / p.curvature;
  const h = p.heading + u * p.curvature;
  return { x: p.x + (Math.sin(h) - Math.sin(p.heading)) * r, y: p.y - (Math.cos(h) - Math.cos(p.heading)) * r };
}

export class TrackGeometryEngine {
  public readonly config: HippodromeConfig;
  public readonly lapLength: number;
  /** The home straight, from bend to bend. */
  public readonly straightLength: number;
  /** Half the depth of the oval; a single bend may be tighter. */
  public readonly turnRadius: number;
  public readonly laneWidth: number;
  public readonly finishArcS: number; // centerline s where finish post sits
  public readonly startArcS: number; // starting gate s (can be negative, wraps via modulo)
  public readonly raceDistance: number;
  private readonly pieces: Piece[];

  constructor(config: HippodromeConfig, raceDistanceMeters: number) {
    this.config = config;
    this.raceDistance = raceDistanceMeters;

    const straight = config.trackLengthMeters * config.straightRatio * 0.5;
    const radius = (config.trackLengthMeters - 2 * straight) / (2 * Math.PI);
    this.pieces = layOut(config.bends ?? [[straight / 2, 0, radius], [-straight / 2, 0, radius]]);
    const last = this.pieces[this.pieces.length - 1];
    this.lapLength = last.from + last.length;
    this.straightLength = this.pieces[0].length;
    this.turnRadius = -this.pieces[0].y;
    this.laneWidth = (config.trackWidth - 2.4) / Math.max(1, config.laneCount - 1);

    // Finish line is near the end of home straight, in front of the grandstand
    this.finishArcS = this.straightLength * 0.85;
    this.startArcS = this.finishArcS - raceDistanceMeters;
  }

  /** Metres from the post at which the last bend begins. */
  public get lastBendMeters(): number {
    return this.finishArcS + this.pieces[this.pieces.length - 1].length;
  }

  public wrapS(s: number): number {
    const m = s % this.lapLength;
    return m < 0 ? m + this.lapLength : m;
  }

  /**
   * Convert race progress `distance` (0 at start gate, raceDistance at finish line)
   * into track arc coordinate `s`.
   */
  public raceDistanceToArcS(raceDist: number): number {
    return this.startArcS + raceDist;
  }

  private pieceAt(s: number): Piece {
    let i = this.pieces.length - 1;
    while (i > 0 && this.pieces[i].from > s) i--;
    return this.pieces[i];
  }

  /**
   * Sample centerline point at arbitrary arc distance `s` (wraps around lap).
   * Counter-clockwise loop when viewed from +Y: the home straight runs along +X at z = +turnRadius, then the bends follow.
   */
  public sampleCenterline(rawS: number): TrackSample {
    const s = this.wrapS(rawS);
    const piece = this.pieceAt(s);
    const u = s - piece.from;
    const { x, y } = along(piece, u);
    const heading = piece.heading + u * piece.curvature;
    const tx = Math.cos(heading);
    const tz = -Math.sin(heading);
    return {
      x,
      y: 0,
      z: -y,
      headingRad: Math.atan2(tz, tx),
      tangentX: tx,
      tangentZ: tz,
      // Outward, away from the infield
      normalX: -tz,
      normalZ: tx,
      curvature: piece.curvature,
      isHomeStraight: piece === this.pieces[0],
    };
  }

  /**
   * Smooth 0..1 banking factor across turn entries/exits (~26m transition) so track geometry has zero seam.
   */
  public getTurnBankFactor(rawS: number): number {
    const s = this.wrapS(rawS);
    const piece = this.pieceAt(s);
    if (piece.curvature === 0) return 0;
    const ramp = Math.min(28, this.straightLength * 0.12, piece.length * 0.4);
    const edge = Math.min(s - piece.from, piece.from + piece.length - s);
    return edge >= ramp ? 1 : 0.5 - 0.5 * Math.cos((Math.max(0, edge) / ramp) * Math.PI);
  }

  /** How far a point of the ground lies outside the centerline, negative on the infield side. */
  public lateralAt(x: number, z: number): number {
    return this.placeAt(x, z).lat;
  }

  /** The same with the arc position next to it. */
  public placeAt(x: number, z: number): { lat: number; s: number } {
    let best = Infinity;
    let at = 0;
    for (const p of this.pieces) {
      const dx = x - p.x;
      const dy = -z - p.y;
      let lat: number;
      let run: number;
      if (p.curvature === 0) {
        const u = dx * Math.cos(p.heading) + dy * Math.sin(p.heading);
        if (u < 0 || u > p.length) continue;
        lat = dx * Math.sin(p.heading) - dy * Math.cos(p.heading);
        run = u;
      } else {
        const r = 1 / p.curvature;
        const cx = dx + Math.sin(p.heading) * r;
        const cy = dy - Math.cos(p.heading) * r;
        const turned = (((Math.atan2(cx, -cy) - p.heading) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        if (turned > p.length * p.curvature) continue;
        lat = Math.hypot(cx, cy) - r;
        run = turned * r;
      }
      if (Math.abs(lat) < Math.abs(best)) {
        best = lat;
        at = p.from + run;
      }
    }
    // Only the middle of the infield belongs to no stretch at all
    return { lat: Number.isFinite(best) ? best : -this.turnRadius, s: at };
  }

  /**
   * Convert lane index (0 .. laneCount-1) to lateral offset from centerline (meters).
   * Negative = inside rail, Positive = outside rail.
   */
  public laneToLateralOffset(lane: number): number {
    const centerLane = (this.config.laneCount - 1) * 0.5;
    return (lane - centerLane) * this.laneWidth;
  }

  /**
   * Sample world position for a horse at race distance & continuous lane.
   */
  public sampleHorsePosition(raceDistance: number, lane: number): TrackSample {
    const s = this.raceDistanceToArcS(raceDistance);
    const center = this.sampleCenterline(s);
    const lat = this.laneToLateralOffset(lane);

    // Smooth realistic turn banking on outer lanes
    const bankFactor = this.getTurnBankFactor(s);
    const acrossFrac = Math.max(0, Math.min(1, (lat + this.config.trackWidth * 0.5) / this.config.trackWidth));
    const bankY = bankFactor * acrossFrac * 0.28;

    return {
      ...center,
      x: center.x + center.normalX * lat,
      y: bankY,
      z: center.z + center.normalZ * lat,
    };
  }

  /**
   * Arc-length factor for inside vs outside lanes on curves:
   * returns ds_centerline / ds_actual.
   * When on inner rail in a turn, ratio > 1 (traveling shorter arc advances centerline faster!).
   */
  public getCurvatureProgressRatio(raceDistance: number, lane: number): number {
    const sample = this.sampleCenterline(this.raceDistanceToArcS(raceDistance));
    if (sample.curvature <= 0) return 1.0;
    const lat = this.laneToLateralOffset(lane);
    const radius = 1 / sample.curvature;
    return radius / Math.max(20, radius + lat);
  }

  /**
   * Precompute 2D outline points for HUD minimap.
   */
  public getMinimapOutline(steps = 96): { x: number; z: number }[] {
    const pts: { x: number; z: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps) * this.lapLength;
      const p = this.sampleCenterline(s);
      pts.push({ x: p.x, z: p.z });
    }
    return pts;
  }
}
