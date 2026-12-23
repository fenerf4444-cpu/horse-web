import React, { useMemo, useState } from 'react';
import { signatureOf } from '../data/signatures';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Flag,
  Lock,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  User,
} from 'lucide-react';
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
import { playUiSound, unlockSharedAudioContext } from '../engine/AudioEngine';
import { evaluatePerformanceScore } from '../engine/PerformanceScoring';
import { applyUpgradesToStats } from '../engine/RaceSimulationEngine';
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
  WeatherType,
} from '../types/game';
import {
  CityCustomRaceConfig,
  computePreferenceRewardMultiplier,
} from './TurkeyCareerMapScreen';

type FlowStep = 1 | 2 | 3;
type RaceTabMode = 'regional' | 'career' | 'custom';

export type SelectedRaceSelection =
  | { kind: 'regional'; race: RegionalRaceDef; prefs: MapRacePreferences }
  | { kind: 'career'; stage: CareerStage; prefs: MapRacePreferences }
  | { kind: 'custom'; config: CityCustomRaceConfig };

interface CascadeRaceFlowProps {
  save: CareerSaveData;
  masterVolume: number;
  selectedHorseId: string;
  selectedJockeyId: string;
  onSelectHorseOnly: (horseId: string) => void;
  onSelectJockeyOnly: (jockeyId: string) => void;
  onLaunchSelection: (
    selection: SelectedRaceSelection,
    horseId: string,
    jockeyId: string
  ) => void;
  onOpenFullMap: () => void;
}

const SURFACE_TR: Record<SurfaceType, string> = {
  turf: 'Çim',
  dirt: 'Kum',
  synthetic: 'Sentetik',
};

const STYLE_TR = {
  front_runner: 'Önde Kaçan',
  stalker: 'Takipçi',
  balanced: 'Dengeli',
  closer: 'Son Düzlükçü',
};

const DISTANCES = [1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400];
const SEASONS: SeasonType[] = ['ilkbahar', 'yaz', 'sonbahar', 'kis'];

function getPreferredSurface(hippo: HippodromeConfig): SurfaceType {
  const firstStage = CAREER_STAGES.find((s) => s.hippodromeId === hippo.id);
  return firstStage?.surface ?? 'turf';
}

export const CascadeRaceFlow: React.FC<CascadeRaceFlowProps> = ({
  save,
  masterVolume,
  selectedHorseId,
  selectedJockeyId,
  onSelectHorseOnly,
  onSelectJockeyOnly,
  onLaunchSelection,
  onOpenFullMap,
}) => {
  const [step, setStep] = useState<FlowStep>(1);
  const [selectedHippoId, setSelectedHippoId] = useState<string>(() => {
    const nextStage =
      CAREER_STAGES.find((s) => s.level === save.highestUnlockedStage) ?? CAREER_STAGES[0];
    return nextStage.hippodromeId;
  });
  const [raceTab, setRaceTab] = useState<RaceTabMode>('regional');

  // Shared weather & stakes preferences for Step 2
  const [season, setSeason] = useState<SeasonType>('ilkbahar');
  const [kuraSeed, setKuraSeed] = useState<number>(() => Math.floor((Date.now() % 89000) + 10000));
  const [stakesTier, setStakesTier] = useState<StakesTier>('standard');
  const [prefsOpen, setPrefsOpen] = useState(false);

  // Custom city race options
  const [customSurface, setCustomSurface] = useState<SurfaceType>(() =>
    getPreferredSurface(HIPPODROMES[0])
  );
  const [customDistance, setCustomDistance] = useState<number>(1600);
  const [customDifficulty, setCustomDifficulty] = useState<number>(0.78);

  const [chosenSelection, setChosenSelection] = useState<SelectedRaceSelection | null>(null);

  const selectedHippo = useMemo(
    () => HIPPODROMES.find((h) => h.id === selectedHippoId) ?? HIPPODROMES[0],
    [selectedHippoId]
  );

  const regionalRaces = useMemo(
    () => getRegionalRaces(selectedHippo.id),
    [selectedHippo.id]
  );
  const regionalProg = useMemo(
    () => getRegionalProgress(save, selectedHippo.id),
    [save, selectedHippo.id]
  );
  const cityCareerStages = useMemo(
    () => CAREER_STAGES.filter((s) => s.hippodromeId === selectedHippo.id),
    [selectedHippo.id]
  );

  const seasonalRoll = useMemo(
    () => rollSeasonalWeather(selectedHippo.id, season, kuraSeed),
    [selectedHippo.id, season, kuraSeed]
  );

  const buildPreferences = (officialWeather: WeatherType): MapRacePreferences => ({
    gatePreference: 'auto',
    weatherOverride: 'official',
    rolledWeather: seasonalRoll.weather ?? officialWeather,
    trackCondition: seasonalRoll.trackCondition,
    season,
    kuraSeed,
    stakesTier,
    tacticalBriefing: 'balanced',
    opponentCount: 9,
  });

  const handlePickCity = (hippo: HippodromeConfig) => {
    playUiSound('confirm', masterVolume, false);
    setSelectedHippoId(hippo.id);
    setCustomSurface(getPreferredSurface(hippo));
    setChosenSelection(null);
    const hasCareer = CAREER_STAGES.some(
      (s) => s.hippodromeId === hippo.id && s.level <= save.highestUnlockedStage
    );
    setRaceTab(hasCareer ? 'regional' : 'regional');
    setStep(2);
  };

  const handlePickRegionalRace = (race: RegionalRaceDef) => {
    playUiSound('confirm', masterVolume, false);
    const prefs = buildPreferences(race.weather);
    setChosenSelection({ kind: 'regional', race, prefs });
    setStep(3);
  };

  const handlePickCareerStage = (stage: CareerStage) => {
    playUiSound('confirm', masterVolume, false);
    const prefs = buildPreferences(stage.weather);
    setChosenSelection({ kind: 'career', stage, prefs });
    setStep(3);
  };

  const handlePickCustomRace = () => {
    playUiSound('confirm', masterVolume, false);
    const prefs = buildPreferences(seasonalRoll.weather);
    const config: CityCustomRaceConfig = {
      hippodromeId: selectedHippo.id,
      raceName: `${selectedHippo.city} Özel Koşusu`,
      surface: customSurface,
      distanceMeters: customDistance,
      weather: seasonalRoll.weather,
      difficulty: customDifficulty,
      preferences: prefs,
    };
    setChosenSelection({ kind: 'custom', config });
    setStep(3);
  };

  // Resolve active race context for Step 2 summary & Step 3 performance preview
  const raceContext = useMemo(() => {
    if (!chosenSelection) {
      return {
        label: 'Koşu Seçilmedi',
        surface: customSurface,
        distanceMeters: customDistance,
        weather: seasonalRoll.weather,
        trackCondition: seasonalRoll.trackCondition,
        aiDifficulty: 0.78,
        stageLevel: undefined as number | undefined,
        stakesTier,
        rewardMult: computePreferenceRewardMultiplier(
          stakesTier,
          seasonalRoll.weather,
          'sunny',
          seasonalRoll.trackCondition
        ),
      };
    }
    if (chosenSelection.kind === 'regional') {
      const r = chosenSelection.race;
      return {
        label: `${r.raceName} · ${r.distanceMeters}m ${SURFACE_TR[r.surface]}`,
        surface: r.surface,
        distanceMeters: r.distanceMeters,
        weather: chosenSelection.prefs.rolledWeather ?? r.weather,
        trackCondition: chosenSelection.prefs.trackCondition,
        aiDifficulty: r.aiDifficulty,
        stageLevel: r.tier,
        stakesTier: chosenSelection.prefs.stakesTier,
        rewardMult: computePreferenceRewardMultiplier(
          chosenSelection.prefs.stakesTier,
          chosenSelection.prefs.rolledWeather ?? r.weather,
          r.weather,
          chosenSelection.prefs.trackCondition
        ),
      };
    }
    if (chosenSelection.kind === 'career') {
      const s = chosenSelection.stage;
      return {
        label: `Etap ${s.level}: ${s.raceName} · ${s.distanceMeters}m ${SURFACE_TR[s.surface]}`,
        surface: s.surface,
        distanceMeters: s.distanceMeters,
        weather: chosenSelection.prefs.rolledWeather ?? s.weather,
        trackCondition: chosenSelection.prefs.trackCondition,
        aiDifficulty: s.aiDifficulty,
        stageLevel: s.level,
        stakesTier: chosenSelection.prefs.stakesTier,
        rewardMult: computePreferenceRewardMultiplier(
          chosenSelection.prefs.stakesTier,
          chosenSelection.prefs.rolledWeather ?? s.weather,
          s.weather,
          chosenSelection.prefs.trackCondition
        ),
      };
    }
    const c = chosenSelection.config;
    return {
      label: `${c.raceName} · ${c.distanceMeters}m ${SURFACE_TR[c.surface]}`,
      surface: c.surface,
      distanceMeters: c.distanceMeters,
      weather: c.weather,
      trackCondition: c.preferences.trackCondition,
      aiDifficulty: c.difficulty,
      stageLevel: undefined,
      stakesTier: c.preferences.stakesTier,
      rewardMult: computePreferenceRewardMultiplier(
        c.preferences.stakesTier,
        c.weather,
        'sunny',
        c.preferences.trackCondition
      ),
    };
  }, [chosenSelection, customSurface, customDistance, seasonalRoll, stakesTier]);

  const jumpToStep = (target: FlowStep) => {
    if (target > step && !(target === 3 && chosenSelection)) return;
    playUiSound('nav', masterVolume, false);
    setStep(target);
  };

  return (
    <div className="w-full flex flex-col gap-2.5 min-h-0">
      {/* Guided 3-Step Breadcrumb Strip */}
      <div className="clay-card px-3 py-2 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => jumpToStep(1)}
            className={`min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              step === 1
                ? 'clay-btn-amber'
                : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
            }`}
          >
            {step > 1 ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <span>1.</span>}
            <span>Şehir</span>
          </button>

          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />

          <button
            type="button"
            disabled={step < 2}
            onClick={() => jumpToStep(2)}
            className={`min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              step === 2
                ? 'clay-btn-amber'
                : step > 2
                  ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                  : 'bg-slate-200/75 text-slate-400 cursor-not-allowed'
            }`}
          >
            {step > 2 ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <span>2.</span>}
            <span>Koşu</span>
          </button>

          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />

          <button
            type="button"
            disabled={!chosenSelection}
            onClick={() => jumpToStep(3)}
            className={`min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              step === 3
                ? 'clay-btn-emerald'
                : 'bg-slate-200/75 text-slate-400 cursor-not-allowed'
            }`}
          >
            <span>3.</span>
            <span>At & Başla</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenFullMap}
          className="min-h-[36px] px-2.5 py-1 clay-btn-sky clay-press text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
          title="İnteraktif Türkiye Haritası"
        >
          <Compass className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Harita</span>
        </button>
      </div>

      {/* STEP 1: ŞEHİR SEÇ */}
      {step > 1 ? (
        <div className="clay-card-soft px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 compact:hidden">
          <div className="min-w-0 flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-black flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </span>
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wide">
                1. Şehir
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                {selectedHippo.city} · {selectedHippo.name}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => jumpToStep(1)}
            className="min-h-[38px] px-3 py-1.5 clay-btn-cream clay-press text-xs font-extrabold shrink-0"
          >
            Değiştir
          </button>
        </div>
      ) : (
        <section className="anim-tab-panel clay-card p-3.5 sm:p-4 flex flex-col gap-3 min-h-0 flex-1 overflow-hidden">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                <span>Adım 1 / 3</span>
              </div>
              <h2 className="font-display-turf font-black italic text-2xl sm:text-3xl text-slate-900 leading-none mt-0.5">
                ŞEHİR SEÇ
              </h2>
            </div>
            <span className="text-xs font-semibold text-slate-500">
              11 Türkiye Hipodromu
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-1 grid auto-rows-max content-start grid-cols-1 sm:grid-cols-2 gap-2">
            {HIPPODROMES.map((hippo) => {
              const prog = getRegionalProgress(save, hippo.id);
              const wins = Object.values(prog.races).filter((r) => r.wins > 0).length;
              const prefSurf = getPreferredSurface(hippo);
              const hasUnlockedCareer = CAREER_STAGES.some(
                (s) => s.hippodromeId === hippo.id && s.level <= save.highestUnlockedStage
              );
              const isLastPicked = hippo.id === selectedHippoId;

              return (
                <button
                  key={hippo.id}
                  type="button"
                  onClick={() => handlePickCity(hippo)}
                  className={`min-h-[68px] p-3 text-left clay-press flex items-center justify-between gap-2 ${
                    isLastPicked ? 'clay-btn-cream ring-2 ring-amber-400' : 'clay-btn-cream'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display-turf font-black italic text-lg text-slate-900 truncate">
                        {hippo.city}
                      </span>
                      {hasUnlockedCareer && (
                        <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] font-bold text-slate-600 truncate">
                      {hippo.name}
                    </div>
                    <div className="mt-0.5 text-[10.5px] font-semibold text-sky-700">
                      {SURFACE_TR[prefSurf]} · {wins}/10 Zafer
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-amber-600 shrink-0" />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* STEP 2: KOŞUYU SEÇ (Açıla açıla ortaya çıkar) */}
      {step === 3 && (
        <div className="clay-card-soft px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 compact:hidden">
          <div className="min-w-0 flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-black flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </span>
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wide">
                2. Koşu · {seasonalRoll.summaryLabel}
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                {raceContext.label}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => jumpToStep(2)}
            className="min-h-[38px] px-3 py-1.5 clay-btn-cream clay-press text-xs font-extrabold shrink-0"
          >
            Değiştir
          </button>
        </div>
      )}

      {step === 2 && (
        <section className="anim-tab-panel clay-card p-3.5 sm:p-4 flex flex-col gap-2.5 min-h-0 flex-1 overflow-hidden">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-sky-700 flex items-center gap-1">
                <Flag className="w-3.5 h-3.5" />
                <span>Adım 2 / 3 · {selectedHippo.city}</span>
              </div>
              <h2 className="font-display-turf font-black italic text-2xl sm:text-3xl text-slate-900 leading-none mt-0.5">
                KOŞUYU SEÇ
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                playUiSound('tab', masterVolume, false);
                setPrefsOpen((o) => !o);
              }}
              className="min-h-[38px] px-2.5 py-1.5 clay-btn-cream clay-press text-[11px] font-extrabold flex items-center gap-1 shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600" />
              <span>Hava & İddia</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${prefsOpen ? 'rotate-180' : ''}`}
              />
            </button>
          </div>

          {prefsOpen && (
            <div className="clay-inset p-2.5 flex flex-col gap-2 shrink-0">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                <span className="truncate">{seasonalRoll.summaryLabel}</span>
                <button
                  type="button"
                  onClick={() => {
                    playUiSound('nav', masterVolume, false);
                    setKuraSeed(Math.floor(Math.random() * 90000) + 10000);
                  }}
                  className="min-h-[32px] px-2.5 py-1 clay-btn-cream clay-press text-[10.5px] font-extrabold flex items-center gap-1 shrink-0"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Hava Kurası</span>
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {SEASONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSeason(s)}
                    className={`min-h-[34px] rounded-xl text-[11px] font-extrabold ${
                      season === s ? 'clay-btn-sky' : 'bg-white/80 text-slate-700'
                    }`}
                  >
                    {SEASON_LABELS[s]}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'standard', label: 'Standart 1.0×' },
                    { id: 'elite', label: 'Elit 1.3×' },
                    { id: 'legendary', label: 'Efsane 1.65×' },
                  ] as const
                ).map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setStakesTier(tier.id)}
                    className={`min-h-[34px] rounded-xl text-[11px] font-extrabold ${
                      stakesTier === tier.id ? 'clay-btn-amber' : 'bg-white/80 text-slate-700'
                    }`}
                  >
                    {tier.label}
                  </button>
                ))}
              </div>
              <div className="text-[10.5px] font-semibold text-slate-600">
                Pist Durumu: {TRACK_CONDITION_LABELS[seasonalRoll.trackCondition]}
              </div>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 clay-inset p-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                playUiSound('tab', masterVolume, false);
                setRaceTab('regional');
              }}
              className={`min-h-[36px] rounded-xl text-xs font-extrabold transition-colors ${
                raceTab === 'regional' ? 'clay-btn-amber' : 'text-slate-600'
              }`}
            >
              Bölge Ligi (10)
            </button>
            <button
              type="button"
              onClick={() => {
                playUiSound('tab', masterVolume, false);
                setRaceTab('career');
              }}
              className={`min-h-[36px] rounded-xl text-xs font-extrabold transition-colors ${
                raceTab === 'career' ? 'clay-btn-amber' : 'text-slate-600'
              }`}
            >
              Kariyer ({cityCareerStages.length})
            </button>
            <button
              type="button"
              onClick={() => {
                playUiSound('tab', masterVolume, false);
                setRaceTab('custom');
              }}
              className={`min-h-[36px] rounded-xl text-xs font-extrabold transition-colors ${
                raceTab === 'custom' ? 'clay-btn-amber' : 'text-slate-600'
              }`}
            >
              Özel Pist
            </button>
          </div>

          {/* Race List for City */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
            {raceTab === 'regional' &&
              regionalRaces.map((race) => {
                const unlocked = race.tier <= regionalProg.highestUnlockedTier;
                const stat = regionalProg.races[race.tier];
                const won = Boolean(stat && stat.wins > 0);
                return (
                  <button
                    key={race.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => handlePickRegionalRace(race)}
                    className={`min-h-[58px] p-3 text-left flex items-center justify-between gap-2 ${
                      unlocked
                        ? 'clay-btn-cream clay-press'
                        : 'bg-slate-200/70 rounded-2xl border border-white/60 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-black text-xs text-amber-700">
                          S{race.tier}
                        </span>
                        <span className="font-extrabold text-sm text-slate-900 truncate">
                          {race.raceName}
                        </span>
                        {won && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 stroke-[3]" />}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-600 truncate mt-0.5">
                        {race.distanceMeters}m · {SURFACE_TR[race.surface]} · {race.difficultyLabel} · +
                        {race.rewardTokens} Jeton
                      </div>
                    </div>
                    {unlocked ? (
                      <ChevronRight className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </button>
                );
              })}

            {raceTab === 'career' &&
              (cityCareerStages.length > 0 ? (
                cityCareerStages.map((stage) => {
                  const unlocked = stage.level <= save.highestUnlockedStage;
                  const cleared = save.clearedStages[stage.level];
                  return (
                    <button
                      key={stage.level}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => handlePickCareerStage(stage)}
                      className={`min-h-[60px] p-3 text-left flex items-center justify-between gap-2 ${
                        unlocked
                          ? 'clay-btn-cream clay-press'
                          : 'bg-slate-200/70 rounded-2xl border border-white/60 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-black text-xs text-amber-700">
                            Etap {stage.level}
                          </span>
                          <span className="font-extrabold text-sm text-slate-900 truncate">
                            {stage.raceName}
                          </span>
                          {cleared?.trophyWon && (
                            <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-600 truncate mt-0.5">
                          {stage.distanceMeters}m · {SURFACE_TR[stage.surface]} · +{stage.purseXpBonus} XP
                        </div>
                      </div>
                      {unlocked ? (
                        <ChevronRight className="w-4 h-4 text-amber-600 shrink-0" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>
                  );
                })
              ) : (
                <div className="clay-inset p-4 text-center text-xs font-semibold text-slate-600">
                  {selectedHippo.city} için resmi kariyer etabı yok; <strong>Bölge Ligi</strong> veya{' '}
                  <strong>Özel Pist</strong> seçebilirsin.
                </div>
              ))}

            {raceTab === 'custom' && (
              <div className="clay-card-soft p-3 flex flex-col gap-3">
                <div>
                  <div className="text-[11px] font-extrabold text-slate-700 mb-1.5">Zemin</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['turf', 'dirt', 'synthetic'] as SurfaceType[]).map((surf) => (
                      <button
                        key={surf}
                        type="button"
                        onClick={() => setCustomSurface(surf)}
                        className={`min-h-[40px] rounded-xl text-xs font-extrabold ${
                          customSurface === surf ? 'clay-btn-emerald' : 'clay-btn-cream'
                        }`}
                      >
                        {SURFACE_TR[surf]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-extrabold text-slate-700 mb-1.5">Mesafe</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {DISTANCES.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setCustomDistance(d)}
                        className={`min-h-[38px] rounded-xl text-xs font-mono font-extrabold ${
                          customDistance === d ? 'clay-btn-amber' : 'clay-btn-cream'
                        }`}
                      >
                        {d}m
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-extrabold text-slate-700 mb-1.5">Zorluk</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { label: 'Rahat', val: 0.58 },
                      { label: 'Rekabetçi', val: 0.78 },
                      { label: 'Şampiyon', val: 0.94 },
                    ].map((d) => (
                      <button
                        key={d.label}
                        type="button"
                        onClick={() => setCustomDifficulty(d.val)}
                        className={`min-h-[38px] rounded-xl text-xs font-extrabold ${
                          Math.abs(customDifficulty - d.val) < 0.05
                            ? 'clay-btn-sky'
                            : 'clay-btn-cream'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handlePickCustomRace}
                  className="min-h-[46px] px-4 py-2 clay-btn-amber clay-press font-display-turf font-black text-lg flex items-center justify-center gap-1.5"
                >
                  <span>BU KOŞUYU SEÇ · AT SEÇİMİNE GEÇ</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* STEP 3: ATI SEÇ -> YARIŞ HEMEN BAŞLASIN */}
      {step === 3 && chosenSelection && (
        <section className="anim-tab-panel clay-card p-3.5 sm:p-4 flex flex-col gap-2.5 min-h-0 flex-1 overflow-hidden">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Adım 3 / 3 · Dokun ve Koş!</span>
              </div>
              <h2 className="font-display-turf font-black italic text-2xl sm:text-3xl text-slate-900 leading-none mt-0.5">
                ATINI SEÇ, YARIŞ BAŞLASIN
              </h2>
            </div>
            <span className="text-[11px] font-mono font-extrabold text-amber-700 shrink-0">
              {raceContext.rewardMult.toFixed(2).replace(/\.00$/, '')}× Ödül
            </span>
          </div>

          {/* Compact Jokey Selector Strip */}
          <div className="clay-inset p-2 flex flex-col gap-1.5 shrink-0">
            <div className="flex items-center justify-between text-[10.5px] font-extrabold text-slate-700 px-1">
              <span className="flex items-center gap-1">
                <User className="w-3.5 h-3.5 text-sky-600" />
                <span>Jokey:</span>
              </span>
              <span className="text-sky-700 truncate max-w-[65%]">
                {JOCKEYS.find((j) => j.id === selectedJockeyId)?.specialtyLabel}
              </span>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {JOCKEYS.map((j) => {
                const active = j.id === selectedJockeyId;
                return (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => {
                      playUiSound('tab', masterVolume, false);
                      onSelectJockeyOnly(j.id);
                    }}
                    className={`min-h-[38px] px-2.5 py-1 rounded-xl text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      active ? 'clay-btn-sky' : 'clay-btn-cream'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/80 shrink-0"
                      style={{ backgroundColor: j.silkPrimary }}
                    />
                    <span>{j.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Horse Cards: Tap any horse to immediately launch the race */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-1 grid auto-rows-max content-start grid-cols-1 sm:grid-cols-2 gap-2">
            {HORSES.map((horse) => {
              const upgrades = getHorseUpgrades(save, horse.id);
              const eff = applyUpgradesToStats(horse.stats, upgrades, save.highestUnlockedStage);
              const perf = evaluatePerformanceScore({
                horse,
                upgrades,
                hippodrome: selectedHippo,
                surface: raceContext.surface,
                distanceMeters: raceContext.distanceMeters,
                weather: raceContext.weather,
                trackCondition: raceContext.trackCondition,
                aiDifficulty: raceContext.aiDifficulty,
                stageLevel: raceContext.stageLevel,
                careerTier: save.highestUnlockedStage,
                stakesTier: raceContext.stakesTier,
              });
              const isCurrent = horse.id === selectedHorseId;
              const verdictColor =
                perf.verdict === 'favori'
                  ? 'text-emerald-700'
                  : perf.verdict === 'rekabetci'
                    ? 'text-amber-700'
                    : 'text-rose-700';

              return (
                <button
                  key={horse.id}
                  type="button"
                  onMouseEnter={() => onSelectHorseOnly(horse.id)}
                  onFocus={() => onSelectHorseOnly(horse.id)}
                  onClick={() => {
                    unlockSharedAudioContext();
                    playUiSound('confirm', masterVolume, false);
                    onLaunchSelection(chosenSelection, horse.id, selectedJockeyId);
                  }}
                  className={`min-h-[82px] p-3 text-left clay-press flex flex-col justify-between gap-1.5 ${
                    isCurrent ? 'clay-btn-cream ring-2 ring-emerald-500' : 'clay-btn-cream'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-4 h-4 rounded-full border-2 border-white shadow shrink-0"
                        style={{ backgroundColor: horse.visuals.coatHex }}
                      />
                      <div className="min-w-0">
                        <div className="font-display-turf font-black italic text-lg text-slate-900 truncate leading-none">
                          {horse.name}
                        </div>
                        <div className="text-[10.5px] font-bold text-slate-500 truncate mt-0.5">
                          {horse.morphology.breed === 'ingiliz' ? 'İngiliz' : 'Arap'} ·{' '}
                          {STYLE_TR[horse.style]}
                        </div>
                      </div>
                    </div>

                    <div className={`text-right shrink-0 ${verdictColor}`}>
                      <div className="text-[11px] font-black">{perf.verdictLabel}</div>
                      <div className="text-[10px] font-mono font-bold tabular-nums">
                        {perf.overallScore} Puan
                      </div>
                    </div>
                  </div>

                  <div className="text-[12px] leading-snug font-semibold text-slate-600">
                    <strong className="font-extrabold text-amber-700">{signatureOf(horse).name}.</strong> {signatureOf(horse).how}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 text-[10.5px] font-mono font-extrabold text-slate-700 tabular-nums">
                    <span>
                      H:{Math.round(eff.speed)} D:{Math.round(eff.stamina)} S:{Math.round(eff.sprint)}
                    </span>
                    <span className="text-emerald-700 font-sans font-black flex items-center gap-0.5">
                      <span>Yarışı Başlat</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
