import { isRaining, usualGoing } from '../data/weather';
import { goingLine, skyLine } from '../engine/announcer/phrases';
import { buzz } from '../utils/haptics';
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { HIPPODROMES } from '../data/roster';
import { signatureOf } from '../data/signatures';
import { courseFor } from '../data/tracks';
import { SpatialAudioEngine, unlockSharedAudioContext } from '../engine/AudioEngine';
import { AdaptiveResolution } from '../engine/AdaptiveResolution';
import { thinTurf } from '../engine/environment/turfBlades';
import { CameraDirector } from '../engine/CameraDirector';
import { WindStreaks } from '../engine/environment/windStreaks';
import { MOMENT_SEC, RideEvent, SHELTERED_SEC, DEEP_SEC } from '../engine/riding';
import { FieldRigs } from '../engine/FieldRigs';
import { Kickback, sprayOn } from '../engine/Kickback';
import { POSTER_SIZE, posterShot } from '../engine/posterShot';
import { ClipCaption, ClipShape, clipSize, FinishClip } from '../engine/FinishClip';
import { FocusPuller, RacePicture } from '../engine/RacePicture';
import { planFor, rememberPlan } from '../engine/racePlans';
import { placesOf, plansFor } from '../engine/tactics';
import { allOutFrom, breathDue, whipWorthIt } from '../engine/pacing';
import { RaceController } from '../engine/RaceController';
import { autoRider, joinStraight } from '../engine/firstRace';
import { makeDare, RaceDare, settleDare } from '../engine/raceDare';
import { BanterDirector } from '../engine/BanterDirector';
import { skyFor } from '../engine/environment/atmosphere';
import { buildRaceEnvironment } from '../engine/RaceEnvironment';
import { HORSES_STAY_SHARP } from '../engine/RaceMaterials';
import { HorseRig, preloadHorseGlbModel } from '../engine/HorseMeshBuilder';
import { RaceView } from '../engine/RaceView';
import { LINE_HOLD, ReplayControls, ReplayHud, ReplayStage } from '../engine/ReplayStage';
import type { GaugeState } from '../engine/gauge';
import type { Announcer } from '../engine/announcer/Announcer';
import { ENTRY_SECONDS, GateEntry } from '../engine/GateEntry';
import { Parade, ParadeCard } from '../engine/Parade';
import { ReplayCut, ReplayScope } from '../engine/ReplayPlayer';
import { onCourse, savedField } from '../engine/savedField';
import { BanterBubbles } from './BanterBubbles';
import { NameTags } from './NameTags';
import {
  FIXED_DT,
  RaceConfig,
  RaceSimulationEngine,
} from '../engine/RaceSimulationEngine';
import { TrackGeometryEngine } from '../engine/TrackGeometryEngine';
import { detectWebGLCapabilities } from '../engine/WebGLCaps';
import { TiltSteering } from '../utils/tilt';
import { formatRaceTime, formatTurfMargin } from '../utils/timeFormat';
import {
  CameraMode,
  DynamicWeatherEventType,
  GameSettings,
  HorseSimState,
  LaunchQuality,
  PhotoFinishEntry,
  PlayerInputState,
  RaceResultSummary,
  SavedRaceReplay,
  StartGateState,
  TempoStep,
  WeatherType,
  RideAdvice,
  RunningStyle,
} from '../types/game';

export interface PhotoReveal {
  url: string;
  /** Noses in the picture, in hundredths of its width and height. */
  noses: { place: number; name: string; number: number; x: number; y: number; isPlayer: boolean }[];
  rows: { place: number; name: string; silk: string; isPlayer: boolean; gap: string }[];
}

export interface HudSnapshot {
  /** Opening flyover before the stalls; the simulation is not running yet. */
  intro: boolean;
  introTitle?: string;
  /** What is special about riding in this town. */
  townNote?: string;
  /** The horse being presented before the race. */
  parade?: ParadeCard | null;
  /** Directed shot on screen, used for letterbox bars. */
  cinematic: 'overtake' | 'finish' | 'intro' | 'break' | 'home' | null;
  /** Counts up whenever the picture is about to cut; drives the wipe that hides the cut. */
  wipeSeq?: number;
  /** Latest signature move of the player, or of a rival close enough to matter. */
  signature?: { seq: number; name: string; horse: string; byPlayer: boolean } | null;
  photo?: PhotoReveal | null;
  /** The television replay after the finish: the last 100 metres, then the winner. */
  encore?: { step: 'tape' | 'winner'; remaining: number; winner: { name: string; jockey: string; number: number; time: string; colors: [string, string]; isPlayer: boolean } } | null;
  /** Counts up on the winning nose, for the camera flash. */
  flashSeq?: number;
  /** Headline over the running close-up. */
  duelTitle?: string;
  /** Rider named on screen while the director holds a shot of them. */
  starring?: { jockey: string; horse: string; number: number; colors: [string, string]; isPlayer: boolean } | null;
  /** The rival's challenge for this race. */
  dare?: RaceDare | null;
  overtakeStreak: number;
  lane: number;
  laneCount: number;
  phase: 'countdown' | 'racing' | 'cooldown' | 'finished' | 'replay';
  countdownSec: number;
  cooldownRemainingSec: number;
  raceTimeSec: number;
  rank: number;
  totalRunners: number;
  speedKmh: number;
  remainingMeters: number;
  distanceMeters: number;
  gapToLeaderSec: number;
  stamina: number;
  harmony: number;
  rhythmProgress: number;
  rhythmLastQuality: HorseSimState['rhythm']['lastQuality'];
  rhythmStreak: number;
  rhythmAttempts: number;
  sprintCharges: number;
  sprintMaxCharges: number;
  sprintRegenFrac: number;
  isSprinting: boolean;
  whipSide: 'left' | 'right';
  sameSideWhipWarn: boolean;
  tiredDriftDir: number;
  specialFinalAvailable: boolean;
  draftingActive: boolean;
  blockedAhead: boolean;
  curvature: number;
  /** Which way there is room, or the shorter way home. */
  freeSide?: 'left' | 'right' | null;
  /** How the horse is to be ridden, what an old hand would do now, and how far the horse trusts its rider. */
  plan?: { id: RunningStyle; places: [number, number]; advice: RideAdvice; trust: number };
  cameraMode: CameraMode;
  /** The camera the director has on air. */
  onAir?: CameraMode;
  /** The horse is picking up speed right now. */
  surging?: boolean;
  minimapOutline: { x: number; z: number }[];
  /** Index of the outline point at the winning post. */
  minimapFinish: number;
  runners: {
    id: string;
    name: string;
    rank: number;
    x: number;
    z: number;
    isPlayer: boolean;
    silkColor: string;
    number: number;
    progress: number;
    lane: number;
    coat: string;
  }[];
  weatherEventType?: DynamicWeatherEventType | null;
  weatherEventLabel?: string | null;
  startGate: StartGateState;
  postFinishReady: boolean;
  contactSide: 'left' | 'right' | 'both' | null;
  contactFlash: number;
  /** Tempo gauge: marker, comfortable zone and what it is worth right now. */
  pace?: { effort: number; low: number; high: number; inZone: boolean; flow: number; revolution: boolean; stretch: boolean };
  /** Enough left in the tank for an all-out drive to the post. */
  driveReady?: boolean;
  /** In the stretch: metres before the post at which the breath runs out at the present rate, 0 when it lasts. */
  breathShort?: number;
  /** The tempo button that is down, when the buttons are in use. */
  tempo?: TempoStep;
  /** Breath an even ride would have left here. */
  breathDue?: number;
  /** Metres before the post from which this breath lasts flat out. */
  allOutFrom?: number;
  onRail?: boolean;
  /** Metres to the horses in front and behind and their names, whether the one in front runs in the same lane, and how fast it comes back, m/s. */
  near?: { ahead: number; behind: number; front: string | null; chaser: string | null; aligned: boolean; closing: number; bend: boolean };
  /** What the horse makes of its rider. */
  ride?: {
    rein: number; cover: number; tactic: number; temper: number; combo: number;
    balking: boolean; burnout: boolean; fighting: boolean;
    /** Carried wide on the bend by too much speed. */
    swinging: boolean;
    strikes: number;
    /** Breath won with the ring so far, and good touches in a row. */
    windWon: number; wind: number;
    /** Touches in the ring (0-3), what is left of a deep breath (0-1), and the breath the last one gave. */
    ring: number; deep: number; deepWon: number;
    /** Enough wind saved behind another horse to swing out and go. */
    sheltered: boolean;
    launch: LaunchQuality | null;
    /** The best moment to attack has passed. */
    momentGone: boolean;
  };
  rideEvent?: { seq: number; kind: RideEvent } | null;
  /** Heart in the mouth: right after a duel, and in a tight finish. */
  adrenaline?: boolean;
  /** Shouted at the rider as the close-up hands the race back. */
  rushCall?: { seq: number; text: string } | null;
  /** The last sentence of the race caller. */
  said?: { seq: number; text: string } | null;
  scenarioCue?: { label: string; tone: 'gold' | 'emerald' | 'sky' | 'rose' } | null;
}

export interface RaceControllerHandle {
  setCameraMode: (m: CameraMode) => void;
  cycleCamera: () => void;
  setJoystickSteer: (steer: number) => void;
  triggerRhythm: () => void;
  triggerRein: () => void;
  triggerStartGate: () => void;
  triggerSprint: (side?: 'left' | 'right') => void;
  setEasePace: (held: boolean) => void;
  setPush: (held: boolean) => void;
  setTempo: (step: TempoStep) => void;
  /** On to the next way of riding that suits this horse. */
  nextPlan: () => void;
  /** 0-1 through the beat of the gallop, 0 being the moment to drive. */
  beat: () => number;
  /** The bar the player rides with; null while another way of riding is chosen. */
  gauge: () => GaugeState | null;
  setLookYaw: (yaw: number) => void;
  setPaused: (paused: boolean) => void;
  skipPostFinishCooldown: () => void;
  startReplay: (scope?: ReplayScope) => void;
  stopReplay: () => void;
  /** Films the last 400 metres, or the given stretch, into `canvas`; null when it was called off. */
  filmRace: (canvas: HTMLCanvasElement, caption: ClipCaption, onProgress: (done: number) => void, cut?: ReplayCut, voice?: boolean, shape?: ClipShape, onPacking?: (done: number) => void) => Promise<Blob | null>;
  cancelFilm: () => void;
  replay: ReplayControls | null;
  toggleMute: () => boolean;
  silenceCommentaryAndSfx: () => void;
  buildLast10SecReplay: () => SavedRaceReplay | null;
  skipIntro: () => void;
  /** On to the next horse of the parade, or out of the opening. */
  tapIntro: () => void;
  skipPhoto: () => void;
  /** Straight on to the horses pulling up. */
  skipEncore: () => void;
}

interface RaceCanvas3DProps {
  raceConfig?: RaceConfig;
  savedReplay?: SavedRaceReplay;
  settings: GameSettings;
  controllerRef: React.MutableRefObject<RaceControllerHandle | null>;
  onHudUpdate: (snap: HudSnapshot) => void;
  onReplayUpdate?: (replay: ReplayHud) => void;
  onRaceFinished: (
    summary: RaceResultSummary,
    photoEntry: PhotoFinishEntry,
    victorySnapshotUrl?: string
  ) => void;
  onPauseToggle: () => void;
  tutorialHook?: (snap: HudSnapshot) => void;
}

const CAMERA_CYCLE: CameraMode[] = ['director', 'follow', 'drone', 'jockey', 'tv', 'orbit360'];
/** A drone along the stands, the horses going in one by one, and a moment before the closed gates. */
const STANDS_SECONDS = 9;
const GATES_SECONDS = 2.5;
const INTRO_SECONDS = STANDS_SECONDS + ENTRY_SECONDS + GATES_SECONDS;
const CAMERA_KEY = 'horsetjk_camera';
const PHOTO_SECONDS = 6;
const WINNER_SECONDS = 3.6;
/** The camera the player chose last time; the rider's own eyes otherwise. */
function readCamera(): CameraMode {
  try {
    const saved = localStorage.getItem(CAMERA_KEY);
    return saved === 'follow' || saved === 'director' || saved === 'drone' ? saved : 'jockey';
  } catch {
    return 'jockey';
  }
}
const _viewPoint = new THREE.Vector3();
const _focusVec = new THREE.Vector3();
const _noseWorldPos = new THREE.Vector3();

export const RaceCanvas3D: React.FC<RaceCanvas3DProps> = ({
  raceConfig,
  savedReplay,
  settings,
  controllerRef,
  onHudUpdate,
  onReplayUpdate,
  onRaceFinished,
  onPauseToggle,
  tutorialHook,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const bubbleLayerRef = useRef<HTMLDivElement>(null);
  const nameLayerRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const introRef = useRef(false);
  const steerPointerRef = useRef<number | null>(null);
  const callbacksRef = useRef({
    onHudUpdate,
    onReplayUpdate,
      onRaceFinished,
    onPauseToggle,
    tutorialHook,
  });
  callbacksRef.current = {
    onHudUpdate,
    onReplayUpdate,
      onRaceFinished,
    onPauseToggle,
    tutorialHook,
  };

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Mutable input & state refs (no React re-render during loop)
  const pausedRef = useRef(false);
  const mutedRef = useRef(false);
  /** Set while a tape is running. */
  const replayRef = useRef<ReplayStage | null>(null);
  const simPhaseRef = useRef<'countdown' | 'racing' | 'cooldown' | 'finished'>('countdown');
  const pendingRhythmRef = useRef(false);
  const pendingBreathRef = useRef(false);
  const pendingReinRef = useRef(false);
  const pendingSprintRef = useRef(false);
  const pendingSprintSideRef = useRef<'left' | 'right' | undefined>(undefined);
  const joystickSteerRef = useRef(0);
  const touchSlideSteerRef = useRef(0);
  const touchAnchorXRef = useRef(0);
  const isLandscapeRef = useRef(
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );
  const easePaceTouchRef = useRef(false);
  const pushTouchRef = useRef(false);
  const lookYawTouchRef = useRef(0);
  const tempoRef = useRef<TempoStep>('cruise');

  // Orbit drag, pinch state & double-tap camera switch tracking
  /** Finger pulled back on the track takes up the reins, pushed forward gives them. */
  const touchReinRef = useRef(0);
  const touchPushRef = useRef(false);
  const touchAnchorYRef = useRef(0);
  const pointerDraggingRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const pinchDistRef = useRef<number | null>(null);
  const tapStateRef = useRef({
    downAt: 0,
    downX: 0,
    downY: 0,
    maxMove: 0,
    lastTapAt: 0,
    lastTapX: 0,
    lastTapY: 0,
    multiTouch: false,
  });
  const lastCamCycleTapAtRef = useRef(0);
  const cameraDirectorRef = useRef<CameraDirector | null>(null);
  const audioEngineRef = useRef<SpatialAudioEngine | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || (!raceConfig && !savedReplay)) return;

    const webglCaps = detectWebGLCapabilities();
    const isSoftwareGl = webglCaps.isSoftwareGl;
    const isConstrainedCaps = webglCaps.isConstrainedCaps;
    const effectiveQuality =
      isConstrainedCaps && settingsRef.current.graphicsQuality === 'ultra'
        ? 'high'
        : settingsRef.current.graphicsQuality;
    const isCompactGpu =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 640);
    const maxDprCap = isCompactGpu || isConstrainedCaps ? 1.5 : 2;
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    // Asking the driver whether each shader compiled stops the frame until it has; only worth it while developing
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(
      isSoftwareGl
        ? 1
        : settingsRef.current.adaptiveResolution
          ? Math.min(window.devicePixelRatio, effectiveQuality === 'low' ? 1 : maxDprCap)
          : Math.min(window.devicePixelRatio, maxDprCap)
    );
    renderer.shadowMap.enabled = !isSoftwareGl && effectiveQuality !== 'low';
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    container.appendChild(renderer.domElement);
    // The simulation always turns left. A clockwise course is that same race seen in a mirror, as is everything written in it
    const mirrored = !!courseFor(HIPPODROMES.find((hp) => hp.id === savedReplay?.hippodromeId) ?? raceConfig?.hippodrome ?? HIPPODROMES[0], 'turf').clockwise;
    renderer.domElement.style.transform = mirrored ? 'scaleX(-1)' : '';
    const reading = document.createElement('canvas');
    /** The picture as it stands on the screen. */
    const snapshot = (quality: number): string => {
      const shown = renderer.domElement;
      if (!mirrored) return shown.toDataURL('image/jpeg', quality);
      reading.width = shown.width;
      reading.height = shown.height;
      const g = reading.getContext('2d')!;
      g.setTransform(-1, 0, 0, 1, shown.width, 0);
      g.drawImage(shown, 0, 0);
      return reading.toDataURL('image/jpeg', quality);
    };

    let isContextLost = renderer.getContext().isContextLost();
    // Film light is only the picture: going and race stay as the real weather made them
    const lookOf = (weather: WeatherType, race: string) => (settingsRef.current.cinematicSky === false ? undefined : skyFor(weather, race));
    const puller = new FocusPuller();
    const picture = isSoftwareGl || effectiveQuality === 'low' ? null : new RacePicture(renderer);

    // -------------------- SAVED REPLAY --------------------
    if (savedReplay && savedReplay.frames.length > 0) {
      const hippo = HIPPODROMES.find((hp) => hp.id === savedReplay.hippodromeId) ?? HIPPODROMES[0];
      const horses = savedField(savedReplay);
      const isOldCourse = !savedReplay.horsesMeta[0].profile;
      const track = new TrackGeometryEngine(
        isOldCourse ? hippo : courseFor(hippo, savedReplay.surface, horses.length),
        savedReplay.distanceMeters
      );
      const sceneBundle = buildRaceEnvironment({
        renderer,
        track,
        surface: savedReplay.surface,
        weather: savedReplay.weather,
        look: lookOf(savedReplay.weather, `${savedReplay.hippodromeId}${savedReplay.raceName}${savedReplay.distanceMeters}`),
        isSoftwareGl,
        isCompactGpu,
        quality: effectiveQuality,
      });
      const camera = new THREE.PerspectiveCamera(54, w / h, 0.15, 1500);
      const camDirector = new CameraDirector();
      cameraDirectorRef.current = camDirector;
      const rigs = new FieldRigs(sceneBundle.scene, horses, renderer.capabilities.getMaxAnisotropy(), (h) => h.equippedGear ?? h.profile.defaultGear, mirrored);
      const isWet = isRaining(savedReplay.weather);
      const tape = new RaceView(horses);
      const stage = new ReplayStage({
        frames: isOldCourse ? savedReplay.frames : onCourse(savedReplay.frames, track), horses, view: tape, rigs, scene: sceneBundle, director: camDirector, camera, track,
        distanceMeters: savedReplay.distanceMeters, wetness: isWet ? 0.85 : 0, surface: savedReplay.surface,
      });
      stage.start('full');
      replayRef.current = stage;
      const nothing = () => {};
      controllerRef.current = {
        setCameraMode: (m) => stage.controls.setCamera(m),
        cycleCamera: nothing,
        setJoystickSteer: nothing,
        triggerRhythm: nothing,
        triggerRein: nothing,
        triggerStartGate: nothing,
        triggerSprint: nothing,
        beat: () => 0,
        gauge: () => null,
        setEasePace: nothing,
        setPush: nothing,
        setTempo: nothing,
        nextPlan: nothing,
        setLookYaw: nothing,
        setPaused: nothing,
        skipPostFinishCooldown: nothing,
        startReplay: nothing,
        stopReplay: () => (replayRef.current = null),
        replay: stage.controls,
        toggleMute: () => (mutedRef.current = !mutedRef.current),
        silenceCommentaryAndSfx: nothing,
        buildLast10SecReplay: () => savedReplay,
        filmRace: async () => null,
        cancelFilm: nothing,
        skipIntro: nothing,
        tapIntro: nothing,
        skipPhoto: nothing,
        skipEncore: nothing,
      };

      let frameId = 0;
      let ready = false;
      let lastTime = performance.now();
      let lastHudEmit = 0;
      void Promise.all([preloadHorseGlbModel(), sceneBundle.ready]).then(() => {
        ready = true;
        setLoading(false);
      });
      const tickSaved = (stamp?: number) => {
        frameId = requestAnimationFrame(tickSaved);
        const now = stamp ?? performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        if (!ready || renderer.getContext().isContextLost()) return;
        camDirector.reducedMotion = settingsRef.current.reducedCameraMotion;
        stage.frame(dt);
        rigs.draw(camera);
        HORSES_STAY_SHARP.value = picture ? 1 : 0;
        renderer.render(sceneBundle.scene, camera);
        HORSES_STAY_SHARP.value = 0;
        const held = camDirector.onAir;
        const wide = !stage.directed || camDirector.pov || held === 'photofinish' || held === 'heli' || held === 'drone';
        picture?.develop(camera, {
          sunDir: sceneBundle.sunDir, sunColor: sceneBundle.mood.sun, sunStrength: sceneBundle.sunShine(), drops: 0, rush: 0, time: now / 1000,
          focus: picture && puller.pull(camera, tape.horses, wide ? 0 : 1, dt, settingsRef.current.reducedCameraMotion ? 0 : 0.15),
        });
        if (now - lastHudEmit > 60) {
          lastHudEmit = now;
          callbacksRef.current.onReplayUpdate?.(stage.hud());
        }
      };
      const onResizeSaved = () => {
        const nw = container.clientWidth || window.innerWidth;
        const nh = container.clientHeight || window.innerHeight;
        camera.aspect = nw / Math.max(1, nh);
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      };
      const onSavedContextLost = (e: Event) => e.preventDefault();
      renderer.domElement.addEventListener('webglcontextlost', onSavedContextLost);
      window.addEventListener('resize', onResizeSaved);
      window.addEventListener('orientationchange', onResizeSaved);
      tickSaved();

      return () => {
        cancelAnimationFrame(frameId);
        replayRef.current = null;
        window.removeEventListener('resize', onResizeSaved);
        window.removeEventListener('orientationchange', onResizeSaved);
        renderer.domElement.removeEventListener('webglcontextlost', onSavedContextLost);
        rigs.dispose();
        picture?.dispose();
        sceneBundle.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    }

    if (!raceConfig) {
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      return;
    }

    // Initialize Simulation, Scene, Camera, Audio, Commentary (with live visual post-finish cooldown!)
    const sim = new RaceSimulationEngine({
      ...raceConfig,
      waitForVisualCooldown: true,
    });
    sim.setPlan(planFor(sim.getPlayerHorse().profile));
    if (raceConfig.firstRace) joinStraight(sim);
    const autopilot = raceConfig.firstRace ? autoRider(sim) : null;
    simPhaseRef.current = sim.phase;
    const sceneBundle = buildRaceEnvironment({
      renderer,
      track: sim.track,
      surface: raceConfig.surface,
      weather: raceConfig.weather,
      look: lookOf(raceConfig.weather, `${raceConfig.hippodrome.id}${raceConfig.raceName}${raceConfig.distanceMeters}`),
      isSoftwareGl,
      isCompactGpu,
      quality: effectiveQuality,
    });

    const camera = new THREE.PerspectiveCamera(54, w / h, 0.15, 1500);
    const camDirector = new CameraDirector();
    camDirector.mirrored = mirrored;
    camDirector.reducedMotion = settingsRef.current.reducedCameraMotion;
    // The first race is seen from behind one's own horse, whatever camera a phone would otherwise start on
    camDirector.mode = raceConfig.firstRace ? 'follow' : readCamera();
    cameraDirectorRef.current = camDirector;
    const streaks = new WindStreaks();
    sceneBundle.scene.add(streaks.mesh);

    const audio = new SpatialAudioEngine();
    audioEngineRef.current = audio;

    const raceController = new RaceController({
      sim,
      audio,
      settings: settingsRef.current,
    });
    raceController.syncSettings(settingsRef.current, mutedRef.current);
    /** With the cinematics switched off nobody talks either. */
    const banterOn = () => !raceConfig.online && settingsRef.current.banterEnabled && settingsRef.current.cinematicOvertakes;

    const view = new RaceView(sim.horses);
    const rigs = new FieldRigs(
      sceneBundle.scene, sim.horses, renderer.capabilities.getMaxAnisotropy(),
      (h) => h.equippedGear ?? (h.isPlayer ? raceConfig.playerEquippedGear : h.profile.defaultGear),
      mirrored
    );
    const rigMap = rigs.byId;
    let stage: ReplayStage | null = null;
    let assetsReady = false;
    void Promise.all([preloadHorseGlbModel(), sceneBundle.ready]).then(async () => {
      if (disposed) return;
      // The caller greets with the first picture, but nobody waits long for him
      await Promise.race([raceController.prepareVoice(settingsRef.current), new Promise((r) => setTimeout(r, 4000))]);
      if (disposed) return;
      assetsReady = true;
      setLoading(false);
      lastTime = performance.now();
    });
    sceneBundle.setTitle(raceConfig.raceName);
    const playerInit = sim.getPlayerHorse();
    camDirector.reset(
      new THREE.Vector3(playerInit.worldX, playerInit.worldY, playerInit.worldZ),
      playerInit.headingRad
    );

    const minimapOutline = sim.track.getMinimapOutline(88).map((p) => (mirrored ? { x: -p.x, z: p.z } : p));
    const minimapFinish = Math.round((sim.track.finishArcS / sim.track.lapLength) * 88) % 88;

    // Keyboard state (supports custom user-remappable keyBindings + ergonomic arrow fallbacks)
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      audio.ensureStarted();
      if (e.code === 'Escape') {
        callbacksRef.current.onPauseToggle();
        return;
      }
      const kb = settingsRef.current.keyBindings;
      const rhythmCode = kb?.rhythm ?? 'Space';
      const byButtons = settingsRef.current.tempoControl === 'buttons' && sim.phase === 'racing';
      const reinCode = kb?.rein ?? 'KeyE';
      const sprintCode = kb?.sprint ?? 'ShiftLeft';
      const camCode = kb?.camera ?? 'KeyC';
      const easeCode = kb?.ease ?? 'KeyS';

      if (!e.repeat) {
        if (e.code === rhythmCode || e.code === 'Space' || e.code === 'KeyR') {
          e.preventDefault();
          if (byButtons) stepTempo(1);
          else pendingRhythmRef.current = true;
        }
        if (byButtons && (e.code === 'KeyB' || e.code === 'Enter')) pendingBreathRef.current = true;
        if (e.code === reinCode || e.code === 'KeyF' || e.code === easeCode || e.code === 'ArrowDown') {
          pendingReinRef.current = true;
          if (byButtons) stepTempo(-1);
        }
        if (e.code === sprintCode || e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyW' || e.code === 'ArrowUp') {
          pendingSprintSideRef.current = undefined;
          pendingSprintRef.current = true;
        }
        if (e.code === 'KeyZ') {
          pendingSprintSideRef.current = 'left';
          pendingSprintRef.current = true;
        }
        if (e.code === 'KeyX') {
          pendingSprintSideRef.current = 'right';
          pendingSprintRef.current = true;
        }
        if (e.code === camCode || e.code === 'KeyC') {
          const idx = CAMERA_CYCLE.indexOf(camDirector.mode);
          camDirector.mode = CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length];
        }
      }
      keys.add(e.code);
    };
    const stepTempo = (up: number) => {
      const steps: TempoStep[] = ['hold', 'cruise', 'push', 'all'];
      tempoRef.current = steps[Math.max(0, Math.min(3, steps.indexOf(tempoRef.current) + up))];
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    const onBlur = () => {
      keys.clear();
      touchSlideSteerRef.current = 0;
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        keys.clear();
        touchSlideSteerRef.current = 0;
        audio.stopAll();
      } else if (!pausedRef.current && !mutedRef.current) {
        audio.ensureStarted();
      }
    };

    const unlockAudio = () => {
      unlockSharedAudioContext();
      audio.ensureStarted();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
    window.addEventListener('touchstart', unlockAudio, { capture: true, passive: true });
    window.addEventListener('touchend', unlockAudio, { capture: true, passive: true });
    window.addEventListener('click', unlockAudio, { capture: true, passive: true });

    /** The film being made of the finish, fed with every picture drawn. */
    let filmRun = 0;
    /** Settles when the film before has packed up; asked for again, the next one waits for that. */
    let studio: Promise<unknown> = Promise.resolve();
    let film: { clip: FinishClip; onProgress: (done: number) => void; caller: Announcer | null; width: number; height: number; scale: number; times: number[] } | null = null;
    const startReplay = (scope: ReplayScope = 'finish') => {
      if (sim.replayFrames.length < 2) return;
      ensureStage().start(scope);
      replayRef.current = stage;
      pausedRef.current = false;
      photo = null;
      encore = null;
      audio.ensureStarted();
    };
    const ensureStage = () =>
      (stage ??= new ReplayStage({
        frames: sim.replayFrames, horses: sim.horses, view, rigs, scene: sceneBundle, director: camDirector, camera, track: sim.track,
        distanceMeters: raceConfig.distanceMeters, wetness: sim.dynamicWeather.trackWetness, surface: raceConfig.surface,
        onFrame: (field, subject, inSaddle) => raceController.updateReplayGallop(field, camera, subject, inSaddle),
      }));
    const stopReplay = () => {
      replayRef.current?.leave();
      replayRef.current = null;
      audio.stopAll();
      camDirector.mode = 'orbit360';
      camDirector.autoOrbitSpeed = 0.3;
      camDirector.pauseAutoOrbit = false;
    };
    const fitScreen = () => {
      if (film) return;
      const nw = container.clientWidth || window.innerWidth;
      const nh = container.clientHeight || window.innerHeight;
      isLandscapeRef.current = nw > nh;
      camera.aspect = nw / Math.max(1, nh);
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };

    // Expose controller handle to HUD
    controllerRef.current = {
      setCameraMode: (m) => {
        audio.ensureStarted();
        camDirector.mode = m;
        try {
          localStorage.setItem(CAMERA_KEY, m);
        } catch {
          /* private browsing */
        }
        if (sim.phase === 'cooldown') {
          postFinishOrbitSwitched = true;
        }
        if (m !== 'orbit360') {
          camDirector.autoOrbitSpeed = 0;
        }
      },
      cycleCamera: () => {
        audio.ensureStarted();
        const idx = CAMERA_CYCLE.indexOf(camDirector.mode);
        camDirector.mode = CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length];
        if (sim.phase === 'cooldown') {
          postFinishOrbitSwitched = true;
        }
        if (camDirector.mode !== 'orbit360') {
          camDirector.autoOrbitSpeed = 0;
        }
      },
      setJoystickSteer: (s) => {
        if (Math.abs(s) > 0.01) audio.ensureStarted();
        joystickSteerRef.current = s;
      },
      triggerRhythm: () => {
        audio.ensureStarted();
        pendingRhythmRef.current = true;
      },
      triggerRein: () => {
        audio.ensureStarted();
        pendingReinRef.current = true;
      },
      triggerStartGate: () => {
        audio.ensureStarted();
        if (sim.phase === 'countdown' && !sim.startGate.locked) {
          const q = sim.lockStartGateTiming();
          if (q === 'perfect' || q === 'good' || q === 'early') {
            audio.playRhythmCue(q);
          }
        }
      },
      triggerSprint: (side) => {
        audio.ensureStarted();
        pendingSprintSideRef.current = side;
        pendingSprintRef.current = true;
      },
      setEasePace: (held) => {
        easePaceTouchRef.current = held;
      },
      setPush: (held) => {
        pushTouchRef.current = held;
      },
      setTempo: (step) => {
        audio.ensureStarted();
        // A second touch on the button that is down goes with the horse's breath
        if (step === tempoRef.current && sim.phase === 'racing') pendingBreathRef.current = true;
        tempoRef.current = step;
        if (step === 'hold') pendingReinRef.current = true;
      },
      nextPlan: () => {
        const me = sim.getPlayerHorse();
        if (me.pace.stretch) return;
        const plans = plansFor(me.profile.style);
        const next = plans[(plans.indexOf(me.ride.plan) + 1) % plans.length];
        sim.setPlan(next);
        rememberPlan(me.profile.id, next);
      },
      beat: () => view.of(sim.getPlayerHorse()).ride.beat,
      gauge: () => sim.getPlayerHorse().ride.gauge ?? null,
      setLookYaw: (yaw) => {
        lookYawTouchRef.current = yaw;
      },
      setPaused: (p) => {
        pausedRef.current = p;
        if (p) audio.stopAll();
        else audio.ensureStarted();
      },
      skipPostFinishCooldown: () => {
        sim.completeCooldownNow();
      },
      startReplay,
      stopReplay,
      filmRace: async (canvas, caption, onProgress, cut, voice = true, shape = 'wide', onPacking) => {
        const run = ++filmRun;
        const before = studio;
        let packedUp = () => {};
        studio = new Promise<void>((resolve) => (packedUp = resolve));
        await before;
        if (disposed || run !== filmRun || sim.replayFrames.length < 2) {
          packedUp();
          return null;
        }
        const sound = audio.openTap(voice);
        let raw: Blob | null = null;
        let caller: Announcer | null = null;
        const density = renderer.getPixelRatio();
        // A phone that keeps up with the race with time to spare films it in Full HD
        const painted = renderer.getDrawingBufferSize(new THREE.Vector2());
        const fullHd = !isSoftwareGl && !isConstrainedCaps && frameTimeEmaMs < 21;
        try {
          if (voice) caller = await raceController.callFilm(settingsRef.current);
          const clip = await FinishClip.create(canvas, caption, sound?.stream ?? null, shape, fullHd);
          if (disposed || run !== filmRun) {
            clip.cancel();
            return null;
          }
          // The film has its own shape, whatever the phone's screen looks like
          renderer.setPixelRatio(1);
          const [width, height] = clipSize(shape, fullHd);
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          if (cut && replayRef.current) replayRef.current.startCut(cut);
          else startReplay('clip');
          // Thirty pictures a second leave twice the time of sixty: so much more than the screen had may each of them cost
          const afford = Math.sqrt((painted.x * painted.y * 1.8 * Math.min(1, 17 / frameTimeEmaMs)) / (width * height));
          const scale = isSoftwareGl ? 1 : Math.min(1, Math.max(0.55, afford));
          if (scale < 0.97) renderer.setSize(Math.round(width * scale), Math.round(height * scale), false);
          film = { clip, onProgress, caller, width, height, scale, times: [] };
          raw = await clip.done;
        } finally {
          caller?.reset();
          sound?.close();
          if (film) {
            film = null;
            if (!disposed) {
              // A cut was asked for in the middle of a replay, so that is where the viewer returns to
              if (cut) replayRef.current?.tape.widen();
              else stopReplay();
              renderer.setPixelRatio(density);
              fitScreen();
            }
          }
          packedUp();
        }
        if (!raw || disposed || run !== filmRun) return null;
        // The race is off the screen by now, so the phone has its hands free for this
        try {
          onPacking?.(0);
          const { toSocialVideo } = await import('../engine/socialVideo');
          return await toSocialVideo(raw, onPacking);
        } catch (e) {
          // Better a film that only some apps take than none
          console.warn('The film stays as the browser wrote it', e);
          return raw;
        }
      },
      cancelFilm: () => {
        filmRun += 1;
        film?.clip.cancel();
      },
      get replay() {
        return replayRef.current?.controls ?? null;
      },
      toggleMute: () => {
        mutedRef.current = !mutedRef.current;
        audio.setVolumes(settingsRef.current, mutedRef.current);
        return mutedRef.current;
      },
      silenceCommentaryAndSfx: () => {
        raceController.silenceCommentaryAndSfx();
      },
      buildLast10SecReplay: () => {
        return sim.getLast10SecReplayData(raceConfig.playerEquippedGear);
      },
      skipIntro: () => {
        if (introRemaining <= 0) return;
        introRemaining = 0;
        parade = null;
        sceneBundle.rouse(0);
        gatesShut();
        raceController.announcer.reset();
        camDirector.endShot();
      },
      tapIntro: () => {
        if (introShot === 1 && (parade || introRemaining > INTRO_SECONDS - STANDS_SECONDS)) {
          // On from the stands to the first horse, from one horse to the next, or straight to the stalls
          introRemaining = INTRO_SECONDS - STANDS_SECONDS;
          parade?.next();
        } else controllerRef.current?.skipIntro();
        if (parade?.horse) presentHorse();
      },
      skipPhoto: () => {
        photoUntil = 0;
      },
      skipEncore: () => {
        if (!encore) return;
        if (encore === 'tape') endTape();
        encore = null;
        photo = null;
        backToRunOut();
      },
    };

    let frameId = 0;
    let frameTick = 0;
    let frameTimeEmaMs = 16.6;
    const sharpness = new AdaptiveResolution(renderer.getPixelRatio(), maxDprCap);
    let disposed = false;
    let lastTime = performance.now();
    let accumulator = 0;
    /** Water on the rider's goggles, building up and drying off slowly. */
    let lensRain = 0;
    let lensSnow = 0;
    /** Cutting back into the saddle, the glass is as wet as it was. */
    let lensWas = 0;
    /** 1 in the saddle, less for the camera that rides along behind, 0 for the one by the track. */
    const onLens = () => (replayRef.current ? (camDirector.pov && replayRef.current.saddle ? 1 : 0) : camDirector.pov ? 1 : !camDirector.activeShot && (camDirector.onAir === 'follow' || camDirector.onAir === 'sprint') ? 0.4 : 0);
    /** Only the film shots have a long lens; whatever the player rides or watches by keeps the whole course sharp. */
    const longLens = () => {
      if (camDirector.pov || camDirector.activeShot === 'wire' || (!replayRef.current && sim.phase !== 'racing' && sim.phase !== 'cooldown')) return 0;
      const on = camDirector.onAir;
      if (on === 'photofinish' || on === 'heli' || on === 'drone') return 0;
      // Nobody rides in these pictures: the director's own shots, the gallop out after the line and a replay he cuts himself
      return replayRef.current ? (replayRef.current.directed ? 1 : 0) : camDirector.activeShot || sim.phase === 'cooldown' ? 1 : 0;
    };
    const goggles = new Kickback(raceConfig.surface);
    const gritColor = new THREE.Color();
    /** The moment of the gallop that looks fastest in a still. */
    const POSTER_STRIDE = 0.55;
    /** 0..1: how hard the wind of the gallop presses on the glass. */
    const rush = (h: HorseSimState) => Math.min(1, h.speedKmh / 62);
    /** Picture heights a second that water runs down the glass: a crawl while the horse stands, a stream at full gallop. */
    const fallOf = (h: HorseSimState) => 0.02 + 0.26 * rush(h) ** 1.5;
    /** How far the water has run so far. */
    let lensFlow = 0;
    let inStands = false;
    let nextGritBuzz = 0;
    /** The big screen shows the race itself where the graphics card has room for a second picture. */
    const liveScreen = !isSoftwareGl && !isCompactGpu && !isConstrainedCaps && (effectiveQuality === 'high' || effectiveQuality === 'ultra');
    let screenTick = 0;
    let elapsedTotal = 0;
    /** Race time as shown, including slow motion. */
    let clock = 0;
    let lastHudEmit = 0;
    let resultDispatched = false;
    let timeScale = 1;
    let duelCount = 0;
    let duelTitle = '';
    let overtakeStreak = 0;
    let wireShotPlayed = false;
    // The first race is joined with both already behind it
    let breakShotPlayed = !!raceConfig.firstRace;
    let homeShotPlayed = !!raceConfig.firstRace;
    let holdWireUntil = 0;
    let wireFlashSeq = 0;
    let playerHomeAt = 0;
    let photo: PhotoReveal | null = null;
    let photoShown = false;
    let photoUntil = 0;
    let boltAge = 0;
    let noses: PhotoReveal['noses'] = [];
    /** What the television shows between the finish and the run-out. */
    let encore: 'tape' | 'photo' | 'winner' | null = null;
    let winnerUntil = 0;
    const encoreOn = () => settingsRef.current.cinematicOvertakes && !settingsRef.current.reducedCameraMotion && !callbacksRef.current.tutorialHook && sim.replayFrames.length > 60;
    const endTape = () => {
      replayRef.current?.leave();
      replayRef.current = null;
      camDirector.cut();
    };
    const backToRunOut = () => {
      camDirector.cut();
      camDirector.mode = 'tv';
      postFinishOrbitSwitched = false;
      if (banterOn()) banter.finish(view.of(sim.getPlayerHorse()));
    };
    const showWinner = () => {
      const first = view.of(sim.horses.find((h) => h.rank === 1) ?? sim.getLeader());
      encore = 'winner';
      winnerUntil = elapsedTotal + WINNER_SECONDS;
      sim.salute();
      camDirector.playShot({ kind: 'winner', subject: first, railAt: sim.track.laneToLateralOffset(first.lane) + sim.track.config.trackWidth / 2 }, WINNER_SECONDS + 0.1, false);
      audio.playHorseCall('whinny');
    };
    let signature: HudSnapshot['signature'] = null;
    let signatureUntil = 0;
    /** Breath spent per metre, smoothed over roughly a hundred metres. */
    let breathBurn = 0;
    let breathMark: { at: number; breath: number } | null = null;
    let introRemaining = raceConfig.online || raceConfig.firstRace || settingsRef.current.reducedCameraMotion || !settingsRef.current.cinematicOvertakes ? 0 : INTRO_SECONDS;
    let introShot = 0;
    let parade = introRemaining > 0 && !callbacksRef.current.tutorialHook ? Parade.of(view.horses, raceConfig.raceName, sim.track, raceConfig.distanceMeters) : null;
    let entry: GateEntry | null = null;
    const gatesShut = () => {
      if (!entry) return;
      entry = null;
      view.horses.forEach((h) => sceneBundle.openTail(h.gateNumber, 0));
    };
    const presentHorse = () => {
      const h = parade?.horse;
      if (!parade || !h) return;
      parade.pose();
      camDirector.playShot({ kind: 'parade', subject: h }, 12);
      raceController.announcer.introduce(h, parade.remark());
    };
    const neighbours = (player: HorseSimState, field: readonly HorseSimState[]): HudSnapshot['near'] => {
      let front: HorseSimState | null = null;
      let chaser: HorseSimState | null = null;
      for (const h of field) {
        if (h.id === player.id || h.finished) continue;
        if (h.distance >= player.distance) front = !front || h.distance < front.distance ? h : front;
        else chaser = !chaser || h.distance > chaser.distance ? h : chaser;
      }
      return {
        ahead: front ? front.distance - player.distance : 999, behind: chaser ? player.distance - chaser.distance : 999,
        front: front?.profile.name ?? null, chaser: chaser?.profile.name ?? null,
        aligned: !!front && Math.abs(front.lane - player.lane) < 1.6, closing: front ? player.speedMs - front.speedMs : 0, bend: Math.abs(player.curvature) > 0.003,
      };
    };
    let rideEvent: HudSnapshot['rideEvent'] = null;
    let rushUntil = 0;
    let rushCall: HudSnapshot['rushCall'] = null;
    let said: HudSnapshot['said'] = null;
    raceController.announcer.byRider = !!raceConfig.online;
    raceController.announcer.onLine = (text) => (said = { seq: (said?.seq ?? 0) + 1, text });
    let nextPulse = 0;
    let shotBefore: string | null = null;
    let duelRival: HorseSimState | null = null;
    const dare = callbacksRef.current.tutorialHook || raceConfig.online ? null : makeDare(sim.horses);
    /** Who the picture is about right now: the one talking in a two-shot, otherwise the player's rider. */
    const starring = (field: readonly HorseSimState[]): HudSnapshot['starring'] => {
      const kind = camDirector.activeShot;
      const own = field.find((h) => h.isPlayer);
      const who =
        replayRef.current || photo ? null
        : kind === 'overtake' ? (banter.speaker ?? own)
        : (kind && kind !== 'grandstand' && kind !== 'parade') || sim.phase === 'cooldown' ? own
        : null;
      return who
        ? { jockey: who.jockey.name, horse: who.profile.name, number: who.saddleNumber ?? who.gateNumber + 1, colors: [who.jockey.silkPrimary, who.jockey.sleeveColor ?? who.jockey.silkSecondary], isPlayer: who.isPlayer }
        : null;
    };
    const encoreState = (): HudSnapshot['encore'] => {
      if (encore !== 'tape' && encore !== 'winner') return null;
      const h = sim.horses.find((o) => o.rank === 1) ?? sim.getLeader();
      return {
        step: encore,
        remaining: replayRef.current?.hud().remaining ?? 0,
        winner: {
          name: h.profile.name, jockey: h.jockey.name, number: h.saddleNumber ?? h.gateNumber + 1, time: formatRaceTime(h.finishTimeSec ?? 0),
          colors: [h.jockey.silkPrimary, h.jockey.sleeveColor ?? h.jockey.silkSecondary], isPlayer: h.isPlayer,
        },
      };
    };
    const banter = new BanterDirector(raceConfig.weather, sim.horses, raceConfig.distanceMeters, raceConfig.surface);
    const bubbles = bubbleLayerRef.current ? new BanterBubbles(bubbleLayerRef.current) : null;
    banter.onLine = (line) => {
      const speaker = view.horses.find((h) => h.id === line.speakerId);
      if (!speaker) return;
      bubbles?.show(line, speaker.jockey.silkPrimary);
      const character = ((speaker.index * 37) % 11) / 10;
      audio.playBanterVoice(line.voice, character, line.text);
    };
    // Online the people among the riders, otherwise the horses close by
    const names = nameLayerRef.current
      ? new NameTags(
          nameLayerRef.current,
          sim.horses.filter((h) => !h.isPlayer && (!raceConfig.online || raceConfig.online.isRidden(h.index)))
            .map((h) => ({ id: h.id, name: h.profile.name, number: raceConfig.online ? undefined : h.saddleNumber ?? h.gateNumber + 1, colour: h.jockey.silkPrimary })),
          raceConfig.online ? 9 : 4
        )
      : null;
    const nameRiders = () => {
      if (!names) return;
      const wanted = settingsRef.current.nameTags !== false && sim.phase === 'racing' && sim.raceTimeSec > 2.5 && !replayRef.current && !introRef.current && !camDirector.activeShot && !photo && !encore;
      if (!wanted) return names.hide();
      names.update(camera, container.clientWidth, container.clientHeight, mirrored, camDirector.pov ? null : rigMap.get(sim.getPlayerHorse().id)?.jockeyAnchor ?? null, (id) => rigMap.get(id)?.jockeyAnchor ?? null);
    };
    const gateFocus = sim.track.sampleHorsePosition(0, (sim.track.config.laneCount - 1) / 2);
    const announceSignature = (h: HorseSimState, player: HorseSimState) => {
      if (!h.isPlayer && (Math.abs(h.distance - player.distance) > 9 || elapsedTotal < signatureUntil)) return;
      const move = signatureOf(h.profile);
      signature = { seq: (signature?.seq ?? 0) + 1, name: move.name, horse: h.profile.name, byPlayer: h.isPlayer };
      signatureUntil = elapsedTotal + 2.4;
      if (banterOn()) banter.signature(h, move.shout);
      if (h.isPlayer) {
        audio.playSprintWhoosh();
        audio.playHorseSnort(1);
      }
    };
    /** Official picture with the margins, once the player is home and the race was theirs to win. */
    const updatePhoto = (player: HorseSimState) => {
      if (photo) {
        if (elapsedTotal > photoUntil) {
          photo = null;
          if (encore) showWinner();
        }
        return;
      }
      if (encore === 'winner' && elapsedTotal > winnerUntil) {
        encore = null;
        backToRunOut();
      }
      if (photoShown || !player.finished || !winnerWireSnapshotUrl) return;
      const taped = encoreOn();
      if (!taped && player.rank > 4) return;
      if (playerHomeAt === 0) {
        playerHomeAt = elapsedTotal;
        if (player.rank === 1) audio.playHorseCall('whinny');
      }
      const home = sim.horses.filter((h) => h.finished).sort((a, b) => a.rank - b.rank);
      const waited = elapsedTotal - playerHomeAt;
      if (taped ? waited < 2 : waited < 1 || (home.length < 3 && waited < 1.9)) return;
      photoShown = true;
      if (taped) {
        encore = 'tape';
        bubbles?.clear();
        ensureStage().start('line', player.rank <= 3 ? 'player' : 'leader');
        replayRef.current = stage;
        camDirector.cut();
        return;
      }
      reveal(player);
    };
    const reveal = (player: HorseSimState) => {
      const home = sim.horses.filter((h) => h.finished).sort((a, b) => a.rank - b.rank);
      camDirector.endShot();
      photoUntil = elapsedTotal + PHOTO_SECONDS;
      const first = home[0].finishTimeSec ?? 0;
      photo = {
        url: winnerWireSnapshotUrl!,
        noses,
        rows: home.slice(0, Math.max(3, player.rank)).map((h) => ({
          place: h.rank,
          name: h.profile.name,
          silk: h.jockey.silkPrimary,
          isPlayer: h.isPlayer,
          gap: h === home[0] ? formatRaceTime(first) : formatTurfMargin((h.finishTimeSec ?? first) - first),
        })),
      };
      audio.playPhotoShutter();
    };
    const playDirectorCut = (player: HorseSimState, wallDt: number) => {
      const cfg = settingsRef.current;
      const remaining = raceConfig.distanceMeters - player.distance;
      const racing = sim.phase === 'racing' && !player.finished;
      const pass = racing ? banter.detectOvertake(player, view.horses, sim.raceTimeSec) : null;
      if (pass) overtakeStreak = pass.byPlayer ? overtakeStreak + 1 : 0;
      // Level with a rival: the two get a close-up and a word each, except when the finish needs both hands.
      const level = racing && sim.raceTimeSec > 6 ? banter.alongside(player, view.horses, wallDt) : null;
      const rival = pass ? (pass.byPlayer ? pass.passed : pass.passer) : level;
      if (rival && banterOn() && remaining > 230 && !camDirector.activeShot) {
        const seconds = banter.duel(player, rival, pass ? pass.byPlayer : player.distance >= rival.distance);
        if (seconds > 0) {
          bubbles?.clear();
          duelRival = rival;
          duelTitle = pass?.byPlayer ? (player.rank === 1 ? 'Liderliği aldın!' : `${player.rank}. sıraya yükseldin!`) : 'Omuz omuza!';
        }
        if (seconds > 0 && cfg.cinematicOvertakes && !cfg.reducedCameraMotion && camDirector.mode !== 'orbit360') {
          camDirector.playShot({ kind: 'overtake', subject: player, rival, variant: duelCount++, speaker: () => banter.speaker }, seconds + 0.2);
          audio.playSprintWhoosh();
        }
      }
      if (racing && player.pace.stretch) {
        breathMark ??= { at: player.distance, breath: player.stamina };
        if (player.distance - breathMark.at >= 10) {
          const burn = Math.max(0, breathMark.breath - player.stamina) / (player.distance - breathMark.at);
          breathBurn = breathBurn ? breathBurn + (burn - breathBurn) * 0.3 : burn;
          breathMark = { at: player.distance, breath: player.stamina };
        }
      }
      const directed = cfg.cinematicOvertakes && !cfg.reducedCameraMotion && camDirector.mode !== 'orbit360';
      if (!breakShotPlayed && sim.phase === 'racing') {
        breakShotPlayed = true;
        if (directed) camDirector.playShot({ kind: 'break', subject: player, origin: _viewPoint.set(player.worldX, player.worldY, player.worldZ).clone(), headingRad: player.headingRad }, 2.1, false);
      }
      if (!homeShotPlayed && sim.phase === 'racing' && remaining < 400) {
        homeShotPlayed = true;
        if (directed && player.distance > 450 && !camDirector.activeShot) {
          camDirector.playShot({ kind: 'home', subject: player }, 2.3);
        }
      }
      // Fixed camera on the winning post for the last strides.
      if (!wireShotPlayed && sim.phase === 'racing' && remaining < 24 && player.rank <= 4 && cfg.cinematicOvertakes && !cfg.reducedCameraMotion) {
        wireShotPlayed = true;
        camDirector.playShot(
          {
            kind: 'wire',
            focus: sceneBundle.finishLinePos,
            headingRad: sceneBundle.finishLineHeading,
            halfWidth: sim.track.config.trackWidth / 2,
            subject: player,
          },
          3.6
        );
      }
      const shot = camDirector.activeShot;
      // Back from the close-up the heart is still racing, and so is the rival.
      if (shotBefore === 'overtake' && shot !== 'overtake' && racing) {
        rushUntil = elapsedTotal + 5;
        nextPulse = elapsedTotal;
        rushCall = { seq: (rushCall?.seq ?? 0) + 1, text: duelRival && duelRival.distance > player.distance ? 'Şimdi geç onu!' : 'Bırakma, önde kal!' };
      }
      shotBefore = shot;
      if (racing && remaining < 260 && view.horses.some((h) => h !== player && Math.abs(h.distance - player.distance) < 4)) rushUntil = Math.max(rushUntil, elapsedTotal + 0.4);
      const rush = racing && !shot && elapsedTotal < rushUntil;
      camDirector.rush += ((rush && !cfg.reducedCameraMotion ? 1 : 0) - camDirector.rush) * Math.min(1, wallDt * 3);
      if (rush && elapsedTotal >= nextPulse) {
        nextPulse = elapsedTotal + 0.62;
        audio.playHeartbeat();
      }
      const p = camDirector.shotProgress;
      const target =
        shot === 'overtake' ? (p < 0.86 ? 0.2 : 0.2 + ((p - 0.86) / 0.14) * 0.8)
        : shot === 'wire' ? (elapsedTotal < holdWireUntil ? 0.07 : player.finished && p > 0.72 ? 0.9 : 0.42)
        : shot === 'break' ? 0.4 + 0.5 * p
        : shot === 'home' ? 0.5 + 0.5 * Math.max(0, (p - 0.8) / 0.2)
        : photo ? 0.15
        : 1;
      timeScale += (target - timeScale) * Math.min(1, wallDt * 11);
    };
    let winnerWireSnapshotUrl: string | undefined = undefined;
    let victorySnapshotUrl: string | undefined = undefined;
    let posterTaken = false;
    let posterWait = 0;
    if (!savedReplay) posterShot.set(null);
    let marked = false;
    let leftGate = false; // the gates give one kick; the flag itself stays up all race
    const _markPos = new THREE.Vector3();
    let postFinishCamStarted = false;
    let postFinishOrbitSwitched = false;
    let tilt: TiltSteering | null = null;
    tempoRef.current = 'cruise';
    let prevGpRhythm = false;
    let gamepadPush = false;
    let prevGpSprint = false;
    let prevGpRein = false;
    let prevGpBreath = false;
    let prevGateLocked = false;
    const savedCamPos = new THREE.Vector3();
    const savedCamQuat = new THREE.Quaternion();

    const readGamepad = (input: PlayerInputState) => {
      if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
      const pads = navigator.getGamepads();
      const gp = pads?.[0];
      if (!gp) return;
      const rawAxis = gp.axes[0] ?? 0;
      const deadzone = 0.1;
      if (Math.abs(rawAxis) > deadzone) {
        const rescaled = (rawAxis - Math.sign(rawAxis) * deadzone) / (1 - deadzone);
        input.steer = Math.max(-1, Math.min(1, rescaled)) * (mirrored ? -1 : 1);
      }
      const aPressed = Boolean(gp.buttons[0]?.pressed);
      const bPressed = Boolean(gp.buttons[1]?.pressed || gp.buttons[7]?.pressed);
      const xPressed = Boolean(gp.buttons[2]?.pressed || gp.buttons[3]?.pressed);
      const l2Held = Boolean(gp.buttons[6]?.pressed);
      const byButtons = settingsRef.current.tempoControl === 'buttons' && sim.phase === 'racing';
      if (aPressed && !prevGpRhythm) {
        if (byButtons) stepTempo(1);
        else pendingRhythmRef.current = true;
      }
      if (xPressed && !prevGpRein && byButtons) stepTempo(-1);
      if (bPressed && !prevGpSprint) pendingSprintRef.current = true;
      if (xPressed && !prevGpRein) pendingReinRef.current = true;
      gamepadPush = aPressed;
      if (l2Held || (xPressed && !byButtons)) input.easePaceHeld = true;
      prevGpRhythm = aPressed;
      prevGpSprint = bPressed;
      prevGpRein = xPressed;
      const shoulder = Boolean(gp.buttons[4]?.pressed || gp.buttons[5]?.pressed);
      if (shoulder && !prevGpBreath && byButtons) pendingBreathRef.current = true;
      prevGpBreath = shoulder;
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };
    const onContextRestored = () => {
      isContextLost = false;
      if (!disposed) {
        lastTime = performance.now();
        frameId = requestAnimationFrame(tick);
      }
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    /** From any camera further off than the chase view a flag over the rider says "this is you". */
    function markOwnHorse() {
      const el = markRef.current;
      if (!el) return;
      const own = view.of(sim.getPlayerHorse());
      const away = Math.hypot(own.worldX - camera.position.x, own.worldY + 1.4 - camera.position.y, own.worldZ - camera.position.z);
      const wanted = sim.phase === 'racing' && !own.finished && !replayRef.current && !introRef.current && !camDirector.activeShot && !camDirector.pov && away > 7;
      if (wanted) {
        rigMap.get(own.id)?.jockeyAnchor.getWorldPosition(_markPos).project(camera);
        const x = Math.max(-0.86, Math.min(0.86, mirrored ? -_markPos.x : _markPos.x));
        const y = Math.max(-0.5, Math.min(0.72, _markPos.y));
        el.style.transform = `translate(${((x + 1) / 2) * container!.clientWidth}px, ${((1 - y) / 2) * container!.clientHeight}px)`;
        const text = `Sen, ${own.rank}.`;
        if (el.firstElementChild && el.firstElementChild.textContent !== text) el.firstElementChild.textContent = text;
      }
      if (wanted !== marked) {
        marked = wanted;
        el.classList.toggle('on', wanted);
      }
    }

    function afterDraw(cb: () => void) {
      if (disposed || isContextLost) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl.isContextLost()) {
        isContextLost = true;
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed || isContextLost || gl.isContextLost()) {
          if (sync && gl.isSync(sync)) gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (gl.isSync(sync)) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = (stamp?: number) => {
      if (disposed || isContextLost) return;
      if (renderer.getContext().isContextLost()) {
        isContextLost = true;
        return;
      }
      // The display's own clock: frame times measured in code wobble, and the picture would wobble with them.
      const now = stamp ?? performance.now();
      // The film has thirty pictures a second. Drawing only those leaves the phone time to draw and to write every one of them
      if (film && !isSoftwareGl && now - lastTime < 29) {
        frameId = requestAnimationFrame(tick);
        return;
      }
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(isSoftwareGl || film ? 0.25 : 0.05, Math.max(0.001, rawDt));

      raceController.syncSettings(settingsRef.current, mutedRef.current);
      camDirector.reducedMotion = settingsRef.current.reducedCameraMotion;

      if (!assetsReady) {
        frameId = requestAnimationFrame(tick);
        return;
      }

      if (!pausedRef.current) {
        elapsedTotal += dt;

        if (replayRef.current) {
          replayRef.current.frame(dt);
          // What flew at the rider's goggles in the race flies at them again on the tape and in the film
          const stage = replayRef.current;
          const rider = picture ? stage.saddle ?? (stage.directed ? view.of(sim.getPlayerHorse()) : null) : null;
          if (rider) {
            goggles.aspect = camera.aspect;
            // While the film looks elsewhere the glass stays as it was worn, and what is on it runs on
            const tapeDt = stage.tape.paused ? 0 : dt * Math.min(1, stage.tape.rate);
            goggles.update(tapeDt, sprayOn(rider, view.horses, raceConfig.surface, sim.dynamicWeather.trackWetness), sim.dynamicWeather.trackWetness, sceneBundle.rainfall(), rush(rider));
            lensFlow += tapeDt * fallOf(rider);
            if (camDirector.pov) for (const hit of goggles.hits) audio.playGrit(hit.size, hit.mud);
            if (stage.stands !== inStands) {
              inStands = stage.stands;
              if (inStands) audio.crowdAtmosphere.triggerRoarWave(1, settingsRef.current.crowdVolume, 1);
            }
          } else goggles.clear();
          if (encore === 'tape') {
            raceController.call(dt);
            const { held } = replayRef.current;
            if (held > 0 && held <= dt) {
              // The very frame of the photo: the picture stops with the nose on the line
              wireFlashSeq += 1;
              audio.playPhotoShutter();
            }
            if (held >= LINE_HOLD) {
              endTape();
              encore = 'photo';
              reveal(view.of(sim.getPlayerHorse()));
            }
          }
        } else if (encore === 'photo') {
          // The picture lies over everything; the race waits behind it
          raceController.call(dt);
          updatePhoto(view.of(sim.getPlayerHorse()));
        } else {
          // Live Race Fixed-Timestep Simulation
          introRef.current = introRemaining > 0;
          if (parade && introShot === 1 && introRemaining - dt <= INTRO_SECONDS - STANDS_SECONDS) {
            // Between the stands and the gates every horse has its moment
            if (parade.advance(dt, raceController.announcer.speaking)) view.borrow(presentHorse);
            if (parade.done) parade = null;
          } else if (introRemaining > 0) {
            introRemaining -= dt;
            const wantShot = introRemaining > INTRO_SECONDS - STANDS_SECONDS ? 1 : introRemaining > GATES_SECONDS ? 2 : 3;
            if (wantShot !== introShot && introRemaining > 0) {
              introShot = wantShot;
              sceneBundle.rouse(wantShot === 1 ? 0.95 : 0);
              if (wantShot === 1) audio.crowdAtmosphere.triggerRoarWave(0.9, settingsRef.current.crowdVolume, 1);
              if (wantShot === 3) audio.playHorseCall('whinny', 0.8);
              if (wantShot === 1) {
                camDirector.playShot(
                  { kind: 'grandstand', focus: sceneBundle.finishLinePos, headingRad: sceneBundle.finishLineHeading, seconds: STANDS_SECONDS },
                  INTRO_SECONDS + (parade ? 20 : 0)
                );
                raceController.announcer.welcome(raceConfig.hippodrome, raceConfig.distanceMeters, raceConfig.surface, [
                  skyLine(raceConfig.weather),
                  goingLine(raceConfig.trackCondition ?? usualGoing(raceConfig.weather)),
                ]);
              } else if (wantShot === 2) {
                entry = new GateEntry(view.horses, sim.track);
                const own = sim.track.sampleHorsePosition(0, sim.getPlayerHorse().lane);
                camDirector.playShot(
                  { kind: 'loading', focus: new THREE.Vector3(own.x, own.y, own.z), headingRad: own.headingRad, side: sim.getPlayerHorse().gateNumber < sim.track.config.laneCount / 2 ? 1 : -1 },
                  ENTRY_SECONDS + 0.5
                );
                raceController.announcer.atTheGates();
              } else {
                gatesShut();
                camDirector.playShot(
                  {
                    kind: 'gates',
                    focus: new THREE.Vector3(gateFocus.x, gateFocus.y, gateFocus.z),
                    headingRad: gateFocus.headingRad,
                    span: sim.track.config.trackWidth,
                  },
                  INTRO_SECONDS
                );
                if (banterOn()) banter.gateChat(view.of(sim.getPlayerHorse()));
              }
            }
            if (entry) {
              for (const h of entry.advance(dt)) audio.playLatch(h.isPlayer ? 1 : 0.35);
              for (const h of view.horses) sceneBundle.openTail(h.gateNumber, entry.doorOf(h.gateNumber));
            }
            if (introRemaining <= 0) camDirector.endShot();
          } else {
            accumulator += dt * timeScale;
          }
          while (accumulator >= FIXED_DT) {
            accumulator -= FIXED_DT;

            const kb = settingsRef.current.keyBindings;
            const leftCode = kb?.steerLeft ?? 'KeyA';
            const rightCode = kb?.steerRight ?? 'KeyD';
            const easeCode = kb?.ease ?? 'KeyS';

            let steer = joystickSteerRef.current + touchSlideSteerRef.current;
            if (keys.has(leftCode) || keys.has('KeyA') || keys.has('ArrowLeft')) steer -= 1;
            if (keys.has(rightCode) || keys.has('KeyD') || keys.has('ArrowRight')) steer += 1;
            steer = Math.max(-1, Math.min(1, steer)) * (mirrored ? -1 : 1);

            if (settingsRef.current.steerControl === 'tilt') steer = Math.max(-1, Math.min(1, steer + (tilt ??= new TiltSteering()).steer * settingsRef.current.joystickSensitivity * (mirrored ? -1 : 1)));

            let lookYaw = lookYawTouchRef.current;
            if (keys.has('KeyQ')) lookYaw = -1;
            if (keys.has('KeyE')) lookYaw = 1;
            if (mirrored) lookYaw = -lookYaw;

            const input: PlayerInputState = {
              steer,
              rhythmJustPressed: pendingRhythmRef.current,
              breathJustPressed: pendingBreathRef.current && settingsRef.current.tempoControl === 'buttons',
              reinJustPressed: pendingReinRef.current,
              sprintJustPressed: pendingSprintRef.current,
              sprintSide: mirrored && pendingSprintSideRef.current ? (pendingSprintSideRef.current === 'left' ? 'right' : 'left') : pendingSprintSideRef.current,
              pushHeld: pushTouchRef.current || touchPushRef.current || keys.has('Space') || keys.has(kb?.rhythm ?? 'Space'),
              gaugeHeld: settingsRef.current.tempoControl === 'gauge' ? pushTouchRef.current || gamepadPush || keys.has('Space') || keys.has(kb?.rhythm ?? 'Space') : undefined,
              easePaceHeld: settingsRef.current.tempoControl !== 'buttons' && (
                easePaceTouchRef.current ||
                keys.has(easeCode) ||
                keys.has('KeyS') ||
                keys.has('ArrowDown') ||
                keys.has('KeyF')),
              rein: touchReinRef.current,
              tempo: settingsRef.current.tempoControl === 'buttons' ? tempoRef.current : undefined,
              lookYaw,
            };
            readGamepad(input);
            pendingRhythmRef.current = false;
            pendingReinRef.current = false;
            pendingBreathRef.current = false;
            pendingSprintRef.current = false;
            pendingSprintSideRef.current = undefined;

            view.mark();
            raceController.stepFixed(
              FIXED_DT,
              autopilot ? autopilot.ride(input) : input,
              camDirector
            );
            for (const kind of sim.events.rideEvents) {
              rideEvent = { seq: (rideEvent?.seq ?? 0) + 1, kind };
              if (kind === 'whip_perfect') camDirector.kick(1);
              else if (kind === 'deep_breath') camDirector.kick(0.8 + 0.2 * sim.getPlayerHorse().ride.underdog);
              else if (kind === 'whip_off') camDirector.kick(0.55);
              else if (kind === 'perfect' || kind === 'threaded' || kind === 'gauge_perfect') camDirector.kick(0.35);
              else if (kind === 'gauge_good') camDirector.kick(0.16);
              if (banterOn() && (kind === 'balk' || kind === 'burnout')) banter.protest(view.of(sim.getPlayerHorse()), kind === 'balk' ? 'sulk' : 'spent');
              if (kind === 'sling' || kind === 'launch_perfect') banter.tell(kind === 'sling' ? 'sling' : 'launch', 4);
              if (kind === 'deep_breath') banter.tell('deep', 4);
            }
            for (const ev of sim.events.signatureEvents) announceSignature(view.of(ev.horse), view.of(sim.getPlayerHorse()));

            if (!prevGateLocked && sim.startGate.locked && sim.phase === 'countdown') {
              prevGateLocked = true;
              const q = sim.startGate.quality;
              if (q === 'perfect' || q === 'good' || q === 'early') {
                audio.playRhythmCue(q);
              }
            }
          }

          view.live(accumulator / FIXED_DT);
          if (parade?.horse) view.borrow(() => parade?.pose());
          else if (entry) view.borrow(() => entry?.pose());
          clock += dt * timeScale;
          frameTick++;
          const field = view.horses;
          const player = view.of(sim.getPlayerHorse());
          const leader = view.of(sim.getLeader());
          const isJockeyPov = camDirector.pov;
          const wantNear = isJockeyPov ? 0.08 : 0.14;
          if (Math.abs(camera.near - wantNear) > 0.01) {
            camera.near = wantNear;
            camera.updateProjectionMatrix();
          }
          const posed = (inSaddle: boolean) => ({
            camera: camera.position, clock, remaining: raceConfig.distanceMeters - leader.distance, wetness: sim.dynamicWeather.trackWetness, surface: raceConfig.surface,
            everyDetail: sim.phase === 'cooldown' || sim.phase === 'countdown', eyesOf: inSaddle ? player.id : null,
            sink: sim.phase === 'countdown' ? 0 : sceneBundle.hoofSink, muzzles: sceneBundle.muzzles, talk: (h: HorseSimState) => banter.poseFor(h),
          });
          rigs.pose(field, posed(isJockeyPov));

          if (introRef.current && introShot === 1) _focusVec.copy(sceneBundle.finishLinePos);
          else _focusVec.set(player.worldX, player.worldY, player.worldZ);

          sceneBundle.seenBy(isJockeyPov ? player.id : null);
          // Sand and mud on the goggles of whoever rides behind others
          const spray = sim.phase === 'racing' ? sprayOn(player, field, raceConfig.surface, sim.dynamicWeather.trackWetness) : 0;
          const lens = picture ? onLens() : 0;
          if (lens > 0) {
            goggles.aspect = camera.aspect;
            goggles.update(dt * timeScale, spray * lens, sim.dynamicWeather.trackWetness, sceneBundle.rainfall(), rush(player));
            for (const hit of goggles.hits) audio.playGrit(hit.size, hit.mud);
            const worst = goggles.hits.reduce((m, x) => Math.max(m, x.size), 0);
            if (worst > 0.55 && elapsedTotal > nextGritBuzz) {
              nextGritBuzz = elapsedTotal + 0.7;
              buzz('grit');
              camDirector.triggerShake(0.05 + worst * 0.05, 0.16);
            }
          } else {
            // Another camera: what is on the glass runs off unseen
            goggles.update(dt * timeScale, 0, 0, 0, 1);
            if (spray > 0.3 && Math.random() < dt * 5 * spray) audio.playGrit(spray * 0.3, false);
          }
          lensFlow += dt * timeScale * fallOf(player);
          audio.setRain(sceneBundle.rainfall());

          sceneBundle.updateWeatherAndEffects(
            dt * timeScale,
            field,
            _focusVec,
            sim.events.gateOpened,
            sim.dynamicWeather,
            false
          );

          /** One landscape still of the live scene, whatever shape the screen has. */
          const renderStill = (width: number, height: number, quality: number, aim: () => void, finish?: () => void): string | undefined => {
            const size = renderer.getSize(new THREE.Vector2());
            const ratio = renderer.getPixelRatio();
            savedCamPos.copy(camera.position);
            savedCamQuat.copy(camera.quaternion);
            const { fov, near, aspect } = camera;
            renderer.setPixelRatio(1);
            renderer.setSize(width, height, false);
            camera.aspect = width / height;
            aim();
            camera.updateProjectionMatrix();
            rigs.draw(camera);
            HORSES_STAY_SHARP.value = finish && picture ? 1 : 0;
            renderer.render(sceneBundle.scene, camera);
            HORSES_STAY_SHARP.value = 0;
            finish?.();
            let url: string | undefined;
            try {
              url = snapshot(quality);
            } catch {
              url = undefined;
            }
            renderer.setPixelRatio(ratio);
            renderer.setSize(size.x, size.y, false);
            camera.position.copy(savedCamPos);
            camera.quaternion.copy(savedCamQuat);
            camera.fov = fov;
            camera.near = near;
            camera.aspect = aspect;
            camera.updateProjectionMatrix();
            return url;
          };

          const capturePhotoFinishFrame = () => {
            if (disposed || isContextLost || renderer.getContext().isContextLost()) return undefined;
            // Hide foreground inner rail finish post so camera sees horses & mirror wire cleanly
            const prevInnerPostVis = sceneBundle.photoInnerPostGroup.visible;
            sceneBundle.photoInnerPostGroup.visible = false;

            const savedRigPos: { rig: HorseRig; x: number; y: number; z: number }[] = [];
            const photoWinner = field.find((h) => h.rank === 1) ?? leader;
            const winnerRig = rigMap.get(photoWinner.id);
            let noseTargetForCam: THREE.Vector3 | undefined;

            rigMap.forEach((rig) => {
              rig.root.updateMatrixWorld(true);
              savedRigPos.push({
                rig,
                x: rig.root.position.x,
                y: rig.root.position.y,
                z: rig.root.position.z,
              });
            });

            if (winnerRig?.noseAnchor) {
              winnerRig.noseAnchor.getWorldPosition(_noseWorldPos);
              const finFwdX = Math.cos(sceneBundle.finishLineHeading);
              const finFwdZ = Math.sin(sceneBundle.finishLineHeading);
              const signedAlongWire =
                (_noseWorldPos.x - sceneBundle.finishLinePos.x) * finFwdX +
                (_noseWorldPos.z - sceneBundle.finishLinePos.z) * finFwdZ;

              // Uniformly shift all runners along track forward vector so winner's exact muzzle tip kisses 0.000s wire
              if (Math.abs(signedAlongWire) < 3.5) {
                for (let i = 0; i < savedRigPos.length; i++) {
                  const r = savedRigPos[i].rig;
                  r.root.position.x -= signedAlongWire * finFwdX;
                  r.root.position.z -= signedAlongWire * finFwdZ;
                  r.root.updateMatrixWorld(true);
                }
                winnerRig.noseAnchor.getWorldPosition(_noseWorldPos);
              }
              noseTargetForCam = _noseWorldPos;
            }

            const url = renderStill(1280, 720, 0.86, () => {
              camDirector.applyInstantPhotoFinishPose(camera, {
                leader: photoWinner,
                track: sim.track,
                finishLinePos: sceneBundle.finishLinePos,
                finishLineHeading: sceneBundle.finishLineHeading,
                noseWorldPos: noseTargetForCam,
              });
              // The lens stands behind the running rail; start the picture on the track side of it.
              const nx = Math.sin(sceneBundle.finishLineHeading);
              const nz = -Math.cos(sceneBundle.finishLineHeading);
              const out =
                (camera.position.x - sceneBundle.finishLinePos.x) * nx + (camera.position.z - sceneBundle.finishLinePos.z) * nz;
              camera.near = Math.max(0.2, out - sim.track.config.trackWidth / 2 + 0.6);
              camera.updateProjectionMatrix();
              camera.updateMatrixWorld(true);
              noses = field.flatMap((h) => {
                const at = rigMap.get(h.id)?.noseAnchor.getWorldPosition(_markPos).project(camera);
                if (!at || Math.abs(at.x) > 0.97 || Math.abs(at.y) > 1 || at.z > 1) return [];
                return [{ place: h.rank, name: h.profile.name, number: h.saddleNumber ?? h.gateNumber + 1, x: 50 + (mirrored ? -50 : 50) * at.x, y: 50 - 50 * at.y, isPlayer: h.isPlayer }];
              }).sort((a, b) => a.place - b.place).slice(0, 4);
            });

            // Restore exact live positions & foreground inner post visibility
            for (let i = 0; i < savedRigPos.length; i++) {
              const s = savedRigPos[i];
              s.rig.root.position.set(s.x, s.y, s.z);
              s.rig.root.updateMatrixWorld(true);
            }
            sceneBundle.photoInnerPostGroup.visible = prevInnerPostVis;

            return url;
          };

          const captureVictoryHeroFrame = (winnerHorse: HorseSimState) => {
            if (disposed || isContextLost || renderer.getContext().isContextLost()) return undefined;
            return renderStill(854, 480, 0.86, () => camDirector.applyVictorySnapshotPose(camera, winnerHorse));
          };

          const capturePoster = (me: HorseSimState) => {
            if (disposed || isContextLost || renderer.getContext().isContextLost()) return undefined;
            rigs.pose(field, { ...posed(false), composed: me.id }, me.id);
            sceneBundle.seenBy(null);
            const lat = sim.track.laneToLateralOffset(me.lane);
            /** How many horses stand between the lens and the rider on this side. */
            const between = (side: number) =>
              field.filter((o) => {
                const ahead = o.distance - me.distance;
                const across = (sim.track.laneToLateralOffset(o.lane) - lat) * side;
                return o !== me && ahead > -1.5 && ahead < 7.5 && across > -0.9 && across < 4;
              }).length;
            const side = between(-1) <= between(1) ? -1 : 1;
            const [width, height] = isConstrainedCaps ? [720, 1280] : POSTER_SIZE;
            const url = renderStill(width, height, 0.93, () => camDirector.applyPosterPose(camera, me, side, lat + sim.track.config.trackWidth / 2), () =>
              picture?.develop(camera, {
                sunDir: sceneBundle.sunDir, sunColor: sceneBundle.mood.sun, sunStrength: sceneBundle.sunShine(), drops: 0, rush: 0, time: elapsedTotal, film: 0.6,
                focus: { distance: 5.4, ground: me.worldY, open: 1, smear: 0 },
              })
            );
            if (isJockeyPov) {
              rigs.pose(field, posed(true), me.id);
              sceneBundle.seenBy(me.id);
            }
            return url;
          };

          // Capture the REAL Photo-Finish at the exact instant Rank 1 crosses the finish wire!
          if (!winnerWireSnapshotUrl && sim.horses.some((h) => h.finished)) {
            winnerWireSnapshotUrl = capturePhotoFinishFrame();
            if (camDirector.activeShot === 'wire') {
              // The picture almost stops as the first nose reaches the line.
              holdWireUntil = elapsedTotal + 0.85;
              timeScale = 0.07;
              wireFlashSeq += 1;
              audio.playPhotoShutter();
            }
          }

          // Capture 3/4 Hero Victory Snapshot when player wins a Career Trophy
          const winnerHorse = field.find((h) => h.rank === 1) ?? leader;
          if (
            !victorySnapshotUrl &&
            raceConfig.mode === 'career' &&
            raceConfig.stage?.trophyName &&
            winnerHorse.finished &&
            winnerHorse.isPlayer &&
            winnerHorse.jockeyCelebrate >= 0.72 &&
            sim.raceTimeSec - (winnerHorse.finishTimeSec ?? sim.raceTimeSec) > 2.3
          ) {
            victorySnapshotUrl = captureVictoryHeroFrame(winnerHorse);
          }

          // The picture for the poster: in full stride past the post, just after the official one
          if (player.finished && !posterTaken) {
            posterWait += dt;
            const sinceHome = sim.raceTimeSec - (player.finishTimeSec ?? sim.raceTimeSec);
            const stride = player.stridePhase % 1;
            if ((sinceHome > 0.12 && Math.abs(stride - POSTER_STRIDE) < 0.06) || posterWait > 1.4 || sim.phase === 'finished') {
              posterTaken = true;
              posterShot.set(capturePoster(player) ?? null);
            }
          }

          // Live post-finish flow: automatically transition into TV Broadcast -> 360° Victory Showcase while horses decelerate smoothly
          simPhaseRef.current = sim.phase;
          if (sim.phase === 'cooldown') {
            if (!postFinishCamStarted) {
              postFinishCamStarted = true;
              camDirector.mode = 'tv';
              if (banterOn() && !encoreOn()) banter.finish(player);
            } else if (!postFinishOrbitSwitched && !encore && sim.cooldownTimer <= 6.8) {
              postFinishOrbitSwitched = true;
              if (camDirector.mode === 'tv' || camDirector.mode === 'follow' || camDirector.mode === 'sprint') {
                camDirector.mode = 'orbit360';
                // In front of the rider, coming slowly round: the salute, the handshake, the pat on the neck
                camDirector.orbitAzimuth = 2.45;
                camDirector.orbitElevation = 0.17;
                camDirector.orbitDistance = 4.7;
                camDirector.autoOrbitSpeed = 0.13;
                camDirector.pauseAutoOrbit = false;
              }
            }
          }

          const runnerUp = view.of(sim.getRunnerUp());
          playDirectorCut(player, dt);
          updatePhoto(player);
          camDirector.update({
            camera,
            dt,
            player,
            leader,
            runnerUp,
            track: sim.track,
            finishLinePos: sceneBundle.finishLinePos,
            finishLineHeading: sceneBundle.finishLineHeading,
            raceDistance: raceConfig.distanceMeters,
            isPostFinish: sim.phase === 'cooldown',
            field,
          });
          // The cut falls here, after the horses were posed: whoever was ridden has to get a head and a full pose in this very frame
          if (camDirector.pov !== isJockeyPov) {
            rigs.pose(field, posed(camDirector.pov), player.id);
            sceneBundle.seenBy(camDirector.pov ? player.id : null);
            camera.near = camDirector.pov ? 0.08 : 0.14;
            camera.updateProjectionMatrix();
          }

          if (sim.events.gateOpened && !leftGate) {
            leftGate = true;
            camDirector.kick(1);
          }
          const airborne = settingsRef.current.reducedCameraMotion || camDirector.activeShot || sim.phase !== 'racing' ? 0 : camDirector.wind;
          streaks.update(dt * timeScale, airborne * (camDirector.pov ? 0.55 : 1), player.speedMs, camera.aspect);
          raceController.updateFrame(dt, camDirector, camera.position);
          const sinceBolt = sceneBundle.lastBolt();
          if (sinceBolt < boltAge) audio.playThunder(0.8 + Math.random());
          boltAge = sinceBolt;

          camera.updateMatrixWorld();
          if (banterOn()) {
            banter.update(dt, {
              racing: sim.phase === 'racing' && sim.raceTimeSec > 5 && !camDirector.activeShot,
              remaining: raceConfig.distanceMeters - player.distance,
              player,
              fieldSize: sim.horses.length,
            });
            bubbles?.update(dt, camera, container.clientWidth, container.clientHeight, camDirector.activeShot !== null, mirrored, (line) => {
              const rig = rigMap.get(line.speakerId);
              return rig ? (line.voice === 'horse' ? rig.horseAnchor : rig.jockeyAnchor) : null;
            });
            if (photo) bubbles?.clear();
          } else bubbles?.clear();

          // Record and finalize standings seamlessly once cooldown finishes, WITHOUT cutting away from live 3D track!
          if ((sim.postFinishReady || sim.phase === 'finished') && !resultDispatched && !photo && !encore) {
            resultDispatched = true;

            if (
              !victorySnapshotUrl &&
              raceConfig.mode === 'career' &&
              raceConfig.stage?.trophyName &&
              player.rank === 1
            ) {
              victorySnapshotUrl = captureVictoryHeroFrame(player);
            }

            const snapUrl = winnerWireSnapshotUrl ?? capturePhotoFinishFrame();
            const { summary, photoEntry } = sim.buildResultSummary(snapUrl);
            summary.dare = dare && settleDare(dare, summary);
            if (summary.dare?.won && summary.tokensEarned !== undefined) summary.tokensEarned += summary.dare.reward;
            callbacksRef.current.onRaceFinished(summary, photoEntry, victorySnapshotUrl);
          }
        }
      }

      if (disposed || isContextLost || renderer.getContext().isContextLost()) {
        isContextLost = true;
        return;
      }
      rigs.draw(camera);
      if (liveScreen && !replayRef.current && sim.phase === 'racing' && ++screenTick % 5 === 0) sceneBundle.broadcast(sim.getLeader(), camera);
      HORSES_STAY_SHARP.value = picture ? 1 : 0;
      renderer.render(sceneBundle.scene, camera);
      HORSES_STAY_SHARP.value = 0;
      const lens = onLens();
      const still = settingsRef.current.reducedCameraMotion;
      lensRain += (sceneBundle.rainfall() * lens - lensRain) * (lens > 0 && lensWas > 0 ? 0.03 : 1);
      lensSnow += (sceneBundle.snowfall() * lens - lensSnow) * (lens > 0 && lensWas > 0 ? 0.03 : 1);
      lensWas = lens;
      if (lens > 0 && !still) goggles.paint(renderer);
      const day = sceneBundle.mood.sprite.value;
      picture?.develop(camera, {
        sunDir: sceneBundle.sunDir,
        sunColor: sceneBundle.mood.sun,
        sunStrength: sceneBundle.sunShine(),
        drops: still ? 0 : lensRain,
        flakes: still ? 0 : lensSnow,
        splash: still || lens === 0 ? 0 : goggles.splash,
        lit: Math.min(1, 0.25 + 0.75 * Math.sqrt(day.r * 0.3 + day.g * 0.55 + day.b * 0.15)),
        rush: replayRef.current && lens > 0 && !still ? 0.6 : settingsRef.current.reducedCameraMotion || replayRef.current || camDirector.activeShot || sim.phase !== 'racing' ? 0 : camDirector.wind,
        time: elapsedTotal,
        flow: lensFlow,
        film: replayRef.current ? 1 : camDirector.activeShot || sim.phase !== 'racing' ? 0.7 : 0.25,
        focus: picture ? puller.pull(camera, view.horses, longLens(), dt, still ? 0 : 0.15) : null,
        grit: lens > 0 && !still ? { texture: goggles.texture, haze: goggles.haze, color: goggles.air(gritColor, sceneBundle.mood, sim.dynamicWeather.trackWetness) } : null,
      });
      markOwnHorse();
      nameRiders();
      // Copied in the same turn as it was drawn: a moment later the picture is gone from the canvas
      if (film && replayRef.current) {
        const tape = replayRef.current.hud();
        if (film.caller) raceController.callTape(film.caller, dt, view.horses, tape.raceTimeSec, tape.progress >= 1);
        film.onProgress(film.clip.frame(renderer.domElement, mirrored, tape, dt, film.caller?.speaking ?? false));
      }

      // Emit HUD snapshot at ~22 Hz
      if (now - lastHudEmit > 45) {
        lastHudEmit = now;
        const player = sim.getPlayerHorse();
        const leader = sim.getLeader();
        const gapSec = Math.max(0, leader.distance - player.distance) / Math.max(12, player.speedMs);
        const contactEdge =
          sim.phase === 'racing' && !replayRef.current
            ? sim.getPlayerContactEdge()
            : { side: null, intensity: 0 };

        let scenarioCue: HudSnapshot['scenarioCue'] = null;
        if (sim.phase === 'racing' && !replayRef.current) {
          const remM = raceConfig.distanceMeters - player.distance;
          const slingshotRem = sim.getPlayerSlingshotRemaining();
          const closeDuel =
            player.distance > 180 &&
            player.rank <= 3 &&
            sim.horses.some(
              (h) => !h.isPlayer && !h.finished && Math.abs(h.distance - player.distance) <= 1.85
            );
          if (slingshotRem > 0.15) {
            scenarioCue = { label: 'HAVA KORİDORU · +HIZ PATLAMASI', tone: 'sky' };
          } else if (player.sprint.specialFinalAvailable && player.sprint.activeBoostRemaining <= 0) {
            scenarioCue = { label: 'SON DÜZLÜK · FİNAL KAMÇI HAZIR', tone: 'rose' };
          } else if (closeDuel) {
            scenarioCue = { label: 'OMUZ OMUZA ZİRVE DÜELLOSU', tone: 'gold' };
          } else if (remM <= 350 && remM > 75 && player.rank >= 2 && player.rank <= 4 && gapSec < 0.72) {
            scenarioCue = { label: 'ATAK MESAFESİ · ZİRVE YAKIN', tone: 'emerald' };
          }
        }

        const drivingStatus = sim.getPlayerDrivingStatus();
        const shotKind = camDirector.activeShot;
        const snap: HudSnapshot = {
          intro: introRef.current,
          introTitle: raceConfig.raceName,
          townNote: sim.town.note,
          parade: parade?.card() ?? null,
          cinematic:
            replayRef.current || !shotKind
              ? null
              : shotKind === 'overtake'
                ? 'overtake'
                : shotKind === 'wire'
                  ? 'finish'
                  : shotKind === 'break' || shotKind === 'home'
                    ? shotKind
                    : 'intro',
          wipeSeq: camDirector.wipeSeq,
          duelTitle,
          starring: starring(view.horses),
          dare,
          flashSeq: wireFlashSeq,
          signature: elapsedTotal < signatureUntil ? signature : null,
          photo,
          overtakeStreak,
          lane: player.lane,
          laneCount: sim.track.config.laneCount,
          encore: encoreState(),
          phase: replayRef.current && !encore ? 'replay' : sim.phase,
          countdownSec: Math.max(0, sim.countdownTimer),
          cooldownRemainingSec:
            sim.phase === 'cooldown' ? Math.max(0, Math.round(sim.cooldownTimer * 10) / 10) : 0,
          raceTimeSec: player.finishTimeSec ?? sim.raceTimeSec,
          rank: player.rank,
          totalRunners: sim.horses.length,
          speedKmh: Math.round(player.speedKmh * 10) / 10,
          remainingMeters: Math.max(0, Math.round(raceConfig.distanceMeters - player.distance)),
          distanceMeters: raceConfig.distanceMeters,
          gapToLeaderSec: Math.round(gapSec * 100) / 100,
          stamina: Math.round(player.stamina),
          harmony: Math.round(player.harmony),
          rhythmProgress: player.rhythm.progress,
          rhythmLastQuality: player.rhythm.lastQuality,
          rhythmStreak: player.rhythm.streak,
          rhythmAttempts: player.rhythm.totalAttempts,
          sprintCharges: player.sprint.charges,
          sprintMaxCharges: player.sprint.maxCharges,
          sprintRegenFrac: player.sprint.regenTimer / 5.0,
          isSprinting: player.sprint.activeBoostRemaining > 0,
          whipSide: drivingStatus.whipSide,
          sameSideWhipWarn: drivingStatus.sameSideWhipWarn,
          tiredDriftDir: drivingStatus.tiredDriftDir,
          specialFinalAvailable: player.sprint.specialFinalAvailable,
          draftingActive: player.draftingActive,
          blockedAhead: player.blockedAhead,
          curvature: player.curvature,
          freeSide: sim.phase !== 'racing' || !player.ride.way ? null : (player.ride.way < 0) !== mirrored ? 'left' : 'right',
          plan: { id: player.ride.plan, places: placesOf(player.ride.plan, sim.horses.length), advice: player.ride.advice, trust: player.ride.trust },
          cameraMode: camDirector.mode,
          onAir: camDirector.pov ? 'jockey' : camDirector.onAir,
          surging: sim.phase === 'racing' && camDirector.push > 0.4,
          minimapOutline,
          minimapFinish,
          runners: sim.horses.map((h) => ({
            id: h.id,
            name: h.profile.name,
            rank: h.rank,
            x: h.worldX,
            z: h.worldZ,
            isPlayer: h.isPlayer,
            silkColor: h.jockey.silkPrimary,
            number: h.saddleNumber ?? h.gateNumber + 1,
            progress: Math.max(0, h.distance / raceConfig.distanceMeters),
            lane: h.lane,
            coat: h.profile.visuals.coatHex,
          })),
          weatherEventType: sim.dynamicWeather.activeEvent,
          weatherEventLabel: sim.dynamicWeather.eventLabel,
          startGate: { ...sim.startGate },
          postFinishReady: sim.postFinishReady,
          contactSide: contactEdge.side,
          contactFlash: contactEdge.intensity,
          pace: {
            effort: player.pace.effort,
            low: player.pace.center - player.pace.half,
            high: player.pace.center + player.pace.half,
            inZone: player.pace.inZone,
            flow: player.pace.flow,
            revolution: player.pace.revolution,
            stretch: player.pace.stretch,
          },
          driveReady: player.pace.stretch && whipWorthIt(player.stamina, raceConfig.distanceMeters - player.distance),
          breathShort: player.pace.stretch && breathBurn > 0.001 ? Math.max(0, raceConfig.distanceMeters - player.distance - player.stamina / breathBurn) : 0,
          tempo: settingsRef.current.tempoControl === 'buttons' ? tempoRef.current : undefined,
          breathDue: breathDue(Math.max(0, raceConfig.distanceMeters - player.distance), raceConfig.distanceMeters, sim.stretchMeters),
          allOutFrom: allOutFrom(player.stamina),
          onRail: player.onRail,
          near: neighbours(player, view.horses),
          ride: {
            rein: player.ride.rein, cover: player.ride.cover, tactic: player.ride.tactic, temper: player.ride.temper, combo: player.ride.combo,
            balking: player.ride.balk > 0, burnout: player.ride.burnout, fighting: sim.isFighting(player),
            swinging: player.curvature > 0 && player.lane > 0.6 && sim.overpace(player) > 0.35,
            strikes: sim.playerStrikes,
            windWon: player.ride.windWon, wind: player.ride.wind, ring: player.ride.ring, deep: player.ride.deep / DEEP_SEC, deepWon: player.ride.deepWon, sheltered: player.ride.shelter >= SHELTERED_SEC, launch: player.ride.launch, momentGone: player.ride.readySec > MOMENT_SEC,
          },
          rideEvent,
          rushCall,
          said,
          adrenaline: sim.phase === 'racing' && !shotKind && elapsedTotal < rushUntil,
          scenarioCue,
        };
        callbacksRef.current.onHudUpdate(snap);
        if (replayRef.current && !encore) callbacksRef.current.onReplayUpdate?.(replayRef.current.hud());
        else callbacksRef.current.tutorialHook?.(snap);
      }

      // A phone that falls behind while it films draws smaller pictures; the film keeps its size and, above all, its speed
      if (film && !isSoftwareGl && rawDt < 0.25) {
        film.times.push(rawDt);
        if (film.times.length >= 24) {
          const middle = film.times.sort((a, b) => a - b)[12];
          film.times.length = 0;
          if (middle > 0.037 && film.scale > 0.45) {
            if (!sharpness.lean) thinTurf(sceneBundle.scene);
            sharpness.lean = true;
            film.scale = Math.max(0.45, film.scale * Math.max(0.7, Math.sqrt(0.034 / middle)));
            renderer.setSize(Math.round(film.width * film.scale), Math.round(film.height * film.scale), false);
          }
        }
      }

      // Dynamic adaptive resolution scaling: keeps frame budget steady on heavy mobile GPUs
      if (!isSoftwareGl && !film && !camDirector.activeShot && settingsRef.current.adaptiveResolution && rawDt > 0 && rawDt < 0.25) {
        frameTimeEmaMs = frameTimeEmaMs * 0.92 + rawDt * 1000 * 0.08;
        // The same ceiling as at the start: a 90 or 120 Hz phone must not be pushed past what it was given
        if (sharpness.step(rawDt * 1000, Math.min(window.devicePixelRatio || 1, settingsRef.current.graphicsQuality === 'low' ? 1 : maxDprCap))) {
          if (sharpness.lean) thinTurf(sceneBundle.scene);
          if (Math.abs(renderer.getPixelRatio() - sharpness.scale) > 0.01) renderer.setPixelRatio(sharpness.scale);
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    let orientationTimerA = 0;
    let orientationTimerB = 0;
    const onOrientationChange = () => {
      fitScreen();
      window.clearTimeout(orientationTimerA);
      window.clearTimeout(orientationTimerB);
      orientationTimerA = window.setTimeout(fitScreen, 120);
      orientationTimerB = window.setTimeout(fitScreen, 300);
    };
    const screenOrient = typeof screen !== 'undefined' ? screen.orientation : undefined;
    const landscapeMql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(orientation: landscape)')
        : null;
    window.addEventListener('resize', fitScreen);
    window.addEventListener('orientationchange', onOrientationChange);
    screenOrient?.addEventListener?.('change', onOrientationChange);
    window.visualViewport?.addEventListener('resize', onOrientationChange);
    landscapeMql?.addEventListener?.('change', onOrientationChange);

    return () => {
      disposed = true;
      film?.clip.cancel();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.clearTimeout(orientationTimerA);
      window.clearTimeout(orientationTimerB);
      window.removeEventListener('resize', fitScreen);
      window.removeEventListener('orientationchange', onOrientationChange);
      screenOrient?.removeEventListener?.('change', onOrientationChange);
      window.visualViewport?.removeEventListener('resize', onOrientationChange);
      landscapeMql?.removeEventListener?.('change', onOrientationChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointerdown', unlockAudio, { capture: true });
      tilt?.dispose();
      window.removeEventListener('touchstart', unlockAudio, { capture: true });
      window.removeEventListener('touchend', unlockAudio, { capture: true });
      window.removeEventListener('click', unlockAudio, { capture: true });
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      raceController.dispose();
      bubbles?.clear();
      names?.dispose();
      rigs.dispose();
      replayRef.current = null;
      streaks.dispose();
      goggles.dispose();
      picture?.dispose();
      sceneBundle.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [raceConfig, savedReplay, controllerRef]);

  const triggerDoubleTapCameraCycle = (nowMs: number) => {
    if (canSteer() || replayRef.current || nowMs - lastCamCycleTapAtRef.current < 350) return;
    lastCamCycleTapAtRef.current = nowMs;
    controllerRef.current?.cycleCamera();
  };

  // 360 Orbit Drag, Portrait Touch-Slide Lane Steering & Pinch Zoom handlers
  const canSteer = () =>
    simPhaseRef.current === 'racing' && !replayRef.current && cameraDirectorRef.current?.mode !== 'orbit360';
  const moveStick = (x: number, y: number, steer: number, visible: boolean, pull = 0) => {
    const el = stickRef.current;
    if (!el) return;
    el.style.opacity = visible ? '1' : '0';
    if (!visible) return;
    el.style.transform = `translate(${x}px, ${y}px)`;
    el.dataset.hand = pull > 0.15 ? 'rein' : pull < -0.15 ? 'push' : '';
    (el.firstElementChild as HTMLElement).style.transform = `translate(${steer * 38}px, ${pull * 38}px)`;
  };
  /** Any finger on the track steers, even while another one is already on a button. */
  const steerDown = (e: React.PointerEvent) => {
    if (introRef.current) controllerRef.current?.tapIntro();
    if (!canSteer() || steerPointerRef.current !== null) return;
    if (settingsRef.current.steerControl !== 'drag') return;
    steerPointerRef.current = e.pointerId;
    touchAnchorXRef.current = e.clientX;
    touchAnchorYRef.current = e.clientY;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    moveStick(e.clientX, e.clientY, 0, true);
  };
  const steerMove = (e: React.PointerEvent) => {
    if (steerPointerRef.current !== e.pointerId) return;
    if (!canSteer()) {
      steerUp(e);
      return;
    }
    const span = 62;
    let offset = e.clientX - touchAnchorXRef.current;
    // The anchor trails the finger, so changing direction answers at once.
    if (Math.abs(offset) > span) {
      touchAnchorXRef.current = e.clientX - Math.sign(offset) * span;
      offset = Math.sign(offset) * span;
    }
    const dead = 5;
    const eff = Math.abs(offset) <= dead ? 0 : (offset - Math.sign(offset) * dead) / (span - dead);
    touchSlideSteerRef.current = Math.max(-1, Math.min(1, eff * settingsRef.current.joystickSensitivity));
    // Up and down is the bridle. A wide dead band keeps steering from touching it by accident.
    let pull = e.clientY - touchAnchorYRef.current;
    if (Math.abs(pull) > 84) {
      touchAnchorYRef.current = e.clientY - Math.sign(pull) * 84;
      pull = Math.sign(pull) * 84;
    }
    const hand = Math.abs(pull) <= 26 ? 0 : (pull - Math.sign(pull) * 26) / 58;
    if (hand > 0 && touchReinRef.current === 0) controllerRef.current?.triggerRein();
    touchReinRef.current = Math.max(0, hand);
    touchPushRef.current = hand < -0.15;
    moveStick(touchAnchorXRef.current, touchAnchorYRef.current, touchSlideSteerRef.current, true, hand);
  };
  const steerUp = (e: React.PointerEvent) => {
    if (steerPointerRef.current !== e.pointerId) return;
    steerPointerRef.current = null;
    touchSlideSteerRef.current = 0;
    touchReinRef.current = 0;
    touchPushRef.current = false;
    moveStick(0, 0, 0, false);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    unlockSharedAudioContext();
    audioEngineRef.current?.ensureStarted();
    buzz('tap');
    steerDown(e);
    const tap = tapStateRef.current;
    if (!e.isPrimary) {
      tap.multiTouch = true;
      return;
    }
    tap.multiTouch = false;
    tap.downAt = performance.now();
    tap.downX = e.clientX;
    tap.downY = e.clientY;
    tap.maxMove = 0;

    pointerDraggingRef.current = true;
    touchAnchorXRef.current = e.clientX;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    if (
      cameraDirectorRef.current &&
      (replayRef.current || simPhaseRef.current === 'cooldown')
    ) {
      cameraDirectorRef.current.pauseAutoOrbit = true;
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    steerMove(e);
    if (e.isPrimary) {
      const tap = tapStateRef.current;
      const moveDist = Math.hypot(e.clientX - tap.downX, e.clientY - tap.downY);
      if (moveDist > tap.maxMove) tap.maxMove = moveDist;
    }
    if (!pointerDraggingRef.current || !cameraDirectorRef.current) return;
    const dx = e.clientX - lastPointerRef.current.x;
    const dy = e.clientY - lastPointerRef.current.y;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };

    if (
      (replayRef.current || simPhaseRef.current === 'cooldown') &&
      cameraDirectorRef.current.mode !== 'orbit360' &&
      Math.hypot(dx, dy) > 1.5
    ) {
      cameraDirectorRef.current.mode = 'orbit360';
      cameraDirectorRef.current.pauseAutoOrbit = true;
      replayRef.current?.takeCamera();
    }

    if (cameraDirectorRef.current.mode === 'orbit360') {
      touchSlideSteerRef.current = 0;
      cameraDirectorRef.current.adjustOrbit(-dx * 0.0085, dy * 0.006, 0);
    } else if (settingsRef.current.steerControl !== 'drag' && simPhaseRef.current === 'racing') {
      // The finger turns the head: a swipe across half the screen looks over the shoulder
      const reach = 4.4 / Math.max(320, window.innerWidth);
      cameraDirectorRef.current.turnHead(dx * reach, dy * reach * 0.5);
      lookYawTouchRef.current = Math.max(-1, Math.min(1, cameraDirectorRef.current.headYaw));
    } else if (cameraDirectorRef.current.mode === 'jockey') {
      lookYawTouchRef.current = Math.max(-1, Math.min(1, lookYawTouchRef.current + dx * 0.008));
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    steerUp(e);
    pointerDraggingRef.current = false;
    lookYawTouchRef.current = 0;
    cameraDirectorRef.current?.releaseHead();
    const tap = tapStateRef.current;
    if (e.type === 'pointerup' && e.isPrimary && !tap.multiTouch && e.pointerType !== 'mouse') {
      const nowMs = performance.now();
      const heldMs = nowMs - tap.downAt;
      if (heldMs <= 380 && tap.maxMove < 18) {
        const sincePrev = nowMs - tap.lastTapAt;
        const tapGapDist = Math.hypot(e.clientX - tap.lastTapX, e.clientY - tap.lastTapY);
        if (sincePrev <= 440 && tapGapDist <= 42) {
          tap.lastTapAt = 0;
          triggerDoubleTapCameraCycle(nowMs);
        } else {
          tap.lastTapAt = nowMs;
          tap.lastTapX = e.clientX;
          tap.lastTapY = e.clientY;
        }
      } else {
        tap.lastTapAt = 0;
      }
    }
  };
  const onPointerCancelOrLeave = (e: React.PointerEvent) => {
    if (e.type === 'pointercancel') steerUp(e);
    pointerDraggingRef.current = false;
    tapStateRef.current.lastTapAt = 0;
    lookYawTouchRef.current = 0;
    cameraDirectorRef.current?.releaseHead();
  };
  const onDoubleClick = () => {
    triggerDoubleTapCameraCycle(performance.now());
  };
  const onWheel = (e: React.WheelEvent) => {
    if (!cameraDirectorRef.current) return;
    if (
      (replayRef.current || simPhaseRef.current === 'cooldown') &&
      cameraDirectorRef.current.mode !== 'orbit360'
    ) {
      cameraDirectorRef.current.mode = 'orbit360';
      cameraDirectorRef.current.pauseAutoOrbit = true;
      replayRef.current?.takeCamera();
    }
    if (cameraDirectorRef.current.mode === 'orbit360') {
      cameraDirectorRef.current.adjustOrbit(0, 0, e.deltaY * 0.005);
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length >= 2) {
      tapStateRef.current.multiTouch = true;
      tapStateRef.current.lastTapAt = 0;
    }
    if (e.touches.length === 2 && cameraDirectorRef.current) {
      if (
        (replayRef.current || simPhaseRef.current === 'cooldown') &&
        cameraDirectorRef.current.mode !== 'orbit360'
      ) {
        cameraDirectorRef.current.mode = 'orbit360';
        cameraDirectorRef.current.pauseAutoOrbit = true;
        replayRef.current?.takeCamera();
      }
      if (cameraDirectorRef.current.mode === 'orbit360') {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        if (pinchDistRef.current !== null) {
          const diff = pinchDistRef.current - dist;
          cameraDirectorRef.current.adjustOrbit(0, 0, diff * 0.025);
        }
        pinchDistRef.current = dist;
      }
    }
  };
  const onTouchEnd = () => {
    pinchDistRef.current = null;
  };

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancelOrLeave}
      onPointerLeave={onPointerCancelOrLeave}
      onDoubleClick={onDoubleClick}
      onWheel={onWheel}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      className="relative w-full h-full overflow-hidden touch-none select-none bg-[#0c1a29]"
    >
      <div ref={containerRef} className="absolute inset-0" />
      <div ref={nameLayerRef} className="absolute inset-0 z-[18] pointer-events-none overflow-hidden" aria-hidden="true" />
      <div ref={bubbleLayerRef} className="absolute inset-0 z-[22] pointer-events-none overflow-hidden" />
      <div ref={markRef} className="own-mark" aria-hidden="true"><span /></div>
      <div ref={stickRef} className="steer-stick"><i /></div>
      {loading && (
        <div className="race-loading" role="status">
          Atlar piste çıkıyor
          <i />
        </div>
      )}
    </div>
  );
};
