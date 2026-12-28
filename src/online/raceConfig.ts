import { HIPPODROMES, HORSES, JOCKEYS } from '../data/roster';
import { dressedHorse } from '../data/stable';
import type { RaceConfig } from '../engine/RaceSimulationEngine';
import type { JockeyProfile } from '../types/game';
import { COURSES } from './protocol';
import type { RaceLink } from './RaceLink';

/** The horses nobody rides are good, but a careful rider beats them. */
const PACED_POWER = 60;

/** Everybody rides equally well online: only the horse and the hands decide. */
const EVEN: JockeyProfile['specialty'] = {
  energyManagement: 1, startTiming: 1, paceControl: 1, finalAttack: 1, railStrategy: 1, cornerControl: 1, contactAvoidance: 1, sprintEfficiency: 1, horseHarmony: 1,
};

/** The same field, gates and weather on every phone, seen from the saddle of `seat`. */
export function onlineRaceConfig(link: RaceLink, seat: number): RaceConfig {
  const { card } = link;
  const course = COURSES[card.course];
  const customField = card.field.map((f, index) => {
    const horse = dressedHorse(f.horse, f.dress, index) ?? HORSES[index];
    const jockey = JOCKEYS[index % JOCKEYS.length];
    return {
      // The nickname stands where the horse's name would be; the race caller still calls the horse by its own
      horse: f.name ? { ...horse, name: f.name, fullName: horse.fullName ?? horse.name } : horse,
      jockey: f.name ? { ...jockey, name: horse.name, specialty: EVEN } : jockey,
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
