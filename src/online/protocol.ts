import type { Dress } from '../data/ownHorse';

/**
 * What the game and the room server (online/worker.ts) say to each other. Both sides import this file, so it may
 * not import anything of the game itself but types.
 *
 * Every horse has exactly one owner: its rider's phone, or for the horses nobody rides the phone of one player, the
 * "pacer". The owner simulates the horse and reports it a few times a second; everyone else carries the horse on from
 * the last report. The server passes the reports on, keeps the clock and writes the official result.
 */
export const PROTOCOL = 3;
/** Phones on this version may still ride along; they show own horses as one from the stable. */
export const OLDEST_PROTOCOL = 2;

export const FIELD_SIZE = 10;
/** Between "to the gates" and the gates opening: the phones load the course in this time. */
export const LOADING_SECONDS = 14;
export const NAME_LENGTH = 12;
export const ROOM_CODE_LENGTH = 5;
/** Letters and digits that cannot be mistaken for each other when a code is read out. */
export const CODE_LETTERS = 'ABCDEFGHJKLMNPRSTUVYZ23456789';

export const HORSE_IDS = [
  'bold_pilot', 'karayel', 'turbo', 'kafkasli', 'ribella', 'yavuzstar',
  'hizlibatur', 'ayabakan', 'long_runner', 'piano_sonata', 'sahbatur', 'bosphorus_star',
] as const;
/** Every horse of the roster a rider may bring. Written out so that the room server does not carry the roster; tools/qa/online.ts holds it to the roster. */
export const RIDEABLE_IDS: readonly string[] = [
  ...HORSE_IDS,
  'grand_ekinoks', 'dinyeper', 'trapper', 'nadas', 'popular_demand', 'win_river_win', 'sabirli', 'inspector', 'devir', 'johny_guitar', 'airman',
  'call_to_victory', 'burgas', 'finesse', 'hasafet', 'kurtiniadis', 'fly_by_me', 'graystorm', 'hep_beraber', 'powerman', 'zafer_atesi', 'ulan_bator',
  'distant_shining', 'yavuzhan', 'cas', 'haberbatur', 'devirhan', 'yilmabasar', 'asemez', 'ucanoglu', 'ozgunhan', 'odin', 'toraman', 'minimo',
  'volga_2', 'tunca', 'yelhan', 'timurhan', 'mirhat', 'tansel', 'bozdag', 'kardescan', 'deniz_efe', 'ozmen_bey', 'oguzboylu', 'son_of_cooger',
  'dragon_flame', 'bay_nalcakan', 'dapper_man', 'charabanc', 'cutha', 'borrego', 'al_tan', 'general_briella', 'upamecano', 'poetry_in_motion',
  'truely', 'the_protecter', 'caboose', 'loco_sugar', 'rattlesnake', 'whizbang',
];

export interface OnlineCourse {
  name: string;
  hippodrome: string;
  distance: number;
  surface: 'turf' | 'dirt' | 'synthetic';
  weather: 'sunny' | 'partly_cloudy' | 'sunset' | 'night' | 'overcast' | 'light_rain' | 'foggy' | 'snow';
}
export const COURSES: readonly OnlineCourse[] = [
  { name: 'İstanbul Sprint', hippodrome: 'veliefendi', distance: 1400, surface: 'turf', weather: 'sunny' },
  { name: 'Ege Akşamı', hippodrome: 'sirinyer', distance: 1400, surface: 'dirt', weather: 'sunset' },
  { name: 'Başkent Koşusu', hippodrome: 'ankara', distance: 1600, surface: 'turf', weather: 'partly_cloudy' },
  { name: 'Çukurova Kumu', hippodrome: 'yesiloba', distance: 1300, surface: 'dirt', weather: 'sunny' },
  { name: 'Boğaz Gecesi', hippodrome: 'veliefendi', distance: 1600, surface: 'synthetic', weather: 'night' },
  { name: 'Uludağ Yağmuru', hippodrome: 'osmangazi', distance: 1400, surface: 'turf', weather: 'light_rain' },
  { name: 'Akdeniz Sentetiği', hippodrome: 'antalya', distance: 1500, surface: 'synthetic', weather: 'sunset' },
  { name: 'Kartepe Kumu', hippodrome: 'kartepe', distance: 1400, surface: 'dirt', weather: 'overcast' },
  { name: 'Kapadokya Balonları', hippodrome: 'kapadokya', distance: 1500, surface: 'dirt', weather: 'sunny' },
  { name: 'Yayla Sisi', hippodrome: 'trabzon', distance: 1600, surface: 'turf', weather: 'foggy' },
  { name: 'Palandöken Karı', hippodrome: 'erzurum', distance: 1300, surface: 'dirt', weather: 'snow' },
  { name: 'Van Gölü Koşusu', hippodrome: 'van', distance: 1800, surface: 'turf', weather: 'partly_cloudy' },
  { name: 'Ayçiçeği Sprinti', hippodrome: 'edirne', distance: 1200, surface: 'turf', weather: 'sunny' },
  { name: 'Bodrum Gün Batımı', hippodrome: 'bodrum', distance: 1400, surface: 'synthetic', weather: 'sunset' },
];

/** One horse as its owner sees it: [index in the field, metres run, metres per second over the ground, lane, lanes per second sideways, tempo 0-100, breath 0-100, flags, strikes so far]. */
export type HorseReport = [number, number, number, number, number, number, number, number, number];
export const SPRINTING = 1;
export const REINED_IN = 2;

export interface RoomPlayer {
  seat: number;
  name: string;
  horse: string;
  ready: boolean;
  /** Mane, tack and, for a home-bred horse, the horse itself. */
  dress?: Dress;
}

export interface FieldEntry {
  horse: string;
  /** The seat of the player who rides it; null when nobody does. */
  seat: number | null;
  name: string | null;
  dress?: Dress;
}

export interface RaceCard {
  no: number;
  seed: number;
  course: number;
  /** Server clock, milliseconds, when the gates open. */
  startAt: number;
  field: FieldEntry[];
}

/** A rider who has been in a friends' room; the room remembers them and what they have done there. */
export interface Member {
  name: string;
  /** The horse they came with last. */
  horse: string;
  races: number;
  wins: number;
  points: number;
  /** When they were last here, milliseconds. */
  seen: number;
  /** Their quickest time in this room by course, seconds. */
  bests: Record<number, number>;
}

/** What makes a race worth telling: a personal best, the best time of the room or of everybody who ever rode the course. */
export interface News {
  index: number;
  kind: 'best' | 'room' | 'course';
  /** The time that stood until now; absent for the first one. */
  before?: { name: string; time: number };
}

/** One line of a chat. */
export interface Line {
  id: number;
  at: number;
  /** Empty for what the room itself has to tell. */
  name: string;
  text: string;
}
export const CHAT_LENGTH = 160;
export type LineRefusal = 'empty' | 'rude' | 'link' | 'fast' | 'silenced' | 'guest';

export interface Placing {
  index: number;
  /** Seconds; null for a horse whose time was never reported. */
  time: number | null;
}

export type ClientMessage =
  | { t: 'hello'; v: number; key: string; name: string; horse: string; dress?: Dress }
  | { t: 'pick'; horse: string; dress?: Dress }
  | { t: 'ready'; on: boolean }
  | { t: 'course'; course: number }
  /** The owner of a friends' room sends everybody to the gates. */
  | { t: 'start' }
  | { t: 'clock'; c: number }
  | { t: 's'; r: number; c: number; h: HorseReport[] }
  | { t: 'home'; r: number; h: [number, number][] }
  /** Whoever founded a friends' room gives it a name. */
  | { t: 'title'; title: string }
  /** Out of the race, but still in the room. */
  | { t: 'leave' }
  /** In a friends' room. */
  | { t: 'say'; text: string }
  | { t: 'report'; id: number }
  /** "Let us race": tells the members who are not here. */
  | { t: 'call' }
  /** After an open race: the same riders once more, in a room of their own. */
  | { t: 'again' };

export type ServerMessage =
  | { t: 'room'; you: number; open: boolean; /** What friends type in; for an open race the slot and table to come back to. */ code: string; owner: number; course: number; leavesAt: number | null; racing: boolean; players: RoomPlayer[]; /** This server takes every horse of the roster, not only HORSE_IDS. */ stable?: true }
  | { t: 'go'; now: number; pacer: number; gone: number[]; race: RaceCard }
  | { t: 'clock'; c: number; now: number }
  | { t: 's'; r: number; c: number; h: HorseReport[] }
  | { t: 'pacer'; r: number; seat: number; /** Riders who have left; their horses run on with the pacer. */ gone: number[] }
  | { t: 'home'; r: number; h: [number, number][] }
  | { t: 'end'; r: number; order: Placing[]; /** League points by index in the field; absent when the race does not count. */ points?: [number, number][] }
  /** Sent when it changes: the name of a friends' room and everybody who belongs to it. */
  | { t: 'book'; title: string; /** You founded it. */ yours: boolean; members: Member[] }
  | { t: 'news'; r: number; news: News[] }
  | { t: 'chat'; lines: Line[] }
  | { t: 'said'; line: Line }
  | { t: 'gone'; id: number }
  | { t: 'unsaid'; why: LineRefusal }
  | { t: 'reported' }
  /** How many members a call reached; null when the last one was only just now. */
  | { t: 'told'; members: number | null }
  | { t: 'again'; code: string; by: string }
  | { t: 'taken' }
  | { t: 'refused'; why: 'full' | 'racing' | 'version' | 'unknown' | 'busy' };

const fold = (s: string) =>
  s.toLocaleLowerCase('tr-TR').replace(/[ıİ]/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o')
    .replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's');
const RUDE_ANYWHERE = ['orospu', 'yarrak', 'amcik', 'gotver', 'pezevenk', 'kahpe', 'fuck', 'bitch', 'nigger', 'nigga', 'hitler'];
/** Rude only as a word of their own: "Klasik" and "Nazife" are fine. */
const RUDE_WORDS = ['pic', 'sik', 'amk', 'aq', 'ibne', 'got', 'shit', 'cunt', 'nazi', 'porn', 'rape'];
export const isRude = (name: string) => {
  const plain = fold(name);
  return RUDE_ANYWHERE.some((r) => plain.replace(/[^a-z]/g, '').includes(r)) || plain.split(/[^a-z]+/).some((w) => RUDE_WORDS.includes(w));
};

const FOUL_START = ['sikt', 'sike', 'siki', 'sikm', 'amına', 'amina', 'amcı', 'piçl', 'piçs', 'ibne', 'gavat', 'yavşa', 'kaltak'];
const FOUL_WORDS = ['sik', 'amk', 'aq', 'amq', 'piç', 'pic', 'göt', 'götü', 'götün', 'götüne', 'götünü', 'nazi', 'shit', 'cunt', 'porn', 'porno', 'rape', 'oç'];
/**
 * Foul language in a sentence. Milder than isRude, which looks through the gaps of a name: "yar rakip" and "sık sık" are
 * fine here, so ı and i are kept apart.
 */
export function foulTalk(text: string): boolean {
  // "s i k" and "a.m.k" are one word
  const words = text.toLocaleLowerCase('tr-TR').replace(/\b(\p{L})(?:[\s.*_-]+(?=\p{L}(?!\p{L})))/gu, '$1').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.some((w) => FOUL_WORDS.includes(w) || FOUL_START.some((f) => w.startsWith(f)) || RUDE_ANYWHERE.some((r) => fold(w).includes(r)));
}

/** The nickname as the others see it: letters, digits and single spaces, never empty and never foul. */
export function cleanName(raw: unknown, seat: number): string {
  const name = String(raw ?? '').normalize('NFC').replace(/[^\p{L}\p{N} ]/gu, '').replace(/ +/g, ' ').trim().slice(0, NAME_LENGTH).trim();
  return !name || isRude(name) ? `Jokey ${seat + 1}` : name;
}

export const TITLE_LENGTH = 24;
/** Empty when there is no name fit to be shown. */
export function cleanTitle(raw: unknown): string {
  const title = String(raw ?? '').normalize('NFC').replace(/[^\p{L}\p{N} '’!.&-]/gu, '').replace(/ +/g, ' ').trim().slice(0, TITLE_LENGTH).trim();
  return isRude(title) ? '' : title;
}

export const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);
export const isCode = (code: string) => code.length === ROOM_CODE_LENGTH && [...code].every((c) => CODE_LETTERS.includes(c));
