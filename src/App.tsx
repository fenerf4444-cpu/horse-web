import { lazyPart, warmUp } from './utils/lazyPart';
import { AD_TOKENS } from './data/adTokens';
import { setHaptics } from './utils/haptics';
import { breakBetweenRaces, countRace, startAds, useAds, watchForReward } from './utils/ads';
import { connectPhone, IS_APP, leaveApp, onSignedIn } from './utils/platform';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { wearing } from './data/legends';
import { inOwnColours } from './engine/silkNames';
import { OnBack, useRootBack } from './utils/backStack';
import {
  Award,
  BarChart3,
  Camera,
  Check,
  Clapperboard,
  Mic,
  ChevronLeft,
  ChevronRight,
  Coins,
  Flag,
  Gift,
  GraduationCap,
  Home,
  Image as ImageIcon,
  Lock,
  MapPin,
  Play,
  PlusCircle,
  Radio,
  RotateCcw,
  Settings,
  Shield,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  User,
  Volume2,
  X,
  Users,
  CalendarDays,
} from 'lucide-react';
import { CinematicIntroOverlay } from './components/CinematicIntroOverlay';
import { CAREER_STAGES, HIPPODROMES, HORSES, JOCKEYS, getRegionalRaces } from './data/roster';
import { formatRaceTime } from './utils/timeFormat';
import type { HudSnapshot, RaceControllerHandle } from './components/RaceCanvas3D';
import type { FilmMaker } from './components/ShareClip';
import { clipCaption } from './engine/raceNewspaper';
import { ControlsPanel, RaceViewPanel } from './components/ControlsPanel';
import { SoundPanel } from './components/SoundPanel';
import { ReplayHud as ReplayState } from './engine/ReplayStage';
import type { CityCustomRaceConfig } from './components/TurkeyCareerMapScreen';
import { computePreferenceRewardMultiplier } from './data/rewardMultiplier';
import type { TjkLaunchPayload } from './components/TjkLiveModeScreen';
import { GuideHost, showGuide } from './components/RideGuide';
import { Card, Choice } from './components/settingsBits';
import { careerHorseId, careOf, leaveCareerRace, raceShape } from './engine/careerStable';
import { chapterNo, chapterOf, prepRace, recordStoryRace, rivalOf, rivalStrength, stageOf, StoryOutcome, twistOf } from './engine/careerStory';
import type { SelectedRaceSelection } from './components/CascadeRaceFlow';
import { menuMusicEngine, playUiSound, unlockSharedAudioContext } from './engine/AudioEngine';
import { applyUpgradesToStats, RaceConfig } from './engine/RaceSimulationEngine';
import { horsePoints } from './engine/raceRating';
import { prizeShare } from './engine/riding';
import {
  attachReplayToHistoryEntry,
  canClaimDailyBonus,
  claimDailyBonus,
  createInitialCareerSave,
  deleteHistoryEntry,
  equipCosmeticGear,
  getHorseUpgrades,
  getUpgradeCost,
  loadCareerSave,
  loadSettings,
  purchaseCosmeticGear,
  recordRaceOutcome,
  saveCareerData,
  saveSettings,
  toggleFavoriteHistoryEntry,
} from './engine/SaveGameManager';
import {
  CareerSaveData,
  CareerStage,
  CosmeticGearItem,
  CosmeticGearSlot,
  GameSettings,
  HorseUpgradeState,
  MapRacePreferences,
  PhotoFinishEntry,
  RaceResultSummary,
  RegionalRaceDef,
  SavedRaceReplay,
  ScenarioDef,
  SeasonType,
  SurfaceType,
  TrackConditionType,
  WeatherType,
  StorySave,
} from './types/game';
import { OWN_ID, isOwn } from './data/ownHorse';
import { dressFor, findHorse, openStable, trainingFor } from './data/stable';
import { followPhone } from './utils/orientation';
import { hall } from './online/HallClient';
import { onCalledByPhone } from './online/phone';
import { googleTicket, invitedTo } from './online/address';
import { onlineRaceConfig } from './online/raceConfig';
import { DailyScreen } from './components/DailyScreen';
import { FirstRaceHud, FirstRaceOffer } from './components/FirstRace';
import { GhostGap } from './components/GhostGap';
import { dailyConfig, dailyRecord, dayNumber, finishDaily, startDaily } from './engine/dailyRace';
import { firstRaceConfig, firstRaceSeen, isNewPlayer } from './engine/firstRace';
import { Ghost, ghostFromAddress } from './engine/ghost';
import { count, countVisit } from './utils/metrics';
import { online } from './online/RoomClient';
import { deleteRaceReplay10s, loadRaceReplay10s, saveRaceReplay10s } from './utils/replayStorage';

// Everything the title screen does not show is fetched when first needed, or quietly once the menu is up
const RaceCanvas3D = lazyPart(() => import('./components/RaceCanvas3D').then((m) => m.RaceCanvas3D));
const LiveRaceHud = lazyPart(() => import('./components/LiveRaceHud').then((m) => m.LiveRaceHud), null);
const ShareClip = lazyPart(() => import('./components/ShareClip').then((m) => m.ShareClip), null);
const ReplayHud = lazyPart(() => import('./components/ReplayHud').then((m) => m.ReplayHud), null);
const PostRaceModal = lazyPart(() => import('./components/PostRaceModal').then((m) => m.PostRaceModal), null);
const SelectionStudioScreen = lazyPart(() => import('./components/SelectionStudioScreen').then((m) => m.SelectionStudioScreen));
const Showcase3DCanvas = lazyPart(() => import('./components/Showcase3DCanvas').then((m) => m.Showcase3DCanvas), null);
const FreeRaceScreen = lazyPart(() => import('./components/SubScreens').then((m) => m.FreeRaceScreen));
const HistoryAndRecordsScreen = lazyPart(() => import('./components/SubScreens').then((m) => m.HistoryAndRecordsScreen));
const PhotoFinishArchiveScreen = lazyPart(() => import('./components/SubScreens').then((m) => m.PhotoFinishArchiveScreen));
const TrophiesAndScenariosScreen = lazyPart(() => import('./components/SubScreens').then((m) => m.TrophiesAndScenariosScreen));
const TurkeyCareerMapScreen = lazyPart(() => import('./components/TurkeyCareerMapScreen').then((m) => m.TurkeyCareerMapScreen));
const CosmeticShopScreen = lazyPart(() => import('./components/GalleryAndShopScreens').then((m) => m.CosmeticShopScreen));
const DailyBonusModal = lazyPart(() => import('./components/GalleryAndShopScreens').then((m) => m.DailyBonusModal), null);
const TrophyGalleryScreen = lazyPart(() => import('./components/GalleryAndShopScreens').then((m) => m.TrophyGalleryScreen));
const TjkLiveModeScreen = lazyPart(() => import('./components/TjkLiveModeScreen').then((m) => m.TjkLiveModeScreen));
const SettingsScreen = lazyPart(() => import('./components/SettingsScreen').then((m) => m.SettingsScreen));
const HorsePicker = lazyPart(() => import('./components/HorsePicker').then((m) => m.HorsePicker), null);
const CareerScreen = lazyPart(() => import('./components/CareerScreen').then((m) => m.CareerScreen));
const CascadeRaceFlow = lazyPart(() => import('./components/CascadeRaceFlow').then((m) => m.CascadeRaceFlow));
const MyHorseScreen = lazyPart(() => import('./components/MyHorseScreen').then((m) => m.MyHorseScreen));
const OnlineScreen = lazyPart(() => import('./online/OnlineScreen').then((m) => m.OnlineScreen));
const OnlineResult = lazyPart(() => import('./online/OnlineScreen').then((m) => m.OnlineResult), null);

type ScreenId =
  | 'title'
  | 'daily'
  | 'hub'
  | 'career'
  | 'calendar'
  | 'stable'
  | 'select_horse'
  | 'select_jockey'
  | 'trophies'
  | 'scenarios'
  | 'history'
  | 'records'
  | 'stats'
  | 'free_race'
  | 'tjk_live'
  | 'online'
  | 'my_horse'
  | 'photofinish'
  | 'gallery'
  | 'gear_shop'
  | 'settings'
  | 'racing'
  | 'saved_replay';

const INITIAL_HUD: HudSnapshot = {
  intro: false,
  cinematic: null,
  overtakeStreak: 0,
  lane: 0,
  laneCount: 10,
  phase: 'countdown',
  countdownSec: 3,
  cooldownRemainingSec: 0,
  raceTimeSec: 0,
  rank: 1,
  totalRunners: 10,
  speedKmh: 0,
  remainingMeters: 1000,
  distanceMeters: 1000,
  gapToLeaderSec: 0,
  stamina: 100,
  harmony: 55,
  rhythmProgress: 0,
  rhythmLastQuality: 'none',
  rhythmStreak: 0,
  rhythmAttempts: 0,
  sprintCharges: 5,
  sprintMaxCharges: 5,
  sprintRegenFrac: 0,
  isSprinting: false,
  whipSide: 'right',
  sameSideWhipWarn: false,
  tiredDriftDir: 0,
  specialFinalAvailable: false,
  draftingActive: false,
  blockedAhead: false,
  curvature: 0,
  freeSide: null,
  cameraMode: 'follow',
  minimapOutline: [],
  minimapFinish: 0,
  runners: [],
  weatherEventType: null,
  weatherEventLabel: null,
  startGate: {
    cursor: 8,
    locked: false,
    quality: 'none',
    lockedCursor: 0,
    feedbackTimer: 0,
  },
  postFinishReady: false,
  contactSide: null,
  contactFlash: 0,
};

const SURFACE_LABEL: Record<SurfaceType, string> = {
  turf: 'Çim Pist',
  dirt: 'Kum Pist',
  synthetic: 'Sentetik Pist',
};

export default function App() {
  return <><Game /><GuideHost /></>;
}

/** Read once, before the game writes anything of its own. */
const NEW_PLAYER = isNewPlayer();
const SENT_GHOST = ghostFromAddress();

function Game() {
  const [save, setSave] = useState<CareerSaveData>(() => loadCareerSave() ?? createInitialCareerSave());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [myHorseBack, setMyHorseBack] = useState<ScreenId>('hub');
  /** The room a friend's link leads to. */
  const [invitation] = useState(invitedTo);
  const [ticket, setTicket] = useState(googleTicket);
  /** The room a tapped notification leads to. */
  const [calledTo, setCalledTo] = useState<string | null>(null);
  const [filmingOnline, setFilmingOnline] = useState(false);
  const [screen, setScreen] = useState<ScreenId>(() => (invitation || ticket ? 'online' : SENT_GHOST ? 'daily' : 'title'));
  const [ghost, setGhost] = useState<Ghost | null>(SENT_GHOST);
  const [offerFirst, setOfferFirst] = useState(() => NEW_PLAYER && !SENT_GHOST && !invitation && !ticket);
  const [pickingHorse, setPickingHorse] = useState(false);
  const ads = useAds();
  // The opening film plays on the first visit only; a new player goes straight to the first race instead
  const [introDone, setIntroDone] = useState(() => !settings.cinematicOvertakes || invitation !== null || ticket !== null || NEW_PLAYER || SENT_GHOST !== null || localStorage.getItem('hf_intro_seen') === '1');
  const [lastExitHint, setLastExitHint] = useState(false);
  const [titleRevealKey, setTitleRevealKey] = useState(1);
  const [musicRunning, setMusicRunning] = useState(() => menuMusicEngine.isRunning());
  const [confirmNewCareer, setConfirmNewCareer] = useState(false);
  const [hubStageOverride, setHubStageOverride] = useState<number | null>(null);
  const [hubDockTab, setHubDockTab] = useState<'launch' | 'squad' | 'modes'>('launch');
  const [hubDrawerOpen, setHubDrawerOpen] = useState(false);
  const [horseTapToast, setHorseTapToast] = useState<string | null>(null);
  const horseTapTimerRef = useRef<number>(0);

  const [storyOutcome, setStoryOutcome] = useState<StoryOutcome | null>(null);
  /** Where the stable was opened from. */
  const [stableBack, setStableBack] = useState<ScreenId>('hub');

  const [activeRaceConfig, setActiveRaceConfig] = useState<RaceConfig | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<string | undefined>(undefined);
  const [isTutorialRace, setIsTutorialRace] = useState(false);
  const [tutorialHint, setTutorialHint] = useState<string | null>(null);
  const [raceRunKey, setRaceRunKey] = useState(0);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [paused, setPaused] = useState(false);
  const [raceResult, setRaceResult] = useState<{
    summary: RaceResultSummary;
    photoEntry: PhotoFinishEntry;
    historyEntryId?: string;
    replaySaved?: boolean;
  } | null>(null);
  const [activeSavedReplay, setActiveSavedReplay] = useState<SavedRaceReplay | null>(null);
  const [savedReplayKey, setSavedReplayKey] = useState(0);
  const [resultsModalOpen, setResultsModalOpen] = useState(false);
  const [dailyBonusOpen, setDailyBonusOpen] = useState(false);
  const [inReplay, setInReplay] = useState(false);
  /** The last 400 metres are being filmed for sharing, so no menu music over them. */
  const [filming, setFilming] = useState(false);
  const films = useRef(0);
  const [replayState, setReplayState] = useState<ReplayState | null>(null);
  const [quickSettings, setQuickSettings] = useState(false);
  const [transitionBanner, setTransitionBanner] = useState<string | null>(null);
  const [tjkResumeContext, setTjkResumeContext] = useState<{
    dateStr?: string;
    hippoKey?: string;
    raceNo?: number;
  } | null>(null);

  const controllerRef = useRef<RaceControllerHandle | null>(null);
  /** The race of the day's result was asked for before the race had handed it in. */
  const toDaily = useRef(false);

  openStable(save);
  const currentHorse = findHorse(save.selectedHorseId) ?? HORSES[2];
  const currentJockey = JOCKEYS.find((j) => j.id === save.selectedJockeyId) ?? JOCKEYS[0];

  const musicLevel = settings.masterVolume * settings.musicVolume;

  const navigateScreen = useCallback(
    (next: ScreenId, cue: 'nav' | 'confirm' | 'back' | 'tab' = 'nav') => {
      playUiSound(cue, settings.masterVolume, false);
      setScreen(next);
    },
    [settings.masterVolume]
  );

  useEffect(() => {
    const playResultsMusic = screen === 'racing' && resultsModalOpen && !inReplay && !filming;
    const musicActive = !ads.playing && ((screen !== 'racing' && screen !== 'saved_replay') || playResultsMusic);
    const mood = playResultsMusic
      ? 'results'
      : !introDone
        ? 'intro'
        : screen === 'title'
          ? 'title'
          : screen === 'calendar' || screen === 'free_race' || screen === 'scenarios' || screen === 'tjk_live'
            ? 'map'
            : screen === 'stable' || screen === 'select_horse' || screen === 'select_jockey' || screen === 'gear_shop' || screen === 'career'
              ? 'stable'
              : 'hub';
    menuMusicEngine.setState(musicActive, musicLevel, mood);
    setMusicRunning(menuMusicEngine.isRunning());

    const unlock = () => {
      unlockSharedAudioContext();
      if (musicActive) {
        menuMusicEngine.unlock();
        window.setTimeout(() => {
          setMusicRunning(menuMusicEngine.isRunning());
        }, 80);
      }
    };
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    window.addEventListener('touchend', unlock, { capture: true, passive: true });
    window.addEventListener('click', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('touchstart', unlock, { capture: true });
      window.removeEventListener('touchend', unlock, { capture: true });
      window.removeEventListener('click', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
    };
  }, [screen, introDone, resultsModalOpen, inReplay, filming, ads.playing, musicLevel]);

  useEffect(() => {
    if (screen !== 'hub' || dailyBonusOpen) return;
    const tabs: ('launch' | 'squad' | 'modes')[] = ['launch', 'squad', 'modes'];
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && hubDrawerOpen) {
        setHubDrawerOpen(false);
        return;
      }
      if (e.code === 'KeyQ' || e.code === 'ArrowLeft') {
        e.preventDefault();
        setHubDrawerOpen(true);
        setHubDockTab((prev) => {
          const next = tabs[(tabs.indexOf(prev) - 1 + tabs.length) % tabs.length];
          playUiSound('tab', settings.masterVolume, false);
          return next;
        });
      } else if (e.code === 'KeyE' || e.code === 'ArrowRight') {
        e.preventDefault();
        setHubDrawerOpen(true);
        setHubDockTab((prev) => {
          const next = tabs[(tabs.indexOf(prev) + 1) % tabs.length];
          playUiSound('tab', settings.masterVolume, false);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, dailyBonusOpen, hubDrawerOpen, settings.masterVolume]);

  useEffect(() => {
    return () => window.clearTimeout(horseTapTimerRef.current);
  }, []);

  useEffect(() => {
    if (screen !== 'title' || !introDone) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        menuMusicEngine.unlock();
        setScreen('career');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, introDone]);

  const updateSave = useCallback((next: CareerSaveData) => {
    setSave(next);
    saveCareerData(next);
  }, []);

  // With the menu up, the rest of the game is fetched quietly, so that the first race does not have to wait for it
  useEffect(() => {
    if (!introDone) return;
    const later = window.setTimeout(() => {
      void warmUp().then(() => import('./engine/HorseMeshBuilder').then((m) => m.preloadHorseGlbModel())).catch(() => {});
    }, 800);
    return () => window.clearTimeout(later);
  }, [introDone]);
  useEffect(() => {
    if (introDone) void startAds();
  }, [introDone]);
  /** A video the player chose to watch; pays only when it ran to the reward. */
  const earnTokens = useCallback(async (amount: number) => {
    if (!(await watchForReward())) return false;
    setSave((prev) => {
      const next = { ...prev, tokens: (prev.tokens ?? 0) + amount };
      saveCareerData(next);
      return next;
    });
    return true;
  }, []);

  const updateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  useEffect(() => setHaptics(settings.vibrationEnabled), [settings.vibrationEnabled]);

  // Where players stop, counted by name only
  const screenNow = useRef(screen);
  screenNow.current = screen;
  useEffect(() => {
    countVisit(NEW_PLAYER);
    if (offerFirst) count('first_offer');
    if (SENT_GHOST) count('ghost_open');
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      const at = screenNow.current;
      count(`left_${['title', 'hub', 'career', 'racing', 'daily', 'online'].includes(at) ? at : 'other'}`);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  /** The pictures that explain the riding, once per visit on the way into a race, or from the settings. */
  const guided = useRef(false);
  const guide = (cta: string, go?: () => void) =>
    showGuide({ settings, cta, go, cancelled: go && (() => { guided.current = false; }), onNever: settings.rideGuide === false ? undefined : () => updateSettings({ ...settings, rideGuide: false }) });

  const launchRace = useCallback(
    (cfg: RaceConfig, opts?: { scenarioId?: string; tutorial?: boolean }) => {
      if (!guided.current && settings.rideGuide !== false && !cfg.online && !cfg.firstRace) {
        guided.current = true;
        guide('Yarışa gir', () => launchRef.current(cfg, opts));
        return;
      }
      showGuide(null);
      unlockSharedAudioContext();
      try {
        if (window.matchMedia('(pointer: coarse)').matches && document.documentElement.requestFullscreen && !document.fullscreenElement) {
          // In full screen the picture may follow the phone even where the phone's own rotation is switched off
          document.documentElement.requestFullscreen().then(followPhone).catch(() => {});
        } else followPhone();
      } catch {
        // Safe fallback
      }

      toDaily.current = false;
      if (cfg.daily?.counts) {
        startDaily(cfg.daily.day);
        count('daily_start');
      }
      setActiveRaceConfig({
        ...cfg,
        jockeyRatingBefore: cfg.jockeyRatingBefore ?? save.jockeyRating ?? 500,
      });
      setActiveScenarioId(opts?.scenarioId);
      setIsTutorialRace(Boolean(opts?.tutorial));
      setTutorialHint(opts?.tutorial ? 'Beyaz çizgi yeşile gelince ÇIK düğmesine bas!' : null);
      setRaceResult(null);
      setResultsModalOpen(false);
      setInReplay(false);
      setPaused(false);
      setHud(INITIAL_HUD);
      setRaceRunKey((k) => k + 1);
      setScreen('racing');
    },
    [save.jockeyRating, settings]
  );
  const launchRef = useRef(launchRace);
  launchRef.current = launchRace;
  useEffect(() => {
    // An online race waits for nobody, so its riders see the pictures in the lobby
    if (screen !== 'online' || guided.current || settings.rideGuide === false) return;
    guided.current = true;
    guide('Anladım');
  }, [screen]);

  useEffect(() => {
    // Friends may start the next race while we still look at the last result
    online.onGo = (link, seat) => launchRace(onlineRaceConfig(link, seat));
  }, [launchRace]);
  useEffect(() => {
    if (screen !== 'online' && screen !== 'racing') online.quit();
  }, [screen]);
  const ridingOnline = screen === 'racing' && !!activeRaceConfig?.online;
  useEffect(() => {
    if (screen === 'online' || ridingOnline) hall.enter(save.selectedHorseId);
    // The way to one's own horse and back is no reason to leave
    else if (screen !== 'my_horse') hall.leave();
  }, [screen, ridingOnline]);
  useEffect(() => onSignedIn((t) => {
    setTicket(t);
    setIntroDone(true);
    setScreen('online');
  }), []);
  useEffect(() => onCalledByPhone((code) => {
    controllerRef.current?.silenceCommentaryAndSfx();
    setPaused(false);
    setCalledTo(code);
    setIntroDone(true);
    setScreen('online');
  }), []);
  const backToRoom = useCallback(() => {
    controllerRef.current?.silenceCommentaryAndSfx();
    setRaceResult(null);
    setResultsModalOpen(false);
    setInReplay(false);
    setPaused(false);
    online.leaveRace();
    // An open race has no room to go back to: on to the next one
    if (online.view.room?.open !== false) online.quit();
    setScreen('online');
  }, []);

  const startCareerStage = useCallback(
    (
      stage: CareerStage,
      prefs?: MapRacePreferences,
      teamOverride?: { horseId?: string; jockeyId?: string }
    ) => {
      const chosenHorse =
        (teamOverride?.horseId
          ? findHorse(teamOverride.horseId)
          : undefined) ?? currentHorse;
      const chosenJockey =
        (teamOverride?.jockeyId
          ? JOCKEYS.find((j) => j.id === teamOverride.jockeyId)
          : undefined) ?? currentJockey;
      const hippo = HIPPODROMES.find((h) => h.id === stage.hippodromeId) ?? HIPPODROMES[0];
      const recKey = `${hippo.id}_${stage.distanceMeters}_${stage.surface}`;
      const existingRec = save.trackRecords[recKey]?.bestTimeSec ?? null;
      const alreadyWon = Boolean(save.clearedStages[stage.level]?.trophyWon);
      const effectiveWeather =
        prefs?.rolledWeather ??
        (prefs && prefs.weatherOverride !== 'official' ? prefs.weatherOverride : stage.weather);
      const stakesTier = prefs?.stakesTier ?? 'standard';
      const rewardMultiplier = prefs
        ? computePreferenceRewardMultiplier(
            stakesTier,
            effectiveWeather,
            stage.weather,
            prefs.trackCondition
          )
        : 1.0;

      launchRace({
        mode: 'career',
        raceName: stage.raceName,
        hippodrome: hippo,
        distanceMeters: stage.distanceMeters,
        surface: stage.surface,
        weather: effectiveWeather,
        trackCondition: prefs?.trackCondition,
        season: prefs?.season,
        playerHorse: chosenHorse,
        playerJockey: chosenJockey,
        playerUpgrades: getHorseUpgrades(save, chosenHorse.id),
        playerEquippedGear: save.equippedGear,
        opponentCount: prefs?.opponentCount ?? 9,
        aiDifficulty: stage.aiDifficulty,
        stage,
        careerStageLevel: stage.level,
        playerCareerTier: save.highestUnlockedStage,
        existingRecordSec: existingRec,
        alreadyWonTrophy: alreadyWon,
        preferredGateZone: 'auto',
        stakesTier,
        rewardMultiplier,
        seed: prefs?.kuraSeed,
      });
    },
    [save, currentHorse, currentJockey, launchRace]
  );

  const startStoryRace = useCallback(
    (kind: 'main' | 'prep', story: StorySave) => {
      const stage = stageOf(story);
      const hippo = HIPPODROMES.find((h) => h.id === stage.hippodromeId) ?? HIPPODROMES[0];
      // Only a horse of this stable runs in the career, whatever is chosen for the other races
      const horse = findHorse(careerHorseId(story, save.selectedHorseId, Boolean(findHorse(OWN_ID)))) ?? currentHorse;
      if (careOf(story, horse.id).injury) return setScreen('career');
      const prep = prepRace(story, horse);
      const main = kind === 'main';
      launchRace({
        mode: main ? 'career' : 'free',
        raceName: main ? stage.raceName : `${hippo.city} Hazırlık Koşusu`,
        hippodrome: hippo,
        distanceMeters: main ? stage.distanceMeters : prep.distanceMeters,
        surface: stage.surface,
        weather: main ? stage.weather : 'partly_cloudy',
        playerHorse: horse,
        playerJockey: currentJockey,
        playerUpgrades: getHorseUpgrades(save, horse.id),
        playerEquippedGear: save.equippedGear,
        opponentCount: 9,
        aiDifficulty: stage.aiDifficulty,
        stage: main ? stage : undefined,
        careerStageLevel: main ? stage.level : undefined,
        playerCareerTier: chapterNo(story),
        alreadyWonTrophy: Boolean(save.clearedStages[stage.level]?.trophyWon),
        preferredGateZone: 'auto',
        invitedHorseIds: main ? [chapterOf(story).rival, rivalOf(story).id] : undefined,
        story: { chapter: chapterNo(story), kind, rivals: rivalStrength(story, kind), twist: main ? twistOf(story) : undefined, ...raceShape(story, horse.id) },
      });
    },
    [save, currentHorse, currentJockey, launchRace]
  );

  const startCityRace = useCallback(
    (
      cfg: CityCustomRaceConfig,
      teamOverride?: { horseId?: string; jockeyId?: string }
    ) => {
      const chosenHorse =
        (teamOverride?.horseId
          ? findHorse(teamOverride.horseId)
          : undefined) ?? currentHorse;
      const chosenJockey =
        (teamOverride?.jockeyId
          ? JOCKEYS.find((j) => j.id === teamOverride.jockeyId)
          : undefined) ?? currentJockey;
      const hippo = HIPPODROMES.find((h) => h.id === cfg.hippodromeId) ?? HIPPODROMES[0];
      const recKey = `${hippo.id}_${cfg.distanceMeters}_${cfg.surface}`;
      const existingRec = save.trackRecords[recKey]?.bestTimeSec ?? null;
      const effectiveWeather = cfg.preferences.rolledWeather ?? cfg.weather;
      const rewardMultiplier = computePreferenceRewardMultiplier(
        cfg.preferences.stakesTier,
        effectiveWeather,
        'sunny',
        cfg.preferences.trackCondition
      );

      launchRace({
        mode: 'free',
        raceName: cfg.raceName,
        hippodrome: hippo,
        distanceMeters: cfg.distanceMeters,
        surface: cfg.surface,
        weather: effectiveWeather,
        trackCondition: cfg.preferences.trackCondition,
        season: cfg.preferences.season,
        playerHorse: chosenHorse,
        playerJockey: chosenJockey,
        playerUpgrades: getHorseUpgrades(save, chosenHorse.id),
        playerEquippedGear: save.equippedGear,
        opponentCount: cfg.preferences.opponentCount,
        aiDifficulty: cfg.difficulty,
        playerCareerTier: save.highestUnlockedStage,
        existingRecordSec: existingRec,
        preferredGateZone: 'auto',
        stakesTier: cfg.preferences.stakesTier,
        rewardMultiplier,
        seed: cfg.preferences.kuraSeed,
      });
    },
    [save, currentHorse, currentJockey, launchRace]
  );

  const startRegionalRace = useCallback(
    (
      race: RegionalRaceDef,
      prefs?: MapRacePreferences,
      teamOverride?: { horseId?: string; jockeyId?: string }
    ) => {
      const chosenHorse =
        (teamOverride?.horseId
          ? findHorse(teamOverride.horseId)
          : undefined) ?? currentHorse;
      const chosenJockey =
        (teamOverride?.jockeyId
          ? JOCKEYS.find((j) => j.id === teamOverride.jockeyId)
          : undefined) ?? currentJockey;
      const hippo = HIPPODROMES.find((h) => h.id === race.hippodromeId) ?? HIPPODROMES[0];
      const recKey = `${hippo.id}_${race.distanceMeters}_${race.surface}`;
      const existingRec = save.trackRecords[recKey]?.bestTimeSec ?? null;
      const effectiveWeather =
        prefs?.rolledWeather ??
        (prefs && prefs.weatherOverride !== 'official' ? prefs.weatherOverride : race.weather);
      const stakesTier = prefs?.stakesTier ?? 'standard';
      const rewardMultiplier = prefs
        ? computePreferenceRewardMultiplier(
            stakesTier,
            effectiveWeather,
            race.weather,
            prefs.trackCondition
          )
        : 1.0;

      launchRace({
        mode: 'free',
        raceName: `${race.raceName} (S${race.tier})`,
        hippodrome: hippo,
        distanceMeters: race.distanceMeters,
        surface: race.surface,
        weather: effectiveWeather,
        trackCondition: prefs?.trackCondition,
        season: prefs?.season,
        playerHorse: chosenHorse,
        playerJockey: chosenJockey,
        playerUpgrades: getHorseUpgrades(save, chosenHorse.id),
        playerEquippedGear: save.equippedGear,
        opponentCount: prefs?.opponentCount ?? 9,
        aiDifficulty: race.aiDifficulty,
        playerCareerTier: save.highestUnlockedStage,
        existingRecordSec: existingRec,
        preferredGateZone: 'auto',
        stakesTier,
        rewardMultiplier,
        seed: prefs?.kuraSeed,
        regionalRace: {
          hippodromeId: race.hippodromeId,
          tier: race.tier,
          rewardTokens: race.rewardTokens,
          rewardXp: race.rewardXp,
          trophyTitle: `${hippo.city} · ${race.raceName} Kupası`,
        },
      });
    },
    [save, currentHorse, currentJockey, launchRace]
  );

  const startFreeRace = useCallback(
    (p: {
      hippodromeId: string;
      surface: SurfaceType;
      distanceMeters: number;
      weather: WeatherType;
      trackCondition?: TrackConditionType;
      season?: SeasonType;
      opponentCount: number;
      difficulty: number;
      horseId: string;
      jockeyId: string;
    }) => {
      const hippo = HIPPODROMES.find((h) => h.id === p.hippodromeId) ?? HIPPODROMES[0];
      const horse = findHorse(p.horseId) ?? currentHorse;
      const jockey = JOCKEYS.find((j) => j.id === p.jockeyId) ?? currentJockey;
      launchRace({
        mode: 'free',
        raceName: `${hippo.name} Özel Koşusu`,
        hippodrome: hippo,
        distanceMeters: p.distanceMeters,
        surface: p.surface,
        weather: p.weather,
        trackCondition: p.trackCondition,
        season: p.season,
        playerHorse: horse,
        playerJockey: jockey,
        playerUpgrades: getHorseUpgrades(save, horse.id),
        playerEquippedGear: horse.id === currentHorse.id ? save.equippedGear : undefined,
        opponentCount: p.opponentCount,
        aiDifficulty: p.difficulty,
        playerCareerTier: save.highestUnlockedStage,
        preferredGateZone: 'auto',
      });
    },
    [save, currentHorse, currentJockey, launchRace]
  );

  const startScenario = useCallback(
    (sc: ScenarioDef) => {
      const hippo = HIPPODROMES.find((h) => h.id === sc.hippodromeId) ?? HIPPODROMES[0];
      launchRace(
        {
          mode: 'scenario',
          raceName: sc.title,
          hippodrome: hippo,
          distanceMeters: sc.distanceMeters,
          surface: sc.surface,
          weather: sc.weather,
          playerHorse: currentHorse,
          playerJockey: currentJockey,
          playerUpgrades: getHorseUpgrades(save, currentHorse.id),
          playerEquippedGear: save.equippedGear,
          opponentCount: 9,
          aiDifficulty:
            sc.conditionType === 'photo_finish_win' || sc.conditionType === 'beat_favorite'
              ? 0.9
              : 0.8,
          playerCareerTier: save.highestUnlockedStage,
          badStartHandicap: sc.conditionType === 'bad_start_comeback',
        },
        { scenarioId: sc.id }
      );
    },
    [save, currentHorse, currentJockey, launchRace]
  );

  const startTutorialRace = useCallback(() => {
    launchRace(
      {
        mode: 'free',
        raceName: 'Eğitim Koşusu',
        hippodrome: HIPPODROMES[0],
        distanceMeters: 1200,
        surface: 'turf',
        weather: 'sunny',
        playerHorse: currentHorse,
        playerJockey: currentJockey,
        playerUpgrades: getHorseUpgrades(save, currentHorse.id),
        playerEquippedGear: save.equippedGear,
        opponentCount: 5,
        aiDifficulty: 0.48,
      },
      { tutorial: true }
    );
  }, [save, currentHorse, currentJockey, launchRace]);

  const startTjkLiveRace = useCallback(
    (payload: TjkLaunchPayload) => {
      const { dateStr, program, race, runner, isRandomPick } = payload;
      const baseHippo = HIPPODROMES.find((h) => h.id === program.gameHippoId) ?? HIPPODROMES[0];

      // Guarantee unique 0-based physical gate indices ordered by official startBox draw
      const gateOrdered = [...race.runners].sort(
        (a, b) => (a.horse.startBox || a.horse.no) - (b.horse.startBox || b.horse.no) || a.horse.no - b.horse.no
      );
      const gateByNo = new Map<number, number>();
      gateOrdered.forEach((r, idx) => gateByNo.set(r.horse.no, idx));

      const recKey = `${baseHippo.id}_${race.distanceMeters}_${race.surface}`;
      const existingRec = save.trackRecords[recKey]?.bestTimeSec ?? null;

      setTjkResumeContext({
        dateStr,
        hippoKey: program.key,
        raceNo: race.no,
      });

      launchRace({
        mode: 'tjk_live',
        raceName: `${program.city} · ${race.name}`,
        hippodrome: baseHippo,
        distanceMeters: race.distanceMeters,
        surface: race.surface,
        weather: race.weather,
        trackCondition: race.trackCondition,
        playerHorse: runner.gameHorse,
        playerJockey: inOwnColours(runner.gameJockey),
        playerEquippedGear: runner.gameHorse.defaultGear,
        opponentCount: Math.max(0, race.runners.length - 1),
        aiDifficulty: 0.78,
        existingRecordSec: existingRec,
        customField: race.runners.map((r) => ({
          horse: r.gameHorse,
          jockey: inOwnColours(r.gameJockey),
          gate: gateByNo.get(r.horse.no) ?? Math.max(0, r.horse.no - 1),
          saddleNumber: r.horse.no,
          algoPower: r.power,
          winProb: r.pFinal,
          algoStyle: r.style,
          volatility: r.volatility,
          isPlayer: r.horse.no === runner.horse.no,
        })),
        tjkMeta: {
          dateStr,
          hippoKey: program.key,
          hippoName: program.name,
          race,
          playerRunner: runner,
          isRandomPick,
          prevTjkState: save.tjkState,
        },
      });
    },
    [save, launchRace]
  );

  const startFirstRace = useCallback(() => {
    firstRaceSeen();
    setOfferFirst(false);
    count('first_start');
    launchRace(firstRaceConfig(currentHorse));
  }, [currentHorse, launchRace]);

  const startDailyRace = useCallback(
    (day: number, rival: Ghost | null) => launchRace(dailyConfig(day, rival, day === dayNumber() && dailyRecord()?.day !== day)),
    [launchRace]
  );

  const handleTutorialHook = useCallback(
    (snap: HudSnapshot) => {
      if (!isTutorialRace || snap.phase !== 'racing') return;
      if (snap.raceTimeSec < 5) {
        setTutorialHint(`1/4 Yön: ${settings.steerControl === 'buttons' ? 'Ok tuşlarıyla' : settings.steerControl === 'tilt' ? 'Telefonu eğerek' : 'Parmağını sürükleyerek'} iç kulvara geç. Virajda iç kulvar daha kısadır ve güç harcatmaz. (Klavye: A ve D)`);
      } else if (snap.pace && !snap.pace.stretch) {
        setTutorialHint(
          snap.blockedAhead
            ? '3/4 Geçiş: Önün kapalı! Boş tarafa dön ve rakibini geç.'
            : settings.tempoControl === 'gauge'
            ? '2/4 Çubuk: Basılı tut, dolum altın pencereye girince bırak. Pencere aşağıdaysa atı dinlendirir, yukarıdaysa hızlandırır. Üst üste üç isabet derin nefes aldırır. (Klavye: Boşluk)'
            : settings.tempoControl === 'buttons'
            ? '2/4 Nefes: Rahat git. Seçili tuşun halkası kapandığı anda aynı tuşa dokun. Üst üste üç doğru dokunuş halkayı doldurur, at derin nefes alıp hızlanır. Beyaz çizginin gerisine düşersen Topla’ya bas. (Klavye: B nefes, Boşluk artırır, S azaltır)'
            : '2/4 Ritim: Halka düğmeye kapandığı anda Sür’e dokun. Üst üste üç doğru dokunuş atı derin nefes aldırıp hızlandırır. Nefes azalırsa Dizgini çek. (Klavye: Boşluk ve S)'
        );
      } else {
        setTutorialHint(settings.tempoControl === 'gauge'
          ? '4/4 Son düzlük: Nefes çubuğundaki metre kalan metreye yetişince çubuğu ağzına kadar doldur, tek atak hakkın var. Kamçı parlayınca vur. (Klavye: Shift)'
          : settings.tempoControl === 'buttons'
          ? '4/4 Son düzlük: Önce İt. Nefes çubuğundaki metre kalan metreye yetişince Bastır, tek atak hakkın var. Kamçı parlayınca vur. (Klavye: Shift)'
          : '4/4 Son düzlük: Nefesin kalan metreye yetince Sür’ü basılı tut, tek atak hakkın var. Kamçı parlayınca halkada vur. (Klavye: Shift)');
      }
    },
    [isTutorialRace, settings.steerControl, settings.tempoControl]
  );

  const handleRaceFinished = useCallback(
    (summary: RaceResultSummary, photoEntry: PhotoFinishEntry, victorySnapshotUrl?: string) => {
      if (isTutorialRace || !activeRaceConfig) {
        setRaceResult({ summary, photoEntry });
        return;
      }

      // The first race only teaches, and the race of the day is kept apart from the career
      if (activeRaceConfig.firstRace) return;
      countRace();
      const cfg = activeRaceConfig;
      if (cfg.daily) {
        if (cfg.daily.counts) {
          finishDaily(cfg.daily.day, summary.totalTimeSec, summary.playerRank, controllerRef.current?.trail() ?? []);
          count('daily_finish');
        }
        if (cfg.daily.ghost) count('ghost_finish');
        setRaceResult({ summary, photoEntry });
        if (toDaily.current) setScreen('daily');
        return;
      }
      const updated = recordRaceOutcome(save, {
        mode: cfg.mode,
        stageLevel: cfg.stage?.level,
        regionalRace: cfg.regionalRace
          ? { hippodromeId: cfg.regionalRace.hippodromeId, tier: cfg.regionalRace.tier }
          : undefined,
        hippodromeId: cfg.hippodrome.id,
        horseId: isOwn(cfg.playerHorse.id) ? OWN_ID : cfg.playerHorse.id,
        horseName: cfg.playerHorse.name,
        jockeyId: cfg.playerJockey.id,
        jockeyName: cfg.playerJockey.name,
        summary,
        photoEntry,
        victorySnapshotUrl,
        scenarioId: activeScenarioId,
      });
      if (cfg.story && updated.story) {
        const told = recordStoryRace(updated.story, cfg.story, isOwn(cfg.playerHorse.id) ? OWN_ID : cfg.playerHorse.id, summary.playerRank, prizeShare(summary.drivingReport?.whipFouls ?? 0), summary);
        updated.story = told.story;
        if (told.outcome.skillPoint) updated.skillPoints += 1;
        saveCareerData(updated);
        setStoryOutcome(told.outcome);
      }
      setSave(updated);
      setRaceResult({
        summary: { ...summary, trainingEarned: trainingFor(cfg.playerHorse.id, summary.playerRank) },
        photoEntry,
        historyEntryId: updated.raceHistory[0]?.id,
        replaySaved: false,
      });
    },
    [activeRaceConfig, activeScenarioId, isTutorialRace, save]
  );

  const handleSaveReplay10s = useCallback(async (): Promise<boolean> => {
    if (!raceResult?.historyEntryId || raceResult.replaySaved) return false;
    const replay = controllerRef.current?.buildLast10SecReplay();
    if (!replay) return false;
    const ok = await saveRaceReplay10s(replay);
    if (!ok) return false;
    const nextSave = attachReplayToHistoryEntry(save, raceResult.historyEntryId, replay.id);
    setSave(nextSave);
    setRaceResult((prev) => (prev ? { ...prev, replaySaved: true } : prev));
    return true;
  }, [raceResult, save]);

  const handlePlaySavedReplay = useCallback(async (replayId: string) => {
    const loaded = await loadRaceReplay10s(replayId);
    if (!loaded) return;
    setActiveSavedReplay(loaded);
    setSavedReplayKey((k) => k + 1);
    setPaused(false);
    setReplayState(null);
    setScreen('saved_replay');
  }, []);

  const handleUpgradeStat = useCallback(
    (horseId: string, stat: keyof HorseUpgradeState) => {
      const curUpgrades = getHorseUpgrades(save, horseId);
      const lvl = curUpgrades[stat];
      const cost = getUpgradeCost(lvl);
      if (save.skillPoints < cost || lvl >= 10) return;

      const next: CareerSaveData = {
        ...save,
        skillPoints: save.skillPoints - cost,
        horseUpgrades: {
          ...save.horseUpgrades,
          [horseId]: { ...curUpgrades, [stat]: lvl + 1 },
        },
      };
      updateSave(next);
    },
    [save, updateSave]
  );

  const handleClaimDailyBonus = useCallback(() => {
    const res = claimDailyBonus(save);
    if (res.claimed) {
      setSave(res.save);
    }
    return { rewardTokens: res.rewardTokens, dayIndex: res.dayIndex, claimed: res.claimed };
  }, [save]);

  const handlePurchaseGear = useCallback(
    (item: CosmeticGearItem) => {
      const res = purchaseCosmeticGear(save, item);
      if (res.success) {
        setSave(res.save);
      }
    },
    [save]
  );

  const handleEquipGear = useCallback(
    (slot: CosmeticGearSlot, itemId: string | null) => {
      const next = equipCosmeticGear(save, slot, itemId);
      setSave(next);
    },
    [save]
  );

  const leaveRace = useCallback(() => {
    if (activeRaceConfig?.online) return backToRoom();
    // A career race that is given up once the gates are open has to be paid for like any other
    if (activeRaceConfig?.story && save.story && !raceResult && hud.phase === 'racing') {
      const { playerHorse, story } = activeRaceConfig;
      updateSave({ ...save, story: leaveCareerRace(save.story, isOwn(playerHorse.id) ? OWN_ID : playerHorse.id, story.kind) });
    }
    controllerRef.current?.silenceCommentaryAndSfx();
    setRaceResult(null);
    setResultsModalOpen(false);
    setInReplay(false);
    setPaused(false);
    setScreen(activeRaceConfig?.daily ? 'daily' : activeRaceConfig?.mode === 'tjk_live' ? 'tjk_live' : activeRaceConfig?.story ? 'career' : 'hub');
  }, [activeRaceConfig, backToRoom, save, raceResult, hud.phase, updateSave]);

  const leaveReplay = useCallback(() => {
    controllerRef.current?.stopReplay();
    setInReplay(false);
    setReplayState(null);
    setResultsModalOpen(true);
    menuMusicEngine.unlock();
  }, []);

  const film = useMemo<FilmMaker>(
    () => ({
      make: async (canvas, caption, onProgress, cut, voice) => {
        const run = ++films.current;
        setFilming(true);
        try {
          return (await controllerRef.current?.filmRace(canvas, caption, onProgress, cut, voice)) ?? null;
        } finally {
          if (run === films.current) setFilming(false);
        }
      },
      cancel: () => controllerRef.current?.cancelFilm(),
    }),
    []
  );

  const togglePause = useCallback(() => {
    if (resultsModalOpen || inReplay || hud.phase === 'cooldown') return;
    setPaused((p) => {
      const next = !p;
      // Online the others ride on, so only the menu opens
      if (!activeRaceConfig?.online) controllerRef.current?.setPaused(next);
      return next;
    });
  }, [resultsModalOpen, inReplay, hud.phase, activeRaceConfig]);

  // ------------------ BACK BUTTON OF THE PHONE OR THE BROWSER ------------------
  useRootBack(
    () => {
      if (screen === 'title') {
        if (introDone) return false;
        setIntroDone(true);
        setTitleRevealKey((k) => k + 1);
        return true;
      }
      if (screen === 'racing') {
        if (transitionBanner) return true;
        if (inReplay) leaveReplay();
        else if (resultsModalOpen || paused) leaveRace();
        else if (hud.phase !== 'cooldown') togglePause();
        else if (activeRaceConfig?.daily || activeRaceConfig?.firstRace) leaveRace();
        else if (raceResult) setResultsModalOpen(true);
        return true;
      }
      if (screen === 'saved_replay') {
        setActiveSavedReplay(null);
        navigateScreen('history', 'back');
      } else if (screen === 'my_horse') {
        navigateScreen(myHorseBack, 'back');
      } else if (screen === 'stable') {
        navigateScreen(stableBack, 'back');
        setStableBack('hub');
      } else {
        navigateScreen(screen === 'hub' || screen === 'career' || screen === 'tjk_live' || screen === 'online' ? 'title' : 'hub', 'back');
      }
      return true;
    },
    () => {
      if (IS_APP && lastExitHint) return leaveApp();
      setLastExitHint(true);
      window.setTimeout(() => setLastExitHint(false), 2600);
    }
  );
  useEffect(
    () =>
      connectPhone(() => {
        if (screen === 'racing' && !paused && !resultsModalOpen) togglePause();
      }),
    [screen, paused, resultsModalOpen, togglePause]
  );
  useEffect(() => {
    // On a phone in full screen the back button only leaves full screen, so the race waits there.
    const onChange = () => {
      if (!document.fullscreenElement && screen === 'racing' && !paused && !resultsModalOpen && !inReplay) togglePause();
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [screen, paused, resultsModalOpen, inReplay, togglePause]);

  // ------------------ TITLE SCREEN & OPENING CINEMATIC ------------------
  if (screen === 'title') {
    return (
      <div className="relative w-full h-[100dvh] overflow-hidden bg-[#101c34]">
        <div className="absolute inset-0 overflow-hidden">
          <video
            src="./media/intro.mp4"
            poster="./media/intro.jpg"
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            aria-hidden="true"
            className="w-full h-full object-cover object-center scale-[1.02]"
          />
        </div>

        {/* Soft Playful Clay Scrim for Crisp Headline Readability */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#10203d]/84 via-[#152a50]/44 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#0d1931]/92 via-[#0d1931]/42 to-transparent" />

        {!introDone && (
          <CinematicIntroOverlay
            masterVolume={musicLevel}
            onComplete={() => {
              localStorage.setItem('hf_intro_seen', '1');
              setIntroDone(true);
              setTitleRevealKey((k) => k + 1);
              menuMusicEngine.setMood('title');
              setMusicRunning(menuMusicEngine.isRunning());
            }}
          />
        )}

        {introDone && offerFirst && (
          <FirstRaceOffer
            onRace={startFirstRace}
            onSkip={() => {
              firstRaceSeen();
              setOfferFirst(false);
              count('first_skip');
            }}
          />
        )}
        {introDone && quickSettings && (
          <div className="absolute inset-0 z-30 bg-[#0d1c38]/75 flex items-center justify-center p-4" onClick={() => setQuickSettings(false)}>
            <OnBack run={() => setQuickSettings(false)} />
            <div className="anim-modal-enter w-full max-w-sm max-h-full overflow-y-auto clay-card p-5 flex flex-col gap-2.5" onClick={(e) => e.stopPropagation()}>
              <h2 className="font-display-turf text-3xl font-black italic text-slate-900 text-center">Ayarlar</h2>
              <ControlsPanel settings={settings} onChange={updateSettings} onGuide={() => guide('Anladım')} />
              <SoundPanel settings={settings} onChange={updateSettings} />
              <Card title="Görüntü">
                <Choice label="Kalite" value={settings.graphicsQuality} options={[['low', 'Hafif'], ['medium', 'Orta'], ['high', 'Yüksek'], ['ultra', 'En iyi']]} onPick={(graphicsQuality) => updateSettings({ ...settings, graphicsQuality })} />
              </Card>
              <button type="button" onClick={() => setQuickSettings(false)} className="min-h-[50px] clay-cushion-amber font-extrabold text-base">Tamam</button>
            </div>
          </div>
        )}
        {lastExitHint && <p className="exit-hint" role="status">Çıkmak için bir kez daha geri bas</p>}
        {introDone && (
          <div
            key={titleRevealKey}
            className="relative z-10 h-full flex flex-col justify-between p-4 sm:p-10 lg:p-14 short:p-4 pointer-events-none"
          >
            {/* Top-right clay audio trigger when autoplay awaits first tap */}
            <div className="flex justify-end gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={() => { playUiSound('tab', settings.masterVolume, false); setQuickSettings(true); }}
                className="min-h-[44px] px-4 py-2 clay-btn-cream clay-press text-sm font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Settings className="w-4 h-4" />
                <span>Ayarlar</span>
              </button>
              {!musicRunning && musicLevel > 0.01 && (
                <button
                  type="button"
                  onClick={() => {
                    menuMusicEngine.setState(true, musicLevel, 'title');
                    menuMusicEngine.unlock();
                    window.setTimeout(() => setMusicRunning(menuMusicEngine.isRunning()), 80);
                  }}
                  className="min-h-[44px] px-4 py-2 clay-btn-amber clay-press text-xs font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Müziği Aç</span>
                </button>
              )}
            </div>

            <div className="max-w-xl my-auto pointer-events-auto">
              <div className="short:hidden anim-title-kicker inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full clay-card-soft text-[11px] sm:text-xs font-extrabold text-sky-900">
                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Türkiye Pist Şampiyonası · {CAREER_STAGES.length} Etap</span>
              </div>

              <h1 className="mt-3 anim-title-primary">
                <img
                  src="./brand/horsefun.webp"
                  alt="horsefun"
                  className="w-[min(70vw,460px)] short:w-[170px] drop-shadow-[0_6px_18px_rgba(12,26,56,0.55)]"
                />
              </h1>

              <p className="short:hidden mt-3 text-xs sm:text-sm text-sky-50/95 max-w-md leading-relaxed font-medium anim-title-body drop-shadow">
                Yarış ciddi, keyfi bol. Atını seç, rakibine laf at, son düzlükte tozu dumana kat.
              </p>

              {/* Active Stable Clay Badge */}
              <div className="short:hidden mt-3.5 inline-flex items-center gap-2.5 px-4 py-2 rounded-full clay-card text-xs font-bold anim-title-body">
                <span className="font-extrabold text-amber-600">{currentHorse.name}</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="text-sky-700">{currentJockey.name}</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="font-mono font-extrabold text-emerald-600 tabular-nums">{save.xp} XP</span>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3 anim-title-actions">
                <button
                  onClick={() => {
                    unlockSharedAudioContext();
                    menuMusicEngine.setState(true, musicLevel, 'stable');
                    menuMusicEngine.unlock();
                    setScreen('career');
                  }}
                  className="min-h-[54px] px-7 py-3.5 clay-cushion-amber font-display-turf text-2xl font-black tracking-wide flex items-center gap-2.5 whitespace-nowrap shrink-0"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>{save.story ? 'KARİYERE DEVAM' : 'KARİYERE BAŞLA'}</span>
                </button>

                <button
                  onClick={() => {
                    unlockSharedAudioContext();
                    menuMusicEngine.unlock();
                    setScreen('daily');
                  }}
                  className="min-h-[52px] px-6 py-3 clay-btn-violet clay-press font-display-turf text-xl font-black tracking-wide flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <CalendarDays className="w-5 h-5" />
                  <span>GÜNÜN KOŞUSU</span>
                </button>

                <button
                  onClick={() => {
                    unlockSharedAudioContext();
                    menuMusicEngine.setState(true, musicLevel, 'map');
                    menuMusicEngine.unlock();
                    setScreen('tjk_live');
                  }}
                  className="min-h-[52px] px-6 py-3 clay-btn-emerald clay-press font-display-turf text-xl font-black tracking-wide flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Radio className="w-5 h-5" />
                  <span>CANLI YARIŞ</span>
                </button>

                <button
                  onClick={() => {
                    unlockSharedAudioContext();
                    menuMusicEngine.setState(true, musicLevel, 'hub');
                    menuMusicEngine.unlock();
                    setScreen('online');
                  }}
                  className="min-h-[52px] px-6 py-3 clay-btn-coral clay-press font-display-turf text-xl font-black tracking-wide flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Users className="w-5 h-5" />
                  <span>ONLINE YARIŞ</span>
                </button>

                <div className="flex items-center gap-2.5">
                  <button
                    onClick={() => {
                      unlockSharedAudioContext();
                      menuMusicEngine.setState(true, musicLevel, 'hub');
                      menuMusicEngine.unlock();
                      setScreen('calendar');
                    }}
                    className="min-h-[46px] px-4 py-2.5 clay-btn-sky clay-press font-display-turf text-base font-extrabold tracking-wide flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <MapPin className="w-4 h-4" />
                    <span>HARİTA</span>
                  </button>

                  <button
                    onClick={() => {
                      unlockSharedAudioContext();
                      menuMusicEngine.setState(true, musicLevel, 'hub');
                      menuMusicEngine.unlock();
                      setScreen('hub');
                    }}
                    className="min-h-[46px] px-4 py-2.5 clay-btn-cream clay-press font-display-turf text-base font-extrabold tracking-wide flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Flag className="w-4 h-4 text-emerald-600" />
                    <span>HIZLI YARIŞ</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ------------------ GAME CONSOLE LAUNCHPAD HUB ------------------
  if (screen === 'hub') {
    const totalStages = CAREER_STAGES.length;
    const defaultNextStage =
      CAREER_STAGES.find((s) => s.level === save.highestUnlockedStage) ?? CAREER_STAGES[0];
    const selectedHubStage =
      CAREER_STAGES.find((s) => s.level === (hubStageOverride ?? defaultNextStage.level)) ??
      defaultNextStage;
    const selectedHubUnlocked = selectedHubStage.level <= save.highestUnlockedStage;
    const selectedHubCleared = save.clearedStages[selectedHubStage.level];
    const nextHippo =
      HIPPODROMES.find((h) => h.id === selectedHubStage.hippodromeId) ?? HIPPODROMES[0];

    const trophiesWon = Object.values(save.clearedStages).filter((c) => c.trophyWon).length;
    const stagesClearedCount = Object.keys(save.clearedStages).length;
    const regionalTotalWins = Object.values(save.regionalProgress ?? {}).reduce(
      (acc, reg) => acc + Object.values(reg.races ?? {}).filter((r) => r.wins > 0).length,
      0
    );
    const trophyPct = Math.round((trophiesWon / Math.max(1, totalStages)) * 100);
    const unlockedPct = Math.round(
      (Math.min(totalStages, save.highestUnlockedStage) / Math.max(1, totalStages)) * 100
    );
    const recentRuns = save.raceHistory.slice(0, 3);
    const horseUpgrades = getHorseUpgrades(save, currentHorse.id);

    const dailyReady = canClaimDailyBonus(save);

    const navTabs: { id: ScreenId; label: string }[] = [
      { id: 'career', label: 'Kariyer' },
      { id: 'my_horse', label: 'Atım' },
      { id: 'online', label: 'Online yarış' },
      { id: 'tjk_live', label: 'Canlı yarış' },
      { id: 'calendar', label: 'Türkiye Haritası' },
      { id: 'stable', label: 'Ahır' },
      { id: 'gear_shop', label: 'Mağaza' },
      { id: 'gallery', label: 'Galeri' },
      { id: 'scenarios', label: 'Senaryolar' },
      { id: 'stats', label: 'İstatistik' },
    ];

    const museumLinks: { id: ScreenId; label: string; sub: string; icon: React.ReactNode }[] = [
      {
        id: 'trophies',
        label: 'Kupalarım',
        sub: `${trophiesWon}/${totalStages} Kupa`,
        icon: <Trophy className="w-4 h-4 text-amber-400 shrink-0" />,
      },
      {
        id: 'gallery',
        label: 'Zafer Galerisi',
        sub: `${save.trophyGallery?.length ?? 0} Kare`,
        icon: <ImageIcon className="w-4 h-4 text-amber-300 shrink-0" />,
      },
      {
        id: 'records',
        label: 'Pist Rekorları',
        sub: `${Object.keys(save.trackRecords).length} Rekor`,
        icon: <Award className="w-4 h-4 text-emerald-400 shrink-0" />,
      },
      {
        id: 'photofinish',
        label: 'Fotofiniş Arşivi',
        sub: `${save.photoFinishArchive.length} Kare`,
        icon: <Camera className="w-4 h-4 text-rose-400 shrink-0" />,
      },
    ];

    const TAP_PHRASES = [
      'Süper zıplama! ✨',
      'Formu zirvede! 🔥',
      'Yarışa hazır! 🏆',
      'Harika enerji! ⚡',
    ];

    const handleShowcaseHorseTap = () => {
      unlockSharedAudioContext();
      playUiSound('confirm', settings.masterVolume, false);
      const msg = TAP_PHRASES[Math.floor(Math.random() * TAP_PHRASES.length)];
      setHorseTapToast(msg);
      window.clearTimeout(horseTapTimerRef.current);
      horseTapTimerRef.current = window.setTimeout(() => setHorseTapToast(null), 1600);
    };

    return (
      <div className="relative w-full h-[100dvh] overflow-hidden bg-[#5690dc] text-slate-800 flex flex-col">
        {/* Live Centered Interactive 3D Paddock Stage */}
        <div className="absolute inset-0">
          <Showcase3DCanvas
            mode={pickingHorse ? 'horse' : 'hub'}
            horse={currentHorse}
            jockey={wearing(currentJockey, currentHorse)}
            equippedGear={save.equippedGear}
            autoRotate
            onHorseTap={handleShowcaseHorseTap}
          />
        </div>

        {/* Gentle Top & Bottom Sky Mist (zero center obstruction, zero backdrop-filter) */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#2f5ea6]/65 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#244a8a]/80 via-[#244a8a]/32 to-transparent" />

        {/* Top Claymorphism Bar (Single-Row, Mobile-Friendly) */}
        <header className={`relative z-20 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 pt-3 pb-1.5 ${pickingHorse ? 'invisible' : ''}`}>
          <button
            type="button"
            onClick={() => {
              setTitleRevealKey((k) => k + 1);
              navigateScreen('title', 'back');
            }}
            className="min-h-[44px] px-3.5 py-2 clay-btn-cream clay-press font-display-turf font-black italic text-base sm:text-xl tracking-wide text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <img src="./brand/icon-192.png" alt="" className="w-7 h-7 -ml-1 shrink-0" />
            <span>horse<span className="text-amber-600">fun</span></span>
          </button>

          {/* Desktop Quick Nav Pill Rail */}
          <nav className="hidden lg:flex short:flex min-w-0 items-center gap-1.5 px-2.5 py-1.5 clay-card rounded-full overflow-x-auto no-scrollbar">
            {navTabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => navigateScreen(tab.id, 'tab')}
                className="min-h-[34px] px-3 py-1 rounded-full text-xs font-extrabold text-slate-700 hover:bg-sky-100 hover:text-sky-900 transition-colors whitespace-nowrap shrink-0"
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                playUiSound('confirm', settings.masterVolume, false);
                setDailyBonusOpen(true);
              }}
              className={`min-h-[44px] px-3 py-2 clay-press text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                dailyReady ? 'clay-btn-amber anim-clay-pulse' : 'clay-btn-cream'
              }`}
              title="Günlük jeton ödülü"
            >
              <Gift className="w-4 h-4 text-amber-700" />
              <span className="hidden sm:inline">
                {dailyReady ? 'Günlük Ödül' : 'Bonus'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigateScreen('gear_shop', 'nav')}
              className="min-h-[44px] px-3 py-2 clay-btn-cream clay-press text-xs font-mono font-extrabold text-amber-700 flex items-center gap-1.5 tabular-nums whitespace-nowrap shrink-0"
              title="Jetonlar ve teçhizat mağazası"
            >
              <Coins className="w-4 h-4 text-amber-500" />
              <span>{save.tokens ?? 0}</span>
            </button>

            <button
              type="button"
              onClick={() => navigateScreen('settings', 'nav')}
              aria-label="Ayarlar"
              className="min-w-[44px] min-h-[44px] px-3 py-2 clay-btn-cream clay-bubble clay-press text-xs font-extrabold flex items-center justify-center gap-1.5 shrink-0"
            >
              <Settings className="w-4 h-4 text-sky-600" />
              <span className="hidden md:inline">Ayarlar</span>
            </button>
          </div>
        </header>

        {/* Main Interactive Stage: Cascading Şehir -> Koşu -> At Menu + Live 3D Showcase */}
        {hubDrawerOpen && <OnBack run={() => setHubDrawerOpen(false)} />}
        {confirmNewCareer && <OnBack run={() => setConfirmNewCareer(false)} />}
        <main className={`anim-screen-enter relative z-10 flex-1 min-h-0 flex flex-col px-3 sm:px-6 pb-3 sm:pb-5 pt-1 gap-2 pointer-events-none overflow-hidden ${pickingHorse ? 'invisible' : ''}`}>
          {/* Compact Mobile Quick-Access Bar (keeps all modes 1 tap away without any bottom KOŞ! dock) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pointer-events-auto shrink-0 lg:hidden short:hidden pb-0.5">
            <button
              type="button"
              onClick={() => {
                unlockSharedAudioContext();
                playUiSound('confirm', settings.masterVolume, false);
                startTutorialRace();
              }}
              className="min-h-[36px] px-2.5 py-1 clay-btn-coral clay-press text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Eğitim</span>
            </button>
            <button
              type="button"
              onClick={() => navigateScreen('career', 'nav')}
              className="min-h-[36px] px-2.5 py-1 clay-btn-amber clay-press text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Kariyer</span>
            </button>
            <button
              type="button"
              onClick={() => navigateScreen('online', 'nav')}
              className="min-h-[36px] px-2.5 py-1 clay-btn-coral clay-press text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Online yarış</span>
            </button>
            <button
              type="button"
              onClick={() => navigateScreen('tjk_live', 'nav')}
              className="min-h-[36px] px-2.5 py-1 clay-btn-emerald clay-press text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Canlı yarış</span>
            </button>
            <button
              type="button"
              onClick={() => navigateScreen('my_horse', 'nav')}
              className="min-h-[36px] px-2.5 py-1 clay-btn-violet clay-press text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Atım</span>
            </button>
            <button
              type="button"
              onClick={() => navigateScreen('stable', 'nav')}
              className="min-h-[36px] px-2.5 py-1 clay-btn-sky clay-press text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Ahır</span>
            </button>
            <button
              type="button"
              onClick={() => navigateScreen('gear_shop', 'nav')}
              className="min-h-[36px] px-2.5 py-1 clay-btn-cream clay-press text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-violet-600" />
              <span>Mağaza</span>
            </button>
            <button
              type="button"
              onClick={() => navigateScreen('gallery', 'nav')}
              className="min-h-[36px] px-2.5 py-1 clay-btn-cream clay-press text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <ImageIcon className="w-3.5 h-3.5 text-sky-600" />
              <span>Galeri</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playUiSound('tab', settings.masterVolume, false);
                setHubDrawerOpen(true);
              }}
              className="min-h-[36px] px-2.5 py-1 clay-btn-violet clay-press text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Müze & Etap</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 flex flex-col lg:flex-row short:flex-row items-stretch gap-3 overflow-hidden">
            {/* Mobile Top Window: Lets 3D Horse & Jockey shine visibly above the cascading menu */}
            <div className="h-[27dvh] min-h-[132px] lg:hidden short:hidden shrink-0 flex flex-col items-center justify-end pb-1 pointer-events-none">
              {horseTapToast ? (
                <div
                  key={horseTapToast}
                  className="anim-clay-bounce px-3.5 py-1 rounded-full clay-btn-amber text-xs font-extrabold shadow-md"
                >
                  {horseTapToast}
                </div>
              ) : (
                <div className="px-3 py-1 rounded-full clay-card-dark text-[11px] font-semibold text-sky-100 opacity-90">
                  {currentHorse.name} · {currentJockey.name} · Dokun & Sürükle 360°
                </div>
              )}
            </div>

            {/* Cascading Step-by-Step Unfolding Menu: Şehir Seç -> Koşuyu Seç -> Atı Seç -> Yarış Başlasın */}
            <div className="w-full lg:w-[530px] short:w-[58%] xl:w-[560px] flex-1 lg:flex-none short:flex-none min-h-0 flex flex-col pointer-events-auto">
              <CascadeRaceFlow
                save={save}
                masterVolume={settings.masterVolume}
                selectedHorseId={currentHorse.id}
                selectedJockeyId={currentJockey.id}
                onSelectHorseOnly={(horseId) => {
                  if (horseId !== save.selectedHorseId) {
                    updateSave({ ...save, selectedHorseId: horseId });
                  }
                }}
                onSelectJockeyOnly={(jockeyId) => {
                  if (jockeyId !== save.selectedJockeyId) {
                    updateSave({ ...save, selectedJockeyId: jockeyId });
                  }
                }}
                onLaunchSelection={(selection: SelectedRaceSelection, horseId: string, jockeyId: string) => {
                  if (
                    horseId !== save.selectedHorseId ||
                    jockeyId !== save.selectedJockeyId
                  ) {
                    updateSave({
                      ...save,
                      selectedHorseId: horseId,
                      selectedJockeyId: jockeyId,
                    });
                  }
                  if (selection.kind === 'regional') {
                    startRegionalRace(selection.race, selection.prefs, {
                      horseId,
                      jockeyId,
                    });
                  } else if (selection.kind === 'career') {
                    startCareerStage(selection.stage, selection.prefs, {
                      horseId,
                      jockeyId,
                    });
                  } else {
                    startCityRace(selection.config, {
                      horseId,
                      jockeyId,
                    });
                  }
                }}
                onOpenFullMap={() => navigateScreen('calendar', 'nav')}
                onPickingChange={setPickingHorse}
              />
            </div>

            {/* Desktop Right-Side 3D Showcase Framing & Quick Console Drawer Pill */}
            <div className="hidden lg:flex lg:flex-1 flex-col items-end justify-between py-1 pointer-events-none">
              <div className="flex items-center gap-2 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => {
                    unlockSharedAudioContext();
                    playUiSound('confirm', settings.masterVolume, false);
                    startTutorialRace();
                  }}
                  className="min-h-[40px] px-3.5 py-1.5 clay-btn-coral clay-press text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <GraduationCap className="w-4 h-4" />
                  <span>Eğitim Yarışı</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playUiSound('tab', settings.masterVolume, false);
                    setHubDrawerOpen(true);
                  }}
                  className="min-h-[40px] px-3.5 py-1.5 clay-btn-violet clay-press text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Etaplar & Müze</span>
                </button>
              </div>

              <div className="self-center mb-4">
                {horseTapToast ? (
                  <div
                    key={horseTapToast}
                    className="anim-clay-bounce px-4 py-1.5 rounded-full clay-btn-amber text-xs font-extrabold shadow-md"
                  >
                    {horseTapToast}
                  </div>
                ) : (
                  <div className="px-3.5 py-1.5 rounded-full clay-card-dark text-xs font-semibold text-sky-100 opacity-90">
                    {currentHorse.name} · {currentJockey.name} · Atına dokun zıplasın · Sürükle 360°
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>

        {/* Clay Slide-Up / Centered Console Drawer (12 Stages, Squad, Museum & Modes) */}
        {hubDrawerOpen && (
          <div className="fixed inset-0 z-40 bg-[#0d1c38]/70 flex items-end sm:items-center justify-center p-2 sm:p-4">
            <div className="anim-modal-enter w-full max-w-xl max-h-[86dvh] clay-card p-4 sm:p-5 flex flex-col gap-3 overflow-hidden">
              {/* Drawer Top Row: L1/R1 Tabs + Close Bubble */}
              <div className="shrink-0 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const order: ('launch' | 'squad' | 'modes')[] = ['launch', 'squad', 'modes'];
                    playUiSound('tab', settings.masterVolume, false);
                    setHubDockTab((prev) => order[(order.indexOf(prev) + 2) % order.length]);
                  }}
                  title="Önceki Sekme (Q)"
                  className="hidden sm:flex min-h-[40px] px-2.5 clay-btn-cream clay-press text-[11px] font-mono font-bold items-center gap-0.5 shrink-0"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>L1</span>
                </button>

                <div className="flex-1 min-w-0 grid grid-cols-3 gap-1 clay-inset p-1">
                  {(
                    [
                      { id: 'launch', label: 'Etaplar' },
                      { id: 'squad', label: 'Ekip & Kayıt' },
                      { id: 'modes', label: 'Müze & Mod' },
                    ] as const
                  ).map((t) => {
                    const active = hubDockTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          if (hubDockTab !== t.id) {
                            playUiSound('tab', settings.masterVolume, false);
                            setHubDockTab(t.id);
                          }
                        }}
                        className={`min-h-[38px] min-w-0 px-1.5 sm:px-2 py-1.5 rounded-2xl text-[11px] sm:text-xs font-extrabold transition-all whitespace-nowrap truncate ${
                          active
                            ? 'clay-btn-amber'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const order: ('launch' | 'squad' | 'modes')[] = ['launch', 'squad', 'modes'];
                    playUiSound('tab', settings.masterVolume, false);
                    setHubDockTab((prev) => order[(order.indexOf(prev) + 1) % order.length]);
                  }}
                  title="Sonraki Sekme (E)"
                  className="hidden sm:flex min-h-[40px] px-2.5 clay-btn-cream clay-press text-[11px] font-mono font-bold items-center gap-0.5 shrink-0"
                >
                  <span>R1</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playUiSound('back', settings.masterVolume, false);
                    setHubDrawerOpen(false);
                  }}
                  aria-label="Kapat"
                  className="min-w-[42px] min-h-[42px] clay-btn-coral clay-bubble clay-press flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Drawer Body */}
              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                {hubDockTab === 'launch' && (
                  <div key="launch" className="anim-tab-panel flex flex-col gap-3">
                    <section className="clay-card-soft p-4 flex flex-col gap-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-extrabold text-amber-700">
                          Etap {selectedHubStage.level} / {totalStages} ·{' '}
                          {selectedHubCleared?.trophyWon
                            ? 'Kupa Kazanıldı'
                            : selectedHubCleared
                              ? `En İyi ${selectedHubCleared.bestRank}.`
                              : selectedHubUnlocked
                                ? 'Şampiyonluk Koşusu'
                                : 'Kilitli Etap'}
                        </span>
                        <span className="font-mono tabular-nums text-emerald-700 font-extrabold">
                          {save.xp} XP · {save.skillPoints} GP
                        </span>
                      </div>

                      <div>
                        <h2 className="font-display-turf font-black italic text-2xl sm:text-3xl text-slate-900 leading-none">
                          {selectedHubStage.raceName}
                        </h2>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
                          <span>{nextHippo.name}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums font-mono">{selectedHubStage.distanceMeters} m</span>
                          <span aria-hidden="true">·</span>
                          <span>{SURFACE_LABEL[selectedHubStage.surface]}</span>
                          {selectedHubCleared && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums font-mono text-emerald-700 font-bold">
                                {formatRaceTime(selectedHubCleared.bestTimeSec, 2)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* 12-Stage Interactive Clay Progress */}
                      <div className="clay-inset p-3 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-slate-700">Kariyer & Bölge İlerlemesi</span>
                          <span className="font-mono tabular-nums text-slate-700">
                            <strong className="text-emerald-700">{trophiesWon}</strong>/{totalStages} Kupa ·{' '}
                            <strong className="text-sky-700">{stagesClearedCount}</strong> Koşu ·{' '}
                            <button
                              type="button"
                              onClick={() => {
                                setHubDrawerOpen(false);
                                navigateScreen('calendar', 'nav');
                              }}
                              className="text-amber-700 underline"
                            >
                              {regionalTotalWins}/{HIPPODROMES.length * 10} Bölge
                            </button>
                          </span>
                        </div>

                        <div
                          className="relative h-3 rounded-full bg-white/80 shadow-inner overflow-hidden"
                          role="progressbar"
                          aria-valuenow={trophiesWon}
                          aria-valuemin={0}
                          aria-valuemax={totalStages}
                          aria-label="Kariyer etap ilerlemesi"
                        >
                          <div
                            className="absolute inset-y-0 left-0 bg-sky-300/60 transition-all duration-300"
                            style={{ width: `${unlockedPct}%` }}
                          />
                          <div
                            className="relative h-full rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-emerald-500 transition-all duration-300"
                            style={{ width: `${Math.max(trophiesWon > 0 ? 5 : 0, trophyPct)}%` }}
                          />
                        </div>

                        <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                          {CAREER_STAGES.map((st) => {
                            const cleared = save.clearedStages[st.level];
                            const unlocked = st.level <= save.highestUnlockedStage;
                            const won = Boolean(cleared?.trophyWon);
                            const isSelected = selectedHubStage.level === st.level;

                            return (
                              <button
                                key={st.level}
                                type="button"
                                onClick={() => {
                                  playUiSound('nav', settings.masterVolume, false);
                                  setHubStageOverride(st.level);
                                }}
                                title={`Etap ${st.level}: ${st.raceName}`}
                                className={`h-8 rounded-xl text-[11px] font-mono font-extrabold flex items-center justify-center transition-transform active:scale-95 tabular-nums ${
                                  isSelected
                                    ? 'clay-btn-amber'
                                    : won
                                      ? 'clay-btn-emerald'
                                      : cleared
                                        ? 'clay-btn-sky'
                                        : unlocked
                                          ? 'clay-btn-cream text-slate-800'
                                          : 'bg-slate-200/80 text-slate-400 border border-white/60'
                                }`}
                              >
                                {won ? (
                                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                                ) : !unlocked ? (
                                  <Lock className="w-3 h-3" />
                                ) : (
                                  st.level
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {selectedHubUnlocked ? (
                        <button
                          onClick={() => {
                            unlockSharedAudioContext();
                            playUiSound('confirm', settings.masterVolume, false);
                            setHubDrawerOpen(false);
                            startCareerStage(selectedHubStage);
                          }}
                          className="min-h-[52px] w-full px-6 py-3 clay-cushion-amber font-display-turf text-2xl font-black tracking-wide flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          <Play className="w-5 h-5 fill-current" />
                          <span>
                            {selectedHubStage.level === defaultNextStage.level
                              ? 'YARIŞA GİR'
                              : `ETAP ${selectedHubStage.level} KOŞUSUNA GİR`}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setHubStageOverride(null)}
                          className="min-h-[46px] w-full px-4 py-2.5 clay-btn-cream clay-press text-xs font-extrabold flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          <Lock className="w-4 h-4 text-amber-600" />
                          <span>Kilitli · Etap {defaultNextStage.level}&apos;e Dön</span>
                        </button>
                      )}

                      <div className="grid grid-cols-3 gap-2">
                        <button
                          onClick={() => {
                            setHubDrawerOpen(false);
                            navigateScreen('calendar', 'nav');
                          }}
                          className="min-h-[44px] px-2.5 py-2 clay-btn-sky clay-press text-xs font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <MapPin className="w-4 h-4 shrink-0" />
                          <span>Harita</span>
                        </button>

                        <button
                          onClick={() => {
                            setHubDrawerOpen(false);
                            navigateScreen('free_race', 'nav');
                          }}
                          className="min-h-[44px] px-2.5 py-2 clay-btn-emerald clay-press text-xs font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <Flag className="w-4 h-4 shrink-0" />
                          <span>Serbest</span>
                        </button>

                        {!confirmNewCareer ? (
                          <button
                            onClick={() => setConfirmNewCareer(true)}
                            className="min-h-[44px] px-2.5 py-2 clay-btn-cream clay-press text-xs font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <PlusCircle className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>Yeni</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => {
                                const fresh = createInitialCareerSave(currentHorse.id, currentJockey.id);
                                updateSave(fresh);
                                setHubStageOverride(null);
                                setConfirmNewCareer(false);
                                setHubDrawerOpen(false);
                                navigateScreen('select_horse', 'confirm');
                              }}
                              className="min-h-[44px] flex-1 px-2 py-2 clay-btn-coral clay-press text-[11px] font-extrabold whitespace-nowrap"
                            >
                              Sıfırla
                            </button>
                            <button
                              onClick={() => setConfirmNewCareer(false)}
                              className="min-h-[44px] px-2 py-2 clay-btn-cream clay-press text-[11px] font-bold whitespace-nowrap"
                            >
                              İptal
                            </button>
                          </div>
                        )}
                      </div>
                    </section>
                  </div>
                )}

                {hubDockTab === 'squad' && (
                  <div key="squad" className="anim-tab-panel flex flex-col gap-3">
                    <section className="clay-card-soft p-4 flex flex-col gap-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-extrabold text-slate-800">Aktif Yarış Ekibi</span>
                        <button
                          onClick={() => {
                            setHubDrawerOpen(false);
                            navigateScreen('stable', 'nav');
                          }}
                          className="px-3 py-1.5 clay-btn-amber clay-press text-xs font-extrabold flex items-center gap-1 whitespace-nowrap"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>Ahırda Geliştir</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          onClick={() => {
                            setHubDrawerOpen(false);
                            navigateScreen('select_horse', 'nav');
                          }}
                          className="min-h-[68px] p-3 clay-btn-cream clay-press text-left flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-bold text-amber-600 flex items-center gap-1">
                              <Sparkles className="w-3 h-3 shrink-0" />
                              <span>Safkan</span>
                            </div>
                            <div className="text-sm font-extrabold text-slate-900 truncate mt-0.5">
                              {currentHorse.name}
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-[10px] font-mono font-bold text-slate-600 tabular-nums">
                              <span>{horsePoints(currentHorse, applyUpgradesToStats(currentHorse.stats, horseUpgrades))} / 100 puan</span>
                                                                                        </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>

                        <button
                          onClick={() => {
                            setHubDrawerOpen(false);
                            navigateScreen('select_jockey', 'nav');
                          }}
                          className="min-h-[68px] p-3 clay-btn-cream clay-press text-left flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-bold text-sky-600 flex items-center gap-1">
                              <User className="w-3 h-3 shrink-0" />
                              <span>Jokey</span>
                            </div>
                            <div className="text-sm font-extrabold text-slate-900 truncate mt-0.5">
                              {currentJockey.name}
                            </div>
                            <div className="mt-1 text-[10px] font-semibold text-sky-700 truncate">
                              {currentJockey.specialtyLabel}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </button>
                      </div>
                    </section>

                    <section className="clay-card-soft p-4 flex flex-col gap-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                          <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>Son Koşular</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setHubDrawerOpen(false);
                            navigateScreen('history', 'nav');
                          }}
                          className="font-mono text-[11px] font-extrabold text-sky-700 underline tabular-nums whitespace-nowrap"
                        >
                          {Object.values(save.horseRecords).reduce((s, r) => s + (r.wins ?? 0), 0)} Zafer ·{' '}
                          {Object.values(save.horseRecords).reduce((s, r) => s + (r.races ?? 0), 0)} Koşu →
                        </button>
                      </div>

                      {recentRuns.length > 0 ? (
                        <div className="flex flex-col gap-1.5">
                          {recentRuns.map((run) => (
                            <div
                              key={run.id}
                              className="p-2.5 clay-inset flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-7 h-6 rounded-xl font-mono font-black text-[11px] flex items-center justify-center shrink-0 tabular-nums ${
                                    run.rank === 1
                                      ? 'clay-btn-amber'
                                      : run.rank <= 3
                                        ? 'clay-btn-sky'
                                        : 'bg-white text-slate-700'
                                  }`}
                                >
                                  {run.rank}.
                                </span>
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 truncate">{run.raceName}</div>
                                  <div className="text-[10.5px] text-slate-600 truncate">
                                    {run.hippodromeName} · {run.distanceMeters}m
                                  </div>
                                </div>
                              </div>
                              <div className="text-right shrink-0 font-mono tabular-nums">
                                <div className="text-[11px] font-extrabold text-slate-900">
                                  {formatRaceTime(run.finishTimeSec, 2)}
                                </div>
                                <div
                                  className={`text-[10px] font-bold ${
                                    run.rank === 1 ? 'text-emerald-700' : 'text-slate-500'
                                  }`}
                                >
                                  {run.rank === 1 ? 'Kazanıldı' : 'Koşuldu'}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="py-4 text-center text-xs text-slate-600 font-medium">
                          Henüz koşu tamamlanmadı — <strong>Şehir → Koşu → At</strong> adımlarıyla ilk yarışa başla!
                        </div>
                      )}
                    </section>
                  </div>
                )}

                {hubDockTab === 'modes' && (
                  <div key="modes" className="anim-tab-panel flex flex-col gap-3">
                    <section className="clay-card-soft p-4 flex flex-col gap-3">
                      <div className="text-xs font-extrabold text-amber-700 tracking-wide">
                        Müze, Başarımlar & Oyun Modları
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        {museumLinks.map((item) => (
                          <button
                            key={item.id}
                            onClick={() => {
                              setHubDrawerOpen(false);
                              navigateScreen(item.id, 'nav');
                            }}
                            className="min-h-[54px] px-3 py-2.5 clay-btn-cream clay-press text-left flex items-center gap-2.5"
                          >
                            {item.icon}
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-slate-900 truncate">{item.label}</div>
                              <div className="text-[11px] font-semibold text-slate-500 tabular-nums truncate">
                                {item.sub}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/80">
                        <button
                          onClick={() => {
                            setHubDrawerOpen(false);
                            navigateScreen('tjk_live', 'nav');
                          }}
                          className="col-span-2 min-h-[48px] px-3 py-2 clay-btn-emerald clay-press text-xs font-black flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          <Radio className="w-4 h-4 shrink-0" />
                          <span>CANLI YARIŞ (GÜNLÜK PROGRAM)</span>
                        </button>
                        <button
                          onClick={() => {
                            setHubDrawerOpen(false);
                            navigateScreen('gear_shop', 'nav');
                          }}
                          className="min-h-[46px] px-3 py-2 clay-btn-amber clay-press text-xs font-extrabold flex items-center gap-2 whitespace-nowrap"
                        >
                          <ShoppingBag className="w-4 h-4 shrink-0" />
                          <span>Kozmetik Mağaza</span>
                        </button>
                        <button
                          onClick={() => {
                            setHubDrawerOpen(false);
                            unlockSharedAudioContext();
                            playUiSound('confirm', settings.masterVolume, false);
                            startTutorialRace();
                          }}
                          className="min-h-[46px] px-3 py-2 clay-btn-coral clay-press text-xs font-extrabold flex items-center gap-2 whitespace-nowrap"
                        >
                          <GraduationCap className="w-4 h-4 shrink-0" />
                          <span>Eğitim Yarışı</span>
                        </button>
                        <button
                          onClick={() => {
                            setHubDrawerOpen(false);
                            navigateScreen('scenarios', 'nav');
                          }}
                          className="min-h-[46px] px-3 py-2 clay-btn-sky clay-press text-xs font-extrabold flex items-center gap-2 whitespace-nowrap"
                        >
                          <Flag className="w-4 h-4 shrink-0" />
                          <span>Senaryolar</span>
                        </button>
                        <button
                          onClick={() => {
                            setHubDrawerOpen(false);
                            navigateScreen('stats', 'nav');
                          }}
                          className="min-h-[46px] px-3 py-2 clay-btn-violet clay-press text-xs font-extrabold flex items-center gap-2 whitespace-nowrap"
                        >
                          <BarChart3 className="w-4 h-4 shrink-0" />
                          <span>İstatistik</span>
                        </button>
                      </div>
                    </section>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {dailyBonusOpen && <OnBack run={() => setDailyBonusOpen(false)} />}
        {dailyBonusOpen && (
          <DailyBonusModal
            save={save}
            onClaim={handleClaimDailyBonus}
            onOpenShop={() => {
              setDailyBonusOpen(false);
              setScreen('gear_shop');
            }}
            onClose={() => setDailyBonusOpen(false)}
          />
        )}
      </div>
    );
  }

  if (screen === 'career') {
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-contain">
        <CareerScreen
          save={save}
          masterVolume={settings.masterVolume}
          outcome={storyOutcome}
          onOutcomeSeen={() => setStoryOutcome(null)}
          onSave={updateSave}
          onRace={startStoryRace}
          onStable={() => {
            setStableBack('career');
            navigateScreen('stable', 'nav');
          }}
          onBack={() => navigateScreen('title', 'back')}
        />
      </div>
    );
  }

  if (screen === 'select_horse') {
    return (
      <div className="relative w-full h-[100dvh] overflow-hidden bg-[#5690dc]">
        <div className="absolute inset-0">
          <Showcase3DCanvas mode="horse" horse={currentHorse} jockey={wearing(currentJockey, currentHorse)} equippedGear={save.equippedGear} autoRotate />
        </div>
        <HorsePicker
          save={save}
          masterVolume={settings.masterVolume}
          horseId={currentHorse.id}
          jockeyId={currentJockey.id}
          title="Atını seç"
          subtitle="Yarışlara bu atla gireceksin"
          cta="Bu atı seç"
          onHorse={(id) => updateSave({ ...save, selectedHorseId: id })}
          onJockey={(id) => updateSave({ ...save, selectedJockeyId: id })}
          onConfirm={() => navigateScreen('hub', 'confirm')}
          onBack={() => navigateScreen('hub', 'back')}
        />
      </div>
    );
  }

  if (screen === 'select_jockey' || screen === 'stable') {
    const mode = screen === 'select_jockey' ? 'jockey' : 'stable';
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-contain">
        <SelectionStudioScreen
          mode={mode}
          save={save}
          onSelectJockey={(id) => {
            updateSave({ ...save, selectedJockeyId: id });
            navigateScreen('hub', 'confirm');
          }}
          onUpgradeStat={handleUpgradeStat}
          onBack={() => {
            navigateScreen(stableBack, 'back');
            setStableBack('hub');
          }}
        />
      </div>
    );
  }

  if (screen === 'calendar') {
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-contain">
        <TurkeyCareerMapScreen
          save={save}
          onStartCareerStage={startCareerStage}
          onStartRegionalRace={startRegionalRace}
          onStartCityRace={startCityRace}
          onSelectTeam={(horseId, jockeyId) => {
            updateSave({
              ...save,
              selectedHorseId: horseId,
              selectedJockeyId: jockeyId,
            });
          }}
          onBack={() => navigateScreen('hub', 'back')}
        />
      </div>
    );
  }

  if (screen === 'trophies' || screen === 'scenarios') {
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-contain">
        <TrophiesAndScenariosScreen
          save={save}
          initialTab={screen === 'trophies' ? 'trophies' : 'scenarios'}
          onStartScenario={startScenario}
          onBack={() => navigateScreen('hub', 'back')}
        />
      </div>
    );
  }

  if (screen === 'history' || screen === 'records' || screen === 'stats') {
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-contain">
        <HistoryAndRecordsScreen
          save={save}
          initialTab={screen}
          onPlaySavedReplay={handlePlaySavedReplay}
          onToggleFavoriteHistory={(id) => {
            const next = toggleFavoriteHistoryEntry(save, id);
            setSave(next);
          }}
          onDeleteHistory={(id) => {
            const { save: next, removedReplayId } = deleteHistoryEntry(save, id);
            setSave(next);
            if (removedReplayId) {
              void deleteRaceReplay10s(removedReplayId);
            }
          }}
          onBack={() => navigateScreen('hub', 'back')}
        />
      </div>
    );
  }

  if (screen === 'photofinish') {
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-contain">
        <PhotoFinishArchiveScreen save={save} onBack={() => navigateScreen('hub', 'back')} />
      </div>
    );
  }

  if (screen === 'gallery') {
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-contain">
        <TrophyGalleryScreen
          save={save}
          onGoToCalendar={() => navigateScreen('calendar', 'nav')}
          onBack={() => navigateScreen('hub', 'back')}
        />
      </div>
    );
  }

  if (screen === 'gear_shop') {
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-contain">
        <CosmeticShopScreen
          save={save}
          onPurchaseGear={handlePurchaseGear}
          onEquipGear={handleEquipGear}
          onOpenDailyBonus={() => setDailyBonusOpen(true)}
          onBack={() => navigateScreen('hub', 'back')}
          onWatchAd={ads.rewardReady ? () => void earnTokens(AD_TOKENS) : undefined}
        />
        {dailyBonusOpen && <OnBack run={() => setDailyBonusOpen(false)} />}
        {dailyBonusOpen && (
          <DailyBonusModal
            save={save}
            onClaim={handleClaimDailyBonus}
            onOpenShop={() => setDailyBonusOpen(false)}
            onClose={() => setDailyBonusOpen(false)}
          />
        )}
      </div>
    );
  }

  if (screen === 'free_race') {
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-contain">
        <FreeRaceScreen
          save={save}
          defaultHorseId={save.selectedHorseId}
          defaultJockeyId={save.selectedJockeyId}
          onStartFreeRace={startFreeRace}
          onBack={() => navigateScreen('hub', 'back')}
        />
      </div>
    );
  }

  if (screen === 'tjk_live') {
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-contain">
        <TjkLiveModeScreen
          save={save}
          initialContext={tjkResumeContext}
          onStartTjkRace={startTjkLiveRace}
          onBack={() => navigateScreen('title', 'back')}
        />
      </div>
    );
  }

  if (screen === 'my_horse') {
    return (
      <MyHorseScreen
        save={save}
        horse={currentHorse}
        jockey={currentJockey}
        masterVolume={settings.masterVolume}
        onSave={updateSave}
        onTrain={handleUpgradeStat}
        onBack={() => navigateScreen(myHorseBack, 'back')}
      />
    );
  }

  if (screen === 'online') {
    return (
      <OnlineScreen
        horseId={save.selectedHorseId}
        dress={(id) => dressFor(save, id)}
        masterVolume={settings.masterVolume}
        invitation={invitation}
        called={calledTo}
        onCalledIn={() => setCalledTo(null)}
        ticket={ticket}
        onTicketUsed={() => setTicket(null)}
        onMyHorse={() => { setMyHorseBack('online'); navigateScreen('my_horse', 'nav'); }}
        onHorse={(id) => updateSave({ ...save, selectedHorseId: id })}
        onBack={() => navigateScreen('title', 'back')}
      />
    );
  }

  if (screen === 'settings') {
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-x-hidden overflow-y-auto overscroll-contain">
        <SettingsScreen
          settings={settings}
          onChange={updateSettings}
          onGuide={() => guide('Anladım')}
          onBack={() => navigateScreen('hub', 'back')}
        />
      </div>
    );
  }

  if (screen === 'saved_replay' && activeSavedReplay) {
    return (
      <div className="relative w-full h-[100dvh] overflow-hidden bg-[#06090e]">
        <RaceCanvas3D
          key={`saved_${savedReplayKey}`}
          savedReplay={activeSavedReplay}
          settings={settings}
          controllerRef={controllerRef}
          onHudUpdate={setHud}
          onReplayUpdate={setReplayState}
          onRaceFinished={() => {}}
          onPauseToggle={() => {}}
        />
        {replayState && (
          <ReplayHud
            state={replayState}
            title={activeSavedReplay.raceName}
            controls={() => controllerRef.current?.replay ?? null}
            canChooseScope={false}
            onExit={() => {
              setActiveSavedReplay(null);
              setScreen('history');
            }}
          />
        )}
      </div>
    );
  }

  if (screen === 'daily') {
    return (
      <div key={screen} className="anim-screen-enter w-full h-[100dvh] overflow-y-auto">
        <DailyScreen
          ghost={ghost}
          onRace={startDailyRace}
          onBack={() => {
            setGhost(null);
            navigateScreen('title', 'back');
          }}
        />
      </div>
    );
  }

  // ------------------ RACING SCREEN ------------------
  const currentStageLevel = activeRaceConfig?.stage?.level;
  const nextStageObj =
    currentStageLevel && currentStageLevel < CAREER_STAGES.length
      ? CAREER_STAGES.find((s) => s.level === currentStageLevel + 1)
      : undefined;
  const currentRegional = activeRaceConfig?.regionalRace;
  const nextRegionalRaceObj =
    currentRegional && currentRegional.tier < 10
      ? getRegionalRaces(currentRegional.hippodromeId).find(
          (r) => r.tier === currentRegional.tier + 1
        )
      : undefined;
  const canAdvanceNext =
    Boolean(raceResult?.summary.unlockedNextStage) &&
    ((Boolean(nextStageObj) && activeRaceConfig?.mode === 'career') ||
      Boolean(nextRegionalRaceObj));

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#06090e]">
      {activeRaceConfig && (
        <RaceCanvas3D
          key={raceRunKey}
          raceConfig={activeRaceConfig}
          settings={settings}
          controllerRef={controllerRef}
          onHudUpdate={setHud}
          onReplayUpdate={setReplayState}
          onRaceFinished={handleRaceFinished}
          onPauseToggle={togglePause}
          tutorialHook={isTutorialRace ? handleTutorialHook : undefined}
        />
      )}

      {inReplay ? (
        replayState && (
          <ReplayHud
            state={replayState}
            title={activeRaceConfig?.raceName ?? ''}
            controls={() => controllerRef.current?.replay ?? null}
            canChooseScope
            share={raceResult ? { film, caption: clipCaption(raceResult.summary, raceResult.photoEntry) } : undefined}
            onExit={leaveReplay}
          />
        )
      ) : activeRaceConfig?.firstRace ? (
        <FirstRaceHud
          hud={hud}
          controllerRef={controllerRef}
          onPause={togglePause}
          onCareer={() => { controllerRef.current?.silenceCommentaryAndSfx(); setScreen('career'); }}
          onDaily={() => { controllerRef.current?.silenceCommentaryAndSfx(); setScreen('daily'); }}
          onMenu={() => { controllerRef.current?.silenceCommentaryAndSfx(); setScreen('title'); }}
        />
      ) : (
        <LiveRaceHud
          hud={hud}
          settings={settings}
          controllerRef={controllerRef}
          onPause={togglePause}
          onOpenResults={() => {
            controllerRef.current?.silenceCommentaryAndSfx();
            menuMusicEngine.unlock();
            if (activeRaceConfig?.daily) {
              // Its result has a page of its own
              controllerRef.current?.skipPostFinishCooldown();
              toDaily.current = true;
              if (raceResult) setScreen('daily');
              return;
            }
            if (raceResult) {
              setResultsModalOpen(true);
            } else {
              controllerRef.current?.skipPostFinishCooldown();
              setResultsModalOpen(true);
            }
          }}
          tutorialStep={tutorialHint}
        />
      )}

      {activeRaceConfig?.daily?.ghost && !inReplay && <GhostGap ghost={activeRaceConfig.daily.ghost} hud={hud} />}

      {transitionBanner && (
        <div className="absolute inset-0 z-40 bg-[#17305b]/92 flex flex-col items-center justify-center text-center p-6">
          <div className="clay-card px-8 py-6 max-w-md w-full flex flex-col items-center gap-2">
            <div className="px-3 py-1 rounded-full clay-btn-amber text-xs font-extrabold tracking-wide">
              Sonraki Etap Yükleniyor
            </div>
            <div className="font-display-turf font-black italic text-3xl sm:text-4xl text-slate-900 mt-1">
              {transitionBanner}
            </div>
          </div>
        </div>
      )}

      {paused && !resultsModalOpen && (
        <div className="absolute inset-0 z-30 bg-[#0d1c38]/75 flex items-center justify-center p-4">
          <div className="anim-modal-enter w-full max-w-sm max-h-full overflow-y-auto clay-card p-5 flex flex-col gap-2.5 text-center">
            <h2 className="font-display-turf text-3xl font-black italic text-slate-900">
              {activeRaceConfig?.online ? 'Yarış sürüyor' : 'Yarış Duraklatıldı'}
            </h2>
            <p className="text-xs font-semibold text-slate-600">
              {activeRaceConfig?.raceName} · {activeRaceConfig?.hippodrome.name}
            </p>
            <button
              onClick={togglePause}
              className="min-h-[50px] w-full py-3 clay-cushion-amber font-extrabold text-sm flex items-center justify-center gap-2 mt-1 whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" /> Yarışa Devam Et
            </button>
            {!activeRaceConfig?.online && !activeRaceConfig?.daily?.counts && !(activeRaceConfig?.story && hud.phase === 'racing') && (
              <button
                onClick={() =>
                  activeRaceConfig &&
                  launchRace(activeRaceConfig, {
                    scenarioId: activeScenarioId,
                    tutorial: isTutorialRace,
                  })
                }
                className="min-h-[46px] w-full py-2.5 clay-btn-sky clay-press font-extrabold text-xs flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" /> Yarışı Yeniden Başlat
              </button>
            )}
            <button
              role="switch"
              aria-checked={settings.cinematicOvertakes}
              onClick={() => updateSettings({ ...settings, cinematicOvertakes: !settings.cinematicOvertakes })}
              className="min-h-[46px] w-full py-2.5 px-4 clay-card-soft clay-press font-extrabold text-xs text-slate-800 flex items-center justify-between gap-2 whitespace-nowrap"
            >
              <span className="flex items-center gap-2"><Clapperboard className="w-4 h-4" /> Sinematik geçişler</span>
              <span>{settings.cinematicOvertakes ? 'Açık' : 'Gizli'}</span>
            </button>
            <ControlsPanel settings={settings} onChange={updateSettings} onGuide={activeRaceConfig?.online ? undefined : () => guide('Yarışa dön')} />
            <SoundPanel settings={settings} onChange={updateSettings} />
            <RaceViewPanel settings={settings} onChange={updateSettings} />
            <button
              onClick={leaveRace}
              className="min-h-[46px] w-full py-2.5 clay-btn-coral clay-press font-extrabold text-xs flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Home className="w-4 h-4" />{' '}
              {activeRaceConfig?.story && hud.phase === 'racing' ? 'Yarışı bırak (giderler ödenir)' : activeRaceConfig?.online ? 'Yarışı Bırak' : activeRaceConfig?.mode === 'tjk_live' ? 'Programa Dön' : 'Yarıştan Çık (Ana Menü)'}
            </button>
          </div>
        </div>
      )}

      {activeRaceConfig?.online && hud.phase === 'countdown' && hud.countdownSec > 3 && (
        <p className="ol-gates">Kapılar <b>{Math.ceil(hud.countdownSec)}</b> sn sonra açılıyor</p>
      )}
      {activeRaceConfig?.online && resultsModalOpen && !inReplay && (
        <OnlineResult
          photo={raceResult?.photoEntry.snapshotDataUrl}
          onVideo={raceResult ? () => setFilmingOnline(true) : undefined}
          onReplay={() => {
            setInReplay(true);
            controllerRef.current?.startReplay();
          }}
          onRoom={() => {
            const again = online.view.room?.open !== false;
            backToRoom();
            if (again) online.join({ kind: 'open' }, online.nickname, save.selectedHorseId, dressFor(save, save.selectedHorseId));
          }}
          onMeet={(code) => {
            backToRoom();
            online.join({ kind: 'friends', code, create: false, meet: true }, online.nickname, save.selectedHorseId, dressFor(save, save.selectedHorseId));
          }}
          onMenu={() => {
            backToRoom();
            setScreen('title');
          }}
        />
      )}

      {filmingOnline && raceResult && <ShareClip film={film} caption={clipCaption(raceResult.summary, raceResult.photoEntry)} onClose={() => setFilmingOnline(false)} />}

      {raceResult && resultsModalOpen && !inReplay && !activeRaceConfig?.online && (
        <PostRaceModal
          summary={raceResult.summary}
          photoEntry={raceResult.photoEntry}
          hasNextStage={!activeRaceConfig?.story && canAdvanceNext && settings.autoAdvanceCareer}
          replaySaved={Boolean(raceResult.replaySaved)}
          onSaveReplay10s={raceResult.historyEntryId ? handleSaveReplay10s : undefined}
          onNextStage={() => {
            if (nextRegionalRaceObj) {
              setTransitionBanner(
                `${nextRegionalRaceObj.raceName} · Seviye ${nextRegionalRaceObj.tier} (${nextRegionalRaceObj.difficultyLabel})`
              );
              setTimeout(() => {
                setTransitionBanner(null);
                startRegionalRace(nextRegionalRaceObj);
              }, 900);
              return;
            }
            if (!nextStageObj) return;
            setTransitionBanner(`${nextStageObj.raceName} · ${nextStageObj.distanceMeters}m`);
            setTimeout(() => {
              setTransitionBanner(null);
              startCareerStage(nextStageObj);
            }, 900);
          }}
          onRetry={() =>
            // The horse goes back to the gates as the last race left it
            activeRaceConfig?.story && save.story ? startStoryRace(activeRaceConfig.story.kind, save.story) :
            activeRaceConfig &&
            launchRace(activeRaceConfig, {
              scenarioId: activeScenarioId,
              tutorial: isTutorialRace,
            })
          }
          onWatchReplay={(scope) => {
            setInReplay(true);
            controllerRef.current?.startReplay(scope);
          }}
          film={film}
          onUpgradeHorse={() => setScreen('stable')}
          onDoublePrize={ads.rewardReady && !isTutorialRace ? earnTokens : undefined}
          onBackToTjkProgram={
            activeRaceConfig?.mode === 'tjk_live'
              ? async () => {
                  await breakBetweenRaces();
                  controllerRef.current?.silenceCommentaryAndSfx();
                  setRaceResult(null);
                  setResultsModalOpen(false);
                  setScreen('tjk_live');
                }
              : undefined
          }
          canRetry={!(activeRaceConfig?.story && (storyOutcome?.advanced || storyOutcome?.hurt))}
          onBackToStory={
            activeRaceConfig?.story
              ? async () => {
                  await breakBetweenRaces();
                  controllerRef.current?.silenceCommentaryAndSfx();
                  setRaceResult(null);
                  setResultsModalOpen(false);
                  setScreen('career');
                }
              : undefined
          }
          onMainMenu={async () => {
            await breakBetweenRaces();
            controllerRef.current?.silenceCommentaryAndSfx();
            setRaceResult(null);
            setResultsModalOpen(false);
            setScreen(activeRaceConfig?.mode === 'tjk_live' ? 'title' : 'hub');
          }}
        />
      )}
    </div>
  );
}
