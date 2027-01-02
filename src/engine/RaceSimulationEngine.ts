import { WALK_STRIDE_METERS } from './walkGait';
import { courseDragKmh } from '../data/aptitude';
import { horsePoints, shownRating } from './raceRating';
import { isDark, isPouring, isRaining } from '../data/weather';
import { wearing } from '../data/legends';
import { CAREER_STAGES, HORSES, JOCKEYS } from '../data/roster';
import { SignatureContext, signatureOf } from '../data/signatures';
import {
  CareerStage,
  DynamicWeatherEventType,
  DynamicWeatherState,
  EquippedHorseGear,
  GateDrawPreference,
  HippodromeConfig,
  HorseAnimState,
  HorseBaseStats,
  HorseProfile,
  HorseSimState,
  RidingSkills,
  HorseUpgradeState,
  JockeyProfile,
  PhotoFinishEntry,
  PlayerInputState,
  RaceResultSummary,
  RaceTelemetryPoint,
  ReplayFrame,
  RunningStyle,
  SavedRaceReplay,
  SeasonType,
  StakesTier,
  StartGateState,
  SurfaceType,
  TrackConditionType,
  WeatherType,
  XpBreakdownItem,
} from '../types/game';
import { courseFor, type TownTest, townTest, tightTurns } from '../data/tracks';
import { REPLAY_HZ } from './ReplayPlayer';
import { TrackGeometryEngine } from './TrackGeometryEngine';
import { calculateTjkReward, DEFAULT_TJK_SAVE } from './TjkAlgoEngine';
import type { RaceTwist } from '../data/story';
import { createPace, distanceMisfit, driveReserve, selfPreservation, EFFORT_KMH, effortCost, effortOf, kickOf, legTypeOf, placeZone, rideEffort, rideStep, updateFlow } from './pacing';
import { raceRating } from './raceRating';
import {
  RideEvent, SHELTERED_SEC, WHIP_LIMIT, againstNature, breathBack, breatheWith, createRide, driveStroke, foulsOf, gaugeStroke, judgeBeat, launch, liftKmh, prizeShare, rideDrag, slingPower, slipstream, strike, strikePower, surgeOf, updateRide, watchMoment,
} from './riding';
import { followGauge, rideGauge } from './gauge';
import type { RaceLink } from '../online/RaceLink';
import { drawLuck, LUCK_BREATH, LUCK_MOMENTS, luckAt, SLIP_KMH, SLIP_SEC } from './raceLuck';
import { dayKmh, drawDay, drawStory, jumpOf, partKmh, RaceStory, shapeEffort, shapeSpread, SURPRISE_KMH, SURPRISE_METERS } from './raceDay';
import { guide, placesOf, plansFor } from './tactics';
import { TjkComputedRunner, TjkRaceEntry, TjkSaveState } from '../types/tjk';


export interface RaceConfig {
  mode: 'career' | 'free' | 'scenario' | 'tjk_live';
  raceName: string;
  hippodrome: HippodromeConfig;
  distanceMeters: number;
  surface: SurfaceType;
  weather: WeatherType;
  trackCondition?: TrackConditionType;
  season?: SeasonType;
  playerHorse: HorseProfile;
  playerJockey: JockeyProfile;
  playerUpgrades?: HorseUpgradeState;
  playerEquippedGear?: EquippedHorseGear;
  opponentCount: number; // default 9 -> 10 runners total
  aiDifficulty: number; // 0.45 - 1.0
  seed?: number;
  stage?: CareerStage;
  careerStageLevel?: number;
  playerCareerTier?: number;
  badStartHandicap?: boolean; // for scenario
  /** Rivals that must be in the field. */
  invitedHorseIds?: string[];
  /** Set when the race belongs to the career story. */
  story?: { chapter: number; kind: 'main' | 'prep'; /** Strength of the rivals on the 1 to 12 scale of the career stages. */ rivals: number; twist?: RaceTwist; /** Breath in the tank at the gates, 0 to 100, and km/h of form from the stable. */ breath?: number; form?: number };
  existingRecordSec?: number | null;
  alreadyWonTrophy?: boolean;
  waitForVisualCooldown?: boolean;
  preferredGateZone?: GateDrawPreference;
  stakesTier?: StakesTier;
  rewardMultiplier?: number;
  regionalRace?: {
    hippodromeId: string;
    tier: number;
    rewardTokens: number;
    rewardXp: number;
    trophyTitle?: string;
  };
  customField?: {
    horse: HorseProfile;
    jockey: JockeyProfile;
    gate: number;
    saddleNumber: number;
    algoPower: number;
    winProb: number;
    algoStyle: 'KACAK' | 'ORTA' | 'BEKLEME';
    volatility: number;
    isPlayer: boolean;
  }[];
  jockeyRatingBefore?: number;
  /** A new player's first race: joined at the head of the straight, the game riding all but the attack. */
  firstRace?: boolean;
  /** Set when other people ride in this race over the internet. */
  online?: RaceLink;
  tjkMeta?: {
    dateStr: string;
    hippoKey: string;
    hippoName: string;
    race: TjkRaceEntry;
    playerRunner: TjkComputedRunner;
    isRandomPick: boolean;
    prevTjkState?: TjkSaveState;
  };
}

const RIDDEN: Record<RunningStyle, HorseSimState['aiPlan']['archetype']> = {
  front_runner: 'front_runner', stalker: 'stalker', balanced: 'stayer', closer: 'late_closer',
};

/** 0 for a horse that could go round again, 1 for one that has nothing left: what is in the tank, how it is built, and its own nature. */
export function spentness(h: HorseSimState): number {
  const empty = 1 - Math.min(1, h.stamina / 35);
  const frail = Math.max(0, Math.min(1, (102 - h.effectiveStats.stamina) / 30));
  const nature = (Math.sin(h.index * 12.9898 + h.gateNumber * 78.233) * 43758.5453) % 1;
  return Math.max(0, Math.min(1, empty * 0.4 + frail * 0.25 + Math.abs(nature) * 0.45));
}

class SeededRandom {
  private s: number;
  constructor(seed: number) {
    this.s = seed % 2147483647;
    if (this.s <= 0) this.s += 2147483646;
  }
  next(): number {
    this.s = (this.s * 16807) % 2147483647;
    return (this.s - 1) / 2147483646;
  }
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }
}

export const FIXED_DT = 1 / 60;
/** Flat-out limit of a thoroughbred under the whip. */
const TOP_KMH = 68;
const NOSE_OFFSET_METERS = 1.76;
/** Share of the tank an evenly ridden horse uses before the home straight. */
const CRUISE_BUDGET = 62;
const STRETCH_DRAIN = 1.02;
const WHIP_COST = 4;
const SPRINT_REGEN_SEC = 5.0;
/** Long enough for the longest race on the calendar. */
const REPLAY_BUFFER_SEC = 230;

function computeHorseWhipCapacity(stats: HorseBaseStats): number {
  const composite = stats.sprint * 0.52 + stats.stamina * 0.48;
  return Math.max(3, Math.min(6, Math.round(2.5 + composite / 27)));
}

export function applyUpgradesToStats(
  base: HorseBaseStats,
  upgrades?: HorseUpgradeState,
  careerTier = 1
): HorseBaseStats {
  const careerBonus = Math.max(0, Math.min(9, careerTier - 1)) * 0.85;
  const calc = (val: number, lvl: number) => {
    let bonus = careerBonus;
    for (let i = 0; i < lvl; i++) {
      bonus += Math.max(0.4, 1.6 * Math.pow(0.84, i));
    }
    return Math.min(106, Math.round((val + bonus) * 10) / 10);
  };
  const up = upgrades ?? {
    speed: 0,
    stamina: 0,
    sprint: 0,
    acceleration: 0,
    cornering: 0,
    wetTrack: 0,
  };
  return {
    speed: calc(base.speed, up.speed),
    stamina: calc(base.stamina, up.stamina),
    sprint: calc(base.sprint, up.sprint),
    acceleration: calc(base.acceleration, up.acceleration),
    cornering: calc(base.cornering, up.cornering),
    wetTrack: calc(base.wetTrack, up.wetTrack),
  };
}

/** How long the horses are shown pulling up before the result. */
const RUN_OUT_SEC = 9;

/** How many of the horses closest in class a field is drawn from. */
const FIELD_POOL = 22;

/** Speed a horse gives up to lean another one over, and what the other one loses, km/h. */
const SHOVE_KMH = 2.2;
const SHOVED_KMH = 1.7;

/** Share of a good or bad day that reaches the player's horse: how it is ridden counts for more. */
const OWN_DAY = 0.5;
/** Online: metres from the gates over which the outer paths are no longer than the inner ones. */
const SETTLE_METERS = 450;
/** What a horse gives a rider it trusts completely: km/h in the straight and share of the breath saved before it. */
const TRUST_KMH = 1.5;
const TRUST_BREATH = 0.16;

/** Most a rival speeds up or waits to stay with the player before the straight, km/h. */
const PACK_PULL = 0.6;
const ONLINE_PACK_PULL = 1.7;
/**
 * Against the computer the field stays in one group: a rival that drops off the others finds up to this
 * many km/h, and one that runs away from them gives a little back. Measured from the rivals alone, never from the player.
 */
const GROUP_KMH = 3.5;
const LEAD_KMH = 0.3;
/** Online: what a horse finds when another one comes up beside it in the straight, km/h. */
const ANSWER_KMH = 1.6;
/** Online: how hard the nearest chasers go after a player who leads into the straight, km/h. */
const CHASE_KMH = 1.3;
/**
 * Against the computer a horse runs to its quality: this many km/h from a plain horse to a fine one, and only this share of
 * the speed that a part in the story or a surprise of the day would hand out. Online keeps its own figures.
 */
const QUALITY_KMH = 2.6;
const ONLINE_QUALITY_KMH = 1.35;
const PART_SHARE = 0.3;
const SURPRISE_SHARE = 0.4;
/** Km/h the riders of the field are worth: next to nothing in the first races, this much from the fifth step of the career on. */
const FIELD_KMH = 0.42;

export class RaceSimulationEngine {
  public readonly config: RaceConfig;
  public readonly track: TrackGeometryEngine;
  public readonly rng: SeededRandom;
  /** Everything that differs from one running of this race to the next follows from this number. */
  public readonly seed: number;
  /** What this town asks of all of them. */
  public readonly town: TownTest;
  /** Metres from the post where the home straight, and the whip, begin. */
  public readonly stretchMeters: number;
  /** Metres from the post at which a horse that has been waiting makes its run. */
  private readonly bendMeters: number;
  private readonly fieldKmh: number;

  public horses: HorseSimState[] = [];
  public phase: 'countdown' | 'racing' | 'cooldown' | 'finished' = 'countdown';
  public countdownTimer = 2.8; // gate wait countdown
  public cooldownTimer = 0;
  private friendId: string | null = null;
  private shakeTimer = 0;
  public postFinishReady = false;
  private saluteFrom = -Infinity;
  public raceTimeSec = 0;
  public replayFrames: ReplayFrame[] = [];
  public telemetry: RaceTelemetryPoint[] = [];
  public startGate: StartGateState = {
    cursor: 0,
    locked: false,
    quality: 'none',
    lockedCursor: 0,
    feedbackTimer: 0,
  };
  private lastTelemetrySampleTime = -1;
  private startOrderCaptured = false;
  private rankAtLast400: number | null = null;
  private passedInLast400 = 0;
  /** Metres before the post at which the player's horse had nothing left. */
  private emptyAt: number | null = null;
  private prevPlayerRank = 1;
  private lastRankByHorse = new Map<string, number>();
  private lastRankEventByHorse = new Map<string, number>();
  private recentSprintTimes = new Map<string, { time: number; horseName: string; rank: number }>();
  private sprintIntensitySeq = 0;
  private lastSprintIntensityTime = -10;
  private duelShiftSeq = 0;
  private lastDuelShiftTime = -10;
  private lastDuelPairKey = '';
  private photoFinishAlertSent = false;
  private dramaticPhotoSeq = 0;
  private dramaticPhotoStageMask = 0;
  private lastDramaticLeaderId = '';
  private lastNoseSwapTime = -10;
  private slingshotTimers = new Map<string, number>();
  private wasDraftingMap = new Map<string, boolean>();
  private playerContactSide: 'left' | 'right' | 'both' | null = null;
  private playerContactFlashTimer = 0;
  private currentLeaderDist = 0;
  private currentSecondDist = 0;
  private playerWhipLeftCount = 0;
  private playerWhipRightCount = 0;
  private playerSameSidePenaltyCount = 0;
  private playerStrokes = 0;
  private playerPerfectStrokes = 0;
  private playerStrikePower = 1;
  private playerIdealTempoSec = 0;
  private playerBoxedSec = 0;
  private playerLaneChanges = 0;
  private playerLastLaneBand = -1;
  private playerSameSideWarnTimer = 0;
  /** Relative push out of the stalls (1 = average jump). */
  private launchKick = new Map<string, number>();
  /** How this race unfolds and who gets into trouble at the gates. */
  public readonly story: RaceStory;
  /** The lane the player's horse keeps to while nobody asks it to move, and the push on the rein that led there. */
  private line: number | null = null;
  private pressed = { seconds: 0, side: 0, from: 0 };
  /** Radians the horse is turned towards the lane it is drifting to. */
  private yawOffset = new Map<string, number>();

  public dynamicWeather: DynamicWeatherState;
  private weatherSchedule: {
    startFrac: number;
    endFrac: number;
    type: DynamicWeatherEventType;
    peak: number;
    label: string;
    announced: boolean;
  }[] = [];

  public events: {
    gateOpened: boolean;
    gateReflexQuality: StartGateState['quality'];
    playerRhythmFeedback: { quality: HorseSimState['rhythm']['lastQuality']; seq: number };
    playerSprintSeq: number;
    playerReinSeq: number;
    playerContactSeq: number;
    weatherEvent: { type: DynamicWeatherEventType | null; label: string | null; seq: number };
    photoFinishProximity: {
      seq: number;
      leaderName: string;
      secondName: string;
      playerName: string;
      playerRank: number;
      playerInvolved: boolean;
      gapMeters: number;
      remainingMeters: number;
    };
    dramaticPhotoEvents: {
      seq: number;
      stage: 'stretch_tension' | 'photo_approach' | 'wire_climax' | 'nose_swap';
      leaderName: string;
      challengerName: string;
      thirdName?: string;
      headToHeadCount: number;
      gapMeters: number;
      gapSec: number;
      remainingMeters: number;
      involvesPlayer: boolean;
    }[];
    rankChanges: {
      horseId: string;
      horseName: string;
      jockeyName: string;
      isPlayer: boolean;
      lane: number;
      fromRank: number;
      toRank: number;
      overtakenName?: string;
      gapMeters: number;
      remainingMeters: number;
    }[];
    aiSprintEvents: {
      horseId: string;
      horseName: string;
      rank: number;
      remainingMeters: number;
    }[];
    sprintIntensityEvents: {
      seq: number;
      kind: 'single' | 'counter' | 'frenzy' | 'chain_fatigue';
      horseId: string;
      horseName: string;
      jockeyName: string;
      isPlayer: boolean;
      rivalName?: string;
      rank: number;
      activeSprinters: number;
      chainCount: number;
      stamina: number;
      remainingMeters: number;
    }[];
    duelShiftEvents: {
      seq: number;
      kind: 'shoulder_duel' | 'gap_closing';
      leaderName: string;
      challengerName: string;
      gapMeters: number;
      remainingMeters: number;
      involvesPlayer: boolean;
    }[];
    signatureEvents: { horse: HorseSimState }[];
    /** What the player's hands just did to the horse. */
    rideEvents: RideEvent[];
    hoofEvents: {
      horseId: string;
      surface: SurfaceType;
      isWet: boolean;
      pan: number;
      gain: number;
      speedKmh: number;
      inFinalStretch: boolean;
      isSprinting: boolean;
      beatIdx?: number;
    }[];
  } = {
    gateOpened: false,
    gateReflexQuality: 'none',
    playerRhythmFeedback: { quality: 'none', seq: 0 },
    playerSprintSeq: 0,
    playerReinSeq: 0,
    playerContactSeq: 0,
    weatherEvent: { type: null, label: null, seq: 0 },
    photoFinishProximity: {
      seq: 0,
      leaderName: '',
      secondName: '',
      playerName: '',
      playerRank: 1,
      playerInvolved: false,
      gapMeters: 99,
      remainingMeters: 999,
    },
    dramaticPhotoEvents: [],
    rankChanges: [],
    aiSprintEvents: [],
    sprintIntensityEvents: [],
    duelShiftEvents: [],
    signatureEvents: [],
    rideEvents: [],
    hoofEvents: [],
  };

  constructor(config: RaceConfig) {
    const runners = config.customField?.length ?? config.opponentCount + 1;
    this.config = { ...config, hippodrome: courseFor(config.hippodrome, config.surface, runners) };
    this.track = new TrackGeometryEngine(this.config.hippodrome, config.distanceMeters);
    let straight = 0;
    while (straight < 480 && this.track.sampleHorsePosition(config.distanceMeters - straight - 5, 0).curvature <= 0) straight += 5;
    this.stretchMeters = Math.max(360, Math.min(450, straight));
    const step = config.story?.rivals ?? config.careerStageLevel ?? config.stage?.level ?? 4;
    this.fieldKmh = config.online ? 0 : FIELD_KMH * Math.max(0.1, Math.min(1, step / 5));
    this.bendMeters = Math.max(this.stretchMeters + 60, Math.min(this.stretchMeters + 260, this.track.lastBendMeters));
    this.town = townTest(config.hippodrome.id, config.weather);
    this.seed = config.seed ?? Math.floor(Date.now() % 1000000) + 1337;
    this.rng = new SeededRandom(this.seed);
    this.dynamicWeather = this.createInitialWeatherState(config.weather);
    this.initWeatherSchedule(config.weather);
    this.initRunners();
    const terms = { seed: this.seed, distanceMeters: config.distanceMeters, surface: config.surface };
    const days = drawDay(terms, this.horses.map((h) => h.profile));
    // What another person's horse does is only seen on their phone: online the race gives parts to the others alone
    this.story = drawStory(terms, this.horses.filter((h) => !config.online?.isRidden(h.index)).map((h) => h.profile), days);
    for (const h of this.horses) h.day = days.get(h.id);
  }

  /** Where the player's horse is to be ridden; only what suits the horse counts. */
  public setPlan(plan: RunningStyle) {
    const h = this.getPlayerHorse();
    if (plansFor(h.profile.style).includes(plan)) h.ride.plan = plan;
  }

  /** What the mood, the trip and the ground of the day give or take, km/h. A surprise only shows its hand near the end. */
  private dayGain(h: HorseSimState): number {
    // Online nobody wins on a horse that got out of bed on the right side
    if (!h.day || this.config.online) return 0;
    const late = h.day.surprise && this.config.distanceMeters - h.distance < SURPRISE_METERS && h.stamina > 4 ? SURPRISE_KMH * SURPRISE_SHARE : 0;
    return h.isPlayer ? (dayKmh(h.day) + late) * OWN_DAY + (this.config.story?.form ?? 0) : dayKmh(h.day) + late;
  }

  /** What the part drawn for a horse adds; the rider's own horse and those of other people have none. */
  private partGain(h: HorseSimState): number {
    const part = this.story.parts.get(h.id);
    if (!part || h.isPlayer || this.phase !== 'racing' || h.stamina < 1) return 0;
    const off = h.distance >= this.currentLeaderDist - 0.05 ? this.currentSecondDist - h.distance : this.currentLeaderDist - h.distance;
    return (this.config.online ? 1 : PART_SHARE) * partKmh(part, h.distance / this.config.distanceMeters, this.config.distanceMeters - h.distance, this.bendMeters, off, (h.rank - 1) / Math.max(1, this.horses.length - 1));
  }

  private getTrackConditionWetnessFloor(): number {
    if (this.config.trackCondition === 'agir') return 0.96;
    if (this.config.trackCondition === 'islak') return 0.72;
    if (this.config.trackCondition === 'nemli') return 0.34;
    return 0;
  }

  private createInitialWeatherState(weather: WeatherType): DynamicWeatherState {
    const isLightRain = weather === 'light_rain' || weather === 'night_rain';
    const isHeavyRain = isPouring(weather);
    const isFoggy = weather === 'foggy';
    const isSunny = weather === 'sunny' || weather === 'sunset';
    const baseWetness = isHeavyRain ? 1.0 : isLightRain ? 0.68 : 0.0;

    return {
      drizzleIntensity: isHeavyRain ? 0.92 : isLightRain ? 0.52 : 0,
      sunGlareIntensity: weather === 'sunset' ? 0.55 : isSunny ? 0.25 : 0,
      mistDensity: isFoggy ? 0.65 : isLightRain ? 0.14 : isHeavyRain ? 0.24 : 0.03,
      trackWetness: Math.max(baseWetness, this.getTrackConditionWetnessFloor()),
      activeEvent: isLightRain ? 'drizzle' : isFoggy ? 'mist' : null,
      eventLabel: isLightRain ? 'Hafif Çiseleme' : isFoggy ? 'Sis' : null,
    };
  }

  private initWeatherSchedule(weather: WeatherType) {
    const roll = this.rng.next();
    // The live programme says what the weather is; nothing is made up on top of it
    if (this.config.mode === 'tjk_live' && !isRaining(weather)) return;
    if (weather === 'sunny' || weather === 'sunset') {
      this.weatherSchedule.push({
        startFrac: 0.26 + roll * 0.15,
        endFrac: 0.88,
        type: 'sun_glare',
        peak: weather === 'sunset' ? 0.95 : 0.82,
        label: 'Güneş Parlaması',
        announced: false,
      });
    } else if (weather === 'partly_cloudy' || weather === 'windy') {
      // Sun break glare followed or paired with brief light drizzle
      if (roll < 0.55) {
        this.weatherSchedule.push({
          startFrac: 0.22,
          endFrac: 0.62,
          type: 'sun_glare',
          peak: 0.72,
          label: 'Güneş Parlaması',
          announced: false,
        });
        this.weatherSchedule.push({
          startFrac: 0.60,
          endFrac: 0.98,
          type: 'drizzle',
          peak: 0.48,
          label: 'Hafif Çiseleme',
          announced: false,
        });
      } else {
        this.weatherSchedule.push({
          startFrac: 0.30,
          endFrac: 0.85,
          type: 'drizzle',
          peak: 0.52,
          label: 'Hafif Çiseleme',
          announced: false,
        });
      }
    } else if (weather === 'overcast') {
      this.weatherSchedule.push({
        startFrac: 0.24,
        endFrac: 0.66,
        type: 'mist',
        peak: 0.52,
        label: 'Sis',
        announced: false,
      });
      this.weatherSchedule.push({
        startFrac: 0.52,
        endFrac: 0.98,
        type: 'drizzle',
        peak: 0.58,
        label: 'Hafif Çiseleme',
        announced: false,
      });
    } else if (weather === 'light_rain' || weather === 'night_rain') {
      this.weatherSchedule.push({
        startFrac: 0.28,
        endFrac: 0.82,
        type: 'drizzle',
        peak: 0.82,
        label: 'Hafif Çiseleme',
        announced: false,
      });
      this.weatherSchedule.push({
        startFrac: 0.45,
        endFrac: 0.95,
        type: 'mist',
        peak: 0.42,
        label: 'Sis',
        announced: false,
      });
    } else if (weather === 'foggy') {
      this.weatherSchedule.push({
        startFrac: 0.18,
        endFrac: 0.88,
        type: 'mist',
        peak: 0.92,
        label: 'Yoğun Sis',
        announced: false,
      });
    } else if (weather === 'night') {
      this.weatherSchedule.push({
        startFrac: 0.35,
        endFrac: 0.92,
        type: 'mist',
        peak: 0.44,
        label: 'Akşam Sisi',
        announced: false,
      });
    }
  }

  private initRunners() {
    if (this.config.customField && this.config.customField.length >= 2) {
      const customList = this.config.customField;
      const laneCap = Math.max(1, this.track.config.laneCount);
      const usedGates = new Set<number>();

      this.horses = customList.map((entry, idx) => {
        let g = Math.max(0, Math.min(laneCap - 1, entry.gate));
        if (usedGates.has(g)) {
          for (let cand = 0; cand < laneCap; cand++) {
            if (!usedGates.has(cand)) {
              g = cand;
              break;
            }
          }
        }
        usedGates.add(g);

        // Controlled dayForm variance (strong favorites stay consistent, longshots have higher swing)
        const dayForm = 1 + (this.rng.next() * 2 - 1) * entry.volatility;
        const baseStats = entry.horse.stats;
        const effectiveStats: HorseBaseStats = entry.isPlayer
          ? baseStats
          : {
              speed: Math.min(104, Math.round(baseStats.speed * dayForm * 10) / 10),
              stamina: Math.min(104, Math.round(baseStats.stamina * dayForm * 10) / 10),
              sprint: Math.min(104, Math.round(baseStats.sprint * dayForm * 10) / 10),
              acceleration: Math.min(104, Math.round(baseStats.acceleration * dayForm * 10) / 10),
              cornering: Math.min(102, Math.round(baseStats.cornering * dayForm * 10) / 10),
              wetTrack: Math.min(102, Math.round(baseStats.wetTrack * dayForm * 10) / 10),
            };

        const archetype: HorseSimState['aiPlan']['archetype'] =
          entry.algoStyle === 'KACAK'
            ? 'front_runner'
            : entry.algoStyle === 'BEKLEME'
              ? idx % 2 === 0
                ? 'late_closer'
                : 'explosive_sprinter'
              : idx % 2 === 0
                ? 'stalker'
                : 'mid_attacker';

        const skillFromPower = Math.max(0.42, Math.min(1.06, 0.48 + (entry.algoPower / 100) * 0.56));
        const startSample = this.track.sampleHorsePosition(0, g);

        return {
          id: entry.horse.id,
          index: idx,
          isPlayer: entry.isPlayer,
          profile: entry.horse,
          jockey: entry.jockey,
          effectiveStats,
          gateNumber: g,
          saddleNumber: entry.saddleNumber,
          equippedGear: entry.isPlayer
            ? this.config.playerEquippedGear ?? entry.horse.defaultGear
            : entry.horse.defaultGear,
          distance: 0,
          lane: g,
          targetLane: g,
          lateralVelocity: 0,
          worldX: startSample.x,
          worldY: startSample.y,
          worldZ: startSample.z,
          headingRad: startSample.headingRad,
          curvature: startSample.curvature,
          speedMs: 0,
          speedKmh: 0,
          targetSpeedKmh: 0,
          accelerationMs2: 0,
          maxSpeedReachedKmh: 0,
          stamina: 100,
          harmony: 58,
          harmonySum: 58,
          harmonySamples: 1,
          pace: createPace(),
          ride: createRide(entry.horse.style),
          onRail: false,
          rhythm: {
            progress: this.rng.range(0, 22),
            lastQuality: 'none',
            lastTriggerTime: -10,
            bonusRemaining: 0,
            bonusStrength: 0,
            streak: 0,
            totalAttempts: 0,
            perfectCount: 0,
            goodCount: 0,
          },
          sprint: (() => {
            const maxCharges = computeHorseWhipCapacity(effectiveStats);
            return {
              charges: maxCharges,
              maxCharges,
              regenTimer: 0,
              activeBoostRemaining: 0,
              chainCount: 0,
              totalUsed: 0,
              specialFinalAvailable: false,
              specialFinalActive: false,
              specialFinalUsed: false,
            };
          })(),
          rank: entry.saddleNumber,
          finished: false,
          finishTimeSec: null,
          noseCrossTimeSec: null,
          contactCount: 0,
          contactPenaltyTimer: 0,
          draftingActive: false,
          blockedAhead: false,
          animState: 'gate_wait',
          stridePhase: this.rng.next(),
          jockeyLean: 0.15,
          jockeyLookYaw: 0,
          jockeyCelebrate: 0,
          isCheckingRein: false,
          lastFootStepQuarter: 0,
          whipSide: 'right',
          sameSideWhipStreak: 0,
          whipTriggerCount: 0,
          tiredDriftDir: 0,
          aiPlan: {
            archetype,
            nextDecisionTime: this.rng.range(0.15, 0.55),
            preferredLane: Math.min(3, g),
            targetPaceOffset: this.rng.range(-0.35, 0.35),
            aggression: this.rng.range(0.4, 0.92),
            skillLevel: skillFromPower,
          },
        };
      });
      const algoRanked = customList
        .map((entry, idx) => ({
          id: entry.horse.id,
          score: entry.algoPower * 1000 + entry.winProb * 100 - idx * 0.001,
        }))
        .sort((a, b) => b.score - a.score);
      const algoRankById = new Map<string, number>();
      algoRanked.forEach((item, rIdx) => algoRankById.set(item.id, rIdx + 1));
      this.horses.forEach((h) => {
        h.algoRank = algoRankById.get(h.id) ?? h.index + 1;
      });
      return;
    }

    const totalRunners = Math.min(10, Math.max(2, this.config.opponentCount + 1));
    // Pick opponents excluding player horse: from those nearest to it in class, so a young horse is not thrown to the champions
    const invited = this.config.invitedHorseIds ?? [];
    const mine = horsePoints(this.config.playerHorse);
    const gap = (h: HorseProfile) => (invited.includes(h.id) ? -1 : Math.abs(horsePoints(h) - mine));
    const pool = HORSES.filter((h) => h.id !== this.config.playerHorse.id).sort((a, b) => gap(a) - gap(b)).slice(0, FIELD_POOL);
    // Shuffle deterministically
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng.next() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    pool.sort((a, b) => Number(invited.includes(b.id)) - Number(invited.includes(a.id)));
    const chosenOpponents = pool.slice(0, totalRunners - 1);

    const jockeyPool = JOCKEYS.filter((j) => j.id !== this.config.playerJockey.id);
    for (let i = jockeyPool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng.next() * (i + 1));
      [jockeyPool[i], jockeyPool[j]] = [jockeyPool[j], jockeyPool[i]];
    }

    // Assign gate slots 0..totalRunners-1
    const gates = Array.from({ length: totalRunners }, (_, i) => i);
    for (let i = gates.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng.next() * (i + 1));
      [gates[i], gates[j]] = [gates[j], gates[i]];
    }

    // Pure chance gate draw ("Şans Kurası"), except badStartHandicap scenario
    let playerGate = gates[0];
    if (this.lateStart) {
      playerGate = totalRunners - 1;
    }

    const remainingGates = gates.filter((g) => g !== playerGate);

    const runners: { horse: HorseProfile; jockey: JockeyProfile; isPlayer: boolean; gate: number }[] = [
      {
        horse: this.config.playerHorse,
        jockey: this.config.playerJockey,
        isPlayer: true,
        gate: playerGate,
      },
    ];

    chosenOpponents.forEach((h, idx) => {
      runners.push({
        horse: h,
        jockey: jockeyPool[idx % jockeyPool.length],
        isPlayer: false,
        gate: remainingGates[idx] ?? idx,
      });
    });

    // Ensure unique gate numbers 0..totalRunners-1
    const usedGates = new Set<number>();
    runners.forEach((r) => {
      if (usedGates.has(r.gate)) {
        for (let g = 0; g < totalRunners; g++) {
          if (!usedGates.has(g)) {
            r.gate = g;
            break;
          }
        }
      }
      usedGates.add(r.gate);
    });


    const careerTier = this.config.playerCareerTier ?? this.config.careerStageLevel ?? this.config.stage?.level ?? 1;
    const careerStageLvl = this.config.story?.rivals ?? this.config.careerStageLevel ?? this.config.stage?.level;

    this.horses = runners.map((r, idx) => {
      const effectiveStats = r.isPlayer
        ? applyUpgradesToStats(r.horse.stats, this.config.playerUpgrades, careerTier)
        : this.scaleAiStats(r.horse.stats, careerStageLvl);

      const startSample = this.track.sampleHorsePosition(0, r.gate);
      // Every horse is ridden the way it really runs.
      const archetype = r.horse.style === 'balanced' && this.config.distanceMeters < 2000 ? 'mid_attacker' : RIDDEN[r.horse.style];

      return {
        id: r.horse.id,
        index: idx,
        isPlayer: r.isPlayer,
        profile: r.horse,
        jockey: wearing(r.jockey, r.horse),
        effectiveStats,
        gateNumber: r.gate,
        equippedGear: r.isPlayer
          ? this.config.playerEquippedGear ?? r.horse.defaultGear
          : r.horse.defaultGear ??
            (() => {
              const gearPresets = [
                'tack_blinker_black',
                'tack_blinker_navy',
                'tack_blinker_bonnet_black',
                'tack_bonnet_red',
                'gear_shadow_lambskin',
                'tack_blinker_red',
                'tack_bonnet_navy',
                'tack_blinker_bonnet_navy',
              ];
              const wrapPresets = ['gear_wraps_amber', 'gear_wraps_emerald', 'gear_wraps_crimson'];
              const roll = (idx * 7 + r.gate * 3) % 12;
              const headgear = roll < 5 ? gearPresets[(idx + r.gate) % gearPresets.length] : undefined;
              const leg_wraps = idx % 3 === 1 ? wrapPresets[idx % wrapPresets.length] : undefined;
              return headgear || leg_wraps ? { headgear, leg_wraps } : undefined;
            })(),
        distance: r.isPlayer && this.lateStart ? (this.config.badStartHandicap ? -3.5 : -0.5) : 0,
        lane: r.gate,
        targetLane: r.gate,
        lateralVelocity: 0,
        worldX: startSample.x,
        worldY: startSample.y,
        worldZ: startSample.z,
        headingRad: startSample.headingRad,
        curvature: startSample.curvature,
        speedMs: 0,
        speedKmh: 0,
        targetSpeedKmh: 0,
        accelerationMs2: 0,
        maxSpeedReachedKmh: 0,
        stamina: r.isPlayer ? ((this.config.story?.breath ?? 100) * (this.config.story?.twist === 'tired' ? 88 : 100)) / 100 : 100,
        harmony: r.isPlayer && this.config.story?.twist === 'fresh' ? 78 :
          r.isPlayer ? 60 : 55,
        harmonySum: 55,
        harmonySamples: 1,
        pace: createPace(),
        ride: createRide(r.horse.style),
        onRail: false,
        rhythm: {
          progress: this.rng.range(0, 20),
          lastQuality: 'none',
          lastTriggerTime: -10,
          bonusRemaining: 0,
          bonusStrength: 0,
          streak: 0,
          totalAttempts: 0,
          perfectCount: 0,
          goodCount: 0,
        },
        sprint: (() => {
          const maxCharges = computeHorseWhipCapacity(effectiveStats);
          return {
            charges: maxCharges,
            maxCharges,
            regenTimer: 0,
            activeBoostRemaining: 0,
            chainCount: 0,
            totalUsed: 0,
            specialFinalAvailable: false,
            specialFinalActive: false,
            specialFinalUsed: false,
          };
        })(),
        rank: r.gate + 1,
        finished: false,
        finishTimeSec: null,
        noseCrossTimeSec: null,
        contactCount: 0,
        contactPenaltyTimer: 0,
        draftingActive: false,
        blockedAhead: false,
        animState: 'gate_wait',
        stridePhase: this.rng.next(),
        jockeyLean: 0.15,
        jockeyLookYaw: 0,
        jockeyCelebrate: 0,
        isCheckingRein: false,
        lastFootStepQuarter: 0,
        whipSide: 'right',
        sameSideWhipStreak: 0,
        whipTriggerCount: 0,
        tiredDriftDir: 0,
        aiPlan: {
          archetype,
          nextDecisionTime: this.rng.range(0.1, 0.5),
          preferredLane: Math.min(3, r.gate),
          targetPaceOffset: this.rng.range(-0.4, 0.4),
          aggression: this.rng.range(0.35, 0.95),
          skillLevel:
            careerStageLvl != null
              ? Math.min(
                  1.1,
                  (0.68 + ((careerStageLvl - 1) / Math.max(1, CAREER_STAGES.length - 1)) * 0.36) *
                    this.rng.range(0.95, 1.05) +
                    (this.config.stakesTier === 'legendary'
                      ? 0.08
                      : this.config.stakesTier === 'elite'
                        ? 0.04
                        : 0)
                )
              : Math.min(1.1, (0.28 + this.config.aiDifficulty * 0.72) * this.rng.range(0.94, 1.04)),
        },
      };
    });
    const algoRankedStd = [...this.horses]
      .map((h) => {
        const s = h.profile.stats;
        const composite =
          s.speed * 0.32 +
          s.stamina * 0.24 +
          s.sprint * 0.22 +
          s.acceleration * 0.12 +
          s.cornering * 0.10;
        return { id: h.id, score: composite + h.jockey.experience * 0.04 };
      })
      .sort((a, b) => b.score - a.score);
    const algoRankStdById = new Map<string, number>();
    algoRankedStd.forEach((item, rIdx) => algoRankStdById.set(item.id, rIdx + 1));
    this.horses.forEach((h) => {
      h.algoRank = algoRankStdById.get(h.id) ?? h.index + 1;
    });
  }

  private scaleAiStats(base: HorseBaseStats, stageLevel?: number): HorseBaseStats {
    const maxStageIdx = Math.max(1, CAREER_STAGES.length - 1);
    const stakesFactor =
      this.config.stakesTier === 'legendary'
        ? 1.05
        : this.config.stakesTier === 'elite'
          ? 1.025
          : 1.0;
    const baseFactor =
      stageLevel != null
        ? 0.935 + (Math.max(0, Math.min(maxStageIdx, stageLevel - 1)) / maxStageIdx) * 0.165
        : 0.945 + this.config.aiDifficulty * 0.135;
    const factor = baseFactor * stakesFactor;
    return {
      speed: Math.min(110, Math.round(base.speed * factor * 10) / 10),
      stamina: Math.min(110, Math.round(base.stamina * factor * 10) / 10),
      sprint: Math.min(110, Math.round(base.sprint * factor * 10) / 10),
      acceleration: Math.min(110, Math.round(base.acceleration * factor * 10) / 10),
      cornering: Math.min(110, Math.round(base.cornering * factor * 10) / 10),
      wetTrack: Math.min(110, Math.round(base.wetTrack * factor * 10) / 10),
    };
  }

  public step(dt: number, playerInput: PlayerInputState) {
    const link = this.config.online;
    if (!link || this.phase === 'cooldown' || this.phase === 'finished') this.advance(dt, playerInput);
    else {
      // Online every phone runs by the clock of the room: a late one hurries, an early one waits a step
      const due = link.stepsDue(this.phase, this.raceTimeSec);
      if (due === 0) this.clearEvents();
      for (let i = 1; i <= due; i++) {
        const now = i === due ? playerInput : { ...playerInput, rhythmJustPressed: false, reinJustPressed: false, sprintJustPressed: false };
        this.advance(dt, now);
        if (this.phase !== 'racing') break;
      }
    }
    link?.report(this.horses, this.raceTimeSec, this.phase);
  }

  private clearEvents() {
    this.events.hoofEvents.length = 0;
    this.events.signatureEvents.length = 0;
    this.events.rideEvents.length = 0;
    this.events.rankChanges.length = 0;
    this.events.aiSprintEvents.length = 0;
    this.events.sprintIntensityEvents.length = 0;
    this.events.duelShiftEvents.length = 0;
    this.events.dramaticPhotoEvents.length = 0;
  }

  /** The horse is ridden on another phone and we have just heard from it. */
  /** Course metres per metre galloped. Between people the draw is no handicap: whoever starts wide has this long to find a place. */
  private groundWon(h: HorseSimState): number {
    return this.config.online && h.distance < SETTLE_METERS ? 1 : this.track.getCurvatureProgressRatio(h.distance, h.lane);
  }

  private isAway(h: HorseSimState): boolean {
    return this.config.online?.isAway(h.index, this.raceTimeSec) ?? false;
  }

  /** Who the horses without a rider race against: the player, or online the nearest of all the people in the race. */
  private riderNear(h: HorseSimState): HorseSimState {
    const link = this.config.online;
    let best = this.getPlayerHorse();
    if (!link) return best;
    for (const o of this.horses) {
      if (link.isRider(o.index) && !o.finished && (best.finished || Math.abs(o.distance - h.distance) < Math.abs(best.distance - h.distance))) best = o;
    }
    return best;
  }

  private advance(dt: number, playerInput: PlayerInputState) {
    this.clearEvents();
    const link = this.config.online;

    if (this.phase === 'countdown') {
      this.countdownTimer = link ? link.secondsToGates() : this.countdownTimer - dt;
      // Rapid-fill Start Gate Reflex bar (0 -> 100 repeating cleanly every ~0.83s, sweet-spot 78..90%)
      if (!this.startGate.locked) {
        const fillSpeed = 120;
        this.startGate.cursor += fillSpeed * dt;
        if (this.startGate.cursor >= 100) {
          this.startGate.cursor = this.startGate.cursor % 100;
        }
        if (playerInput.rhythmJustPressed || playerInput.sprintJustPressed) {
          this.lockStartGateTiming();
        }
      }
      // Gate wait animations
      for (const h of this.horses) {
        h.animState = 'gate_wait';
        h.stridePhase = (h.stridePhase + dt * 0.5) % 1;
      }
      if (this.countdownTimer <= 0) {
        if (!this.startGate.locked) {
          this.startGate.locked = true;
          this.startGate.quality = 'missed';
          this.startGate.lockedCursor = this.startGate.cursor;
        }
        this.startGate.feedbackTimer = 1.9;
        this.phase = 'racing';
        for (const h of this.horses) {
          const mine = raceRating(h);
          h.ride.underdog = link ? 0 : this.horses.filter((o) => raceRating(o) > mine).length / Math.max(1, this.horses.length - 1);
        }
        this.events.gateOpened = true;
        this.events.gateReflexQuality = this.startGate.quality;
        this.applyGateBreak();
      }
      return;
    }

    if (this.phase === 'finished') {
      return;
    }

    this.raceTimeSec += dt;
    this.updateDynamicWeather(dt);

    if (this.playerContactFlashTimer > 0) {
      this.playerContactFlashTimer = Math.max(0, this.playerContactFlashTimer - dt);
      if (this.playerContactFlashTimer === 0) {
        this.playerContactSide = null;
      }
    }
    if (this.playerSameSideWarnTimer > 0) {
      this.playerSameSideWarnTimer = Math.max(0, this.playerSameSideWarnTimer - dt);
    }

    if (this.startGate.feedbackTimer > 0) {
      this.startGate.feedbackTimer = Math.max(0, this.startGate.feedbackTimer - dt);
    }

    if (this.phase === 'cooldown') {
      this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);

      for (const h of this.horses) {
        if (h.finished) {
          this.stepCooldownHorse(h, dt);
        } else if (!this.isAway(h)) {
          this.processOpponentAI(h, dt);
          this.updateRhythmAndSprint(h, dt);
        }
      }

      this.evaluatePackRelations(dt);
      for (const h of this.horses) {
        if (!h.finished) {
          if (this.isAway(h)) link?.carry(h, this.raceTimeSec, dt, this.groundWon(h));
          else this.stepHorsePhysics(h, dt);
        }
      }
      this.resolveCollisions(dt);

      for (const h of this.horses) {
        if (!h.finished) {
          this.updateSpatialTransform(h, dt);
          this.updateAnimationState(h, dt);
          this.checkFinishCrossing(h, dt);
        }
      }

      this.updateRankings();
      if (this.cooldownTimer > RUN_OUT_SEC - 2.4) {
        this.recordTelemetryAndReplay(false);
      }

      // Finalize race results smoothly after initial finish run-out, while KEEPING the 3D cooldown lap alive!
      if (this.cooldownTimer <= 0 && !this.postFinishReady) {
        this.finalizeRemainingRunners();
        this.postFinishReady = true;
      }
      return;
    }

    const rivals = this.horses.filter((h) => !h.isPlayer).map((h) => h.distance).sort((x, y) => x - y);
    this.packMiddle = rivals[Math.floor(rivals.length * 0.65)] ?? 0;

    // 1. Process inputs (player + AI decisions)
    for (const h of this.horses) {
      if (h.finished) {
        this.stepCooldownHorse(h, dt);
        continue;
      }

      this.steadyAfterStumble(h);
      if (this.isAway(h)) continue;
      if (h.isPlayer && !link?.autopilot) {
        this.processPlayerInput(h, playerInput, dt);
      } else {
        this.processOpponentAI(h, dt);
      }

      // 2. Update Rhythm timer & Sprint recharge
      this.updateRhythmAndSprint(h, dt);
    }

    // 3. Evaluate spatial relationships (drafting, blockedAhead, ranks)
    this.evaluatePackRelations(dt);

    // 4. Update Speed Physics, Stamina, Harmony, and Integration
    for (const h of this.horses) {
      if (h.finished) continue;
      if (this.isAway(h)) link?.carry(h, this.raceTimeSec, dt, this.groundWon(h));
      else this.stepHorsePhysics(h, dt);
    }

    // 5. Resolve Lane & Horse-to-Horse Contact Physics (no pass-through!)
    this.resolveCollisions(dt);

    // 6. Update world transforms, animation state, hoofbeats & check finish crossings
    for (const h of this.horses) {
      if (!h.finished) {
        this.updateSpatialTransform(h, dt);
        this.updateAnimationState(h, dt);
        this.checkFinishCrossing(h, dt);
      }
    }

    this.updateRankings();
    this.recordTelemetryAndReplay(true);

    // 7. When player crosses: either enter live post-finish deceleration showcase or finalize immediately (headless QA)
    const player = this.getPlayerHorse();
    if (player.finished) {
      if (this.config.waitForVisualCooldown) {
        this.phase = 'cooldown';
        this.cooldownTimer = RUN_OUT_SEC;
      } else {
        this.finalizeRemainingRunners();
        this.postFinishReady = true;
        this.phase = 'finished';
      }
    }
  }

  public lockStartGateTiming(): StartGateState['quality'] {
    if (this.phase !== 'countdown' || this.startGate.locked) {
      return this.startGate.quality;
    }
    const c = this.startGate.cursor;
    this.startGate.locked = true;
    this.startGate.lockedCursor = c;
    // Narrow high-precision Sweet-Spot Window at [78% .. 90%]
    if (c >= 78 && c <= 90) {
      this.startGate.quality = 'perfect';
    } else if (c >= 64 && c <= 96) {
      this.startGate.quality = 'good';
    } else {
      this.startGate.quality = 'early';
    }
    return this.startGate.quality;
  }

  public completeCooldownNow() {
    if (!this.postFinishReady) {
      this.finalizeRemainingRunners();
      this.postFinishReady = true;
    }
    this.cooldownTimer = 0;
    this.phase = 'finished';
  }

  /** The winner stands up and salutes again, for the picture after the replay. */
  public salute() {
    this.saluteFrom = this.raceTimeSec;
  }

  /**
   * The run-out. Horses are eased, not braked: they gallop on through the post, come back to a canter over several
   * seconds, the winner salutes and pats the horse, and a beaten rider comes alongside to shake hands.
   */
  private stepCooldownHorse(h: HorseSimState, dt: number) {
    const since = Math.max(0, this.raceTimeSec - (h.finishTimeSec ?? this.raceTimeSec));
    const winner = this.horses.find((o) => o.finished && o.rank === 1);
    const friend = this.wellWisher(winner);
    const shaking = this.shakeTimer > 0.2 && this.shakeTimer < 2.4;
    const ease = since < 0.8 ? 2.4 : since < 3 ? 6.2 : h.speedKmh > 28 ? 5.4 : 2.6;
    // Everyone pulls up in their own way: a spent horse drops to a walk at once, a strong one gallops on
    const spent = h === winner || h === friend ? 0.5 : spentness(h);
    const floor = 16.5 - spent * 4;

    h.sprint.activeBoostRemaining = 0;
    h.jockeyGreet = 0;
    h.jockeyCelebrate = 0;
    h.jockeyLookYaw = 0;
    let target = Math.max(floor, h.speedKmh - dt * ease * (0.7 + spent * 0.6));
    let drift = 0;
    if (winner && h === winner) {
      // A short salute as soon as the race is safe, then back to looking after the horse
      const second = this.horses.find((o) => o.rank === 2);
      const close = !!second && winner.distance - second.distance < 0.6;
      const from = close ? 1.5 : 0.7;
      if (friend && shaking) h.jockeyGreet = friend.lane > h.lane ? 1 : -1;
      else if ((since > from && since < from + 3.1) || this.raceTimeSec - this.saluteFrom < 3.4) h.jockeyCelebrate = 1;
      if (close && second && since < 1.4) h.jockeyLookYaw = second.lane > h.lane ? 0.7 : -0.7;
    } else if (winner) {
      // The beaten riders look across at who has won
      if (Math.abs(winner.distance - h.distance) < 14 && since > 0.6 && since < 2.2) h.jockeyLookYaw = winner.lane > h.lane ? 0.55 : -0.55;
      if (h === friend && since > 1.2) {
        // Never between the winner and the rail
        const side = h.lane >= winner.lane || winner.lane < 1.25 ? 1 : -1;
        const gap = winner.distance - h.distance;
        const beside = winner.lane + side * 1.25 - h.lane;
        target = Math.max(floor, Math.min(h.speedKmh + dt * 7, winner.speedKmh + Math.max(-7, Math.min(11, gap * 3.2))));
        drift = Math.max(-0.8, Math.min(0.8, beside * 1.2));
        if (Math.abs(gap) < 1.0 && Math.abs(beside) < 0.35) this.shakeTimer += dt;
        if (shaking) h.jockeyGreet = -side;
      }
    }
    // Nobody rides into the horse pulling up in front
    for (const o of this.horses) {
      const ahead = o.distance - h.distance;
      if (o !== h && ahead > 0 && ahead < 6 && Math.abs(o.lane - h.lane) < 0.8) target = Math.min(target, Math.max(o.speedKmh - (ahead < 3.6 ? 5 : 0), h.speedKmh - dt * 26));
    }
    h.accelerationMs2 = (target - h.speedKmh) / 3.6 / Math.max(dt, 1e-4);
    h.speedKmh = target;
    h.speedMs = target / 3.6;
    h.isCheckingRein = since > 1.0 && h.speedKmh > floor + 1;
    h.animState = h.speedKmh > 26 ? 'cruise' : 'cooldown';
    h.jockeyLean += (0.14 - h.jockeyLean) * Math.min(1, dt * 2.2);
    h.lateralVelocity += (drift - h.lateralVelocity) * Math.min(1, dt * 3);
    h.lane += h.lateralVelocity * dt;
    this.keepApart(h, dt);
    h.lane = Math.max(0, Math.min(this.track.config.laneCount - 1, h.lane));

    const curvatureRatio = this.groundWon(h);
    h.distance += h.speedMs * curvatureRatio * dt;
    this.updateSpatialTransform(h, dt);
  }

  /** Horses side by side after the post give each other room, the one with the rail beside it last. */
  private keepApart(h: HorseSimState, dt: number) {
    for (const o of this.horses) {
      const across = h.lane - o.lane;
      const along = Math.abs(h.distance - o.distance);
      if (o === h || along > 3.2 || Math.abs(across) >= 0.85) continue;
      const side = across !== 0 ? Math.sign(across) : h.index > o.index ? 1 : -1;
      h.lane += side * Math.min(dt * 1.6, 0.85 - Math.abs(across));
    }
  }

  /** Who rides up to the winner: the player if beaten and near enough, otherwise the best placed rider in reach. */
  private wellWisher(winner: HorseSimState | undefined): HorseSimState | undefined {
    if (!winner || this.friendId) return this.horses.find((h) => h.id === this.friendId);
    if (this.raceTimeSec - (winner.finishTimeSec ?? this.raceTimeSec) < 1.6) return undefined;
    const reach = this.horses.filter((h) => h !== winner && h.finished && h.rank <= 5 && Math.abs(h.distance - winner.distance) < 18);
    const pick = reach.find((h) => h.isPlayer) ?? reach.sort((a, b) => a.rank - b.rank)[0];
    this.friendId = pick?.id ?? null;
    return pick;
  }

  private applyGateBreak() {
    for (const h of this.horses) {
      const startTrait = h.profile.traits.startReaction / 100;
      const jockeyStart = h.jockey.specialty.startTiming;
      let breakSpeed = 24 + startTrait * 6.5 * jockeyStart;
      if (h.isPlayer && this.lateStart) {
        breakSpeed = this.config.badStartHandicap ? 16 : 23;
      } else if (h.isPlayer) {
        if (h.ride.plan === 'front_runner') breakSpeed += 1.8;
        if (this.startGate.quality === 'perfect') {
          breakSpeed += 11.5;
          h.harmony = Math.min(100, h.harmony + 12);
          h.pace.flow = 0.6;
        } else if (this.startGate.quality === 'good') {
          breakSpeed += 5.2;
          h.harmony = Math.min(100, h.harmony + 4.5);
          h.pace.flow = 0.3;
        } else if (this.startGate.quality === 'early') {
          breakSpeed -= 1.8;
          h.harmony = Math.max(20, h.harmony - 3);
        }
      } else {
        breakSpeed *= 0.92 + h.aiPlan.skillLevel * 0.12;
      }
      // Horses jump from a standstill; a sharp break shows up as harder acceleration, not as instant speed.
      breakSpeed *= h.day && !h.isPlayer ? jumpOf(h.day.mood) : 1;
      // The rider with a hand on the reins sees his own horse through it; the others get what the day has in store
      const moment = h.isPlayer ? undefined : this.story.gate.get(h.id);
      const jump = moment ? { stumble: 0.62, swerve: 0.94, slow: 0.72, flyer: 1.22 }[moment.kind] : 1;
      this.launchKick.set(h.id, Math.max(0.7, Math.min(1.45, breakSpeed / 28)) * jump);
      if (moment?.kind === 'stumble') h.stumble = 1;
      placeZone(h, legTypeOf(h), 0, 1, 0);
      h.pace.effort = h.pace.center;
      h.ride.beat = h.stridePhase / 2;
      h.speedKmh = 6;
      h.speedMs = h.speedKmh / 3.6;
      h.animState = 'gate_break';
    }
  }

  private processPlayerInput(h: HorseSimState, input: PlayerInputState, dt: number) {
    // Balanced progressive analog lateral steering (fine micro-control without twitchiness + decisive lane sweeps)
    const steerMag = Math.abs(input.steer);
    const curvedSteer = Math.sign(input.steer) * Math.pow(steerMag, 1.38);
    const steerSensitivity = (h.effectiveStats.cornering / 100) * h.jockey.specialty.cornerControl;
    const pocketAssist = h.blockedAhead && steerMag > 0.14 ? 1.18 : 1.0;
    // A galloping thoroughbred drifts across the track, it does not hop between lanes (~4 m/s sideways at most).
    const maxLatRate =
      1.6 * (0.88 + steerSensitivity * 0.24) * pocketAssist * Math.min(1, h.speedMs / 9); // lanes per second
    const desiredLatVel = this.rideLine(h, input.steer, curvedSteer * maxLatRate, maxLatRate, dt);
    this.leaning.set(h.id, steerMag > 0.3 ? curvedSteer : 0);
    const latSnap = (h.blockedAhead && steerMag > 0.14) || desiredLatVel * h.lateralVelocity < 0 ? 7.5 : 5.6;
    h.lateralVelocity += (desiredLatVel - h.lateralVelocity) * Math.min(1, dt * latSnap);

    // Subtle tired horse drift below 16% stamina; counterable via steering or opposite-side whip
    let driftPush = 0;
    if (h.stamina < 16 && this.phase === 'racing') {
      if (!h.tiredDriftDir || Math.abs(h.tiredDriftDir) < 0.05) {
        h.tiredDriftDir = h.lastWhipSide === 'left' ? 0.55 : -0.55;
      }
      if (steerMag > 0.25 && Math.sign(input.steer) !== Math.sign(h.tiredDriftDir)) {
        h.tiredDriftDir *= Math.max(0, 1 - dt * 2.4);
      } else {
        driftPush = h.tiredDriftDir * 0.28;
      }
    } else {
      h.tiredDriftDir = 0;
    }

    // Centrifugal push: the faster you take the bend, the wider the horse wants to run.
    if (h.curvature > 0 && h.speedMs > 10) {
      const load = (h.speedMs * h.speedMs * h.curvature) / 1.5;
      const grip = 1.3 - Math.min(1.1, steerSensitivity);
      // At a sensible pace the hands hold the line; too fast and no hands will
      driftPush += load * grip * ((this.line === null ? 0.16 : 0.02) + this.overpace(h) * 0.4) * (1 - h.ride.rein * 0.7);
    }
    // A sulking horse hangs away from the whip hand.
    if (h.ride.balk > 0) driftPush += (h.lastWhipSide === 'left' ? 0.5 : -0.5) * Math.min(1, h.ride.balk);

    if (this.line !== null) this.line += driftPush * dt;
    h.lane = Math.max(0, Math.min(this.track.config.laneCount - 1, h.lane + (h.lateralVelocity + driftPush) * dt));

    h.jockeyLookYaw += (input.lookYaw - h.jockeyLookYaw) * Math.min(1, dt * 10);

    if (input.reinJustPressed) this.events.playerReinSeq += 1;
    const stroke = input.gaugeHeld === undefined ? null : rideGauge(h, dt, input.gaugeHeld);
    const bar = input.gaugeHeld === undefined ? undefined : h.ride.gauge;
    if (!bar) h.ride.gauge = undefined;
    // A stroke that asks for little is a pull on the reins
    const eased = bar !== undefined && bar.aim < h.pace.center - h.pace.half - 6;
    h.ride.rein += (Math.max(input.easePaceHeld || input.tempo === 'hold' || eased ? 1 : 0, input.rein ?? 0) - h.ride.rein) * Math.min(1, dt * 8);
    if (h.ride.rein < 0.01) h.ride.rein = 0;
    if (bar && !input.easePaceHeld) followGauge(h, dt);
    else if (input.tempo && h.ride.rein < 0.25) {
      rideStep(h.pace, dt, input.tempo);
    } else rideEffort(h.pace, dt, input.pushHeld ?? false, h.ride.rein);
    // Asked for more, every stride is driven, whichever way the rider asks for it
    const driven = input.tempo ? (input.tempo === 'push' || input.tempo === 'all') && h.ride.rein < 0.25 : h.pace.effort > (h.pace.stretch ? 62 : h.pace.center + h.pace.half);
    if (driven && h.ride.beat < 0.12) h.ride.lift = Math.max(h.ride.lift, 0.6);
    const asked = h.ride.advice.step;
    const following = bar ? bar.since < 2 && (bar.last === 'perfect' || bar.last === 'good') : input.tempo ? input.tempo === asked : asked === 'hold' ? h.ride.rein > 0.3 : h.pace.stretch ? h.pace.effort > 62 : Math.abs(h.pace.effort - effortOf(asked, h.pace)) <= h.pace.half;
    if (this.phase === 'racing') guide(h, dt, this.horses, this.track.config.laneCount, this.config.distanceMeters, this.stretchMeters, following);
    if (input.rhythmJustPressed && !bar) {
      h.rhythm.lastTriggerTime = this.raceTimeSec;
      const q = driveStroke(h);
      this.playerStrokes += 1;
      if (q === 'perfect') this.playerPerfectStrokes += 1;
      if (this.phase === 'racing') {
        const full = h.ride.deepBreaths;
        this.countBreath(breatheWith(h, q));
        if (h.ride.deepBreaths > full) this.events.rideEvents.push('deep_breath');
      }
      this.events.rideEvents.push(q);
    }
    if (input.breathJustPressed && this.phase === 'racing') {
      const full = h.ride.deepBreaths;
      const q = breatheWith(h, judgeBeat(h.ride));
      this.countBreath(q);
      this.events.rideEvents.push(h.ride.deepBreaths > full ? 'deep_breath' : `breath_${q}`);
    }
    if (stroke && this.phase === 'racing') {
      const full = h.ride.deepBreaths;
      this.countBreath(gaugeStroke(h, stroke));
      this.events.rideEvents.push(`gauge_${stroke}`);
      if (h.ride.deepBreaths > full) this.events.rideEvents.push('deep_breath');
    }
    this.driving = driven;
    // The one attack is the rider's own decision: the top button, the bar filled to the brim, or Sür held down
    this.pushSec = input.pushHeld ? this.pushSec + dt : 0;
    const attack = bar ? bar.spilled : input.tempo ? input.tempo === 'all' : this.pushSec > 0.45;
    if (!h.ride.launch) watchMoment(h, this.config.distanceMeters - h.distance, dt);
    if (attack && !h.ride.launch && h.pace.stretch && this.phase === 'racing') this.events.rideEvents.push(launch(h, this.config.distanceMeters - h.distance));

    // Sprint trigger (edge-triggered, auto-alternating single-button whip)
    if (input.sprintJustPressed) {
      if (h.ride.balk > 0) {
        // It has stopped listening.
      } else if (this.triggerSprint(h, input.sprintSide)) {
        this.events.playerSprintSeq += 1;
      } else {
        if (h.ride.temper < 0.75) h.ride.temper += 0.12;
        this.events.rideEvents.push('whip_empty');
      }
    }

    h.isCheckingRein = h.ride.rein > 0.25;

    if (this.phase === 'racing') {
      if (h.pace.inZone) {
        this.playerIdealTempoSec += dt;
      }
      if (h.blockedAhead) {
        this.playerBoxedSec += dt;
      }
      const curBand = Math.round(h.lane);
      if (this.raceTimeSec > 1.2) {
        if (this.playerLastLaneBand >= 0 && curBand !== this.playerLastLaneBand) {
          this.playerLaneChanges += 1;
        }
        this.playerLastLaneBand = curBand;
      }
    }
  }

  /** The player is asking for more right now. */
  private driving = false;
  private pushSec = 0;
  private breathTouches = 0;
  private breathTimed = 0;
  private settledSec = 0;
  private placedSec = 0;
  private slings = 0;

  private countBreath(q: 'perfect' | 'good' | 'miss') {
    this.breathTouches += 1;
    this.breathTimed += q === 'perfect' ? 1 : q === 'good' ? 0.6 : 0;
  }

  /** How well the race was ridden, whatever the horse was worth. */
  private ridingSkills(p: HorseSimState, tempo: number): RidingSkills {
    const place = Math.round((this.placedSec / Math.max(1, this.settledSec)) * 100);
    const move = Math.min(100, { perfect: 90, good: 65, early: 30, late: 40, none: 10 }[p.ride.launch ?? 'none'] + Math.min(20, this.slings * 10));
    // Accuracy counts in full once a good part of the race was breathed through
    const kept = Math.min(1, this.breathTouches / Math.max(1, (p.finishTimeSec ?? this.raceTimeSec) / p.ride.beatSec / 2));
    const breath = Math.round((this.breathTimed / Math.max(1, this.breathTouches)) * kept * 100);
    return { place, tempo, move, breath, overall: Math.round((place + tempo + move + breath) / 4), breathWon: Math.round(p.ride.windWon * 10) / 10, launch: p.ride.launch };
  }

  /** Share of the breath asked for that the player's horse really gives. */
  private heldBack(h: HorseSimState): number {
    const total = this.config.distanceMeters;
    return selfPreservation(h.stamina, Math.max(0, total - h.distance) / total, Math.min(0.9, this.stretchMeters / total));
  }

  private triggerSprint(h: HorseSimState, side?: 'left' | 'right'): boolean {
    if (h.sprint.charges < 1) return false;
    if (h.isPlayer && !h.pace.stretch && h.ride.temper > 0.5) {
      // Hammering away far from home: the horse stops listening before it sulks
      this.events.rideEvents.push('whip_empty');
      return false;
    }
    h.sprint.charges -= 1;
    h.sprint.totalUsed += 1;

    const chosenSide: 'left' | 'right' =
      side ?? (h.lastWhipSide === 'left' ? 'right' : h.lastWhipSide === 'right' ? 'left' : 'right');
    h.sameSideWhipStreak = 1;
    h.whipSide = chosenSide;
    h.lastWhipSide = chosenSide;
    h.whipTriggerCount = (h.whipTriggerCount ?? 0) + 1;

    if (h.isPlayer) {
      if (chosenSide === 'left') this.playerWhipLeftCount += 1;
      else this.playerWhipRightCount += 1;
      const q = judgeBeat(h.ride);
      strike(h.ride, q, h.sprint.activeBoostRemaining > 0.25, !h.pace.stretch);
      this.playerStrikePower = strikePower(q);
      if (q === 'perfect') h.ride.whipRun += 1;
      const strikes = this.playerStrikes;
      this.events.rideEvents.push(foulsOf(strikes) > foulsOf(strikes - 1) ? 'foul' : q === 'miss' ? 'whip_off' : 'whip_perfect');

      if (h.stamina < 16) {
        h.tiredDriftDir = chosenSide === 'left' ? 0.55 : -0.55;
      }
    }

    // Detect consecutive sprint chaining
    if (h.sprint.activeBoostRemaining > -0.8) {
      h.sprint.chainCount += 1;
    } else {
      h.sprint.chainCount = 1;
    }

    const abilitySurgeSec =
      1.05 +
      (h.effectiveStats.sprint / 100) * 0.44 +
      (h.profile.traits.finalStretch / 100) * 0.16;
    h.sprint.activeBoostRemaining = abilitySurgeSec;

    // A strike too many costs a tired horse less breath, because it has little left to give
    const spare = h.isPlayer ? this.heldBack(h) : 1;
    if (h.pace.stretch) {
      h.stamina = Math.max(0, h.stamina - WHIP_COST * spare);
      h.pace.effort = Math.min(100, h.pace.effort + 6);
    } else {
      // Too early: the stride breaks and the horse burns itself out.
      h.stamina = Math.max(0, h.stamina - WHIP_COST * (h.isPlayer ? 1.2 * spare : 2));
      h.pace.effort = Math.min(100, h.pace.effort + 24);
      h.pace.flow = 0;
      h.pace.revolution = false;
      h.rhythm.streak = 0;
      if (h.isPlayer) this.reportRhythm(h, 'early');
    }

    // Excessive sprint chaining damages rhythm & harmony & incurs extra stamina cost scaled inversely by stamina
    if (h.sprint.chainCount >= 3) {
      const staminaBuffer = 1.25 - (h.effectiveStats.stamina / 100) * 0.45;
      h.harmony = Math.max(15, h.harmony - 2);
      h.stamina = Math.max(0, h.stamina - 0.5 * spare * staminaBuffer * Math.min(h.isPlayer ? 4 : 99, h.sprint.chainCount - 2));
    }

    // Check special final 250m attack
    const remaining = Math.max(0, this.config.distanceMeters - h.distance);
    if (remaining <= 250 && h.harmony >= 66 && !h.sprint.specialFinalUsed && h.stamina >= 10) {
      h.sprint.specialFinalActive = true;
      h.sprint.specialFinalUsed = true;
    }
    if (this.phase === 'racing') {
      const remMeters = Math.round(remaining);
      const activeSprinters = this.horses.filter(
        (x) => !x.finished && (x.id === h.id || x.sprint.activeBoostRemaining > 0.15)
      ).length;

      let rivalSprint: { horseName: string; rank: number } | undefined;
      let latestRivalTime = -1;
      for (const [id, info] of this.recentSprintTimes.entries()) {
        if (id === h.id) continue;
        if (this.raceTimeSec - info.time <= 2.6 && info.time > latestRivalTime && Math.abs(info.rank - h.rank) <= 3) {
          latestRivalTime = info.time;
          rivalSprint = { horseName: info.horseName, rank: info.rank };
        }
      }
      this.recentSprintTimes.set(h.id, {
        time: this.raceTimeSec,
        horseName: h.profile.name,
        rank: h.rank,
      });

      let kind: 'single' | 'counter' | 'frenzy' | 'chain_fatigue' = 'single';
      if (activeSprinters >= 3 && remMeters <= 780) {
        kind = 'frenzy';
      } else if (h.sprint.chainCount >= 2 && h.stamina < 38) {
        kind = 'chain_fatigue';
      } else if (rivalSprint) {
        kind = 'counter';
      }

      if (!h.isPlayer && h.rank <= 5) {
        this.events.aiSprintEvents.push({
          horseId: h.id,
          horseName: h.profile.name,
          rank: h.rank,
          remainingMeters: remMeters,
        });
      }

      const allowIntensityEmit =
        kind !== 'single'
          ? this.raceTimeSec - this.lastSprintIntensityTime > 1.85
          : (h.isPlayer || h.rank <= 6) && this.raceTimeSec - this.lastSprintIntensityTime > 2.6;

      if (allowIntensityEmit && this.raceTimeSec > 2.0) {
        this.lastSprintIntensityTime = this.raceTimeSec;
        this.sprintIntensitySeq += 1;
        this.events.sprintIntensityEvents.push({
          seq: this.sprintIntensitySeq,
          kind,
          horseId: h.id,
          horseName: h.profile.name,
          jockeyName: h.jockey.name,
          isPlayer: h.isPlayer,
          rivalName: rivalSprint?.horseName,
          rank: h.rank,
          activeSprinters,
          chainCount: h.sprint.chainCount,
          stamina: Math.round(h.stamina),
          remainingMeters: remMeters,
        });
      }
    }
    return true;
  }

  public get playerStrikes(): number {
    return this.playerWhipLeftCount + this.playerWhipRightCount;
  }

  /** 0-1: how far a horse is ridden beyond its comfortable tempo. */
  public overpace(h: HorseSimState): number {
    if (h.sprint.activeBoostRemaining > 0) return 0.6;
    return h.pace.stretch ? 0 : Math.max(0, Math.min(1, (h.pace.effort - h.pace.center - h.pace.half) / 22));
  }

  /** Luck moments already behind each horse, and seconds left of a slip. */
  private readonly luckSeen = new Map<string, number>();
  private readonly slipping = new Map<string, number>();

  /** Online every phone rides its own horse and only the riding counts; the first race only teaches. */
  private updateLuck(h: HorseSimState, dt: number) {
    const slip = this.slipping.get(h.id);
    if (slip !== undefined) {
      if (slip > dt) this.slipping.set(h.id, slip - dt);
      else this.slipping.delete(h.id);
    }
    const moment = this.luckSeen.get(h.id) ?? 0;
    if (this.config.online || this.config.firstRace || moment >= LUCK_MOMENTS || this.phase === 'countdown') return;
    if (h.distance < this.config.distanceMeters * luckAt(this.seed, h.id, moment)) return;
    this.luckSeen.set(h.id, moment + 1);
    const luck = drawLuck(this.seed, h.id, moment, {
      // The rider's own skill is the breath won by good timing; the others ride as well as the race is hard
      skill: h.isPlayer ? Math.min(1, h.ride.windWon / 8 + h.ride.deepBreaths * 0.35) : 0.3 + this.config.aiDifficulty * 0.4,
      strained: this.overpace(h) > 0.4 || h.stamina < 25,
      wet: this.dynamicWeather.trackWetness > 0.3,
    });
    if (luck === 'wind') h.stamina = Math.min(100, h.stamina + LUCK_BREATH);
    else if (luck === 'slip') this.slipping.set(h.id, SLIP_SEC);
    if (luck && h.isPlayer) this.events.rideEvents.push(luck === 'wind' ? 'luck_wind' : 'luck_slip');
  }

  private updateRhythmAndSprint(h: HorseSimState, dt: number) {
    this.updateLuck(h, dt);
    this.updatePace(h, dt);
    const told = updateRide(h, dt);
    if (told && h.isPlayer) this.events.rideEvents.push(told);
    if (h.isPlayer) {
      // Give the field time to settle; in the straight every style is allowed to fly.
      const settled = this.raceTimeSec > 12 && h.distance < this.config.distanceMeters * 0.66 && !h.pace.stretch;
      if (settled) {
        const [first, last] = placesOf(h.ride.plan, this.horses.length);
        this.settledSec += dt;
        if (h.rank >= first && h.rank <= last) this.placedSec += dt;
      }
      const wish = settled ? againstNature(h, this.currentLeaderDist, this.horses.length) : 0;
      h.ride.tactic += (wish - h.ride.tactic) * Math.min(1, dt * 0.9);
      this.watchGap(h, dt);
    }

    const slipRem = this.slingshotTimers.get(h.id) ?? 0;
    if (slipRem > 0) {
      this.slingshotTimers.set(h.id, Math.max(0, slipRem - dt));
    }

    // Sprint charge recharge scaled by horse sprintRecovery & stamina ability
    if (h.sprint.charges < h.sprint.maxCharges) {
      const recoveryBoost =
        0.72 +
        (h.profile.traits.sprintRecovery / 100) * 0.36 +
        (h.effectiveStats.stamina / 100) * 0.28;
      h.sprint.regenTimer += dt * recoveryBoost;
      if (h.sprint.regenTimer >= SPRINT_REGEN_SEC) {
        h.sprint.regenTimer -= SPRINT_REGEN_SEC;
        h.sprint.charges += 1;
      }
    } else {
      h.sprint.regenTimer = 0;
    }

    // Sprint surge timer (can go negative to track cooldown between chained sprints)
    if (h.sprint.activeBoostRemaining > -2.5) {
      h.sprint.activeBoostRemaining -= dt;
      if (h.sprint.activeBoostRemaining <= -1.2) {
        h.sprint.chainCount = 0;
        h.sprint.specialFinalActive = false;
      }
    }

    const remaining = this.config.distanceMeters - h.distance;
    h.sprint.specialFinalAvailable =
      remaining <= 250 && h.harmony >= 66 && !h.sprint.specialFinalUsed && h.sprint.charges >= 1;
  }

  private squeeze = { left: '', right: '', seconds: 0 };

  /** Rewards a rider who drives through between two rivals. */
  private watchGap(h: HorseSimState, dt: number) {
    const q = this.squeeze;
    let left = '';
    let right = '';
    for (const o of this.horses) {
      if (o === h || o.finished || Math.abs(o.distance - h.distance) > 2) continue;
      const side = o.lane - h.lane;
      if (side < -0.5 && side > -1.7) left = o.id;
      else if (side > 0.5 && side < 1.7) right = o.id;
    }
    if (left && right) {
      this.squeeze = { left, right, seconds: 2.5 };
      return;
    }
    if (q.seconds <= 0) return;
    q.seconds -= dt;
    const behind = (id: string) => (this.horses.find((o) => o.id === id)?.distance ?? Infinity) < h.distance - 2;
    if (behind(q.left) && behind(q.right)) {
      q.seconds = 0;
      h.harmony = Math.min(100, h.harmony + 6);
      h.stamina = Math.min(100, h.stamina + 2);
      h.ride.lift = 1.6;
      this.events.rideEvents.push('threaded');
    }
  }

  /** Seconds left of a rival's answer to the horse beside it, and when it may answer again. */
  private readonly answers = new Map<string, { left: number; ready: number }>();

  /** When each of the riders paid to lean on the player tries it again. */
  private readonly hired = new Map<string, number>();

  /** Three riders of the field work for the other side: beside the player they lean in, then need a while to try again. */
  private leansOnPlayer(h: HorseSimState): number {
    if (this.config.story?.twist !== 'rough' || h.index % 3 !== 1 || this.raceTimeSec < 12) return 0;
    const me = this.getPlayerHorse();
    const side = me.lane - h.lane;
    if (me.finished || Math.abs(me.distance - h.distance) > 2.2 || Math.abs(side) > 2.4) return 0;
    const ready = this.hired.get(h.id) ?? 0;
    if (this.raceTimeSec > ready + 1.8) this.hired.set(h.id, this.raceTimeSec + 9);
    else if (this.raceTimeSec < ready) return ready - this.raceTimeSec > 7.2 ? Math.sign(side) : 0;
    return Math.sign(side);
  }

  private get lateStart() {
    return this.config.badStartHandicap || this.config.story?.twist === 'late';
  }

  /** How hard each horse is being asked to go sideways, -1 to 1. */
  private readonly leaning = new Map<string, number>();
  /** Horses in a shoving match: seconds it still costs speed, km/h lost, and how long the lean has held. */
  private readonly shoves = new Map<string, { left: number; kmh: number; held: number; quiet: number }>();

  private shoveOf(h: HorseSimState) {
    let s = this.shoves.get(h.id);
    if (!s) this.shoves.set(h.id, (s = { left: 0, kmh: 0, held: 0, quiet: 0 }));
    return s;
  }

  /** Half a tonne leaning on half a tonne: the one who pushes wins ground sideways and both lose speed forwards. */
  private shove(by: HorseSimState, on: HorseSimState, force: number, dt: number) {
    const a = this.shoveOf(by);
    const b = this.shoveOf(on);
    a.held += dt;
    a.left = b.left = 0.3;
    a.kmh = Math.max(a.kmh, SHOVE_KMH * force);
    b.kmh = Math.max(b.kmh, SHOVED_KMH * force);
    by.stamina = Math.max(0, by.stamina - dt * 0.7 * force);
    on.stamina = Math.max(0, on.stamina - dt * 0.3 * force);
    if (a.held > 0.4 && a.quiet <= 0 && (by.isPlayer || on.isPlayer)) {
      a.quiet = 3;
      this.events.rideEvents.push(by.isPlayer ? 'barged' : 'crowded');
    }
  }

  /** Km/h lost to a shoving match, fading once the two come apart. */
  private shoveDrag(h: HorseSimState, dt: number): number {
    const s = this.shoves.get(h.id);
    if (!s) return 0;
    s.quiet -= dt;
    if (s.left <= 0) {
      s.held = 0;
      s.kmh = 0;
      return 0;
    }
    s.left -= dt;
    return s.kmh * Math.min(1, Math.max(0, s.left) / 0.2);
  }

  /**
   * Rivals race the player, not the clock. Before the straight the field draws together around the player's horse;
   * in the straight only a rival that is being passed fights back, so the better ride still decides the race.
   */
  private rivalry(h: HorseSimState, dt: number): number {
    if (h.isPlayer || this.phase !== 'racing' || this.raceTimeSec < 5 || this.config.online?.isRider(h.index)) return 0;
    const me = this.riderNear(h);
    if (me.finished) return 0;
    const gap = me.distance - h.distance;
    if (!h.pace.stretch) {
      const part = this.story.parts.get(h.id);
      if (part && part !== 'shadow' && part !== 'grinder') return 0;
      const pull = this.config.online ? ONLINE_PACK_PULL : PACK_PULL;
      if (gap > 3) return Math.min(pull, (gap - 3) * 0.09);
      if (gap < -5) return -Math.min(pull, (-gap - 5) * 0.07);
      return 0;
    }
    // No second wind just because the rider is alongside or in front: what is left is the horse's own
    if (!this.config.online) return 0;
    let a = this.answers.get(h.id);
    if (!a) this.answers.set(h.id, (a = { left: 0, ready: 0 }));
    if (a.left > 0) {
      a.left -= dt;
      return ANSWER_KMH * (0.6 + h.aiPlan.aggression * 0.6) * Math.min(1, a.left / 0.5);
    }
    if (this.raceTimeSec > a.ready && h.stamina > 8 && gap > -0.4 && gap < 2.2 && Math.abs(me.lane - h.lane) < 2.6) {
      a.left = 1.6 + h.aiPlan.aggression * 1.2;
      a.ready = this.raceTimeSec + 6 - h.aiPlan.aggression * 1.5;
    }
    return me.rank === 1 && h.rank <= 3 && gap > 1 && gap < 14 && h.stamina > 8 ? CHASE_KMH * Math.min(1, (gap - 1) / 3) : 0;
  }

  /** Metres run by one of the better placed of the computer's horses. */
  private packMiddle = 0;

  private cohesion(h: HorseSimState): number {
    if (h.isPlayer || h.finished || this.config.online || this.phase !== 'racing' || this.raceTimeSec < 8) return 0;
    const gap = this.packMiddle - h.distance;
    if (gap > 2) return Math.min(GROUP_KMH, (gap - 2) * 0.6);
    return gap < -4 ? -Math.min(LEAD_KMH, (-gap - 4) * 0.2) : 0;
  }

  private readonly signatureContext: SignatureContext = { remaining: 0, progress: 0, company: 0 };

  /** Each horse gets its own surge once per race, as soon as it has earned it. */
  private updateSignature(h: HorseSimState, dt: number): number {
    // A surge that comes by itself would settle an online race for the horse instead of the rider
    if (this.config.online) return 0;
    const sig = signatureOf(h.profile);
    if (h.signatureRemaining === undefined) {
      if (this.phase !== 'racing' || this.raceTimeSec < 1.5 || h.finished) return 0;
      const c = this.signatureContext;
      c.remaining = this.config.distanceMeters - h.distance;
      c.progress = h.distance / this.config.distanceMeters;
      c.company = 0;
      for (const o of this.horses) {
        if (o !== h && Math.abs(o.distance - h.distance) < 1.3 && Math.abs(o.lane - h.lane) < 1.8) c.company += 1;
      }
      if (!sig.when(h, c)) return 0;
      h.signatureRemaining = sig.seconds;
      h.stamina = Math.min(100, h.stamina + (sig.breath ?? 0));
      this.events.signatureEvents.push({ horse: h });
    }
    if (h.signatureRemaining <= 0) return 0;
    h.signatureRemaining -= dt;
    return sig.gain * Math.min(1, Math.max(0, h.signatureRemaining) / 0.5) * (h.blockedAhead ? 0.4 : 1);
  }

  private reportRhythm(h: HorseSimState, quality: HorseSimState['rhythm']['lastQuality']) {
    h.rhythm.lastQuality = quality;
    this.events.playerRhythmFeedback = { quality, seq: this.events.playerRhythmFeedback.seq + 1 };
  }

  private updatePace(h: HorseSimState, dt: number) {
    const total = this.config.distanceMeters;
    const p = h.pace;
    const before = Math.floor(this.raceTimeSec - dt);
    placeZone(h, legTypeOf(h), h.distance / total, 1 - this.stretchMeters / total, distanceMisfit(h.profile.preferredDistances, total));
    if (!p.stretch && total - h.distance <= this.stretchMeters) p.stretch = true;
    if (updateFlow(p, dt)) {
      h.rhythm.streak += 1;
      h.harmony = Math.min(100, h.harmony + 6 * h.jockey.specialty.horseHarmony);
      if (h.isPlayer) this.reportRhythm(h, 'perfect');
    }
    h.rhythm.progress = p.effort;
    h.rhythm.bonusRemaining = p.revolution ? 1 : 0;
    // The tempo score is the share of seconds ridden in the zone.
    if (!p.stretch && this.raceTimeSec > 3 && Math.floor(this.raceTimeSec) !== before) {
      h.rhythm.totalAttempts += 1;
      if (p.inZone) h.rhythm.perfectCount += 1;
    }
  }

  private processOpponentAI(h: HorseSimState, dt: number) {
    const remaining = this.config.distanceMeters - h.distance;
    const progressFrac = h.distance / this.config.distanceMeters;
    const skill = h.aiPlan.skillLevel;

    // 1. Tempo: good riders sit in the zone, weaker ones swing in and out of it.
    const pace = h.pace;
    const sway = Math.sin(this.raceTimeSec * (0.34 + h.index * 0.031) + h.index * 1.7);
    // Eager jockeys go too soon and fade, sleepy ones leave it late.
    const patience = 1 + (h.aiPlan.aggression < 0.65 ? 0.12 : -0.55) * Math.min(1, Math.max(0.15, 1.15 - skill) * 1.6);
    const driving = pace.stretch && driveReserve(h.stamina, remaining) > patience;
    const trail = legTypeOf(h).trail * shapeSpread(this.story.shape);
    const want = pace.stretch
      ? driving ? 94 : 66
      : pace.center + Math.max(-9, Math.min(9, (this.currentLeaderDist - h.distance - trail) * 0.7)) + shapeEffort(this.story, h.id, trail, progressFrac) + sway * (9 + Math.max(0, 1.1 - skill) * 32);
    pace.effort += Math.max(-24 * dt, Math.min(18 * dt, want - pace.effort));

    // 2. Strategic Lane & Traffic Avoidance
    if (this.raceTimeSec >= h.aiPlan.nextDecisionTime) {
      h.aiPlan.nextDecisionTime = this.raceTimeSec + this.rng.range(0.35, 0.75);
      let desiredLane = h.lane;

      // Prefer inside rail in turns if rail_saver or front_runner
      const sample = this.track.sampleHorsePosition(h.distance, h.lane);
      if (h.blockedAhead) {
        // Look for an open lane inside or outside
        const insideClear = h.lane >= 1.2 && this.isLaneOpen(h, h.lane - 1.2);
        const outsideClear = h.lane <= this.track.config.laneCount - 2.2 && this.isLaneOpen(h, h.lane + 1.3);
        if (insideClear && (sample.curvature > 0 || h.aiPlan.archetype === 'rail_saver')) {
          desiredLane = Math.max(0.2, h.lane - 1.25);
        } else if (outsideClear) {
          desiredLane = Math.min(this.track.config.laneCount - 1.2, h.lane + 1.35);
        } else if (insideClear) {
          desiredLane = Math.max(0.2, h.lane - 1.25);
        } else if (h.aiPlan.aggression > 0.6 && remaining < 900 && h.stamina > 20) {
          // Boxed in with the race getting serious: a bold rider makes a gap where there is none
          desiredLane = h.lane + (h.lane < this.track.config.laneCount - 2 ? 1 : -1);
        }
      } else if (this.raceTimeSec < 7 && h.lane > 2.4 && legTypeOf(h).trail < 10 && this.isLaneOpen(h, h.lane - 0.9)) {
        // Everybody who wants a good place goes for the same ground in the first furlong
        desiredLane = h.lane - 0.9;
      } else if (sample.curvature > 0 && skill > 0.6) {
        // Smart AI gravitates closer to inner rail on turns if unobstructed
        if (h.lane > 1.2 && this.isLaneOpen(h, h.lane - 1.0)) {
          desiredLane = Math.max(0.4, h.lane - 0.9);
        }
      } else if (h.aiPlan.archetype === 'late_closer' && remaining < 550) {
        // Swing wide for clean closing path
        desiredLane = Math.min(this.track.config.laneCount - 2, Math.max(2.5, h.lane));
      } else if (h.aiPlan.archetype === 'rail_saver') {
        desiredLane = Math.min(1.5, h.lane);
      }

      h.targetLane = desiredLane;

      // 3. Whip: only once straight, and only while there is enough left to reach the post.
      if (
        driving &&
        h.sprint.charges >= 1 &&
        h.sprint.activeBoostRemaining <= 0.05 &&
        !h.blockedAhead
      ) {
        this.triggerSprint(h);
      }
      h.isCheckingRein = !pace.stretch && pace.effort > pace.center + pace.half * 0.6;
    }

    // Smooth lateral steering toward targetLane
    const lean = this.gateTrouble(h, dt) || this.leansOnPlayer(h);
    const laneDiff = lean ? lean * 1.2 : h.targetLane - h.lane;
    this.leaning.set(h.id, (lean || h.blockedAhead) && Math.abs(laneDiff) > 0.4 ? Math.sign(laneDiff) * Math.min(0.9, h.aiPlan.aggression) : 0);
    const maxLatRate = 1.35 * (0.85 + (h.effectiveStats.cornering / 100) * 0.25) * Math.min(1, h.speedMs / 9);
    const desiredVel = Math.max(-maxLatRate, Math.min(maxLatRate, laneDiff * 1.7));
    h.lateralVelocity += (desiredVel - h.lateralVelocity) * Math.min(1, dt * 4);
    h.lane = Math.max(0, Math.min(this.track.config.laneCount - 1, h.lane + h.lateralVelocity * dt));
  }

  /** A horse that has pecked at the gates picks itself up, whichever phone it runs on. */
  private steadyAfterStumble(h: HorseSimState) {
    const moment = h.stumble ? this.story.gate.get(h.id) : undefined;
    if (moment) h.stumble = Math.max(0, Math.min(1, (1 - this.raceTimeSec / moment.seconds) * 1.15));
  }

  /** The first strides: one that ducks out takes its neighbour with it. */
  private gateTrouble(h: HorseSimState, dt: number): number {
    const moment = this.story.gate.get(h.id);
    if (!moment || this.raceTimeSec > moment.seconds + 1) return 0;
    const left = 1 - this.raceTimeSec / moment.seconds;
    if (moment.kind !== 'swerve' || this.raceTimeSec < 0.25 || left <= 0) return 0;
    h.lateralVelocity += (moment.side * 1.5 - h.lateralVelocity) * Math.min(1, dt * 7);
    return moment.side;
  }

  /**
   * What an experienced rider does with the hands without being asked. A held rein moves the horse across; let go, and it settles
   * on the line it is on; a short tug takes it exactly one path over. Returns the lanes per second to go for.
   */
  private rideLine(h: HorseSimState, steer: number, asked: number, maxRate: number, dt: number): number {
    const maxLane = this.track.config.laneCount - 1;
    const p = this.pressed;
    if (Math.abs(steer) > 0.06) {
      const side = Math.sign(steer);
      if (p.side !== side) Object.assign(p, { seconds: 0, side, from: this.line ?? h.lane });
      p.seconds += dt;
      this.line = null;
      // Close up beside another horse there is a hand's breadth between them, unless the rider means it
      let room = side > 0 ? maxLane - h.lane : h.lane;
      if (p.seconds < 0.5 || Math.abs(steer) < 0.75) {
        for (const o of this.horses) {
          const beside = (o.lane - h.lane) * side;
          if (o !== h && !o.finished && beside > 0 && Math.abs(o.distance - h.distance) < 2.9) room = Math.min(room, beside - 0.9);
        }
      }
      return side * Math.min(Math.abs(asked), Math.max(0, room) * 4.5);
    }
    if (p.side) {
      const tug = p.seconds < 0.24;
      this.line = tug ? Math.round((p.from + p.side) * 2) / 2 : h.lane + h.lateralVelocity * 0.2;
      if (tug && !this.isLaneOpen(h, this.line)) this.line = h.lane;
      p.side = 0;
    }
    this.line = Math.max(0, Math.min(maxLane, this.line ?? h.lane));
    // Pushed off its line the horse finds a new one where it is
    if (Math.abs(this.line - h.lane) > 1.4 || h.contactPenaltyTimer > 0.4) this.line = h.lane;
    return Math.max(-maxRate, Math.min(maxRate, (this.line - h.lane) * 2.6));
  }

  /** Eyeball to eyeball with a rival. */
  public isFighting(h: HorseSimState): boolean {
    if (!h.isPlayer) return false;
    return this.horses.some((o) => o !== h && !o.finished && Math.abs(o.distance - h.distance) < 1.6 && Math.abs(o.lane - h.lane) < 2.1);
  }

  private isLaneOpen(self: HorseSimState, testLane: number): boolean {
    for (const other of this.horses) {
      if (other.id === self.id || other.finished) continue;
      if (Math.abs(other.lane - testLane) < 0.95 && Math.abs(other.distance - self.distance) < 4.5) {
        return false;
      }
    }
    return true;
  }

  private evaluatePackRelations(dt: number) {
    let leadDist = 0;
    let secondDist = 0;
    for (const h of this.horses) {
      if (h.distance > leadDist) {
        secondDist = leadDist;
        leadDist = h.distance;
      } else if (h.distance > secondDist) {
        secondDist = h.distance;
      }
    }
    this.currentLeaderDist = leadDist;
    this.currentSecondDist = secondDist;

    for (const h of this.horses) {
      if (h.finished) continue;
      let cover = 0;
      let blocked = false;

      for (const other of this.horses) {
        if (other.id === h.id || other.finished) continue;
        const dAhead = other.distance - h.distance;
        const laneDiff = Math.abs(other.lane - h.lane);

        cover = Math.max(cover, slipstream(dAhead, laneDiff));
        if (dAhead > 0.3 && dAhead < 3.0 && laneDiff < 0.68 && other.speedKmh <= h.speedKmh + 0.5) {
          blocked = true;
        }
      }

      const drafting = cover > 0.12;
      h.ride.cover = cover;
      const prevDraft = this.wasDraftingMap.get(h.id) ?? false;
      if (prevDraft && !drafting && !blocked) {
        // Pulled out of slipstream into clean air -> trigger 1.5s slingshot burst!
        const power = h.isPlayer ? slingPower(h.ride.shelter, this.driving) : 1;
        this.slingshotTimers.set(h.id, 1.5 * power);
        if (h.isPlayer && this.driving && h.ride.shelter >= SHELTERED_SEC && this.phase === 'racing') {
          this.slings += 1;
          this.events.rideEvents.push('sling');
        }
      }
      h.ride.shelter = drafting ? h.ride.shelter + dt : 0;
      this.wasDraftingMap.set(h.id, drafting);

      h.draftingActive = drafting;
      h.blockedAhead = blocked;
    }
  }

  private stepHorsePhysics(h: HorseSimState, dt: number) {
    const stats = h.effectiveStats;
    const traits = h.profile.traits;
    const jockey = h.jockey.specialty;
    const surface = this.config.surface;
    const weather = this.config.weather;

    const isWet =
      isRaining(weather) ||
      this.dynamicWeather.trackWetness > 0.22;
    const isHeavyRain = isPouring(weather) || this.config.trackCondition === 'agir';
    const wetness = Math.max(this.dynamicWeather.trackWetness, this.getTrackConditionWetnessFloor());

    // 1. Natural Speed (56-58 km/h Thoroughbred, ~53-55 km/h Arabian in TJK Live) + Surface & Distance capabilities
    const speedNorm = (stats.speed - 80) / 20; // ~0.15 to 0.9
    const breedCruiseOffset =
      this.config.mode === 'tjk_live' && h.profile.morphology.breed === 'arap' ? -2.9 : 0;
    let naturalSpeed = 56.2 + breedCruiseOffset + speedNorm * (this.config.online ? ONLINE_QUALITY_KMH : QUALITY_KMH);

    const surfaceMatch = h.profile.preferredSurfaces.includes(surface);
    naturalSpeed += surfaceMatch ? 0.35 : -0.35;

    const [minPrefDist, maxPrefDist] = h.profile.preferredDistances;
    const distOutGap =
      this.config.distanceMeters < minPrefDist
        ? minPrefDist - this.config.distanceMeters
        : this.config.distanceMeters > maxPrefDist
          ? this.config.distanceMeters - maxPrefDist
          : 0;
    if (distOutGap > 0) {
      naturalSpeed -= Math.min(1.1, distOutGap / 550);
    }

    naturalSpeed -= courseDragKmh(h.profile, surface, this.config.distanceMeters, weather);

    // 2. Tempo asked by the rider, plus the reward for a held rhythm
    // Breath a tired horse keeps to itself is also speed it does not give
    const given = h.isPlayer && !h.pace.stretch ? this.heldBack(h) : 1;
    const asked = (h.pace.effort - 50) * EFFORT_KMH;
    const rhythmBonus = (asked > 0 ? asked * given : asked) + (h.pace.revolution && !h.pace.stretch ? (h.isPlayer || !this.config.online ? 0.55 : 0.9) : 0) + liftKmh(h.ride, this.isFighting(h));

    // 3. Sprint Bonus + Slipstream Slingshot + Rhythm-Sprint Timing Synergy (scaled by horse sprint ability)
    let sprintBonus = 0;
    if (h.sprint.activeBoostRemaining > 0) {
      const sprintStatNorm = Math.max(-0.25, (stats.sprint - 55) / 45);
      const surgeProfile = Math.min(1, h.sprint.activeBoostRemaining / 0.35); // smooth ramp down at end
      const diminishing = h.sprint.chainCount <= 1 ? 1.0 : Math.pow(0.95, h.sprint.chainCount - 1);
      const blockedFactor = h.blockedAhead ? 0.42 : 1.0;
      const rhythmComboMult = !h.blockedAhead && h.pace.revolution ? 1.1 : 1.0;
      const baseSprintGain = (3.4 + sprintStatNorm * 2) * jockey.sprintEfficiency * rhythmComboMult * kickOf(h) * (h.pace.stretch ? 1 : 0.6);
      sprintBonus = given * baseSprintGain * surgeProfile * diminishing * blockedFactor * (h.isPlayer ? this.playerStrikePower : 1) * (h.ride.burnout ? 0.15 : 1);

      if (h.sprint.specialFinalActive) {
        sprintBonus += (1.0 + (traits.finalStretch / 100) * 0.45) * jockey.finalAttack;
      }
    }

    const slingshotTimer = this.slingshotTimers.get(h.id) ?? 0;
    const slingshotBonus = slingshotTimer > 0 && !h.blockedAhead ? 1.55 * Math.min(1, slingshotTimer / 0.4) : 0;

    // 4. Penalties (Fatigue, Surface/Weather, Contact, Turn)
    // Fatigue penalty rises smoothly once the tank is nearly empty
    let fatiguePenalty = 0;
    if (h.stamina < 16) {
      const fatFrac = 1 - h.stamina / 16;
      const retention = 0.85 + (traits.speedRetention / 100) * 0.25;
      fatiguePenalty = (Math.pow(fatFrac, 1.3) * 7) / retention;
    }

    // Surface & Dynamic Weather / TrackCondition penalty
    let surfacePenalty = 0;
    if (surface === 'dirt') surfacePenalty += 0.45;
    if (surface === 'synthetic') surfacePenalty += 0.15;
    if (wetness > 0.08) {
      const wetResist = stats.wetTrack / 100;
      const baseWet = isHeavyRain ? 2.45 : wetness * 1.65;
      const rawWetPenalty = baseWet * (1.38 - wetResist * 0.88);
      surfacePenalty += Math.max(0.05, rawWetPenalty);
    }

    // Contact penalty
    let contactPenalty = 0;
    if (h.contactPenaltyTimer > 0) {
      h.contactPenaltyTimer = Math.max(0, h.contactPenaltyTimer - dt);
      contactPenalty = 1.2 * (h.contactPenaltyTimer / 0.65);
    }
    contactPenalty += this.shoveDrag(h, dt);

    // Turn penalty (sharp cornering slows on tight-turn hippodromes if cornering stat is low)
    const sample = this.track.sampleHorsePosition(h.distance, h.lane);
    h.curvature = sample.curvature;
    let turnPenalty = 0;
    if (sample.curvature > 0) {
      const cornerNorm = (stats.cornering / 100) * jockey.cornerControl;
      const tightTurnScale = tightTurns(this.config.hippodrome) ? 1.35 : 1.0;
      turnPenalty = Math.max(0.1, (1.18 - cornerNorm) * 2.2 * tightTurnScale) + this.overpace(h) * 0.9;
    }

    // Harmony subtle efficiency effect (never cripples, rewards mastery)
    const harmonyFactor = 0.985 + (h.harmony / 100) * 0.03;

    // Final stretch competitiveness + Tight-Pack / Late-Closer Thriller Engine
    const remaining = this.config.distanceMeters - h.distance;
    const progressFrac = h.distance / Math.max(100, this.config.distanceMeters);
    const leadGap = Math.max(0, this.currentLeaderDist - this.currentSecondDist);

    // Aerodynamic solo-leader wind drag mid-race prevents effortless runaway gaps
    const soloLeadDrag =
      h.distance >= this.currentLeaderDist - 0.05 &&
      leadGap > 1.8 &&
      h.id !== this.story.runaway &&
      !h.draftingActive &&
      progressFrac > 0.10 &&
      progressFrac < 0.78
        ? Math.min(1.15, (leadGap - 1.8) * 0.24)
        : 0;

    const stretchBonus =
      remaining < 350 && h.stamina > 18
        ? ((traits.finalStretch - 85) / 100) * 1.4 * jockey.finalAttack
        : 0;

    const trustBonus = h.isPlayer && h.pace.stretch && h.stamina > 4 ? TRUST_KMH * h.ride.trust : 0;
    const signatureBonus = this.updateSignature(h, dt);

    const rawTarget =
      (naturalSpeed +
        signatureBonus +
        trustBonus +
        surgeOf(h.ride) +
        this.dayGain(h) +
        (legTypeOf(h).gift ?? 0) +
        (h.isPlayer ? 0 : this.fieldKmh) +
        this.partGain(h) +
        this.rivalry(h, dt) +
        this.cohesion(h) +
        rhythmBonus +
        sprintBonus +
        slingshotBonus +
        stretchBonus -
        soloLeadDrag -
        fatiguePenalty -
        surfacePenalty -
        contactPenalty -
        rideDrag(h.ride) -
        (this.slipping.has(h.id) ? SLIP_KMH : 0) -
        turnPenalty) *
      harmonyFactor;

    h.targetSpeedKmh = Math.max(36, Math.min(TOP_KMH, rawTarget));

    // Half a ton of horse gathers speed over several strides, and loses it the same way.
    const accelNorm = stats.acceleration / 100;
    const comboAccelBoost = h.sprint.activeBoostRemaining > 0 && h.rhythm.bonusRemaining > 0.4 ? 1.15 : 1.0;
    const accelRate =
      h.targetSpeedKmh > h.speedKmh
        ? (h.sprint.activeBoostRemaining > 0 ? 3.4 : 1.5) * (0.80 + accelNorm * 0.42) * comboAccelBoost
        : 1.7;

    const prevSpeedMs = h.speedMs;
    // Muscle power is finite: thrust fades with speed, so nobody teleports to racing pace.
    const wanted = (h.targetSpeedKmh - h.speedKmh) * Math.min(1, dt * accelRate);
    const kick = this.raceTimeSec < 4.5 ? (this.launchKick.get(h.id) ?? 1) : 1;
    const thrust = 7.4 * kick * (0.9 + accelNorm * 0.14) * Math.max(0.1, 1 - h.speedMs / 22.5);
    const thrustKmh = thrust * (h.sprint.activeBoostRemaining > 0 ? 1.9 : 1) * 3.6 * dt;
    h.speedKmh += Math.min(wanted, thrustKmh);
    h.speedKmh = Math.min(TOP_KMH, Math.max(0, h.speedKmh));
    h.speedMs = h.speedKmh / 3.6;
    h.accelerationMs2 = (h.speedMs - prevSpeedMs) / dt;
    if (h.speedKmh > h.maxSpeedReachedKmh) {
      h.maxSpeedReachedKmh = h.speedKmh;
    }

    // 5. Harmony Update (Ideal Rank Position + Clean Ride)
    const [idealMin, idealMax] = h.isPlayer ? placesOf(h.ride.plan, this.horses.length) : h.profile.idealRankRange;
    if (h.rank >= idealMin && h.rank <= idealMax) {
      h.harmony = Math.min(100, h.harmony + dt * 1.8 * jockey.horseHarmony);
    } else {
      const distOut = h.rank < idealMin ? idealMin - h.rank : h.rank - idealMax;
      h.harmony = Math.max(20, h.harmony - dt * 0.45 * distOut);
    }
    h.harmonySum += h.harmony;
    h.harmonySamples += 1;

    // 6. Stamina: a steady cruise empties most of the tank by the home straight; tempo, cover and the rail save it.
    const misfit = distanceMisfit(h.profile.preferredDistances, this.config.distanceMeters);
    const cruiseSec = Math.max(300, this.config.distanceMeters - this.stretchMeters) / 15.7;
    const baseDrain = h.pace.stretch ? STRETCH_DRAIN : CRUISE_BUDGET / cruiseSec;
    let surfaceFactor = surface === 'dirt' ? 1.03 : surface === 'synthetic' ? 0.98 : 1.0;
    surfaceFactor *= surfaceMatch ? 0.98 : 1.07;
    surfaceFactor *= misfit > 0 ? 1 + Math.min(0.6, misfit / 1100) : 1 + Math.min(0.3, -misfit / 1800);
    if (wetness > 0.08) surfaceFactor *= 1 + wetness * (0.16 - (stats.wetTrack / 100) * 0.14);
    // Dynamic Sun Glare & Mist conditioning effects
    const glareExposure = !h.draftingActive ? this.dynamicWeather.sunGlareIntensity * 0.04 : 0;
    const mistHumidity = this.dynamicWeather.mistDensity * 0.025;
    surfaceFactor *= 1 + glareExposure + mistHumidity;

    h.onRail = sample.curvature > 0 && h.lane < 1.4;
    const energyDrain =
      baseDrain *
      surfaceFactor *
      effortCost(h.pace) *
      Math.max(0.6, 1.42 - (stats.stamina / 100) * 0.48) *
      jockey.energyManagement *
      (1.07 - (h.harmony / 100) * 0.12) *
      this.town.drain *
      (1 - h.ride.cover * 0.3 * this.town.shelter) *
      (1 + Math.abs(h.ride.tactic) * 0.32) *
      (h.isPlayer && !h.pace.stretch ? 1 - h.ride.trust * TRUST_BREATH : 1) *
      (h.onRail ? 0.84 : 1) *
      (h.isPlayer ? this.heldBack(h) : 1);

    h.stamina = Math.max(0, Math.min(100, h.stamina + (breathBack(h.ride, h.pace.stretch) - energyDrain * (1 - h.ride.rein * 0.4)) * dt));

    // 7. Advance Distance along Centerline (accounting for shorter inner lane radius on turns!)
    const curvatureRatio = this.groundWon(h);
    h.distance += h.speedMs * curvatureRatio * dt;
  }

  private resolveCollisions(dt: number) {
    const minDistLong = 2.65; // physical horse nose-to-tail buffer (meters)
    const minDistLane = 0.80; // physical shoulder-to-shoulder lane width buffer
    const maxLane = this.track.config.laneCount - 1;
    const hitThisStep = new Set<string>();

    // Multi-pass solid separation guarantees horses NEVER pass through one another
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < this.horses.length; i++) {
        const a = this.horses[i];
        if (a.finished) continue;
        for (let j = i + 1; j < this.horses.length; j++) {
          const b = this.horses[j];
          if (b.finished) continue;

          const dLong = a.distance - b.distance;
          const dLane = a.lane - b.lane;
          const absLong = Math.abs(dLong);
          const absLane = Math.abs(dLane);

          if (absLong < minDistLong && absLane < minDistLane) {
            const penLong = (minDistLong - absLong) / minDistLong;
            const penLane = (minDistLane - absLane) / minDistLane;

            if (penLane <= penLong * 1.15) {
              // Lateral separation (shoulder-to-shoulder / lane-change guard)
              const overlapLane = minDistLane - absLane;
              const pushDir = dLane >= 0 ? 1 : -1;
              // Whoever leans in gives less ground than the horse that is leaned on
              const aLeans = Math.max(0, -(this.leaning.get(a.id) ?? 0) * pushDir);
              const bLeans = Math.max(0, (this.leaning.get(b.id) ?? 0) * pushDir);
              const edge = Math.max(-1, Math.min(1, bLeans - aLeans));
              if (pass === 0 && Math.abs(edge) > 0.25 && this.phase === 'racing') {
                if (edge < 0) this.shove(a, b, -edge, dt);
                else this.shove(b, a, edge, dt);
              }
              const halfPush = overlapLane * 0.54;

              const prevA = a.lane;
              const prevB = b.lane;
              a.lane = Math.max(0, Math.min(maxLane, a.lane + pushDir * halfPush * (1 + edge * 0.9)));
              b.lane = Math.max(0, Math.min(maxLane, b.lane - pushDir * halfPush * (1 - edge * 0.9)));

              // If one horse is pinned against rail, transfer remainder to free horse
              const movedA = Math.abs(a.lane - prevA);
              const movedB = Math.abs(b.lane - prevB);
              const remainingSep = overlapLane - (movedA + movedB);
              if (remainingSep > 0.001) {
                if (movedA < halfPush * 0.5 * (1 + edge * 0.9)) {
                  b.lane = Math.max(0, Math.min(maxLane, b.lane - pushDir * remainingSep));
                } else if (movedB < halfPush * 0.5 * (1 - edge * 0.9)) {
                  a.lane = Math.max(0, Math.min(maxLane, a.lane + pushDir * remainingSep));
                }
              }

              // Damp converging lateral velocity so neither horse slices across
              if (a.lateralVelocity * pushDir < 0) a.lateralVelocity *= edge < -0.25 ? 0.93 : 0.22;
              if (b.lateralVelocity * pushDir > 0) b.lateralVelocity *= edge > 0.25 ? 0.93 : 0.22;
            } else {
              // Longitudinal separation (trailing horse blocked by horse directly ahead)
              const overlapLong = minDistLong - absLong;
              if (dLong >= 0) {
                b.distance = Math.min(b.distance, a.distance - minDistLong + overlapLong * 0.12);
                if (b.speedKmh > a.speedKmh) {
                  b.speedKmh = Math.max(32, a.speedKmh - 0.35);
                  b.speedMs = b.speedKmh / 3.6;
                }
              } else {
                a.distance = Math.min(a.distance, b.distance - minDistLong + overlapLong * 0.12);
                if (a.speedKmh > b.speedKmh) {
                  a.speedKmh = Math.max(32, b.speedKmh - 0.35);
                  a.speedMs = a.speedKmh / 3.6;
                }
              }
            }

            if (pass === 0) {
              // Track left/right screen edge contact indicator for player
              if (a.isPlayer || b.isPlayer) {
                const playerH = a.isPlayer ? a : b;
                const otherH = a.isPlayer ? b : a;
                const relLane = otherH.lane - playerH.lane;
                const hitSide: 'left' | 'right' | 'both' =
                  Math.abs(relLane) < 0.26 ? 'both' : relLane < 0 ? 'left' : 'right';

                if (
                  this.playerContactFlashTimer > 0.12 &&
                  this.playerContactSide &&
                  this.playerContactSide !== hitSide
                ) {
                  this.playerContactSide = 'both';
                } else {
                  this.playerContactSide = hitSide;
                }
                this.playerContactFlashTimer = 0.58;
              }

              const pairKey = i < j ? `${i}:${j}` : `${j}:${i}`;
              if (!hitThisStep.has(pairKey)) {
                hitThisStep.add(pairKey);
                const applyHit = (horse: HorseSimState) => {
                  if (horse.contactPenaltyTimer <= 0.1) {
                    horse.contactCount += 1;
                    const avoid = horse.jockey.specialty.contactAvoidance;
                    horse.contactPenaltyTimer = 0.58 / avoid;
                    horse.stamina = Math.max(0, horse.stamina - 0.12 / avoid);
                    horse.harmony = Math.max(15, horse.harmony - 0.8 / avoid);
                    if (horse.isPlayer) {
                      this.events.playerContactSeq += 1;
                    }
                  }
                };
                applyHit(a);
                applyHit(b);
              }
            }
          }
        }
      }
    }
  }

  public getPlayerContactEdge(): { side: 'left' | 'right' | 'both' | null; intensity: number } {
    if (this.playerContactFlashTimer <= 0 || !this.playerContactSide) {
      return { side: null, intensity: 0 };
    }
    return {
      side: this.playerContactSide,
      intensity: Math.min(1, this.playerContactFlashTimer / 0.52),
    };
  }

  private updateSpatialTransform(h: HorseSimState, dt: number) {
    const sample = this.track.sampleHorsePosition(h.distance, h.lane);
    h.worldX = sample.x;
    h.worldY = sample.y;
    h.worldZ = sample.z;
    const slip = Math.atan2(h.lateralVelocity * this.track.laneWidth, Math.max(7, h.speedMs));
    const prevYaw = this.yawOffset.get(h.id) ?? 0;
    const yaw = prevYaw + (slip - prevYaw) * Math.min(1, dt * 7);
    this.yawOffset.set(h.id, yaw);
    h.headingRad = sample.headingRad + yaw;
    h.curvature = sample.curvature;

    // Advance stride phase proportional to speed & stride frequency bias (~2.1 to 2.75 strides/sec)
    const canter = (1.1 + (h.speedKmh / 65) * 1.6) * h.profile.morphology.strideFrequencyBias;
    // Pulled up to a walk after the post, the feet keep to the ground they cover
    const freq = h.finished && h.speedKmh < 12 ? h.speedMs / WALK_STRIDE_METERS : canter;
    const prevPhase = h.stridePhase;
    const nextPhase = (prevPhase + freq * dt) % 1;
    h.stridePhase = nextPhase;
    h.ride.beat = (h.ride.beat + (freq * dt) / 2) % 1;
    h.ride.beatSec = 2 / freq;

    // Asymmetric 4-beat gallop footfalls (ta-ka-ta-TAK ... suspension gap)
    if (h.speedKmh > 12) {
      const footFalls = [0.02, 0.16, 0.34, 0.50];
      let beatIdx = -1;
      for (let i = 0; i < footFalls.length; i++) {
        const f = footFalls[i];
        const crossed =
          nextPhase >= prevPhase ? prevPhase < f && nextPhase >= f : prevPhase < f || nextPhase >= f;
        if (crossed) {
          beatIdx = i;
          break;
        }
      }
      if (beatIdx >= 0) {
        const player = this.getPlayerHorse();
        const dx = h.worldX - player.worldX;
        const dz = h.worldZ - player.worldZ;
        const dist = Math.hypot(dx, dz);
        if (dist < 42) {
          const remaining = Math.max(0, this.config.distanceMeters - player.distance);
          const stretchPower = remaining <= 420 ? 1.0 + (1 - remaining / 420) * 0.45 : 0.72;
          const sprintBoost = h.sprint.activeBoostRemaining > 0 ? 1.22 : 1.0;
          const accent = beatIdx === 3 ? 1.18 : beatIdx === 0 ? 0.92 : 0.85;
          const prox = h.isPlayer ? 1.0 : Math.max(0.10, 1 - dist / 42) * 0.62;
          const gain = prox * stretchPower * sprintBoost * accent;

          const rightX = -Math.sin(player.headingRad);
          const rightZ = Math.cos(player.headingRad);
          const pan = h.isPlayer ? 0 : Math.max(-0.95, Math.min(0.95, (dx * rightX + dz * rightZ) / (this.config.hippodrome.clockwise ? -14 : 14)));
          const isWet =
            isRaining(this.config.weather) ||
            this.dynamicWeather.trackWetness > 0.25;
          this.events.hoofEvents.push({
            horseId: h.id,
            surface: this.config.surface,
            isWet,
            pan,
            gain,
            speedKmh: h.speedKmh,
            inFinalStretch: remaining <= 420,
            isSprinting: h.sprint.activeBoostRemaining > 0,
            beatIdx,
          });
        }
      }
    }
  }

  private updateAnimationState(h: HorseSimState, dt: number) {
    const remaining = this.config.distanceMeters - h.distance;
    let state: HorseAnimState = 'cruise';
    let targetLean = 0.58;

    if (this.raceTimeSec < 1.1) {
      state = 'gate_break';
      targetLean = 0.72;
    } else if (this.raceTimeSec < 3.2) {
      state = 'accelerate';
      targetLean = 0.68;
    } else if (h.sprint.activeBoostRemaining > 0) {
      state = remaining < 180 ? 'finish_drive' : 'sprint';
      targetLean = 0.96;
    } else if (h.stamina < 16 || h.ride.burnout) {
      state = 'fatigued';
      targetLean = 0.42;
    } else if (Math.abs(h.lateralVelocity) > 0.75) {
      state = 'lane_shift';
      targetLean = 0.62;
    } else if (h.curvature > 0) {
      state = 'corner';
      targetLean = 0.66;
    } else if (h.rhythm.bonusRemaining > 2.0 && h.rhythm.lastQuality === 'perfect') {
      state = 'rhythm';
      targetLean = 0.75;
    } else if (remaining < 160 && h.rank <= 3) {
      state = 'finish_drive';
      targetLean = 0.88;
    } else {
      state = 'cruise';
      targetLean = 0.55;
    }

    h.animState = state;
    h.jockeyLean += (targetLean - h.jockeyLean) * Math.min(1, dt * 6);
  }

  private checkFinishCrossing(h: HorseSimState, dt: number) {
    const noseDist = h.distance + NOSE_OFFSET_METERS;
    if (noseDist >= this.config.distanceMeters && !h.finished) {
      // Sub-frame interpolation independent of render FPS!
      const prevNoseDist = noseDist - h.speedMs * this.groundWon(h) * dt;
      const denom = Math.max(0.0001, noseDist - prevNoseDist);
      const frac = Math.max(0, Math.min(1, (this.config.distanceMeters - prevNoseDist) / denom));
      const exactTime = this.raceTimeSec - dt + frac * dt;

      h.finished = true;
      h.noseCrossTimeSec = exactTime;
      h.finishTimeSec = exactTime;
      this.config.online?.crossed(h.index, exactTime);
      h.jockeyCelebrate = 0;
    }
  }

  private updateRankings() {
    // The phone a horse is ridden on measures its time; ours was only an estimate
    for (const h of this.horses) {
      const told = h.finished ? this.config.online?.homeTime(h.index) : undefined;
      if (told !== undefined) h.noseCrossTimeSec = h.finishTimeSec = told;
    }
    const sorted = [...this.horses].sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.noseCrossTimeSec ?? 9999) - (b.noseCrossTimeSec ?? 9999);
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.distance - a.distance;
    });
    sorted.forEach((h, i) => {
      const nextRank = i + 1;
      const prevRank = this.lastRankByHorse.get(h.id);
      if (
        prevRank !== undefined &&
        nextRank !== prevRank &&
        this.phase === 'racing' &&
        this.raceTimeSec > 2.2
      ) {
        const lastEmit = this.lastRankEventByHorse.get(h.id) ?? -10;
        const important =
          h.isPlayer ||
          nextRank === 1 ||
          (nextRank <= 6 && nextRank < prevRank);
        if (important && this.raceTimeSec - lastEmit > 1.55) {
          this.lastRankEventByHorse.set(h.id, this.raceTimeSec);
          const counterpart =
            nextRank < prevRank
              ? sorted[i + 1]
              : sorted[Math.max(0, i - 1)];
          const gapMeters = counterpart
            ? Math.round(Math.abs(h.distance - counterpart.distance) * 10) / 10
            : 0;
          this.events.rankChanges.push({
            horseId: h.id,
            horseName: h.profile.name,
            jockeyName: h.jockey.name,
            isPlayer: h.isPlayer,
            lane: h.lane,
            fromRank: prevRank,
            toRank: nextRank,
            overtakenName: counterpart && counterpart.id !== h.id ? counterpart.profile.name : undefined,
            gapMeters,
            remainingMeters: Math.max(0, Math.round(this.config.distanceMeters - h.distance)),
          });
        }
      }
      this.lastRankByHorse.set(h.id, nextRank);
      h.rank = nextRank;
    });

    const leader = sorted[0];
    const second = sorted[1] ?? sorted[0];
    const leaderRemaining = this.config.distanceMeters - leader.distance;
    const gap12 = Math.max(0, leader.distance - second.distance);

    const player = this.getPlayerHorse();

    // Instantaneous shoulder-to-shoulder & gap-closing duel triggers in Top-4 or around player
    if (
      this.phase === 'racing' &&
      this.raceTimeSec > 3.2 &&
      leaderRemaining > 95 &&
      this.raceTimeSec - this.lastDuelShiftTime > 4.2
    ) {
      let duelPair: { a: HorseSimState; b: HorseSimState; gap: number; kind: 'shoulder_duel' | 'gap_closing' } | null = null;
      const topWatch = sorted.slice(0, Math.min(4, sorted.length));
      for (let idx = 0; idx < topWatch.length - 1; idx++) {
        const a = topWatch[idx];
        const b = topWatch[idx + 1];
        const dDist = Math.abs(a.distance - b.distance);
        const dLane = Math.abs(a.lane - b.lane);
        if (dDist < 0.72 && dLane < 2.3) {
          duelPair = { a, b, gap: dDist, kind: 'shoulder_duel' };
          break;
        }
        if (
          dDist < 1.75 &&
          b.speedKmh > a.speedKmh + 1.15 &&
          this.config.distanceMeters - a.distance < 800
        ) {
          duelPair = { a, b, gap: dDist, kind: 'gap_closing' };
          break;
        }
      }

      if (!duelPair && player.rank > 1 && player.rank <= 6) {
        const ahead = sorted[player.rank - 2];
        if (ahead) {
          const dDist = Math.abs(ahead.distance - player.distance);
          if (dDist < 1.35 && player.speedKmh > ahead.speedKmh + 0.9) {
            duelPair = { a: ahead, b: player, gap: dDist, kind: 'gap_closing' };
          }
        }
      }

      if (duelPair) {
        const pairKey = [duelPair.a.id, duelPair.b.id].sort().join(':');
        if (pairKey !== this.lastDuelPairKey || this.raceTimeSec - this.lastDuelShiftTime > 7.5) {
          this.lastDuelPairKey = pairKey;
          this.lastDuelShiftTime = this.raceTimeSec;
          this.duelShiftSeq += 1;
          this.events.duelShiftEvents.push({
            seq: this.duelShiftSeq,
            kind: duelPair.kind,
            leaderName: duelPair.a.profile.name,
            challengerName: duelPair.b.profile.name,
            gapMeters: Math.round(duelPair.gap * 100) / 100,
            remainingMeters: Math.max(0, Math.round(this.config.distanceMeters - duelPair.a.distance)),
            involvesPlayer: duelPair.a.isPlayer || duelPair.b.isPlayer,
          });
        }
      }
    }

    // High-Precision Dramatic Photo-Finish & Head-to-Head Tracking System
    if (this.phase === 'racing') {
      const third = sorted[2];
      const gapSec = Math.round((gap12 / Math.max(12, second.speedMs)) * 1000) / 1000;
      const headToHeadCount = sorted.filter(
        (h) => !h.finished && leader.distance - h.distance <= 2.65
      ).length;
      const involvesPlayer =
        leader.isPlayer ||
        second.isPlayer ||
        (Boolean(third?.isPlayer) && leader.distance - (third?.distance ?? 0) <= 2.65);

      const emitDramatic = (
        stage: 'stretch_tension' | 'photo_approach' | 'wire_climax' | 'nose_swap'
      ) => {
        this.dramaticPhotoSeq += 1;
        this.events.dramaticPhotoEvents.push({
          seq: this.dramaticPhotoSeq,
          stage,
          leaderName: leader.profile.name,
          challengerName: second.profile.name,
          thirdName: third && leader.distance - third.distance <= 2.65 ? third.profile.name : undefined,
          headToHeadCount,
          gapMeters: Math.round(gap12 * 100) / 100,
          gapSec,
          remainingMeters: Math.max(0, Math.round(leaderRemaining)),
          involvesPlayer,
        });
      };

      if (
        leaderRemaining <= 135 &&
        leaderRemaining > 12 &&
        this.lastDramaticLeaderId &&
        leader.id !== this.lastDramaticLeaderId &&
        gap12 <= 2.25 &&
        this.raceTimeSec - this.lastNoseSwapTime > 2.4
      ) {
        this.lastNoseSwapTime = this.raceTimeSec;
        emitDramatic('nose_swap');
      }
      this.lastDramaticLeaderId = leader.id;

      if (
        leaderRemaining <= 230 &&
        leaderRemaining > 120 &&
        (this.dramaticPhotoStageMask & 1) === 0 &&
        (gap12 <= 3.1 || (player.rank <= 3 && Math.abs(leader.distance - player.distance) <= 3.1))
      ) {
        this.dramaticPhotoStageMask |= 1;
        emitDramatic('stretch_tension');
      } else if (
        leaderRemaining <= 120 &&
        leaderRemaining > 38 &&
        (this.dramaticPhotoStageMask & 2) === 0 &&
        (gap12 <= 2.45 || (player.rank <= 3 && Math.abs(leader.distance - player.distance) <= 2.45))
      ) {
        this.dramaticPhotoStageMask |= 2;
        emitDramatic('photo_approach');
      } else if (
        leaderRemaining <= 38 &&
        leaderRemaining > 2.5 &&
        (this.dramaticPhotoStageMask & 4) === 0 &&
        gap12 <= 1.95
      ) {
        this.dramaticPhotoStageMask |= 4;
        emitDramatic('wire_climax');
      }
    }

    if (
      this.phase === 'racing' &&
      !this.photoFinishAlertSent &&
      leaderRemaining <= 132 &&
      leaderRemaining > 14 &&
      (gap12 <= 3.6 || (player.rank <= 3 && Math.abs(leader.distance - player.distance) <= 3.6))
    ) {
      this.photoFinishAlertSent = true;
      this.events.photoFinishProximity = {
        seq: this.events.photoFinishProximity.seq + 1,
        leaderName: leader.profile.name,
        secondName: second.profile.name,
        playerName: player.profile.name,
        playerRank: player.rank,
        playerInvolved: leader.isPlayer || second.isPlayer,
        gapMeters: Math.round(gap12 * 100) / 100,
        remainingMeters: Math.round(leaderRemaining),
      };
    }

    if (!this.startOrderCaptured && this.raceTimeSec > 1.5) {
      this.startOrderCaptured = true;
    }
    const remaining = this.config.distanceMeters - player.distance;
    if (remaining <= 400 && this.rankAtLast400 === null) {
      this.rankAtLast400 = player.rank;
      this.prevPlayerRank = player.rank;
    }
    if (this.emptyAt === null && !player.finished && player.stamina < 6 && remaining > 40) this.emptyAt = remaining;
    if (this.rankAtLast400 !== null && remaining <= 400 && player.rank < this.prevPlayerRank) {
      this.passedInLast400 += this.prevPlayerRank - player.rank;
      this.prevPlayerRank = player.rank;
    }
  }

  private finalizeRemainingRunners() {
    // Instantly finish any remaining AI runners cleanly using their remaining distance & current/sustainable pace
    // (Run headless simulation steps up to 15s max so exact nose-crossing order is 100% physically accurate!)
    const dummyInput: PlayerInputState = {
      steer: 0,
      rhythmJustPressed: false,
      sprintJustPressed: false,
      easePaceHeld: false,
      lookYaw: 0,
    };
    let guard = 0;
    while (this.horses.some((h) => !h.finished) && guard < 900) {
      guard++;
      this.raceTimeSec += FIXED_DT;
      for (const h of this.horses) {
        if (h.finished) continue;
        this.processOpponentAI(h, FIXED_DT);
        this.updateRhythmAndSprint(h, FIXED_DT);
      }
      this.evaluatePackRelations(1 / 60);
      for (const h of this.horses) {
        if (h.finished) continue;
        this.stepHorsePhysics(h, FIXED_DT);
        this.updateSpatialTransform(h, FIXED_DT);
        this.checkFinishCrossing(h, FIXED_DT);
      }
      void dummyInput;
    }
    // Fallback if any horse still hasn't crossed after 15s
    for (const h of this.horses) {
      if (!h.finished) {
        const rem = Math.max(0.1, this.config.distanceMeters - (h.distance + NOSE_OFFSET_METERS));
        h.finished = true;
        h.noseCrossTimeSec = this.raceTimeSec + rem / Math.max(10, h.speedMs);
        h.finishTimeSec = h.noseCrossTimeSec;
        this.config.online?.crossed(h.index, h.noseCrossTimeSec);
      }
    }
    this.updateRankings();
  }

  private updateDynamicWeather(dt: number) {
    const leaderDist = this.horses.reduce((m, h) => Math.max(m, h.distance), 0);
    const raceFrac = Math.max(0, Math.min(1, leaderDist / Math.max(100, this.config.distanceMeters)));

    const base = this.createInitialWeatherState(this.config.weather);
    let targetDrizzle = base.drizzleIntensity;
    let targetGlare = base.sunGlareIntensity;
    let targetMist = base.mistDensity;
    let currentEvent: DynamicWeatherEventType | null = null;
    let currentLabel: string | null = null;

    for (const seg of this.weatherSchedule) {
      if (raceFrac >= seg.startFrac && raceFrac <= seg.endFrac) {
        const span = Math.max(0.05, seg.endFrac - seg.startFrac);
        const u = (raceFrac - seg.startFrac) / span;
        const envelope = Math.sin(u * Math.PI); // smooth rise and fade
        const val = seg.peak * (0.35 + 0.65 * envelope);

        if (seg.type === 'drizzle') targetDrizzle = Math.max(targetDrizzle, val);
        if (seg.type === 'sun_glare') targetGlare = Math.max(targetGlare, val);
        if (seg.type === 'mist') targetMist = Math.max(targetMist, val);

        currentEvent = seg.type;
        currentLabel = seg.label;

        if (!seg.announced && u > 0.14) {
          seg.announced = true;
          this.events.weatherEvent = {
            type: seg.type,
            label: seg.label,
            seq: this.events.weatherEvent.seq + 1,
          };
        }
      }
    }

    const lerpRate = Math.min(1, dt * 1.2);
    this.dynamicWeather.drizzleIntensity += (targetDrizzle - this.dynamicWeather.drizzleIntensity) * lerpRate;
    this.dynamicWeather.sunGlareIntensity += (targetGlare - this.dynamicWeather.sunGlareIntensity) * lerpRate;
    this.dynamicWeather.mistDensity += (targetMist - this.dynamicWeather.mistDensity) * lerpRate;

    // Drizzle accumulates dampness on track surface; glare gently dries light dampness above condition floor
    const condFloor = this.getTrackConditionWetnessFloor();
    if (this.dynamicWeather.drizzleIntensity > 0.15) {
      this.dynamicWeather.trackWetness = Math.min(
        1,
        Math.max(condFloor, this.dynamicWeather.trackWetness + this.dynamicWeather.drizzleIntensity * dt * 0.045)
      );
    } else if (this.dynamicWeather.sunGlareIntensity > 0.35 && base.trackWetness < 0.2) {
      this.dynamicWeather.trackWetness = Math.max(condFloor, this.dynamicWeather.trackWetness - dt * 0.015);
    }

    this.dynamicWeather.activeEvent = currentEvent ?? base.activeEvent;
    this.dynamicWeather.eventLabel = currentLabel ?? base.eventLabel;
  }

  private replayTick = 0;

  /** The whole race at half the simulation rate; the replay draws the positions in between. */
  private recordReplayFrame() {
    if (this.replayTick++ % Math.round(1 / FIXED_DT / REPLAY_HZ) !== 0) return;
    const leaderDist = this.horses.reduce((m, h) => Math.max(m, h.distance), 0);
    this.replayFrames.push({
      raceTimeSec: this.raceTimeSec,
      leaderRemainingMeters: Math.max(0, this.config.distanceMeters - leaderDist),
      horses: this.horses.map((h) => ({
        id: h.id,
        worldX: h.worldX,
        worldY: h.worldY,
        worldZ: h.worldZ,
        headingRad: h.headingRad,
        speedKmh: h.speedKmh,
        stridePhase: h.stridePhase,
        animState: h.animState,
        jockeyLean: h.jockeyLean,
        isSprinting: h.sprint.activeBoostRemaining > 0,
        whipSide: h.whipSide ?? 'right',
        whipTriggerCount: h.whipTriggerCount ?? 0,
        isCheckingRein: h.isCheckingRein,
        stamina: h.stamina,
        accelerationMs2: h.accelerationMs2,
        rank: h.rank,
        curvature: h.curvature,
        distance: h.distance,
        lane: h.lane,
        celebrate: h.jockeyCelebrate,
      })),
    });
    if (this.replayFrames.length > REPLAY_BUFFER_SEC * REPLAY_HZ) this.replayFrames.shift();
  }

  private recordTelemetryAndReplay(includeTelemetry = true) {
    this.recordReplayFrame();

    // Telemetry sample every 0.5s
    if (includeTelemetry && this.raceTimeSec - this.lastTelemetrySampleTime >= 0.5) {
      this.lastTelemetrySampleTime = this.raceTimeSec;
      const p = this.getPlayerHorse();
      this.telemetry.push({
        timeSec: Math.round(this.raceTimeSec * 10) / 10,
        speedKmh: Math.round(p.speedKmh * 10) / 10,
        stamina: Math.round(p.stamina * 10) / 10,
        rank: p.rank,
        harmony: Math.round(p.harmony),
        sprintUsed: p.sprint.activeBoostRemaining > 0.8,
        rhythmHit: this.raceTimeSec - p.rhythm.lastTriggerTime < 0.6 ? p.rhythm.lastQuality : 'none',
      });
    }
  }

  /** In plain words what the winner had over the player, strongest reason first. Empty for a win. */
  private whyBeaten(me: HorseSimState, winner: HorseSimState): string[] {
    if (me === winner) return [];
    const why: string[] = [];
    const mine = shownRating(me);
    const theirs = shownRating(winner);
    if (theirs > mine) why.push(`${winner.profile.name} bugün senin atından güçlüydü: yarış puanı ${theirs}, seninki ${mine}.`);
    if (this.emptyAt !== null) why.push(`Atının nefesi finişe ${Math.max(10, Math.round(this.emptyAt / 10) * 10)} m kala bitti. Daha uzun süre Rahat git, Bastır'a daha geç bas.`);
    else if (me.stamina > 12) why.push(`Nefesinin %${Math.round(me.stamina)} kadarı kullanılmadan kaldı. Bastır'a daha erken basabilirdin.`);
    if (distanceMisfit(me.profile.preferredDistances, this.config.distanceMeters) !== 0) why.push('Bu mesafe senin atına göre değil.');
    if (!me.profile.preferredSurfaces.includes(this.config.surface)) why.push('Atın bu zemini sevmiyor.');
    if (this.playerBoxedSec >= 2) why.push(`Önün ${Math.round(this.playerBoxedSec)} saniye kapalı kaldı. Sıkışınca yana açıl.`);
    if (winner.day?.surprise) why.push(`${winner.profile.name} bugün beklenmedik derecede formdaydı.`);
    if (!why.length) why.push(`${winner.profile.name} ile güçleriniz denkti; küçük farkı sürüş belirledi.`);
    return why.slice(0, 3);
  }

  public getPlayerHorse(): HorseSimState {
    return this.horses.find((h) => h.isPlayer) ?? this.horses[0];
  }

  public getPlayerSlingshotRemaining(): number {
    const p = this.getPlayerHorse();
    return this.slingshotTimers.get(p.id) ?? 0;
  }

  public getPlayerDrivingStatus(): {
    whipSide: 'left' | 'right';
    sameSideWhipWarn: boolean;
    tiredDriftDir: number;
  } {
    const p = this.getPlayerHorse();
    return {
      whipSide: p.whipSide ?? 'right',
      sameSideWhipWarn: this.playerSameSideWarnTimer > 0,
      tiredDriftDir: p.stamina < 24 ? (p.tiredDriftDir ?? 0) : 0,
    };
  }

  public getLeader(): HorseSimState {
    return this.horses.reduce((best, cur) => (cur.rank < best.rank ? cur : best), this.horses[0]);
  }

  public getRunnerUp(): HorseSimState {
    const sorted = [...this.horses].sort((a, b) => a.rank - b.rank);
    return sorted[1] ?? sorted[0];
  }

  public getLast10SecReplayData(equippedGear?: EquippedHorseGear): SavedRaceReplay | null {
    if (this.replayFrames.length < 4) return null;
    const latestTime = this.replayFrames[this.replayFrames.length - 1].raceTimeSec;
    const cutoffTime = Math.max(0, latestTime - 10.2);
    const windowFrames = this.replayFrames.filter((f) => f.raceTimeSec >= cutoffTime);
    const srcFrames = windowFrames.length >= 4 ? windowFrames : this.replayFrames;

    const frames = [...srcFrames];
    const firstTime = frames[0]?.raceTimeSec ?? 0;
    const endTime = frames[frames.length - 1]?.raceTimeSec ?? firstTime;

    return {
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
      raceName: this.config.raceName,
      hippodromeId: this.config.hippodrome.id,
      hippodromeName: this.config.hippodrome.name,
      distanceMeters: this.config.distanceMeters,
      surface: this.config.surface,
      weather: this.config.weather,
      playerHorseId: this.getPlayerHorse().id,
      durationSec: Math.round(Math.max(0.5, endTime - firstTime) * 10) / 10,
      horsesMeta: this.horses.map((h) => ({
        id: h.id,
        jockeyId: h.jockey.id,
        gateNumber: h.gateNumber,
        saddleNumber: h.saddleNumber,
        isPlayer: h.isPlayer,
        profile: h.profile,
        jockey: h.jockey,
        equippedGear: h.equippedGear ?? (h.isPlayer ? equippedGear : undefined),
      })),
      frames,
    };
  }

  public buildResultSummary(snapshotDataUrl?: string): {
    summary: RaceResultSummary;
    photoEntry: PhotoFinishEntry;
  } {
    const sorted = [...this.horses].sort((a, b) => a.rank - b.rank);
    const winner = sorted[0];
    const runnerUp = sorted[1] ?? sorted[0];
    const player = this.getPlayerHorse();
    const winnerTime = winner.noseCrossTimeSec ?? this.raceTimeSec;
    const runnerUpTime = runnerUp.noseCrossTimeSec ?? winnerTime;
    const playerTime = player.noseCrossTimeSec ?? this.raceTimeSec;

    const marginSec = Math.max(0.001, runnerUpTime - winnerTime);
    const isPhotoFinish = marginSec < 0.18;

    const standings = sorted.map((h) => {
      const t = h.noseCrossTimeSec ?? this.raceTimeSec;
      return {
        id: h.id,
        gateNumber: h.gateNumber + 1,
        saddleNumber: h.saddleNumber,
        horseName: h.profile.name,
        jockeyName: h.jockey.name,
        rank: h.rank,
        algoRank: h.algoRank,
        finishTimeSec: Math.round(t * 1000) / 1000,
        gapSec: Math.round(Math.max(0, t - winnerTime) * 1000) / 1000,
        isPlayer: h.isPlayer,
        silkColor: h.jockey.silkPrimary,
      };
    });

    const avgSpeedKmh = (this.config.distanceMeters / Math.max(1, playerTime)) * 3.6;
    const perfectRhythmRate =
      player.rhythm.totalAttempts > 0
        ? Math.round((player.rhythm.perfectCount / player.rhythm.totalAttempts) * 100)
        : 0;
    const avgHarmony = Math.round(player.harmonySum / Math.max(1, player.harmonySamples));

    // XP Breakdown (Section 19)
    const basePlacementTable = [100, 42, 18, 10, 6, 4, 3, 2, 2, 1];
    const diffScale = 0.85 + this.config.aiDifficulty * 0.35;
    const baseXp = Math.round((basePlacementTable[player.rank - 1] ?? 1) * diffScale);
    const xpBreakdown: XpBreakdownItem[] = [{ label: `${player.rank}. Sıra Derece Puanı`, amount: baseXp }];

    if (player.rank === 1 && !this.config.alreadyWonTrophy && this.config.mode === 'career') {
      xpBreakdown.push({ label: 'İlk Kez Kupa Kazanma', amount: 25 });
    }
    if (player.contactCount <= 2) {
      const cleanXp = Math.max(4, 12 - player.contactCount * 4);
      xpBreakdown.push({ label: 'Temiz Yarış Bonusu', amount: cleanXp });
    }
    if (perfectRhythmRate >= 35) {
      const rhythmXp = Math.min(15, Math.round(perfectRhythmRate / 6));
      xpBreakdown.push({ label: 'Tempo Uyumu', amount: rhythmXp });
    }
    if (player.sprint.totalUsed >= 2 && player.sprint.totalUsed <= 7 && player.stamina > 8) {
      xpBreakdown.push({ label: 'Doğru Sprint Stratejisi', amount: 10 });
    }
    if (avgHarmony >= 68) {
      xpBreakdown.push({ label: 'Yüksek At-Jokey Uyumu', amount: Math.min(10, Math.round((avgHarmony - 55) / 3)) });
    }

    // A first finish is a time, not yet a record: there has to be one to beat
    const isNewRecord = player.rank === 1 && this.config.existingRecordSec != null && playerTime < this.config.existingRecordSec;
    if (isNewRecord) {
      xpBreakdown.push({ label: 'Kişisel Pist Rekoru', amount: 15 });
    }
    if (
      (isPouring(this.config.weather) || this.config.weather === 'foggy') &&
      player.rank <= 2
    ) {
      xpBreakdown.push({ label: 'Zorlu Koşul Başarısı', amount: 12 });
    }

    const rewardMult = Math.max(1, this.config.rewardMultiplier ?? 1);
    const subtotalXp = xpBreakdown.reduce((acc, item) => acc + item.amount, 0);
    if (rewardMult > 1.01) {
      const bonusXp = Math.max(1, Math.round(subtotalXp * (rewardMult - 1)));
      xpBreakdown.push({
        label:
          this.config.stakesTier === 'legendary'
            ? 'Efsanevi İddia & Koşul Bonusu'
            : this.config.stakesTier === 'elite'
              ? 'Elit Rekabet & Koşul Bonusu'
              : 'Özel Yarış Koşulu Bonusu',
        amount: bonusXp,
      });
    }

    const reg = this.config.regionalRace;
    if (reg && player.rank <= 3) {
      const regXp =
        player.rank === 1
          ? Math.round(reg.rewardXp * 0.4)
          : player.rank === 2
            ? Math.round(reg.rewardXp * 0.25)
            : Math.round(reg.rewardXp * 0.15);
      xpBreakdown.push({ label: `Bölge Ligi (Seviye ${reg.tier})`, amount: regXp });
    }

    const totalXp = xpBreakdown.reduce((acc, item) => acc + item.amount, 0);
    const stageBonus = this.config.stage
      ? Math.floor((this.config.stage.level - 1) / 3)
      : reg
        ? Math.floor((reg.tier - 1) / 3)
        : 0;
    const skillPointsEarned =
      (player.rank === 1 ? 3 + stageBonus : player.rank === 2 ? 1 + (stageBonus > 0 ? 1 : 0) : totalXp >= 60 ? 1 : 0);

    const totalWhipCount = this.playerStrikes;
    const whipFouls = foulsOf(totalWhipCount);
    const beatRate = Math.round((this.playerPerfectStrokes / Math.max(1, this.playerStrokes)) * 100);

    // Personalized Coach Feedback
    const coachParts: string[] = [];
    if (whipFouls > 0) {
      coachParts.push(`Hakemler ${totalWhipCount} kamçı saydı, sınır ${WHIP_LIMIT}. Ödülün %${Math.round((1 - prizeShare(whipFouls)) * 100)} kesildi.`);
    }
    if (player.stamina < 8) {
      coachParts.push(
        `Son metrelerde atının nefesi bitti. Kamçıya biraz daha geç başla, son düzlüğe kadar da öndeki atın arkasında, rüzgârdan saklanarak koş.`
      );
    } else if (player.stamina > 35 && player.rank > 1) {
      coachParts.push(
        `Finişe %${Math.round(player.stamina)} nefesle geldin, bu kadarı fazla. Son 400 metrede atını daha erken serbest bırakabilirsin.`
      );
    } else {
      coachParts.push(
        `Finişe %${Math.round(player.stamina)} nefesle geldin, gücünü dengeli dağıttın.`
      );
    }
    if (perfectRhythmRate >= 60) {
      coachParts.push(`Yarışın %${perfectRhythmRate} kadarını doğru tempoda koştun, bu sayede güç son düzlüğe kaldı.`);
    } else {
      coachParts.push(`Doğru tempoda geçen süre %${perfectRhythmRate}. İşaretçiyi yeşilde daha uzun tutarsan son düzlüğe daha çok güç kalır.`);
    }
    if (player.ride.launch === 'early') coachParts.push('Son atağa erken kalktın, nefesin çizgiye yetmedi. Nefesin kalan metreye yetene kadar İt’te bekle.');
    else if (player.ride.launch === 'late' || !player.ride.launch) coachParts.push('Son atağa geç kalktın. Nefesin yettiği an bastırırsan at daha uzun uçar.');
    else if (player.ride.launch === 'perfect') coachParts.push('Son atağın zamanlaması tamdı.');
    if (player.contactCount > 3) {
      coachParts.push(`Kalabalık içinde ${player.contactCount} kez omuz omuza geldin. Boş kulvar ararsan atın daha rahat hızlanır.`);
    }

    const trophyWon =
      this.config.mode === 'career' && player.rank === 1 && this.config.stage
        ? this.config.stage.trophyName
        : reg && player.rank === 1 && reg.tier >= 5
          ? reg.trophyTitle ?? `${this.config.hippodrome.city} Seviye ${reg.tier} Kupası`
          : null;
    const basePurse = this.config.stage?.purseTokens ?? reg?.rewardTokens;
    const rawTokens =
      typeof basePurse === 'number' && basePurse > 0
        ? (player.rank === 1
            ? basePurse + (trophyWon ? 55 : 0)
            : player.rank === 2
              ? Math.round(basePurse * 0.62)
              : player.rank === 3
                ? Math.round(basePurse * 0.40)
                : Math.round(basePurse * 0.20))
        : (player.rank === 1 ? 65 : player.rank === 2 ? 40 : player.rank === 3 ? 25 : 12) +
          stageBonus * 12 +
          (trophyWon ? 55 : 0);
    const tokensEarned = Math.round(rawTokens * rewardMult * prizeShare(whipFouls));
    const regionalUnlockMet = reg
      ? reg.tier <= 5
        ? player.rank <= 3
        : reg.tier <= 8
          ? player.rank <= 2
          : player.rank === 1
      : false;
    const unlockedNextStage =
      (this.config.mode === 'career' && player.rank <= 2) ||
      (Boolean(reg) && reg!.tier < 10 && regionalUnlockMet);

    const unlockedAchievements: string[] = [];
    if (player.rank === 1) unlockedAchievements.push('first_trophy');
    if (perfectRhythmRate >= 70) unlockedAchievements.push('perfect_rhythm');
    if (player.rank === 1 && this.passedInLast400 >= 3) unlockedAchievements.push('final_stretch_master');
    if (player.rank === 1 && player.contactCount === 0) unlockedAchievements.push('corner_expert');
    if (player.rank === 1 && isDark(this.config.weather)) unlockedAchievements.push('night_winner');
    if (player.rank === 1 && this.config.stage?.level === CAREER_STAGES.length) unlockedAchievements.push('legends_champion');

    const victoryStyle =
      player.rank === 1 && isNewRecord
        ? 'record_breaker'
        : (player.rank === 1 || player.rank === 2) && isPhotoFinish
          ? 'photo_cliffhanger'
          : player.rank === 1 && marginSec >= 0.42
            ? 'dominant_runaway'
            : player.rank <= 3
              ? 'podium_battle'
              : 'brave_effort';

    const tjkSummaryMeta =
      this.config.mode === 'tjk_live' && this.config.tjkMeta
        ? (() => {
            const tm = this.config.tjkMeta;
            const reward = calculateTjkReward({
              rank: player.rank,
              runner: tm.playerRunner,
              race: tm.race,
              avgHarmony,
              perfectRhythmRate,
              isRandomPick: tm.isRandomPick,
              prevState: tm.prevTjkState ?? DEFAULT_TJK_SAVE,
            });
            return {
              dateStr: tm.dateStr,
              hippoKey: tm.hippoKey,
              hippoName: tm.hippoName,
              raceNo: tm.race.no,
              breed: tm.race.breed,
              groupLabel: tm.race.groupLabel,
              isRandomPick: tm.isRandomPick,
              mountNo: reward.mountNo,
              mountWinProbPct: reward.mountWinProbPct,
              officialResults: reward.officialResults,
              xpEarned: reward.xpEarned,
              ptsEarned: reward.ptsEarned,
              surpriseBonus: reward.surpriseBonus,
              randomBonus: reward.randomBonus,
              streakCount: reward.streakCount,
              licenseBeforeTitle: reward.licenseBefore.title,
              licenseAfterTitle: reward.licenseAfter.title,
              promoted: reward.promoted,
            };
          })()
        : undefined;

    const whipEfficiency =
      totalWhipCount > 0
        ? Math.max(25, Math.min(100, Math.round(((totalWhipCount - this.playerSameSidePenaltyCount * 0.6) / totalWhipCount) * 100)))
        : 100;
    const idealTempoRate = Math.min(100, Math.round((this.playerIdealTempoSec / Math.max(1, playerTime)) * 100));
    const skills = this.ridingSkills(player, idealTempoRate);
    const ratingBefore = Math.max(0, Math.min(1000, Math.round(this.config.jockeyRatingBefore ?? 500)));
    const rankScore =
      player.rank === 1 ? 26 : player.rank === 2 ? 15 : player.rank === 3 ? 8 : player.rank <= 5 ? 2 : -10 - (player.rank - 6) * 3;
    const skillScore =
      (idealTempoRate >= 65 ? 5 : idealTempoRate < 35 ? -4 : 0) +
      (perfectRhythmRate >= 55 ? 4 : 0) +
      (skills.overall >= 75 ? 4 : 0) +
      (player.contactCount === 0 ? 4 : -Math.min(12, player.contactCount * 2)) -
      Math.min(8, this.playerSameSidePenaltyCount * 3) -
      whipFouls * 6;
    const ratingDelta = Math.max(-28, Math.min(36, Math.round(rankScore + skillScore)));
    const ratingAfter = Math.max(0, Math.min(1000, ratingBefore + ratingDelta));
    const leagueTitle =
      ratingAfter >= 850
        ? 'Elit'
        : ratingAfter >= 700
          ? 'Usta'
          : ratingAfter >= 500
            ? 'İstikrarlı'
            : ratingAfter >= 350
              ? 'Gelişen'
              : 'Acemi';

    const summary: RaceResultSummary = {
      raceName: this.config.raceName,
      hippodromeName: this.config.hippodrome.name,
      distanceMeters: this.config.distanceMeters,
      surface: this.config.surface,
      weather: this.config.weather,
      playerRank: player.rank,
      totalTimeSec: Math.round(playerTime * 1000) / 1000,
      gapToWinnerSec: Math.round(Math.max(0, playerTime - winnerTime) * 1000) / 1000,
      photoFinishMarginSec: Math.round(marginSec * 1000) / 1000,
      isPhotoFinish,
      victoryStyle,
      standings,
      maxSpeedKmh: Math.round(player.maxSpeedReachedKmh * 10) / 10,
      avgSpeedKmh: Math.round(avgSpeedKmh * 10) / 10,
      remainingStamina: Math.round(player.stamina),
      sprintsUsed: player.sprint.totalUsed,
      perfectRhythmRate,
      avgHarmony,
      contactCount: player.contactCount,
      xpBreakdown,
      totalXp: tjkSummaryMeta?.xpEarned ?? totalXp,
      skillPointsEarned,
      tokensEarned: tjkSummaryMeta?.ptsEarned ?? tokensEarned,
      trophyWon,
      isNewRecord,
      unlockedNextStage,
      coachFeedback: coachParts.join(' '),
      telemetry: this.telemetry,
      unlockedAchievements,
      passedInLast400: this.passedInLast400,
      whyBeaten: this.whyBeaten(player, sorted[0]),
      drivingReport: {
        idealTempoRate,
        remainingStamina: Math.round(player.stamina),
        whipEfficiency,
        whipLeftCount: this.playerWhipLeftCount,
        whipRightCount: this.playerWhipRightCount,
        sameSidePenaltyCount: this.playerSameSidePenaltyCount,
        whipFouls,
        beatRate,
        skills,
        laneChanges: this.playerLaneChanges,
        boxedSec: Math.round(this.playerBoxedSec * 10) / 10,
        ratingBefore,
        ratingDelta,
        ratingAfter,
        leagueTitle,
      },
      tjkMeta: tjkSummaryMeta,
    };

    const photoEntry: PhotoFinishEntry = {
      id: `pf_${Date.now()}`,
      timestamp: Date.now(),
      raceName: this.config.raceName,
      hippodromeName: this.config.hippodrome.name,
      distanceMeters: this.config.distanceMeters,
      winnerName: winner.profile.name,
      winnerNumber: winner.saddleNumber ?? winner.gateNumber + 1,
      winnerSilkColor: winner.jockey.silkPrimary,
      runnerUpName: runnerUp.profile.name,
      runnerUpNumber: runnerUp.saddleNumber ?? runnerUp.gateNumber + 1,
      runnerUpSilkColor: runnerUp.jockey.silkPrimary,
      marginSec: Math.round(marginSec * 1000) / 1000,
      playerRank: player.rank,
      snapshotDataUrl,
    };

    return { summary, photoEntry };
  }
}
