/**
 * The champions of Turkish racing history. The facts and the ratings live in ./legends/*.json; docs/efsane-safkanlar-raporu.md
 * says which of them are confirmed by a source and what is missing. Ratings are the game's estimates, never measurements,
 * and what nobody knows stays null: a horse of unknown colour only looks bay, and the screen says that it is not known.
 */
import type { HorseProfile, HorseSilks, JockeyProfile, RunningStyle, SurfaceType } from '../types/game';
import { goingFigures } from './aptitude';
import ai from './legends/horse_ai_profiles.json';
import distance from './legends/horse_distance_profiles.json';
import silks from './legends/horse_silks.json';
import surface from './legends/horse_surface_profiles.json';
import legends from './legends/legendary_horses.json';
import physical from './legends/horse_physical_profiles.json';

type Id = keyof typeof ai.horses;
type Legend = (typeof legends.horses)[number];

/** How the four running characters of the profiles, and the game's own four, meet. */
const STYLES: Record<string, RunningStyle> = {
  front_runner: 'front_runner', stalker: 'stalker', closer: 'closer', sprinter: 'stalker', stayer: 'balanced', versatile: 'balanced',
};
const PLACES: Record<RunningStyle, [number, number]> = { front_runner: [1, 4], stalker: [2, 5], balanced: [3, 7], closer: [5, 10] };
const PATTERNS: Record<string, HorseSilks['pattern']> = {
  gold_stars: 'stars', gold_star: 'stars', white_star: 'stars', star: 'stars', stars: 'stars',
  red_sash: 'sash', cross_sash: 'sash', diagonal: 'sash', diamond: 'diamond', red_diamond: 'diamond',
  horizontal_stripes: 'stripes', vertical_stripes: 'stripes', black_blue: 'halves', solid: 'solid', white_sleeves: 'solid',
};
const COATS = {
  Doru: { coat: 'doru', coatHex: '#6e3419', secondaryCoatHex: '#4b200d', maneHex: '#151210', muzzleHex: '#26140c', dappleIntensity: 0.12 },
  Al: { coat: 'al', coatHex: '#9d431c', secondaryCoatHex: '#7d3011', maneHex: '#b86832', muzzleHex: '#59230e', dappleIntensity: 0.18 },
  Kır: { coat: 'kir', coatHex: '#c8ccd1', secondaryCoatHex: '#9399a3', maneHex: '#e5e7eb', muzzleHex: '#646b75', dappleIntensity: 0.42 },
} as const;

/** The colours a horse runs in: the stable's own where they are known, otherwise the game's. */
function silksOf(id: Id): HorseSilks | undefined {
  const s = silks[id];
  const worn = s.historical_silks ?? s.game_silks;
  return worn ? { primary: worn.body, secondary: worn.sleeves, cap: worn.cap, pattern: PATTERNS[worn.pattern] ?? 'solid' } : undefined;
}

/** What the profiles know about a horse, laid over `base`; only horses with ratings are asked for. */
function rated(id: Id, base: HorseProfile): HorseProfile {
  const a = ai.horses[id]!;
  const d = distance.horses[id]!;
  const s = surface.horses[id]!.surface_adaptation as Record<SurfaceType, number>;
  const best = (Object.keys(s) as SurfaceType[]).sort((x, y) => s[y] - s[x]);
  const coat = COATS[physical[id].coat_color as keyof typeof COATS];
  const style = STYLES[a.running_style];
  const stats = { speed: a.maximum_speed, stamina: a.stamina, sprint: a.final_sprint, acceleration: a.acceleration, cornering: a.cornering, wetTrack: 0 };
  const going = goingFigures(id, stats, s.dirt >= 90);
  return {
    ...base,
    style,
    idealRankRange: PLACES[style],
    preferredDistances: [d.optimal_distance_min, d.optimal_distance_max],
    preferredSurfaces: best.filter((x, i) => i === 0 || s[x] >= 85),
    stats: { ...stats, wetTrack: going.wet },
    snowTrack: going.snow,
    surfaceGrades: s,
    traits: {
      ...base.traits,
      startReaction: a.acceleration - 4, rhythmSkill: a.pace_control, jockeySync: a.pace_control - 1,
      finalStretch: a.final_sprint, sprintRecovery: a.stamina - 3, speedRetention: a.stamina - 2,
    },
    visuals: coat ? { ...base.visuals, ...coat } : base.visuals,
    silks: silksOf(id),
    estimated: true,
  };
}

const TITLES: Record<RunningStyle, string> = {
  front_runner: 'Önde Koşan Efsane', stalker: 'Pusudaki Efsane', balanced: 'Uzun Soluklu Efsane', closer: 'Son Düzlük Efsanesi',
};

function fresh(h: Legend): HorseProfile {
  const id = h.horse_id as Id;
  const arab = h.breed === 'Arabian';
  const known = h.coat_color in COATS;
  const style = STYLES[ai.horses[id]!.running_style];
  const facts = [
    h.owner && `Sahibi ${h.owner}`,
    h.career_starts && h.career_wins && `${h.career_starts} koşuda ${h.career_wins} birincilik`,
  ].filter(Boolean);
  const blank: HorseProfile = {
    id, name: h.registered_name, title: TITLES[style], style, idealRankRange: PLACES[style],
    preferredDistances: [1400, 1800], preferredSurfaces: ['turf'],
    strengths: [], weaknesses: [],
    bio: `Türk yarış tarihinden safkan ${arab ? 'Arap' : 'İngiliz'}. ${facts.length ? `${facts.join(', ')}.` : ''} Oyundaki puanları tahminidir.`.replace('  ', ' '),
    careerHighlights: h.historical_achievements,
    stats: { speed: 90, stamina: 90, sprint: 90, acceleration: 90, cornering: 90, wetTrack: 84 },
    traits: { startReaction: 86, rhythmSkill: 90, jockeySync: 90, competitiveness: 93, crowdComposure: 90, finalStretch: 90, sprintRecovery: 90, speedRetention: 90 },
    morphology: arab
      ? { breed: 'arap', bodyLength: 0.95, neckLength: 0.97, muscleBulk: 1.07, legLength: 0.96, strideFrequencyBias: 1.03 }
      : { breed: 'ingiliz', bodyLength: 1.03, neckLength: 1.04, muscleBulk: 1.0, legLength: 1.04, strideFrequencyBias: 1.0 },
    visuals: { ...COATS.Doru, hasBlaze: false, socks: [false, false, false, false] },
    coatUnknown: !known,
  };
  return rated(id, blank);
}

/** The stable's own horses with what the profiles say about them, then the legends that are new to the game. */
export function withLegends(stable: HorseProfile[]): HorseProfile[] {
  const own = new Set(stable.map((h) => h.id));
  return [
    ...stable.map((h) => (h.id in ai.horses && ai.horses[h.id as Id] ? rated(h.id as Id, h) : h)),
    ...legends.horses.filter((h) => !own.has(h.horse_id) && ai.horses[h.horse_id as Id]).map(fresh),
  ];
}

/** A rider dressed in the colours of the horse's stable, when it has its own. */
export const wearing = (jockey: JockeyProfile, horse: HorseProfile): JockeyProfile =>
  horse.silks
    ? {
        ...jockey,
        silkPrimary: horse.silks.primary, silkSecondary: horse.silks.secondary, sleeveColor: horse.silks.secondary,
        sleeveSecondary: horse.silks.primary, helmetColor: horse.silks.cap, extraSilkPattern: horse.silks.pattern, silkImage: undefined,
      }
    : jockey;
