/**
 * The bit of a race that is luck, weighed by how it is ridden. Twice in a race fortune looks at every horse: a second wind,
 * a slip, or, most of the time, nothing. A good ride draws the first more often and the second less; a horse that is run off
 * its feet or on wet ground slips more. The draw comes from the seed, so the same race ridden the same way goes the same way.
 */

export type Luck = 'wind' | 'slip';

export interface LuckState {
  /** 0 to 1: how well the horse is being ridden. */
  skill: number;
  /** Ridden past its comfortable tempo, or nearly out of breath. */
  strained: boolean;
  wet: boolean;
}

/** Breath a second wind gives back. */
export const LUCK_BREATH = 6;
/** Km/h a slip costs, and for how long. */
export const SLIP_KMH = 1.4;
export const SLIP_SEC = 1.3;
export const LUCK_MOMENTS = 2;

/** 0 to 1, the same everywhere for the same words. */
function draw(...words: (string | number)[]): number {
  let h = 2166136261;
  for (const c of words.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Share of the way at which the moment comes: once before halfway, once before the straight. */
export const luckAt = (seed: number, horse: string, moment: number): number => [0.24, 0.55][moment] + draw(seed, horse, 'when', moment) * 0.14;

export const luckChances = (s: LuckState) => {
  const skill = Math.max(0, Math.min(1, s.skill));
  return { wind: 0.05 + skill * 0.13, slip: (0.11 + (s.strained ? 0.07 : 0) + (s.wet ? 0.04 : 0)) * (1 - skill * 0.7) };
};

export function drawLuck(seed: number, horse: string, moment: number, state: LuckState): Luck | null {
  const { wind, slip } = luckChances(state);
  const at = draw(seed, horse, 'luck', moment);
  return at < slip ? 'slip' : at > 1 - wind ? 'wind' : null;
}
