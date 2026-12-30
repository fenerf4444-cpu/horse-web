import { HorseSimState, LaunchQuality, RideState, RunningStyle } from '../types/game';
import type { GaugeQuality } from './gauge';
import { driveReserve } from './pacing';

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
  | 'barged' | 'crowded'
  | 'breath_perfect' | 'breath_good' | 'breath_miss'
  /** A stroke on the bar. */
  | 'gauge_perfect' | 'gauge_good' | 'gauge_short' | 'gauge_late'
  /** Three touches in time, one after the other: the ring is full and the horse draws one deep breath. */
  | 'deep_breath'
  | 'launch_perfect' | 'launch_good' | 'launch_early' | 'launch_late'
  /** Swung out of the slipstream with the wind saved up behind the horse in front. */
  | 'sling';

export function createRide(plan: RunningStyle): RideState {
  return {
    beat: 0, beatSec: 0.85, combo: 0, lift: 0, temper: 0, balk: 0, burnout: false, emptySec: 0, rein: 0, cover: 0, tactic: 0,
    plan, advice: { step: 'cruise', why: 'there' }, adviceFor: 0, way: 0, trust: 0,
    wind: 0, sinceTouch: 9, windWon: 0, ring: 0, ringQuality: 0, deep: 0, deepWon: 0, deepBreaths: 0, underdog: 0, shelter: 0, launch: null, readySec: 0, surge: 0, surgeKmh: 0,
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

/** A stroke on the bar: in the window it carries the horse forward and helps it breathe, beside it the horse only gets annoyed. */
export function gaugeStroke(h: HorseSimState, q: GaugeQuality) {
  const r = h.ride;
  const hit = q === 'perfect' || q === 'good';
  r.sinceTouch = 9;
  if (hit) {
    r.lift = Math.max(r.lift, q === 'perfect' ? 1.1 : 0.65);
    r.combo = q === 'perfect' ? r.combo + 1 : Math.max(0, r.combo - 1);
    if (q === 'perfect') {
      r.temper = Math.max(0, r.temper - 0.04);
      h.pace.flow = Math.min(1, h.pace.flow + 0.05);
    }
  } else {
    r.combo = 0;
    if (r.temper < 0.55) r.temper += q === 'late' ? 0.05 : 0.02;
  }
  return breatheWith(h, q === 'perfect' || q === 'good' ? q : 'miss', 0.8);
}

/** Breath won by one touch in time, growing with every further one in a row, and lost by one out of time. */
const BREATH_GOOD = 0.03;
const BREATH_PERFECT = 0.045;
const BREATH_STREAK = 0.003;
const BREATH_MISS = 0.12;
/** Touches closer together than this share of a beat are hammering, not timing. */
const HASTY = 0.5;
/** Beats left out until the run of good breaths is over. */
const FORGOTTEN = 2.5;

/** Touches in a row that fill the ring. */
export const RING = 3;
/** Seconds the horse runs on a deep breath; the ring drains and fills again only after that. */
export const DEEP_SEC = 5;
/** What one deep breath is worth: breath, and km/h while it lasts. */
const DEEP_BREATH = 0.55;
const DEEP_KMH = 0.36;
/** The horse nobody backs has the most to win from good hands: this much more for the lowest rated of the field. */
const UNDERDOG = 0.8;

/** The third touch in a row: a deep breath, and a few seconds in which the horse runs lighter. */
function drawDeepBreath(h: HorseSimState, share: number) {
  const r = h.ride;
  const worth = (0.6 + (0.4 * r.ringQuality) / RING) * (1 + UNDERDOG * r.underdog) * share;
  const won = Math.min(100 - h.stamina, DEEP_BREATH * worth);
  h.stamina += won;
  r.windWon += won;
  r.deepWon = won;
  r.deepBreaths += 1;
  r.deep = DEEP_SEC;
  r.surgeKmh = Math.max(r.surge > 0 ? r.surgeKmh : 0, DEEP_KMH * worth);
  r.surge = Math.max(r.surge, DEEP_SEC);
  r.temper = Math.max(0, r.temper - 0.12);
}
const emptyRing = (r: RideState) => { r.ring = 0; r.ringQuality = 0; };

/** A touch on the ring: in time it helps the horse breathe, a hair at a time. `share` is less when the touch drives the horse as well. */
export function breatheWith(h: HorseSimState, q: BeatQuality, share = 1): BeatQuality {
  const r = h.ride;
  const hasty = r.sinceTouch < r.beatSec * HASTY;
  r.sinceTouch = 0;
  if (hasty || q === 'miss') {
    r.wind = 0;
    if (r.deep <= 0) emptyRing(r);
    if (!hasty) h.stamina = Math.max(0, h.stamina - BREATH_MISS * share);
    return 'miss';
  }
  r.wind += 1;
  const won = Math.min(100 - h.stamina, (q === 'perfect' ? BREATH_PERFECT + Math.min(10, r.wind) * BREATH_STREAK : BREATH_GOOD) * share);
  h.stamina += won;
  r.windWon += won;
  if (r.deep <= 0) {
    r.ring += 1;
    r.ringQuality += q === 'perfect' ? 1 : 0;
    if (r.ring >= RING) drawDeepBreath(h, share);
  }
  return q;
}

/** What the right moment gives, km/h and seconds. */
const SURGE = { perfect: { kmh: 1, sec: 5 }, good: { kmh: 0.45, sec: 4 } };

/** Share of the breath for the way home from which an attack holds to the post, and seconds the best moment lasts from then on. */
const ENOUGH = 0.96;
const NEARLY = 0.88;
export const MOMENT_SEC = 2.5;
const LATE_SEC = 5;

/** Counts from the moment the breath left would last to the post. */
export function watchMoment(h: HorseSimState, remaining: number, dt: number) {
  if (h.pace.stretch && driveReserve(h.stamina, remaining) >= ENOUGH) h.ride.readySec += dt;
}

function judgeLaunch(h: HorseSimState, remaining: number): LaunchQuality {
  const reserve = driveReserve(h.stamina, remaining);
  if (reserve < NEARLY) return 'early';
  return reserve < ENOUGH ? 'good' : h.ride.readySec <= MOMENT_SEC ? 'perfect' : h.ride.readySec <= LATE_SEC ? 'good' : 'late';
}

/** The first all-out move in the straight. There is only one: whoever goes too soon cannot take it back. */
export function launch(h: HorseSimState, remaining: number, /** Asked for without a slip of the hand. */ clean = true): RideEvent {
  const judged = judgeLaunch(h, remaining);
  const q = judged === 'perfect' && !clean ? 'good' : judged;
  h.ride.launch = q;
  if (q === 'perfect' || q === 'good') {
    // An attack on top of a deep breath carries both
    h.ride.surgeKmh = SURGE[q].kmh + (h.ride.surge > 0 ? h.ride.surgeKmh * 0.5 : 0);
    h.ride.surge = SURGE[q].sec;
  }
  return `launch_${q}`;
}
export const surgeOf = (r: RideState) => (r.surge > 0 ? r.surgeKmh * Math.min(1, r.surge) : 0);

/** Seconds in the slipstream until it is worth everything it can give. */
export const SHELTERED_SEC = 3;
/** Share of the slingshot the player gets on pulling out: more for having waited, and for going on at once. */
export const slingPower = (shelter: number, driving: boolean) => Math.min(1, shelter / SHELTERED_SEC) * (driving ? 1.3 : 0.6);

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
  r.surge = Math.max(0, r.surge - dt);
  r.sinceTouch += dt;
  if (r.deep > 0) {
    r.deep = Math.max(0, r.deep - dt);
    if (r.deep === 0) emptyRing(r);
  }
  if (r.sinceTouch > r.beatSec * FORGOTTEN) {
    r.wind = 0;
    if (r.deep <= 0) emptyRing(r);
  }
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
