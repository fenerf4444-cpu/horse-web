/**
 * The walk: four beats, one foot after the other (near hind, near fore, off hind, off fore), and never all of them off the ground.
 * Each leg is worked out from where its toe is on the track, so that a foot that carries weight stands still.
 */
export const WALK_STRIDE_METERS = 1.52;
/** Share of a stride during which a foot is on the ground. */
const DUTY = 0.62;

export interface LegPitches { upper: number; middle: number; cannon: number; pastern: number; hoof: number }
type P2 = readonly [number, number];
interface LegShape { root: P2; joint: P2; mid: P2; fetlock: P2; coffin: P2; toe: P2; swing: number; swingAt: number; lift: number; centre: number; bend: 1 | -1 }

const FORE: LegShape = { root: [0.565, 1.1], joint: [0.408, 0.95], mid: [0.44, 0.545], fetlock: [0.437, 0.195], coffin: [0.49, 0.09], toe: [0.59, 0], swing: 0.3, swingAt: 0.97, lift: 0.075, centre: 0.55, bend: 1 };
const HIND: LegShape = { root: [-0.5, 1.22], joint: [-0.33, 0.97], mid: [-0.672, 0.585], fetlock: [-0.655, 0.195], coffin: [-0.602, 0.09], toe: [-0.505, 0], swing: 0.26, swingAt: 0.95, lift: 0.055, centre: -0.5, bend: -1 };

const TAU = Math.PI * 2;
const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const turn = (v: P2, a: number): P2 => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
const minus = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const plus = (a: P2, b: P2): P2 => [a[0] + b[0], a[1] + b[1]];
/** From -PI to PI. */
const near = (a: number) => a - TAU * Math.round(a / TAU);

function leg(s: LegShape, phase: number): LegPitches {
  const f = phase - Math.floor(phase);
  const down = f < DUTY;
  const st = Math.min(1, f / DUTY);
  const sw = down ? 0 : (f - DUTY) / (1 - DUTY);
  const reach = WALK_STRIDE_METERS * DUTY;
  // The heel comes up at the end of the stance; in the air the foot folds back, then opens for the next step
  const hoof = down ? -0.75 * ease(0.8, 1, st) ** 1.5 : mix(mix(-0.75, -1.25, ease(0, 0.3, sw)), 0.1, ease(0.3, 0.9, sw)) * (1 - ease(0.93, 1, sw));
  const pastern = down ? mix(mix(0.12, 0.3, ease(0, 0.35, st)), -0.3, ease(0.62, 1, st)) : mix(mix(-0.3, -1.05, ease(0, 0.35, sw)), 0.12, ease(0.35, 0.95, sw));
  const x = s.centre + (down ? reach * (0.5 - st) : reach * (-0.5 + mix(sw, ease(0, 1, sw), 0.75)));
  const y = down ? 0 : s.lift * Math.sin(Math.PI * sw ** 0.8);
  const coffin = minus([x, y], turn(minus(s.toe, s.coffin), hoof));
  const fetlock = minus(coffin, turn(minus(s.coffin, s.fetlock), pastern));
  const upper = s.swing * Math.cos(TAU * (f - s.swingAt));
  const joint = plus(s.root, turn(minus(s.joint, s.root), upper));
  const a = minus(s.mid, s.joint);
  const b = minus(s.fetlock, s.mid);
  const la = Math.hypot(a[0], a[1]);
  const lb = Math.hypot(b[0], b[1]);
  const to = minus(fetlock, joint);
  const d = Math.min(la + lb - 0.0015, Math.hypot(to[0], to[1]));
  const line = Math.atan2(to[1], to[0]);
  const open = Math.acos(Math.min(1, Math.max(-1, (la * la + d * d - lb * lb) / (2 * la * d))));
  // Knees bend forwards, hocks backwards
  const along = line + open * s.bend;
  const mid = plus(joint, [Math.cos(along) * la, Math.sin(along) * la]);
  const end = plus(joint, [Math.cos(line) * d, Math.sin(line) * d]);
  return {
    upper,
    middle: near(along - Math.atan2(a[1], a[0])),
    cannon: near(Math.atan2(end[1] - mid[1], end[0] - mid[0]) - Math.atan2(b[1], b[0])),
    pastern, hoof,
  };
}

/** Phases: near hind 0, near fore a quarter later, then the off side. */
export function walkLegs(phase: number): { fore: [LegPitches, LegPitches]; hind: [LegPitches, LegPitches] } {
  return { hind: [leg(HIND, phase), leg(HIND, phase - 0.5)], fore: [leg(FORE, phase - 0.25), leg(FORE, phase - 0.75)] };
}

/** How a horse goes round the parade: every one has its own way, the same one every day. */
export const WALKS = ['plain', 'nod', 'arched', 'low', 'shake', 'look'] as const;
export type WalkWay = (typeof WALKS)[number];
