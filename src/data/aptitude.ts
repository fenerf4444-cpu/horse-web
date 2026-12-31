/**
 * How a horse takes a course: the ground, the distance, the going and the snow. One set of figures serves both the race and
 * the table the horse is chosen from. They are the game's own estimates on top of the ratings, and every horse has a weak side.
 */
import type { HorseBaseStats, HorseProfile, SurfaceType, TrackConditionType, WeatherType } from '../types/game';

export interface Course { surface: SurfaceType; meters: number; going: TrackConditionType; weather: WeatherType }
export type Aspect = 'surface' | 'distance' | 'wet' | 'snow' | 'speed' | 'stamina' | 'sprint';

export const DISTANCES = [1200, 1400, 1600, 1800, 2000, 2400];

/** A steady number from 0 to 1 for this horse and this question. */
function draw(id: string, key: string): number {
  let h = 2166136261;
  for (const c of `${id}/${key}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}
const clamp = (v: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, v)));

/** Strong horses that last and turn well take to deep ground; quick, light ones do not. */
export function goingFigures(id: string, s: HorseBaseStats, dirtHorse: boolean): { wet: number; snow: number } {
  const lean = (s.stamina + s.cornering) / 2 - (s.speed + s.acceleration) / 2;
  return {
    wet: clamp(80 + lean * 2 + (draw(id, 'wet') - 0.5) * 30 + (dirtHorse ? 3 : 0), 62, 98),
    snow: clamp(80 + (s.cornering - s.sprint) * 1.5 + (draw(id, 'snow') - 0.5) * 32, 60, 98),
  };
}

const surfaceGrade = (h: HorseProfile, x: SurfaceType) => h.surfaceGrades?.[x] ?? (h.preferredSurfaces.includes(x) ? 100 : 75);

/** Where in its range a horse is at its very best: the more it lasts than it quickens, the further out. */
export function bestDistance(h: HorseProfile): number {
  const [lo, hi] = h.preferredDistances;
  const lasts = h.stats.stamina - (h.stats.sprint + h.stats.acceleration) / 2;
  const t = Math.max(0, Math.min(1, 0.5 + lasts * 0.09 + (draw(h.id, 'trip') - 0.5) * 0.5));
  return Math.round((lo + (hi - lo) * t) / 100) * 100;
}

function distanceGrade(h: HorseProfile, meters: number): number {
  const [lo, hi] = h.preferredDistances;
  const outside = Math.max(0, lo - meters, meters - hi);
  return clamp(100 - Math.abs(meters - bestDistance(h)) / 80 - outside / 16, 40, 100);
}

const snowOf = (h: HorseProfile) => h.snowTrack ?? goingFigures(h.id, h.stats, h.preferredSurfaces.includes('dirt')).snow;
const DEPTH: Record<TrackConditionType, number> = { iyi: 0, nemli: 0.35, islak: 0.7, agir: 1 };

/** What the finer points of a course take from a horse's speed, km/h. The race already counts its liked ground, range and wet figure. */
export function courseDragKmh(h: HorseProfile, surface: SurfaceType, meters: number, weather: WeatherType): number {
  const off = (100 - surfaceGrade(h, surface)) * (h.preferredSurfaces.includes(surface) ? 0.03 : 0.008);
  const snow = weather === 'snow' ? (100 - snowOf(h)) * 0.04 : 0;
  return off + (100 - distanceGrade(h, meters)) * 0.018 + snow;
}

/** The figures of one horse on one course, each out of 100. */
export function aspectsOf(h: HorseProfile, c: Course): Record<Aspect, number> {
  return {
    surface: surfaceGrade(h, c.surface),
    distance: distanceGrade(h, c.meters),
    wet: Math.round(h.stats.wetTrack),
    snow: snowOf(h),
    speed: h.stats.speed,
    stamina: h.stats.stamina,
    sprint: h.stats.sprint,
  };
}

/** One number to line the horses up by on this course. */
export function courseScore(h: HorseProfile, c: Course): number {
  const a = aspectsOf(h, c);
  const s = h.stats;
  const long = Math.max(0, Math.min(1, (c.meters - 1200) / 1200));
  const rating =
    s.speed * (0.34 - long * 0.1) + s.acceleration * (0.2 - long * 0.14) + s.sprint * 0.2 +
    s.stamina * (0.12 + long * 0.22) + s.cornering * 0.07 + h.traits.rhythmSkill * (0.07 + long * 0.02);
  const snowing = c.weather === 'snow';
  const deep = snowing ? 0 : DEPTH[c.going];
  return (
    rating -
    (100 - a.surface) * 0.2 -
    (100 - a.distance) * 0.35 -
    (100 - a.wet) * 0.3 * deep -
    (snowing ? (100 - a.snow) * 0.3 : 0)
  );
}

const WORDS: Record<SurfaceType, string> = { turf: 'Çim', dirt: 'Kum', synthetic: 'Sentetik' };

/** What speaks for this horse on this course and what against it, a few words each. */
export function verdictOf(h: HorseProfile, c: Course): { good: string; bad: string } {
  const a = aspectsOf(h, c);
  const going: [string, number][] = [['Çamurda rahat', a.wet - 86], ['Karda rahat', a.snow - 86]];
  const marks: [string, string, number][] = [
    [`${WORDS[c.surface]} ustası`, `${WORDS[c.surface]} zayıf`, a.surface - 92],
    [`${bestDistance(h)} m tam ona göre`, c.meters > bestDistance(h) ? 'Mesafe uzun' : 'Mesafe kısa', a.distance - 93],
    ['Çok hızlı', 'Hızı az', (a.speed - 95) * 2],
    ['Yorulmaz', 'Çabuk yorulur', (a.stamina - 95) * 2],
    ['Sert sprint', 'Sprinti zayıf', (a.sprint - 95) * 2],
    [going[0][0], 'Çamuru sevmez', going[0][1] * (DEPTH[c.going] > 0 ? 1 : 0.4)],
    [going[1][0], 'Karı sevmez', going[1][1] * (c.weather === 'snow' ? 1 : 0.4)],
  ];
  const best = marks.reduce((x, y) => (y[2] > x[2] ? y : x));
  const worst = marks.reduce((x, y) => (y[2] < x[2] ? y : x));
  return { good: best[0], bad: worst[1] };
}
