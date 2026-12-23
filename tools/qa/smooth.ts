/** `npx tsx tools/qa/smooth.ts`: how far the followed horse trembles on a phone screen, in pixels, at uneven frame times. */
import * as THREE from 'three';
import { HIPPODROMES, HORSES, JOCKEYS } from '../../src/data/roster';
import { CameraDirector } from '../../src/engine/CameraDirector';
import { FIXED_DT, RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';
import { RaceView } from '../../src/engine/RaceView';
import { CameraMode } from '../../src/types/game';

const HEIGHT = 844;
const LIMIT = 0.6;
const input = { steer: 0, rhythmJustPressed: false, sprintJustPressed: false, easePaceHeld: false, lookYaw: 0 };
let bad = 0;

for (const [label, mode, scale, duel] of [
  ['chase', 'follow', 1, false], ['chase slow', 'follow', 0.2, false], ['duel slow', 'follow', 0.2, true], ['rail', 'rail', 1, false],
  ['orbit slow', 'orbit360', 0.08, false], ['heli', 'heli', 1, false],
] as [string, CameraMode, number, boolean][]) {
  const sim = new RaceSimulationEngine({
    mode: 'free', raceName: '', hippodrome: HIPPODROMES[0], distanceMeters: 1600, surface: 'turf', weather: 'sunny',
    playerHorse: HORSES[1], playerJockey: JOCKEYS[0], opponentCount: 7, aiDifficulty: 0.6, seed: 5,
  });
  while (sim.phase === 'countdown' || sim.raceTimeSec < 20) sim.step(FIXED_DT, input);
  const view = new RaceView(sim.horses);
  const cam = new THREE.PerspectiveCamera(54, 390 / HEIGHT, 0.15, 1500);
  const dir = new CameraDirector();
  dir.mode = mode;
  const me = view.of(sim.getPlayerHorse());
  const rival = view.horses.filter((h) => h !== me).sort((a, b) => Math.abs(a.distance - me.distance) - Math.abs(b.distance - me.distance))[0];
  // Bring the pair level, as they are when the close-up starts.
  if (duel) sim.horses.find((h) => h.id === rival.id)!.distance = sim.getPlayerHorse().distance;
  if (duel) dir.playShot({ kind: 'overtake', subject: me, rival, variant: 0, speaker: () => null }, 9, false);
  const p = new THREE.Vector3();
  const xs: number[][] = [];
  let acc = 0;
  for (let f = 0; f < 260; f++) {
    const dt = 1 / 60 + (((f * 7919) % 13) / 13 - 0.5) * 0.006;
    acc += dt * scale;
    while (acc >= FIXED_DT) {
      acc -= FIXED_DT;
      view.mark();
      sim.step(FIXED_DT, input);
    }
    view.live(acc / FIXED_DT);
    dir.update({
      camera: cam, dt, player: me, leader: view.of(sim.getLeader()), track: sim.track, finishLinePos: new THREE.Vector3(), finishLineHeading: 0, raceDistance: 1600, field: view.horses,
    });
    cam.updateMatrixWorld();
    p.set(me.worldX, me.worldY + 1.4, me.worldZ).project(cam);
    if (f > 60) xs.push([p.x * 195, (p.y * HEIGHT) / 2]);
  }
  let sum = 0;
  for (let i = 2; i < xs.length; i++) sum += Math.hypot(xs[i][0] - 2 * xs[i - 1][0] + xs[i - 2][0], xs[i][1] - 2 * xs[i - 1][1] + xs[i - 2][1]) ** 2;
  const px = Math.sqrt(sum / (xs.length - 2));
  if (px > LIMIT) bad++;
  console.log(`${px > LIMIT ? 'FAIL' : 'ok  '} ${label.padEnd(11)} ${px.toFixed(3)} px`);
}
process.exit(bad ? 1 : 0);
