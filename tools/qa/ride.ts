/** `npx tsx tools/qa/ride.ts [races] [riders] [horse] [training]`: rides every horse with different riding habits and prints how each one fares. With a horse it rides that one through the whole career. */
import { CAREER_STAGES, HIPPODROMES, HORSES, JOCKEYS } from '../../src/data/roster';
import { rivalStrength, startStory } from '../../src/engine/careerStory';
import { FIXED_DT, RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';
import { driveReserve, whipWorthIt } from '../../src/engine/pacing';
import { HorseSimState, PlayerInputState, TempoStep } from '../../src/types/game';

type Rider = (i: PlayerInputState, p: HorseSimState, rem: number, t: number, sim: RaceSimulationEngine) => void;

const clear = (sim: RaceSimulationEngine, p: HorseSimState, lane: number) =>
  lane >= 0 && lane < sim.track.config.laneCount &&
  !sim.horses.some((o) => o !== p && Math.abs(o.lane - lane) < 0.95 && o.distance - p.distance > -3 && o.distance - p.distance < 7);
const patient: Rider = (i, p, rem, t, sim) => {
  if (!p.pace.stretch) tempo(i, p, rem, t, sim);
  else i.pushHeld = driveReserve(p.stamina, rem) > 1 || p.pace.effort < 62;
};
const steer: Rider = (i, p, rem, t, sim) => {
  if (p.blockedAhead || (p.pace.stretch && !clear(sim, p, p.lane))) i.steer = clear(sim, p, p.lane + 1.1) ? 0.9 : clear(sim, p, p.lane - 1.1) ? -0.9 : 0.5;
  else if (!p.pace.stretch && p.lane > 0.6 && clear(sim, p, p.lane - 1)) i.steer = -0.6;
};
/** Reacts late and only when the marker is clearly off, like a thumb on a phone. */
const tempo: Rider = (i, p, _rem, t) => {
  if (p.pace.stretch) i.pushHeld = true;
  else if (p.pace.effort < p.pace.center - p.pace.half * 0.4) i.rhythmJustPressed = t % 24 === 0;
  else if (p.pace.effort > p.pace.center + p.pace.half * 0.8) i.easePaceHeld = true;
};
/** Drives in time with the stride, a little unevenly. */
const onBeat = (share: number): Rider => (i, p, _rem, t) => {
  if (p.pace.effort > p.pace.center + p.pace.half * 0.8 && !p.pace.stretch) i.easePaceHeld = true;
  i.pushHeld = false;
  const beat = Math.floor(t / 51);
  i.rhythmJustPressed = p.ride.beat < 0.02 && ((beat * 37) % 100) / 100 < share;
};
/** Takes a pull in the middle of the race to have more for the straight. */
const breather: Rider = (i, p) => {
  if (p.distance > 600 && p.distance < 700) { i.easePaceHeld = true; i.rhythmJustPressed = false; }
};
const mash: Rider = (i, _p, _rem, t) => { i.rhythmJustPressed = t % 12 === 0; i.sprintJustPressed = t % 40 === 0; };
const whip = (when: (p: HorseSimState, rem: number) => boolean): Rider => (i, p, rem) => {
  if (p.sprint.charges >= 1 && p.sprint.activeBoostRemaining <= 0 && !p.blockedAhead && when(p, rem)) i.sprintJustPressed = true;
};
const step = (choose: (p: HorseSimState, rem: number) => TempoStep): Rider => (i, p, rem) => { i.tempo = choose(p, rem); };
let told: TempoStep | undefined;
/** Goes the way the screen points. */
const sideways: Rider = (i, p) => { i.steer = p.ride.way * 0.8; };
const riders: Record<string, Rider[]> = {
  idle: [],
  flatOut: [(i, p) => { i.pushHeld = p.pace.effort < 92; }, steer, whip(() => true)],
  whipEarly: [tempo, steer, whip(() => true)],
  whipLate: [patient, steer, whip((_p, rem) => rem < 110)],
  rhythm70: [onBeat(0.7), steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem) && p.ride.beat < 0.05)],
  rhythm100: [onBeat(1), steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem) && p.ride.beat < 0.05)],
  breather: [onBeat(0.7), breather, steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem) && p.ride.beat < 0.05)],
  mash: [mash, steer],
  noSteer: [tempo, whip((p) => p.pace.stretch)],
  casual: [tempo, steer, whip((p) => p.pace.stretch)],
  good: [patient, steer, whip((p, rem) => p.pace.stretch && driveReserve(p.stamina, rem) > 1)],
  hinted: [patient, steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem))],
};
/** Goes with the horse's breath through the ring, a little unevenly. */
const breathe = (share: number): Rider => (i, p, _rem, t) => { i.breathJustPressed = p.ride.beat < 0.02 && ((Math.floor(t / 51) * 37) % 100) / 100 < share; };
/** Lets go in the middle of the gold, `slip` seconds off on average, and rests a moment between strokes. */
const bar = (slip: number): Rider => (i, p, rem) => {
  const g = p.ride.gauge;
  if (!g) return void (i.gaugeHeld = false);
  const luck = (k: number) => (((g.strokes * 0.7548 + k) * 97.13) % 1 + ((g.strokes * 0.5698 + k) * 57.7) % 1 - 1) * 2;
  if (g.held) i.gaugeHeld = (p.pace.stretch && !p.ride.launch && driveReserve(p.stamina, rem) > 1) || g.fill < g.middle + 2 + luck(0.31) * slip * 66.7;
  else i.gaugeHeld = !g.spilled && g.since > 0.28;
};
/** The same person on each of the three controls: the same thumb, `slip` seconds off, and the same decisions. */
const hands = (way: 'ring' | 'beat' | 'bar', slip: number): Rider => {
  let due = -1, n = 0, held = 0;
  const luck = () => { n++; return (((n * 0.7548 * 97.13) % 1) + ((n * 0.5698 * 57.7) % 1) - 1) * 1.7 * slip; };
  return (i, p, rem, t, sim) => {
    if (t === 0) { due = -1; n = 0; held = 0; }
    const g = p.ride.gauge;
    const attack = p.pace.stretch && !p.ride.launch && driveReserve(p.stamina, rem) > 1;
    if (way === 'bar') {
      if (!g) return void (i.gaugeHeld = false);
      if (g.held && held === 0) held = luck() + 0.03;
      if (!g.held) held = 0;
      i.gaugeHeld = g.held ? attack || g.fill < g.middle + (held * 100) / 1.5 : !g.spilled && g.since > 0.2;
      return;
    }
    // Aims every touch at the coming beat
    const now = sim.raceTimeSec;
    if (due < 0 && p.ride.beat > 0.45 && p.ride.beat < 0.6) due = now + (1 - p.ride.beat) * p.ride.beatSec + 0.03 + luck();
    const touch = due >= 0 && now >= due;
    if (touch) due = -1;
    const step = attack || (p.ride.launch && p.ride.advice.step === 'all') ? 'all' : p.ride.advice.step === 'all' ? 'push' : p.ride.advice.step;
    if (way === 'ring') { i.tempo = step; i.breathJustPressed = touch; return; }
    i.rhythmJustPressed = touch && step !== 'hold';
    i.easePaceHeld = step === 'hold' && p.pace.effort > p.pace.center - p.pace.half - 12;
    i.pushHeld = attack || (!p.pace.stretch && step === 'push' && p.pace.effort < (p.pace.stretch ? 76 : p.pace.center + p.pace.half + 7));
  };
};
Object.assign(riders, {
  buttons: [step((p, rem) => (!p.pace.stretch ? 'cruise' : driveReserve(p.stamina, rem) > 1 ? 'all' : 'push')), steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem))],
  breath70: [step((p, rem) => (!p.pace.stretch ? 'cruise' : driveReserve(p.stamina, rem) > 1 ? 'all' : 'push')), breathe(0.7), steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem))],
  breath100: [step((p, rem) => (!p.pace.stretch ? 'cruise' : driveReserve(p.stamina, rem) > 1 ? 'all' : 'push')), breathe(1), steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem))],
  breathMash: [step((p, rem) => (!p.pace.stretch ? 'cruise' : driveReserve(p.stamina, rem) > 1 ? 'all' : 'push')), (i, _p, _rem, t) => { i.breathJustPressed = t % 9 === 0; }, steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem))],
  late: [step((p, rem) => (!p.pace.stretch ? 'cruise' : driveReserve(p.stamina, rem) > 1.35 ? 'all' : 'push')), steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem))],
  /** Does what the screen says, a moment late, and nothing else. */
  guided: [(i, p, rem) => { i.tempo = p.ride.adviceFor > 0.5 || !told ? p.ride.advice.step : told; told = i.tempo; if (rem < 5) told = undefined; }, sideways, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem))],
  gaugeSharp: [bar(0.03), steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem))],
  gaugeFair: [bar(0.07), steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem))],
  gaugeLoose: [bar(0.16), steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem))],
  gaugeMash: [(i, _p, _rem, t) => { i.gaugeHeld = t % 16 < 8; }, steer, whip((p) => p.pace.stretch)],
  gaugeIdle: [(i) => { i.gaugeHeld = false; }, steer],
  ...Object.fromEntries([0.03, 0.08, 0.14, 0.22].flatMap((slip) => (['ring', 'beat', 'bar'] as const).map((way) => [`${way}${Math.round(slip * 100)}`, [hands(way, slip), steer, whip((p, rem) => p.pace.stretch && p.ride.launch !== null && whipWorthIt(p.stamina, rem))]]))),
  buttonsPull: [step((p, rem) => (p.distance > 600 && p.distance < 700 ? 'hold' : !p.pace.stretch ? 'cruise' : driveReserve(p.stamina, rem) > 1 ? 'all' : 'push')), steer, whip((p, rem) => p.pace.stretch && whipWorthIt(p.stamina, rem) && p.ride.beat < 0.05)],
  buttonsLazy: [step((p) => (p.pace.stretch ? 'all' : 'cruise')), steer, whip((p) => p.pace.stretch)],
  buttonsPush: [step((p) => (p.pace.stretch ? 'all' : 'push')), steer, whip((p) => p.pace.stretch)],
  buttonsAll: [step(() => 'all'), steer, whip((p) => p.pace.stretch)],
  buttonsIdle: [step(() => 'cruise')],
});
const reps = Number(process.argv[2] ?? 2);
const blank = (): PlayerInputState => ({ steer: 0, rhythmJustPressed: false, sprintJustPressed: false, easePaceHeld: false, lookYaw: 0 });

for (const [name, parts] of Object.entries(riders)) {
  if (process.argv[3] && !process.argv[3].split(',').includes(name)) continue;
  const byStage = new Map<number, number[]>();
  const byStyle = new Map<string, number[]>();
  const attacks: Record<string, number> = {};
  const under: number[] = [];
  let quick = 0, deeps = 0, won = 0, clock = 0, stretch = 0, end = 0, n = 0, zone = 0, passes = 0, whips = 0, balks = 0, burn = 0, tactic = 0, near = 0, alone = 0, ticks = 0, swaps = 0;
  const solo = process.argv[4];
  const trained = Number(process.argv[5] ?? 0);
  for (const lvl of solo ? CAREER_STAGES.map((s) => s.level) : [1, 3, 5, 8, 12]) {
    const stage = CAREER_STAGES[lvl - 1];
    for (const horse of HORSES) {
      if (solo ? horse.id !== solo : horse.preferredDistances[0] > stage.distanceMeters || horse.preferredDistances[1] < stage.distanceMeters) continue;
      for (let r = 0; r < reps; r++) {
        const sim = new RaceSimulationEngine({
          mode: 'career', raceName: '', hippodrome: HIPPODROMES.find((h) => h.id === stage.hippodromeId)!, distanceMeters: stage.distanceMeters,
          surface: stage.surface, weather: stage.weather, playerHorse: horse, playerJockey: JOCKEYS[r % 4], opponentCount: 9,
          aiDifficulty: stage.aiDifficulty, seed: 900 + r * 71 + lvl, stage, playerCareerTier: solo ? lvl : undefined,
          story: solo ? { chapter: lvl, kind: 'main', rivals: rivalStrength({ ...startStory(horse.id), chapter: lvl }, 'main') } : undefined,
          playerUpgrades: { speed: trained, stamina: trained, sprint: trained, acceleration: trained, cornering: trained, wetTrack: trained },
        });
        while (sim.phase === 'countdown') sim.step(FIXED_DT, { ...blank(), rhythmJustPressed: name !== 'idle' && sim.startGate.cursor > 72 });
        let t = 0, seen = false, rank = 0, was = 0;
        while (sim.phase === 'racing' && t < 15000) {
          const p = sim.getPlayerHorse();
          const i = blank();
          for (const part of parts) part(i, p, stage.distanceMeters - p.distance, t, sim);
          sim.step(FIXED_DT, i);
          for (const e of sim.events.rideEvents) { if (e === 'balk') balks++; if (e === 'burnout') burn++; }
          tactic += Math.abs(p.ride.tactic) * FIXED_DT;
          if (p.pace.stretch && !seen) { seen = true; stretch += p.stamina; rank = p.rank; }
          const gaps = sim.horses.filter((o) => o !== p).map((o) => Math.abs(o.distance - p.distance));
          near += gaps.filter((g) => g < 8).length; alone += gaps.every((g) => g > 8) ? 1 : 0; ticks++;
          if (t > 300 && p.rank !== was) swaps++;
          was = p.rank;
          t++;
        }
        const p = sim.getPlayerHorse();
        whips += p.sprint.totalUsed;
        quick = Math.max(quick, stage.distanceMeters / (p.finishTimeSec ?? 1e9)); won += p.ride.windWon; clock += p.finishTimeSec ?? 0; deeps += p.ride.deepBreaths; if (p.ride.underdog > 0.6) { under.push(p.rank); } attacks[p.ride.launch ?? 'none'] = (attacks[p.ride.launch ?? 'none'] ?? 0) + 1;
        passes += rank - p.rank; end += p.stamina; zone += p.rhythm.perfectCount / Math.max(1, p.rhythm.totalAttempts); n++;
        (byStage.get(lvl) ?? byStage.set(lvl, []).get(lvl)!).push(p.rank);
        (byStyle.get(horse.style) ?? byStyle.set(horse.style, []).get(horse.style)!).push(p.rank);
      }
    }
  }
  const show = (m: Map<unknown, number[]>) => [...m].map(([k, v]) => `${k}:${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}/${Math.round((v.filter((x) => x === 1).length / v.length) * 100)}%`).join(' ');
  console.log(name.padEnd(10), `top ${quick.toFixed(1)} m/s time ${(clock / n).toFixed(2)} breath +${(won / n).toFixed(1)} deep ${(deeps / n).toFixed(1)} underdog ${under.length}x wins ${Math.round(under.filter((x) => x === 1).length / Math.max(1, under.length) * 100)}% ${JSON.stringify(attacks)} zone ${(zone / n * 100).toFixed(0)}% stretch ${(stretch / n).toFixed(0)} end ${(end / n).toFixed(0)} gained ${(passes / n).toFixed(1)} whips ${(whips / n).toFixed(1)} balks ${(balks / n).toFixed(1)} burnt ${(burn / n).toFixed(1)} wrong ${(tactic / n).toFixed(0)}s company ${(near / ticks).toFixed(1)} alone ${(alone / ticks * 100).toFixed(0)}% swaps ${(swaps / n).toFixed(0)} |`, show(byStage), '|', show(byStyle));
}
