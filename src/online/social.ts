/**
 * Chat, friends and calls: the rules and the language that the game and the hall of the server (online/hall.ts) share.
 * Like protocol.ts it is read by both sides and imports nothing of the game.
 */
import { CHAT_LENGTH, foulTalk, Line, LineRefusal } from './protocol';

/** The first rider opens a race, and that long later the horses leave, full or not. */
export const OPEN_WAIT_SECONDS = 30;
/** Who arrives later than this before the start gets the next race. */
export const LAST_CALL_SECONDS = 3;
/** That many different riders who report the same line take it away and silence its author. */
export const REPORTS_TO_HIDE = 3;
export const SILENCE_MS = 24 * 3_600_000;
export const FRIENDS = 100;

/** What somebody wrote as the others may see it, or why they may not. */
export function cleanLine(raw: unknown): { text: string } | { why: LineRefusal } {
  // Control and direction marks could turn the text of others around
  const text = String(raw ?? '').normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029]/gu, (c) => (c === '\u200d' ? c : ' ')).replace(/\p{M}{3,}/gu, '').replace(/\s+/g, ' ').trim();
  const short = Array.from(text).slice(0, CHAT_LENGTH).join('').trim();
  if (!short) return { why: 'empty' };
  if (foulTalk(short)) return { why: 'rude' };
  if (/https?:|www\.|\S@\S+\.\S|\b[\w-]+\.(com|net|org|io|gg|me|tr|co|app|xyz|info|ru|link|dev|site|online|shop)\b/i.test(short)) return { why: 'link' };
  // A telephone number, however it is spaced; race times and room codes are shorter
  if (/(?:\d[\s().+/-]*){9,}/.test(short)) return { why: 'link' };
  return { text: short };
}

/** One rider as a friend sees them. */
export interface Friend {
  name: string;
  horse: string;
  /** Has the online part of the game open now. */
  here: boolean;
  /** When they were last there. */
  seen: number;
}

export interface Social {
  friends: Friend[];
  /** They want to be friends. */
  asks: Friend[];
  /** Asked, and not answered yet. */
  asked: string[];
  blocked: string[];
}

export interface OpenTable {
  riders: number;
  /** Milliseconds from now until the horses leave. */
  leavesIn: number;
  course: number;
}

export interface Report {
  /** What was reported: a line of the public chat, of a room, or a rider. */
  what: string;
  name: string;
  text: string;
  by: number;
  at: number;
  /** The author may not write until then. */
  silenced: number;
}

export interface Invitation {
  code: string;
  title: string;
  by: string;
}

export type HallAsk =
  | { t: 'hello'; key: string; horse: string }
  | { t: 'say'; text: string }
  | { t: 'report'; /** A line of the public chat. */ id: number }
  | { t: 'accuse'; name: string }
  | { t: 'befriend'; name: string }
  /** Takes back a friendship, a question or somebody else's question. */
  | { t: 'part'; name: string }
  | { t: 'block'; name: string; on: boolean }
  /** Calls a friend into a room. */
  | { t: 'invite'; name: string; code: string }
  /** Where notifications for this phone go; empty when it wants none. */
  | { t: 'phone'; token: string; before?: string }
  | { t: 'reports' }
  | { t: 'forgive'; what: string };

export type HallTell =
  | { t: 'welcome'; name: string | null; mod: boolean; push: boolean; lines: Line[] }
  | { t: 'now'; here: number; table: OpenTable | null }
  | { t: 'said'; line: Line }
  | { t: 'gone'; id: number }
  | { t: 'unsaid'; why: LineRefusal }
  | ({ t: 'social' } & Social)
  | ({ t: 'called' } & Invitation)
  | { t: 'done'; what: 'reported' | 'asked' | 'invited' | 'away' | 'nobody' | 'full' | 'soon'; name: string }
  | { t: 'reports'; reports: Report[] };
