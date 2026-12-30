/**
 * Does the better rider win online? `npx tsx tools/qa/fair.ts [part/parts]` rides the same race from every gate with hands of
 * different quality and prints how often the better ones come home first against the worse ones, on another horse from another gate.
 */
import { FIXED_DT, RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';
import { driveReserve, whipWorthIt } from '../../src/engine/pacing';
import { COURSES, HORSE_IDS, RaceCard } from '../../src/online/protocol';
import { RaceLink } from '../../src/online/RaceLink';
import { onlineRaceConfig } from '../../src/online/raceConfig';
import type { HorseSimState, PlayerInputState } from '../../src/types/game';

/** Seconds the thumb is off, and whether the rider looks for the rail and a way round. */
const HANDS = { sharp: { slip: 0.03, steers: true }, fair: { slip: 0.08, steers: true }, loose: { slip: 0.17, steers: true }, blind: { slip: 0.08, steers: false } };
type Hand = keyof typeof HANDS;

function input(p: HorseSimState, rem: number, hand: Hand): PlayerInputState {
  const { slip, steers } = HANDS[hand];
  const g = p.ride.gauge;
  const luck = (k: number) => (((((g?.strokes ?? 0) * 0.7548 + k) * 97.13) % 1) + ((((g?.strokes ?? 0) * 0.5698 + k) * 57.7) % 1) - 1) * 2;
  return {
    steer: steers ? p.ride.way * 0.8 : 0, rhythmJustPressed: false, easePaceHeld: false, lookYaw: 0,
    sprintJustPressed: p.sprint.charges >= 1 && p.sprint.activeBoostRemaining <= 0 && p.pace.stretch && whipWorthIt(p.stamina, rem),
    gaugeHeld: !g ? false : g.held ? (p.pace.stretch && !p.ride.launch && driveReserve(p.stamina, rem) > 1) || g.fill < g.middle + 2 + luck(p.index * 0.13) * slip * 66.7 : !g.spilled && g.since > 0.28,
  };
}

function ride(course: number, seed: number, seat: number, turn: number, hand: Hand) {
  let now = 0;
  const card: RaceCard = { no: 1, seed, course, startAt: 2000, field: Array.from({ length: 10 }, (_, i) => ({ horse: HORSE_IDS[(i + turn) % HORSE_IDS.length], seat: i === seat ? 0 : null, name: i === seat ? 'Ben' : null })) };
  const link = new RaceLink(card, 0, 0, [], () => now, () => {});
  const sim = new RaceSimulationEngine(onlineRaceConfig(link, 0));
  while (sim.phase !== 'finished' && now < 200_000) {
    now += FIXED_DT * 1000;
    const p = sim.getPlayerHorse();
    const i = input(p, COURSES[course].distance - p.distance, hand);
    if (sim.phase === 'countdown') i.rhythmJustPressed = sim.startGate.cursor > 80;
    sim.step(FIXED_DT, i);
  }
  const p = sim.getPlayerHorse();
  return { time: p.noseCrossTimeSec ?? p.finishTimeSec ?? 999, rank: p.rank, horse: p.id, style: p.profile.style };
}

const spread = (v: number[]) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
/** `what 3`: what the horse, the gate and the traffic are worth on course 3 with the same hands. */
if (process.argv[2] === 'what') {
  const course = Number(process.argv[3] ?? 0);
  const by = new Map<string, number[]>();
  const all: { t: number; keys: string[] }[] = [];
  for (const turn of [0, 5, 7, 10]) for (let seat = 0; seat < 10; seat++) {
    const r = ride(course, 4000 + turn, seat, turn, 'sharp');
    all.push({ t: r.time, keys: [`gate ${seat + 1}`, r.style] });
  }
  const mean = all.reduce((a, r) => a + r.t, 0) / all.length;
  for (const { t, keys } of all) for (const k of keys) (by.get(k) ?? by.set(k, []).get(k)!).push(t - mean);
  console.log(COURSES[course].name, mean.toFixed(2), [...by].sort().map(([k, v]) => `${k} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)}±${spread(v).toFixed(2)}`).join(', '));
  process.exit(0);
}
const [part, parts] = (process.argv[2] ?? '0/1').split('/').map(Number);
for (const course of [0, 1, 8, 11].filter((_, i) => i % parts === part)) {
  const times = {} as Record<Hand, number[]>;
  const horses: Record<string, number> = {};
  const wins: string[] = [];
  for (const hand of Object.keys(HANDS) as Hand[]) {
    const rides = Array.from({ length: 10 }, (_, seat) => ride(course, 4000 + course * 31, seat, 0, hand));
    times[hand] = rides.map((r) => r.time);
    if (hand === 'sharp') rides.forEach((r) => { horses[r.horse] = r.time; });
    wins.push(`${hand} ${(times[hand].reduce((a, b) => a + b, 0) / 10).toFixed(2)}±${spread(times[hand]).toFixed(2)} first of the field ${rides.filter((r) => r.rank === 1).length}/10`);
  }
  const beats = (a: Hand, b: Hand) => { let n = 0; for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) if (i !== j && times[a][i] < times[b][j]) n++; return `${a}>${b} ${Math.round((n / 90) * 100)}%`; };
  console.log(COURSES[course].name, COURSES[course].distance, '|', wins.join(', '), '|', beats('sharp', 'fair'), beats('fair', 'loose'), beats('sharp', 'loose'), beats('fair', 'blind'));
  console.log('   sharp by gate', times.sharp.map((t) => t.toFixed(2)).join(' '), '| by horse', Object.entries(horses).sort((a, b) => a[1] - b[1]).map(([h, t]) => `${h}:${t.toFixed(1)}`).join(' '));
}
