import { HorseSimState, PaceState, RunningStyle, TempoStep } from '../types/game';

/** How each leg type likes its race to be run. Efforts are positions on the 0-100 tempo gauge. */
export interface LegType {
  label: string;
  /** One sentence on where to sit in the field. */
  plan: string;
  early: number;
  middle: number;
  late: number;
  /** Whip punch down the home straight. */
  kick: number;
  /** Metres off the lead this type is happy with before the straight. */
  trail: number;
  /** Km/h that make up for what the way of running itself costs or saves; measured with tools/qa/fair.ts. */
  gift?: number;
}

export const LEG_TYPES: Record<RunningStyle, LegType> = {
  front_runner: { label: 'Kaçak', plan: 'Önde koşar. Erken yer al, tempoyu sen belirle.', early: 64, middle: 57, late: 60, kick: 0.88, trail: 0 },
  stalker: { label: 'Ön grup', plan: 'Liderin hemen arkasında durur, son düzlükte atak yapar.', early: 58, middle: 54, late: 58, kick: 1, trail: 4 },
  balanced: { label: 'Orta grup', plan: 'Sürünün ortasında güç biriktirir, virajdan sonra açılır.', early: 51, middle: 50, late: 57, kick: 1.06, trail: 8 },
  closer: { label: 'Bekleme', plan: 'Arkada bekler, son düzlükte dıştan uçar.', early: 49, middle: 50, late: 58, kick: 1.34, trail: 13 },
};

const STYLE_OF_ARCHETYPE: Record<HorseSimState['aiPlan']['archetype'], RunningStyle> = {
  front_runner: 'front_runner',
  rail_saver: 'stalker',
  stalker: 'stalker',
  mid_attacker: 'balanced',
  stayer: 'balanced',
  late_closer: 'closer',
  explosive_sprinter: 'closer',
};

/** Between people the way of running is a matter of taste: it says where to sit, and costs and pays the same. */
const evenly = (t: LegType, gift: number): LegType => ({ ...t, early: 55, middle: 53, late: 58, kick: 1, gift });
const EVEN_TYPES: Record<RunningStyle, LegType> = {
  front_runner: evenly(LEG_TYPES.front_runner, -0.95), stalker: evenly(LEG_TYPES.stalker, -0.2), balanced: evenly(LEG_TYPES.balanced, 0.35), closer: evenly(LEG_TYPES.closer, 0.5),
};

/** How the horse is ridden today: by the plan of the player, or the way its own rider goes about it. */
export function legTypeOf(h: Pick<HorseSimState, 'isPlayer' | 'ride' | 'aiPlan'> & { profile?: HorseSimState['profile'] }): LegType {
  if (h.profile?.even) return EVEN_TYPES[h.isPlayer ? h.ride.plan : STYLE_OF_ARCHETYPE[h.aiPlan.archetype]];
  return LEG_TYPES[h.isPlayer ? h.ride.plan : STYLE_OF_ARCHETYPE[h.aiPlan.archetype]];
}
/** A plan does not change what a horse finds under the whip. */
export function kickOf(h: Pick<HorseSimState, 'isPlayer' | 'profile' | 'aiPlan'>): number {
  return h.profile.even ? 1 : LEG_TYPES[h.isPlayer ? h.profile.style : STYLE_OF_ARCHETYPE[h.aiPlan.archetype]].kick;
}

/** Metres outside the range the horse is bred for: negative when the race is too short, positive when too long. */
export function distanceMisfit([min, max]: readonly [number, number], meters: number): number {
  return meters < min ? meters - min : meters > max ? meters - max : 0;
}

const PUSH_PER_SEC = 20;
const CHECK_PER_SEC = 30;
const FLOW_FILL_SEC = 6;
const FLOW_FADE_SEC = 3;
/** Top speed swing of the tempo gauge, km/h per point. */
export const EFFORT_KMH = 0.075;

const mix = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));

export function createPace(): PaceState {
  return { effort: 50, center: 50, half: 13, inZone: true, flow: 0, revolution: false, stretch: false };
}

/** Moves the comfortable zone along with the race. */
export function placeZone(h: HorseSimState, leg: LegType, progress: number, stretchProgress: number, misfit: number) {
  const p = h.pace;
  const late = stretchProgress - 0.12;
  p.center = progress < late ? mix(leg.early, leg.middle, (progress - 0.25) / 0.15) : mix(leg.middle, leg.late, (progress - late) / 0.12);
  p.half = (11.5 + (h.profile.traits.rhythmSkill / 100) * 3.5) * (misfit < 0 ? 0.72 : 1);
}

/** `rein` is 0 with a loose rein and 1 with both hands pulling. */
export function rideEffort(p: PaceState, dt: number, pushing: boolean, rein: number) {
  if (rein > 0) p.effort -= CHECK_PER_SEC * rein * dt;
  else if (pushing) p.effort += PUSH_PER_SEC * dt;
  else {
    // Left alone the horse slowly drops the bridle, just below its best tempo.
    const rest = p.center - p.half - 4;
    p.effort += Math.max(-3.4 * dt, Math.min(3.4 * dt, rest - p.effort));
  }
  p.effort = Math.max(12, Math.min(100, p.effort));
}

/** Where on the tempo gauge each button takes the horse. */
export function effortOf(step: TempoStep, p: PaceState): number {
  switch (step) {
    case 'hold': return p.center - p.half - 12;
    case 'cruise': return p.center;
    case 'push': return p.stretch ? 76 : p.center + p.half + 7;
    case 'all': return 100;
  }
}

/** The rider works towards the chosen tempo and then keeps it. */
export function rideStep(p: PaceState, dt: number, step: TempoStep) {
  const way = effortOf(step, p) - p.effort;
  p.effort += Math.max(-CHECK_PER_SEC * dt, Math.min((step === 'all' ? 1.5 : 1) * PUSH_PER_SEC * dt, way));
}

/** Returns true in the step the horse finds its flow. */
export function updateFlow(p: PaceState, dt: number): boolean {
  p.inZone = p.stretch || Math.abs(p.effort - p.center) <= p.half;
  if (p.stretch) return false;
  p.flow = Math.max(0, Math.min(1, p.flow + (p.inZone ? dt / FLOW_FILL_SEC : -dt / FLOW_FADE_SEC)));
  if (!p.revolution && p.flow >= 1) {
    p.revolution = true;
    return true;
  }
  if (p.flow < 0.45) p.revolution = false;
  return false;
}

/** Energy cost of the current effort, 1 being an even, uncontrolled gallop. */
export function effortCost(p: PaceState): number {
  if (p.stretch) return Math.max(0.6, 1 + (p.effort - 50) / 55);
  const over = p.effort - p.center - p.half;
  if (over > 0) return 1.05 + over * 0.035;
  if (!p.inZone) return 0.95;
  return (p.revolution ? 0.6 : 0.76) * (1 + (p.center - 50) * 0.014);
}

/**
 * A horse looks after itself: the further its breath has fallen behind what the race so far should have cost,
 * the less it gives away. 1 on schedule, down to a trickle well below it. `toGo` runs from 1 at the start to 0 at the post.
 */
export function selfPreservation(stamina: number, toGo: number, stretchShare: number): number {
  const due = toGo > stretchShare ? 60 + 40 * ((toGo - stretchShare) / (1 - stretchShare)) : 54 * (toGo / stretchShare);
  return Math.max(0.06, Math.min(1, 1 - (due * 0.86 - stamina) / 28));
}

/** Tank a full whip drive burns per metre; from here on the horse can be asked for everything and still last. */
const DRIVE_PER_METER = 0.21;

/** Metres before the post from which this much breath carries the horse flat out. */
export const allOutFrom = (stamina: number): number => stamina / DRIVE_PER_METER;

/** Breath an evenly ridden horse still has at this point; less than this means it has been asked for too much too soon. */
export function breathDue(remaining: number, distanceMeters: number, stretchMeters: number): number {
  const home = Math.min(100, stretchMeters * DRIVE_PER_METER * 0.78);
  if (remaining <= stretchMeters) return home * (remaining / stretchMeters);
  return home + (100 - home) * ((remaining - stretchMeters) / Math.max(1, distanceMeters - stretchMeters));
}

/** 1 when the horse has exactly enough left for an all-out drive to the post, below 1 when it would come up short. */
export function driveReserve(stamina: number, remaining: number): number {
  return stamina / Math.max(1, remaining * DRIVE_PER_METER);
}

/** Whether to tell the rider to use the whip. A shade past exact, because tempo is worth more than the crop while it lasts. */
export function whipWorthIt(stamina: number, remaining: number): boolean {
  return driveReserve(stamina, remaining) > 1.15;
}
