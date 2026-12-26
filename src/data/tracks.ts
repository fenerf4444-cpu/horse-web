import { HippodromeConfig, SurfaceType } from '../types/game';

interface Course {
  /** Metres round. */
  lap: number;
  width: number;
}

/**
 * Published lap lengths and widths of the racecourses' own tracks.
 * Lengths of straights are not published anywhere we could find, so the shape of the oval stays an estimate (`straightRatio`).
 * Sources: pegadrom.com/yazi/turkiye-hipodromlari and the Wikipedia pages of Veliefendi and Ankara 75. Yıl.
 */
const COURSES: Record<string, Partial<Record<SurfaceType, Course>>> = {
  veliefendi: { turf: { lap: 2020, width: 30 }, synthetic: { lap: 1870, width: 22 }, dirt: { lap: 1870, width: 22 } },
  sirinyer: { turf: { lap: 1570, width: 24 }, dirt: { lap: 1750, width: 24 } },
  yesiloba: { turf: { lap: 1614, width: 24 }, dirt: { lap: 1816, width: 24 } },
  osmangazi: { turf: { lap: 1830, width: 25 }, dirt: { lap: 1683, width: 23 } },
  antalya: { synthetic: { lap: 1980, width: 24 }, dirt: { lap: 1835, width: 22 } },
  ankara: { turf: { lap: 2200, width: 30 }, dirt: { lap: 2055, width: 22 } },
  elazig: { dirt: { lap: 1550, width: 22 } },
  kartepe: { dirt: { lap: 1600, width: 22 } },
  sanliurfa: { dirt: { lap: 1700, width: 23 } },
  diyarbakir: { dirt: { lap: 1600, width: 23 } },
};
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
  const laneCount = Math.max(hippo.laneCount, runners);
  return {
    ...hippo,
    trackLengthMeters: lap,
    turnRadius: Math.round((lap * (1 - hippo.straightRatio)) / (2 * Math.PI)),
    laneCount,
    trackWidth: (course?.width ?? hippo.trackWidth) + (laneCount - hippo.laneCount) * LANE_METERS,
  };
}
