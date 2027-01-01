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
/** From the press to the stick on the quarter, as the rig swings it. */
const WHIP_LANDS_MS = 270;

export class RaceController {
  public readonly sim: RaceSimulationEngine;
  public readonly audio: SpatialAudioEngine;
  public readonly announcer: Announcer;
  private readonly voice: Voice;

  private gateBellPlayed = false;
  /** Horses whose first strides have been heard. */
  private readonly broke = new Set<string>();
  private lastRhythmSeq = 0;
  private lastSprintSeq = 0;
  private lastReinSeq = 0;
  private lastContactSeq = 0;
  private resultsSilenced = false;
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
    const { hippodrome, weather } = this.sim.config;
    this.audio.openRace(this.sim.seed, hippodrome.id, weather);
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

    // 1b. The scramble out of the stalls: grunts, creaking leather and shouts from both sides
    if (this.sim.phase === 'racing' && this.sim.raceTimeSec < 2.6) {
      const me = this.sim.getPlayerHorse();
      for (const h of this.sim.horses) {
        if (h.isPlayer || this.broke.has(h.id)) continue;
        const moment = this.sim.story.gate.get(h.id);
        const across = h.lane - me.lane;
        if (this.sim.raceTimeSec < (moment ? 0.35 : 0.2 + (h.index % 5) * 0.34)) continue;
        this.broke.add(h.id);
        if (Math.abs(across) > 4 || Math.abs(h.distance - me.distance) > 9) continue;
        const pan = Math.max(-0.9, Math.min(0.9, across / 3)) * (this.sim.config.hippodrome.clockwise ? -1 : 1);
        if (moment?.kind === 'stumble') this.audio.playHorseCall('neigh', 1.1, pan);
        else this.audio.playHorseSnort(moment ? 0.9 : 0.45, pan);
        if (moment && Math.abs(across) < 2.2) {
          this.audio.playSaddleCreak(0.9);
          camDirector.triggerShake(0.12, 0.3);
        }
      }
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
      else if (e === 'breath_perfect' || e === 'breath_good') this.audio.playStroke(e === 'breath_perfect' ? 'perfect' : 'good', this.sim.getPlayerHorse().ride.wind);
      else if (e === 'gauge_perfect' || e === 'gauge_good') this.audio.playStroke(e === 'gauge_perfect' ? 'perfect' : 'good', this.sim.getPlayerHorse().ride.combo);
      else if (e === 'gauge_late' || e === 'gauge_short') this.audio.playStroke('miss', 0);
      else if (e === 'deep_breath') {
        this.audio.playDeepBreath();
        this.audio.playHorseSnort(1, 0);
      } else if (e === 'launch_perfect' || e === 'launch_good' || e === 'sling') this.audio.playSprintWhoosh();
      else if (e === 'balk') {
        this.audio.playHorseCall('neigh');
        camDirector.triggerShake(0.2, 0.4);
      } else if (e === 'burnout') this.audio.playHorseSnort(1);
      else if (e === 'barged' || e === 'crowded') {
        this.audio.playHorseSnort(0.8, e === 'crowded' ? 0.3 : 0);
        this.audio.playSaddleCreak(0.9);
        camDirector.triggerShake(0.14, 0.3);
      } else if (e === 'threaded') this.audio.playSprintWhoosh();
      else if (e === 'luck_wind') this.audio.playHorseSnort(1, 0);
      else if (e === 'luck_slip') {
        this.audio.playSaddleCreak(0.9);
        camDirector.triggerShake(0.14, 0.3);
      }
      if (e === 'perfect' || e === 'breath_perfect' || e === 'gauge_perfect') buzz('beat');
      else if (e === 'deep_breath') buzz('deep');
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
      this.audio.playSprintWhoosh();
      // The arm goes up first; the crack comes when the stick lands
      window.setTimeout(() => this.audio.playWhipCrack(1.0), WHIP_LANDS_MS);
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

      // 6. Breath goes with the stride, one to one, as it does in a real gallop: the player's horse and those close by
      const own = this.sim.getPlayerHorse();
      for (const hf of this.sim.events.hoofEvents) {
        if (hf.beatIdx !== 3 || hf.speedKmh < 34) continue;
        const h = this.sim.horses.find((o) => o.id === hf.horseId)!;
        const spent = Math.max(0, Math.min(1, (58 - h.stamina) / 52));
        const metres = h === own ? 0 : Math.hypot(h.worldX - own.worldX, h.worldZ - own.worldZ);
        if (metres > 6.5) continue;
        const effort = Math.min(1, 0.22 + Math.max(0, hf.speedKmh - 50) * 0.018 + (hf.isSprinting ? 0.28 : 0) + (hf.inFinalStretch ? 0.12 : 0) + spent * 0.35);
        this.audio.breathe({ id: h.id, effort, spent, pan: hf.pan, strideSec: h.ride.beatSec / 2, metres });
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
      thrill: camDirector?.wind ?? 0,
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
      shape: this.sim.story.shape,
      rough: [...this.sim.story.gate.values()].filter((g) => g.kind !== 'flyer').length > 1,
    });
  }

  /** A second caller for a film; it needs his recordings even if the race itself was run without him. */
  public async callFilm(settings: GameSettings): Promise<Announcer> {
    await this.prepareVoice({ ...settings, commentaryEnabled: true });
    this.announcer.reset();
    const caller = new Announcer(this.voice);
    caller.language = settings.announcerLanguage;
    caller.onSpeaking = (on) => this.audio.setCommentaryDucking(on);
    caller.joinLate();
    return caller;
  }

  /** What he sees of the tape. `over` once the picture stands on the line. */
  public callTape(caller: Announcer, dt: number, horses: readonly HorseSimState[], raceTimeSec: number, over: boolean) {
    caller.update(dt, {
      horses, raceTimeSec, distanceMeters: this.sim.config.distanceMeters, phase: over ? 'cooldown' : 'racing', rough: false, shape: this.sim.story.shape,
      wet: this.sim.dynamicWeather.trackWetness > 0.4 && this.sim.config.surface !== 'synthetic',
    });
  }

  /** What each horse was doing in the last replayed picture, to hear what has happened since. */
  private readonly taped = new Map<string, { phase: number; distance: number; whips: number; sprint: boolean; breathAt: number }>();
  private replaySnortAt = 0;

  /**
   * A replay, and the film cut from it, sound like the ride: hooves, the breath with every stride, snorts, the stick and
   * the burst. `subject` is the horse being filmed; it is heard as the player's own is in the race.
   */
  public updateReplayGallop(field: readonly HorseSimState[], camera: Camera, subject: HorseSimState, inSaddle: boolean) {
    camera.getWorldDirection(_dir);
    this.audio.updateListener(camera.position, _dir, inSaddle ? 'jockey' : 'follow');
    this.audio.updateGallop(field, this.sim.config.surface, this.sim.dynamicWeather.trackWetness > 0.25);

    const now = performance.now() / 1000;
    const flat = Math.hypot(_dir.x, _dir.z) || 1;
    for (const h of field) {
      const own = h.id === subject.id;
      const sprint = (h.sprint?.activeBoostRemaining ?? 0) > 0;
      const whips = h.whipTriggerCount ?? 0;
      let was = this.taped.get(h.id);
      if (!was) this.taped.set(h.id, (was = { phase: h.stridePhase, distance: h.distance, whips, sprint, breathAt: 0 }));
      // A jump along the tape is not a stride
      const moved = Math.abs(h.distance - was.distance);
      if (moved > 0 && moved < 12) {
        const metres = own ? 0 : Math.hypot(h.worldX - subject.worldX, h.worldZ - subject.worldZ);
        const pan = own ? 0 : Math.max(-0.95, Math.min(0.95, ((h.worldZ - subject.worldZ) * _dir.x - (h.worldX - subject.worldX) * _dir.z) / (flat * 14)));
        const crossed = h.stridePhase >= was.phase ? was.phase < 0.5 && h.stridePhase >= 0.5 : was.phase - h.stridePhase > 0.5 && (was.phase < 0.5 || h.stridePhase >= 0.5);
        if (crossed && h.speedKmh >= 34 && metres <= 6.5) {
          const spent = Math.max(0, Math.min(1, (58 - h.stamina) / 52));
          const home = h.distance > this.sim.config.distanceMeters - 420;
          const effort = Math.min(1, 0.22 + Math.max(0, h.speedKmh - 50) * 0.018 + (sprint ? 0.28 : 0) + (home ? 0.12 : 0) + spent * 0.35);
          // In slow motion the breath is as long as the stride on the screen
          const gap = now - was.breathAt;
          const strideSec = gap > 0.25 && gap < 1.6 ? gap : 1 / ((1.1 + (h.speedKmh / 65) * 1.6) * h.profile.morphology.strideFrequencyBias);
          was.breathAt = now;
          this.audio.breathe({ id: h.id, effort, spent, pan, strideSec, metres });
        }
        if (whips > was.whips && metres < 8) window.setTimeout(() => this.audio.playWhipCrack(own ? 1 : 0.32), WHIP_LANDS_MS);
        if (own && sprint && !was.sprint) {
          this.audio.playSprintWhoosh();
          this.audio.playSaddleCreak(0.82);
          this.audio.playHorseSnort(0.92, 0);
          this.audio.playHorseCall('neigh', 1.45);
        }
        if (own && h.speedKmh > 22 && now >= this.replaySnortAt) {
          this.replaySnortAt = now + 5 + Math.random() * 4;
          this.audio.playHorseSnort(Math.max(0, Math.min(1, (h.speedKmh - 20) / 45)), (Math.random() - 0.5) * 0.24);
        }
      }
      was.phase = h.stridePhase;
      was.distance = h.distance;
      was.whips = whips;
      was.sprint = sprint;
    }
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
