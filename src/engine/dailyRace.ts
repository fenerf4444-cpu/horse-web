import { HIPPODROMES, HORSES, JOCKEYS } from '../data/roster';
import { COURSES } from '../online/protocol';
import type { Ghost } from './ghost';
import type { RaceConfig } from './RaceSimulationEngine';

/**
 * The race of the day: the same course, horse, field and draw on every phone, one counted ride. Everything follows from
 * the day number, so no server has to hand it out. The day turns at midnight in Turkey.
 */

const DAY_MS = 86_400_000;
const TURKEY_MS = 3 * 3_600_000;
const FIELD = 8;

export const dayNumber = (now = Date.now()) => Math.floor((now + TURKEY_MS) / DAY_MS);

export const dayLabel = (day: number) =>
  new Date(day * DAY_MS).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** A small fixed generator, so that the same day gives the same race everywhere. */
function drawsFor(day: number) {
  let a = Math.imul(day, 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dailyRace(day: number) {
  const next = drawsFor(day);
  const course = COURSES[Math.floor(next() * COURSES.length)];
  const horses = [...HORSES];
  for (let i = horses.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [horses[i], horses[j]] = [horses[j], horses[i]];
  }
  const field = horses.slice(0, FIELD);
  const mine = Math.floor(next() * FIELD);
  return { course, field, mine, seed: 1 + Math.floor(next() * 900000) };
}

export function dailyConfig(day: number, ghost: Ghost | null, counts: boolean): RaceConfig {
  const { course, field, mine, seed } = dailyRace(day);
  const customField = field.map((horse, i) => ({
    horse,
    jockey: JOCKEYS[i % JOCKEYS.length],
    gate: i,
    saddleNumber: i + 1,
    algoPower: 62,
    winProb: 1 / FIELD,
    algoStyle: horse.style === 'front_runner' ? ('KACAK' as const) : horse.style === 'closer' ? ('BEKLEME' as const) : ('ORTA' as const),
    volatility: 0,
    isPlayer: i === mine,
  }));
  return {
    mode: 'free',
    raceName: `Günün Koşusu · ${course.name}`,
    hippodrome: HIPPODROMES.find((h) => h.id === course.hippodrome) ?? HIPPODROMES[0],
    distanceMeters: course.distance,
    surface: course.surface,
    weather: course.weather,
    playerHorse: customField[mine].horse,
    playerJockey: customField[mine].jockey,
    opponentCount: FIELD - 1,
    aiDifficulty: 0.75,
    seed,
    customField,
    daily: { day, ghost, counts },
  };
}

// ---- what this phone remembers

export interface DailyRecord {
  day: number;
  /** Days run in a row, this one included. */
  streak: number;
  /** Missing while the race is on, or when it was left unfinished. */
  result?: { timeSec: number; place: number; trail: [number, number][] };
}

const KEY = 'horsefun_daily_v1';

export function dailyRecord(): DailyRecord | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as DailyRecord | null;
    return r && typeof r.day === 'number' ? r : null;
  } catch {
    return null;
  }
}

function keep(r: DailyRecord) {
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    // A full phone only forgets the day
  }
}

/** The one ride is used up as the gates are reached, so leaving half way does not buy another. */
export function startDaily(day: number) {
  const last = dailyRecord();
  keep({ day, streak: last?.day === day - 1 ? last.streak + 1 : 1 });
}

export function finishDaily(day: number, timeSec: number, place: number, trail: [number, number][]) {
  const r = dailyRecord();
  if (r?.day === day && !r.result) keep({ ...r, result: { timeSec, place, trail: trail.map(([d, l]) => [Math.round(d * 10) / 10, Math.round(l * 20) / 20]) } });
}

export const myGhost = (r: DailyRecord, name: string): Ghost | null =>
  r.result ? { day: r.day, timeSec: r.result.timeSec, place: r.result.place, name, trail: r.result.trail } : null;

