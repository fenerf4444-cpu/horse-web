import { HORSES } from '../data/roster';
import { HORSE_PRICES } from '../data/story';
import { horsePoints } from './raceRating';

/** The asking price: the one set for the horse, or else one that follows its points. */
export function priceOf(id: string): number {
  if (HORSE_PRICES[id]) return HORSE_PRICES[id];
  const horse = HORSES.find((h) => h.id === id);
  return horse ? Math.round((1_000_000 + Math.max(0, horsePoints(horse) - 75) * 70_000) / 50_000) * 50_000 : 1_000_000;
}
