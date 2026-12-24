/** `npx tsx tools/qa/tape.ts`: a player who comes home far behind must still be seen crossing the line in the replay. */
import { CAREER_STAGES, HIPPODROMES, HORSES, JOCKEYS } from '../../src/data/roster';
import { FIXED_DT, RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';
import { ReplayPlayer } from '../../src/engine/ReplayPlayer';

const stage = CAREER_STAGES[0];
const sim = new RaceSimulationEngine({
  mode: 'career', raceName: '', hippodrome: HIPPODROMES[0], distanceMeters: stage.distanceMeters, surface: stage.surface, weather: stage.weather,
  playerHorse: HORSES[1], playerJockey: JOCKEYS[0], opponentCount: 9, aiDifficulty: 1, seed: 7, waitForVisualCooldown: true,
});
const idle = { steer: 0, rhythmJustPressed: false, sprintJustPressed: false, easePaceHeld: false, lookYaw: 0 };
for (let i = 0; i < 60 * 200 && !sim.postFinishReady; i++) sim.step(FIXED_DT, idle);
const id = sim.getPlayerHorse().id;
let failed = false;
for (const [name, frames] of [['live', sim.replayFrames], ['saved', sim.getLast10SecReplayData()!.frames]] as const) {
  const tape = new ReplayPlayer(frames, stage.distanceMeters, sim.track.lastBendMeters, id);
  tape.start('finish');
  tape.seek(1);
  const own = tape.frame.horses.find((h) => h.id === id)!.distance!;
  const lead = Math.max(...tape.frame.horses.map((h) => h.distance!));
  const ok = own >= stage.distanceMeters;
  failed ||= !ok;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: tape ends with the player ${(own - stage.distanceMeters).toFixed(1)} m past the post, leader ${(lead - stage.distanceMeters).toFixed(1)} m`);
}
process.exit(failed ? 1 : 0);
