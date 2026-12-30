import { HIPPODROMES, HORSES, JOCKEYS } from '../data/roster';
import { dressedHorse } from '../data/stable';
import type { RaceConfig } from '../engine/RaceSimulationEngine';
import type { HorseProfile, JockeyProfile } from '../types/game';
import { COURSES } from './protocol';
import type { RaceLink } from './RaceLink';

/** The horses nobody rides are good, but a careful rider beats them. */
const PACED_POWER = 60;

/**
 * Online every horse is as good as the next one, at home on this course and over this trip: looks and way of running are the
 * player's choice, winning is a matter of line, place, timing and breath.
 */
const LEVEL: Pick<HorseProfile, 'stats' | 'traits'> = {
  stats: { speed: 94, stamina: 93, sprint: 93, acceleration: 92, cornering: 92, wetTrack: 92 },
  traits: { startReaction: 90, rhythmSkill: 90, jockeySync: 90, competitiveness: 90, crowdComposure: 90, finalStretch: 92, sprintRecovery: 90, speedRetention: 90 },
};

/** Nobody is a better jockey on paper either. */
const EVEN: JockeyProfile['specialty'] = {
  energyManagement: 1, startTiming: 1, paceControl: 1, finalAttack: 1, railStrategy: 1, cornerControl: 1, contactAvoidance: 1, sprintEfficiency: 1, horseHarmony: 1,
};

/** The same field, gates and weather on every phone, seen from the saddle of `seat`. */
export function onlineRaceConfig(link: RaceLink, seat: number): RaceConfig {
  const { card } = link;
  const course = COURSES[card.course];
  const customField = card.field.map((f, index) => {
    const own = dressedHorse(f.horse, f.dress, index) ?? HORSES[index];
    const horse: HorseProfile = { ...own, ...LEVEL, even: true, preferredDistances: [course.distance - 300, course.distance + 300], preferredSurfaces: [course.surface] };
    const jockey = JOCKEYS[index % JOCKEYS.length];
    return {
      // The nickname stands where the horse's name would be; the race caller still calls the horse by its own
      horse: f.name ? { ...horse, name: f.name, fullName: horse.fullName ?? horse.name } : horse,
      jockey: f.name ? { ...jockey, name: horse.name, specialty: EVEN } : { ...jockey, specialty: EVEN },
      gate: index,
      saddleNumber: index + 1,
      algoPower: PACED_POWER,
      winProb: 0.1,
      algoStyle: horse.style === 'front_runner' ? ('KACAK' as const) : horse.style === 'closer' ? ('BEKLEME' as const) : ('ORTA' as const),
      volatility: 0,
      isPlayer: f.seat === seat,
    };
  });
  const mine = customField.find((f) => f.isPlayer) ?? customField[0];
  return {
    mode: 'free',
    raceName: course.name,
    hippodrome: HIPPODROMES.find((h) => h.id === course.hippodrome) ?? HIPPODROMES[0],
    distanceMeters: course.distance,
    surface: course.surface,
    weather: course.weather,
    playerHorse: mine.horse,
    playerJockey: mine.jockey,
    opponentCount: customField.length - 1,
    aiDifficulty: 0.7,
    seed: card.seed,
    customField,
    online: link,
  };
}
