import { courseFor, lapsOf } from '../data/tracks';
import { TurkeyMap } from './TurkeyMap';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudFog,
  CloudRain,
  Coins,
  Compass,
  Crown,
  Droplets,
  Flag,
  Gauge,
  Lock,
  Moon,
  Play,
  RefreshCw,
  Shield,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Sunset,
  Thermometer,
  Trophy,
  User,
  Users,
  Wind,
  Zap,
} from 'lucide-react';
import { playUiSound } from '../engine/AudioEngine';
import {
  CAREER_STAGES,
  HIPPODROMES,
  HORSES,
  JOCKEYS,
  SEASON_LABELS,
  TRACK_CONDITION_LABELS,
  getRegionalRaces,
  rollSeasonalWeather,
} from '../data/roster';
import { renderHippodromeMenuIcon } from '../engine/HippodromeMenuIcon';
import { evaluatePerformanceScore } from '../engine/PerformanceScoring';
import { getHorseUpgrades, getRegionalProgress } from '../engine/SaveGameManager';
import {
  CareerSaveData,
  CareerStage,
  HippodromeConfig,
  MapRacePreferences,
  RegionalRaceDef,
  SeasonType,
  StakesTier,
  SurfaceType,
  TacticalBriefing,
  TrackConditionType,
  WeatherType,
} from '../types/game';

const SURFACE_TR: Record<SurfaceType, string> = {
  turf: 'Çim',
  dirt: 'Kum',
  synthetic: 'Sentetik',
};

const WEATHER_TR: Record<WeatherType, string> = {
  sunny: 'Güneşli',
  partly_cloudy: 'Parçalı Bulutlu',
  overcast: 'Kapalı',
  light_rain: 'Hafif Yağmur',
  heavy_rain: 'Şiddetli Yağmur',
  foggy: 'Sisli',
  windy: 'Rüzgârlı',
  sunset: 'Gün Batımı',
  night: 'Gece',
};

type MapFilter = 'all' | 'acik' | 'grup' | 'enternasyonal';
type CityLaunchMode = 'regional' | 'career' | 'city_custom';
type MapRightTab = 'races' | 'prefs' | 'matchup';

export interface CityCustomRaceConfig {
  hippodromeId: string;
  raceName: string;
  surface: SurfaceType;
  distanceMeters: number;
  weather: WeatherType;
  difficulty: number;
  preferences: MapRacePreferences;
}

interface TurkeyCareerMapScreenProps {
  save: CareerSaveData;
  onStartCareerStage: (stage: CareerStage, preferences: MapRacePreferences) => void;
  onStartRegionalRace: (race: RegionalRaceDef, preferences: MapRacePreferences) => void;
  onStartCityRace: (cfg: CityCustomRaceConfig) => void;
  onSelectTeam: (horseId: string, jockeyId: string) => void;
  onBack: () => void;
}

function getCategoryMeta(stage: CareerStage): {
  label: string;
  code: string;
  pinColor: string;
  textColor: string;
} {
  const cat = stage.raceCategory ?? 'acik';
  const code = stage.categoryCode ?? 'A3';
  if (cat === 'enternasyonal') {
    return { label: 'Enternasyonal', code, pinColor: '#f43f5e', textColor: 'text-rose-700' };
  }
  if (cat === 'grup_1') {
    return { label: 'Grup 1', code, pinColor: '#f59e0b', textColor: 'text-amber-700' };
  }
  if (cat === 'grup_2') {
    return { label: 'Grup 2', code, pinColor: '#fbbf24', textColor: 'text-amber-700' };
  }
  if (cat === 'grup_3') {
    return { label: 'Grup 3', code, pinColor: '#34d399', textColor: 'text-emerald-700' };
  }
  return { label: 'Açık Koşu', code, pinColor: '#38bdf8', textColor: 'text-sky-700' };
}

function getTierVisualStyle(tier: number): {
  dotColor: string;
  text: string;
  barColor: string;
} {
  if (tier <= 3) {
    return {
      dotColor: 'bg-emerald-500',
      text: 'text-emerald-700',
      barColor: '#10b981',
    };
  }
  if (tier <= 6) {
    return {
      dotColor: 'bg-sky-500',
      text: 'text-sky-700',
      barColor: '#0ea5e9',
    };
  }
  if (tier <= 8) {
    return {
      dotColor: 'bg-amber-500',
      text: 'text-amber-700',
      barColor: '#f59e0b',
    };
  }
  return {
    dotColor: 'bg-rose-500',
    text: 'text-rose-700',
    barColor: '#f43f5e',
  };
}

function getPreferredSurfaceForHippodrome(hippo: HippodromeConfig): SurfaceType {
  const firstStage = CAREER_STAGES.find((s) => s.hippodromeId === hippo.id);
  return firstStage?.surface ?? 'turf';
}

const STAKES_OPTIONS: {
  id: StakesTier;
  label: string;
  multLabel: string;
  mult: number;
  desc: string;
}[] = [
  {
    id: 'standard',
    label: 'Resmi Standart',
    multLabel: '1.0×',
    mult: 1.0,
    desc: 'Standart yarış kuralları',
  },
  {
    id: 'elite',
    label: 'Elit Rekabet',
    multLabel: '1.3×',
    mult: 1.3,
    desc: '+%8 güçlü rakipler · +%30 Jeton & XP',
  },
  {
    id: 'legendary',
    label: 'Efsanevi Bahis',
    multLabel: '1.65×',
    mult: 1.65,
    desc: '+%15 zorlu saha · +%65 Jeton & XP',
  },
];

const SEASON_LIST: SeasonType[] = ['ilkbahar', 'yaz', 'sonbahar', 'kis'];

const TACTIC_OPTIONS: { id: TacticalBriefing; label: string; sub: string }[] = [
  { id: 'balanced', label: 'Dengeli', sub: 'Standart çıkış' },
  { id: 'front_push', label: 'Agresif Çıkış', sub: 'Hızlı kapı & ritim' },
  { id: 'draft_stalk', label: 'Rüzgâr Takibi', sub: 'Draft güç artışı' },
  { id: 'late_kick', label: 'Son Düzlük', sub: 'Son 400m sprint+' },
];

export function computePreferenceRewardMultiplier(
  stakesTier: StakesTier,
  weatherOverride: WeatherType | 'official',
  officialWeather?: WeatherType,
  trackCondition?: TrackConditionType
): number {
  const stakesMult = stakesTier === 'legendary' ? 1.65 : stakesTier === 'elite' ? 1.3 : 1.0;
  let weatherBonus = 0;
  if (trackCondition === 'agir' || weatherOverride === 'heavy_rain') {
    weatherBonus = 0.25;
  } else if (
    trackCondition === 'islak' ||
    weatherOverride === 'light_rain' ||
    weatherOverride === 'night' ||
    weatherOverride === 'foggy'
  ) {
    weatherBonus = 0.15;
  } else if (trackCondition === 'nemli') {
    weatherBonus = 0.08;
  } else if (weatherOverride !== 'official' && weatherOverride !== officialWeather) {
    weatherBonus = 0.05;
  }
  return Math.round((stakesMult + weatherBonus) * 100) / 100;
}

export const TurkeyCareerMapScreen: React.FC<TurkeyCareerMapScreenProps> = ({
  save,
  onStartCareerStage,
  onStartRegionalRace,
  onStartCityRace,
  onSelectTeam,
  onBack,
}) => {
  const activeHorse = HORSES.find((h) => h.id === save.selectedHorseId) ?? HORSES[0];
  const activeJockey = JOCKEYS.find((j) => j.id === save.selectedJockeyId) ?? JOCKEYS[0];
  const horseUpgrades = getHorseUpgrades(save, activeHorse.id);

  const [filter, setFilter] = useState<MapFilter>('all');
  const [selectedHippoId, setSelectedHippoId] = useState<string>(() => {
    const curStage =
      CAREER_STAGES.find((s) => s.level === save.highestUnlockedStage) ?? CAREER_STAGES[0];
    return curStage.hippodromeId;
  });
  const [selectedLevel, setSelectedLevel] = useState<number>(() =>
    Math.min(CAREER_STAGES.length, Math.max(1, save.highestUnlockedStage))
  );
  const [selectedRegionalTier, setSelectedRegionalTier] = useState<number>(() => {
    const curStage =
      CAREER_STAGES.find((s) => s.level === save.highestUnlockedStage) ?? CAREER_STAGES[0];
    return getRegionalProgress(save, curStage.hippodromeId).highestUnlockedTier;
  });
  const [launchMode, setLaunchMode] = useState<CityLaunchMode>('regional');
  const [rightTab, setRightTab] = useState<MapRightTab>('races');
  const [careerPage, setCareerPage] = useState(0);

  useEffect(() => {
    const order: MapRightTab[] = ['races', 'prefs', 'matchup'];
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyQ' || e.code === 'ArrowLeft') {
        e.preventDefault();
        setRightTab((prev) => {
          playUiSound('tab', 0.4, false);
          return order[(order.indexOf(prev) - 1 + order.length) % order.length];
        });
      } else if (e.code === 'KeyE' || e.code === 'ArrowRight') {
        e.preventDefault();
        setRightTab((prev) => {
          playUiSound('tab', 0.4, false);
          return order[(order.indexOf(prev) + 1) % order.length];
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Random Kura & Seasonal Regional Climate Preferences
  const [season, setSeason] = useState<SeasonType>('ilkbahar');
  const [kuraSeed, setKuraSeed] = useState<number>(
    () => Math.floor((Date.now() % 89000) + 10000)
  );
  const [stakesTier, setStakesTier] = useState<StakesTier>('standard');
  const [tacticalBriefing, setTacticalBriefing] = useState<TacticalBriefing>('balanced');
  const [opponentCount, setOpponentCount] = useState<number>(9);

  // City Custom Race Overrides
  const [customSurface, setCustomSurface] = useState<SurfaceType>(() =>
    getPreferredSurfaceForHippodrome(
      HIPPODROMES.find((h) => h.id === selectedHippoId) ?? HIPPODROMES[0]
    )
  );
  const [customDistance, setCustomDistance] = useState<number>(1600);
  const [customDifficulty, setCustomDifficulty] = useState<number>(0.8);

  // Build map nodes with Regional Mastery stats + Career stages
  const hippodromeNodes = useMemo(() => {
    return HIPPODROMES.map((hippo) => {
      const stages = CAREER_STAGES.filter((s) => s.hippodromeId === hippo.id);
      const regProg = getRegionalProgress(save, hippo.id);
      const regWins = Object.values(regProg.races).filter((r) => r.wins > 0).length;
      const unlocked = stages.some((s) => s.level <= save.highestUnlockedStage);
      const allTrophiesWon =
        stages.length > 0 && stages.every((s) => Boolean(save.clearedStages[s.level]?.trophyWon));
      const anyCleared = stages.some((s) => Boolean(save.clearedStages[s.level]));
      const primaryStage =
        stages.find((s) => s.level === selectedLevel) ??
        stages.find((s) => s.level <= save.highestUnlockedStage) ??
        stages[0];

      return {
        hippo,
        stages,
        primaryStage,
        regProg,
        regWins,
        unlocked,
        allTrophiesWon,
        anyCleared,
      };
    });
  }, [save, selectedLevel]);

  const totalRegionalWins = useMemo(
    () => hippodromeNodes.reduce((sum, n) => sum + n.regWins, 0),
    [hippodromeNodes]
  );

  const selectedNode =
    hippodromeNodes.find((n) => n.hippo.id === selectedHippoId) ?? hippodromeNodes[0];
  const selectedHippo = selectedNode.hippo;
  const cityStages = selectedNode.stages;
  const activeStage =
    cityStages.find((s) => s.level === selectedLevel) ?? cityStages[0] ?? CAREER_STAGES[0];
  const stageUnlocked = activeStage.level <= save.highestUnlockedStage;
  const stageCleared = save.clearedStages[activeStage.level];
  const stageCat = getCategoryMeta(activeStage);

  const regionalRaces = useMemo(
    () => getRegionalRaces(selectedHippo.id),
    [selectedHippo.id]
  );
  const regionalProgress = selectedNode.regProg;
  const activeRegionalRace =
    regionalRaces.find((r) => r.tier === selectedRegionalTier) ?? regionalRaces[0];
  const regionalUnlocked =
    activeRegionalRace.tier <= regionalProgress.highestUnlockedTier;
  const regionalStat = regionalProgress.races[activeRegionalRace.tier];

  const effectiveSurface: SurfaceType =
    launchMode === 'regional'
      ? activeRegionalRace.surface
      : launchMode === 'career'
        ? activeStage.surface
        : customSurface;
  const effectiveDistance: number =
    launchMode === 'regional'
      ? activeRegionalRace.distanceMeters
      : launchMode === 'career'
        ? activeStage.distanceMeters
        : customDistance;
  const seasonalRoll = useMemo(
    () => rollSeasonalWeather(selectedHippo.id, season, kuraSeed),
    [selectedHippo.id, season, kuraSeed]
  );

  const officialWeather: WeatherType =
    launchMode === 'regional'
      ? activeRegionalRace.weather
      : launchMode === 'career'
        ? activeStage.weather
        : 'sunny';
  const effectiveWeather: WeatherType = seasonalRoll.weather;
  const effectiveTrackCondition: TrackConditionType = seasonalRoll.trackCondition;
  const effectiveDifficulty: number =
    launchMode === 'regional'
      ? activeRegionalRace.aiDifficulty
      : launchMode === 'career'
        ? activeStage.aiDifficulty
        : customDifficulty;

  const rewardMult = computePreferenceRewardMultiplier(
    stakesTier,
    effectiveWeather,
    officialWeather,
    effectiveTrackCondition
  );

  const perf = useMemo(
    () =>
      evaluatePerformanceScore({
        horse: activeHorse,
        upgrades: horseUpgrades,
        hippodrome: selectedHippo,
        surface: effectiveSurface,
        distanceMeters: effectiveDistance,
        weather: effectiveWeather,
        trackCondition: effectiveTrackCondition,
        aiDifficulty: effectiveDifficulty,
        stageLevel:
          launchMode === 'career'
            ? activeStage.level
            : launchMode === 'regional'
              ? activeRegionalRace.tier
              : undefined,
        careerTier: save.highestUnlockedStage,
        stakesTier,
        gatePreference: 'auto',
      }),
    [
      activeHorse,
      horseUpgrades,
      selectedHippo,
      effectiveSurface,
      effectiveDistance,
      effectiveWeather,
      effectiveTrackCondition,
      effectiveDifficulty,
      launchMode,
      activeStage.level,
      activeRegionalRace.tier,
      save.highestUnlockedStage,
      stakesTier,
    ]
  );

  const baseFirstTokens =
    launchMode === 'regional'
      ? activeRegionalRace.rewardTokens +
        (activeRegionalRace.tier >= 5 && !(regionalStat && regionalStat.wins > 0) ? 55 : 0)
      : launchMode === 'career'
        ? (activeStage.purseTokens ?? 80) + (stageCleared?.trophyWon ? 0 : 55)
        : 65;
  const previewFirstTokens = Math.round(baseFirstTokens * rewardMult);
  const previewSecondTokens = Math.round(
    (launchMode === 'regional'
      ? Math.round(activeRegionalRace.rewardTokens * 0.62)
      : launchMode === 'career'
        ? Math.round((activeStage.purseTokens ?? 80) * 0.62)
        : 40) * rewardMult
  );
  const previewXpEst = Math.round(
    (launchMode === 'regional'
      ? activeRegionalRace.rewardXp + 85
      : launchMode === 'career'
        ? 115 + activeStage.level * 6
        : 95) * rewardMult
  );

  const handleSelectCityNode = (hippoId: string) => {
    const node = hippodromeNodes.find((n) => n.hippo.id === hippoId);
    if (!node) return;
    setSelectedHippoId(hippoId);
    setSelectedRegionalTier(node.regProg.highestUnlockedTier);

    const matchingStages = node.stages;
    const preferredStage =
      matchingStages.find((s) => s.level === save.highestUnlockedStage) ??
      [...matchingStages].reverse().find((s) => s.level <= save.highestUnlockedStage) ??
      matchingStages[0];
    if (preferredStage) {
      setSelectedLevel(preferredStage.level);
      setCustomSurface(preferredStage.surface);
      setCustomDistance(preferredStage.distanceMeters);
    }
    if (launchMode === 'career' && !preferredStage) {
      setLaunchMode('regional');
    }
  };

  const handleSelectStageCard = (stage: CareerStage) => {
    setSelectedHippoId(stage.hippodromeId);
    setSelectedLevel(stage.level);
    setLaunchMode('career');
    setCustomSurface(stage.surface);
    setCustomDistance(stage.distanceMeters);
  };

  const filteredStages = CAREER_STAGES.filter((s) => {
    if (filter === 'all') return true;
    if (filter === 'grup') {
      return (
        s.raceCategory === 'grup_1' ||
        s.raceCategory === 'grup_2' ||
        s.raceCategory === 'grup_3'
      );
    }
    return s.raceCategory === filter;
  });

  const isFilterDimmed = (stages: CareerStage[]): boolean => {
    if (filter === 'all') return false;
    return !stages.some((s) =>
      filter === 'grup'
        ? s.raceCategory === 'grup_1' ||
          s.raceCategory === 'grup_2' ||
          s.raceCategory === 'grup_3'
        : s.raceCategory === filter
    );
  };

  const buildPreferences = (): MapRacePreferences => ({
    gatePreference: 'auto',
    stakesTier,
    tacticalBriefing,
    opponentCount,
    weatherOverride: effectiveWeather,
    season,
    rolledWeather: effectiveWeather,
    trackCondition: effectiveTrackCondition,
    kuraSeed,
    surfaceOverride: effectiveSurface,
    distanceOverride: effectiveDistance,
  });

  const handleLaunchFromMap = () => {
    const prefs = buildPreferences();
    if (launchMode === 'regional') {
      if (!regionalUnlocked) return;
      onStartRegionalRace(activeRegionalRace, prefs);
    } else if (launchMode === 'career') {
      if (!stageUnlocked) return;
      onStartCareerStage(activeStage, prefs);
    } else {
      onStartCityRace({
        hippodromeId: selectedHippo.id,
        raceName: `${selectedHippo.city} Özel Kupası`,
        surface: effectiveSurface,
        distanceMeters: effectiveDistance,
        weather: effectiveWeather,
        difficulty: effectiveDifficulty,
        preferences: prefs,
      });
    }
  };

  const verdictColor =
    perf.verdict === 'favori'
      ? 'text-emerald-700'
      : perf.verdict === 'rekabetci'
        ? 'text-amber-700'
        : 'text-rose-700';

  const trackPreviewSrc = useMemo(
    () =>
      renderHippodromeMenuIcon(selectedHippo, {
        surface: effectiveSurface,
        width: 240,
        height: 150,
      }),
    [selectedHippo, effectiveSurface]
  );

  const launchBlocked =
    (launchMode === 'regional' && !regionalUnlocked) ||
    (launchMode === 'career' && !stageUnlocked);

  const CAREER_PER_PAGE = 6;
  const totalCareerPages = Math.max(1, Math.ceil(filteredStages.length / CAREER_PER_PAGE));
  const safeCareerPage = Math.min(careerPage, totalCareerPages - 1);
  const pagedCareerStages = filteredStages.slice(
    safeCareerPage * CAREER_PER_PAGE,
    safeCareerPage * CAREER_PER_PAGE + CAREER_PER_PAGE
  );

  const launchButton = (
    <button
      type="button"
      disabled={launchBlocked}
      onClick={() => {
        playUiSound('confirm', 0.45, false);
        handleLaunchFromMap();
      }}
      className={`shrink-0 min-h-[50px] w-full px-5 py-2.5 font-display-turf text-xl sm:text-2xl font-black tracking-wide flex items-center justify-center gap-2 whitespace-nowrap ${
        !launchBlocked
          ? 'clay-cushion-amber'
          : 'clay-inset text-slate-500 cursor-not-allowed'
      }`}
    >
      {launchMode === 'regional' && !regionalUnlocked ? (
        <>
          <Lock className="w-5 h-5" />
          <span>SEVİYE {activeRegionalRace.tier} KİLİTLİ</span>
        </>
      ) : launchMode === 'career' && !stageUnlocked ? (
        <>
          <Lock className="w-5 h-5" />
          <span>ETAP {activeStage.level} KİLİTLİ</span>
        </>
      ) : (
        <>
          <Play className="w-5 h-5 fill-current" />
          <span>
            {launchMode === 'regional'
              ? `SEVİYE ${activeRegionalRace.tier} KOŞUSUNA ÇIK`
              : launchMode === 'career'
                ? `ETAP ${activeStage.level} YARIŞINA GİR`
                : 'ÖZEL PİST KOŞUSUNA ÇIK'}
          </span>
        </>
      )}
    </button>
  );

  return (
    <div className="anim-screen-enter w-full h-[100dvh] clay-screen-bg text-slate-800 flex flex-col">
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain lg:overflow-hidden p-2.5 sm:p-4">
      <div className="max-w-[1440px] w-full flex-1 lg:h-full mx-auto flex flex-col gap-3 min-h-0 lg:overflow-hidden">
        {/* Top Clay Console Header */}
        <header className="shrink-0 clay-card px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                playUiSound('back', 0.4, false);
                onBack();
              }}
              className="clay-btn-cream clay-press min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 text-xs font-extrabold whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-amber-600" />
              <span>Ana Menü</span>
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="font-display-turf font-black italic text-base sm:text-2xl text-slate-900 leading-tight">
                Türkiye hipodromları
              </h1>
              <p className="text-[11px] font-semibold text-slate-500 mt-0.5 hidden sm:block">
                Bir şehre dokun, on bölge yarışını kazan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
            <div className="clay-card-soft px-2.5 py-1.5 rounded-xl font-bold text-slate-700">
              Bölge: <strong className="text-emerald-700">{totalRegionalWins}/110</strong>
            </div>
            <div className="clay-card-soft px-2.5 py-1.5 rounded-xl font-bold text-slate-700">
              Kupa:{' '}
              <strong className="text-sky-700">
                {Object.values(save.clearedStages).filter((c) => c.trophyWon).length}/{CAREER_STAGES.length}
              </strong>
            </div>
            <div className="hidden sm:flex clay-btn-amber px-3 py-1.5 rounded-xl items-center gap-1.5 font-extrabold">
              <Coins className="w-4 h-4" />
              <span>{save.tokens ?? 0}</span>
            </div>
          </div>
        </header>

        {/* Main Split: Cartographic Map (Left) + Clay Console Tabbed Inspector (Right) */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 lg:overflow-hidden">
          {/* LEFT: Enhanced Cartographic Turkey Map */}
          <section className="lg:col-span-6 xl:col-span-7 clay-card p-3 sm:p-3.5 flex flex-col gap-2.5 lg:min-h-0 lg:overflow-y-auto">
            <div className="tmap-sea lg:flex-1 lg:min-h-0">
              <TurkeyMap
                cities={hippodromeNodes.map((n) => ({
                  id: n.hippo.id,
                  name: n.hippo.id === 'final_arena' ? 'Boğaziçi' : n.hippo.city,
                  lat: n.hippo.coords?.lat ?? 39.9,
                  lon: n.hippo.coords?.lon ?? 32.8,
                  wins: n.regWins,
                  dimmed: isFilterDimmed(n.stages),
                }))}
                selectedId={selectedHippo.id}
                onSelect={(id) => {
                  playUiSound('nav', 0.4, false);
                  handleSelectCityNode(id);
                }}
              />
            </div>

            <div className="shrink-0 clay-card-soft p-3">
              <div className="tcity">
                <img src={trackPreviewSrc} alt={`${selectedHippo.name} pistinin kuş bakışı görünümü`} />
                <div>
                  <h3>{selectedHippo.name}</h3>
                  <p>{selectedHippo.description}</p>
                </div>
                <dl>
                  {lapsOf(selectedHippo).map((c) => (
                    <div key={c.surface}><dt>{SURFACE_TR[c.surface]} pist</dt><dd>{c.lap} m</dd></div>
                  ))}
                  <div><dt>Bölge galibiyeti</dt><dd>{selectedNode.regWins} / 10</dd></div>
                  <div><dt>Kariyer etabı</dt><dd>{cityStages.length > 0 ? cityStages.map((s) => s.level).join(', ') : 'Yok'}</dd></div>
                </dl>
              </div>
              <div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('tab', 0.4, false);
                      setLaunchMode('regional');
                      setRightTab('races');
                    }}
                    className={`clay-press min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap ${
                      launchMode === 'regional'
                        ? 'clay-btn-amber'
                        : 'clay-btn-cream text-amber-800'
                    }`}
                  >
                    <Crown className="w-3.5 h-3.5" />
                    <span>Bölge Ligi (10)</span>
                  </button>

                  {cityStages.map((st) => {
                    const stUnlocked = st.level <= save.highestUnlockedStage;
                    const stCleared = save.clearedStages[st.level];
                    const active = launchMode === 'career' && activeStage.level === st.level;
                    return (
                      <button
                        key={st.level}
                        type="button"
                        onClick={() => {
                          playUiSound('tab', 0.4, false);
                          setSelectedLevel(st.level);
                          setLaunchMode('career');
                          setRightTab('races');
                        }}
                        className={`clay-press min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap ${
                          active
                            ? 'clay-btn-sky'
                            : stCleared?.trophyWon
                              ? 'bg-emerald-100 border-2 border-emerald-300 text-emerald-800'
                              : stCleared
                                ? 'bg-sky-100 border-2 border-sky-300 text-sky-800'
                                : 'clay-btn-cream text-slate-700'
                        }`}
                      >
                        {stCleared?.trophyWon ? (
                          <Trophy className="w-3.5 h-3.5 text-amber-600" />
                        ) : stCleared ? (
                          <Check className="w-3.5 h-3.5 text-sky-700" />
                        ) : !stUnlocked ? (
                          <Lock className="w-3.5 h-3.5 opacity-70" />
                        ) : null}
                        <span>Etap {st.level}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('tab', 0.4, false);
                      setLaunchMode('city_custom');
                      setRightTab('races');
                    }}
                    className={`clay-press min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap ${
                      launchMode === 'city_custom'
                        ? 'clay-btn-emerald'
                        : 'clay-btn-cream text-emerald-800'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Özel Pist</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT: Clay Console 3-Tab Race Inspector & Launch Dock */}
          <aside className="lg:col-span-6 xl:col-span-5 clay-card p-3 sm:p-3.5 flex flex-col gap-2.5 min-h-[480px] lg:min-h-0 lg:overflow-hidden">
            {/* Race Identity Header */}
            <div className="shrink-0 border-b-2 border-sky-100 pb-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                <span
                  className={`font-extrabold ${
                    launchMode === 'regional'
                      ? getTierVisualStyle(activeRegionalRace.tier).text
                      : launchMode === 'career'
                        ? stageCat.textColor
                        : 'text-emerald-700'
                  }`}
                >
                  {launchMode === 'regional'
                    ? `${selectedHippo.city.toUpperCase()} · SEVİYE ${activeRegionalRace.tier}/10 (${activeRegionalRace.difficultyLabel})`
                    : launchMode === 'career'
                      ? `ETAP ${activeStage.level} · ${stageCat.code} ${stageCat.label}`
                      : `${selectedHippo.city} · Serbest Şehir Koşusu`}
                </span>
                <span className="font-mono font-bold text-slate-600 tabular-nums shrink-0">
                  {effectiveDistance}m · {SURFACE_TR[effectiveSurface]} · {WEATHER_TR[effectiveWeather]}
                </span>
              </div>
              <h2 className="font-display-turf font-black italic text-xl sm:text-2xl text-slate-900 mt-0.5 leading-tight truncate">
                {launchMode === 'regional'
                  ? activeRegionalRace.raceName
                  : launchMode === 'career'
                    ? activeStage.raceName
                    : `${selectedHippo.city} Özel Kupası`}
              </h2>
            </div>

            {/* L1 / R1 Clay Inspector Tab Strip */}
            <div className="shrink-0 clay-inset p-1 rounded-2xl flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const order: MapRightTab[] = ['races', 'prefs', 'matchup'];
                  playUiSound('tab', 0.4, false);
                  setRightTab((prev) => order[(order.indexOf(prev) + 2) % order.length]);
                }}
                className="hidden sm:flex clay-btn-cream clay-press min-h-[38px] px-2.5 rounded-xl text-[10px] font-mono font-extrabold text-slate-700 items-center gap-0.5 shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>L1</span>
              </button>

              <div className="flex-1 min-w-0 grid grid-cols-3 gap-1">
                {(
                  [
                    {
                      id: 'races',
                      label:
                        launchMode === 'regional'
                          ? 'Bölge 10 Yarış'
                          : launchMode === 'career'
                            ? '12 Etap Turu'
                            : 'Özel Pist Ayarı',
                    },
                    { id: 'prefs', label: 'Pist & İklim' },
                    { id: 'matchup', label: 'Güç & Analiz' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      if (rightTab !== t.id) {
                        playUiSound('tab', 0.4, false);
                        setRightTab(t.id);
                      }
                    }}
                    className={`clay-press min-h-[38px] min-w-0 px-1.5 sm:px-2 py-1 rounded-xl text-[10.5px] sm:text-[11px] font-extrabold whitespace-nowrap truncate ${
                      rightTab === t.id
                        ? 'clay-btn-amber'
                        : 'clay-btn-cream text-slate-700'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  const order: MapRightTab[] = ['races', 'prefs', 'matchup'];
                  playUiSound('tab', 0.4, false);
                  setRightTab((prev) => order[(order.indexOf(prev) + 1) % order.length]);
                }}
                className="hidden sm:flex clay-btn-cream clay-press min-h-[38px] px-2.5 rounded-xl text-[10px] font-mono font-extrabold text-slate-700 items-center gap-0.5 shrink-0"
              >
                <span>R1</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* TAB BODY */}
            <div key={`${rightTab}-${launchMode}`} className="anim-tab-panel flex-1 min-h-0 lg:overflow-hidden flex flex-col">
              {rightTab === 'races' && launchMode === 'regional' && (
                <div className="h-full grid grid-cols-1 sm:grid-cols-2 lg:grid-rows-5 gap-2 lg:overflow-hidden">
                  {regionalRaces.map((race) => {
                    const unlocked = race.tier <= regionalProgress.highestUnlockedTier;
                    const stat = regionalProgress.races[race.tier];
                    const won = Boolean(stat && stat.wins > 0);
                    const isSelected = activeRegionalRace.tier === race.tier;
                    const styleMeta = getTierVisualStyle(race.tier);

                    return (
                      <button
                        key={race.id}
                        type="button"
                        onClick={() => {
                          playUiSound('nav', 0.35, false);
                          setSelectedRegionalTier(race.tier);
                        }}
                        className={`clay-press px-3 py-2 rounded-2xl text-left flex flex-col justify-between min-h-[54px] lg:min-h-0 overflow-hidden ${
                          isSelected
                            ? 'clay-btn-amber'
                            : unlocked
                              ? 'clay-card-soft hover:brightness-[1.02]'
                              : 'clay-inset opacity-60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-[10px] font-mono font-extrabold flex items-center gap-1.5 truncate ${isSelected ? 'text-amber-950' : styleMeta.text}`}>
                            <span className={`w-2 h-2 rounded-full shrink-0 ${styleMeta.dotColor}`} />
                            <span>S{race.tier} · {race.difficultyLabel}</span>
                          </span>
                          {won ? (
                            <Trophy className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          ) : stat ? (
                            <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                          ) : !unlocked ? (
                            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          ) : (
                            <span className={`text-[10px] font-mono font-bold ${isSelected ? 'text-amber-950' : 'text-amber-700'}`}>
                              +{race.rewardTokens}
                            </span>
                          )}
                        </div>
                        <div className="font-display-turf font-black italic text-sm text-slate-900 leading-tight truncate">
                          {race.raceName}
                        </div>
                        <div className={`flex items-center justify-between text-[10px] font-mono tabular-nums ${isSelected ? 'text-amber-950/85 font-semibold' : 'text-slate-600'}`}>
                          <span>{race.distanceMeters}m · {SURFACE_TR[race.surface]}</span>
                          <span>%{Math.round(race.aiDifficulty * 100)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {rightTab === 'races' && launchMode === 'career' && (
                <div className="h-full flex flex-col gap-2 lg:overflow-hidden">
                  <div className="shrink-0 flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
                      {(
                        [
                          { id: 'all', label: `Tümü (${CAREER_STAGES.length})` },
                          { id: 'acik', label: 'A2–A3' },
                          { id: 'grup', label: 'G1–G3' },
                          { id: 'enternasyonal', label: 'INT' },
                        ] as { id: MapFilter; label: string }[]
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            playUiSound('tab', 0.35, false);
                            setFilter(f.id);
                            setCareerPage(0);
                          }}
                          className={`clay-press min-h-[34px] px-2.5 rounded-xl text-[10.5px] font-extrabold whitespace-nowrap ${
                            filter === f.id
                              ? 'clay-btn-amber'
                              : 'clay-btn-cream text-slate-700'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {totalCareerPages > 1 && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={safeCareerPage === 0}
                          onClick={() => {
                            playUiSound('tab', 0.35, false);
                            setCareerPage((p) => Math.max(0, p - 1));
                          }}
                          className="clay-btn-cream clay-press min-h-[34px] px-2 rounded-xl disabled:opacity-40"
                        >
                          <ChevronLeft className="w-3.5 h-3.5 text-amber-600" />
                        </button>
                        <span className="font-mono text-[10.5px] font-bold text-slate-700 px-1">
                          {safeCareerPage + 1}/{totalCareerPages}
                        </span>
                        <button
                          type="button"
                          disabled={safeCareerPage >= totalCareerPages - 1}
                          onClick={() => {
                            playUiSound('tab', 0.35, false);
                            setCareerPage((p) => Math.min(totalCareerPages - 1, p + 1));
                          }}
                          className="clay-btn-cream clay-press min-h-[34px] px-2 rounded-xl disabled:opacity-40"
                        >
                          <ChevronRight className="w-3.5 h-3.5 text-amber-600" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-rows-3 gap-2 lg:overflow-hidden">
                    {pagedCareerStages.map((stage) => {
                      const unlocked = stage.level <= save.highestUnlockedStage;
                      const cleared = save.clearedStages[stage.level];
                      const hippo = HIPPODROMES.find((h) => h.id === stage.hippodromeId) ?? HIPPODROMES[0];
                      const cat = getCategoryMeta(stage);
                      const isSelected = selectedLevel === stage.level;

                      return (
                        <button
                          key={stage.level}
                          type="button"
                          onClick={() => {
                            playUiSound('nav', 0.35, false);
                            handleSelectStageCard(stage);
                          }}
                          className={`clay-press p-2.5 rounded-2xl text-left flex flex-col justify-between min-h-[82px] lg:min-h-0 overflow-hidden ${
                            isSelected
                              ? 'clay-btn-amber'
                              : unlocked
                                ? 'clay-card-soft hover:brightness-[1.02]'
                                : 'clay-inset opacity-60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 text-[10px] font-mono">
                                <span className={`font-extrabold ${isSelected ? 'text-amber-950' : 'text-amber-700'}`}>E{stage.level}</span>
                                <span className={`font-extrabold ${isSelected ? 'text-amber-950' : cat.textColor}`}>{cat.code}</span>
                                <span className={`truncate ${isSelected ? 'text-amber-950/80' : 'text-slate-600'}`}>{hippo.city}</span>
                              </div>
                              <div className="font-display-turf font-black italic text-base text-slate-900 truncate mt-0.5">
                                {stage.raceName}
                              </div>
                            </div>
                            {cleared?.trophyWon ? (
                              <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
                            ) : cleared ? (
                              <Check className="w-4 h-4 text-sky-600 shrink-0" />
                            ) : !unlocked ? (
                              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            ) : null}
                          </div>

                          <div className={`flex items-center justify-between text-[10px] font-mono border-t pt-1 ${isSelected ? 'border-amber-700/20 text-amber-950' : 'border-sky-100 text-slate-600'}`}>
                            <span>{stage.distanceMeters}m · {SURFACE_TR[stage.surface]}</span>
                            <span className={`font-extrabold ${isSelected ? 'text-amber-950' : 'text-amber-700'}`}>+{stage.purseTokens ?? 70}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {rightTab === 'races' && launchMode === 'city_custom' && (
                <div className="h-full clay-card-soft p-3.5 flex flex-col justify-between gap-3 text-xs lg:overflow-hidden">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-emerald-700 flex items-center gap-1.5">
                      <SlidersHorizontal className="w-4 h-4" />
                      {selectedHippo.city} Özel Pist & Mesafe Ayarı
                    </span>
                    <span className="font-mono font-bold text-slate-600 tabular-nums">
                      Zorluk %{Math.round(customDifficulty * 100)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['turf', 'dirt', 'synthetic'] as SurfaceType[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setCustomSurface(s)}
                        className={`clay-press min-h-[44px] rounded-xl font-extrabold ${
                          customSurface === s
                            ? 'clay-btn-emerald'
                            : 'clay-btn-cream text-slate-700'
                        }`}
                      >
                        {SURFACE_TR[s]}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-bold text-slate-600">Yarış Mesafesi</span>
                      <select
                        value={customDistance}
                        onChange={(e) => setCustomDistance(Number(e.target.value))}
                        aria-label="Özel yarış mesafesi"
                        className="min-h-[44px] px-3 rounded-xl bg-white border-2 border-sky-200 text-slate-900 font-mono font-bold shadow-sm"
                      >
                        {[1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600].map((d) => (
                          <option key={d} value={d}>
                            {d} Metre
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-bold text-slate-600">Rakip Zorluğu</span>
                      <select
                        value={customDifficulty}
                        onChange={(e) => setCustomDifficulty(Number(e.target.value))}
                        aria-label="Özel yarış zorluğu"
                        className="min-h-[44px] px-3 rounded-xl bg-white border-2 border-sky-200 text-slate-900 font-bold shadow-sm"
                      >
                        <option value={0.6}>Orta Tempo (%60)</option>
                        <option value={0.75}>Zorlu (%75)</option>
                        <option value={0.85}>Usta (%85)</option>
                        <option value={0.95}>Şampiyon (%95)</option>
                      </select>
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                    {selectedHippo.description} · Pist turu{' '}
                    {courseFor(selectedHippo, effectiveSurface).trackLengthMeters} m
                  </p>
                </div>
              )}

              {rightTab === 'prefs' && (
                <div className="h-full flex flex-col justify-between gap-2.5 lg:overflow-hidden text-xs">
                  {/* Active Team Quick Selector */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                        <span>Safkan</span>
                      </span>
                      <select
                        value={activeHorse.id}
                        onChange={(e) => onSelectTeam(e.target.value, activeJockey.id)}
                        className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-white border-2 border-sky-200 text-slate-900 font-bold shadow-sm"
                      >
                        {HORSES.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name} ({h.stats.speed}H/{h.stats.stamina}D)
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1">
                        <User className="w-3.5 h-3.5 text-sky-600" />
                        <span>Jokey</span>
                      </span>
                      <select
                        value={activeJockey.id}
                        onChange={(e) => onSelectTeam(activeHorse.id, e.target.value)}
                        className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-white border-2 border-sky-200 text-slate-900 font-bold shadow-sm"
                      >
                        {JOCKEYS.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.name} ({j.specialtyLabel})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Stakes Tier */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-extrabold text-slate-800 flex items-center gap-1">
                        <Shield className="w-3.5 h-3.5 text-amber-600" />
                        Yarış İddiası
                      </span>
                      <span className="font-mono text-amber-700 font-extrabold tabular-nums">
                        Çarpan {rewardMult.toFixed(2)}×
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {STAKES_OPTIONS.map((opt) => {
                        const active = stakesTier === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setStakesTier(opt.id)}
                            className={`clay-press min-h-[44px] px-2.5 py-1.5 rounded-xl text-left flex flex-col justify-center ${
                              active
                                ? 'clay-btn-amber'
                                : 'clay-card-soft text-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 text-[10.5px] font-extrabold">
                              <span className="truncate">{opt.label.split(' ')[0]}</span>
                              <span className={`font-mono ${active ? 'text-amber-950' : 'text-amber-700'}`}>{opt.multLabel}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Random Gate Kura */}
                  <div className="clay-card-soft p-2.5 rounded-2xl flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-slate-900 flex items-center gap-1.5">
                        <Compass className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        <span>Start Kulvar Kurası (1–{opponentCount + 1})</span>
                      </div>
                      <span className="text-[10.5px] text-slate-600 font-mono tabular-nums">
                        Kura #{kuraSeed}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setKuraSeed((s) => ((s * 1664525 + 1013904223) >>> 0) % 89000 + 10000)
                      }
                      className="clay-btn-sky clay-press min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Kura Yenile</span>
                    </button>
                  </div>

                  {/* Tactical Start & Pace Briefing */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-extrabold text-slate-800 flex items-center gap-1">
                      <Zap className="w-3.5 h-3.5 text-emerald-600" />
                      Koşu Taktiği
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {TACTIC_OPTIONS.map((t) => {
                        const active = tacticalBriefing === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setTacticalBriefing(t.id)}
                            className={`clay-press min-h-[40px] px-2 py-1 rounded-xl text-center flex flex-col items-center justify-center ${
                              active
                                ? 'clay-btn-emerald'
                                : 'clay-btn-cream text-slate-700'
                            }`}
                          >
                            <span className="text-[10.5px] font-extrabold truncate">{t.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Seasonal Climate & Field Size */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <div className="sm:col-span-8 flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-extrabold text-slate-800 flex items-center gap-1">
                          <Thermometer className="w-3.5 h-3.5 text-amber-600" />
                          Mevsim & İklim
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setKuraSeed((s) => ((s * 22695477 + 1) >>> 0) % 89000 + 10000)
                          }
                          className="text-[10.5px] font-extrabold text-amber-700 hover:text-amber-800 flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Hava Çek</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {SEASON_LIST.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setSeason(s)}
                            className={`clay-press min-h-[34px] px-1 rounded-xl text-[10px] font-extrabold ${
                              season === s
                                ? 'clay-btn-amber'
                                : 'clay-btn-cream text-slate-700'
                            }`}
                          >
                            {SEASON_LABELS[s]}
                          </button>
                        ))}
                      </div>
                      <div className="clay-inset px-2.5 py-1.5 rounded-xl flex items-center justify-between text-[10.5px] font-semibold">
                        <span className="flex items-center gap-1 text-slate-800 truncate">
                          {effectiveWeather === 'heavy_rain' || effectiveWeather === 'light_rain' ? (
                            <CloudRain className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                          ) : effectiveWeather === 'foggy' || effectiveWeather === 'overcast' ? (
                            <CloudFog className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                          ) : effectiveWeather === 'night' ? (
                            <Moon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          ) : effectiveWeather === 'sunset' ? (
                            <Sunset className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                          ) : effectiveWeather === 'windy' ? (
                            <Wind className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                          ) : (
                            <Sun className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          )}
                          {WEATHER_TR[effectiveWeather]} · {seasonalRoll.tempC}°C
                        </span>
                        <span className="font-extrabold text-sky-700 flex items-center gap-0.5 shrink-0">
                          <Droplets className="w-3.5 h-3.5" />
                          {TRACK_CONDITION_LABELS[effectiveTrackCondition]}
                        </span>
                      </div>
                    </div>

                    <div className="sm:col-span-4 flex flex-col gap-1">
                      <span className="text-[11px] font-extrabold text-slate-800 flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-slate-600" />
                        Saha
                      </span>
                      <div className="grid grid-cols-3 gap-1 flex-1">
                        {[5, 7, 9].map((opp) => (
                          <button
                            key={opp}
                            type="button"
                            onClick={() => setOpponentCount(opp)}
                            className={`clay-press min-h-[38px] rounded-xl font-mono font-extrabold text-xs tabular-nums ${
                              opponentCount === opp
                                ? 'clay-btn-amber'
                                : 'clay-btn-cream text-slate-700'
                            }`}
                          >
                            {opp + 1}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {rightTab === 'matchup' && (
                <div className="h-full flex flex-col justify-between gap-2.5 lg:overflow-hidden text-xs">
                  <div className="clay-card-soft p-3.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                        <Gauge className="w-4 h-4 text-amber-600" />
                        Eşleşme Gücü:{' '}
                        <strong className="font-mono text-slate-900 tabular-nums">{perf.overallScore}/100</strong>
                      </span>
                      <span className={`font-extrabold ${verdictColor}`}>{perf.verdictLabel}</span>
                    </div>

                    <div className="relative h-3 rounded-full clay-inset overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          perf.verdict === 'favori'
                            ? 'bg-emerald-500'
                            : perf.verdict === 'rekabetci'
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                        }`}
                        style={{ width: `${perf.overallScore}%` }}
                      />
                      <div
                        className="absolute inset-y-0 w-0.5 bg-slate-900"
                        style={{ left: `${perf.difficultyThreshold}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono font-semibold text-slate-600 tabular-nums">
                      <span>Rakip Ort: {perf.rivalAvgScore} · Zirve: {perf.topRivalScore}</span>
                      <span>Pist Eşiği: {perf.difficultyThreshold}</span>
                    </div>
                  </div>

                  {perf.tags.length > 0 && (
                    <div className="clay-card-soft p-3.5 flex flex-col gap-1.5">
                      <div className="text-[11px] font-extrabold text-slate-800">Pist & İklim Uyum Analizi</div>
                      <div className="flex flex-wrap gap-1.5">
                        {perf.tags.map((t, idx) => (
                          <span
                            key={idx}
                            className={`px-2.5 py-1 rounded-xl text-[10.5px] font-bold border ${
                              t.positive
                                ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                                : 'bg-rose-100 border-rose-300 text-rose-800'
                            }`}
                          >
                            {t.positive ? '+ ' : '− '}
                            {t.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="clay-card-soft p-3.5 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="font-semibold text-slate-700">1. Ödül Tahmini</span>
                      <strong className="text-amber-700">+{previewFirstTokens} Jeton · ~{previewXpEst} XP</strong>
                    </div>
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-slate-600">2. Sıra Ödülü</span>
                      <span className="font-bold text-slate-800">+{previewSecondTokens} Jeton</span>
                    </div>
                    <p className="text-[11px] font-medium text-slate-600 pt-1.5 border-t border-sky-100">
                      {perf.verdictNote}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="hidden lg:block shrink-0">{launchButton}</div>
          </aside>
        </div>
      </div>
      </div>
      {/* On a phone the way into the race stays in reach of the thumb */}
      <div className="lg:hidden shrink-0 short:flex short:items-center short:gap-4 px-3 pt-2 pb-[max(12px,env(safe-area-inset-bottom))] bg-white/90 border-t border-sky-200">
        <p className="mb-1.5 short:mb-0 short:flex-1 text-[14px] font-extrabold text-slate-700 truncate">
          {launchMode === 'regional' ? activeRegionalRace.raceName : launchMode === 'career' ? activeStage.raceName : `${selectedHippo.city} Özel Kupası`}, {effectiveDistance} m {SURFACE_TR[effectiveSurface].toLocaleLowerCase('tr')}
        </p>
        <div className="short:w-[55%]">{launchButton}</div>
      </div>
    </div>
  );
};
