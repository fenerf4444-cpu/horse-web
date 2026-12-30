import { IS_APP } from '../utils/platform';
import { Career, CourseBoard, KEY_LENGTH, LeagueTable, MyRoom, NameRefusal, Records } from './league';
import { CODE_LETTERS } from './protocol';

export const SERVER: string = import.meta.env?.VITE_ONLINE_SERVER ?? 'wss://horsetjk-online.sinyal.workers.dev';

const KEY = 'horsetjk_rider_key';
const NAME = 'horsetjk_username';
let key = '';

const read = (what: string) => {
  try {
    return localStorage.getItem(what) ?? '';
  } catch {
    return '';
  }
};
const write = (what: string, value: string) => {
  try {
    if (value) localStorage.setItem(what, value);
    else localStorage.removeItem(what);
  } catch {
    // Private browsing: the username lasts as long as the page.
  }
};

const cleanKey = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
const isKey = (k: string) => k.length === KEY_LENGTH && [...k].every((c) => CODE_LETTERS.includes(c));

/** What this phone proves its username with. The rider can write it down and carry the name to another phone. */
export function riderKey(): string {
  if (key) return key;
  key = read(KEY);
  if (!isKey(key)) {
    key = Array.from(crypto.getRandomValues(new Uint32Array(KEY_LENGTH)), (n) => CODE_LETTERS[n % CODE_LETTERS.length]).join('');
    write(KEY, key);
  }
  return key;
}
export const spelledKey = () => riderKey().match(/.{4}/g)!.join(' ');

let username = read(NAME);
/** Empty until a username has been taken. */
export const myName = () => username;

const GUEST = 'horsetjk_guest';
/** What a guest is called; stays the same on this phone until they take a username. Empty for those who have not chosen to play as a guest. */
export const guestName = () => read(GUEST);
export function playAsGuest() {
  if (!guestName()) write(GUEST, `Misafir ${1000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 9000)}`);
}
export const calledOnline = () => username || guestName();

const keepName = (name: string) => {
  username = name;
  write(NAME, name);
};

async function ask<T>(what: 'name' | 'table' | 'leave' | 'career' | 'course' | 'records' | 'rooms' | 'hide' | 'ways' | 'google', body: object): Promise<T> {
  // Plain text spares the browser a second request to ask for permission
  const answer = await fetch(`${SERVER.replace(/^ws/, 'http')}/league/${what}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(12_000) });
  if (!answer.ok) throw new Error(`league ${answer.status}`);
  return (await answer.json()) as T;
}

/** Null when the name is ours now, otherwise why not. */
export async function claimName(name: string): Promise<NameRefusal | null> {
  const got = await ask<{ name: string } | { why: NameRefusal }>('name', { key: riderKey(), name });
  if ('why' in got) return got.why;
  keepName(got.name);
  return null;
}

export async function leagueTable(all: boolean): Promise<LeagueTable> {
  const table = await ask<LeagueTable>('table', { key: riderKey(), all });
  keepName(table.me?.name ?? '');
  return table;
}

/** Brings a username over from another phone; false when nobody has this code. */
export async function moveHere(code: string): Promise<boolean> {
  const other = cleanKey(code);
  if (!isKey(other)) return false;
  const { me } = await ask<LeagueTable>('table', { key: other });
  if (!me) return false;
  key = other;
  write(KEY, other);
  keepName(me.name);
  return true;
}

export async function leaveLeague() {
  await ask('leave', { key: riderKey() });
  keepName('');
}

/** Our own career, or that of another rider; null when nobody is called that. */
export const career = (name?: string) => ask<Career | null>('career', { key: riderKey(), name });
export const courseBoard = (course: number) => ask<CourseBoard>('course', { key: riderKey(), course });
export const records = () => ask<Records>('records', { key: riderKey() });
export const myRooms = () => ask<MyRoom[]>('rooms', { key: riderKey() });
export const hideRoom = (code: string) => ask('hide', { key: riderKey(), code });

/** Whether the server can sign riders in with Google, and whether this one already has. */
export const googleWays = () => ask<{ google: boolean; linked: boolean }>('ways', { key: riderKey() });

const SECRET = 'horsetjk_google_secret';
/** Leaves for Google's page: in the browser this very page, in the app the phone's browser. */
export async function goToGoogle() {
  const secret = crypto.randomUUID();
  write(SECRET, secret);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)));
  const proof = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  location.href = `${SERVER.replace(/^ws/, 'http')}/google?${new URLSearchParams({ proof, to: IS_APP ? 'app' : location.origin })}`;
}

/** The name now on this phone; null when the Google account is tied to it but no name has been taken yet. */
export async function backFromGoogle(ticket: string): Promise<{ name: string | null } | { why: 'ticket' } | { why: 'other'; name: string }> {
  const secret = read(SECRET);
  if (!secret || ticket === 'no') return { why: 'ticket' };
  const got = await ask<Awaited<ReturnType<typeof backFromGoogle>>>('google', { key: riderKey(), ticket, secret });
  write(SECRET, '');
  if (!('why' in got) && got.name) keepName(got.name);
  return got;
}
