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

export type NameRefusal = 'short' | 'rude' | 'taken' | 'busy';

/** The username as it will be shown, or why it cannot be had. */
export function wantedName(raw: unknown): { name: string } | { why: NameRefusal } {
  const name = String(raw ?? '').normalize('NFC').replace(/[^\p{L}\p{N} ]/gu, '').replace(/ +/g, ' ').trim().slice(0, NAME_LENGTH).trim();
  if (name.replace(/ /g, '').length < NAME_MINIMUM) return { why: 'short' };
  if (isRude(name)) return { why: 'rude' };
  // What riders without a username are called
  if (/^jokey ?\d+$/i.test(name)) return { why: 'taken' };
  return { name };
}

/** Names that look the same to a reader are the same: "Rüzgâr", "ruzgar" and "RÜZGAR". */
export const sameName = (name: string) =>
  name.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}/gu, '').replace(/ /g, '');
