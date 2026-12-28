import { isOwn, OWN_ID } from '../data/ownHorse';
import { HorseProfile, RunningStyle } from '../types/game';
import { plansFor } from './tactics';

const KEY = 'horsefun_plans';

function read(): Record<string, RunningStyle> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}

/** How the player wants this horse ridden: the last choice, or what suits the horse best. */
export function planFor(horse: Pick<HorseProfile, 'id' | 'style'>): RunningStyle {
  const chosen = read()[isOwn(horse.id) ? OWN_ID : horse.id];
  return plansFor(horse.style).includes(chosen) ? chosen : horse.style;
}

export function rememberPlan(horseId: string, plan: RunningStyle) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [isOwn(horseId) ? OWN_ID : horseId]: plan }));
  } catch { /* Private windows forget; the plan of this race still stands */ }
}
