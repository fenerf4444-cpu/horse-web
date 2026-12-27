import { HorseSimState, RideState, RunningStyle } from '../types/game';

/**
 * What the jockey's hands do to the horse: drive in time with the stride, hold it together to get
 * its wind back, sit in cover, and ask no more of it than it is willing to give.
 */

/** Seconds either side of the beat that still count, for a thumb on a phone. */
const PERFECT_SEC = 0.1;
const GOOD_SEC = 0.19;
/** Fingers and screens are late rather than early. */
const LATENCY_SEC = 0.03;
/** Strikes the stewards allow in one race. A rule of this game, not of any real racing authority. */
export const WHIP_LIMIT = 8;
/** Share of the prize lost for every strike over the limit. */
const FOUL_SHARE = 0.25;
const MAX_FOULS = 2;
const BALK_SEC = 1.3;
const BURNOUT_AFTER_SEC = 1.2;
/** Breath a spent horse must find again before it gallops on. */
const RECOVERED = 12;

export type BeatQuality = 'perfect' | 'good' | 'miss';
export type RideEvent =
  | BeatQuality | 'whip_perfect' | 'whip_off' | 'whip_empty' | 'balk' | 'burnout' | 'recovered' | 'foul' | 'threaded'
  /** Leaned a rival out of the way, or is being leaned on. */
  | 'barged' | 'crowded';

export function createRide(plan: RunningStyle): RideState {
  return {
    beat: 0, beatSec: 0.85, combo: 0, lift: 0, temper: 0, balk: 0, burnout: false, emptySec: 0, rein: 0, cover: 0, tactic: 0,
    plan, advice: { step: 'cruise', why: 'there' }, adviceFor: 0, way: 0, trust: 0,
  };
}

/** How well a touch right now matches the stride. */
export function judgeBeat(r: RideState): BeatQuality {
  const late = (r.beat > 0.5 ? r.beat - 1 : r.beat) * r.beatSec - LATENCY_SEC;
  const off = Math.abs(late);
  return off <= PERFECT_SEC ? 'perfect' : off <= GOOD_SEC ? 'good' : 'miss';
}

/** One drive with the hands. In time it carries the horse forward inside its tempo; out of time it only hurries it. */
export function driveStroke(h: HorseSimState): BeatQuality {
  const r = h.ride;
  const p = h.pace;
  const q = judgeBeat(r);
  if (q === 'miss') {
    r.combo = 0;
    p.effort = Math.min(100, p.effort + 7);
    // Clumsy hands annoy a horse, but only the whip makes it sulk
    if (r.temper < 0.55) r.temper += 0.03;
    return q;
  }
  const top = p.stretch ? 100 : p.center + p.half * 0.45;
  if (p.effort < top) p.effort = Math.min(top, p.effort + 7);
  if (q === 'perfect') {
    r.combo += 1;
    r.temper = Math.max(0, r.temper - 0.04);
    p.flow = Math.min(1, p.flow + 0.05);
  }
  r.lift = Math.max(r.lift, q === 'perfect' ? 1 : 0.6);
  return q;
}

/** Extra km/h from strokes in time; a longer run of them is worth more, and so is a rival alongside to fight. */
export function liftKmh(r: RideState, fighting: boolean): number {
  return r.lift > 0 ? Math.min(1, r.lift / 0.35) * (0.22 + Math.min(5, r.combo) * 0.05) * (fighting ? 1.35 : 1) : 0;
}

/** Annoyance of one strike: more when it breaks the stride or follows the last one too closely. */
export function strike(r: RideState, q: BeatQuality, rushed: boolean, tooSoon: boolean) {
  r.temper += (q === 'perfect' ? 0.1 : q === 'good' ? 0.14 : 0.18) + (rushed ? 0.12 : 0) + (tooSoon ? 0.08 : 0);
}
export const strikePower = (q: BeatQuality) => (q === 'perfect' ? 1.12 : q === 'good' ? 1 : 0.72);

/** Moves breath, temper and the beat on by one step. Returns what the rider should be told. */
export function updateRide(h: HorseSimState, dt: number): RideEvent | null {
  const r = h.ride;
  r.lift = Math.max(0, r.lift - dt);
  if (r.balk > 0) r.balk = Math.max(0, r.balk - dt);
  else r.temper = Math.max(0, r.temper - dt * 0.09);
  r.emptySec = h.stamina <= 0.01 ? r.emptySec + dt : 0;
  if (!r.burnout && r.emptySec > BURNOUT_AFTER_SEC) {
    r.burnout = true;
    r.combo = 0;
    return 'burnout';
  }
  if (r.burnout && h.stamina >= RECOVERED) {
    r.burnout = false;
    return 'recovered';
  }
  if (r.temper >= 1) {
    r.temper = 0.3;
    r.balk = BALK_SEC;
    r.combo = 0;
    r.lift = 0;
    h.pace.flow = 0;
    h.pace.revolution = false;
    h.harmony = Math.max(20, h.harmony - 10);
    return 'balk';
  }
  return null;
}

/** Km/h lost to a horse that is spent, sulking or being held. */
export function rideDrag(r: RideState): number {
  return (r.burnout ? 1.6 : 0) + (r.balk > 0 ? 6 * Math.min(1, r.balk / 0.5) : 0) + r.rein * 2.8;
}

/** Breath won back per second under a tight rein; a horse in full drive hardly gets any. */
export function breathBack(r: RideState, stretch: boolean): number {
  return r.rein * (r.burnout ? 4 : stretch ? 0.8 : 2.2);
}

/** 0-1: how deep a horse sits in the slipstream of the one in front. */
export function slipstream(ahead: number, lanesApart: number): number {
  if (ahead < 1.2 || ahead > 9 || lanesApart > 1.1) return 0;
  return Math.min(1, (9 - ahead) / 4.5) * Math.min(1, (1.1 - lanesApart) / 0.6);
}

/**
 * How far the ride has strayed from the plan: positive when a horse meant to be in front is too far back,
 * negative when one meant to wait has gone on too soon. A ride to plan is 0.
 */
export function againstNature(h: HorseSimState, leadDistance: number, field: number): number {
  const gap = leadDistance - h.distance;
  switch (h.ride.plan) {
    case 'front_runner': return Math.max(0, Math.min(1, (gap - 9) / 12));
    case 'stalker': return Math.max(0, Math.min(1, (gap - 18) / 14));
    case 'closer': return h.rank === 1 ? -1 : h.rank <= Math.max(2, field * 0.25) ? -0.55 : 0;
    default: return h.rank === 1 ? -0.4 : Math.max(0, Math.min(0.6, (gap - 24) / 20));
  }
}

export const foulsOf = (strikes: number) => Math.min(MAX_FOULS, Math.max(0, strikes - WHIP_LIMIT));
/** What is left of the prize after the stewards are done. */
export const prizeShare = (fouls: number) => 1 - fouls * FOUL_SHARE;
