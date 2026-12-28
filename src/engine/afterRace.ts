import { HorseSimState } from '../types/game';
import { spentness } from './RaceSimulationEngine';

/** What a horse does once the race is off its back. */
export type HorseManner = 'toss' | 'prance' | 'hang' | 'shake' | 'stretch' | 'gaze';
/** What its rider does: the first five belong to a winner, the others to everybody else. */
export type RiderManner = 'fist' | 'wings' | 'sky' | 'hug' | 'twirl' | 'pat' | 'slump' | 'shakehead' | 'wave' | 'lookback';

export interface Manners {
  horse: HorseManner;
  rider: RiderManner;
}

const WINNERS: RiderManner[] = ['fist', 'wings', 'sky', 'hug', 'twirl'];
const PLACED: RiderManner[] = ['wave', 'pat', 'lookback'];
const BEATEN: RiderManner[] = ['slump', 'shakehead', 'pat', 'lookback'];

/** 0 to 1 from a few words, the same on every phone. */
export function lot(...words: (string | number)[]): number {
  let h = 2166136261;
  for (const c of words.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const pick = <T,>(from: readonly T[], at: number): T => from[Math.min(from.length - 1, Math.floor(at * from.length))];

function horseManner(h: HorseSimState, at: number): HorseManner {
  const spent = spentness(h);
  if (spent > 0.72) return at < 0.7 ? 'hang' : 'stretch';
  if (h.rank === 1) return pick(['prance', 'toss', 'gaze'] as const, at);
  switch (h.day?.mood) {
    case 'fiery': return at < 0.6 ? 'prance' : 'toss';
    case 'proud': return at < 0.6 ? 'gaze' : 'prance';
    case 'cheerful': return at < 0.5 ? 'toss' : 'shake';
    case 'nervous': return at < 0.6 ? 'prance' : 'gaze';
    case 'sulky': return at < 0.6 ? 'shake' : 'toss';
    case 'sleepy': return at < 0.6 ? 'stretch' : 'hang';
    default: return pick(['stretch', 'shake', 'gaze', 'toss'] as const, at);
  }
}

/** Settled the moment a horse is home, from its finishing time: no two races end in the same picture. */
export function mannersOf(h: HorseSimState): Manners {
  const race = Math.round((h.finishTimeSec ?? 0) * 1000);
  return {
    horse: horseManner(h, lot(h.id, race, 'horse')),
    rider: pick(h.rank === 1 ? WINNERS : h.rank <= 3 ? PLACED : BEATEN, lot(h.jockey.id, race, 'rider')),
  };
}
