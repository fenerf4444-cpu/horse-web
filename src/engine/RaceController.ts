import { isRaining } from '../data/weather';
import { buzz } from '../utils/haptics';
import { Camera, Vector3 } from 'three';
import {
  GameSettings,
  HorseSimState,
  PlayerInputState,
} from '../types/game';
import { Announcer } from './announcer/Announcer';
import { Voice } from './announcer/Voice';
import { SpatialAudioEngine } from './AudioEngine';
import { CameraDirector } from './CameraDirector';
import { RaceSimulationEngine } from './RaceSimulationEngine';

const _dir = new Vector3();

/** Runs the race for one frame at a time: the simulation, everything that is heard of it and the race caller. */
export class RaceController {
  public readonly sim: RaceSimulationEngine;
  public readonly audio: SpatialAudioEngine;
  public readonly announcer: Announcer;
  private readonly voice: Voice;

  private gateBellPlayed = false;
  private lastRhythmSeq = 0;
  private lastSprintSeq = 0;
  private lastReinSeq = 0;
  private lastContactSeq = 0;
  private resultsSilenced = false;
  private playerBreathCounter = 0;
  private prevPlayerLean = 0.58;
  private readonly listenerPos = { x: 0, y: 2, z: 0 };
  private readonly listenerForward = { x: 0, y: 0, z: -1 };

  constructor(params: {
    sim: RaceSimulationEngine;
    audio: SpatialAudioEngine;
    settings: GameSettings;
  }) {
    this.sim = params.sim;
    this.audio = params.audio;
    this.voice = new Voice(() => this.audio.getVoiceOutput());
    this.announcer = new Announcer(this.voice);
    this.announcer.onSpeaking = (on) => this.audio.setCommentaryDucking(on);
  }

  public syncSettings(settings: GameSettings, muted: boolean) {
    this.audio.setVolumes(settings, muted);
    this.announcer.enabled = settings.commentaryEnabled;
    this.announcer.language = settings.announcerLanguage;
    void this.prepareVoice(settings);
  }

  /** Resolves when the caller has everything he needs for this field. */
  public async prepareVoice(settings: GameSettings) {
    if (!settings.commentaryEnabled) return;
    await this.voice.load(settings.announcerLanguage, this.sim.horses.map((h) => ({ number: h.saddleNumber ?? h.gateNumber + 1, name: h.profile.fullName ?? h.profile.name })));
  }

  public stepFixed(
    dt: number,
    input: PlayerInputState,
    camDirector: CameraDirector
  ) {
    this.sim.step(dt, input);

    // 1. Gate bell
    if (this.sim.events.gateOpened && !this.gateBellPlayed) {
      this.gateBellPlayed = true;
      this.audio.playGateBell();
    }

    // 2. Rhythm cues
    if (this.sim.events.playerRhythmFeedback.seq !== this.lastRhythmSeq) {
      this.lastRhythmSeq = this.sim.events.playerRhythmFeedback.seq;
      const q = this.sim.events.playerRhythmFeedback.quality;
      if (q !== 'none') {
        this.audio.playRhythmCue(q);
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
      if (e === 'perfect') buzz('beat');
      else if (e === 'barged' || e === 'crowded') buzz('bump');
      else if (e === 'balk' || e === 'burnout' || e === 'foul') buzz('trouble');
    }

    // 2b. Interactive Rein ("Dizgin") crisp cue
    if (this.sim.events.playerReinSeq !== this.lastReinSeq) {
      this.lastReinSeq = this.sim.events.playerReinSeq;
      this.audio.playReinCue();
    }

    // 3. Sprint whoosh, whip crack, saddle creak, snort, jockey drive cue
    if (this.sim.events.playerSprintSeq !== this.lastSprintSeq) {
      this.lastSprintSeq = this.sim.events.playerSprintSeq;
      this.audio.playWhipCrack(1.0);
      this.audio.playSprintWhoosh();
      this.audio.playSaddleCreak(0.82);
      this.audio.playHorseSnort(0.92, 0);
      this.audio.playHorseCall('neigh', 1.45);
      camDirector.triggerShake(0.11, 0.22);
      buzz('whip');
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
      buzz('bump');
    }

    if (!this.resultsSilenced) {
      if (this.sim.events.aiSprintEvents.length > 0) {
        const playerRef = this.sim.getPlayerHorse();
        for (const sp of this.sim.events.aiSprintEvents) {
          const aiHorse = this.sim.horses.find((h) => h.id === sp.horseId);
          if (aiHorse && Math.abs(aiHorse.distance - playerRef.distance) < 8) {
            this.audio.playWhipCrack(0.32);
          }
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

  public updateFrame(dt: number, camDirector?: CameraDirector, cameraPos?: { x: number; y: number; z: number }) {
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
      isRaining(weather) || this.sim.dynamicWeather.trackWetness > 0.25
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

    this.call(dt);
  }

  /** The caller goes on talking while the race itself stands still for the replay. */
  public call(dt: number) {
    this.announcer.update(dt, {
      horses: this.sim.horses,
      distanceMeters: this.sim.config.distanceMeters,
      phase: this.sim.phase,
      raceTimeSec: this.sim.raceTimeSec,
      wet: this.sim.dynamicWeather.trackWetness > 0.4 && this.sim.config.surface !== 'synthetic',
    });
  }

  /** Only the hooves are heard while a replay runs. */
  public updateReplayGallop(field: readonly HorseSimState[], camera: Camera) {
    camera.getWorldDirection(_dir);
    this.audio.updateListener(camera.position, _dir, 'follow');
    this.audio.updateGallop(field, this.sim.config.surface, this.sim.dynamicWeather.trackWetness > 0.25);
  }

  public silenceCommentaryAndSfx() {
    this.resultsSilenced = true;
    this.announcer.reset();
    this.audio.stopAll();
  }

  public dispose() {
    this.resultsSilenced = true;
    this.audio.stopAll();
    this.announcer.reset();
  }
}
