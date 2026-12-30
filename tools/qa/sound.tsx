/**
 * The sound of a race without its picture, in real time: `await window.listen(seconds, { hippo, seed, weather, voice, mute })`
 * rides a race from 8 s after the start and gives back what was heard as a WebM. `mute` names the buses to leave out.
 */
import { HIPPODROMES, HORSES, JOCKEYS } from '../../src/data/roster';
import { SpatialAudioEngine } from '../../src/engine/AudioEngine';
import { CameraDirector } from '../../src/engine/CameraDirector';
import { RaceController } from '../../src/engine/RaceController';
import { FIXED_DT, RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';
import { createDefaultSettings } from '../../src/engine/SaveGameManager';
import type { PlayerInputState } from '../../src/types/game';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hands = (): PlayerInputState => ({ steer: 0, rhythmHeld: false, rhythmJustPressed: false, sprintJustPressed: false, easePaceHeld: false } as unknown as PlayerInputState);

(window as any).listen = async (seconds: number, o: { hippo?: string; seed?: number; weather?: string; voice?: boolean; mute?: string[]; from?: number }) => {
  const sim = new RaceSimulationEngine({
    mode: 'free', raceName: 'Ses', hippodrome: HIPPODROMES.find((h) => h.id === (o.hippo ?? 'veliefendi'))!, distanceMeters: 1400, surface: 'dirt', weather: o.weather ?? 'sunny',
    playerHorse: HORSES[1], playerJockey: JOCKEYS[0], opponentCount: 9, aiDifficulty: 0.55, seed: o.seed ?? 7,
  } as any);
  const audio = new SpatialAudioEngine();
  const settings = { ...createDefaultSettings(), commentaryEnabled: !!o.voice };
  audio.ensureStarted();
  const race = new RaceController({ sim, audio, settings });
  race.syncSettings(settings, false);
  await race.prepareVoice(settings);
  await wait(1500);
  const cam = new CameraDirector();
  (cam as any).mode = 'jockey';
  const drive = () => {
    const i = hands();
    const p = sim.getPlayerHorse();
    i.rhythmJustPressed = p.pace.effort < p.pace.center;
    return i;
  };
  while (sim.phase === 'countdown' || sim.raceTimeSec < (o.from ?? 8)) sim.step(FIXED_DT, drive());
  sim.events.hoofEvents.length = 0;
  for (const bus of o.mute ?? []) (audio as any)[bus].gain.setValueAtTime = (audio as any)[bus].gain.setTargetAtTime = () => {};
  for (const bus of o.mute ?? []) (audio as any)[bus].gain.value = 0;
  const tap = audio.openTap(true)!;
  const rec = new MediaRecorder(tap.stream, { audioBitsPerSecond: 160000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => parts.push(e.data);
  rec.start();
  const t0 = performance.now();
  let done = 0;
  const said: string[] = [];
  race.announcer.onLine = (t) => said.push(t);
  while (performance.now() - t0 < seconds * 1000) {
    const due = (performance.now() - t0) / 1000;
    for (; done < due; done += FIXED_DT) race.stepFixed(FIXED_DT, drive(), cam);
    const p = sim.getPlayerHorse();
    audio.updateListener({ x: p.worldX, y: 2.4, z: p.worldZ }, { x: Math.cos(p.headingRad), y: 0, z: Math.sin(p.headingRad) }, 'jockey');
    race.updateFrame(0.016, { onAir: 'jockey', thrill: 0.4 } as any);
    await wait(12);
  }
  await new Promise((r) => { rec.onstop = r; rec.stop(); });
  tap.close();
  audio.stopAll();
  const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { webm: btoa(text), said };
};
