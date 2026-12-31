/** The horse a player breeds and names. The room server checks what phones send with this file, so it imports nothing of the game. */
import { HORSE_IDS, isRude } from '../online/protocol';
import { HorseLook, readLook } from './look';

export const OWN_ID = 'own_horse';
/** In a race several own horses can meet; each then carries its place in the field behind the id. */
export const isOwn = (id: string) => id.startsWith(OWN_ID);
/** The horse to ride online: the room server knows only some of the stable by name, the first of them stands in for the rest. */
export const onlineHorseId = (id: string): string => (isOwn(id) || (HORSE_IDS as readonly string[]).includes(id) ? id : HORSE_IDS[0]);

export const OWN_COATS = ['doru', 'koyu_doru', 'al', 'sari_al', 'kir', 'siyah', 'yagiz', 'kula', 'boz'] as const;
export const OWN_STYLES = ['front_runner', 'stalker', 'balanced', 'closer'] as const;
export const OWN_TRIPS = ['short', 'middle', 'long'] as const;
export const OWN_GROUNDS = ['turf', 'dirt', 'synthetic'] as const;
export const OWN_NAME_LENGTH = 16;
/** Speed, stamina, sprint, acceleration, cornering, wet track: how often each has been trained. */
export const TRAINED_MOST = 10;

export interface OwnHorse {
  name: string;
  coat: (typeof OWN_COATS)[number];
  blaze: boolean;
  /** White on front left, front right, hind left, hind right. */
  socks: [boolean, boolean, boolean, boolean];
  style: (typeof OWN_STYLES)[number];
  trip: (typeof OWN_TRIPS)[number];
  ground: (typeof OWN_GROUNDS)[number];
}

export const GEAR_SLOTS = ['headgear', 'bridle', 'saddle_pad', 'leg_wraps', 'charm'] as const;

/** All that the others need to see and race against somebody's horse. */
export interface Dress {
  look: HorseLook;
  gear: Partial<Record<(typeof GEAR_SLOTS)[number], string>>;
  own?: OwnHorse & { trained: number[] };
}

const oneOf = <T extends string>(list: readonly T[], raw: unknown): T => list.find((x) => x === raw) ?? list[0];
export const tidyHorseName = (raw: unknown) => String(raw ?? '').normalize('NFC').replace(/[^\p{L}\p{N} ]/gu, '').replace(/ +/g, ' ').trimStart().slice(0, OWN_NAME_LENGTH);

/** Null when the name cannot be shown to others. */
export function readOwnHorse(raw: unknown): OwnHorse | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Record<keyof OwnHorse, unknown>>;
  const name = tidyHorseName(r.name).trim();
  if (name.length < 2 || isRude(name)) return null;
  const socks = Array.isArray(r.socks) ? r.socks : [];
  return {
    name, coat: oneOf(OWN_COATS, r.coat), blaze: r.blaze === true, socks: [socks[0] === true, socks[1] === true, socks[2] === true, socks[3] === true],
    style: oneOf(OWN_STYLES, r.style), trip: oneOf(OWN_TRIPS, r.trip), ground: oneOf(OWN_GROUNDS, r.ground),
  };
}

export function readDress(raw: unknown): Dress | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { look?: unknown; gear?: Record<string, unknown>; own?: { trained?: unknown } };
  const gear: Dress['gear'] = {};
  for (const slot of GEAR_SLOTS) {
    const id = r.gear?.[slot];
    if (typeof id === 'string' && /^gear_[a-z_]{1,32}$/.test(id)) gear[slot] = id;
  }
  const own = readOwnHorse(r.own);
  const trained = Array.isArray(r.own?.trained) ? r.own.trained : [];
  const level = (v: unknown) => Math.max(0, Math.min(TRAINED_MOST, Math.floor(Number(v)) || 0));
  return { look: readLook(r.look), gear, ...(own && { own: { ...own, trained: [0, 1, 2, 3, 4, 5].map((i) => level(trained[i])) } }) };
}
