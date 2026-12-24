import { CAREER_STAGES, HORSES } from '../data/roster';
import { CHAPTERS, HORSE_PRICES, StoryChapter } from '../data/story';
import { CareerStage, HorseProfile, StorySave } from '../types/game';

/** Wins that earn the right to buy one more horse. */
export const WINS_PER_RIGHT = 3;
/** Share of the purse by finishing place. */
const SHARES = [1, 0.4, 0.2, 0.1, 0.05];
const PREP_SHARE = 0.4;

export interface StoryOutcome {
  chapter: number;
  kind: 'main' | 'prep';
  rank: number;
  prize: number;
  /** The story moved on to the next chapter. */
  advanced: boolean;
  /** This win completed a set and earned the right to buy a horse. */
  rightEarned: boolean;
  skillPoint: boolean;
}

export const lira = (n: number) => `₺${n.toLocaleString('tr-TR')}`;
export const priceOf = (horseId: string) => HORSE_PRICES[horseId] ?? 1_000_000;

export function startStory(horseId: string): StorySave {
  return { season: 1, chapter: 1, horses: [horseId], money: 0, wins: 0, races: 0, rightsUsed: 0, results: {}, heard: 0 };
}

/** Chapter being played; the last one stays up once the season is won. */
export const chapterNo = (story: StorySave) => Math.min(CHAPTERS.length, story.chapter);
export const seasonDone = (story: StorySave) => story.chapter > CHAPTERS.length;
export const chapterOf = (story: StorySave): StoryChapter => CHAPTERS[chapterNo(story) - 1];
export const stageOf = (story: StorySave): CareerStage => CAREER_STAGES[chapterNo(story) - 1];

/** The chapter's rival, or another star when the player has bought that very horse. */
export function rivalOf(story: StorySave): HorseProfile {
  const order = [chapterOf(story).rival, ...CHAPTERS.map((c) => c.rival).reverse()];
  const id = order.find((r) => !story.horses.includes(r)) ?? order[0];
  return HORSES.find((h) => h.id === id)!;
}

/** Easier race over a distance this horse likes, for money and practice. */
export function prepRace(story: StorySave, horse: HorseProfile) {
  const stage = stageOf(story);
  const [from, to] = horse.preferredDistances;
  return {
    distanceMeters: Math.min(to, Math.max(from, 1400, Math.round((from + to) / 200) * 100)),
    surface: stage.surface,
    purse: Math.round((chapterOf(story).purse * PREP_SHARE) / 1000) * 1000,
  };
}

/** How strong the field is, on the scale of the career stages. Rivals train between seasons too. */
export const rivalStrength = (story: StorySave, kind: 'main' | 'prep') =>
  Math.max(1, 1 + (chapterNo(story) - 1) * 0.95 + (story.season - 1) * 1.5 - (kind === 'prep' ? 1.5 : 0));

export const rightsLeft = (story: StorySave) => Math.floor(story.wins / WINS_PER_RIGHT) - story.rightsUsed;
export const winsToNextRight = (story: StorySave) => WINS_PER_RIGHT - (story.wins % WINS_PER_RIGHT);

export function recordStoryRace(story: StorySave, race: { chapter: number; kind: 'main' | 'prep' }, rank: number, share = 1): { story: StorySave; outcome: StoryOutcome } {
  const chapter = CHAPTERS[race.chapter - 1];
  const current = race.kind === 'main' && race.chapter === story.chapter;
  const advanced = current && rank <= chapter.goal;
  const prize = Math.round((chapter.purse * (current ? 1 : PREP_SHARE) * (SHARES[rank - 1] ?? 0) * share) / 1000) * 1000;
  const wins = story.wins + (rank === 1 ? 1 : 0);
  const best = story.results[race.chapter];
  return {
    story: {
      ...story,
      money: story.money + prize,
      races: story.races + 1,
      wins,
      chapter: advanced ? story.chapter + 1 : story.chapter,
      results: race.kind === 'main' ? { ...story.results, [race.chapter]: Math.min(best ?? 99, rank) } : story.results,
    },
    outcome: {
      ...race, rank, prize, advanced,
      rightEarned: rank === 1 && wins % WINS_PER_RIGHT === 0 && story.horses.length < HORSES.length,
      skillPoint: race.kind === 'prep' && rank <= 3,
    },
  };
}

export function buyHorse(story: StorySave, horseId: string): StorySave | null {
  if (story.horses.includes(horseId) || rightsLeft(story) < 1 || story.money < priceOf(horseId)) return null;
  return { ...story, money: story.money - priceOf(horseId), rightsUsed: story.rightsUsed + 1, horses: [...story.horses, horseId] };
}

export const nextSeason = (story: StorySave): StorySave => ({ ...story, season: story.season + 1, chapter: 1, results: {}, heard: 0 });

/** Accepts a stored story only if it can be played. */
export function readStory(raw: unknown): StorySave | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<StorySave>;
  const horses = Array.isArray(r.horses) ? r.horses.filter((id) => HORSES.some((h) => h.id === id)) : [];
  if (!horses.length) return undefined;
  const num = (v: unknown, min: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.round(v)) : min);
  return {
    season: num(r.season, 1), chapter: Math.min(CHAPTERS.length + 1, num(r.chapter, 1)), horses: [...new Set(horses)],
    money: num(r.money, 0), wins: num(r.wins, 0), races: num(r.races, 0), rightsUsed: num(r.rightsUsed, 0),
    results: r.results && typeof r.results === 'object' ? r.results : {}, heard: num(r.heard, 0),
  };
}
