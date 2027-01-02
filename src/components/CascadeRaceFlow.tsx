import { computePreferenceRewardMultiplier } from '../data/rewardMultiplier';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { OnBack } from '../utils/backStack';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Compass,
  Lock,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Trophy,
} from 'lucide-react';
import {
  CAREER_STAGES,
  HIPPODROMES,
  HORSES,
  SEASON_LABELS,
  TRACK_CONDITION_LABELS,
  getRegionalRaces,
  rollSeasonalWeather,
} from '../data/roster';
import { stableHorses } from '../data/stable';
import { playUiSound, unlockSharedAudioContext } from '../engine/AudioEngine';
import { distanceMisfit } from '../engine/pacing';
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
  WeatherType,
} from '../types/game';
import { HorsePicker, Suitability } from './HorsePicker';
import {
  CityCustomRaceConfig,
} from './TurkeyCareerMapScreen';
import './quickRace.css';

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
  /** The horse choice covers the whole screen; the hub steps aside while it is open. */
  onPickingChange: (picking: boolean) => void;
}

const SURFACE_TR: Record<SurfaceType, string> = {
  turf: 'Çim',
  dirt: 'Kum',
  synthetic: 'Sentetik',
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
  onPickingChange,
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
    opponentCount: 9,
  });

  /** The next race that is still to be won, in the town last raced in or the nearest one after it: one touch and it is on. */
  const nextUp = useMemo(() => {
    const last = save.raceHistory[0]?.hippodromeName;
    const from = Math.max(0, HIPPODROMES.findIndex((h) => (last ? h.name === last : h.id === selectedHippoId)));
    for (let i = 0; i < HIPPODROMES.length; i++) {
      const hippo = HIPPODROMES[(from + i) % HIPPODROMES.length];
      const prog = getRegionalProgress(save, hippo.id);
      const race = getRegionalRaces(hippo.id).find((r) => r.tier <= prog.highestUnlockedTier && !prog.races[r.tier]?.wins);
      if (race) return { hippo, race };
    }
    return null;
    // Only when the results change, not with every town that is looked at
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [save]);

  const handlePickCity = (hippo: HippodromeConfig) => {
    playUiSound('confirm', masterVolume, false);
    setSelectedHippoId(hippo.id);
    setCustomSurface(getPreferredSurface(hippo));
    setChosenSelection(null);
    setRaceTab('regional');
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

  const suitabilities = useMemo(() => {
    const out: Record<string, Suitability> = {};
    for (const horse of stableHorses()) {
      const perf = evaluatePerformanceScore({
        horse,
        upgrades: getHorseUpgrades(save, horse.id),
        hippodrome: selectedHippo,
        ...raceContext,
        careerTier: save.highestUnlockedStage,
      });
      const wrongTrip = distanceMisfit(horse.preferredDistances, raceContext.distanceMeters) !== 0;
      if (wrongTrip && perf.verdict !== 'zorlu') {
        out[horse.id] = { tone: 'mid', label: 'Mesafesi değil' };
        continue;
      }
      out[horse.id] = {
        tone: perf.verdict === 'favori' ? 'good' : perf.verdict === 'rekabetci' ? 'mid' : 'bad',
        label: perf.verdictLabel,
      };
    }
    return out;
  }, [save, selectedHippo, raceContext]);

  const picking = step === 3;
  useEffect(() => {
    onPickingChange(picking);
    return () => onPickingChange(false);
  }, [picking, onPickingChange]);
  const backToRaces = useCallback(() => {
    playUiSound('back', masterVolume, false);
    setStep(2);
  }, [masterVolume]);

  const jumpToStep = (target: FlowStep) => {
    if (target > step && !(target === 3 && chosenSelection)) return;
    playUiSound('nav', masterVolume, false);
    setStep(target);
  };

  return (
    <div className="qr-flow">
      {step > 1 && <OnBack run={() => (step === 3 ? backToRaces() : jumpToStep(1))} />}
      <div className="qr-steps" role="img" aria-label={`Adım ${step}, toplam 3`}>{[1, 2, 3].map((n) => <i key={n} className={n <= step ? 'on' : ''} />)}</div>

      {step === 1 ? (
        <>
          <div className="qr-head">
            <div><h2>Şehrini seç</h2><p>Sonra koşu, sonra at</p></div>
            <button type="button" onClick={onOpenFullMap}><Compass /> Harita</button>
          </div>
          <div className="qr-list">
            {nextUp && (
              <button type="button" className="qr-row next" onClick={() => { setSelectedHippoId(nextUp.hippo.id); handlePickRegionalRace(nextUp.race); }}>
                <i><Play fill="currentColor" /></i>
                <span><strong>{nextUp.race.raceName}</strong><small>Sıradaki koşun: {nextUp.hippo.city}, {nextUp.race.distanceMeters} m {SURFACE_TR[nextUp.race.surface].toLocaleLowerCase('tr')}</small></span>
                <ChevronRight />
              </button>
            )}
            {HIPPODROMES.map((hippo) => {
              const wins = Object.values(getRegionalProgress(save, hippo.id).races).filter((r) => r.wins > 0).length;
              return (
                <button key={hippo.id} type="button" className="qr-row" onClick={() => handlePickCity(hippo)}>
                  <span><strong>{hippo.city}</strong><small>{hippo.name}, {SURFACE_TR[getPreferredSurface(hippo)].toLocaleLowerCase('tr')}</small></span>
                  <em aria-label={`${wins} zafer, 10 koşu`}>{wins}/10</em>
                  <ChevronRight />
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="qr-head">
            <button type="button" aria-label="Şehirlere dön" onClick={() => jumpToStep(1)}><ArrowLeft /></button>
            <div><h2>{selectedHippo.city}</h2><p>{seasonalRoll.summaryLabel}</p></div>
            <button type="button" aria-expanded={prefsOpen} onClick={() => { playUiSound('tab', masterVolume, false); setPrefsOpen((o) => !o); }}><SlidersHorizontal /> Hava</button>
          </div>
          {prefsOpen && (
            <div className="qr-prefs">
              <p><span>Pist: {TRACK_CONDITION_LABELS[seasonalRoll.trackCondition]}</span>
                <button type="button" onClick={() => { playUiSound('nav', masterVolume, false); setKuraSeed(Math.floor(Math.random() * 90000) + 10000); }}><RefreshCw /> Havayı değiştir</button></p>
              <div className="qr-seg" role="group" aria-label="Mevsim">
                {SEASONS.map((v) => <button key={v} type="button" aria-pressed={season === v} onClick={() => setSeason(v)}>{SEASON_LABELS[v]}</button>)}
              </div>
              <div className="qr-seg" role="group" aria-label="İddia">
                {([['standard', 'Standart 1×'], ['elite', 'Elit 1,3×'], ['legendary', 'Efsane 1,65×']] as [StakesTier, string][]).map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={stakesTier === id} onClick={() => setStakesTier(id)}>{label}</button>
                ))}
              </div>
            </div>
          )}
          <div className="qr-seg" role="group" aria-label="Koşu türü">
            {([['regional', 'Bölge ligi'], ['career', `Kariyer (${cityCareerStages.length})`], ['custom', 'Özel koşu']] as [RaceTabMode, string][]).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={raceTab === id} onClick={() => { playUiSound('tab', masterVolume, false); setRaceTab(id); }}>{label}</button>
            ))}
          </div>
          <div className="qr-list" key={raceTab}>
            {raceTab === 'regional' && regionalRaces.map((race) => {
              const unlocked = race.tier <= regionalProg.highestUnlockedTier;
              const won = (regionalProg.races[race.tier]?.wins ?? 0) > 0;
              return (
                <button key={race.id} type="button" disabled={!unlocked} className={`qr-row ${won ? 'won' : ''}`} onClick={() => handlePickRegionalRace(race)}>
                  <b>{won ? <Check aria-label="Kazanıldı" /> : race.tier}</b>
                  <span><strong>{race.raceName}</strong><small>{race.distanceMeters} m {SURFACE_TR[race.surface].toLocaleLowerCase('tr')}, {race.difficultyLabel}</small></span>
                  <em>+{race.rewardTokens}</em>
                  {unlocked ? <ChevronRight /> : <Lock aria-label="Kilitli" />}
                </button>
              );
            })}
            {raceTab === 'career' && cityCareerStages.map((stage) => {
              const unlocked = stage.level <= save.highestUnlockedStage;
              const won = !!save.clearedStages[stage.level]?.trophyWon;
              return (
                <button key={stage.level} type="button" disabled={!unlocked} className={`qr-row ${won ? 'won' : ''}`} onClick={() => handlePickCareerStage(stage)}>
                  <b>{won ? <Trophy aria-label="Kupa kazanıldı" /> : stage.level}</b>
                  <span><strong>{stage.raceName}</strong><small>{stage.distanceMeters} m {SURFACE_TR[stage.surface].toLocaleLowerCase('tr')}</small></span>
                  <em>+{stage.purseXpBonus} XP</em>
                  {unlocked ? <ChevronRight /> : <Lock aria-label="Kilitli" />}
                </button>
              );
            })}
            {raceTab === 'career' && cityCareerStages.length === 0 && <p className="qr-empty">{selectedHippo.city} için kariyer etabı yok. Bölge ligini ya da özel koşuyu seçebilirsin.</p>}
            {raceTab === 'custom' && (
              <div className="qr-form">
                <section><h3>Zemin</h3><div className="qr-seg">
                  {(['turf', 'dirt', 'synthetic'] as SurfaceType[]).map((v) => <button key={v} type="button" aria-pressed={customSurface === v} onClick={() => setCustomSurface(v)}>{SURFACE_TR[v]}</button>)}
                </div></section>
                <section><h3>Mesafe</h3><div className="qr-seg four">
                  {DISTANCES.map((d) => <button key={d} type="button" aria-pressed={customDistance === d} onClick={() => setCustomDistance(d)}>{d} m</button>)}
                </div></section>
                <section><h3>Zorluk</h3><div className="qr-seg">
                  {([['Rahat', 0.58], ['Rekabetçi', 0.78], ['Şampiyon', 0.94]] as [string, number][]).map(([label, v]) => <button key={label} type="button" aria-pressed={Math.abs(customDifficulty - v) < 0.05} onClick={() => setCustomDifficulty(v)}>{label}</button>)}
                </div></section>
                <button type="button" className="qr-go" onClick={handlePickCustomRace}>Atını seç <ChevronRight /></button>
              </div>
            )}
          </div>
        </>
      )}

      {/* STEP 3: at seçimi bütün ekranı kullanır */}
      {step === 3 &&
        chosenSelection &&
        createPortal(
          <HorsePicker
            save={save}
            masterVolume={masterVolume}
            horseId={selectedHorseId}
            jockeyId={selectedJockeyId}
            title="Atını seç"
            subtitle={raceContext.label}
            cta="Yarışa başla"
            race={{ ...raceContext, going: raceContext.trackCondition, seed: kuraSeed }}
            suitability={(horse) => suitabilities[horse.id]}
            onHorse={onSelectHorseOnly}
            onJockey={onSelectJockeyOnly}
            onBack={backToRaces}
            onConfirm={() => {
              unlockSharedAudioContext();
              playUiSound('confirm', masterVolume, false);
              onLaunchSelection(chosenSelection, selectedHorseId, selectedJockeyId);
            }}
          />,
          document.body
        )}
    </div>
  );
};
