import { HorseProfile, JockeyProfile, SurfaceType, TrackConditionType, WeatherType } from './game';

export type TjkCoatType = 'DORU' | 'AL' | 'KIR' | 'YAGIZ' | 'KULA';

export type TjkBreed = 'ARAP' | 'INGILIZ';

export type TjkRunningStyle = 'KACAK' | 'ORTA' | 'BEKLEME';

export type TjkDataSource = 'tjk_live' | 'fallback_sim';

export interface TjkSilkSpec {
  bodyColor: string;
  sleeveColor: string;
  capColor: string;
  accentColor: string;
  pattern: 'solid' | 'stripes' | 'checks' | 'dots' | 'sash' | 'halves' | 'diamond' | 'stars';
  rawText: string;
}

export interface TjkHorseEntry {
  no: number;
  name: string;
  fullName?: string;
  age: number;
  ageRaw: string;
  coat: TjkCoatType;
  breed: TjkBreed;
  weightKg: number;
  handicap: number;
  kgs: number;
  last6: string;
  last20: number;
  agf1: number;
  ganyan: number;
  startBox: number; // 1-based gate box from TJK
  jockeyName: string;
  jockeyRating: number;
  trainerName: string;
  ownerName: string;
  silkText: string;
  silk: TjkSilkSpec;
  tack: string[];
  tackLabel: string;
  isScratched: boolean;
  pedigree: string;
  ratingRaw: number;
  missingFactors?: string[];
  dataProvenance?: TjkDataSource;
}

export interface TjkComputedRunner {
  horse: TjkHorseEntry;
  power: number; // 0..100
  /** Out of 100 and comparable between races, for the screen. */
  points: number;
  pModel: number; // 0..1
  pMarket: number; // 0..1
  pFinal: number; // 0..1 blended win probability
  rankPct: number; // 0..100 (100 = strongest favorite in race)
  style: TjkRunningStyle;
  staminaMax: number;
  sprintBurst: number;
  volatility: number;
  riskBadge: 'FAVORİ' | 'DENGELİ' | 'SÜRPRİZ';
  tacticalTip: string;
  factorCount: number; // 0..14 active factors
  missingFactors: string[];
  confidenceLabel: 'Yüksek' | 'Orta' | 'Sınırlı';
  hasOfficialSilk: boolean;
  dataProvenanceLabel: 'Resmî Bülten' | 'Model Tahmini';
  gameHorse: HorseProfile;
  gameJockey: JockeyProfile;
}

export interface TjkOfficialResultRow {
  rank: number;
  horseNo: number;
  horseName: string;
  jockeyName: string;
  timeStr: string;
  marginStr: string;
  ganyan: number;
}

export interface TjkRaceEntry {
  no: number;
  time: string;
  name: string;
  distanceMeters: number;
  surface: SurfaceType;
  surfaceRaw: string;
  weather: WeatherType;
  trackCondition: TrackConditionType;
  /** The racecourse's own words, where it has reported. */
  reported?: { weather: string; going: string; tempC: number };
  breed: TjkBreed;
  groupLabel: string;
  prizeLabel: string;
  runners: TjkComputedRunner[];
  officialResults?: TjkOfficialResultRow[];
}

export interface TjkHippodromeSummary {
  key: string;
  name: string;
  city: string;
  gameHippoId: string;
  isNight: boolean;
  firstRaceTime: string;
  raceCount: number;
  surfaces: SurfaceType[];
}

export interface TjkHippodromeProgram extends TjkHippodromeSummary {
  dateStr: string;
  source: TjkDataSource;
  races: TjkRaceEntry[];
}

export interface JockeyLicenseTier {
  level: 1 | 2 | 3 | 4 | 5;
  title: string;
  minWins: number;
  minXp: number;
  minPct: number;
  maxPct: number;
  allowedGroupsLabel: string;
  tempoToleranceBonus: number;
  badgeColor: string;
  description: string;
}

export interface TjkSaveState {
  xp: number;
  pts: number;
  wins: number;
  races: number;
  streak: number;
  bestStreak: number;
  surpriseWins: number;
  lastDate: string;
}

export interface TjkRaceRewardSummary {
  xpEarned: number;
  ptsEarned: number;
  surpriseBonus: boolean;
  randomBonus: boolean;
  streakCount: number;
  licenseBefore: JockeyLicenseTier;
  licenseAfter: JockeyLicenseTier;
  promoted: boolean;
  mountName: string;
  mountNo: number;
  mountWinProbPct: number;
  officialResults?: TjkOfficialResultRow[];
}
