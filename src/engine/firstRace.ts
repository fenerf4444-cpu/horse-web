import { HIPPODROMES, JOCKEYS } from '../data/roster';
import type { HorseProfile, PlayerInputState } from '../types/game';
import { FIXED_DT, RaceConfig, RaceSimulationEngine } from './RaceSimulationEngine';

/**
 * The first thing a new player does: the home straight of one short race, from third place, with one button.
 * The game rides the horse; the player only says when to go.
 */

const SEEN_KEY = 'horsefun_first_race_v1';

/** Nothing of ours is on this phone yet. Ask before the game writes its first save or settings. */
export function isNewPlayer(): boolean {
  try {
    return ![SEEN_KEY, 'hipodrom_legends_save_v1', 'hipodrom_legends_settings_v1'].some((k) => localStorage.getItem(k));
  } catch {
    return false;
  }
}

export function firstRaceSeen() {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Without storage the offer simply comes again
  }
}

export function firstRaceConfig(horse: HorseProfile): RaceConfig {
  return {
    mode: 'free',
    raceName: 'İlk Koşun',
    hippodrome: HIPPODROMES[0],
    distanceMeters: 1000,
    surface: 'turf',
    weather: 'sunny',
    playerHorse: horse,
    playerJockey: JOCKEYS[0],
    opponentCount: 5,
    aiDifficulty: 0.45,
    seed: 4117,
    firstRace: true,
  };
}

/** Rides for a player who has not learnt to yet. A press of the whip is read as "go now". */
export function autoRider(sim: RaceSimulationEngine) {
  let gone = false;
  let steps = 0;
  let strikes = 0;
  let struck = 0;
  return {
    get gone() {
      return gone;
    },
    ride(input: PlayerInputState): PlayerInputState {
      const p = sim.getPlayerHorse();
      steps += 1;
      if (input.sprintJustPressed) gone = true;
      const clear = (lane: number) =>
        lane >= 0 && lane < sim.track.config.laneCount &&
        !sim.horses.some((o) => o !== p && Math.abs(o.lane - lane) < 0.95 && o.distance - p.distance > -3 && o.distance - p.distance < 7);
      const out: PlayerInputState = { steer: 0, rhythmJustPressed: false, sprintJustPressed: false, easePaceHeld: false, lookYaw: input.lookYaw };
      if (p.blockedAhead || (gone && !clear(p.lane))) out.steer = clear(p.lane + 1.1) ? 0.9 : clear(p.lane - 1.1) ? -0.9 : 0.5;
      if (gone) {
        out.pushHeld = true;
        // A few strikes spread over the straight, never a flurry
        out.sprintJustPressed = strikes < 4 && steps - struck > 150 && p.sprint.charges >= 1 && p.sprint.activeBoostRemaining <= 0 && !p.blockedAhead;
        if (out.sprintJustPressed) {
          strikes += 1;
          struck = steps;
        }
      } else if (p.pace.effort < p.pace.center - p.pace.half * 0.4) out.rhythmJustPressed = steps % 24 === 0;
      else if (p.pace.effort > p.pace.center + p.pace.half * 0.8) out.easePaceHeld = true;
      return out;
    },
  };
}

const IDLE: PlayerInputState = { steer: 0, rhythmJustPressed: false, sprintJustPressed: false, easePaceHeld: false, lookYaw: 0 };

/** Runs the race unseen up to the head of the straight and hands it over with the player lying third. */
export function joinStraight(sim: RaceSimulationEngine) {
  const rider = autoRider(sim);
  const p = sim.getPlayerHorse();
  const left = Math.min(400, sim.stretchMeters - 5);
  for (let i = 0; i < 6000 && sim.config.distanceMeters - p.distance > left; i++) sim.step(FIXED_DT, rider.ride(IDLE));
  const [, second, third] = sim.horses.filter((h) => h !== p).map((h) => h.distance).sort((a, b) => b - a);
  p.distance = (second + third) / 2;
}
