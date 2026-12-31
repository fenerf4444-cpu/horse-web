import { type HorseVoice, RaceFoley, voiceOf } from './RaceFoley';
import { isPouring, isRaining } from '../data/weather';
import {
  CameraMode,
  GameSettings,
  DynamicWeatherEventType,
  HorseSimState,
  RaceResultSummary,
  StartGateState,
  SurfaceType,
  WeatherType,
} from '../types/game';
import calmUrl from '../assets/audio/calm.mp3?url';
import themeUrl from '../assets/audio/menu_theme.mp3?url';
import { GallopRunner, LOOP_PAD, RaceSamples, loadAudio } from './RaceSamples';
import { analyzeRacePerformance } from './AnalysisEngine';

/** Overall loudness of the race sounds at full volume. */
const SFX_LEVEL = 0.8;
/** The recorded menu theme against the orchestra that is played live, so the two sound equally loud. */
const THEME_LEVEL = 1.5;
/** Bars the orchestra plays before the recorded theme comes round again. */
const SYNTH_BARS = 16;
/** Length of the piano loop written by tools/audio/build.py. */
const CALM_SEC = 32;

let sharedAudioContext: AudioContext | null = null;
let sharedSilentUnlocked = false;

export function acquireSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioContext && sharedAudioContext.state === 'closed') {
    sharedAudioContext = null;
    sharedSilentUnlocked = false;
  }
  if (!sharedAudioContext) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sharedAudioContext = new AudioCtx({ latencyHint: 'interactive' });
    // The menu music must not play on from a phone that has gone back to its home screen.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void sharedAudioContext?.suspend().catch(() => {});
      else if (sharedSilentUnlocked) void sharedAudioContext?.resume().catch(() => {});
    });
  }
  return sharedAudioContext;
}

export function unlockSharedAudioContext(): AudioContext | null {
  const ctx = acquireSharedAudioContext();
  if (!ctx) return null;
  if (!sharedSilentUnlocked) {
    try {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
      sharedSilentUnlocked = true;
    } catch {
      // Safe fallback
    }
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

/**
 * Grandstand mix: a murmur that swells into a roar down the straight, with a surge at each furlong.
 * Recordings only; scattering live noise bursts on top is heard as crackle.
 */
export class CrowdAtmosphere {
  private ctx: AudioContext | null = null;
  private samples: RaceSamples | null = null;
  private lastCheerBurstTime = 0;
  private stretchTriggered = { m400: false, m200: false, m100: false };

  public init(ctx: AudioContext, samples: RaceSamples) {
    this.samples = samples;
    this.ctx = ctx;
    this.resetMilestones();
  }

  public resetMilestones() {
    this.stretchTriggered = { m400: false, m200: false, m100: false };
    this.lastCheerBurstTime = 0;
  }

  public triggerRoarWave(intensity: number, crowdVolume: number, duckLevel: number) {
    this.samples?.playSurge((0.04 + intensity * 0.11) * crowdVolume * duckLevel);
  }

  public update(params: {
    remainingMeters: number;
    isSprinting: boolean;
    gapToClosestSec: number;
    crowdDensity: number;
    crowdVolume: number;
    duckLevel: number;
    muted: boolean;
    playerRank?: number;
    totalRunners?: number;
    isLeading?: boolean;
    isNeckAndNeck?: boolean;
    horsesAheadCount?: number;
    mix?: DynamicMixerOutput;
  }) {
    if (!this.ctx || !this.samples) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const rank = params.playerRank ?? 1;
    const total = Math.max(2, params.totalRunners ?? 10);
    const isLeading = params.isLeading ?? rank === 1;
    const isNeckAndNeck = params.isNeckAndNeck ?? params.gapToClosestSec < 0.28;
    const chaseFactor = params.mix?.chaseFactor ?? (isLeading ? 0 : Math.min(1, (rank - 1) / Math.max(1, total - 2)));

    const inFinal400 = params.remainingMeters <= 410;
    const stretchFactor = params.mix?.stretchFactor ?? (inFinal400 ? Math.max(0, 1 - params.remainingMeters / 410) : 0);
    const battleFactor = isNeckAndNeck ? 0.44 : params.gapToClosestSec < 0.7 ? 0.30 : 0;

    // Position-reactive crowd EQ & roar contour (driven by SpatialAudioEngine.dynamicMixer)
    const roleLowMult =
      params.mix?.crowdLowMultiplier ??
      (isLeading ? 1.12 : 0.92 + (1 - chaseFactor) * 0.18 + stretchFactor * 0.24);
    const roleCheerMult =
      params.mix?.crowdCheerMultiplier ??
      (isLeading
        ? 1.18
        : params.isSprinting || stretchFactor > 0.2
          ? 1.06
          : Math.max(0.68, 0.96 - chaseFactor * 0.25));

    const lowTarget =
      (0.045 + stretchFactor * 0.05) * params.crowdDensity *
      roleLowMult *
      params.crowdVolume *
      params.duckLevel;
    const cheerTarget =
      (stretchFactor ** 1.4 * 0.17 * params.crowdDensity + battleFactor * stretchFactor * 0.06) *
      roleCheerMult *
      params.crowdVolume *
      params.duckLevel;

    this.samples.setCrowd(lowTarget, cheerTarget);

    if (params.muted || params.crowdVolume <= 0.05) return;

    if (params.remainingMeters <= 400 && !this.stretchTriggered.m400) {
      this.stretchTriggered.m400 = true;
      this.triggerRoarWave(0.75, params.crowdVolume, params.duckLevel);
    }
    if (params.remainingMeters <= 200 && !this.stretchTriggered.m200) {
      this.stretchTriggered.m200 = true;
      this.triggerRoarWave(0.88, params.crowdVolume, params.duckLevel);
    }
    if (params.remainingMeters <= 100 && !this.stretchTriggered.m100) {
      this.stretchTriggered.m100 = true;
      this.triggerRoarWave(0.98, params.crowdVolume, params.duckLevel);
    }

    const excitement = Math.min(
      1,
      stretchFactor * 0.9 +
        (params.isSprinting ? 0.24 : 0) +
        (isLeading ? 0.14 : 0) +
        (params.gapToClosestSec < 0.45 ? 0.24 : 0)
    );
    if (inFinal400 || excitement > 0.36) {
      const swellInterval = Math.max(7, 11 - excitement * 4);
      if (now - this.lastCheerBurstTime >= swellInterval) {
        this.lastCheerBurstTime = now;
        this.triggerRoarWave(excitement, params.crowdVolume, params.duckLevel);
      }
    }
  }
}


export interface DynamicMixerInput {
  playerRank: number;
  totalRunners: number;
  gapToLeaderMeters?: number;
  gapToClosestSec: number;
  remainingMeters: number;
  isSprinting: boolean;
  isNeckAndNeck?: boolean;
  horsesAheadCount?: number;
  speedKmh: number;
  isRacing?: boolean;
}

export interface DynamicMixerOutput {
  role: 'leading' | 'dueling' | 'chasing';
  stateLabelTr: 'Lider' | 'Takip' | 'Mücadele';
  chaseFactor: number;
  stretchFactor: number;
  crowdIntensity: number;
  crowdLowMultiplier: number;
  crowdCheerMultiplier: number;
  crowdLowFreqHz: number;
  crowdCheerFormantHz: number;
  jockeyUrgeMode: 'steady' | 'chase_urge' | 'sprint_drive';
  jockeyIntensity: number;
  jockeyUrgeGainScale: number;
  jockeyUrgeCooldownSec: number;
}

/**
 * Pure position-reactive race audio mixer computing grandstand crowd EQ/intensity,
 * pack hoof focus, and jockey encouragement cadence for Lider / Takip / Mücadele states.
 */
export function dynamicMixer(input: DynamicMixerInput): DynamicMixerOutput {
  const total = Math.max(2, input.totalRunners);
  const rank = Math.max(1, Math.min(total, input.playerRank));
  const isLeading = rank === 1;
  const isNeckAndNeck = input.isNeckAndNeck ?? input.gapToClosestSec < 0.28;
  const chaseFactor = isLeading ? 0 : Math.min(1, (rank - 1) / Math.max(1, total - 1));
  const stretchFactor =
    input.remainingMeters <= 420 ? Math.max(0, 1 - input.remainingMeters / 420) : 0;
  const gapLeaderNorm = Math.min(1, Math.max(0, (input.gapToLeaderMeters ?? 0) / 36));
  const horsesAhead = input.horsesAheadCount ?? (isLeading ? 0 : Math.min(5, rank - 1));
  const speedNorm = Math.max(0, Math.min(1, (input.speedKmh - 25) / 40));

  const role: DynamicMixerOutput['role'] = isNeckAndNeck
    ? 'dueling'
    : isLeading
      ? 'leading'
      : 'chasing';

  const stateLabelTr: DynamicMixerOutput['stateLabelTr'] =
    role === 'leading' ? 'Lider' : role === 'dueling' ? 'Mücadele' : 'Takip';

  let crowdLowMultiplier = 1.0;
  let crowdCheerMultiplier = 1.0;
  let crowdLowFreqHz = 300;
  let crowdCheerFormantHz = 920;
  let crowdIntensity = 0.45;

  if (role === 'dueling') {
    crowdLowMultiplier = 1.2 + stretchFactor * 0.24;
    crowdCheerMultiplier = 1.3 + stretchFactor * 0.18 + (input.isSprinting ? 0.06 : 0);
    crowdLowFreqHz = 330 + stretchFactor * 58;
    crowdCheerFormantHz = 1060 + stretchFactor * 180;
    crowdIntensity = Math.min(1, 0.72 + stretchFactor * 0.24 + (input.isSprinting ? 0.08 : 0));
  } else if (role === 'leading') {
    crowdLowMultiplier = 1.12 + stretchFactor * 0.16;
    crowdCheerMultiplier = 1.22 + stretchFactor * 0.2;
    crowdLowFreqHz = 348 + stretchFactor * 44;
    crowdCheerFormantHz = 1015 + stretchFactor * 165;
    crowdIntensity = Math.min(1, 0.58 + stretchFactor * 0.34 + speedNorm * 0.08);
  } else {
    // Trailing / chasing: deeper tension murmur in stands, swelling brightly on late surge
    crowdLowMultiplier =
      0.98 + (1 - chaseFactor) * 0.16 + stretchFactor * 0.26 + gapLeaderNorm * 0.08;
    crowdCheerMultiplier =
      input.isSprinting || stretchFactor > 0.24
        ? 1.1 + stretchFactor * 0.16
        : Math.max(0.7, 0.94 - chaseFactor * 0.22);
    crowdLowFreqHz = 240 + (1 - chaseFactor) * 55 + stretchFactor * 68;
    crowdCheerFormantHz = 790 + (1 - chaseFactor) * 95 + stretchFactor * 185;
    crowdIntensity = Math.min(
      1,
      0.34 + (1 - chaseFactor) * 0.2 + stretchFactor * 0.34 + (input.isSprinting ? 0.12 : 0)
    );
  }

  const inFinalStretch = input.remainingMeters <= 420;
  const jockeyUrgeMode: DynamicMixerOutput['jockeyUrgeMode'] =
    input.isSprinting || isNeckAndNeck || (inFinalStretch && rank <= 4)
      ? 'sprint_drive'
      : !isLeading || horsesAhead >= 1 || gapLeaderNorm > 0.12
        ? 'chase_urge'
        : 'steady';

  const jockeyIntensity =
    jockeyUrgeMode === 'sprint_drive'
      ? Math.min(1, 0.82 + stretchFactor * 0.18)
      : jockeyUrgeMode === 'chase_urge'
        ? Math.min(0.85, 0.5 + chaseFactor * 0.24 + stretchFactor * 0.14)
        : 0.28 + stretchFactor * 0.24;

  const jockeyUrgeGainScale =
    role === 'dueling'
      ? 1.24
      : role === 'chasing'
        ? Math.min(1.28, 1.05 + chaseFactor * 0.16 + (input.isSprinting ? 0.12 : 0))
        : input.isSprinting || inFinalStretch
          ? 1.08
          : 0.78;

  const jockeyUrgeCooldownSec =
    jockeyUrgeMode === 'sprint_drive'
      ? isNeckAndNeck
        ? 2.05
        : 2.38
      : jockeyUrgeMode === 'chase_urge'
        ? Math.max(2.95, 3.85 - chaseFactor * 0.75)
        : 5.85;


  return {
    role,
    stateLabelTr,
    chaseFactor,
    stretchFactor,
    crowdIntensity,
    crowdLowMultiplier,
    crowdCheerMultiplier,
    crowdLowFreqHz,
    crowdCheerFormantHz,
    jockeyUrgeMode,
    jockeyIntensity,
    jockeyUrgeGainScale,
    jockeyUrgeCooldownSec,
  };
}

/**
 * Procedural Web Audio spatial sound engine with isolated Voice & SFX buses,
 * pre-baked transient buffers, lookahead scheduling (zero crackles), and mobile throttling.
 */
export class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private sfxMasterGain: GainNode | null = null;
  private sfxLimiter: DynamicsCompressorNode | null = null;
  private sfxOut: GainNode | null = null;
  private voiceMasterGain: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private voiceDesk: AudioNode | null = null;

  // Layered SFX Sub-Buses
  private hoofBus: GainNode | null = null;
  private breathBus: GainNode | null = null;
  private foley: RaceFoley | null = null;
  private jockeyBus: GainNode | null = null;
  private crowdBus: GainNode | null = null;
  private crowdWeatherFilter: BiquadFilterNode | null = null;

  private nextSnortAtSec = 0;

  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private clapBuffer: AudioBuffer | null = null;
  /** Horses do not call out all the time. */
  private nextCallAtSec = 0;
  private samples: RaceSamples | null = null;
  private readonly listenerAt = { x: 0, z: 0 };
  private readonly listenerDir = { x: 1, z: 0 };

  public readonly crowdAtmosphere = new CrowdAtmosphere();

  private masterVolume = 0.75;
  private crowdVolume = 0.72;
  private raceVolume = 0.9;
  private announcerVolume = 0.6;
  private muted = false;
  private duckLevel = 1.0;


  // Dynamic Race-Position & Camera Audio Mixer state
  private lastJockeyUrgeSec = 0;
  private lastSaddleCreakSec = 0;
  private currentCameraMode: CameraMode = 'follow';
  private pausedSilenced = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public ensureStarted(): AudioContext | null {
    const sharedCtx = unlockSharedAudioContext();
    if (!sharedCtx) return null;

    if (!this.ctx || this.ctx !== sharedCtx) {
      this.ctx = sharedCtx;

      // 1. Isolated SFX Master Bus (Hoof, Breath, Jockey, Crowd, Wind) -> Safety Limiter
      this.sfxMasterGain = this.ctx.createGain();
      this.sfxMasterGain.gain.value = this.muted || this.pausedSilenced ? 0 : this.sfxLevel;

      this.sfxLimiter = this.ctx.createDynamicsCompressor();
      this.sfxLimiter.threshold.value = -16;
      this.sfxLimiter.knee.value = 16;
      this.sfxLimiter.ratio.value = 3;
      this.sfxLimiter.attack.value = 0.008;
      this.sfxLimiter.release.value = 0.22;

      // Nothing in a race needs energy up where small speakers turn it into hiss.
      const softTop = this.ctx.createBiquadFilter();
      softTop.type = 'lowpass';
      softTop.frequency.value = 5200;
      softTop.Q.value = 0.5;
      // Catches the rare moment when a whole field lands at once, so the output never clips.
      const ceiling = this.ctx.createDynamicsCompressor();
      ceiling.threshold.value = -5;
      ceiling.knee.value = 3;
      ceiling.ratio.value = 20;
      ceiling.attack.value = 0.001;
      ceiling.release.value = 0.09;
      // The browser adds make-up gain to every compressor; take it back.
      const trim = this.ctx.createGain();
      trim.gain.value = 0.8;

      this.sfxMasterGain.connect(softTop);
      softTop.connect(this.sfxLimiter);
      this.sfxLimiter.connect(ceiling);
      ceiling.connect(trim);
      trim.connect(this.ctx.destination);
      this.sfxOut = trim;

      // 1b. Dedicated Sub-Buses
      this.hoofBus = this.ctx.createGain();
      this.hoofBus.gain.value = 0.62;
      // The knock of a hoof lives around 400 Hz: the part of it that a phone can play
      const knock = this.ctx.createBiquadFilter();
      knock.type = 'peaking';
      knock.frequency.value = 410;
      knock.Q.value = 0.8;
      knock.gain.value = 4.5;
      this.hoofBus.connect(knock);
      knock.connect(this.sfxMasterGain);

      this.breathBus = this.ctx.createGain();
      this.breathBus.gain.value = 0.92;
      this.breathBus.connect(this.sfxMasterGain);
      this.foley = new RaceFoley(this.ctx, this.breathBus);

      this.jockeyBus = this.ctx.createGain();
      this.jockeyBus.gain.value = 0.96;
      this.jockeyBus.connect(this.sfxMasterGain);

      this.crowdWeatherFilter = this.ctx.createBiquadFilter();
      this.crowdWeatherFilter.type = 'lowpass';
      this.crowdWeatherFilter.frequency.value = 14000;
      this.crowdBus = this.ctx.createGain();
      this.crowdBus.gain.value = 1.0;
      this.crowdBus.connect(this.crowdWeatherFilter);
      this.crowdWeatherFilter.connect(this.sfxMasterGain);

      // 2. Isolated Broadcast Studio Voice Bus (Never squashed or crackled by SFX peaks!)
      this.voiceMasterGain = this.ctx.createGain();
      this.voiceMasterGain.gain.value =
        this.muted || this.pausedSilenced ? 0 : this.voiceLevel;
      this.voiceMasterGain.connect(this.ctx.destination);

      this.voiceBus = this.ctx.createGain();
      this.voiceBus.gain.value = 0.96;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 85;

      const warmth = this.ctx.createBiquadFilter();
      warmth.type = 'peaking';
      warmth.frequency.value = 185;
      warmth.Q.value = 1.0;
      warmth.gain.value = 2.0;

      const presence = this.ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 2600;
      presence.Q.value = 1.05;
      presence.gain.value = 2.2;

      const voiceComp = this.ctx.createDynamicsCompressor();
      voiceComp.threshold.value = -14;
      voiceComp.knee.value = 12;
      voiceComp.ratio.value = 3.0;
      voiceComp.attack.value = 0.008;
      voiceComp.release.value = 0.16;

      this.voiceBus.connect(hp);
      hp.connect(warmth);
      warmth.connect(presence);
      presence.connect(voiceComp);
      voiceComp.connect(this.voiceMasterGain);
      this.voiceDesk = voiceComp;

      // 3. Build 3-second Seamless Pink Noise Buffer
      const sr = this.ctx.sampleRate;
      const len = sr * 3;
      const fadeSamples = Math.min(2048, Math.floor(sr * 0.05));
      const rawLen = len + fadeSamples;
      const raw = new Float32Array(rawLen);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < rawLen; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        raw[i] = Math.max(-0.55, Math.min(0.55, (b0 + b1 + b2 + white * 0.1848) * 0.15));
      }

      this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = raw[i];
      }
      for (let i = 0; i < fadeSamples; i++) {
        const t = i / fadeSamples;
        data[i] = raw[i] * Math.sin(t * Math.PI * 0.5) + raw[len + i] * Math.cos(t * Math.PI * 0.5);
      }

      // 4. Pre-baked Applause Clap & Hoof Turf-Shear Buffers (zero dynamic edge pops)
      const clapLen = Math.floor(sr * 0.08);
      this.clapBuffer = this.ctx.createBuffer(1, clapLen, sr);
      const clapData = this.clapBuffer.getChannelData(0);
      let prevC = 0;
      for (let i = 0; i < clapLen; i++) {
        const t = i / clapLen;
        const env = Math.sin(Math.min(1, t / 0.12) * Math.PI * 0.5) * Math.pow(1 - t, 2.2);
        const w = Math.random() * 2 - 1;
        prevC = prevC * 0.48 + w * 0.52;
        clapData[i] = prevC * env * 0.8;
      }

      // Initialize CrowdAtmosphere Subsystem on crowdBus
      this.samples = new RaceSamples(this.ctx, this.hoofBus, this.crowdBus);
      this.crowdAtmosphere.init(this.ctx, this.samples);
      // The sound may only start once the screen has been touched, in the middle of a race
      if (this.venue) this.openRace(this.race, this.venue.id, this.venue.weather);

      this.nextSnortAtSec = this.ctx.currentTime + 4.5 + Math.random() * 3.5;

      // Continuous Wind Rush Loop
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 260;
      this.windFilter = windFilter;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.008;
      windSrc.connect(windFilter);
      windFilter.connect(this.windGain);
      this.windGain.connect(this.sfxMasterGain);
      windSrc.start(this.ctx.currentTime + 0.02);
      this.lastJockeyUrgeSec = this.ctx.currentTime - 1.2;
      this.lastSaddleCreakSec = this.ctx.currentTime - 1.0;
    }

    this.pausedSilenced = false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    if (this.sfxMasterGain) {
      this.sfxMasterGain.gain.setTargetAtTime(this.muted ? 0 : this.sfxLevel, now, 0.03);
    }
    if (this.voiceMasterGain) {
      this.voiceMasterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.voiceLevel,
        now,
        0.03
      );
    }
    return this.ctx;
  }

  /** The sound of the race as a stream, for a film of it, with the caller if he is wanted. */
  public openTap(withVoice: boolean): { stream: MediaStream; close: () => void } | null {
    const ctx = this.ensureStarted();
    const out = this.sfxOut;
    if (!ctx || !out) return null;
    const tap = ctx.createMediaStreamDestination();
    out.connect(tap);
    // Straight from his microphone: turned down in the race he is still heard in the film
    const voice = withVoice ? this.voiceDesk : null;
    const level = ctx.createGain();
    level.gain.value = 0.92;
    voice?.connect(level).connect(tap);
    return {
      stream: tap.stream,
      close: () => {
        out.disconnect(tap);
        voice?.disconnect(level);
      },
    };
  }

  public getVoiceOutput(): { ctx: AudioContext; destination: AudioNode } | null {
    const ctx = this.ensureStarted();
    if (!ctx || !this.voiceBus) return null;
    return { ctx, destination: this.voiceBus };
  }

  private get sfxLevel(): number {
    return this.masterVolume * this.raceVolume * SFX_LEVEL;
  }

  private get voiceLevel(): number {
    return Math.min(1, this.masterVolume * this.announcerVolume * 1.35);
  }

  public setVolumes(levels: Pick<GameSettings, 'masterVolume' | 'crowdVolume' | 'raceVolume' | 'announcerVolume'>, muted: boolean) {
    this.masterVolume = levels.masterVolume;
    this.crowdVolume = levels.crowdVolume;
    this.raceVolume = levels.raceVolume;
    this.announcerVolume = levels.announcerVolume;
    this.muted = muted;
    this.pausedSilenced = false;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.sfxMasterGain) {
        this.sfxMasterGain.gain.setTargetAtTime(muted ? 0 : this.sfxLevel, now, 0.04);
      }
      if (this.voiceMasterGain) {
        this.voiceMasterGain.gain.setTargetAtTime(
          muted ? 0 : this.voiceLevel,
          now,
          0.04
        );
      }
    }
  }

  public setCommentaryDucking(active: boolean) {
    this.duckLevel = active ? 0.68 : 1.0;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.hoofBus?.gain.setTargetAtTime(active ? 0.4 : 0.62, now, 0.12);
      this.crowdBus?.gain.setTargetAtTime(active ? 0.66 : 1, now, 0.12);
    }
  }

  /**
   * Dynamic race-position audio mixer: computes continuous grandstand murmur/cheer balance,
   * resonant frequency contours, hoof pack focus, and jockey vocal urge intensity/cadence
   * from current leaderboard standing (Lider / Takip / Mücadele).
   */
  public dynamicMixer(input: DynamicMixerInput): DynamicMixerOutput {
    return dynamicMixer(input);
  }

  public updateListener(
    pos: { x: number; y: number; z: number },
    forward: { x: number; y: number; z: number },
    cameraMode: CameraMode = 'follow'
  ) {
    this.currentCameraMode = cameraMode;
    this.listenerAt.x = pos.x;
    this.listenerAt.z = pos.z;
    this.listenerDir.x = forward.x;
    this.listenerDir.z = forward.z;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;
    if (listener.positionX) {
      listener.positionX.setValueAtTime(pos.x, now);
      listener.positionY.setValueAtTime(pos.y, now);
      listener.positionZ.setValueAtTime(pos.z, now);
      listener.forwardX.setValueAtTime(forward.x, now);
      listener.forwardY.setValueAtTime(forward.y, now);
      listener.forwardZ.setValueAtTime(forward.z, now);
      listener.upX.setValueAtTime(0, now);
      listener.upY.setValueAtTime(1, now);
      listener.upZ.setValueAtTime(0, now);
    } else if (typeof listener.setPosition === 'function') {
      listener.setPosition(pos.x, pos.y, pos.z);
      listener.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  public updateAtmosphere(params: {
    playerSpeedKmh: number;
    isSprinting: boolean;
    remainingMeters: number;
    gapToClosestSec: number;
    gapToLeaderMeters?: number;
    weather: WeatherType;
    crowdDensity: number;
    drizzleIntensity?: number;
    playerRank?: number;
    totalRunners?: number;
    isLeading?: boolean;
    horsesAheadCount?: number;
    isNeckAndNeck?: boolean;
    isRacing?: boolean;
    stamina?: number;
    cameraMode?: CameraMode;
    /** 0..1, how fast it should feel. */
    thrill?: number;
  }) {
    if (!this.ctx || !this.windGain) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    if (params.cameraMode) {
      this.currentCameraMode = params.cameraMode;
    }

    const rank = params.playerRank ?? 1;
    const totalRunners = params.totalRunners ?? 10;
    const isLeading = params.isLeading ?? rank === 1;
    const isNeckAndNeck = params.isNeckAndNeck ?? params.gapToClosestSec < 0.28;
    const horsesAhead = params.horsesAheadCount ?? (isLeading ? 0 : Math.min(5, rank - 1));

    const mix = this.dynamicMixer({
      playerRank: rank,
      totalRunners,
      gapToLeaderMeters: params.gapToLeaderMeters,
      gapToClosestSec: params.gapToClosestSec,
      remainingMeters: params.remainingMeters,
      isSprinting: params.isSprinting,
      isNeckAndNeck,
      horsesAheadCount: horsesAhead,
      speedKmh: params.playerSpeedKmh,
      isRacing: params.isRacing,
    });

    // Apply dynamic stem mixer role

    this.crowdAtmosphere.update({
      remainingMeters: params.remainingMeters,
      isSprinting: params.isSprinting,
      gapToClosestSec: params.gapToClosestSec,
      crowdDensity: params.crowdDensity,
      crowdVolume: this.crowdVolume,
      duckLevel: this.duckLevel,
      muted: this.muted,
      playerRank: rank,
      totalRunners,
      isLeading,
      isNeckAndNeck,
      horsesAheadCount: horsesAhead,
      mix,
    });

    // Weather air-absorption attenuation on crowd (fog & rain soften high grandstand frequencies)
    if (this.crowdWeatherFilter) {
      const drizzle = params.drizzleIntensity ?? 0;
      let cutoff = 14000;
      if (isPouring(params.weather) || drizzle > 0.55) {
        cutoff = 3400;
      } else if (isRaining(params.weather) || params.weather === 'snow' || drizzle > 0.12) {
        cutoff = 4800;
      } else if (params.weather === 'foggy' || params.weather === 'overcast') {
        cutoff = 6500;
      }
      this.crowdWeatherFilter.frequency.setTargetAtTime(cutoff, now, 0.35);
    }

    const speedFactor = Math.max(0, Math.min(1, (params.playerSpeedKmh - 20) / 45));
    const camWindScale =
      this.currentCameraMode === 'jockey'
        ? 1.25
        : this.currentCameraMode === 'drone' || this.currentCameraMode === 'tv'
          ? 0.65
          : 1.0;
    const windLevel =
      (0.008 + speedFactor * 0.03 + (params.thrill ?? 0) * 0.115) *
      camWindScale *
      this.duckLevel;
    this.windGain.gain.setTargetAtTime(windLevel, now, 0.14);
    // The air turns from a murmur into a rush as the horse picks up speed
    this.windFilter?.frequency.setTargetAtTime(240 + speedFactor * 160 + (params.thrill ?? 0) * 900, now, 0.18);

    // Jockey sub-bus balance by camera proximity
    if (this.jockeyBus) {
      const camJockeyScale =
        this.currentCameraMode === 'jockey'
          ? 1.08
          : this.currentCameraMode === 'follow'
            ? 0.96
            : this.currentCameraMode === 'drone' || this.currentCameraMode === 'tv'
              ? 0.55
              : 0.78;
      this.jockeyBus.gain.setTargetAtTime(camJockeyScale, now, 0.15);
    }

    this.foley?.blowAir(speedFactor, this.muted || this.pausedSilenced ? 0 : 1);

    // An occasional snort, only when the camera is close enough to hear one.
    const close = this.currentCameraMode === 'jockey' || this.currentCameraMode === 'follow';
    if ((params.isRacing ?? true) && !this.muted && !this.pausedSilenced && close && params.playerSpeedKmh > 22 && now >= this.nextSnortAtSec) {
      this.nextSnortAtSec = now + 7 + Math.random() * 6;
      this.playHorseSnort(speedFactor, (Math.random() - 0.5) * 0.24);
    }
  }

  /** Drives every audible hoof from the running stride phases; call once per rendered frame. */
  public updateGallop(runners: readonly GallopRunner[], surface: SurfaceType, wet: boolean) {
    if (!this.samples) return;
    if (this.muted || this.pausedSilenced) this.samples.silenceGallop();
    else this.samples.updateGallop(runners, this.listenerAt, this.listenerDir, surface, wet);
  }

  private get audible(): boolean {
    return !!this.ctx && this.ctx.state === 'running' && !this.muted && !this.pausedSilenced;
  }

  private race = 0;
  private readonly voices = new Map<string, HorseVoice>();
  private voice(id: string): HorseVoice {
    let v = this.voices.get(id);
    if (!v) this.voices.set(id, (v = voiceOf(id, this.race)));
    return v;
  }

  /** Every race sounds its own way: whose horses these are, and which town this is. */
  public openRace(seed: number, hippoId: string, weather: WeatherType) {
    this.race = seed;
    this.voices.clear();
    this.venue = { id: hippoId, weather };
    if (this.crowdBus) this.foley?.town(hippoId, weather, this.crowdBus);
    if (this.samples) this.samples.weight = (id) => 0.35 + 0.65 * this.voice(id).pitch;
  }
  private venue: { id: string; weather: WeatherType } | null = null;

  /** One breath with the stride. `metres` is 0 for the horse underneath, otherwise how far off the other one is. */
  public breathe(o: { id: string; effort: number; spent: number; pan?: number; strideSec: number; metres?: number }) {
    if (!this.audible || !this.foley) return;
    const seat = this.currentCameraMode === 'jockey' ? 1 : this.currentCameraMode === 'follow' ? 0.8 : 0.45;
    const gain = o.metres ? 0.5 / (1 + (o.metres / 3) ** 2) : 0.95 * seat;
    // The caller talks most of the time, and the horse is still heard under him
    this.foley.breathe({ ...o, voice: this.voice(o.id), gain: gain * (0.55 + 0.45 * this.duckLevel) });
  }

  /** Sand or mud on the goggles. */
  public playGrit(size: number, mud: boolean) {
    if (this.audible) this.foley?.grit(size, mud, (mud ? 0.42 : 0.3) * this.duckLevel);
  }

  public playGoggles() {
    if (this.audible) this.foley?.goggles(0.5 * this.duckLevel);
  }

  /** Rain all around, and on the helmet when the picture is the rider's own. */
  public setRain(amount: number) {
    if (!this.foley) return;
    this.foley.rain(this.audible ? amount * this.duckLevel : 0, this.currentCameraMode === 'jockey');
  }

  /**
   * Organic equine nostril flutter/snort fired randomly every 4-8s or on explosive sprint surge.
   */
  public playHorseSnort(effort = 0.7, pan = 0) {
    const outBus = this.breathBus ?? this.sfxMasterGain;
    if (!this.ctx || !outBus || !this.noiseBuffer || this.muted || this.pausedSilenced) return;
    if (this.ctx.state !== 'running') return;

    const e = Math.max(0.25, Math.min(1.0, effort));
    if (this.samples?.playShot('snort', outBus, (0.1 + e * 0.22) * this.duckLevel, pan)) return;
    const t = this.ctx.currentTime + 0.012;
    const dur = 0.24 + e * 0.08;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const nasal = this.ctx.createBiquadFilter();
    nasal.type = 'bandpass';
    nasal.frequency.setValueAtTime(340 + e * 140, t);
    nasal.frequency.exponentialRampToValueAtTime(520 + e * 120, t + dur * 0.4);
    nasal.frequency.exponentialRampToValueAtTime(270, t + dur);
    nasal.Q.value = 3.1;

    const flutterOsc = this.ctx.createOscillator();
    flutterOsc.frequency.value = 24;
    const flutterDepth = this.ctx.createGain();
    flutterDepth.gain.value = 0.012 * e * this.duckLevel;

    const g = this.ctx.createGain();
    const peak = (0.03 + e * 0.03) * this.duckLevel;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    flutterOsc.connect(flutterDepth);
    flutterDepth.connect(g.gain);

    let panner: StereoPannerNode | null = null;
    src.connect(nasal);
    nasal.connect(g);
    if (typeof this.ctx.createStereoPanner === 'function') {
      panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.5, Math.min(0.5, pan));
      g.connect(panner);
      panner.connect(outBus);
    } else {
      g.connect(outBus);
    }
    src.onended = () => {
      src.disconnect();
      nasal.disconnect();
      g.disconnect();
      flutterDepth.disconnect();
      panner?.disconnect();
    };
    flutterOsc.start(t);
    flutterOsc.stop(t + dur + 0.02);
    src.start(t, Math.random() * 1.1, dur + 0.03);
  }

  /** A horse calling out: a short whinny in good spirits, a long wild neigh when it is frightened or fed up. */
  public playHorseCall(kind: 'whinny' | 'neigh', level = 1, pan = 0) {
    const outBus = this.breathBus ?? this.sfxMasterGain;
    if (!this.ctx || !outBus || this.muted || this.pausedSilenced || this.ctx.currentTime < this.nextCallAtSec) return;
    if (this.samples?.playShot(kind, outBus, (kind === 'whinny' ? 0.2 : 0.17) * level * this.duckLevel, pan)) this.nextCallAtSec = this.ctx.currentTime + 6;
  }

  /**
   * Subtle low-frequency leather saddle creak on lean shifts, cornering weight change, or sprint push.
   */
  public playSaddleCreak(intensity = 0.65) {
    const outBus = this.jockeyBus ?? this.sfxMasterGain;
    if (!this.ctx || !outBus || !this.noiseBuffer || this.muted || this.pausedSilenced) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (now - this.lastSaddleCreakSec < 0.72) return;
    this.lastSaddleCreakSec = now;

    const t = now + 0.01;
    const dur = 0.14;
    const scale = Math.max(0.2, Math.min(1.0, intensity)) * this.duckLevel;

    // Warm low-mid leather groan
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const startF = 118 + Math.random() * 24;
    osc.frequency.setValueAtTime(startF, t);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.76, t + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.055 * scale, t + 0.024);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(outBus);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + dur + 0.02);

    // Subtle leather fiber friction resonance
    const rub = this.ctx.createBufferSource();
    rub.buffer = this.noiseBuffer;
    const rubFilter = this.ctx.createBiquadFilter();
    rubFilter.type = 'bandpass';
    rubFilter.frequency.value = 460;
    rubFilter.Q.value = 4.2;
    const rubGain = this.ctx.createGain();
    rubGain.gain.setValueAtTime(0.0001, t);
    rubGain.gain.linearRampToValueAtTime(0.032 * scale, t + 0.03);
    rubGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    rub.connect(rubFilter);
    rubFilter.connect(rubGain);
    rubGain.connect(outBus);
    rub.onended = () => {
      rub.disconnect();
      rubFilter.disconnect();
      rubGain.disconnect();
    };
    rub.start(t, Math.random() * 1.4, dur + 0.02);
  }

  /**
   * Cartoon babble for speech bubbles: one vowel blip per syllable, no real words, so it needs no voice files.
   * `character` (0..1) keeps every jockey and horse recognisable by pitch.
   */
  public playBanterVoice(voice: 'jockey' | 'horse', character: number, text: string) {
    this.runWithRunningCtx(() => {
      const outBus = this.jockeyBus ?? this.sfxMasterGain;
      if (!this.ctx || !outBus) return;
      const vowels = text.toLocaleLowerCase('tr-TR').match(/[aeıioöuü]/g) ?? ['a'];
      const formants: Record<string, [number, number]> = {
        a: [760, 1250], e: [530, 1840], ı: [430, 1420], i: [300, 2250], o: [500, 880], ö: [440, 1500], u: [330, 760], ü: [300, 1750],
      };
      const base = voice === 'horse' ? 92 + character * 46 : 142 + character * 88;
      const step = voice === 'horse' ? 0.125 : 0.092;
      const n = Math.min(vowels.length, voice === 'horse' ? 13 : 18);
      const master = this.ctx.createGain();
      master.gain.value = voice === 'horse' ? 0.2 : 0.12;
      master.connect(outBus);
      let t = this.ctx.currentTime + 0.02;
      for (let i = 0; i < n; i++) {
        const [f1, f2] = formants[vowels[i]] ?? formants.a;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        const lift = 1 + 0.16 * Math.sin(i * 1.9 + character * 9) + (i === n - 1 && text.endsWith('?') ? 0.32 : 0);
        osc.frequency.setValueAtTime(base * lift, t);
        osc.frequency.exponentialRampToValueAtTime(base * lift * 0.88, t + step * 0.9);
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, t);
        env.gain.exponentialRampToValueAtTime(1, t + 0.014);
        env.gain.exponentialRampToValueAtTime(0.0001, t + step * 0.94);
        for (const [f, g] of [[f1, 1], [f2, 0.55]] as const) {
          const filter = this.ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = f * (voice === 'horse' ? 0.78 : 1);
          filter.Q.value = 5;
          const fg = this.ctx.createGain();
          fg.gain.value = g * 3;
          osc.connect(filter).connect(fg).connect(env);
        }
        env.connect(master);
        osc.start(t);
        osc.stop(t + step);
        osc.onended = () => env.disconnect();
        t += step * (0.9 + 0.2 * Math.random());
      }
      window.setTimeout(() => master.disconnect(), (n * step + 0.6) * 1000);
    });
  }

  /**
   * Crisp jockey whip swing + leather crop snap ("Kamçı Vur").
   */
  public playWhipCrack(gainScale = 1.0) {
    this.runWithRunningCtx(() => {
      const outBus = this.jockeyBus ?? this.sfxMasterGain;
      if (!this.ctx || !outBus || !this.noiseBuffer) return;
      const t = this.ctx.currentTime + 0.008;
      const pitchJitter = 0.92 + Math.random() * 0.16;
      const scale = Math.max(0.25, Math.min(1.15, gainScale)) * (0.86 + Math.random() * 0.22) * this.duckLevel;
      if (this.samples?.playShot('whip', outBus, 0.62 * scale)) return;

      // 1. Pre-snap air swish
      const swish = this.ctx.createBufferSource();
      swish.buffer = this.noiseBuffer;
      const swishFilter = this.ctx.createBiquadFilter();
      swishFilter.type = 'bandpass';
      swishFilter.frequency.setValueAtTime(950 * pitchJitter, t);
      swishFilter.frequency.exponentialRampToValueAtTime(2000 * pitchJitter, t + 0.055);
      swishFilter.Q.value = 1.8;
      const swishGain = this.ctx.createGain();
      swishGain.gain.setValueAtTime(0.0001, t);
      swishGain.gain.linearRampToValueAtTime(0.05 * scale, t + 0.036);
      swishGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
      swish.connect(swishFilter);
      swishFilter.connect(swishGain);
      swishGain.connect(outBus);
      swish.onended = () => {
        swish.disconnect();
        swishFilter.disconnect();
        swishGain.disconnect();
      };
      swish.start(t, Math.random() * 0.6, 0.09);

      // 2. Sharp leather crop transient crack + low-mid body slap at t + 0.044s
      const snapTime = t + 0.044;
      const snap = this.ctx.createBufferSource();
      snap.buffer = this.clapBuffer ?? this.noiseBuffer;
      snap.playbackRate.value = pitchJitter;
      const snapFilter = this.ctx.createBiquadFilter();
      snapFilter.type = 'bandpass';
      snapFilter.frequency.value = 1250;
      snapFilter.Q.value = 0.7;
      const snapGain = this.ctx.createGain();
      snapGain.gain.setValueAtTime(0.0001, snapTime);
      snapGain.gain.linearRampToValueAtTime(0.30 * scale, snapTime + 0.003);
      snapGain.gain.exponentialRampToValueAtTime(0.0001, snapTime + 0.072);
      snap.connect(snapFilter);
      snapFilter.connect(snapGain);
      snapGain.connect(outBus);
      snap.onended = () => {
        snap.disconnect();
        snapFilter.disconnect();
        snapGain.disconnect();
      };
      snap.start(snapTime, 0, 0.076);

      // 3. Weighty low-mid leather thwack impulse
      const slapOsc = this.ctx.createOscillator();
      slapOsc.type = 'triangle';
      slapOsc.frequency.setValueAtTime(210 * pitchJitter, snapTime);
      slapOsc.frequency.exponentialRampToValueAtTime(76, snapTime + 0.048);
      const slapGain = this.ctx.createGain();
      slapGain.gain.setValueAtTime(0.0001, snapTime);
      slapGain.gain.linearRampToValueAtTime(0.2 * scale, snapTime + 0.004);
      slapGain.gain.exponentialRampToValueAtTime(0.0001, snapTime + 0.052);
      slapOsc.connect(slapGain);
      slapGain.connect(outBus);
      slapOsc.onended = () => {
        slapOsc.disconnect();
        slapGain.disconnect();
      };
      slapOsc.start(snapTime);
      slapOsc.stop(snapTime + 0.058);
    });
  }

  private runWithRunningCtx(fn: () => void) {
    const ctx = this.ensureStarted();
    if (!ctx || this.muted || this.pausedSilenced) return;
    if (ctx.state === 'running') {
      fn();
    } else {
      ctx
        .resume()
        .then(() => {
          if (this.ctx?.state === 'running' && !this.muted && !this.pausedSilenced) fn();
        })
        .catch(() => {});
    }
  }

  /** Thunder rolling in from afar, a moment after its lightning. */
  public playThunder(delay = 1.3) {
    this.runWithRunningCtx(() => {
      if (!this.ctx || !this.crowdBus || !this.noiseBuffer) return;
      const t = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const low = this.ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.setValueAtTime(420, t);
      low.frequency.exponentialRampToValueAtTime(70, t + 3.4);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.12);
      g.gain.linearRampToValueAtTime(0.16, t + 0.7);
      g.gain.linearRampToValueAtTime(0.34, t + 1.1);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
      src.connect(low);
      low.connect(g);
      g.connect(this.crowdBus);
      src.onended = () => g.disconnect();
      src.start(t);
      src.stop(t + 4);
    });
  }

  public playGateBell() {
    this.runWithRunningCtx(() => {
      if (!this.ctx || !this.sfxMasterGain) return;
      // Steel flung open all along the row, the bell, and ten horses digging in
      if (this.samples?.playShot('start', this.sfxMasterGain, 0.95)) return;
      const t = this.ctx.currentTime + 0.015;

      // Authentic mechanical starting-gate steel latch clank & spring snap
      if (this.noiseBuffer) {
        const clank = this.ctx.createBufferSource();
        clank.buffer = this.noiseBuffer;
        const clankFilter = this.ctx.createBiquadFilter();
        clankFilter.type = 'bandpass';
        clankFilter.frequency.setValueAtTime(920, t);
        clankFilter.Q.value = 2.4;
        const clankGain = this.ctx.createGain();
        clankGain.gain.setValueAtTime(0.0001, t);
        clankGain.gain.linearRampToValueAtTime(0.14 * this.duckLevel, t + 0.005);
        clankGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
        clank.connect(clankFilter);
        clankFilter.connect(clankGain);
        clankGain.connect(this.sfxMasterGain);
        clank.onended = () => {
          clank.disconnect();
          clankFilter.disconnect();
          clankGain.disconnect();
        };
        clank.start(t, Math.random() * 0.4, 0.11);
      }

      const latchPing = this.ctx.createOscillator();
      latchPing.type = 'triangle';
      latchPing.frequency.setValueAtTime(420, t);
      latchPing.frequency.exponentialRampToValueAtTime(260, t + 0.085);
      const latchGain = this.ctx.createGain();
      latchGain.gain.setValueAtTime(0.0001, t);
      latchGain.gain.linearRampToValueAtTime(0.16 * this.duckLevel, t + 0.004);
      latchGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      latchPing.connect(latchGain);
      latchGain.connect(this.sfxMasterGain);
      latchPing.onended = () => {
        latchPing.disconnect();
        latchGain.disconnect();
      };
      latchPing.start(t);
      latchPing.stop(t + 0.12);

      // Bronze starting bell harmonics
      for (const freq of [587, 880, 1174]) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t + 0.01);
        g.gain.setValueAtTime(0.0001, t + 0.01);
        g.gain.linearRampToValueAtTime(0.07, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.58);
        osc.connect(g);
        g.connect(this.sfxMasterGain);
        osc.onended = () => {
          osc.disconnect();
          g.disconnect();
        };
        osc.start(t + 0.01);
        osc.stop(t + 0.61);
      }
    });
  }

  public playRhythmCue(quality: 'early' | 'short' | 'good' | 'perfect') {
    this.runWithRunningCtx(() => {
      if (!this.ctx || !this.sfxMasterGain) return;
      const t = this.ctx.currentTime + 0.012;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const f = quality === 'perfect' ? 660 : quality === 'good' ? 520 : quality === 'short' ? 400 : 280;
      osc.frequency.setValueAtTime(f, t);
      if (quality === 'perfect') {
        osc.frequency.exponentialRampToValueAtTime(880, t + 0.09);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.07, t + 0.016);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      osc.connect(g);
      g.connect(this.sfxMasterGain);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(t);
      osc.stop(t + 0.165);
    });
  }

  /** Wooden tick of a stroke in time, a step higher for every one in a row; a dull one when it is not. */
  public playStroke(quality: 'perfect' | 'good' | 'miss', combo: number) {
    if (!this.ctx || !this.sfxMasterGain || this.muted || this.pausedSilenced || this.ctx.state !== 'running') return;
    const base = quality === 'perfect' ? 392 * Math.pow(2, [0, 2, 4, 7, 9][Math.max(0, Math.min(4, combo - 1))] / 12) : quality === 'good' ? 330 : 130;
    this.thump(base, base * 0.98, quality === 'miss' ? 0.05 : 0.045, quality === 'perfect' ? 0.14 : 0.08, 0.008, 'triangle');
  }

  /** The ring is full: three rising notes, and the pulse under them. */
  public playDeepBreath() {
    if (!this.ctx || !this.sfxMasterGain || this.muted || this.pausedSilenced || this.ctx.state !== 'running') return;
    [392, 523, 784].forEach((f, i) => this.thump(f, f * 1.01, 0.05 + 0.012 * i, 0.16 + 0.12 * i, 0.01 + i * 0.075, 'triangle'));
    this.playSprintWhoosh();
    this.playHeartbeat(1.3);
  }

  /** The rider's own pulse, for the moments when it counts. */
  public playHeartbeat(strength = 1) {
    if (!this.ctx || !this.sfxMasterGain || this.muted || this.pausedSilenced || this.ctx.state !== 'running') return;
    this.thump(74, 42, 0.2 * strength, 0.13, 0.01, 'sine');
    this.thump(62, 38, 0.13 * strength, 0.15, 0.19, 'sine');
  }

  private thump(from: number, to: number, gain: number, seconds: number, delay: number, type: OscillatorType) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(g);
    g.connect(this.sfxMasterGain!);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  public playSprintWhoosh() {
    this.runWithRunningCtx(() => {
      if (!this.ctx || !this.sfxMasterGain || !this.noiseBuffer) return;
      const t = this.ctx.currentTime + 0.014;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(320, t);
      filter.frequency.exponentialRampToValueAtTime(1180, t + 0.24);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.07);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxMasterGain);
      src.onended = () => {
        src.disconnect();
        filter.disconnect();
        g.disconnect();
      };
      src.start(t, 0.2, 0.48);
    });
  }

  /** A stall door falling shut: a padded thump and the bolt dropping after it. */
  public playLatch(level = 1) {
    if (!this.ctx || !this.sfxMasterGain || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.01;
    for (const [at, freq, q, len, peak] of [[0, 170, 1.1, 0.09, 0.62], [0.015, 640, 2.4, 0.06, 0.24], [0.085, 2150, 7, 0.05, 0.3], [0.13, 3100, 9, 0.035, 0.16]]) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq * (0.95 + Math.random() * 0.1);
      f.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(peak * level, t + at);
      g.gain.exponentialRampToValueAtTime(0.0005, t + at + len * 2.4);
      src.connect(f).connect(g).connect(this.sfxMasterGain);
      src.onended = () => g.disconnect();
      src.start(t + at, Math.random(), len * 2.6);
    }
  }

  /** Mirror slap and shutter of the photo-finish camera. */
  public playPhotoShutter() {
    if (!this.ctx || !this.sfxMasterGain || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.01;
    for (const [at, freq, len, peak] of [[0, 1900, 0.018, 0.24], [0.05, 1200, 0.03, 0.3], [0.13, 2300, 0.014, 0.16]]) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = 1.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(peak, t + at);
      g.gain.exponentialRampToValueAtTime(0.0005, t + at + len * 2.4);
      src.connect(f).connect(g).connect(this.sfxMasterGain);
      src.onended = () => g.disconnect();
      src.start(t + at, Math.random(), len * 2.6);
    }
  }

  public playReinCue() {
    this.runWithRunningCtx(() => {
      const outBus = this.jockeyBus ?? this.sfxMasterGain;
      if (!this.ctx || !outBus) return;
      const t = this.ctx.currentTime + 0.01;

      // 1. Tactile leather rein pull
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, t);
      osc.frequency.exponentialRampToValueAtTime(195, t + 0.055);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.105 * this.duckLevel, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.072);
      osc.connect(g);
      g.connect(outBus);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(t);
      osc.stop(t + 0.08);

      // 2. Subtle bridle metal bit-ring click
      const bitOsc = this.ctx.createOscillator();
      const bitGain = this.ctx.createGain();
      bitOsc.type = 'sine';
      bitOsc.frequency.setValueAtTime(2950 + Math.random() * 240, t + 0.008);
      bitOsc.frequency.exponentialRampToValueAtTime(1820, t + 0.032);
      bitGain.gain.setValueAtTime(0.0001, t + 0.008);
      bitGain.gain.linearRampToValueAtTime(0.008 * this.duckLevel, t + 0.011);
      bitGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);
      bitOsc.connect(bitGain);
      bitGain.connect(outBus);
      bitOsc.onended = () => {
        bitOsc.disconnect();
        bitGain.disconnect();
      };
      bitOsc.start(t + 0.008);
      bitOsc.stop(t + 0.042);

      // 3. Companion leather saddle tension creak
      this.playSaddleCreak(0.55);
    });
  }

  public stopAll() {
    this.pausedSilenced = true;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.sfxMasterGain?.gain.setTargetAtTime(0.0001, now, 0.03);
      this.windGain?.gain.setTargetAtTime(0.0001, now, 0.03);
    }
  }
}

/**
 * MenuMusicEngine: Powerful cinematic orchestral soundtrack for the opening sequence
 * and main menus — deep cello/sub-bass, French horn brass swells, driving heroic
 * ostinato strings, timpani impacts, and concert-hall stereo ambience.
 */
export class MenuMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timerId: number | null = null;
  private active = false;
  private masterVolume = 0.8;
  private mood: 'intro' | 'title' | 'hub' | 'map' | 'stable' | 'training' | 'results' = 'title';
  private chordIndex = 0;
  /** The menu takes turns: the recorded theme first, then the orchestra, and round again. */
  private turn: 'theme' | 'orchestra' = 'theme';
  private theme: AudioBufferSourceNode | null = null;
  private themeGain: GainNode | null = null;
  private themeBuffer: Promise<AudioBuffer | null> | null = null;
  private barsLeft = SYNTH_BARS;

  // Heroic D-minor / F-major cinematic stadium chord cycle (4-bar dramatic progression)
  private readonly progression: {
    bass: number;
    fifth: number;
    brass: number[];
    pad: number[];
    arp: number[];
    timpaniBeat: boolean;
  }[] = [
    {
      // Bar 1: Dm (add9) — Noble gravity
      bass: 73.42, // D2
      fifth: 110.0, // A2
      brass: [146.83, 220.0, 293.66], // D3, A3, D4
      pad: [293.66, 329.63, 349.23, 440.0], // D4, E4, F4, A4
      arp: [293.66, 440.0, 523.25, 440.0, 349.23, 440.0, 587.33, 440.0],
      timpaniBeat: true,
    },
    {
      // Bar 2: Bbmaj7 — Sweeping horizon lift
      bass: 58.27, // Bb1
      fifth: 87.31, // F2
      brass: [116.54, 174.61, 293.66], // Bb2, F3, D4
      pad: [233.08, 293.66, 349.23, 440.0], // Bb3, D4, F4, A4
      arp: [293.66, 349.23, 440.0, 587.33, 440.0, 349.23, 523.25, 440.0],
      timpaniBeat: false,
    },
    {
      // Bar 3: Csus4 -> C — Anthemic championship surge
      bass: 65.41, // C2
      fifth: 98.0, // G2
      brass: [130.81, 196.0, 261.63, 329.63], // C3, G3, C4, E4
      pad: [261.63, 329.63, 392.0, 523.25], // C4, E4, G4, C5
      arp: [261.63, 392.0, 523.25, 392.0, 329.63, 392.0, 587.33, 523.25],
      timpaniBeat: true,
    },
    {
      // Bar 4: Gm9 -> A7sus4 — Dramatic tension & resolve back to Dm
      bass: 55.0, // A1
      fifth: 82.41, // E2
      brass: [110.0, 164.81, 220.0, 329.63], // A2, E3, A3, E4
      pad: [220.0, 293.66, 329.63, 440.0], // A3, D4, E4, A4
      arp: [220.0, 329.63, 440.0, 349.23, 329.63, 440.0, 554.37, 440.0],
      timpaniBeat: true,
    },
  ];

  // Sweeping Em / G / C / D Grand Tour Anatolian Map Theme (adventurous & dignified)
  private readonly mapProgression: {
    bass: number;
    fifth: number;
    brass: number[];
    pad: number[];
    arp: number[];
    timpaniBeat: boolean;
  }[] = [
    {
      bass: 82.41, // E2
      fifth: 123.47, // B2
      brass: [164.81, 246.94, 329.63], // E3, B3, E4
      pad: [246.94, 329.63, 392.0, 493.88], // B3, E4, G4, B4
      arp: [329.63, 392.0, 493.88, 659.25, 493.88, 392.0, 587.33, 493.88],
      timpaniBeat: true,
    },
    {
      bass: 65.41, // C2
      fifth: 98.0, // G2
      brass: [130.81, 196.0, 329.63],
      pad: [261.63, 329.63, 392.0, 493.88],
      arp: [261.63, 392.0, 493.88, 659.25, 587.33, 493.88, 392.0, 493.88],
      timpaniBeat: false,
    },
    {
      bass: 98.0, // G2
      fifth: 146.83, // D3
      brass: [196.0, 293.66, 392.0],
      pad: [246.94, 293.66, 392.0, 493.88],
      arp: [293.66, 392.0, 493.88, 587.33, 659.25, 587.33, 493.88, 392.0],
      timpaniBeat: true,
    },
    {
      bass: 73.42, // D2
      fifth: 110.0, // A2
      brass: [146.83, 220.0, 293.66, 369.99],
      pad: [220.0, 293.66, 369.99, 440.0],
      arp: [293.66, 369.99, 440.0, 587.33, 523.25, 440.0, 369.99, 440.0],
      timpaniBeat: true,
    },
  ];

  // Warm Intimate Stable / Paddock Acoustic Theme (Am / F / C / G — calm & noble)
  private readonly stableProgression: {
    bass: number;
    fifth: number;
    brass: number[];
    pad: number[];
    arp: number[];
    timpaniBeat: boolean;
  }[] = [
    {
      bass: 55.0, // A1
      fifth: 82.41, // E2
      brass: [164.81, 220.0, 261.63],
      pad: [220.0, 261.63, 329.63, 392.0],
      arp: [220.0, 329.63, 392.0, 440.0, 523.25, 440.0, 329.63, 392.0],
      timpaniBeat: false,
    },
    {
      bass: 87.31, // F2
      fifth: 130.81, // C3
      brass: [174.61, 220.0, 329.63],
      pad: [220.0, 261.63, 349.23, 440.0],
      arp: [261.63, 349.23, 440.0, 523.25, 440.0, 349.23, 261.63, 349.23],
      timpaniBeat: false,
    },
    {
      bass: 65.41, // C2
      fifth: 98.0, // G2
      brass: [130.81, 196.0, 261.63],
      pad: [261.63, 329.63, 392.0, 493.88],
      arp: [261.63, 329.63, 392.0, 523.25, 493.88, 392.0, 329.63, 392.0],
      timpaniBeat: false,
    },
    {
      bass: 98.0, // G2
      fifth: 146.83, // D3
      brass: [146.83, 196.0, 246.94],
      pad: [246.94, 293.66, 392.0, 440.0],
      arp: [246.94, 293.66, 392.0, 440.0, 392.0, 293.66, 329.63, 246.94],
      timpaniBeat: true,
    },
  ];

  // Energetic F#m / D / A / E Conditioning & Training Rhythm
  private readonly trainingProgression: {
    bass: number;
    fifth: number;
    brass: number[];
    pad: number[];
    arp: number[];
    timpaniBeat: boolean;
  }[] = [
    {
      bass: 92.5, // F#2
      fifth: 138.59, // C#3
      brass: [185.0, 277.18, 369.99],
      pad: [220.0, 277.18, 369.99, 440.0],
      arp: [369.99, 440.0, 554.37, 440.0, 369.99, 554.37, 659.25, 554.37],
      timpaniBeat: true,
    },
    {
      bass: 73.42, // D2
      fifth: 110.0, // A2
      brass: [146.83, 220.0, 293.66],
      pad: [220.0, 293.66, 369.99, 440.0],
      arp: [293.66, 369.99, 440.0, 587.33, 440.0, 369.99, 554.37, 440.0],
      timpaniBeat: true,
    },
    {
      bass: 55.0, // A1
      fifth: 82.41, // E2
      brass: [110.0, 164.81, 277.18, 329.63],
      pad: [220.0, 277.18, 329.63, 440.0],
      arp: [329.63, 440.0, 554.37, 659.25, 554.37, 440.0, 329.63, 440.0],
      timpaniBeat: true,
    },
    {
      bass: 82.41, // E2
      fifth: 123.47, // B2
      brass: [164.81, 246.94, 329.63, 415.3],
      pad: [246.94, 329.63, 415.3, 493.88],
      arp: [329.63, 415.3, 493.88, 659.25, 554.37, 493.88, 415.3, 493.88],
      timpaniBeat: true,
    },
  ];

  private calmGain: GainNode | null = null;

  /** After the race the orchestra rests and a slow piano loop plays instead. */
  private updateCalm() {
    if (!this.ctx || !this.masterGain) return;
    const on = this.active && this.mood === 'results';
    if (!this.calmGain) {
      if (!on) return;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.masterGain);
      this.calmGain = gain;
      const ctx = this.ctx;
      void loadAudio(ctx, calmUrl).then((buffer) => {
        if (!buffer) return;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.loopStart = LOOP_PAD / 2;
        src.loopEnd = LOOP_PAD / 2 + CALM_SEC;
        src.connect(gain);
        src.start(0, LOOP_PAD / 2);
      });
    }
    this.calmGain.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, on ? 1.2 : 0.3);
  }

  private ensureContext(): AudioContext | null {
    const sharedCtx = acquireSharedAudioContext();
    if (!sharedCtx) return null;
    if (!this.ctx || this.ctx !== sharedCtx) {
      this.ctx = sharedCtx;

      this.filterNode = this.ctx.createBiquadFilter();
      this.filterNode.type = 'lowpass';
      this.filterNode.frequency.value = 3400;
      this.filterNode.Q.value = 0.7;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 16;
      this.compressor.ratio.value = 3.2;
      this.compressor.attack.value = 0.012;
      this.compressor.release.value = 0.22;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;

      this.dryGain = this.ctx.createGain();
      this.dryGain.gain.value = 0.80;
      this.wetGain = this.ctx.createGain();
      this.wetGain.gain.value = 0.36;

      // Concert-hall stereo reflection loop (warm lowpassed dual delay)
      const delayL = this.ctx.createDelay(1.0);
      const delayR = this.ctx.createDelay(1.0);
      delayL.delayTime.value = 0.24;
      delayR.delayTime.value = 0.37;

      const hallDamp = this.ctx.createBiquadFilter();
      hallDamp.type = 'lowpass';
      hallDamp.frequency.value = 1550;

      const fbL = this.ctx.createGain();
      const fbR = this.ctx.createGain();
      fbL.gain.value = 0.32;
      fbR.gain.value = 0.28;

      this.filterNode.connect(this.dryGain);
      this.dryGain.connect(this.compressor);

      this.filterNode.connect(delayL);
      delayL.connect(hallDamp);
      hallDamp.connect(this.wetGain);
      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayL);
      delayR.connect(this.wetGain);

      this.wetGain.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // A finished recording needs neither the hall echo nor the filter of the live orchestra
      this.themeGain = this.ctx.createGain();
      this.themeGain.gain.value = THEME_LEVEL;
      this.themeGain.connect(this.masterGain);
      this.theme = null;
      this.themeBuffer = null;

      // Build soft filtered noise buffer for orchestral cymbal/air swells & timpani transient
      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * 2.0);
      const nBuf = this.ctx.createBuffer(1, len, sampleRate);
      const data = nBuf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = nBuf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getTargetGain(): number {
    if (!this.active || this.masterVolume <= 0.01) return 0.0001;
    const moodMult =
      this.mood === 'title'
        ? 0.27
        : this.mood === 'intro'
          ? 0.28
          : this.mood === 'results'
            ? 0.24
            : this.mood === 'map'
              ? 0.23
              : this.mood === 'training'
                ? 0.22
                : this.mood === 'stable'
                  ? 0.20
                  : 0.21;
    return moodMult * this.masterVolume;
  }

  private stopTheme() {
    const src = this.theme;
    if (!src || !this.ctx) return;
    this.theme = null;
    src.onended = null;
    // The gain of the whole menu is fading out by then
    src.stop(this.ctx.currentTime + 0.9);
  }

  private playTheme() {
    const ctx = this.ctx;
    if (!ctx || this.theme) return;
    this.themeBuffer ??= loadAudio(ctx, themeUrl);
    void this.themeBuffer.then((buffer) => {
      if (this.theme || this.turn !== 'theme' || !this.active || this.mood === 'results' || this.timerId === null) return;
      if (!buffer || !this.themeGain) {
        // Without the recording the orchestra plays on its own
        this.turn = 'orchestra';
        this.barsLeft = SYNTH_BARS;
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.themeGain);
      src.onended = () => {
        this.theme = null;
        this.turn = 'orchestra';
        this.barsLeft = SYNTH_BARS;
      };
      src.start();
      this.theme = src;
    });
  }

  /** One step of the menu music, every bar. */
  private tick() {
    if (!this.active || !this.ctx || this.ctx.state !== 'running') return;
    if (this.mood === 'results') {
      this.stopTheme();
      return;
    }
    if (this.turn === 'theme') {
      this.playTheme();
      return;
    }
    this.triggerCinematicBar();
    this.barsLeft -= 1;
    if (this.barsLeft <= 0) this.turn = 'theme';
  }

  public isRunning(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  public setMood(
    mood: 'intro' | 'title' | 'hub' | 'map' | 'stable' | 'training' | 'results'
  ) {
    if (mood !== this.mood) {
      if (mood === 'results' || mood === 'map' || mood === 'stable' || mood === 'training') {
        this.chordIndex = 0;
      }
    }
    this.mood = mood;
    this.updateCalm();
    if (mood === 'results') this.stopTheme();
    if (this.ctx && this.filterNode && this.masterGain && this.active && this.ctx.state === 'running') {
      const targetCutoff =
        mood === 'stable' ? 2250 : mood === 'training' ? 4000 : mood === 'map' ? 3600 : 3400;
      this.filterNode.frequency.setTargetAtTime(targetCutoff, this.ctx.currentTime, 0.4);
      this.masterGain.gain.setTargetAtTime(this.getTargetGain(), this.ctx.currentTime, 0.45);
    }
  }

  public unlock() {
    unlockSharedAudioContext();
    if (!this.active) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const onReady = () => {
      if (!this.active || !this.ctx || !this.masterGain) return;
      this.masterGain.gain.setTargetAtTime(this.getTargetGain(), this.ctx.currentTime, 0.25);
      this.startLoop();
    };
    if (ctx.state === 'running') {
      onReady();
    } else {
      ctx.resume().then(onReady).catch(() => {});
    }
  }

  /**
   * Dramatic orchestral impact & rising brass crest for the opening logo/title animation.
   */
  public playIntroStinger(masterVolume: number) {
    this.masterVolume = Math.max(0, Math.min(1, masterVolume));
    if (this.masterVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.filterNode || !this.masterGain) return;

    const trigger = () => {
      if (!this.ctx || !this.filterNode || !this.masterGain) return;
      const now = this.ctx.currentTime + 0.03;
      this.masterGain.gain.setTargetAtTime(Math.max(this.getTargetGain(), 0.24 * this.masterVolume), now, 0.12);

      // Deep cinematic sub-drop boom
      const boomOsc = this.ctx.createOscillator();
      const boomGain = this.ctx.createGain();
      boomOsc.type = 'sine';
      boomOsc.frequency.setValueAtTime(118, now);
      boomOsc.frequency.exponentialRampToValueAtTime(38, now + 0.72);
      boomGain.gain.setValueAtTime(0.0001, now);
      boomGain.gain.linearRampToValueAtTime(0.65, now + 0.025);
      boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.85);
      boomOsc.connect(boomGain);
      boomGain.connect(this.filterNode);
      boomOsc.start(now);
      boomOsc.stop(now + 1.9);

      // Heroic brass fifth swell (D2 - A2 - D3 - A3 - F4)
      [73.42, 110.0, 146.83, 220.0, 349.23].forEach((freq, i) => {
        if (!this.ctx || !this.filterNode) return;
        const osc = this.ctx.createOscillator();
        const voiceFilter = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();

        osc.type = i < 2 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime(i % 2 === 0 ? -4 : 4, now);

        voiceFilter.type = 'lowpass';
        voiceFilter.frequency.setValueAtTime(260, now);
        voiceFilter.frequency.exponentialRampToValueAtTime(1950, now + 0.75);
        voiceFilter.frequency.exponentialRampToValueAtTime(640, now + 2.6);

        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(i < 2 ? 0.22 : 0.14, now + 0.35 + i * 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);

        osc.connect(voiceFilter);
        voiceFilter.connect(g);
        g.connect(this.filterNode);
        osc.start(now);
        osc.stop(now + 2.9);
      });

      // Shimmering cymbal crest
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2400, now);
        bp.Q.value = 0.85;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.0001, now);
        ng.gain.linearRampToValueAtTime(0.11, now + 0.45);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
        src.connect(bp);
        bp.connect(ng);
        ng.connect(this.filterNode);
        src.start(now);
        src.stop(now + 2.25);
      }
    };

    if (ctx.state === 'running') {
      trigger();
    } else {
      ctx.resume().then(trigger).catch(() => {});
    }
  }

  public setState(
    inMenu: boolean,
    masterVolume: number,
    mood?: 'intro' | 'title' | 'hub' | 'map' | 'stable' | 'training' | 'results'
  ) {
    this.active = inMenu;
    this.masterVolume = Math.max(0, Math.min(1, masterVolume));
    if (mood) {
      if (mood !== this.mood && (mood === 'results' || mood === 'map' || mood === 'stable' || mood === 'training')) {
        this.chordIndex = 0;
      }
      this.mood = mood;
    }
    this.updateCalm();

    if (!inMenu) {
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.25);
      }
      if (this.timerId !== null) {
        window.clearInterval(this.timerId);
        this.timerId = null;
        // The next visit to the menu opens with the other music
        this.turn = this.turn === 'theme' ? 'orchestra' : 'theme';
        this.barsLeft = SYNTH_BARS;
        this.stopTheme();
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.updateCalm();
    if (this.mood === 'results') this.stopTheme();
    this.masterGain.gain.setTargetAtTime(this.getTargetGain(), ctx.currentTime, 0.45);
    if (ctx.state === 'running') {
      this.startLoop();
    } else {
      ctx
        .resume()
        .then(() => {
          if (this.active && this.ctx && this.ctx.state === 'running' && this.masterGain) {
            this.masterGain.gain.setTargetAtTime(this.getTargetGain(), this.ctx.currentTime, 0.45);
            this.startLoop();
          }
        })
        .catch(() => {});
    }
  }

  private startLoop() {
    if (this.timerId !== null) return;
    this.timerId = window.setInterval(() => this.tick(), 2800);
    this.tick();
  }

  private triggerTimpani(time: number, accent = 1.0) {
    if (!this.ctx || !this.filterNode) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(112, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.38);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.42 * accent, time + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.85);

    osc.connect(g);
    g.connect(this.filterNode);
    osc.start(time);
    osc.stop(time + 0.9);

    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.0001, time);
      ng.gain.linearRampToValueAtTime(0.11 * accent, time + 0.006);
      ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
      nSrc.connect(lp);
      lp.connect(ng);
      ng.connect(this.filterNode);
      nSrc.onended = () => {
        nSrc.disconnect();
        lp.disconnect();
        ng.disconnect();
      };
      nSrc.start(time);
      nSrc.stop(time + 0.16);
    }
  }

  private triggerCinematicBar() {
    if (!this.ctx || !this.filterNode || !this.active || this.mood === 'results') return;
    if (this.ctx.state !== 'running') return;

    const activeProg =
      this.mood === 'map'
        ? this.mapProgression
        : this.mood === 'stable'
          ? this.stableProgression
          : this.mood === 'training'
            ? this.trainingProgression
            : this.progression;
    const bar = activeProg[this.chordIndex % activeProg.length];
    const barNum = this.chordIndex;
    this.chordIndex += 1;

    const isStableMood = this.mood === 'stable';
    const isTrainingMood = this.mood === 'training';
    const now = this.ctx.currentTime + 0.04;
    const barDur = 2.8;
    const tailDur = 3.45;

    // 1. Deep Sub-Bass & Cello Octave Anchor
    [bar.bass, bar.fifth].forEach((freq, idx) => {
      if (!this.ctx || !this.filterNode) return;
      const subOsc = this.ctx.createOscillator();
      const celloOsc = this.ctx.createOscillator();
      const celloFilter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(freq, now);

      celloOsc.type = isStableMood ? 'triangle' : 'sawtooth';
      celloOsc.frequency.setValueAtTime(freq * 2, now);
      celloOsc.detune.setValueAtTime(idx === 0 ? -4 : 4, now);

      celloFilter.type = 'lowpass';
      celloFilter.frequency.setValueAtTime(isStableMood ? 190 : 220, now);
      celloFilter.frequency.linearRampToValueAtTime(
        isStableMood ? 520 : 740,
        now + 0.95
      );
      celloFilter.frequency.linearRampToValueAtTime(280, now + tailDur);

      const peak =
        idx === 0
          ? isStableMood
              ? 0.20
              : 0.28
          : isStableMood
            ? 0.13
            : 0.16;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.28);
      g.gain.setValueAtTime(peak * 0.85, now + barDur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, now + tailDur);

      subOsc.connect(g);
      celloOsc.connect(celloFilter);
      celloFilter.connect(g);
      g.connect(this.filterNode);

      subOsc.start(now);
      celloOsc.start(now);
      subOsc.stop(now + tailDur + 0.05);
      celloOsc.stop(now + tailDur + 0.05);
    });

    // 2. Warm French Horn / Celebratory Brass Swells (attenuated in peaceful stable mood)
    const brassScale = isStableMood ? 0.55 : isTrainingMood ? 0.88 : 1.0;
    bar.brass.forEach((freq, idx) => {
      if (!this.ctx || !this.filterNode) return;
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      const hornFilter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      oscA.type = isStableMood ? 'triangle' : 'sawtooth';
      oscB.type = isStableMood ? 'triangle' : 'sawtooth';
      oscA.frequency.setValueAtTime(freq, now);
      oscB.frequency.setValueAtTime(freq, now);
      oscA.detune.setValueAtTime(-5.5, now);
      oscB.detune.setValueAtTime(5.5, now);

      hornFilter.type = 'lowpass';
      hornFilter.Q.value = 1.05;
      hornFilter.frequency.setValueAtTime(250, now);
      hornFilter.frequency.exponentialRampToValueAtTime(
        isStableMood ? 920 : 1480,
        now + 1.05
      );
      hornFilter.frequency.exponentialRampToValueAtTime(520, now + tailDur);

      const peak = (0.064 - idx * 0.007) * brassScale;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(Math.max(0.016, peak), now + 0.52);
      g.gain.exponentialRampToValueAtTime(0.0001, now + tailDur);

      oscA.connect(hornFilter);
      oscB.connect(hornFilter);
      hornFilter.connect(g);
      g.connect(this.filterNode);

      oscA.onended = () => {
        oscA.disconnect();
        oscB.disconnect();
        hornFilter.disconnect();
        g.disconnect();
      };
      oscA.start(now);
      oscB.start(now);
      oscA.stop(now + tailDur + 0.05);
      oscB.stop(now + tailDur + 0.05);
    });

    // 3. Lush Upper Strings / Choir Pad
    bar.pad.forEach((freq, idx) => {
      if (!this.ctx || !this.filterNode) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime(idx % 2 === 0 ? 3.5 : -3.5, now);

      const delay = idx * 0.06;
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime(
        isStableMood ? 0.082 : 0.068,
        now + delay + 0.65
      );
      g.gain.exponentialRampToValueAtTime(0.0001, now + tailDur);

      osc.connect(g);
      g.connect(this.filterNode);
      osc.start(now + delay);
      osc.stop(now + tailDur + 0.05);
    });

    // 4. Driving Equestrian String Ostinato / Harp Plucks / Bright Chimes
    const stepDur = barDur / bar.arp.length;
    bar.arp.forEach((freq, stepIdx) => {
      if (!this.ctx || !this.filterNode) return;
      const stepTime = now + stepIdx * stepDur;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = isStableMood ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, stepTime);

      const accent = stepIdx % 2 === 0 ? 1.0 : 0.72;
      const ostinatoLevel = isTrainingMood ? 0.084 : isStableMood ? 0.066 : 0.068;
      g.gain.setValueAtTime(0.0001, stepTime);
      g.gain.linearRampToValueAtTime(ostinatoLevel * accent, stepTime + 0.018);
      g.gain.exponentialRampToValueAtTime(
        0.0001,
        stepTime + stepDur * (isStableMood ? 1.5 : 1.15)
      );

      osc.connect(g);
      g.connect(this.filterNode);
      osc.start(stepTime);
      osc.stop(stepTime + stepDur * 1.55);
    });

    // 5. Cinematic Timpani Pulse (steady training cadence, lighter celebration in results)
    if (bar.timpaniBeat) {
      this.triggerTimpani(now, isStableMood ? 0.42 : 0.95);
    }
    if (isTrainingMood) {
      this.triggerTimpani(now + barDur * 0.5, 0.68);
    } else if (!isStableMood && barNum % 4 === 3) {
      this.triggerTimpani(now + barDur * 0.5, 0.65);
      this.triggerTimpani(now + barDur * 0.75, 0.85);
    }
  }
}

/**
 * Tactile console UI feedback click/confirm/back tones synchronized with the shared WebAudio context.
 */
export function playUiSound(
  kind: 'nav' | 'confirm' | 'back' | 'tab' = 'nav',
  masterVolume = 0.75,
  muted = false
) {
  if (muted || masterVolume <= 0.02) return;
  const ctx = unlockSharedAudioContext();
  if (!ctx) return;

  const fire = () => {
    if (ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.005;
    const vol = Math.min(0.18, 0.11 * masterVolume);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();

    if (kind === 'confirm') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(780, t + 0.085);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * 1.15, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    } else if (kind === 'back') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(260, t + 0.07);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * 0.9, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.095);
    } else if (kind === 'tab') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, t);
      osc.frequency.exponentialRampToValueAtTime(740, t + 0.045);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * 0.72, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.065);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(480, t);
      osc.frequency.exponentialRampToValueAtTime(590, t + 0.055);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * 0.85, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.08);
    }
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
  };

  if (ctx.state === 'running') {
    fire();
  } else {
    ctx.resume().then(fire).catch(() => {});
  }
}

export const menuMusicEngine = new MenuMusicEngine();
