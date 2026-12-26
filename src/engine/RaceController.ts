import { Camera, Vector3 } from 'three';
import {
  CommentaryEvent,
  GameSettings,
  HorseSimState,
  PlayerInputState,
  RaceResultSummary,
} from '../types/game';
import {
  CommentaryEngine,
  SpatialAudioEngine,
} from './AudioEngine';
import { CameraDirector } from './CameraDirector';
import { RaceSimulationEngine } from './RaceSimulationEngine';

const _dir = new Vector3();

/**
 * RaceController: Central race runtime orchestrator binding physics simulation,
 * speed-layered gallop audio, CrowdAtmosphere (rising last-400m stadium cheers),
 * and CommentaryEngine (preloaded + frequent situational Turkish announcements).
 */
export class RaceController {
  public readonly sim: RaceSimulationEngine;
  public readonly audio: SpatialAudioEngine;
  public readonly commentary: CommentaryEngine;

  private gateBellPlayed = false;
  private lastRhythmSeq = 0;
  private lastSprintSeq = 0;
  private lastReinSeq = 0;
  private lastContactSeq = 0;
  private lastWeatherSeq = 0;
  private lastPhotoProxSeq = 0;
  private preloadTriggered = false;
  private resultsSilenced = false;
  private playerBreathCounter = 0;
  private prevPlayerLean = 0.58;
  private readonly listenerPos = { x: 0, y: 2, z: 0 };
  private readonly listenerForward = { x: 0, y: 0, z: -1 };

  constructor(params: {
    sim: RaceSimulationEngine;
    audio: SpatialAudioEngine;
    settings: GameSettings;
    onCommentary: (ev: CommentaryEvent) => void;
    onVoiceError?: (msg: string | null) => void;
  }) {
    this.sim = params.sim;
    this.audio = params.audio;
    this.commentary = new CommentaryEngine();
    this.commentary.attachAudioEngine(this.audio);
    this.commentary.enabled = params.settings.commentaryEnabled;
    this.commentary.voiceEnabled = false;
    this.commentary.onCommentary = params.onCommentary;
    this.commentary.onSpeakingChange = (speaking) => this.audio.setCommentaryDucking(speaking);
    this.commentary.onVoiceError = params.onVoiceError;
  }

  public syncSettings(settings: GameSettings, muted: boolean) {
    this.audio.setVolumes(settings.masterVolume, settings.crowdVolume, muted);
    this.commentary.enabled = settings.commentaryEnabled;
    this.commentary.voiceEnabled = false;
    void this.preloadTriggered;
  }

  public stepFixed(
    dt: number,
    input: PlayerInputState,
    camDirector: CameraDirector,
    vibrationEnabled: boolean
  ) {
    this.sim.step(dt, input);

    // 1. Gate bell + Start Gate Reflex launch commentary
    if (this.sim.events.gateOpened && !this.gateBellPlayed) {
      this.gateBellPlayed = true;
      this.audio.playGateBell();
      this.commentary.notifyStartGateReflex(
        this.sim.events.gateReflexQuality,
        this.sim.getPlayerHorse(),
        this.sim.getLeader(),
        this.sim.raceTimeSec
      );
    }

    // 2. Rhythm cues & commentary
    if (this.sim.events.playerRhythmFeedback.seq !== this.lastRhythmSeq) {
      this.lastRhythmSeq = this.sim.events.playerRhythmFeedback.seq;
      const q = this.sim.events.playerRhythmFeedback.quality;
      if (q !== 'none') {
        this.audio.playRhythmCue(q);
        const pHorse = this.sim.getPlayerHorse();
        this.commentary.notifyPlayerRhythm(q, pHorse.rhythm.streak, pHorse, this.sim.raceTimeSec);
      }
    }

    for (const e of this.sim.events.rideEvents) {
      if (e === 'perfect' || e === 'good' || e === 'miss') this.audio.playStroke(e, this.sim.getPlayerHorse().ride.combo);
      else if (e === 'balk') {
        this.audio.playHorseCall('neigh');
        camDirector.triggerShake(0.2, 0.4);
      } else if (e === 'burnout') this.audio.playHorseSnort(1);
      else if (e === 'barged' || e === 'crowded') {
        this.audio.playHorseSnort(0.8, e === 'crowded' ? 0.3 : 0);
        this.audio.playSaddleCreak(0.9);
        camDirector.triggerShake(0.14, 0.3);
      } else if (e === 'threaded') this.audio.playSprintWhoosh();
      if (!vibrationEnabled || !navigator.vibrate) continue;
      if (e === 'perfect') navigator.vibrate(9);
      else if (e === 'balk' || e === 'burnout' || e === 'foul') navigator.vibrate([45, 40, 45]);
    }

    // 2b. Interactive Rein ("Dizgin") crisp cue
    if (this.sim.events.playerReinSeq !== this.lastReinSeq) {
      this.lastReinSeq = this.sim.events.playerReinSeq;
      this.audio.playReinCue();
    }

    // 3. Sprint whoosh, whip crack, saddle creak, snort, jockey drive cue & commentary
    if (this.sim.events.playerSprintSeq !== this.lastSprintSeq) {
      this.lastSprintSeq = this.sim.events.playerSprintSeq;
      this.audio.playWhipCrack(1.0);
      this.audio.playSprintWhoosh();
      this.audio.playSaddleCreak(0.82);
      this.audio.playHorseSnort(0.92, 0);
      this.audio.playHorseCall('neigh', 1.45);
      camDirector.triggerShake(0.11, 0.22);
      const pHorse = this.sim.getPlayerHorse();
      const leader = this.sim.getLeader();
      this.commentary.notifyPlayerSprint(
        pHorse,
        Math.max(0, this.sim.config.distanceMeters - pHorse.distance),
        this.sim.raceTimeSec,
        Math.max(0, leader.distance - pHorse.distance)
      );
      if (vibrationEnabled && navigator.vibrate) {
        navigator.vibrate(25);
      }
    }

    // 3b. Subtle saddle leather creak on sudden jockey weight/lean shift or cornering brace
    const pNow = this.sim.getPlayerHorse();
    if (this.sim.phase === 'racing' && pNow.speedKmh > 25) {
      const leanDelta = Math.abs(pNow.jockeyLean - this.prevPlayerLean);
      if (leanDelta > 0.16 || (Math.abs(input.steer) > 0.72 && Math.abs(pNow.lateralVelocity) > 1.25)) {
        this.audio.playSaddleCreak(0.55);
      }
    }
    this.prevPlayerLean = pNow.jockeyLean;

    // 4. Contact shake & haptics
    if (this.sim.events.playerContactSeq !== this.lastContactSeq) {
      this.lastContactSeq = this.sim.events.playerContactSeq;
      camDirector.triggerShake(0.18, 0.25);
      if (vibrationEnabled && navigator.vibrate) {
        navigator.vibrate(40);
      }
    }

    // 5. Dynamic weather shift announcements
    if (this.sim.events.weatherEvent.seq !== this.lastWeatherSeq) {
      this.lastWeatherSeq = this.sim.events.weatherEvent.seq;
      const we = this.sim.events.weatherEvent;
      if (we.type && we.label) {
        this.commentary.notifyWeatherShift(
          we.type,
          we.label,
          this.sim.getLeader().profile.name,
          this.sim.raceTimeSec
        );
      }
    }

    // 5b. Sync speaker emotional context (rank gaps & sprint density) before granular cues
    if (!this.resultsSilenced) {
      if (
        this.sim.events.dramaticPhotoEvents.length > 0 ||
        this.sim.events.photoFinishProximity.seq !== this.lastPhotoProxSeq ||
        this.sim.events.rankChanges.length > 0 ||
        this.sim.events.sprintIntensityEvents.length > 0 ||
        this.sim.events.duelShiftEvents.length > 0
      ) {
        const sortedHorses = [...this.sim.horses].sort((a, b) => a.rank - b.rank);
        const leaderH = sortedHorses[0];
        const secondH = sortedHorses[1] ?? leaderH;
        const pH = this.sim.getPlayerHorse();
        const activeSprinters = this.sim.horses.reduce(
          (acc, h) => acc + (h.sprint.activeBoostRemaining > 0.08 ? 1 : 0),
          0
        );
        let playerClosest = Math.max(0, leaderH.distance - pH.distance);
        for (const h of this.sim.horses) {
          if (h.id === pH.id) continue;
          playerClosest = Math.min(playerClosest, Math.abs(h.distance - pH.distance));
        }
        this.commentary.updateEmotionalContext({
          gap12Meters: Math.max(0, leaderH.distance - secondH.distance),
          playerGapMeters: Math.max(0, leaderH.distance - pH.distance),
          playerClosestGapMeters: playerClosest,
          activeSprinters,
          remainingMeters: Math.max(0, this.sim.config.distanceMeters - leaderH.distance),
          distanceMeters: this.sim.config.distanceMeters,
          isFinished: this.sim.phase === 'cooldown',
        });
      }

      if (this.sim.events.dramaticPhotoEvents.length > 0) {
        for (const dp of this.sim.events.dramaticPhotoEvents) {
          this.commentary.notifyDramaticPhotoMoment(dp, this.sim.raceTimeSec);
        }
      } else if (this.sim.events.photoFinishProximity.seq !== this.lastPhotoProxSeq) {
        this.lastPhotoProxSeq = this.sim.events.photoFinishProximity.seq;
        this.commentary.notifyPhotoFinishProximity(
          this.sim.events.photoFinishProximity,
          this.sim.raceTimeSec
        );
      }
      if (this.sim.events.rankChanges.length > 0) {
        const leader = this.sim.getLeader();
        for (const rc of this.sim.events.rankChanges) {
          this.commentary.notifyRankChange(rc, leader, this.sim.raceTimeSec);
        }
      }
      if (this.sim.events.sprintIntensityEvents.length > 0) {
        for (const si of this.sim.events.sprintIntensityEvents) {
          this.commentary.notifySprintIntensity(si, this.sim.raceTimeSec);
        }
      }
      if (this.sim.events.aiSprintEvents.length > 0) {
        const playerRef = this.sim.getPlayerHorse();
        for (const sp of this.sim.events.aiSprintEvents) {
          this.commentary.notifyAiSprint(sp, this.sim.raceTimeSec);
          const aiHorse = this.sim.horses.find((h) => h.id === sp.horseId);
          if (aiHorse && Math.abs(aiHorse.distance - playerRef.distance) < 8) {
            this.audio.playWhipCrack(0.32);
          }
        }
      }
      if (this.sim.events.duelShiftEvents.length > 0) {
        for (const ds of this.sim.events.duelShiftEvents) {
          this.commentary.notifyDuelShift(ds, this.sim.raceTimeSec);
        }
      }

      // 6. Stride-synced breathing (the hooves themselves are scheduled per frame)
      for (const hf of this.sim.events.hoofEvents) {
        if ((hf.beatIdx ?? 0) === 3 && hf.gain >= 0.85 && Math.abs(hf.pan) < 0.16) {
          this.playerBreathCounter = (this.playerBreathCounter + 1) % 2;
          // A gallop breathes with the stride. A fresh horse is heard every other one, a spent one on every one and hard
          const spent = Math.max(0, Math.min(1, (55 - this.sim.getPlayerHorse().stamina) / 50));
          if ((this.playerBreathCounter === 0 || spent > 0.45) && (hf.isSprinting || hf.speedKmh >= 52 || hf.inFinalStretch)) {
            const effort = Math.min(1, (hf.isSprinting ? 0.5 : hf.inFinalStretch ? 0.36 : 0.22) + spent * 0.6);
            this.audio.playHorseBreath(effort, hf.pan);
          }
        }
      }
    }
  }

  public updateFrameAtmosphereAndCommentary(camDirector?: CameraDirector, cameraPos?: { x: number; y: number; z: number }) {
    if (this.resultsSilenced) return;
    const player = this.sim.getPlayerHorse();
    const leader = this.sim.getLeader();
    let closestGapMeters = Math.abs(leader.distance - player.distance);
    let horsesAheadCount = 0;
    for (const h of this.sim.horses) {
      if (h.id === player.id) continue;
      const diff = h.distance - player.distance;
      if (diff > 0.3 && diff <= 24) {
        horsesAheadCount += 1;
      }
      closestGapMeters = Math.min(closestGapMeters, Math.abs(diff));
    }
    const gapSec = closestGapMeters / Math.max(12, player.speedMs);

    const camMode = camDirector?.onAir ?? 'follow';
    if (cameraPos) {
      this.listenerPos.x = cameraPos.x;
      this.listenerPos.y = cameraPos.y;
      this.listenerPos.z = cameraPos.z;
      const dx = player.worldX - cameraPos.x;
      const dy = (player.worldY + 1.1) - cameraPos.y;
      const dz = player.worldZ - cameraPos.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      this.listenerForward.x = dx / len;
      this.listenerForward.y = dy / len;
      this.listenerForward.z = dz / len;
      this.audio.updateListener(this.listenerPos, this.listenerForward, camMode);
    }

    const weather = this.sim.config.weather;
    this.audio.updateGallop(
      this.sim.horses,
      this.sim.config.surface,
      weather === 'light_rain' || weather === 'heavy_rain' || this.sim.dynamicWeather.trackWetness > 0.25
    );

    this.audio.updateAtmosphere({
      playerSpeedKmh: player.speedKmh,
      isSprinting: player.sprint.activeBoostRemaining > 0,
      remainingMeters: Math.max(0, this.sim.config.distanceMeters - player.distance),
      gapToClosestSec: gapSec,
      gapToLeaderMeters: Math.max(0, leader.distance - player.distance),
      weather: this.sim.config.weather,
      crowdDensity: this.sim.config.hippodrome.crowdBaseDensity,
      drizzleIntensity: this.sim.dynamicWeather.drizzleIntensity,
      playerRank: player.rank,
      totalRunners: this.sim.horses.length,
      isLeading: player.rank === 1,
      horsesAheadCount,
      isNeckAndNeck: closestGapMeters <= 3.2 && this.sim.phase === 'racing' && player.distance > 120,
      isRacing: this.sim.phase === 'racing',
      stamina: player.stamina,
      cameraMode: camMode,
      thrill: camDirector?.thrill ?? 0,
    });

    if (this.sim.phase === 'racing' || this.sim.phase === 'cooldown') {
      this.commentary.update({
        raceTimeSec: this.sim.raceTimeSec,
        distanceMeters: this.sim.config.distanceMeters,
        horses: this.sim.horses,
        player,
        isFinished: this.sim.phase === 'cooldown' || player.finished || this.sim.horses.some((h) => h.finished),
      });
    }
  }

  /** Only the hooves are heard while a replay runs. */
  public updateReplayGallop(field: readonly HorseSimState[], camera: Camera) {
    camera.getWorldDirection(_dir);
    this.audio.updateListener(camera.position, _dir, 'follow');
    this.audio.updateGallop(field, this.sim.config.surface, this.sim.dynamicWeather.trackWetness > 0.25);
  }

  public notifyFinish() {
    if (this.resultsSilenced) return;
    this.commentary.update({
      raceTimeSec: this.sim.raceTimeSec,
      distanceMeters: this.sim.config.distanceMeters,
      horses: this.sim.horses,
      player: this.sim.getPlayerHorse(),
      isFinished: true,
    });
  }

  public notifyPostRaceSummary(summary: RaceResultSummary) {
    if (this.resultsSilenced) return;
    this.commentary.notifyPostRaceAnalysis(summary);
  }

  public silenceCommentaryAndSfx() {
    this.resultsSilenced = true;
    this.commentary.reset();
    this.audio.stopAll();
  }

  public dispose() {
    this.resultsSilenced = true;
    this.audio.stopAll();
    this.commentary.reset();
  }
}
