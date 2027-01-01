import type { GaugeState } from '../engine/gauge';
import type { HorseLook } from '../data/look';
import type { OwnHorse } from '../data/ownHorse';
import type { InjuryKind, PlanId } from '../data/yard';
import type { DayForm } from '../engine/raceDay';
import type { AnnouncerLanguage } from '../engine/announcer/phrases';
export type SurfaceType = 'turf' | 'dirt' | 'synthetic';

export type WeatherType =
  | 'sunny'
  | 'partly_cloudy'
  | 'overcast'
  | 'light_rain'
  | 'heavy_rain'
  | 'thunderstorm'
  | 'snow'
  | 'foggy'
  | 'windy'
  | 'sunset'
  | 'night'
  | 'night_rain';

export type DynamicWeatherEventType = 'drizzle' | 'sun_glare' | 'mist';

export interface DynamicWeatherState {
  drizzleIntensity: number; // 0..1 (Hafif Çiseleme)
  sunGlareIntensity: number; // 0..1 (Güneş Parlaması)
  mistDensity: number; // 0..1 (Sis)
  trackWetness: number; // 0..1 cumulative dampness on surface shader & conditioning
  activeEvent: DynamicWeatherEventType | null;
  eventLabel: string | null;
}

export type CoatColor = 'al' | 'doru' | 'kir' | 'siyah' | 'yagiz' | 'boz' | 'kula'; // Chestnut, Bay, Grey, Black, Jet-Black, Iron-Grey/Roan, Buckskin

export type BreedType = 'ingiliz' | 'arap';

export type RunningStyle = 'front_runner' | 'stalker' | 'balanced' | 'closer';

export type CameraMode =
  | 'director'
  | 'follow'
  | 'drone'
  | 'tv'
  | 'orbit360'
  | 'jockey'
  | 'sprint'
  | 'photofinish'
  | 'heli'
  | 'front'
  | 'rail'
  | 'low'
  | 'crane';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type HorseAnimState =
  | 'gate_wait'
  | 'gate_break'
  | 'accelerate'
  | 'cruise'
  | 'rhythm'
  | 'sprint'
  | 'corner'
  | 'lane_shift'
  | 'fatigued'
  | 'finish_drive'
  | 'cooldown';

export interface HorseBaseStats {
  speed: number;
  stamina: number;
  sprint: number;
  acceleration: number;
  cornering: number;
  wetTrack: number;
}

export interface HorseExtraTraits {
  startReaction: number; // 0-100
  rhythmSkill: number;
  jockeySync: number;
  competitiveness: number;
  crowdComposure: number;
  finalStretch: number;
  sprintRecovery: number;
  speedRetention: number;
}

export interface HorseMorphology {
  breed: BreedType;
  bodyLength: number; // multiplier around 1.0
  neckLength: number;
  muscleBulk: number;
  legLength: number;
  strideFrequencyBias: number;
}

export interface HorseVisuals {
  coat: CoatColor;
  coatHex: string;
  secondaryCoatHex: string;
  maneHex: string;
  muzzleHex: string;
  hasBlaze: boolean;
  socks: [boolean, boolean, boolean, boolean]; // FL, FR, RL, RR
  dappleIntensity: number;
}

/** The colours of a stable, worn by whoever rides the horse. */
export interface HorseSilks {
  primary: string;
  secondary: string;
  cap: string;
  pattern: NonNullable<JockeyProfile['extraSilkPattern']>;
}

export interface HorseProfile {
  silks?: HorseSilks;
  /** The figures are the game's estimate of a horse from history. */
  estimated?: boolean;
  /** Nobody knows its colour; the bay it is drawn in is not a fact. */
  coatUnknown?: boolean;
  /** Points out of 100 from the real programme; the game's own horses are judged by their figures. */
  points?: number;
  id: string;
  /** The short name shown on screen. */
  name: string;
  /** The whole name, as the race caller says it. */
  fullName?: string;
  title: string;
  style: RunningStyle;
  idealRankRange: [number, number];
  preferredDistances: [number, number];
  preferredSurfaces: SurfaceType[];
  /** How well it takes each ground and snow, out of 100; see data/aptitude. */
  surfaceGrades?: Record<SurfaceType, number>;
  snowTrack?: number;
  strengths: string[];
  weaknesses: string[];
  bio: string;
  careerHighlights: string[];
  stats: HorseBaseStats;
  traits: HorseExtraTraits;
  /** In a race between people: the style decides where the horse sits, not how fast it is. */
  even?: boolean;
  morphology: HorseMorphology;
  visuals: HorseVisuals;
  defaultGear?: EquippedHorseGear;
  /** Mane and forelock; natural when absent. */
  look?: HorseLook;
  /** Ridden by a person: its own saddle cloth is shown on every phone. */
  ownCloth?: boolean;
}

export interface JockeySpecialty {
  energyManagement: number; // 0.85 - 1.15 multiplier
  startTiming: number;
  paceControl: number;
  finalAttack: number;
  railStrategy: number;
  cornerControl: number;
  contactAvoidance: number;
  sprintEfficiency: number;
  horseHarmony: number;
}

export interface JockeyProfile {
  id: string;
  name: string;
  nickname: string;
  silkPrimary: string;
  silkSecondary: string;
  silkPattern: 'stripes' | 'sash' | 'diamond' | 'stars' | 'halves';
  extraSilkPattern?: 'solid' | 'checks' | 'dots' | 'halves' | 'stripes' | 'sash' | 'diamond' | 'stars';
  sleeveColor?: string;
  sleeveSecondary?: string;
  /** Number of the official drawing of the owner's colours, worn as it is. */
  silkImage?: string;
  helmetColor: string;
  specialtyLabel: string;
  description: string;
  experience: number;
  specialty: JockeySpecialty;
}

export type GrandstandStyle =
  | 'imperial_double'
  | 'modern_cantilever'
  | 'coastal_arch'
  | 'classic_column'
  | 'mountain_lodge'
  | 'arena_bowl';

export type RaceCategory = 'grup_3' | 'grup_2' | 'grup_1' | 'acik' | 'enternasyonal';

export interface HippodromeConfig {
  id: string;
  name: string;
  city: string;
  coords?: { lat: number; lon: number };
  description: string;
  trackLengthMeters: number; // geometric lap length
  straightRatio: number; // 0.30 - 0.42
  turnRadius: number; // world units (meters)
  /** Circles of the bends where the outline of the course is known; otherwise it is an even oval. */
  bends?: readonly (readonly [x: number, y: number, radius: number])[];
  /** Raced clockwise: the picture is shown mirrored, the simulation itself always turns left. */
  clockwise?: boolean;
  trackWidth: number; // meters
  laneCount: number;
  grandstandStyle: GrandstandStyle;
  environmentTheme: 'metropolis' | 'steppe' | 'coastal' | 'mediterranean' | 'highland' | 'arena';
  foliageType: 'cypress' | 'pine' | 'palm' | 'poplar' | 'mixed';
  horizonColor: string;
  groundTint: string;
  adBoardColors: [string, string];
  crowdBaseDensity: number; // 0.5 - 1.0
  /** What the place is known for, seen beyond the course. */
  landmark?: 'balloons' | 'tea' | 'snowpeaks' | 'lake' | 'sunflowers' | 'bay';
}

export interface CareerStage {
  level: number;
  raceName: string;
  hippodromeId: string;
  distanceMeters: number;
  surface: SurfaceType;
  weather: WeatherType;
  aiDifficulty: number; // 0.55 - 1.0
  purseXpBonus: number;
  trophyName: string;
  description: string;
  raceCategory?: RaceCategory;
  categoryCode?: string;
  purseTokens?: number;
}

export type RegionalDifficultyLabel =
  | 'Çok Kolay'
  | 'Kolay'
  | 'Orta'
  | 'Zorlu'
  | 'Grup 3'
  | 'Grup 2'
  | 'Grup 1'
  | 'Usta'
  | 'Şampiyon'
  | 'Efsanevi G1';

export interface RegionalRaceDef {
  id: string;
  hippodromeId: string;
  tier: number; // 1..10 (Kolay -> Zorlu)
  difficultyLabel: RegionalDifficultyLabel;
  raceName: string;
  distanceMeters: number;
  surface: SurfaceType;
  weather: WeatherType;
  aiDifficulty: number; // 0.48 - 0.99
  rewardTokens: number;
  rewardXp: number;
  categoryCode: string;
  unlockRequirementLabel: string;
  description: string;
}

export interface RegionalRaceStat {
  runs: number;
  wins: number;
  bestRank: number;
  bestTimeSec: number;
}

export interface RegionalRaceProgress {
  highestUnlockedTier: number; // 1..10
  races: Record<number, RegionalRaceStat>;
}

export type GateDrawPreference = 'auto' | 'inside' | 'middle' | 'outside';

export type StakesTier = 'standard' | 'elite' | 'legendary';


export type SeasonType = 'ilkbahar' | 'yaz' | 'sonbahar' | 'kis';

export type TrackConditionType = 'iyi' | 'nemli' | 'islak' | 'agir';

export interface SeasonalWeatherRoll {
  season: SeasonType;
  weather: WeatherType;
  trackCondition: TrackConditionType;
  tempC: number;
  windKmh: number;
  summaryLabel: string;
}

export interface MapRacePreferences {
  gatePreference: GateDrawPreference;
  stakesTier: StakesTier;
  opponentCount: number; // 5 | 7 | 9 (6, 8, or 10 runners total)
  weatherOverride: WeatherType | 'official';
  season: SeasonType;
  rolledWeather: WeatherType;
  trackCondition: TrackConditionType;
  kuraSeed: number;
  surfaceOverride?: SurfaceType;
  distanceOverride?: number;
}

export interface HorseUpgradeState {
  speed: number;
  stamina: number;
  sprint: number;
  acceleration: number;
  cornering: number;
  wetTrack: number;
}

export interface RaceHistoryEntry {
  id: string;
  timestamp: number;
  mode: 'career' | 'free' | 'scenario' | 'tjk_live';
  stageLevel?: number;
  regionalRace?: { hippodromeId: string; tier: number };
  raceName: string;
  hippodromeName: string;
  distanceMeters: number;
  surface: SurfaceType;
  weather: WeatherType;
  horseId: string;
  jockeyId: string;
  rank: number;
  finishTimeSec: number;
  gapToWinnerSec: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  perfectRhythmRate: number;
  xpEarned: number;
  savedReplayId?: string;
  isFavorite?: boolean;
}

export interface PhotoFinishEntry {
  id: string;
  timestamp: number;
  raceName: string;
  hippodromeName: string;
  distanceMeters: number;
  winnerName: string;
  winnerNumber?: number;
  winnerSilkColor?: string;
  runnerUpName: string;
  runnerUpNumber?: number;
  runnerUpSilkColor?: string;
  marginSec: number;
  playerRank: number;
  snapshotDataUrl?: string;
}

export interface TrackRecord {
  key: string; // `${hippodromeId}_${distanceMeters}_${surface}`
  raceName: string;
  hippodromeId: string;
  distanceMeters: number;
  surface: SurfaceType;
  bestTimeSec: number;
  horseName: string;
  jockeyName: string;
  achievedAt: number;
}

export type CosmeticGearSlot = 'headgear' | 'bridle' | 'saddle_pad' | 'leg_wraps' | 'charm';

/** Ornaments, modelled in src/engine/ManeStyles.ts. */
export type CharmStyle = 'nazar' | 'plume' | 'garland' | 'collar' | 'bells';

export type CosmeticStyleVariant =
  | 'ear_bonnet'
  | 'shadow_roll'
  | 'blinker'
  | 'blinker_bonnet'
  | 'gold_browband'
  | 'pro_leather'
  | 'royal_trim'
  | 'wrap_classic'
  | 'wrap_chevron'
  | CharmStyle;

export interface CosmeticGearItem {
  id: string;
  name: string;
  slot: CosmeticGearSlot;
  description: string;
  priceTokens: number;
  primaryColor: string;
  accentColor: string;
  styleVariant: CosmeticStyleVariant;
  badgeLabel: string;
  rotationGroup: number; // 0 = always seasonal, 1/2 = rotating limited drops
}

export type EquippedHorseGear = Partial<Record<CosmeticGearSlot, string>>;

export interface DailyBonusState {
  lastClaimDate: string | null; // YYYY-MM-DD local date
  streak: number; // 0..7+
  totalClaimed: number;
}

export interface TrophyGalleryEntry {
  id: string;
  timestamp: number;
  trophyName: string;
  raceName: string;
  hippodromeName: string;
  distanceMeters: number;
  surface: SurfaceType;
  horseName: string;
  jockeyName: string;
  finishTimeSec: number;
  marginSec: number;
  snapshotDataUrl: string;
}

export type StartGateQuality = 'none' | 'perfect' | 'good' | 'early' | 'missed';

export interface StartGateState {
  cursor: number; // 0..100
  locked: boolean;
  quality: StartGateQuality;
  lockedCursor: number;
  feedbackTimer: number; // seconds shown after gate break before disappearing
}

/** How a horse of the career stable is doing. */
export interface HorseCare {
  /** 0 to 100, 50 being average shape. */
  fit: number;
  /** 0 to 100. */
  tired: number;
  injury?: { kind: InjuryKind; weeks: number; treated: boolean };
  /** Week of the last training and of the last look by the vet. */
  drilled?: number;
  checked?: number;
}
export interface StableCup { id: string; name: string; value: number }
export interface StableLedgerEntry { week: number; text: string; amount: number }

/** The career story; absent until its first horse is chosen. */
export interface FarmState {
  /** Each 0 to 100. */
  roof: number;
  clean: number;
  store: number;
  insured: boolean;
}

export interface StorySave {
  season: number;
  /** 1 to 12, 13 once the season is won. */
  chapter: number;
  /** Horses in the player's stable, in the order they arrived. */
  horses: string[];
  /** Prize money in lira. */
  money: number;
  wins: number;
  races: number;
  rightsUsed: number;
  /** Best place per chapter this season. */
  results: Record<number, number>;
  /** Last chapter whose opening scene has been watched. */
  heard: number;
  /** 0 to 100: what the racing world thinks of the stable. */
  honour: number;
  /** Which answer was given in each chapter this season. */
  choices: Record<number, number>;
  /** Races finished ahead of and behind the chapter's rival. */
  duels: [number, number];
  /** Weeks since the career began: a race or a rest takes one. */
  week: number;
  /** Owed to the bank and to Rıza, in lira, and for how many weeks Rıza has been waiting. */
  bank: number;
  shark: number;
  sharkWeeks: number;
  /** Shape of each horse; one that is missing is rested. */
  care: Record<string, HorseCare>;
  /** Cups in the cabinet; a sold one is gone. */
  cups: StableCup[];
  plan: PlanId;
  /** How well the farm is kept, and whether it is insured. */
  farm: FarmState;
  /** Latest first. */
  ledger: StableLedgerEntry[];
  /** What happened last week; `{at}` is the horse. */
  news: string;
}

export interface CareerSaveData {
  story?: StorySave;
  schemaVersion?: number;
  activeCareer: boolean;
  selectedHorseId: string;
  selectedJockeyId: string;
  xp: number;
  skillPoints: number;
  tokens: number;
  prestige: number;
  highestUnlockedStage: number; // 1 - 12
  clearedStages: Record<number, { bestRank: number; trophyWon: boolean; bestTimeSec: number }>;
  regionalProgress?: Record<string, RegionalRaceProgress>;
  horseUpgrades: Record<string, HorseUpgradeState>;
  /** The horse the player bred and named; src/data/stable.ts turns it into a runner. */
  ownHorse?: OwnHorse;
  /** Mane and forelock by horse. */
  looks?: Record<string, HorseLook>;
  horseRecords: Record<
    string,
    {
      races: number;
      wins: number;
      podiums: number;
      topSpeedKmh: number;
      lastRank: number | null;
      trainingCount: number;
    }
  >;
  unlockedAchievements: string[];
  completedScenarios: string[];
  raceHistory: RaceHistoryEntry[];
  trackRecords: Record<string, TrackRecord>;
  photoFinishArchive: PhotoFinishEntry[];
  dailyBonus: DailyBonusState;
  unlockedGearIds: string[];
  equippedGear: EquippedHorseGear;
  trophyGallery: TrophyGalleryEntry[];
  jockeyRating?: number;
  jockeyRatingHistory?: number[];
  tjkState?: {
    xp: number;
    pts: number;
    wins: number;
    races: number;
    streak: number;
    bestStreak: number;
    surpriseWins: number;
    lastDate: string;
  };
}

export type ColorBlindPalette = 'none' | 'deuteranopia' | 'tritanopia';

export interface KeyBindingConfig {
  steerLeft: string;
  steerRight: string;
  rhythm: string;
  rein: string;
  sprint: string;
  ease: string;
  camera: string;
}

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  /** Film light: day races run out of a storm or into a sunset. Off = the sky of the real weather. */
  cinematicSky?: boolean;
  adaptiveResolution: boolean;
  reducedCameraMotion: boolean;
  masterVolume: number; // 0 - 1
  crowdVolume: number; // 0 - 1
  /** Hooves, breath, whip and everything else on the course. */
  raceVolume: number;
  announcerVolume: number;
  musicVolume: number;
  /** The race caller. He is only heard, never written out. */
  commentaryEnabled: boolean;
  announcerLanguage: AnnouncerLanguage;
  leftHandedMobile: boolean;
  joystickSensitivity: number; // 0.5 - 1.8
  vibrationEnabled: boolean;
  tempoControl: TempoControl;
  steerControl: SteerControl;
  /** Size of the buttons on the race screen, 1 being normal. */
  buttonScale: number;
  autoAdvanceCareer: boolean;
  /** Speech bubbles between jockeys and horses. */
  banterEnabled: boolean;
  /** The running order as a thin strip at the top right of the race. */
  orderStrip: boolean;
  /** Held sideways: the field seen from the side across the top, or the order by name above the tempo buttons. */
  fieldView?: 'top' | 'side';
  /** Small names over the heads of the other riders. */
  nameTags: boolean;
  /** The words of the race caller on the screen. */
  callerText?: boolean;
  /** Shown before the first race of every visit unless switched off. */
  rideGuide?: boolean;
  /** Short slow-motion cut when the player passes a rival. */
  cinematicOvertakes: boolean;
  colorBlindPalette?: ColorBlindPalette;
  hudTextScale?: 'normal' | 'large';
  keyBindings?: KeyBindingConfig;
}

export interface RhythmState {
  progress: number; // 0 - 100 over 3.8s
  lastQuality: 'none' | 'early' | 'short' | 'good' | 'perfect';
  lastTriggerTime: number;
  bonusRemaining: number; // seconds
  bonusStrength: number; // km/h
  streak: number;
  totalAttempts: number;
  perfectCount: number;
  goodCount: number;
}

export interface SprintState {
  charges: number; // 0 - 5
  maxCharges: number; // 5
  regenTimer: number; // 0 - 5s per charge
  activeBoostRemaining: number; // ~1.35s surge
  chainCount: number; // consecutive sprints
  totalUsed: number;
  specialFinalAvailable: boolean;
  specialFinalActive: boolean;
  specialFinalUsed: boolean;
}

export interface RaceTelemetryPoint {
  timeSec: number;
  speedKmh: number;
  stamina: number;
  rank: number;
  harmony: number;
  sprintUsed: boolean;
  rhythmHit: RhythmState['lastQuality'];
}

export interface PaceState {
  /** Where the rider holds the horse on the 0-100 tempo gauge. */
  effort: number;
  /** Middle and half width of the zone this horse runs in without wasting energy. */
  center: number;
  half: number;
  inZone: boolean;
  /** 0-1, fills while the tempo is held. */
  flow: number;
  /** Full flow: cheaper and slightly faster until the tempo is lost. */
  revolution: boolean;
  /** Home straight: time to drive and whip. */
  stretch: boolean;
}

export interface RideState {
  /** 0-1 through a pair of strides; the ring closes at 0. */
  beat: number;
  beatSec: number;
  /** Perfect strokes in a row. */
  combo: number;
  /** Whip strokes in time in a row. */
  whipRun: number;
  /** Seconds left of the last well-timed stroke. */
  lift: number;
  /** 0-1: how annoyed the horse is; at 1 it sulks. */
  temper: number;
  /** Seconds left of the sulk. */
  balk: number;
  /** Out of breath: the stride shortens until it gets some back. */
  burnout: boolean;
  emptySec: number;
  /** 0-1: how hard the reins are held. */
  rein: number;
  /** 0-1: shelter behind the horse in front. */
  cover: number;
  /** Ridden against its nature: above 0 it wants to go on, below 0 it wants to wait. */
  tactic: number;
  /** Where in the field this horse is to be ridden before the straight. */
  plan: RunningStyle;
  /** The tempo an old hand would ask for now, and for how many seconds he has been saying so. */
  advice: RideAdvice;
  adviceFor: number;
  /** Which way he would go now: -1 towards the rail, 1 away from it. */
  way: -1 | 0 | 1;
  /** 0-1: how well the horse and a rider who listens get on by now. */
  trust: number;
  /** Breaths in a row helped at the right moment, seconds since the last touch, and all the breath won that way. */
  wind: number;
  sinceTouch: number;
  windWon: number;
  /** Touches in time that fill the ring (0-3), how many of them were exact, and the breath and seconds the full ring gave. */
  ring: number;
  ringQuality: number;
  deep: number;
  deepWon: number;
  deepBreaths: number;
  /** 0-1: how lowly rated this horse is among the field of the day. */
  underdog: number;
  /** Seconds the horse has sat in the slipstream without a break. */
  shelter: number;
  /** The one attack of the race: when it came, judged by the breath left for the way home. */
  launch: LaunchQuality | null;
  /** Seconds the breath has been enough for an attack in the straight. */
  readySec: number;
  /** Seconds left of what a well-timed attack gives, and how much, km/h. */
  surge: number;
  surgeKmh: number;
  /** Only while the bar is what the player rides with. */
  gauge?: GaugeState;
}

export type LaunchQuality = 'perfect' | 'good' | 'early' | 'late';

/** How the race was ridden, each 0-100. */
export interface RidingSkills {
  /** Kept to the place in the field the plan asks for. */
  place: number;
  tempo: number;
  /** Timing of the attack and of leaving the slipstream. */
  move: number;
  /** Touches on the ring in time with the horse's breath. */
  breath: number;
  overall: number;
  /** Breath won with the ring over the whole race. */
  breathWon: number;
  launch: LaunchQuality | null;
}

export interface RideAdvice {
  step: TempoStep;
  why: 'there' | 'ahead' | 'behind' | 'breath' | 'spent' | 'home' | 'save';
}

export interface HorseSimState {
  id: string;
  index: number;
  isPlayer: boolean;
  profile: HorseProfile;
  jockey: JockeyProfile;
  effectiveStats: HorseBaseStats;
  /** Mood, trip and ground on the day of the race. */
  day?: DayForm;
  gateNumber: number;
  saddleNumber?: number;
  equippedGear?: EquippedHorseGear;

  // Spatial along track
  distance: number; // meters covered along centerline
  lane: number; // 0 (inside rail) to laneCount-1 (outside)
  targetLane: number;
  lateralVelocity: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  headingRad: number;
  curvature: number;

  // Kinematics & Speed (m/s and km/h)
  speedMs: number;
  speedKmh: number;
  targetSpeedKmh: number;
  accelerationMs2: number;
  maxSpeedReachedKmh: number;

  // Resources & Systems
  stamina: number; // 0 - 100
  harmony: number; // 0 - 100
  harmonySum: number;
  harmonySamples: number;
  rhythm: RhythmState;
  pace: PaceState;
  ride: RideState;
  /** Saving ground against the rail on a bend. */
  onRail: boolean;
  sprint: SprintState;

  // Race progress
  rank: number;
  algoRank?: number;
  finished: boolean;
  finishTimeSec: number | null;
  noseCrossTimeSec: number | null;
  contactCount: number;
  contactPenaltyTimer: number;
  draftingActive: boolean;
  blockedAhead: boolean;

  /** Seconds left of the signature surge; negative once spent, undefined before. */
  signatureRemaining?: number;

  // Animation state
  animState: HorseAnimState;
  stridePhase: number; // 0 - 1 continuous cycle
  jockeyLean: number; // 0 (upright) to 1 (sprint tuck)
  jockeyLookYaw: number; // -1 left, 0 forward, 1 right
  jockeyCelebrate: number;
  /** After the post: hand held out to the rider alongside, sign = side (+ right). */
  jockeyGreet?: number;
  /** 0..1 a foot put wrong coming out of the gates. */
  stumble?: number;
  isCheckingRein: boolean; // holding reins / easing pace
  lastFootStepQuarter: number;
  whipSide?: 'left' | 'right';
  lastWhipSide?: 'left' | 'right';
  sameSideWhipStreak?: number;
  whipTriggerCount?: number;
  tiredDriftDir?: number;

  // AI internal state
  aiPlan: {
    archetype: 'front_runner' | 'stalker' | 'rail_saver' | 'mid_attacker' | 'stayer' | 'late_closer' | 'explosive_sprinter';
    nextDecisionTime: number;
    preferredLane: number;
    targetPaceOffset: number;
    aggression: number;
    skillLevel: number;
  };
}

export interface ReplayHorseSnapshot {
  id: string;
  worldX: number;
  worldY: number;
  worldZ: number;
  headingRad: number;
  speedKmh: number;
  stridePhase: number;
  animState: HorseAnimState;
  jockeyLean: number;
  isSprinting: boolean;
  whipSide?: 'left' | 'right';
  whipTriggerCount?: number;
  isCheckingRein: boolean;
  stamina: number;
  accelerationMs2: number;
  rank: number;
  curvature: number;
  /** Metres run and lane; missing in replays saved before these were recorded. */
  distance?: number;
  lane?: number;
  celebrate?: number;
}

export interface ReplayFrame {
  raceTimeSec: number;
  leaderRemainingMeters: number;
  horses: ReplayHorseSnapshot[];
}

export interface SavedReplayHorseMeta {
  id: string;
  jockeyId: string;
  gateNumber: number;
  saddleNumber?: number;
  isPlayer: boolean;
  equippedGear?: EquippedHorseGear;
  /** Missing in replays saved before the tracks were rebuilt to their real size. */
  profile?: HorseProfile;
  jockey?: JockeyProfile;
}

export interface SavedRaceReplay {
  id: string;
  raceName: string;
  hippodromeId: string;
  hippodromeName: string;
  distanceMeters: number;
  surface: SurfaceType;
  weather: WeatherType;
  playerHorseId: string;
  createdAt: number;
  durationSec: number;
  horsesMeta: SavedReplayHorseMeta[];
  frames: ReplayFrame[];
}

export interface XpBreakdownItem {
  label: string;
  amount: number;
}

export type VictoryStyle =
  | 'photo_cliffhanger'
  | 'dominant_runaway'
  | 'record_breaker'
  | 'podium_battle'
  | 'brave_effort';

export interface RaceResultSummary {
  raceName: string;
  hippodromeName: string;
  distanceMeters: number;
  surface: SurfaceType;
  weather: WeatherType;
  playerRank: number;
  totalTimeSec: number;
  gapToWinnerSec: number;
  photoFinishMarginSec: number;
  isPhotoFinish: boolean;
  victoryStyle?: VictoryStyle;
  standings: {
    id: string;
    gateNumber?: number;
    saddleNumber?: number;
    horseName: string;
    jockeyName: string;
    rank: number;
    algoRank?: number;
    finishTimeSec: number;
    gapSec: number;
    isPlayer: boolean;
    silkColor: string;
  }[];
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  remainingStamina: number;
  sprintsUsed: number;
  perfectRhythmRate: number;
  avgHarmony: number;
  contactCount: number;
  xpBreakdown: XpBreakdownItem[];
  totalXp: number;
  skillPointsEarned: number;
  /** Points the player's own horse earned for its place. */
  trainingEarned?: number;
  tokensEarned?: number;
  trophyWon: string | null;
  /** Outcome of the rival's challenge. */
  dare?: { text: string; from: string; reward: number; won: boolean } | null;
  isNewRecord: boolean;
  unlockedNextStage: boolean;
  coachFeedback: string;
  telemetry: RaceTelemetryPoint[];
  unlockedAchievements: string[];
  passedInLast400?: number;
  /** Why somebody else came home first, in sentences; empty for a win. */
  whyBeaten?: string[];
  drivingReport?: {
    idealTempoRate: number;
    remainingStamina: number;
    whipEfficiency: number;
    whipLeftCount: number;
    whipRightCount: number;
    sameSidePenaltyCount: number;
    /** Strikes over the limit that the stewards punished. */
    whipFouls?: number;
    /** Strokes given exactly in time with the stride. */
    beatRate?: number;
    skills?: RidingSkills;
    laneChanges: number;
    boxedSec: number;
    ratingBefore: number;
    ratingDelta: number;
    ratingAfter: number;
    leagueTitle: string;
  };
  tjkMeta?: {
    dateStr: string;
    hippoKey: string;
    hippoName: string;
    raceNo: number;
    breed: 'ARAP' | 'INGILIZ';
    groupLabel: string;
    isRandomPick: boolean;
    mountNo: number;
    mountWinProbPct: number;
    officialResults?: {
      rank: number;
      horseNo: number;
      horseName: string;
      jockeyName: string;
      timeStr: string;
      marginStr: string;
      ganyan: number;
    }[];
    xpEarned?: number;
    ptsEarned?: number;
    surpriseBonus?: boolean;
    randomBonus?: boolean;
    streakCount?: number;
    licenseBeforeTitle?: string;
    licenseAfterTitle?: string;
    promoted?: boolean;
  };
}

/** How much the rider asks of the horse when the tempo is chosen with a button instead of being ridden by hand. */
export type TempoStep = 'hold' | 'cruise' | 'push' | 'all';
/** Who minds the stride: four tempo buttons, the player's own thumb on the beat, or a bar to be let go in the gold. */
export type TempoControl = 'buttons' | 'rhythm' | 'gauge';
/** What turns the horse. With `buttons` and `tilt` a finger on the picture turns the rider's head. */
export type SteerControl = 'buttons' | 'drag' | 'tilt';

export interface PlayerInputState {
  steer: number; // -1 (inside/left) to +1 (outside/right)
  rhythmJustPressed: boolean;
  sprintJustPressed: boolean;
  sprintSide?: 'left' | 'right';
  reinJustPressed?: boolean;
  /** Drive held down: keeps asking for more tempo. */
  pushHeld?: boolean;
  easePaceHeld: boolean; // small pace check control
  /** Set while the tempo buttons are in use; the hands then follow the stride by themselves. */
  tempo?: TempoStep;
  /** A touch on the ring of the tempo button that is already down: helps the horse breathe. */
  breathJustPressed?: boolean;
  /** Set while the bar is in use: whether the thumb is on it. */
  gaugeHeld?: boolean;
  /** 0-1 when the reins are held with a finger or a stick instead of a button. */
  rein?: number;
  lookYaw: number; // -1 left, 0 center, +1 right (for jockey POV)
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  icon: string;
}

export interface ScenarioDef {
  id: string;
  title: string;
  description: string;
  hippodromeId: string;
  distanceMeters: number;
  surface: SurfaceType;
  weather: WeatherType;
  goalSummary: string;
  rewardXp: number;
  conditionType:
    | 'bad_start_comeback'
    | 'beat_favorite'
    | 'marathon_stamina'
    | 'rain_victory'
    | 'late_400_comeback'
    | 'clean_race_win'
    | 'rhythm_master'
    | 'photo_finish_win';
}

