import { HorseSimState } from '../types/game';

/** What a horse is worth in today's race, out of 100, from the same figures the race itself is run with. */
export function raceRating(h: Pick<HorseSimState, 'effectiveStats' | 'profile'>): number {
  const s = h.effectiveStats;
  return Math.round(Math.min(100, s.speed * 0.34 + s.stamina * 0.22 + s.sprint * 0.2 + s.acceleration * 0.1 + s.cornering * 0.06 + h.profile.traits.finalStretch * 0.08));
}
