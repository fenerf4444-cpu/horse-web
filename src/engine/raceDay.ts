import { HorseBaseStats, HorseProfile, RunningStyle, SurfaceType } from '../types/game';

/**
 * What a horse is like on the day of a race. Everything is drawn from the seed of the race, the horse, the distance and the
 * surface alone, so every phone that runs the same race sees the same horses.
 */

export type Mood = 'fiery' | 'cheerful' | 'calm' | 'proud' | 'nervous' | 'sleepy' | 'sulky';

export interface DayForm {
  mood: Mood;
  /** Km/h the mood is worth. */
  form: number;
  /** -1 to 1: how well the trip suits the way the horse is built. */
  trip: number;
  /** -1 on ground it dislikes, 0 where it copes, 1 on its favourite. */
  ground: number;
  /** An outsider that has something up its sleeve today. */
  surprise: boolean;
}

export interface RaceTerms {
  seed: number;
  distanceMeters: number;
  surface: SurfaceType;
}

type Bred = Pick<HorseProfile, 'id' | 'stats' | 'preferredDistances' | 'preferredSurfaces'>;

/** Mood, what it is worth, how often it is drawn and how sharply the horse leaves the stalls in it. */
const MOODS: { mood: Mood; form: number; share: number; jump: number }[] = [
  { mood: 'fiery', form: 0.36, share: 0.15, jump: 1.07 },
  { mood: 'cheerful', form: 0.24, share: 0.18, jump: 1.02 },
  { mood: 'calm', form: 0.08, share: 0.2, jump: 1 },
  { mood: 'proud', form: 0.02, share: 0.13, jump: 1 },
  { mood: 'nervous', form: -0.14, share: 0.12, jump: 0.95 },
  { mood: 'sleepy', form: -0.22, share: 0.12, jump: 0.91 },
  { mood: 'sulky', form: -0.32, share: 0.1, jump: 0.96 },
];
export const MOOD_WORDS: Record<Mood, string> = {
  fiery: 'Ateş gibi', cheerful: 'Keyfi yerinde', calm: 'Sakin', proud: 'Havalı', nervous: 'Gergin', sleepy: 'Uykulu', sulky: 'Huysuz',
};
export const jumpOf = (mood: Mood): number => MOODS.find((m) => m.mood === mood)!.jump;

/** Km/h a full trip or ground advantage is worth on top of what the race itself makes of it. */
const TRIP_KMH = 0.34;
const GROUND_KMH = 0.14;
/** Km/h a surprise horse finds over the last furlongs. */
export const SURPRISE_KMH = 1.05;
export const SURPRISE_METERS = 550;
/** Km/h turned into points of the race rating. */
const POINTS_PER_KMH = 7;

/** 0 to 1, evenly spread, the same everywhere for the same words. */
function draw(...words: (string | number)[]): number {
  let h = 2166136261;
  for (const c of words.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** Sprinters shine over a short trip and stayers over a long one, each best in the middle of its own range. */
export function tripFit(horse: Bred, meters: number): number {
  const [min, max] = horse.preferredDistances;
  const { sprint, acceleration, stamina } = horse.stats;
  const short = clamp((1700 - meters) / 600);
  const built = clamp(((sprint + acceleration) / 2 - stamina) / 11);
  const off = Math.abs(meters - (min + max) / 2) / ((max - min) / 2 + 150);
  return clamp(short * built * 0.6 + (0.5 - off) * 0.8);
}

/** The first surface a horse is entered for is the one it was made for. */
export function groundFit(horse: Bred, surface: SurfaceType): number {
  const at = horse.preferredSurfaces.indexOf(surface);
  return at === 0 ? 1 : at > 0 ? 0 : -1;
}

/** The day of a single horse, for the stable before the field is known. Whether it is a surprise is only settled by the field. */
export function dayForm(race: RaceTerms, horse: Bred): DayForm {
  let left = draw(race.seed, horse.id, race.distanceMeters, race.surface, 'mood');
  const drawn = MOODS.find((m) => (left -= m.share) < 0) ?? MOODS[2];
  const swing = (draw(race.seed, horse.id, 'swing') - 0.5) * 0.12;
  return { mood: drawn.mood, form: drawn.form + swing, trip: tripFit(horse, race.distanceMeters), ground: groundFit(horse, race.surface), surprise: false };
}

/** What the day adds to the speed of the horse, km/h. */
export const dayKmh = (d: DayForm): number => d.form + d.trip * TRIP_KMH + Math.max(0, d.ground) * GROUND_KMH;
/** The same in points of the race rating. */
export const dayPoints = (d: DayForm): number => (d.form + d.trip * TRIP_KMH + d.ground * 0.35) * POINTS_PER_KMH;

const onPaper = (s: HorseBaseStats) => s.speed * 0.38 + s.stamina * 0.24 + s.sprint * 0.24 + s.acceleration * 0.14;

/** The day of a whole field: as above, and up to two horses nobody has written down may surprise. */
export function drawDay(race: RaceTerms, field: readonly Bred[]): Map<string, DayForm> {
  const days = new Map(field.map((h) => [h.id, dayForm(race, h)]));
  const worth = (h: Bred) => onPaper(h.stats) + dayPoints(days.get(h.id)!);
  const outsiders = [...field].sort((a, b) => worth(b) - worth(a) || (a.id < b.id ? -1 : 1)).slice(Math.ceil(field.length * 0.4));
  const surprises = draw(race.seed, 'surprises') < 0.7 ? (draw(race.seed, 'second') < 0.25 ? 2 : 1) : 0;
  outsiders
    .map((h) => ({ h, at: draw(race.seed, h.id, 'surprise') }))
    .sort((a, b) => a.at - b.at)
    .slice(0, surprises)
    .forEach(({ h }) => { days.get(h.id)!.surprise = true; });
  return days;
}

/** How the race unfolds before the straight. Two starts of the same field are not the same race. */
export type RaceShape = 'even' | 'hot' | 'crawl' | 'breakaway' | 'bunched' | 'strung';
/** What happens to a horse as the gates fly open. */
export interface GateMoment {
  kind: 'stumble' | 'swerve' | 'slow' | 'flyer';
  /** Seconds it lasts. */
  seconds: number;
  /** Which way it goes: -1 to the inside. */
  side: number;
}
/**
 * The part a horse plays today. `bolter` takes a big lead and pays for it in the straight, `wire` leads from the gates to the post,
 * `sweeper` sits last and comes round the field in the last bend, `shadow` hangs on the winner and is beaten by a nose,
 * `grinder` never lets go of its tempo and picks up the tired ones.
 */
export type RacePart = 'bolter' | 'wire' | 'sweeper' | 'shadow' | 'grinder';
export interface RaceStory {
  shape: RaceShape;
  /** The horse that goes off on its own: a bolter or one that lasts all the way. */
  runaway: string | null;
  parts: Map<string, RacePart>;
  gate: Map<string, GateMoment>;
}

const SHAPES: [RaceShape, number][] = [['even', 0.2], ['hot', 0.18], ['crawl', 0.16], ['breakaway', 0.16], ['bunched', 0.16], ['strung', 0.14]];
/** How often a moment at the gates happens to a horse that is neither eager nor half asleep. */
const GATE_MOMENTS: [GateMoment['kind'], number][] = [['stumble', 0.05], ['swerve', 0.1], ['slow', 0.07], ['flyer', 0.1]];

export function drawStory(race: RaceTerms, field: readonly (Bred & { style: RunningStyle })[], days: ReadonlyMap<string, DayForm>): RaceStory {
  let left = draw(race.seed, race.distanceMeters, field.length, 'shape');
  let shape = (SHAPES.find(([, share]) => (left -= share) < 0) ?? SHAPES[0])[0];
  // Somebody has to be willing to go on alone
  const bold = field
    .filter((h) => h.style === 'front_runner' || h.style === 'stalker')
    .sort((a, b) => Number(b.style === 'front_runner') - Number(a.style === 'front_runner') || draw(race.seed, a.id, 'bold') - draw(race.seed, b.id, 'bold'));
  if (shape === 'breakaway' && !bold.length) shape = 'hot';
  const gate = new Map<string, GateMoment>();
  let down = false;
  for (const h of [...field].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const mood = days.get(h.id)?.mood;
    let at = draw(race.seed, h.id, 'gate');
    for (const [what, share] of GATE_MOMENTS) {
      // One of them on its nose is a drama, three are a farce
      const kind: GateMoment['kind'] = what === 'stumble' && down ? 'slow' : what;
      const suits = (mood === 'nervous' && kind !== 'flyer') || (mood === 'sleepy' && kind === 'slow') || (mood === 'fiery' && kind === 'flyer');
      if ((at -= share * (suits ? 2 : 1)) >= 0) continue;
      down ||= kind === 'stumble';
      const long = draw(race.seed, h.id, 'gate', kind);
      gate.set(h.id, { kind, seconds: kind === 'swerve' ? 0.8 + long * 0.9 : 0.8 + long * 0.35, side: draw(race.seed, h.id, 'side') < 0.5 ? -1 : 1 });
      break;
    }
  }
  const parts = castParts(race, field, shape === 'breakaway' ? bold[0].id : null);
  const runaway = [...parts].find(([, part]) => part === 'bolter' || part === 'wire')?.[0] ?? null;
  return { shape, runaway, parts, gate };
}

/** Hands the parts to the horses built for them, each at most once, so that no two races go the same way. */
function castParts(race: RaceTerms, field: readonly (Bred & { style: RunningStyle })[], alone: string | null): Map<string, RacePart> {
  const parts = new Map<string, RacePart>();
  const give = (part: RacePart, chance: number, styles: RunningStyle[]) => {
    if (draw(race.seed, race.distanceMeters, 'part', part) >= chance) return;
    const fit = field.filter((h) => styles.includes(h.style) && !parts.has(h.id)).sort((a, b) => draw(race.seed, a.id, part) - draw(race.seed, b.id, part));
    if (fit[0]) parts.set(fit[0].id, part);
  };
  const lasts = draw(race.seed, 'lasts') < 0.4;
  if (alone) parts.set(alone, lasts ? 'wire' : 'bolter');
  else give(lasts ? 'wire' : 'bolter', 0.55, ['front_runner']);
  give('sweeper', 0.75, ['closer']);
  give('shadow', 0.8, ['stalker', 'balanced']);
  give('grinder', 0.6, ['balanced', 'stalker']);
  return parts;
}

const ramp = (v: number, from: number, to: number) => Math.max(0, Math.min(1, (v - from) / (to - from)));

/** Km/h a part adds or costs. `done` is the share of the way run, `left` the metres to go, `bend` how far from the post the last bend begins, `off` the metres to the horse in front of the race, negative when leading, `place` 0 for the first and 1 for the last of the field. */
export function partKmh(part: RacePart | undefined, done: number, left: number, bend: number, off: number, place: number): number {
  const settled = ramp(done, 0.04, 0.12);
  switch (part) {
    // Six lengths clear and then nothing left: the lead melts from the last furlongs on
    case 'bolter': return left > 430 ? settled * (off < -19 ? -1.8 : off < -14 ? 0 : 2.1) : -2.7 * ramp(430 - left, 60, 260);
    // Two or three lengths, never more than it has to
    case 'wire': return left > 420 ? settled * (off < -10 ? -1.6 : off < -6 ? 0 : 1.3) : 0.75 * (off < -5 ? 0.3 : 1);
    // Last and at its ease, then wide round the bend and past them one by one
    case 'sweeper': return left > bend ? (place > 0.75 || off > 34 ? (off > 26 ? 0.8 : 0) : -1.6 * settled) : 2.2 * ramp(bend - left, 0, 80) * (left > 120 ? 1 : 0.55 + left / 270);
    // The nearer it comes the harder it gets: it arrives at the girth of the leader and stays there
    case 'shadow': 
      if (left > 380) return off > 7 ? Math.min(1.5, (off - 7) * 0.12) : 0;
      return off > 0 ? Math.min(2.6, Math.max(0, off - 0.3) * 0.7) : -1.1 * Math.min(1, -off);
    case 'grinder': return 0.35 + 0.55 * ramp(done, 0.55, 0.85);
    default: return 0;
  }
}

/** Points of effort the shape of the race adds, `done` 0..1 of the way run. Whatever is spent early is missing later. */
export function shapeEffort(story: RaceStory, id: string, trail: number, done: number): number {
  const early = done < 0.42 ? 1 : done < 0.52 ? (0.52 - done) * 10 : 0;
  const late = 1 - early;
  switch (story.shape) {
    case 'hot': return (early * 17 - late * 10) * (trail < 6 ? 1 : 0.35);
    case 'crawl': return early * -17 + late * 10;
    case 'breakaway': return story.runaway === id ? early * 20 - late * 6 : early * -3 + late * 3;
    default: return 0;
  }
}
/** How far apart the field likes to run in this race: a factor on the distance each horse keeps to the lead. */
export const shapeSpread = (shape: RaceShape): number => (shape === 'bunched' || shape === 'crawl' ? 0.5 : shape === 'strung' || shape === 'hot' ? 1.55 : 1);
