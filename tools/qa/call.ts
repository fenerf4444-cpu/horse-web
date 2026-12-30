/** `npx tsx tools/qa/call.ts [races] [quiet]`: rides races and prints what the caller says in each, as if everything were recorded, and how often a sentence comes back. */
import { CAREER_STAGES, HIPPODROMES, HORSES, JOCKEYS } from '../../src/data/roster';
import { Announcer } from '../../src/engine/announcer/Announcer';
import { allJobs, goingLine, jobsOfHorse, skyLine } from '../../src/engine/announcer/phrases';
import type { Voice } from '../../src/engine/announcer/Voice';
import { FIXED_DT, RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';

const races = Number(process.argv[2] ?? 3);
const quiet = process.argv.includes('quiet');
const text = new Map(allJobs('tr').concat(HORSES.flatMap((h) => jobsOfHorse('tr', h.fullName ?? h.name))).map((j) => [`${j.pack}/${j.key}`, j.text]));
const kinds = new Map<string, number>();
let lines = 0;
let again = 0;
for (let r = 0; r < races; r++) {
  const stage = CAREER_STAGES[(r * 5) % CAREER_STAGES.length];
  const sim = new RaceSimulationEngine({
    mode: 'career', raceName: '', hippodrome: HIPPODROMES.find((h) => h.id === stage.hippodromeId)!, distanceMeters: stage.distanceMeters, surface: stage.surface, weather: stage.weather,
    playerHorse: HORSES[r % HORSES.length], playerJockey: JOCKEYS[0], opponentCount: 9, aiDifficulty: stage.aiDifficulty, seed: 40 + r, stage,
  });
  const said = new Set<string>();
  const voice = {
    has: ({ pack, key }: { pack: string; key: string }) => text.has(`${pack}/${key}`),
    play: ({ pack, key }: { pack: string; key: string }) => {
      const t = text.get(`${pack}/${key}`)!;
      lines++;
      if (said.has(t)) again++;
      said.add(t);
      kinds.set(pack === 'words' ? key.split('.')[0] : key, (kinds.get(pack === 'words' ? key.split('.')[0] : key) ?? 0) + 1);
      if (!quiet) console.log(`${sim.raceTimeSec.toFixed(0).padStart(4)}s ${String(Math.round(stage.distanceMeters - sim.getLeader().distance)).padStart(5)}m  ${t}`);
      return 0.35 + t.length / 15;
    },
    stop: () => {},
  };
  const caller = new Announcer(voice as unknown as Voice);
  const now = () => ({ horses: sim.horses, distanceMeters: stage.distanceMeters, phase: sim.phase, raceTimeSec: sim.raceTimeSec, wet: false, shape: sim.story.shape, rough: false }) as Parameters<Announcer['update']>[1];
  if (!quiet) console.log(`\n${stage.hippodromeId} ${stage.distanceMeters} m ${stage.weather}`);
  caller.welcome(sim.config.hippodrome, stage.distanceMeters, stage.surface, [skyLine(stage.weather), goingLine('iyi')]);
  for (let t = 0; t < 1500; t++) caller.update(FIXED_DT, now());
  for (let t = 0; sim.phase !== 'finished' && t < 60 * 260; t++) {
    const p = sim.getPlayerHorse();
    sim.step(FIXED_DT, { steer: p.blockedAhead ? 0.8 : p.ride.way * 0.8, rhythmJustPressed: sim.phase === 'countdown' && sim.startGate.cursor > 72, breathJustPressed: p.ride.beat < 0.02 && r % 2 === 0, sprintJustPressed: p.pace.stretch && t % 200 === 0, easePaceHeld: false, lookYaw: 0, tempo: p.pace.stretch ? 'push' : 'cruise' });
    caller.update(FIXED_DT, now());
  }
}
console.log(`\n${lines} sentences, ${again} heard twice in the same race`);
console.log([...kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));
