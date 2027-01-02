/**
 * The times to beat on every online course, measured: a rider who never misses the stride rides the course many times in
 * several ways. Run after a change to the riding or to `COURSES`, and copy the quickest times into `src/online/marks.ts`.
 * Usage: npx tsx tools/qa/marks.ts
 */
import { FIXED_DT, RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';
import { driveReserve, whipWorthIt } from '../../src/engine/pacing';
import { judgeBeat } from '../../src/engine/riding';
import { onlineRaceConfig } from '../../src/online/raceConfig';
import { COURSES } from '../../src/online/protocol';
import { HORSES } from '../../src/data/roster';

const blank = (): any => ({ steer: 0, rhythmJustPressed: false, sprintJustPressed: false, easePaceHeld: false, lookYaw: 0 });
const results: string[] = [];
COURSES.forEach((course, index) => {
  const times: number[] = [];
  const plain: number[] = [];
  for (let seed = 1; seed <= 8; seed++) {
    for (const way of ['even', 'early', 'late', 'nobeat'] as const) {
      let gates = 3;
      const link: any = {
        card: { course: index, seed: seed * 7919, field: Array.from({ length: 10 }, (_, i) => ({ seat: i === seed % 10 ? 0 : -1, horse: HORSES[i].id })) },
        stepsDue: () => 1, secondsToGates: () => gates -= FIXED_DT, report: () => {}, carry: () => {}, autopilot: false,
        isRider: (i: number) => i === seed % 10, isRidden: (i: number) => i === seed % 10, isAway: () => false, homeTime: () => undefined, crossed: () => {},
      };
      const sim = new RaceSimulationEngine(onlineRaceConfig(link, 0));
      while (sim.phase === 'countdown') sim.step(FIXED_DT, { ...blank(), rhythmJustPressed: sim.startGate.cursor > 72 });
      const p = sim.getPlayerHorse();
      for (let t = 0; !p.finished && t < 20000; t++) {
        const input = blank();
        const left = course.distance - p.distance;
        const spare = driveReserve(p.stamina, left);
        input.tempo = p.pace.stretch ? (spare > 1 ? 'all' : 'push') : way === 'early' && p.distance < 300 ? 'push' : way === 'late' && left > 600 ? 'hold' : 'cruise';
        input.steer = p.blockedAhead ? (p.lane < 4 ? 0.9 : -0.9) : p.ride.way * 0.8;
        input.rhythmJustPressed = way !== 'nobeat' && p.ride.sinceTouch > p.ride.beatSec * 0.6 && judgeBeat(p.ride) === 'perfect';
        input.sprintJustPressed = p.sprint.charges >= 1 && p.sprint.activeBoostRemaining <= 0 && p.pace.stretch && whipWorthIt(p.stamina, left);
        sim.step(FIXED_DT, input);
      }
      if (p.finishTimeSec) (way === 'nobeat' ? plain : times).push(p.finishTimeSec);
    }
  }
  times.sort((a, b) => a - b);
  plain.sort((a, b) => a - b);
  results.push(`${course.name.padEnd(22)} best ${times[0].toFixed(2)}  typical ${times[times.length >> 1].toFixed(2)}  without the stride ${plain[plain.length >> 1].toFixed(2)}  worst ${plain[plain.length - 1].toFixed(2)}`);
  console.log(results[results.length - 1]);
});
