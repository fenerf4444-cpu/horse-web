/** `npx tsx tools/qa/daily.ts`: the first race can be won with one button, the race of the day is the same every time, and a ghost survives its link. */
import assert from 'node:assert/strict';
import { HORSES } from '../../src/data/roster';
import { dailyConfig } from '../../src/engine/dailyRace';
import { autoRider, firstRaceConfig, joinStraight } from '../../src/engine/firstRace';
import { ghostAt, packGhost, readGhost } from '../../src/engine/ghost';
import { FIXED_DT, RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';
import type { PlayerInputState } from '../../src/types/game';

const idle: PlayerInputState = { steer: 0, rhythmJustPressed: false, sprintJustPressed: false, easePaceHeld: false, lookYaw: 0 };

/** Runs to the player's finish, pressing the one button `at` seconds after the handover (never when null). */
function first(at: number | null) {
  const sim = new RaceSimulationEngine(firstRaceConfig(HORSES[2]));
  joinStraight(sim);
  const p = sim.getPlayerHorse();
  const from = sim.raceTimeSec;
  const joinedAt = [...sim.horses].sort((a, b) => b.distance - a.distance).indexOf(p) + 1;
  const rider = autoRider(sim);
  let pressed = false;
  for (let i = 0; i < 6000 && !p.finished; i++) {
    const press: boolean = at !== null && !pressed && sim.raceTimeSec - from >= at;
    pressed ||= press;
    sim.step(FIXED_DT, rider.ride({ ...idle, sprintJustPressed: press }));
  }
  return { joinedAt, rank: p.rank, seconds: +(sim.raceTimeSec - from).toFixed(1) };
}

const results = [0.5, 3, 8, 14, null].map((at) => ({ at, ...first(at) }));
console.table(results);
assert.ok(results.every((r) => r.joinedAt === 3), 'the straight is joined in third place');
assert.equal(results[1].rank, 1, 'a press early in the straight wins');

function day(n: number) {
  const sim = new RaceSimulationEngine(dailyConfig(n, null, true));
  const rider = autoRider(sim);
  const p = sim.getPlayerHorse();
  let pressed = false;
  for (let i = 0; i < 60 * 200 && !p.finished; i++) {
    const press: boolean = !pressed && sim.config.distanceMeters - p.distance < 350;
    pressed ||= press;
    sim.step(FIXED_DT, rider.ride({ ...idle, sprintJustPressed: press }));
  }
  return { course: sim.config.raceName, horse: p.profile.name, rank: p.rank, time: p.finishTimeSec!, trail: sim.trail };
}

const days = Array.from({ length: 14 }, (_, i) => day(20800 + i));
console.table(days.map(({ trail, ...d }) => ({ ...d, points: trail.length })));
assert.deepEqual(day(20800), days[0], 'the same day is the same race');

const d = days[0];
const link = packGhost({ day: 20800, timeSec: d.time, place: d.rank, name: 'Deneme', trail: d.trail });
const back = readGhost(link)!;
assert.ok(back && back.name === 'Deneme' && back.day === 20800 && back.place === d.rank);
assert.ok(d.trail.every(([m, lane], i) => Math.abs(back.trail[i][0] - m) <= 0.06 && Math.abs(back.trail[i][1] - lane) <= 0.03), 'the ghost runs where the horse ran');
assert.ok(ghostAt(back, d.time + 1).finished);
assert.equal(readGhost('AAAA'), null);
assert.equal(readGhost('<script>'), null);
console.log(`ok, a ghost link is ${link.length} characters`);
