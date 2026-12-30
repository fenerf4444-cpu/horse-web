/** `npx tsx tools/qa/talk.ts [races]`: rides races and prints what is said and hinted in each, and how often a line comes back. */
import { CAREER_STAGES, HIPPODROMES, HORSES, JOCKEYS } from '../../src/data/roster';
import { BanterDirector } from '../../src/engine/BanterDirector';
import { FIXED_DT, RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';
import { driveReserve } from '../../src/engine/pacing';

const races = Number(process.argv[2] ?? 6);
const last = new Map<string, number>();
let total = 0;
let soon = 0;
for (let r = 0; r < races; r++) {
  const stage = CAREER_STAGES[(r * 3) % CAREER_STAGES.length];
  const sim = new RaceSimulationEngine({
    mode: 'career', raceName: '', hippodrome: HIPPODROMES.find((h) => h.id === stage.hippodromeId)!, distanceMeters: stage.distanceMeters, surface: stage.surface, weather: stage.weather,
    playerHorse: HORSES[r % HORSES.length], playerJockey: JOCKEYS[0], opponentCount: 9, aiDifficulty: stage.aiDifficulty, seed: 40 + r, stage,
  });
  const talk = new BanterDirector(stage.weather, sim.horses, stage.distanceMeters, stage.surface);
  console.log(`\n${stage.distanceMeters} m ${stage.surface} ${stage.weather}`);
  talk.onLine = (l) => {
    total++;
    const before = last.get(l.text);
    if (before !== undefined && total - before < 150) soon++;
    last.set(l.text, total);
    const p = sim.getPlayerHorse();
    console.log(`${sim.raceTimeSec.toFixed(0).padStart(4)}s ${String(Math.round(stage.distanceMeters - p.distance)).padStart(5)}m ${p.rank}. ${l.voice === 'horse' ? 'at ' : 'jok'} ${l.speakerId === p.id ? '     ' : 'rakip'} ${l.text}`);
  };
  while (sim.phase === 'countdown') sim.step(FIXED_DT, { steer: 0, rhythmJustPressed: sim.startGate.cursor > 72, sprintJustPressed: false, easePaceHeld: false, lookYaw: 0 });
  while (sim.phase === 'racing') {
    const p = sim.getPlayerHorse();
    const left = stage.distanceMeters - p.distance;
    sim.step(FIXED_DT, { steer: p.blockedAhead ? 0.8 : p.ride.way * 0.8, rhythmJustPressed: false, breathJustPressed: p.ride.beat < 0.02 && r % 2 === 0, sprintJustPressed: false, easePaceHeld: false, lookYaw: 0, tempo: !p.pace.stretch ? 'cruise' : driveReserve(p.stamina, left) > 1 ? 'all' : 'push' });
    for (const e of sim.events.rideEvents) if (e === 'sling' || e === 'launch_perfect' || e === 'deep_breath') talk.tell(e === 'sling' ? 'sling' : e === 'launch_perfect' ? 'launch' : 'deep', 4);
    const pass = talk.detectOvertake(p, sim.horses, sim.raceTimeSec);
    if (pass) talk.duel(p, pass.byPlayer ? pass.passed : pass.passer, pass.byPlayer);
    talk.update(FIXED_DT, { racing: sim.raceTimeSec > 5, remaining: left, player: p, fieldSize: sim.horses.length });
  }
}
console.log(`\n${total} lines, ${soon} came back within 150`);
