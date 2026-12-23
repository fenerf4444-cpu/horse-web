import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { HIPPODROMES, HORSES, JOCKEYS } from '../data/roster';
import { signatureOf } from '../data/signatures';
import { SpatialAudioEngine, unlockSharedAudioContext } from '../engine/AudioEngine';
import { CameraDirector } from '../engine/CameraDirector';
import { createPace, whipWorthIt } from '../engine/pacing';
import { RaceController } from '../engine/RaceController';
import { BanterDirector } from '../engine/BanterDirector';
import { buildRaceEnvironment } from '../engine/RaceEnvironment';
import {
  buildHorseRig,
  HorseRig,
  preloadHorseGlbModel,
  updateHorseRigAnimation,
} from '../engine/HorseMeshBuilder';
import { BanterBubbles } from './BanterBubbles';
import {
  FIXED_DT,
  RaceConfig,
  RaceSimulationEngine,
} from '../engine/RaceSimulationEngine';
import { TrackGeometryEngine } from '../engine/TrackGeometryEngine';
import { detectWebGLCapabilities } from '../engine/WebGLCaps';
import { formatRaceTime, formatTurfMargin } from '../utils/timeFormat';
import {
  CameraMode,
  CommentaryEvent,
  DynamicWeatherEventType,
  GameSettings,
  HorseSimState,
  PhotoFinishEntry,
  PlayerInputState,
  RaceResultSummary,
  RunningStyle,
  SavedRaceReplay,
  StartGateState,
} from '../types/game';

export interface PhotoReveal {
  url: string;
  rows: { place: number; name: string; silk: string; isPlayer: boolean; gap: string }[];
}

export interface HudSnapshot {
  /** Opening flyover before the stalls; the simulation is not running yet. */
  intro: boolean;
  introTitle?: string;
  /** Directed shot on screen, used for letterbox bars. */
  cinematic: 'overtake' | 'finish' | 'intro' | 'break' | 'home' | null;
  /** Counts up whenever the picture is about to cut; drives the wipe that hides the cut. */
  wipeSeq?: number;
  /** Latest signature move of the player, or of a rival close enough to matter. */
  signature?: { seq: number; name: string; horse: string; byPlayer: boolean } | null;
  photo?: PhotoReveal | null;
  /** Counts up on the winning nose, for the camera flash. */
  flashSeq?: number;
  /** Headline over the running close-up. */
  duelTitle?: string;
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
  laneAdvice?: 'inside_open' | 'outside_open' | null;
  cameraMode: CameraMode;
  minimapOutline: { x: number; z: number }[];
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
  }[];
  replayProgressFrac: number;
  isSlowMoReplay: boolean;
  replayPaused: boolean;
  replaySpeed: number;
  replayScope: 'last600m' | 'full';
  replayFocus: 'player' | 'leader';
  weatherEventType?: DynamicWeatherEventType | null;
  weatherEventLabel?: string | null;
  voiceError?: string | null;
  startGate: StartGateState;
  postFinishReady: boolean;
  contactSide: 'left' | 'right' | 'both' | null;
  contactFlash: number;
  /** Tempo gauge: marker, comfortable zone and what it is worth right now. */
  pace?: { effort: number; low: number; high: number; inZone: boolean; flow: number; revolution: boolean; stretch: boolean };
  /** Enough left in the tank for an all-out drive to the post. */
  driveReady?: boolean;
  onRail?: boolean;
  isSavedReplay?: boolean;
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
  setLookYaw: (yaw: number) => void;
  setPaused: (paused: boolean) => void;
  skipPostFinishCooldown: () => void;
  startReplay: (scope?: 'last600m' | 'full') => void;
  stopReplay: () => void;
  toggleReplayPause: () => boolean;
  setReplaySpeed: (speed: number) => void;
  seekReplayFrac: (frac: number) => void;
  setReplayScope: (scope: 'last600m' | 'full') => void;
  setReplayFocus: (focus: 'player' | 'leader') => void;
  restartReplay: () => void;
  stepReplayFrame: (delta: -1 | 1) => void;
  toggleMute: () => boolean;
  silenceCommentaryAndSfx: () => void;
  buildLast10SecReplay: () => SavedRaceReplay | null;
  skipIntro: () => void;
  skipPhoto: () => void;
}

interface RaceCanvas3DProps {
  raceConfig?: RaceConfig;
  savedReplay?: SavedRaceReplay;
  settings: GameSettings;
  controllerRef: React.MutableRefObject<RaceControllerHandle | null>;
  onHudUpdate: (snap: HudSnapshot) => void;
  onCommentary: (ev: CommentaryEvent) => void;
  onRaceFinished: (
    summary: RaceResultSummary,
    photoEntry: PhotoFinishEntry,
    victorySnapshotUrl?: string
  ) => void;
  onPauseToggle: () => void;
  tutorialHook?: (snap: HudSnapshot) => void;
}

const CAMERA_CYCLE: CameraMode[] = ['director', 'follow', 'drone', 'jockey', 'tv', 'orbit360'];
const INTRO_SECONDS = 5.2;
const CAMERA_KEY = 'horsetjk_camera';
const PHOTO_SECONDS = 5;
/** Front-runners travel proud and high, closers low and long. */
const CARRIAGE: Record<RunningStyle, number> = { front_runner: 0.07, balanced: 0.02, stalker: -0.02, closer: -0.06 };
/** The camera the player chose last time; the broadcast director otherwise. */
function readCamera(): CameraMode {
  try {
    const saved = localStorage.getItem(CAMERA_KEY);
    return saved === 'follow' || saved === 'jockey' || saved === 'drone' ? saved : 'director';
  } catch {
    return 'director';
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
  onCommentary,
  onRaceFinished,
  onPauseToggle,
  tutorialHook,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const bubbleLayerRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const introRef = useRef(false);
  const steerPointerRef = useRef<number | null>(null);
  const callbacksRef = useRef({
    onHudUpdate,
    onCommentary,
    onRaceFinished,
    onPauseToggle,
    tutorialHook,
  });
  callbacksRef.current = {
    onHudUpdate,
    onCommentary,
    onRaceFinished,
    onPauseToggle,
    tutorialHook,
  };

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Mutable input & state refs (no React re-render during loop)
  const pausedRef = useRef(false);
  const mutedRef = useRef(false);
  const replayModeRef = useRef(false);
  const replayStartIdxRef = useRef(0);
  const replayCursorRef = useRef(0);
  const replayPausedRef = useRef(false);
  const replaySpeedRef = useRef(0.85);
  const replayScopeRef = useRef<'last600m' | 'full'>('last600m');
  const replayFocusRef = useRef<'player' | 'leader'>('player');
  const replayManualCamRef = useRef(false);
  const replayManualSpeedRef = useRef(false);
  const simPhaseRef = useRef<'countdown' | 'racing' | 'cooldown' | 'finished'>('countdown');
  const pendingRhythmRef = useRef(false);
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

  // Orbit drag, pinch state & double-tap camera switch tracking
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

    let isContextLost = renderer.getContext().isContextLost();

    // -------------------- STANDALONE SAVED 10s REPLAY MODE --------------------
    if (savedReplay && savedReplay.frames.length > 0) {
      const baseHippo = HIPPODROMES.find((hp) => hp.id === savedReplay.hippodromeId) ?? HIPPODROMES[0];
      const runnerCount = savedReplay.horsesMeta.length;
      const hippo =
        runnerCount > baseHippo.laneCount
          ? {
              ...baseHippo,
              laneCount: runnerCount,
              trackWidth: baseHippo.trackWidth + (runnerCount - baseHippo.laneCount) * 2.15,
            }
          : baseHippo;
      const track = new TrackGeometryEngine(hippo, savedReplay.distanceMeters);
      const sceneBundle = buildRaceEnvironment({
        renderer,
        track,
        surface: savedReplay.surface,
        weather: savedReplay.weather,
        isSoftwareGl,
        quality: effectiveQuality,
      });

      const camera = new THREE.PerspectiveCamera(54, w / h, 0.15, 1500);
      const camDirector = new CameraDirector();
      camDirector.reducedMotion = settingsRef.current.reducedCameraMotion;
      camDirector.mode = 'orbit360';
      camDirector.orbitAzimuth = 0.68;
      camDirector.orbitElevation = 0.22;
      camDirector.orbitDistance = 5.0;
      camDirector.autoOrbitSpeed = 0.24;
      camDirector.pauseAutoOrbit = false;
      cameraDirectorRef.current = camDirector;

      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const rigMap = new Map<string, HorseRig>();
      const metaMap = new Map<
        string,
        {
          profile: (typeof HORSES)[number];
          jockey: (typeof JOCKEYS)[number];
          isPlayer: boolean;
          gateNumber: number;
        }
      >();
      void Promise.all([preloadHorseGlbModel(), sceneBundle.ready]).then(() => setLoading(false));
      for (const meta of savedReplay.horsesMeta) {
        const profile = HORSES.find((hs) => hs.id === meta.id) ?? HORSES[0];
        const jockey = JOCKEYS.find((jk) => jk.id === meta.jockeyId) ?? JOCKEYS[0];
        const rig = buildHorseRig(
          profile,
          jockey,
          meta.saddleNumber ?? meta.gateNumber + 1,
          maxAniso,
          meta.equippedGear ?? (meta.isPlayer ? meta.equippedGear : profile.defaultGear),
          { isPlayer: meta.isPlayer, showNameplate: true }
        );
        sceneBundle.scene.add(rig.root);
        rigMap.set(meta.id, rig);
        metaMap.set(meta.id, { profile, jockey, isPlayer: meta.isPlayer, gateNumber: meta.gateNumber });
      }

      const firstPlayerSnap =
        savedReplay.frames[0].horses.find((hs) => hs.id === savedReplay.playerHorseId) ??
        savedReplay.frames[0].horses[0];
      if (firstPlayerSnap) {
        camDirector.reset(
          new THREE.Vector3(firstPlayerSnap.worldX, firstPlayerSnap.worldY, firstPlayerSnap.worldZ),
          firstPlayerSnap.headingRad
        );
      }

      const minimapOutline = track.getMinimapOutline(88);
      const isWet = savedReplay.weather === 'light_rain' || savedReplay.weather === 'heavy_rain';
      replayModeRef.current = true;
      replayScopeRef.current = 'full';
      replayStartIdxRef.current = 0;
      replayCursorRef.current = 0;
      replayPausedRef.current = false;
      replaySpeedRef.current = 1.0;
      replayFocusRef.current = 'player';
      pausedRef.current = false;

      controllerRef.current = {
        setCameraMode: (m) => {
          camDirector.mode = m;
          if (m !== 'orbit360') camDirector.autoOrbitSpeed = 0;
        },
        cycleCamera: () => {
          const idx = CAMERA_CYCLE.indexOf(camDirector.mode);
          camDirector.mode = CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length];
          if (camDirector.mode !== 'orbit360') camDirector.autoOrbitSpeed = 0;
        },
        setJoystickSteer: () => {},
        triggerRhythm: () => {},
        triggerRein: () => {},
        triggerStartGate: () => {},
        triggerSprint: () => {},
        setEasePace: () => {},
        setPush: () => {},
        setLookYaw: () => {},
        setPaused: (p) => {
          pausedRef.current = p;
        },
        skipPostFinishCooldown: () => {},
        startReplay: () => {},
        stopReplay: () => {
          replayModeRef.current = false;
          camDirector.autoOrbitSpeed = 0;
        },
        toggleReplayPause: () => {
          replayPausedRef.current = !replayPausedRef.current;
          return replayPausedRef.current;
        },
        setReplaySpeed: (speed) => {
          replaySpeedRef.current = Math.max(0.2, Math.min(1.5, speed));
        },
        seekReplayFrac: (frac) => {
          const clamped = Math.max(0, Math.min(0.999, frac));
          replayCursorRef.current = clamped * Math.max(1, savedReplay.frames.length - 1);
        },
        setReplayScope: () => {},
        setReplayFocus: (focus) => {
          replayFocusRef.current = focus;
        },
        restartReplay: () => {
          replayCursorRef.current = 0;
          replayPausedRef.current = false;
          camDirector.pauseAutoOrbit = false;
          camDirector.autoOrbitSpeed = 0.24;
        },
        stepReplayFrame: (delta) => {
          replayPausedRef.current = true;
          const total = Math.max(1, savedReplay.frames.length);
          const next = Math.floor(replayCursorRef.current) + delta;
          replayCursorRef.current = Math.max(0, Math.min(total - 1, next));
        },
        toggleMute: () => {
          mutedRef.current = !mutedRef.current;
          return mutedRef.current;
        },
        silenceCommentaryAndSfx: () => {},
        buildLast10SecReplay: () => savedReplay,
        skipIntro: () => {},
        skipPhoto: () => {},
      };

      let frameId = 0;
      let disposed = false;
      let lastTime = performance.now();
      let elapsedTotal = 0;
      let lastHudEmit = 0;

      const onSavedContextLost = (e: Event) => {
        e.preventDefault();
        isContextLost = true;
        cancelAnimationFrame(frameId);
      };
      const onSavedContextRestored = () => {
        isContextLost = false;
        if (!disposed) {
          lastTime = performance.now();
          frameId = requestAnimationFrame(tickSaved);
        }
      };
      renderer.domElement.addEventListener('webglcontextlost', onSavedContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onSavedContextRestored);

      const tickSaved = () => {
        if (disposed || isContextLost) return;
        if (renderer.getContext().isContextLost()) {
          isContextLost = true;
          return;
        }
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        camDirector.reducedMotion = settingsRef.current.reducedCameraMotion;

        if (!pausedRef.current) {
          elapsedTotal += dt;
          const totalFrames = savedReplay.frames.length;
          const speedScale = replayPausedRef.current ? 0 : replaySpeedRef.current;
          if (!replayPausedRef.current) {
            // Saved replays are stored at compact 30 Hz
            replayCursorRef.current += dt * 30 * speedScale;
            if (replayCursorRef.current >= totalFrames) {
              replayCursorRef.current = 0;
            }
          }
          const frameIdx = Math.min(totalFrames - 1, Math.max(0, Math.floor(replayCursorRef.current)));
          const frame = savedReplay.frames[frameIdx];

          const isReplayJockey = camDirector.mode === 'jockey';
          const wantSavedNear = isReplayJockey ? 0.08 : 0.14;
          if (Math.abs(camera.near - wantSavedNear) > 0.01) {
            camera.near = wantSavedNear;
            camera.updateProjectionMatrix();
          }
          const proxyHorses: HorseSimState[] = [];
          for (let i = 0; i < frame.horses.length; i++) {
            const hs = frame.horses[i];
            const rig = rigMap.get(hs.id);
            const meta = metaMap.get(hs.id);
            if (!rig || !meta) continue;
            let duelStretch = 0;
            if (hs.speedKmh > 42) {
              for (let j = 0; j < frame.horses.length; j++) {
                if (i === j) continue;
                const other = frame.horses[j];
                const dSq =
                  (hs.worldX - other.worldX) * (hs.worldX - other.worldX) +
                  (hs.worldZ - other.worldZ) * (hs.worldZ - other.worldZ);
                if (dSq < 9.0) {
                  const prox = Math.max(0, 1 - Math.sqrt(dSq) / 3.0);
                  if (prox > duelStretch) duelStretch = prox;
                }
              }
              if (frame.leaderRemainingMeters < 450) duelStretch = Math.min(1, duelStretch * 1.25);
            }
            rig.root.position.set(hs.worldX, hs.worldY, hs.worldZ);
            rig.root.rotation.y = -hs.headingRad;
            updateHorseRigAnimation(rig, {
              animState: hs.animState,
              stridePhase: hs.stridePhase,
              speedKmh: hs.speedKmh,
              curvature: hs.curvature,
              jockeyLean: hs.jockeyLean,
              jockeyLookYaw: 0,
              jockeyCelebrate: hs.rank === 1 && frame.leaderRemainingMeters <= 1 ? 0.9 : 0,
              isWet,
              legLength: meta.profile.morphology.legLength,
              elapsedSec: elapsedTotal,
              stamina: hs.stamina,
              isCheckingRein: hs.isCheckingRein,
              accelerationMs2: hs.accelerationMs2,
              wetnessLevel: isWet ? 0.85 : 0,
              bodyLength: meta.profile.morphology.bodyLength,
              sprintRemaining: hs.isSprinting ? 1.15 : 0,
              whipSide: hs.whipSide ?? 'right',
              whipTriggerCount: hs.whipTriggerCount ?? 0,
              headToHeadStretch: duelStretch,
              carriage: CARRIAGE[meta.profile.style],
            });
            proxyHorses.push({
              id: hs.id,
              index: meta.gateNumber,
              isPlayer: meta.isPlayer,
              profile: meta.profile,
              jockey: meta.jockey,
              effectiveStats: meta.profile.stats,
              gateNumber: meta.gateNumber,
              distance: undefined as unknown as number,
              lane: undefined as unknown as number,
              targetLane: 0,
              lateralVelocity: 0,
              worldX: hs.worldX,
              worldY: hs.worldY,
              worldZ: hs.worldZ,
              headingRad: hs.headingRad,
              curvature: hs.curvature,
              speedMs: hs.speedKmh / 3.6,
              speedKmh: hs.speedKmh,
              targetSpeedKmh: hs.speedKmh,
              accelerationMs2: hs.accelerationMs2,
              maxSpeedReachedKmh: hs.speedKmh,
              stamina: hs.stamina,
              harmony: 80,
              harmonySum: 80,
              harmonySamples: 1,
              pace: createPace(),
              onRail: false,
              rhythm: {
                progress: 0,
                lastQuality: 'none',
                lastTriggerTime: 0,
                bonusRemaining: 0,
                bonusStrength: 0,
                streak: 0,
                totalAttempts: 0,
                perfectCount: 0,
                goodCount: 0,
              },
              sprint: {
                charges: 0,
                maxCharges: 5,
                regenTimer: 0,
                activeBoostRemaining: hs.isSprinting ? 0.5 : 0,
                chainCount: 0,
                totalUsed: 0,
                specialFinalAvailable: false,
                specialFinalActive: false,
                specialFinalUsed: false,
              },
              rank: hs.rank,
              finished: frame.leaderRemainingMeters <= 0.5,
              finishTimeSec: null,
              noseCrossTimeSec: null,
              contactCount: 0,
              contactPenaltyTimer: 0,
              draftingActive: false,
              blockedAhead: false,
              animState: hs.animState,
              stridePhase: hs.stridePhase,
              jockeyLean: hs.jockeyLean,
              jockeyLookYaw: 0,
              jockeyCelebrate: hs.rank === 1 && frame.leaderRemainingMeters <= 1 ? 0.9 : 0,
              isCheckingRein: hs.isCheckingRein,
              lastFootStepQuarter: 0,
              aiPlan: {
                archetype: 'stalker',
                nextDecisionTime: 0,
                preferredLane: 1,
                targetPaceOffset: 0,
                aggression: 0.5,
                skillLevel: 0.5,
              },
            });
          }

          const sortedProxies = [...proxyHorses].sort((a, b) => a.rank - b.rank);
          const leaderProxy = sortedProxies[0] ?? proxyHorses[0];
          const runnerUpProxy = sortedProxies[1] ?? leaderProxy;
          const playerProxy =
            proxyHorses.find((x) => x.isPlayer) ??
            proxyHorses.find((x) => x.id === savedReplay.playerHorseId) ??
            leaderProxy;
          const focusProxy = replayFocusRef.current === 'leader' ? leaderProxy : playerProxy;
          const hideHeadId = camDirector.mode === 'jockey' && focusProxy ? focusProxy.id : null;
          rigMap.forEach((rig, id) => {
            rig.jockeyHead.visible = id !== hideHeadId;
          });

          if (focusProxy) {
            _focusVec.set(focusProxy.worldX, focusProxy.worldY, focusProxy.worldZ);
            sceneBundle.updateWeatherAndEffects(
              dt * (replayPausedRef.current ? 0.15 : speedScale),
              proxyHorses,
              _focusVec,
              true,
              undefined,
              true
            );
            camDirector.update({
              camera,
              dt,
              player: focusProxy,
              leader: leaderProxy,
              runnerUp: runnerUpProxy,
              track,
              finishLinePos: sceneBundle.finishLinePos,
              finishLineHeading: sceneBundle.finishLineHeading,
              raceDistance: savedReplay.distanceMeters,
              isReplay: true,
            });
          }

          if (disposed || isContextLost || renderer.getContext().isContextLost()) {
            isContextLost = true;
            return;
          }
          rigMap.forEach((rig) => rig.updateLod?.(camera));
          renderer.render(sceneBundle.scene, camera);

          if (now - lastHudEmit > 45 && playerProxy) {
            lastHudEmit = now;
            callbacksRef.current.onHudUpdate({
              intro: false,
              cinematic: null,
              overtakeStreak: 0,
              lane: 0,
              laneCount: hippo.laneCount,
              phase: 'replay',
              countdownSec: 0,
              cooldownRemainingSec: 0,
              raceTimeSec: frame.raceTimeSec,
              rank: playerProxy.rank,
              totalRunners: proxyHorses.length,
              speedKmh: Math.round(playerProxy.speedKmh * 10) / 10,
              remainingMeters: Math.round(frame.leaderRemainingMeters),
              distanceMeters: savedReplay.distanceMeters,
              gapToLeaderSec: 0,
              stamina: Math.round(playerProxy.stamina),
              harmony: 80,
              rhythmProgress: 0,
              rhythmLastQuality: 'none',
              rhythmStreak: 0,
              rhythmAttempts: 0,
              sprintCharges: 0,
              sprintMaxCharges: 5,
              sprintRegenFrac: 0,
              isSprinting: playerProxy.sprint.activeBoostRemaining > 0,
              whipSide: 'right',
              sameSideWhipWarn: false,
              tiredDriftDir: 0,
              specialFinalAvailable: false,
              draftingActive: false,
              blockedAhead: false,
              curvature: playerProxy.curvature,
              laneAdvice: null,
              cameraMode: camDirector.mode,
              minimapOutline,
              runners: proxyHorses.map((p) => ({
                id: p.id,
                name: p.profile.name,
                rank: p.rank,
                x: p.worldX,
                z: p.worldZ,
                isPlayer: p.isPlayer,
                silkColor: p.jockey.silkPrimary,
                number: p.saddleNumber ?? p.gateNumber + 1,
                progress: 0,
              })),
              replayProgressFrac: Math.max(0, Math.min(1, replayCursorRef.current / Math.max(1, totalFrames - 1))),
              isSlowMoReplay: replaySpeedRef.current <= 0.45,
              replayPaused: replayPausedRef.current,
              replaySpeed: replaySpeedRef.current,
              replayScope: 'full',
              replayFocus: replayFocusRef.current,
              weatherEventType: null,
              weatherEventLabel: null,
              voiceError: null,
              startGate: {
                cursor: 0,
                locked: true,
                quality: 'none',
                lockedCursor: 0,
                feedbackTimer: 0,
              },
              postFinishReady: true,
              contactSide: null,
              contactFlash: 0,
              isSavedReplay: true,
            });
          }
        } else {
          if (disposed || isContextLost || renderer.getContext().isContextLost()) {
            isContextLost = true;
            return;
          }
          renderer.render(sceneBundle.scene, camera);
        }

        frameId = requestAnimationFrame(tickSaved);
      };

      tickSaved();

      const onResizeSaved = () => {
        if (!container) return;
        const nw = container.clientWidth || window.innerWidth;
        const nh = container.clientHeight || window.innerHeight;
        isLandscapeRef.current = nw > nh;
        camera.aspect = nw / Math.max(1, nh);
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      };
      window.addEventListener('resize', onResizeSaved);
      window.addEventListener('orientationchange', onResizeSaved);

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        renderer.domElement.removeEventListener('webglcontextlost', onSavedContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onSavedContextRestored);
        window.removeEventListener('resize', onResizeSaved);
        window.removeEventListener('orientationchange', onResizeSaved);
        rigMap.forEach((r) => r.dispose());
        sceneBundle.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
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
    simPhaseRef.current = sim.phase;
    const sceneBundle = buildRaceEnvironment({
      renderer,
      track: sim.track,
      surface: raceConfig.surface,
      weather: raceConfig.weather,
      isSoftwareGl,
      quality: effectiveQuality,
    });

    const camera = new THREE.PerspectiveCamera(54, w / h, 0.15, 1500);
    const camDirector = new CameraDirector();
    camDirector.reducedMotion = settingsRef.current.reducedCameraMotion;
    camDirector.mode = readCamera();
    cameraDirectorRef.current = camDirector;

    const audio = new SpatialAudioEngine();
    audioEngineRef.current = audio;

    let latestVoiceError: string | null = null;
    const raceController = new RaceController({
      sim,
      audio,
      settings: settingsRef.current,
      onCommentary: (ev) => callbacksRef.current.onCommentary(ev),
      onVoiceError: (msg) => {
        latestVoiceError = msg;
      },
    });
    raceController.syncSettings(settingsRef.current, mutedRef.current);

    // Build 3D Horse & Jockey Rigs + cache shadow-casting meshes for LOD culling
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const rigMap = new Map<string, HorseRig>();
    const rigShadowMeshesMap = new Map<string, THREE.Mesh[]>();
    const rigShadowEnabledMap = new Map<string, boolean>();
    let assetsReady = false;
    void Promise.all([preloadHorseGlbModel(), sceneBundle.ready]).then(() => {
      if (disposed) return;
      assetsReady = true;
      setLoading(false);
      lastTime = performance.now();
    });
    sceneBundle.setTitle(raceConfig.raceName);
    for (const hSim of sim.horses) {
      const rig = buildHorseRig(
        hSim.profile,
        hSim.jockey,
        hSim.saddleNumber ?? hSim.gateNumber + 1,
        maxAniso,
        hSim.equippedGear ?? (hSim.isPlayer ? raceConfig.playerEquippedGear : hSim.profile.defaultGear),
        { isPlayer: hSim.isPlayer, showNameplate: true }
      );
      rig.root.position.set(hSim.worldX, hSim.worldY, hSim.worldZ);
      rig.root.rotation.y = -hSim.headingRad;
      const castMeshes: THREE.Mesh[] = [];
      rig.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.castShadow) {
          castMeshes.push(obj as THREE.Mesh);
        }
      });
      rigShadowMeshesMap.set(hSim.id, castMeshes);
      rigShadowEnabledMap.set(hSim.id, true);
      sceneBundle.scene.add(rig.root);
      rigMap.set(hSim.id, rig);
    }

    const playerInit = sim.getPlayerHorse();
    camDirector.reset(
      new THREE.Vector3(playerInit.worldX, playerInit.worldY, playerInit.worldZ),
      playerInit.headingRad
    );

    const minimapOutline = sim.track.getMinimapOutline(88);
    const isWet = raceConfig.weather === 'light_rain' || raceConfig.weather === 'heavy_rain';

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
      const reinCode = kb?.rein ?? 'KeyE';
      const sprintCode = kb?.sprint ?? 'ShiftLeft';
      const camCode = kb?.camera ?? 'KeyC';
      const easeCode = kb?.ease ?? 'KeyS';

      if (!e.repeat) {
        if (e.code === rhythmCode || e.code === 'Space' || e.code === 'KeyR') {
          e.preventDefault();
          pendingRhythmRef.current = true;
        }
        if (e.code === reinCode || e.code === 'KeyF' || e.code === easeCode || e.code === 'ArrowDown') {
          pendingReinRef.current = true;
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

    const computeReplayStartIndex = (scope: 'last600m' | 'full') => {
      const frames = sim.replayFrames;
      if (frames.length === 0 || scope === 'full') return 0;
      const idx600 = frames.findIndex((f) => f.leaderRemainingMeters <= 605);
      if (idx600 >= 0) return idx600;
      return Math.max(0, frames.length - 2600);
    };

    // Expose controller handle to HUD
    controllerRef.current = {
      setCameraMode: (m) => {
        audio.ensureStarted();
        camDirector.mode = m;
        if (!replayModeRef.current) {
          try {
            localStorage.setItem(CAMERA_KEY, m);
          } catch {
            /* private browsing */
          }
        }
        if (replayModeRef.current) {
          replayManualCamRef.current = true;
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
        if (replayModeRef.current) {
          replayManualCamRef.current = true;
        }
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
      startReplay: (scope = 'last600m') => {
        if (sim.replayFrames.length > 0) {
          replayScopeRef.current = scope;
          replayStartIdxRef.current = computeReplayStartIndex(scope);
          replayCursorRef.current = replayStartIdxRef.current;
          replayModeRef.current = true;
          replayPausedRef.current = false;
          replayManualCamRef.current = false;
          replayManualSpeedRef.current = false;
          replaySpeedRef.current = scope === 'last600m' ? 0.85 : 0.90;
          replayFocusRef.current = 'leader';
          pausedRef.current = false;
          camDirector.mode = 'drone';
          camDirector.orbitAzimuth = 0.68;
          camDirector.orbitElevation = 0.19;
          camDirector.orbitDistance = 4.2;
          camDirector.autoOrbitSpeed = 0.28;
          camDirector.pauseAutoOrbit = false;
        }
      },
      stopReplay: () => {
        replayModeRef.current = false;
        replayManualCamRef.current = false;
        replayManualSpeedRef.current = false;
        camDirector.autoOrbitSpeed = 0;
        camDirector.pauseAutoOrbit = false;
      },
      toggleReplayPause: () => {
        replayPausedRef.current = !replayPausedRef.current;
        return replayPausedRef.current;
      },
      setReplaySpeed: (speed) => {
        replayManualSpeedRef.current = true;
        replaySpeedRef.current = Math.max(0.2, Math.min(1.5, speed));
      },
      seekReplayFrac: (frac) => {
        const clamped = Math.max(0, Math.min(0.999, frac));
        const startIdx = replayStartIdxRef.current;
        const span = Math.max(1, sim.replayFrames.length - startIdx);
        replayCursorRef.current = startIdx + clamped * span;
      },
      setReplayScope: (scope) => {
        replayScopeRef.current = scope;
        replayStartIdxRef.current = computeReplayStartIndex(scope);
        replayCursorRef.current = replayStartIdxRef.current;
        replayManualCamRef.current = false;
        replayManualSpeedRef.current = false;
        replaySpeedRef.current = scope === 'last600m' ? 0.85 : 0.90;
      },
      setReplayFocus: (focus) => {
        replayFocusRef.current = focus;
      },
      restartReplay: () => {
        replayCursorRef.current = replayStartIdxRef.current;
        replayPausedRef.current = false;
        replayManualCamRef.current = false;
        replayManualSpeedRef.current = false;
        camDirector.pauseAutoOrbit = false;
        camDirector.autoOrbitSpeed = 0.28;
      },
      stepReplayFrame: (delta) => {
        if (sim.replayFrames.length === 0) return;
        replayPausedRef.current = true;
        const startIdx = Math.min(sim.replayFrames.length - 1, Math.max(0, replayStartIdxRef.current));
        const next = Math.floor(replayCursorRef.current) + delta;
        replayCursorRef.current = Math.max(startIdx, Math.min(sim.replayFrames.length - 1, next));
      },
      toggleMute: () => {
        mutedRef.current = !mutedRef.current;
        audio.setVolumes(settingsRef.current.masterVolume, settingsRef.current.crowdVolume, mutedRef.current);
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
        camDirector.endShot();
      },
      skipPhoto: () => {
        photoUntil = 0;
      },
    };

    let frameId = 0;
    let frameTick = 0;
    let frameTimeEmaMs = 16.6;
    let currentDprScale = renderer.getPixelRatio();
    let disposed = false;
    let lastTime = performance.now();
    let accumulator = 0;
    let elapsedTotal = 0;
    let lastHudEmit = 0;
    let resultDispatched = false;
    let timeScale = 1;
    let duelCount = 0;
    let duelTitle = '';
    let overtakeStreak = 0;
    let wireShotPlayed = false;
    let breakShotPlayed = false;
    let homeShotPlayed = false;
    let holdWireUntil = 0;
    let wireFlashSeq = 0;
    let playerHomeAt = 0;
    let photo: PhotoReveal | null = null;
    let photoShown = false;
    let photoUntil = 0;
    let signature: HudSnapshot['signature'] = null;
    let signatureUntil = 0;
    let introRemaining = settingsRef.current.reducedCameraMotion ? 0 : INTRO_SECONDS;
    let introShot = 0;
    const banter = new BanterDirector(raceConfig.weather);
    const bubbles = bubbleLayerRef.current ? new BanterBubbles(bubbleLayerRef.current) : null;
    banter.onLine = (line) => {
      const speaker = sim.horses.find((h) => h.id === line.speakerId);
      if (!speaker) return;
      bubbles?.show(line, speaker.jockey.silkPrimary);
      const character = ((speaker.index * 37) % 11) / 10;
      audio.playBanterVoice(line.voice, character, line.text);
    };
    const gateFocus = sim.track.sampleHorsePosition(0, (sim.track.config.laneCount - 1) / 2);
    const announceSignature = (h: HorseSimState, player: HorseSimState) => {
      if (!h.isPlayer && (Math.abs(h.distance - player.distance) > 9 || elapsedTotal < signatureUntil)) return;
      const move = signatureOf(h.profile);
      signature = { seq: (signature?.seq ?? 0) + 1, name: move.name, horse: h.profile.name, byPlayer: h.isPlayer };
      signatureUntil = elapsedTotal + 2.4;
      if (settingsRef.current.banterEnabled) banter.signature(h, move.shout);
      if (h.isPlayer) {
        audio.playSprintWhoosh();
        audio.playHorseSnort(1);
      }
    };
    /** Official picture with the margins, once the player is home and the race was theirs to win. */
    const updatePhoto = (player: HorseSimState) => {
      if (photo) {
        if (elapsedTotal > photoUntil) photo = null;
        return;
      }
      if (photoShown || !player.finished || player.rank > 4 || !winnerWireSnapshotUrl) return;
      if (playerHomeAt === 0) playerHomeAt = elapsedTotal;
      const home = sim.horses.filter((h) => h.finished).sort((a, b) => a.rank - b.rank);
      const waited = elapsedTotal - playerHomeAt;
      if (waited < 1 || (home.length < 3 && waited < 1.9)) return;
      photoShown = true;
      camDirector.endShot();
      photoUntil = elapsedTotal + PHOTO_SECONDS;
      const first = home[0].finishTimeSec ?? 0;
      photo = {
        url: winnerWireSnapshotUrl,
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
      const pass = racing ? banter.detectOvertake(player, sim.horses, sim.raceTimeSec) : null;
      if (pass) overtakeStreak = pass.byPlayer ? overtakeStreak + 1 : 0;
      // Level with a rival: the two get a close-up and a word each, except when the finish needs both hands.
      const level = racing && sim.raceTimeSec > 6 ? banter.alongside(player, sim.horses, wallDt) : null;
      const rival = pass ? (pass.byPlayer ? pass.passed : pass.passer) : level;
      if (rival && cfg.banterEnabled && remaining > 230 && !camDirector.activeShot) {
        const seconds = banter.duel(player, rival, pass ? pass.byPlayer : player.distance >= rival.distance);
        if (seconds > 0) {
          bubbles?.clear();
          duelTitle = pass?.byPlayer ? (player.rank === 1 ? 'Liderliği aldın!' : `${player.rank}. sıraya yükseldin!`) : 'Omuz omuza!';
        }
        if (seconds > 0 && cfg.cinematicOvertakes && !cfg.reducedCameraMotion && camDirector.mode !== 'orbit360') {
          camDirector.playShot({ kind: 'overtake', subject: player, rival, variant: duelCount++, speaker: () => banter.speaker }, seconds + 0.2);
          audio.playSprintWhoosh();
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
      if (!wireShotPlayed && sim.phase === 'racing' && remaining < 24 && player.rank <= 4 && !cfg.reducedCameraMotion) {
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
    let postFinishCamStarted = false;
    let postFinishOrbitSwitched = false;
    let prevGpRhythm = false;
    let prevGpSprint = false;
    let prevGpRein = false;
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
        input.steer = Math.max(-1, Math.min(1, rescaled));
      }
      const aPressed = Boolean(gp.buttons[0]?.pressed);
      const bPressed = Boolean(gp.buttons[1]?.pressed || gp.buttons[7]?.pressed);
      const xPressed = Boolean(gp.buttons[2]?.pressed || gp.buttons[3]?.pressed);
      const l2Held = Boolean(gp.buttons[6]?.pressed);
      if (aPressed && !prevGpRhythm) pendingRhythmRef.current = true;
      if (bPressed && !prevGpSprint) pendingSprintRef.current = true;
      if (xPressed && !prevGpRein) pendingReinRef.current = true;
      if (xPressed || l2Held) input.easePaceHeld = true;
      prevGpRhythm = aPressed;
      prevGpSprint = bPressed;
      prevGpRein = xPressed;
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

    const tick = () => {
      if (disposed || isContextLost) return;
      if (renderer.getContext().isContextLost()) {
        isContextLost = true;
        return;
      }
      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(isSoftwareGl ? 0.25 : 0.05, Math.max(0.001, rawDt));

      raceController.syncSettings(settingsRef.current, mutedRef.current);
      camDirector.reducedMotion = settingsRef.current.reducedCameraMotion;

      if (!assetsReady) {
        frameId = requestAnimationFrame(tick);
        return;
      }

      if (!pausedRef.current) {
        elapsedTotal += dt;

        if (replayModeRef.current && sim.replayFrames.length > 0) {
          // Cinematic Last-600m / Full finish replay with multi-angle director & auto finish slow-mo
          const totalFrames = sim.replayFrames.length;
          const startIdx = Math.min(totalFrames - 1, Math.max(0, replayStartIdxRef.current));
          const preIdx = Math.min(totalFrames - 1, Math.max(startIdx, Math.floor(replayCursorRef.current)));
          const preFrame = sim.replayFrames[preIdx];
          const remMeters = preFrame ? preFrame.leaderRemainingMeters : 0;

          if (!replayManualSpeedRef.current && replayScopeRef.current === 'last600m') {
            replaySpeedRef.current =
              remMeters <= 22 && remMeters > 0.25 ? 0.42 : remMeters <= 95 ? 0.72 : 0.92;
          }
          const speedScale = replayPausedRef.current ? 0 : replaySpeedRef.current;

          if (!replayPausedRef.current) {
            replayCursorRef.current += dt * 60 * speedScale;
            if (replayCursorRef.current >= totalFrames) {
              replayCursorRef.current = startIdx; // loop smoothly back to start of selected range
            }
          }

          const frameIdx = Math.min(
            totalFrames - 1,
            Math.max(startIdx, Math.floor(replayCursorRef.current))
          );
          const frame = sim.replayFrames[frameIdx];

          // Automatic multi-angle cinematic broadcast director unless manually overridden
          if (!replayManualCamRef.current && replayScopeRef.current === 'last600m') {
            const rem = frame.leaderRemainingMeters;
            if (rem > 380) {
              camDirector.mode = 'drone';
              camDirector.autoOrbitSpeed = 0;
            } else if (rem > 145) {
              camDirector.mode = 'tv';
              camDirector.autoOrbitSpeed = 0;
            } else if (rem > 26) {
              camDirector.mode = 'follow';
              camDirector.autoOrbitSpeed = 0;
            } else {
              if (camDirector.mode !== 'orbit360') {
                camDirector.orbitAzimuth = 0.72;
                camDirector.orbitElevation = 0.16;
                camDirector.orbitDistance = 4.15;
                camDirector.pauseAutoOrbit = false;
              }
              camDirector.mode = 'orbit360';
              camDirector.autoOrbitSpeed = rem <= 0.5 ? 0.34 : 0.22;
            }
          }
          const isFinishReplayJockey = camDirector.mode === 'jockey';
          const wantReplayNear = isFinishReplayJockey ? 0.08 : 0.14;
          if (Math.abs(camera.near - wantReplayNear) > 0.01) {
            camera.near = wantReplayNear;
            camera.updateProjectionMatrix();
          }
          for (let i = 0; i < frame.horses.length; i++) {
            const hs = frame.horses[i];
            const rig = rigMap.get(hs.id);
            const simH = sim.horses.find((x) => x.id === hs.id);
            if (!rig || !simH) continue;
            if (rigShadowEnabledMap.get(hs.id) === false) {
              const meshes = rigShadowMeshesMap.get(hs.id);
              if (meshes) {
                for (let m = 0; m < meshes.length; m++) meshes[m].castShadow = true;
              }
              rigShadowEnabledMap.set(hs.id, true);
            }
            let duelStretch = 0;
            if (hs.speedKmh > 42) {
              for (let j = 0; j < frame.horses.length; j++) {
                if (i === j) continue;
                const other = frame.horses[j];
                const dSq =
                  (hs.worldX - other.worldX) * (hs.worldX - other.worldX) +
                  (hs.worldZ - other.worldZ) * (hs.worldZ - other.worldZ);
                if (dSq < 9.0) {
                  const prox = Math.max(0, 1 - Math.sqrt(dSq) / 3.0);
                  if (prox > duelStretch) duelStretch = prox;
                }
              }
              if (frame.leaderRemainingMeters < 450) duelStretch = Math.min(1, duelStretch * 1.25);
            }
            const rutDepth = sceneBundle.sampleTrackWearDepth(simH.distance, simH.lane);
            rig.root.position.set(hs.worldX, hs.worldY - Math.min(0.085, rutDepth * 0.72), hs.worldZ);
            rig.root.rotation.y = -hs.headingRad;
            updateHorseRigAnimation(rig, {
              animState: hs.animState,
              stridePhase: hs.stridePhase,
              speedKmh: hs.speedKmh,
              curvature: hs.curvature,
              jockeyLean: hs.jockeyLean,
              jockeyLookYaw: 0,
              jockeyCelebrate: hs.rank === 1 && frame.leaderRemainingMeters <= 1 ? 0.9 : 0,
              isWet,
              legLength: simH.profile.morphology.legLength,
              elapsedSec: elapsedTotal,
              stamina: hs.stamina,
              isCheckingRein: hs.isCheckingRein,
              accelerationMs2: hs.accelerationMs2,
              wetnessLevel: sim.dynamicWeather.trackWetness,
              bodyLength: simH.profile.morphology.bodyLength,
              sprintRemaining: hs.isSprinting ? 1.15 : 0,
              whipSide: hs.whipSide ?? 'right',
              whipTriggerCount: hs.whipTriggerCount ?? 0,
              headToHeadStretch: duelStretch,
            });
          }

          const playerSnap = frame.horses.find((x) => x.id === sim.getPlayerHorse().id) ?? frame.horses[0];
          const sortedFrame = [...frame.horses].sort((a, b) => a.rank - b.rank);
          const leaderSnap = sortedFrame[0] ?? frame.horses[0];
          const runnerUpSnap = sortedFrame[1] ?? leaderSnap;
          const focusSnap = replayFocusRef.current === 'leader' ? leaderSnap : playerSnap;
          const hideReplayHeadId = camDirector.mode === 'jockey' ? focusSnap.id : null;
          rigMap.forEach((rig, id) => {
            rig.jockeyHead.visible = id !== hideReplayHeadId;
          });
          const pProxy = { ...sim.getPlayerHorse(), ...focusSnap };
          const lProxy = { ...sim.getLeader(), ...leaderSnap };
          const rProxy = { ...sim.getRunnerUp(), ...runnerUpSnap };
          _focusVec.set(focusSnap.worldX, focusSnap.worldY, focusSnap.worldZ);

          sceneBundle.updateWeatherAndEffects(
            dt * (replayPausedRef.current ? 0.15 : speedScale),
            sim.horses,
            _focusVec,
            true,
            sim.dynamicWeather,
            true
          );
          camDirector.update({
            camera,
            dt,
            player: pProxy,
            leader: lProxy,
            runnerUp: rProxy,
            track: sim.track,
            finishLinePos: sceneBundle.finishLinePos,
            finishLineHeading: sceneBundle.finishLineHeading,
            raceDistance: raceConfig.distanceMeters,
            isReplay: true,
          });
        } else {
          // Live Race Fixed-Timestep Simulation
          introRef.current = introRemaining > 0;
          if (introRemaining > 0) {
            introRemaining -= dt;
            const wantShot = introRemaining > INTRO_SECONDS * 0.52 ? 1 : 2;
            if (wantShot !== introShot && introRemaining > 0) {
              introShot = wantShot;
              if (wantShot === 1) {
                camDirector.playShot(
                  { kind: 'grandstand', focus: sceneBundle.finishLinePos, headingRad: sceneBundle.finishLineHeading },
                  INTRO_SECONDS
                );
              } else {
                camDirector.playShot(
                  {
                    kind: 'gates',
                    focus: new THREE.Vector3(gateFocus.x, gateFocus.y, gateFocus.z),
                    headingRad: gateFocus.headingRad,
                    span: sim.track.config.trackWidth,
                  },
                  INTRO_SECONDS
                );
                if (settingsRef.current.banterEnabled) banter.gateChat(sim.getPlayerHorse());
              }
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
            steer = Math.max(-1, Math.min(1, steer));

            let lookYaw = lookYawTouchRef.current;
            if (keys.has('KeyQ')) lookYaw = -1;
            if (keys.has('KeyE')) lookYaw = 1;

            const input: PlayerInputState = {
              steer,
              rhythmJustPressed: pendingRhythmRef.current,
              reinJustPressed: pendingReinRef.current,
              sprintJustPressed: pendingSprintRef.current,
              sprintSide: pendingSprintSideRef.current,
              pushHeld: pushTouchRef.current || keys.has('Space') || keys.has(kb?.rhythm ?? 'Space'),
              easePaceHeld:
                easePaceTouchRef.current ||
                keys.has(easeCode) ||
                keys.has('KeyS') ||
                keys.has('ArrowDown') ||
                keys.has('KeyF'),
              lookYaw,
            };
            readGamepad(input);
            pendingRhythmRef.current = false;
            pendingReinRef.current = false;
            pendingSprintRef.current = false;
            pendingSprintSideRef.current = undefined;

            raceController.stepFixed(
              FIXED_DT,
              input,
              camDirector,
              settingsRef.current.vibrationEnabled
            );
            for (const ev of sim.events.signatureEvents) announceSignature(ev.horse, sim.getPlayerHorse());

            if (!prevGateLocked && sim.startGate.locked && sim.phase === 'countdown') {
              prevGateLocked = true;
              const q = sim.startGate.quality;
              if (q === 'perfect' || q === 'good' || q === 'early') {
                audio.playRhythmCue(q);
              }
            }
          }

          // Update 3D Rigs with distance-based LOD (shadow culling > 46m, far-pack animation throttle > 78m)
          frameTick++;
          const camX = camera.position.x;
          const camZ = camera.position.z;
          const isCooldownOrGate = sim.phase === 'cooldown' || sim.phase === 'countdown';
          const isJockeyPov = camDirector.mode === 'jockey';
          const wantNear = isJockeyPov ? 0.08 : 0.14;
          if (Math.abs(camera.near - wantNear) > 0.01) {
            camera.near = wantNear;
            camera.updateProjectionMatrix();
          }
          for (let i = 0; i < sim.horses.length; i++) {
            const hSim = sim.horses[i];
            const rig = rigMap.get(hSim.id);
            if (!rig) continue;
            rig.jockeyHead.visible = !(isJockeyPov && hSim.isPlayer);
            const rutDepth = isCooldownOrGate
              ? 0
              : sceneBundle.sampleTrackWearDepth(hSim.distance, hSim.lane);
            rig.root.position.set(
              hSim.worldX,
              hSim.worldY - Math.min(0.085, rutDepth * 0.72),
              hSim.worldZ
            );
            rig.root.rotation.y = -hSim.headingRad;

            const dx = hSim.worldX - camX;
            const dz = hSim.worldZ - camZ;
            const distSq = dx * dx + dz * dz;
            // Nobody gallops through the lens.
            rig.root.visible = hSim.isPlayer || distSq > 5.8;
            const wantShadow = isCooldownOrGate || hSim.isPlayer || distSq <= 46 * 46;
            if (rigShadowEnabledMap.get(hSim.id) !== wantShadow) {
              const meshes = rigShadowMeshesMap.get(hSim.id);
              if (meshes) {
                for (let m = 0; m < meshes.length; m++) meshes[m].castShadow = wantShadow;
              }
              rigShadowEnabledMap.set(hSim.id, wantShadow);
            }

            const isFarLod = !isCooldownOrGate && !hSim.isPlayer && distSq > 78 * 78;
            if (isFarLod && (frameTick + hSim.gateNumber) % 2 !== 0) {
              continue;
            }

            // Compute zero-GC scalar head-to-head rivalry neck stretch when closely dueling rivals
            let duelStretch = 0;
            if (!isCooldownOrGate && hSim.speedKmh > 42 && !hSim.finished) {
              const remM = raceConfig.distanceMeters - hSim.distance;
              for (let j = 0; j < sim.horses.length; j++) {
                if (i === j) continue;
                const other = sim.horses[j];
                if (other.finished) continue;
                const longGap = Math.abs(hSim.distance - other.distance);
                const laneGap = Math.abs(hSim.lane - other.lane);
                if (longGap < 2.6 && laneGap <= 2.2) {
                  const prox = (1 - longGap / 2.6) * (1 - laneGap / 2.6);
                  if (prox > duelStretch) duelStretch = prox;
                }
              }
              if (remM < 450 && duelStretch > 0) {
                duelStretch = Math.min(1, duelStretch * 1.28);
              }
            }

            const pose = banter.poseFor(hSim);
            updateHorseRigAnimation(rig, {
              animState: hSim.animState,
              stridePhase: hSim.stridePhase,
              speedKmh: hSim.speedKmh,
              curvature: hSim.curvature,
              jockeyLean: hSim.jockeyLean,
              jockeyLookYaw: hSim.jockeyLookYaw,
              jockeyCelebrate: hSim.jockeyCelebrate,
              isWet,
              legLength: hSim.profile.morphology.legLength,
              elapsedSec: elapsedTotal,
              stamina: hSim.stamina,
              isCheckingRein: hSim.isCheckingRein,
              accelerationMs2: hSim.accelerationMs2,
              wetnessLevel: sim.dynamicWeather.trackWetness,
              bodyLength: hSim.profile.morphology.bodyLength,
              sprintRemaining: hSim.sprint.activeBoostRemaining,
              whipSide: hSim.whipSide ?? 'right',
              whipTriggerCount: hSim.whipTriggerCount ?? 0,
              headToHeadStretch: duelStretch,
              carriage: CARRIAGE[hSim.profile.style],
              lateralVelocity: hSim.lateralVelocity,
              horseLookYaw: pose.horseLookYaw,
              horseTalk: pose.horseTalk,
              jockeyTaunt: pose.jockeyTaunt,
              tauntSide: pose.tauntSide,
            });
          }

          const player = sim.getPlayerHorse();
          const leader = sim.getLeader();
          if (introRef.current && introShot === 1) _focusVec.copy(sceneBundle.finishLinePos);
          else _focusVec.set(player.worldX, player.worldY, player.worldZ);

          sceneBundle.updateWeatherAndEffects(
            dt * timeScale,
            sim.horses,
            _focusVec,
            sim.events.gateOpened,
            sim.dynamicWeather,
            false
          );

          /** One landscape still of the live scene, whatever shape the screen has. */
          const renderStill = (width: number, height: number, quality: number, aim: () => void): string | undefined => {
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
            rigMap.forEach((rig) => rig.updateLod?.(camera));
            renderer.render(sceneBundle.scene, camera);
            let url: string | undefined;
            try {
              url = renderer.domElement.toDataURL('image/jpeg', quality);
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
            const photoWinner = sim.horses.find((h) => h.rank === 1) ?? leader;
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

          // Capture the REAL Photo-Finish at the exact instant Rank 1 crosses the finish wire!
          if (!winnerWireSnapshotUrl && sim.horses.some((h) => h.finished)) {
            winnerWireSnapshotUrl = capturePhotoFinishFrame();
            raceController.notifyFinish();
            if (camDirector.activeShot === 'wire') {
              // The picture almost stops as the first nose reaches the line.
              holdWireUntil = elapsedTotal + 0.85;
              timeScale = 0.07;
              wireFlashSeq += 1;
              audio.playPhotoShutter();
            }
          }

          // Capture 3/4 Hero Victory Snapshot when player wins a Career Trophy
          const winnerHorse = sim.horses.find((h) => h.rank === 1) ?? leader;
          if (
            !victorySnapshotUrl &&
            raceConfig.mode === 'career' &&
            raceConfig.stage?.trophyName &&
            winnerHorse.finished &&
            winnerHorse.isPlayer &&
            winnerHorse.jockeyCelebrate >= 0.72
          ) {
            victorySnapshotUrl = captureVictoryHeroFrame(winnerHorse);
          }

          // Live post-finish flow: automatically transition into TV Broadcast -> 360° Victory Showcase while horses decelerate smoothly
          simPhaseRef.current = sim.phase;
          if (sim.phase === 'cooldown') {
            if (!postFinishCamStarted) {
              postFinishCamStarted = true;
              raceController.notifyFinish();
              camDirector.mode = 'tv';
              if (settingsRef.current.banterEnabled) banter.finish(player);
            } else if (!postFinishOrbitSwitched && sim.cooldownTimer <= 2.6) {
              postFinishOrbitSwitched = true;
              if (camDirector.mode === 'tv' || camDirector.mode === 'follow' || camDirector.mode === 'sprint') {
                camDirector.mode = 'orbit360';
                camDirector.orbitAzimuth = 0.85;
                camDirector.orbitElevation = 0.22;
                camDirector.orbitDistance = 4.3;
                camDirector.autoOrbitSpeed = 0.36;
                camDirector.pauseAutoOrbit = false;
              }
            }
          }

          const runnerUp = sim.getRunnerUp();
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
            field: sim.horses,
          });

          raceController.updateFrameAtmosphereAndCommentary(camDirector, camera.position);

          camera.updateMatrixWorld();
          if (settingsRef.current.banterEnabled) {
            banter.update(dt, {
              racing: sim.phase === 'racing' && sim.raceTimeSec > 5 && !camDirector.activeShot,
              remaining: raceConfig.distanceMeters - player.distance,
              player,
              fieldSize: sim.horses.length,
            });
            bubbles?.update(dt, camera, container.clientWidth, container.clientHeight, camDirector.activeShot !== null, (line) => {
              const rig = rigMap.get(line.speakerId);
              return rig ? (line.voice === 'horse' ? rig.horseAnchor : rig.jockeyAnchor) : null;
            });
            if (photo) bubbles?.clear();
          } else bubbles?.clear();

          // Record and finalize standings seamlessly once cooldown finishes, WITHOUT cutting away from live 3D track!
          if ((sim.postFinishReady || sim.phase === 'finished') && !resultDispatched && !photo) {
            resultDispatched = true;
            raceController.notifyFinish();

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
            raceController.notifyPostRaceSummary(summary);
            callbacksRef.current.onRaceFinished(summary, photoEntry, victorySnapshotUrl);
          }
        }
      }

      if (disposed || isContextLost || renderer.getContext().isContextLost()) {
        isContextLost = true;
        return;
      }
      rigMap.forEach((rig) => rig.updateLod?.(camera));
      renderer.render(sceneBundle.scene, camera);

      // Emit HUD snapshot at ~22 Hz
      if (now - lastHudEmit > 45) {
        lastHudEmit = now;
        const player = sim.getPlayerHorse();
        const leader = sim.getLeader();
        const gapSec = Math.max(0, leader.distance - player.distance) / Math.max(12, player.speedMs);
        const totalReplayFrames = Math.max(1, sim.replayFrames.length);
        const startIdx = Math.min(totalReplayFrames - 1, Math.max(0, replayStartIdxRef.current));
        const replaySpan = Math.max(1, totalReplayFrames - startIdx);

        let laneAdvice: 'inside_open' | 'outside_open' | null = null;
        if (player.blockedAhead && sim.phase === 'racing') {
          const canGoIn = player.lane >= 0.85;
          const canGoOut = player.lane <= sim.track.config.laneCount - 1.85;
          const laneBlocked = (targetLane: number) =>
            sim.horses.some(
              (other) =>
                !other.isPlayer &&
                !other.finished &&
                Math.abs(other.lane - targetLane) < 0.88 &&
                other.distance - player.distance > -1.2 &&
                other.distance - player.distance < 4.8
            );
          const inFree = canGoIn && !laneBlocked(player.lane - 1.05);
          const outFree = canGoOut && !laneBlocked(player.lane + 1.05);
          if (inFree) laneAdvice = 'inside_open';
          else if (outFree) laneAdvice = 'outside_open';
        }

        const contactEdge =
          sim.phase === 'racing' && !replayModeRef.current
            ? sim.getPlayerContactEdge()
            : { side: null, intensity: 0 };

        let scenarioCue: HudSnapshot['scenarioCue'] = null;
        if (sim.phase === 'racing' && !replayModeRef.current) {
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
          cinematic:
            replayModeRef.current || !shotKind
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
          flashSeq: wireFlashSeq,
          signature: elapsedTotal < signatureUntil ? signature : null,
          photo,
          overtakeStreak,
          lane: player.lane,
          laneCount: sim.track.config.laneCount,
          phase: replayModeRef.current ? 'replay' : sim.phase,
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
          laneAdvice,
          cameraMode: camDirector.mode,
          minimapOutline,
          runners: sim.horses.map((h) => ({
            id: h.id,
            name: h.profile.name,
            rank: h.rank,
            x: h.worldX,
            z: h.worldZ,
            isPlayer: h.isPlayer,
            silkColor: h.jockey.silkPrimary,
            number: h.saddleNumber ?? h.gateNumber + 1,
            progress: Math.max(0, Math.min(1, h.distance / raceConfig.distanceMeters)),
          })),
          replayProgressFrac: Math.max(0, Math.min(1, (replayCursorRef.current - startIdx) / replaySpan)),
          isSlowMoReplay: replayModeRef.current && replaySpeedRef.current <= 0.45,
          replayPaused: replayPausedRef.current,
          replaySpeed: replaySpeedRef.current,
          replayScope: replayScopeRef.current,
          replayFocus: replayFocusRef.current,
          weatherEventType: sim.dynamicWeather.activeEvent,
          weatherEventLabel: sim.dynamicWeather.eventLabel,
          voiceError: latestVoiceError,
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
          onRail: player.onRail,
          isSavedReplay: false,
          scenarioCue,
        };
        callbacksRef.current.onHudUpdate(snap);
        callbacksRef.current.tutorialHook?.(snap);
      }

      // Dynamic adaptive resolution scaling: keeps frame budget steady on heavy mobile GPUs
      if (!isSoftwareGl && settingsRef.current.adaptiveResolution && rawDt > 0 && rawDt < 0.25) {
        frameTimeEmaMs = frameTimeEmaMs * 0.92 + rawDt * 1000 * 0.08;
        if (frameTick % 90 === 0 && frameTick > 0) {
          const maxTargetDpr = Math.min(
            window.devicePixelRatio || 1,
            settingsRef.current.graphicsQuality === 'low' ? 1 : 2
          );
          if (frameTimeEmaMs > 22.5 && currentDprScale > 0.78) {
            currentDprScale = Math.max(0.75, Math.round((currentDprScale - 0.15) * 100) / 100);
            renderer.setPixelRatio(currentDprScale);
          } else if (frameTimeEmaMs < 13.0 && currentDprScale < maxTargetDpr) {
            currentDprScale = Math.min(maxTargetDpr, Math.round((currentDprScale + 0.1) * 100) / 100);
            renderer.setPixelRatio(currentDprScale);
          }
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
    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || window.innerWidth;
      const nh = container.clientHeight || window.innerHeight;
      isLandscapeRef.current = nw > nh;
      camera.aspect = nw / Math.max(1, nh);
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    const onOrientationChange = () => {
      onResize();
      window.clearTimeout(orientationTimerA);
      window.clearTimeout(orientationTimerB);
      orientationTimerA = window.setTimeout(onResize, 120);
      orientationTimerB = window.setTimeout(onResize, 300);
    };
    const screenOrient = typeof screen !== 'undefined' ? screen.orientation : undefined;
    const landscapeMql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(orientation: landscape)')
        : null;
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onOrientationChange);
    screenOrient?.addEventListener?.('change', onOrientationChange);
    window.visualViewport?.addEventListener('resize', onOrientationChange);
    landscapeMql?.addEventListener?.('change', onOrientationChange);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.clearTimeout(orientationTimerA);
      window.clearTimeout(orientationTimerB);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onOrientationChange);
      screenOrient?.removeEventListener?.('change', onOrientationChange);
      window.visualViewport?.removeEventListener('resize', onOrientationChange);
      landscapeMql?.removeEventListener?.('change', onOrientationChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointerdown', unlockAudio, { capture: true });
      window.removeEventListener('touchstart', unlockAudio, { capture: true });
      window.removeEventListener('touchend', unlockAudio, { capture: true });
      window.removeEventListener('click', unlockAudio, { capture: true });
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      raceController.dispose();
      bubbles?.clear();
      rigMap.forEach((r) => r.dispose());
      sceneBundle.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [raceConfig, savedReplay, controllerRef]);

  const triggerDoubleTapCameraCycle = (nowMs: number) => {
    if (canSteer() || nowMs - lastCamCycleTapAtRef.current < 350) return;
    lastCamCycleTapAtRef.current = nowMs;
    controllerRef.current?.cycleCamera();
  };

  // 360 Orbit Drag, Portrait Touch-Slide Lane Steering & Pinch Zoom handlers
  const canSteer = () =>
    simPhaseRef.current === 'racing' && !replayModeRef.current && cameraDirectorRef.current?.mode !== 'orbit360';
  const moveStick = (x: number, y: number, steer: number, visible: boolean) => {
    const el = stickRef.current;
    if (!el) return;
    el.style.opacity = visible ? '1' : '0';
    if (!visible) return;
    el.style.transform = `translate(${x}px, ${y}px)`;
    (el.firstElementChild as HTMLElement).style.transform = `translateX(${steer * 40}px)`;
  };
  /** Any finger on the track steers, even while another one is already on a button. */
  const steerDown = (e: React.PointerEvent) => {
    if (introRef.current) controllerRef.current?.skipIntro();
    if (!canSteer() || steerPointerRef.current !== null) return;
    steerPointerRef.current = e.pointerId;
    touchAnchorXRef.current = e.clientX;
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
    moveStick(touchAnchorXRef.current, e.clientY, touchSlideSteerRef.current, true);
  };
  const steerUp = (e: React.PointerEvent) => {
    if (steerPointerRef.current !== e.pointerId) return;
    steerPointerRef.current = null;
    touchSlideSteerRef.current = 0;
    moveStick(0, 0, 0, false);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    unlockSharedAudioContext();
    audioEngineRef.current?.ensureStarted();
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
      (replayModeRef.current || simPhaseRef.current === 'cooldown')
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
      (replayModeRef.current || simPhaseRef.current === 'cooldown') &&
      cameraDirectorRef.current.mode !== 'orbit360' &&
      Math.hypot(dx, dy) > 1.5
    ) {
      cameraDirectorRef.current.mode = 'orbit360';
      cameraDirectorRef.current.pauseAutoOrbit = true;
      if (replayModeRef.current) replayManualCamRef.current = true;
    }

    if (cameraDirectorRef.current.mode === 'orbit360') {
      touchSlideSteerRef.current = 0;
      cameraDirectorRef.current.adjustOrbit(-dx * 0.0085, dy * 0.006, 0);
    } else if (cameraDirectorRef.current.mode === 'jockey') {
      lookYawTouchRef.current = Math.max(-1, Math.min(1, lookYawTouchRef.current + dx * 0.008));
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    steerUp(e);
    pointerDraggingRef.current = false;
    if (cameraDirectorRef.current?.mode === 'jockey') {
      lookYawTouchRef.current = 0;
    }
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
    if (cameraDirectorRef.current?.mode === 'jockey') {
      lookYawTouchRef.current = 0;
    }
  };
  const onDoubleClick = () => {
    triggerDoubleTapCameraCycle(performance.now());
  };
  const onWheel = (e: React.WheelEvent) => {
    if (!cameraDirectorRef.current) return;
    if (
      (replayModeRef.current || simPhaseRef.current === 'cooldown') &&
      cameraDirectorRef.current.mode !== 'orbit360'
    ) {
      cameraDirectorRef.current.mode = 'orbit360';
      cameraDirectorRef.current.pauseAutoOrbit = true;
      if (replayModeRef.current) replayManualCamRef.current = true;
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
        (replayModeRef.current || simPhaseRef.current === 'cooldown') &&
        cameraDirectorRef.current.mode !== 'orbit360'
      ) {
        cameraDirectorRef.current.mode = 'orbit360';
        cameraDirectorRef.current.pauseAutoOrbit = true;
        if (replayModeRef.current) replayManualCamRef.current = true;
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
      <div ref={bubbleLayerRef} className="absolute inset-0 z-[22] pointer-events-none overflow-hidden" />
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
