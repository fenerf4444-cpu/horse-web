import { HorseBaseStats, HorseProfile, HorseSimState } from '../types/game';
import { dayPoints } from './raceDay';

/** What a horse is worth in today's race, out of 100, from the same figures the race itself is run with. */
export function raceRating(h: Pick<HorseSimState, 'effectiveStats' | 'profile' | 'day'>): number {
  return Math.round(Math.max(1, Math.min(100, built(h.effectiveStats, h.profile) + (h.day ? dayPoints(h.day) : 0))));
}

const built = (s: HorseBaseStats, p: HorseProfile) =>
  s.speed * 0.34 + s.stamina * 0.22 + s.sprint * 0.2 + s.acceleration * 0.1 + s.cornering * 0.06 + p.traits.finalStretch * 0.08;

/** The figures behind the race run from about 48 to 106. On the screen the best a horse can ever become is 100, and a plain one has room above it. */
export const outOf100 = (figure: number) => Math.round(Math.max(1, Math.min(100, 100 - (106 - figure) * 1.7)));

/** What a horse is worth without the mood of a race day. */
export function horsePoints(profile: HorseProfile, s: HorseBaseStats = profile.stats): number {
  return profile.points ?? outOf100(built(s, profile));
}

/** The figure the riders and the crowd get to see. */
export function shownRating(h: Pick<HorseSimState, 'effectiveStats' | 'profile' | 'day'>): number {
  const day = h.day ? dayPoints(h.day) : 0;
  return h.profile.points === undefined ? outOf100(built(h.effectiveStats, h.profile) + day) : Math.max(1, Math.min(100, h.profile.points + Math.round(day)));
}

const HP_UNKNOWN = 50;
/**
 * Points for a horse of the real programme. The level of the race comes from the official handicap figures of its field (a maiden
 * stands near 30, a good handicap near 80, the best horses of the country above 110); where the horse stands in it from its chance,
 * by AGF or by form. Twice the chance of an average runner is worth 6.5 points.
 */
export function programmePoints(chance: number, runners: number, handicaps: number[]): number {
  const known = handicaps.filter((hp) => hp > 0);
  const level = 38 + 0.38 * Math.min(125, known.length ? known.reduce((a, b) => a + b, 0) / known.length : HP_UNKNOWN);
  const share = Math.max(-19, Math.min(15, Math.log2(Math.max(0.0005, chance) * runners) * 6.5));
  return Math.round(Math.max(15, Math.min(99, level + share)));
}
