/** The rules of the league. The server (online/) and the game both read this file, so it imports nothing but the protocol. */
import { isRude, NAME_LENGTH } from './protocol';

/** For the first four home, horses of the computer counted. */
export const LEAGUE_POINTS = [10, 6, 4, 2] as const;
/** A race counts once this many people with a username have started in it. */
export const LEAGUE_RIDERS = 2;
export const NAME_MINIMUM = 3;
export const KEY_LENGTH = 16;

export const pointsFor = (place: number) => LEAGUE_POINTS[place - 1] ?? 0;

/** One table a month, in Turkish time, and one for good. */
export const seasonOf = (now: number) => new Date(now + 3 * 3_600_000).toISOString().slice(0, 7);
export const ALL_TIME = 'all';

export interface LeagueRow {
  place: number;
  name: string;
  /** The horse of the last race that counted. */
  horse: string;
  points: number;
  wins: number;
  races: number;
}

export interface LeagueTable {
  season: string;
  top: LeagueRow[];
  riders: number;
  /** The one who asks: null without a username, place 0 without a race in this season. */
  me: LeagueRow | null;
}

/** The quickest time of one rider on one course. */
export interface CourseTime {
  course: number;
  name: string;
  horse: string;
  time: number;
  at: number;
}

export interface Run {
  at: number;
  course: number;
  horse: string;
  place: number;
  /** Null when the rider did not finish. */
  time: number | null;
  /** People in the race. */
  riders: number;
}

/** All online races of one rider. */
export interface Career {
  name: string;
  races: number;
  wins: number;
  podiums: number;
  /** Races in a row among the first three: now, and the longest ever. */
  streak: number;
  longest: number;
  points: number;
  /** The latest first. */
  runs: Run[];
  bests: CourseTime[];
  /** The best time of everybody, by course. */
  records: CourseTime[];
}

/** For every course the best time of everybody and one's own. */
export interface Records {
  records: CourseTime[];
  mine: CourseTime[];
}

export interface CourseBoard {
  top: CourseTime[];
  /** The one who asks: null without a time here. */
  me: { place: number; time: number } | null;
}

export interface MyRoom {
  code: string;
  title: string;
  members: number;
  /** The last race or visit. */
  at: number;
  /** How many are in it now. */
  here?: number;
}

export const xpOf = (c: Pick<Career, 'races' | 'wins' | 'podiums'>) => c.races * 5 + c.podiums * 10 + c.wins * 15;
const RANKS: readonly [number, string][] = [[0, 'Çırak'], [50, 'Aday jokey'], [200, 'Jokey'], [500, 'Usta jokey'], [1200, 'Baş jokey'], [3000, 'Efsane']];
/** What a rider may call themselves, and how far it is to the next title. */
export function rankOf(xp: number) {
  const at = RANKS.filter(([from]) => xp >= from).length - 1;
  const next = RANKS[at + 1];
  return { title: RANKS[at][1], next: next?.[1] ?? null, missing: next ? next[0] - xp : 0, done: next ? (xp - RANKS[at][0]) / (next[0] - RANKS[at][0]) : 1 };
}

/** How good a time is: 100 for the record of the course, 0 from a tenth slower on. */
export const paceMark = (time: number, record: number) => Math.round(100 * Math.min(1, Math.max(0, 1 - (time / record - 1) * 10)));

export type NameRefusal = 'short' | 'rude' | 'taken' | 'busy';

/** The username as it will be shown, or why it cannot be had. */
export function wantedName(raw: unknown): { name: string } | { why: NameRefusal } {
  const name = String(raw ?? '').normalize('NFC').replace(/[^\p{L}\p{N} ]/gu, '').replace(/ +/g, ' ').trim().slice(0, NAME_LENGTH).trim();
  if (name.replace(/ /g, '').length < NAME_MINIMUM) return { why: 'short' };
  if (isRude(name)) return { why: 'rude' };
  // What riders without a username are called
  if (/^(jokey|misafir) ?\d+$/i.test(name)) return { why: 'taken' };
  return { name };
}

/** Names that look the same to a reader are the same: "Rüzgâr", "ruzgar" and "RÜZGAR". */
export const sameName = (name: string) =>
  name.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}/gu, '').replace(/ /g, '');
