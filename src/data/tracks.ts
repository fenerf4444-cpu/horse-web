import { Bend, TrackGeometryEngine } from '../engine/TrackGeometryEngine';
import { HippodromeConfig, SurfaceType, WeatherType } from '../types/game';
import { isDark, isRaining } from './weather';

interface Course {
  /** Metres round. */
  lap: number;
  width: number;
}

/**
 * Published lap lengths and widths of the racecourses' own tracks.
 * Sources: tjk.org/EN/Kurumsal/Static/Page/Hipodromlar, pegadrom.com/yazi/turkiye-hipodromlari and Wikipedia.
 */
const COURSES: Record<string, Partial<Record<SurfaceType, Course>>> = {
  veliefendi: { turf: { lap: 2020, width: 30 }, synthetic: { lap: 1870, width: 19 }, dirt: { lap: 1870, width: 19 } },
  sirinyer: { turf: { lap: 1572, width: 24 }, dirt: { lap: 1756, width: 24 } },
  yesiloba: { turf: { lap: 1614, width: 24 }, dirt: { lap: 1816, width: 24 }, synthetic: { lap: 1816, width: 24 } },
  osmangazi: { turf: { lap: 1830, width: 25 }, dirt: { lap: 1683, width: 23 } },
  antalya: { synthetic: { lap: 1980, width: 24 }, dirt: { lap: 1835, width: 22 } },
  ankara: { turf: { lap: 2200, width: 30 }, dirt: { lap: 2055, width: 20 } },
  elazig: { dirt: { lap: 1550, width: 22 } },
  kartepe: { dirt: { lap: 1600, width: 22 } },
  sanliurfa: { dirt: { lap: 1700, width: 23 } },
  diyarbakir: { dirt: { lap: 1600, width: 23 } },
  // Invented for the game, so there is nothing to look up
  kapadokya: { dirt: { lap: 1700, width: 24 }, turf: { lap: 1820, width: 25 } },
  trabzon: { turf: { lap: 1600, width: 24 }, dirt: { lap: 1720, width: 22 } },
  erzurum: { dirt: { lap: 1750, width: 25 } },
  van: { turf: { lap: 1850, width: 26 }, dirt: { lap: 1720, width: 22 } },
  edirne: { turf: { lap: 1950, width: 27 }, dirt: { lap: 1820, width: 23 } },
  bodrum: { synthetic: { lap: 1500, width: 24 }, turf: { lap: 1620, width: 25 } },
};

/**
 * The true outlines of the ten racecourses, fitted to the rings of their tracks in Sentinel-2 pictures (Copernicus, summer 2025
 * and 2026): centre and radius of every bend in metres, from the winning post onwards. Good to about ten metres.
 * The other courses of a hippodrome run beside the turf, so their bends share its centres.
 */
const OUTLINES: Record<string, readonly Bend[]> = {
  veliefendi: [[293.1, 0.5, 150.7], [-253.8, 13.9, 172.2]],
  // The back straight has a kink where the stables cut into the ground
  sirinyer: [[246.7, 58.5, 86.4], [-133.8, 60.1, 178.6], [-252, 99.8, 116.1]],
  ankara: [[234.4, 1.8, 209.4], [-263.7, 1, 210.6]],
  // Like a pear: wide past the stand, narrow before the home straight
  osmangazi: [[284.5, 0, 135], [-284.5, 0, 112]],
  // Long and thin, half of the lap is straight
  yesiloba: [[247.5, 0, 131], [-247.5, 0, 131]],
  antalya: [[276.5, 0, 139], [-276.5, 0, 139]],
  sanliurfa: [[237, 0, 120], [-237, 0, 120]],
  kartepe: [[219.5, 0, 115], [-219.5, 0, 115]],
  elazig: [[226, 0, 103], [-226, 0, 103]],
  diyarbakir: [[205.5, 0, 124], [-205.5, 0, 124]],
};
const lapAround = (bends: readonly Bend[]) => new TrackGeometryEngine({ bends, trackLengthMeters: 1, straightRatio: 0, trackWidth: 1, laneCount: 1 } as HippodromeConfig, 0).lapLength;
/** Turkish racing runs clockwise; only Kartepe goes the other way round. */
const COUNTER_CLOCKWISE = new Set(['kartepe']);

/** Bends in which a big stride is hard to turn. */
export const tightTurns = (hippo: HippodromeConfig) => (OUTLINES[hippo.id] ? OUTLINES[hippo.id].some((b) => b[2] < 110) : hippo.turnRadius <= 178);

/** The courses laid down at a racecourse: surface and lap in metres. */
export function lapsOf(hippo: HippodromeConfig): { surface: SurfaceType; lap: number }[] {
  const own = COURSES[hippo.id];
  return own ? (Object.entries(own) as [SurfaceType, Course][]).map(([surface, c]) => ({ surface, lap: c.lap })) : [{ surface: 'turf', lap: hippo.trackLengthMeters }];
}

/** Room one more horse needs when the field is larger than the course's usual ten. */
const LANE_METERS = 2.15;

/** The course as it is raced: the lap of this surface, wide enough for the field. */
export function courseFor(hippo: HippodromeConfig, surface: SurfaceType, runners = 0): HippodromeConfig {
  const own = COURSES[hippo.id];
  const course = own?.[surface] ?? (own && Object.values(own)[0]);
  const lap = course?.lap ?? hippo.trackLengthMeters;
  const outline = OUTLINES[hippo.id];
  const wider = outline ? (lap - lapAround(outline)) / (2 * Math.PI) : 0;
  const bends = outline?.map(([x, y, r]): Bend => [x, y, r + wider]);
  const laneCount = Math.max(hippo.laneCount, runners);
  return {
    ...hippo,
    trackLengthMeters: lap,
    bends,
    clockwise: !COUNTER_CLOCKWISE.has(hippo.id),
    turnRadius: Math.round((lap * (1 - hippo.straightRatio)) / (2 * Math.PI)),
    laneCount,
    trackWidth: (course?.width ?? hippo.trackWidth) + (laneCount - hippo.laneCount) * LANE_METERS,
  };
}

/** What a town asks of every horse alike: breath spent, and what the shelter of another horse is worth. */
export interface TownTest {
  note: string;
  drain: number;
  shelter: number;
}
const HEAT: TownTest = { note: 'Sıcak: nefes çabuk biter', drain: 1.04, shelter: 1 };
const WIND: TownTest = { note: 'Rüzgâr: öndekinin arkasına saklan', drain: 1.03, shelter: 1.35 };
const HEIGHT: TownTest = { note: 'Yüksek yayla: hava ince, nefes az', drain: 1.05, shelter: 1 };
const TESTS: Record<string, TownTest> = {
  veliefendi: { note: 'Uzun düzlük: acele eden kaybeder', drain: 1, shelter: 1 },
  sirinyer: WIND, yesiloba: HEAT, antalya: HEAT, sanliurfa: HEAT, ankara: WIND, van: WIND, bodrum: WIND, erzurum: HEIGHT, kapadokya: HEIGHT,
  osmangazi: { note: 'Dağ havası: nefes açık', drain: 0.98, shelter: 1 },
  trabzon: { note: 'Yayla havası: nefes açık', drain: 0.98, shelter: 1 },
  elazig: { note: 'Kısa tur: dışta kalan çok yol koşar', drain: 1, shelter: 1.1 },
  kartepe: { note: 'Sola dönülür, nemli kum ağırdır', drain: 1.03, shelter: 1 },
  diyarbakir: { note: 'Derin nehir kumu: güç ister', drain: 1.04, shelter: 1 },
  edirne: { note: 'Açık ova: öndekinin arkası değerli', drain: 1.02, shelter: 1.25 },
};
const PLAIN: TownTest = { note: '', drain: 1, shelter: 1 };
/** The sun has to be out for the heat. */
export function townTest(id: string, weather: WeatherType): TownTest {
  const test = TESTS[id] ?? PLAIN;
  return test === HEAT && (isDark(weather) || isRaining(weather) || weather === 'snow' || weather === 'foggy') ? PLAIN : test;
}
