import type { ReplayFrame } from '../types/game';
import type { TrackGeometryEngine } from './TrackGeometryEngine';
import { HORSES, JOCKEYS } from '../data/roster';
import { HorseSimState, SavedRaceReplay } from '../types/game';
import { createPace } from './pacing';
import { createRide } from './riding';

/** Runners of a saved replay, standing still; the tape gives them their places. */
export function savedField(replay: SavedRaceReplay): HorseSimState[] {
  return replay.horsesMeta.map((meta, index) => {
    const profile = meta.profile ?? HORSES.find((h) => h.id === meta.id) ?? HORSES[0];
    return {
      id: meta.id,
      index,
      isPlayer: meta.isPlayer,
      profile,
      jockey: meta.jockey ?? JOCKEYS.find((j) => j.id === meta.jockeyId) ?? JOCKEYS[0],
      effectiveStats: profile.stats,
      gateNumber: meta.gateNumber,
      saddleNumber: meta.saddleNumber,
      equippedGear: meta.equippedGear,
      distance: 0, lane: meta.gateNumber, targetLane: 0, lateralVelocity: 0,
      worldX: 0, worldY: 0, worldZ: 0, headingRad: 0, curvature: 0,
      speedMs: 0, speedKmh: 0, targetSpeedKmh: 0, accelerationMs2: 0, maxSpeedReachedKmh: 0,
      stamina: 100, harmony: 80, harmonySum: 80, harmonySamples: 1,
      pace: createPace(),
      ride: createRide(profile.style),
      onRail: false,
      rhythm: { progress: 0, lastQuality: 'none', lastTriggerTime: 0, bonusRemaining: 0, bonusStrength: 0, streak: 0, totalAttempts: 0, perfectCount: 0, goodCount: 0 },
      sprint: { charges: 0, maxCharges: 5, regenTimer: 0, activeBoostRemaining: 0, chainCount: 0, totalUsed: 0, specialFinalAvailable: false, specialFinalActive: false, specialFinalUsed: false },
      rank: index + 1,
      finished: false, finishTimeSec: null, noseCrossTimeSec: null,
      contactCount: 0, contactPenaltyTimer: 0, draftingActive: false, blockedAhead: false,
      animState: 'cruise', stridePhase: 0, jockeyLean: 0.5, jockeyLookYaw: 0, jockeyCelebrate: 0, isCheckingRein: false, lastFootStepQuarter: 0,
      aiPlan: { archetype: 'stalker', nextDecisionTime: 0, preferredLane: 1, targetPaceOffset: 0, aggression: 0.5, skillLevel: 0.5 },
    };
  });
}

/** A race kept from before a course got its true outline is laid onto the new one, place for place. */
export function onCourse(frames: ReplayFrame[], track: TrackGeometryEngine): ReplayFrame[] {
  const h = frames[0]?.horses[0];
  if (h?.distance === undefined || h.lane === undefined) return frames;
  const at = track.sampleHorsePosition(h.distance, h.lane);
  if (Math.hypot(at.x - h.worldX, at.z - h.worldZ) < 2) return frames;
  return frames.map((f) => ({
    ...f,
    horses: f.horses.map((s) => {
      const p = track.sampleHorsePosition(s.distance ?? 0, s.lane ?? 0);
      return { ...s, worldX: p.x, worldY: p.y, worldZ: p.z, headingRad: p.headingRad, curvature: p.curvature };
    }),
  }));
}
