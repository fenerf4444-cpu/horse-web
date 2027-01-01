/**
 * Dev-only race harness with a manual clock.
 * `await window.run({ seconds, fps, input })` advances the real RaceCanvas3D and draws only the last frame.
 */
import React, { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import '../../src/fonts';
import '../../src/index.css';
import { LiveRaceHud } from '../../src/components/LiveRaceHud';
import { ReplayHud } from '../../src/components/ReplayHud';
import { ReplayHud as ReplayState } from '../../src/engine/ReplayStage';
import { HudSnapshot, RaceCanvas3D, RaceControllerHandle } from '../../src/components/RaceCanvas3D';
import { courseFor } from '../../src/data/tracks';
import { HIPPODROMES, HORSES, JOCKEYS } from '../../src/data/roster';
import { createDefaultSettings } from '../../src/engine/SaveGameManager';
import { CLIP_HEIGHT } from '../../src/engine/FinishClip';
import { clipCaption } from '../../src/engine/raceNewspaper';
import { RaceSimulationEngine } from '../../src/engine/RaceSimulationEngine';
import { CameraDirector } from '../../src/engine/CameraDirector';
import { PostRaceModal } from '../../src/components/PostRaceModal';
import { HORSE_IDS } from '../../src/online/protocol';
import { onlineRaceConfig } from '../../src/online/raceConfig';
import { RaceLink } from '../../src/online/RaceLink';
import { PhotoFinishEntry, RaceResultSummary } from '../../src/types/game';

const q = new URLSearchParams(location.search);
const w = window as unknown as Record<string, any>;
let clock = 1000;
let frames: FrameRequestCallback[] = [];
performance.now = () => clock;
window.requestAnimationFrame = (cb) => frames.push(cb);
window.cancelAnimationFrame = () => {};
// Report a normal GPU so shadows and MSAA are exercised on the software rasteriser too.
const gp = WebGL2RenderingContext.prototype.getParameter;
WebGL2RenderingContext.prototype.getParameter = function (p: number) {
  const v = gp.call(this, p);
  return typeof v === 'string' && /SwiftShader|llvmpipe/i.test(v) ? 'QA GPU' : v;
};
let draw = true;
for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) {
  const orig = WebGL2RenderingContext.prototype[name] as (...a: unknown[]) => void;
  (WebGL2RenderingContext.prototype as any)[name] = function (...a: unknown[]) {
    // Stills are 1280 wide; so is the film, of which the last picture is enough
    if (draw || ((this.canvas as HTMLCanvasElement).width === 1280 && (this.canvas as HTMLCanvasElement).height !== CLIP_HEIGHT)) orig.apply(this, a);
  };
}

const hippo = HIPPODROMES[Number(q.get('hippo') ?? 0)];
const cfg: any = {
  mode: 'free', raceName: q.get('name') ?? 'Marmara Sprint Koşusu', hippodrome: hippo, distanceMeters: Number(q.get('dist') ?? 1200),
  surface: q.get('surface') ?? 'dirt', weather: q.get('weather') ?? 'sunny', playerHorse: HORSES[Number(q.get('horse') ?? 1)], playerJockey: JOCKEYS[0],
  opponentCount: Number(q.get('n') ?? 9), aiDifficulty: Number(q.get('ai') ?? 0.55), seed: Number(q.get('seed') ?? 7),
};
// `online`: a race of ten people, all of whose horses this page rides
if (q.has('online')) {
  const people = ['Yeni', 'Dört Nal', 'Ayşe', 'Rüzgâr34', 'Mehmet', 'Kara Kız', null, null, null, 'Zeynep B'];
  const card = { no: 1, seed: cfg.seed, course: 0, startAt: 8000, field: people.map((name, i) => ({ horse: HORSE_IDS[i], seat: name ? i : null, name })) };
  Object.assign(cfg, onlineRaceConfig(new RaceLink(card, 0, 0, [], () => clock, () => {}), 0));
}
const settings = { ...createDefaultSettings(), adaptiveResolution: false, graphicsQuality: (q.get('q') ?? 'high') as any, announcerLanguage: (q.get('lang') ?? 'tr') as any, tempoControl: (q.get('tempo') ?? 'buttons') as any, steerControl: (q.get('steer') ?? 'buttons') as any, leftHandedMobile: q.has('left'), buttonScale: Number(q.get('size') ?? 1) };

function App() {
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [tape, setTape] = useState<ReplayState | null>(null);
  const [result, setResult] = useState<{ s: RaceResultSummary; photo: PhotoFinishEntry } | null>(null);
  const ctl = useRef<RaceControllerHandle | null>(null);
  /** `watch()` after the finish plays the saved film of the race, as the yard does. */
  const [saved, setSaved] = useState<ReturnType<RaceControllerHandle['buildLast10SecReplay']> | null>(null);
  w.watch = () => setSaved(ctl.current!.buildLast10SecReplay());
  w.ctl = ctl;
  w.hud = hud;
  return (
    <div className="relative w-full h-[100dvh] overflow-hidden">
      <RaceCanvas3D key={saved ? 'saved' : 'live'} savedReplay={saved ?? undefined} raceConfig={cfg} settings={settings} controllerRef={ctl} onHudUpdate={(h) => { w.hud = h; setHud(h); }} onReplayUpdate={(r) => { w.tape = r; setTape(r); }}
        onRaceFinished={(s, photo) => { w.result = s; if (q.has('results')) setResult({ s, photo }); }} onPauseToggle={() => {}} />
      {hud?.phase === 'replay' && tape && <ReplayHud state={tape} title={cfg.raceName} controls={() => ctl.current?.replay ?? null} canChooseScope onExit={() => {}}
        share={result ? { film: { make: (cv, cap, on, cut, voice) => ctl.current!.filmRace(cv, cap, on, cut, voice), cancel: () => ctl.current?.cancelFilm() }, caption: clipCaption(result.s, result.photo) } : undefined} />}
      {hud && hud.phase !== 'replay' && <LiveRaceHud hud={hud} settings={settings} controllerRef={ctl} onPause={() => {}} onOpenResults={() => {}} />}
      {result && <PostRaceModal summary={result.s} photoEntry={result.photo} hasNextStage={false} onNextStage={() => {}} onRetry={() => {}} onWatchReplay={() => {}} onSaveReplay10s={() => true} film={{ make: (cv, cap, on, cut, voice) => ctl.current!.filmRace(cv, cap, on, cut, voice), cancel: () => ctl.current?.cancelFilm() }} onUpgradeHorse={() => {}} onMainMenu={() => {}} onDoublePrize={q.has('ads') ? async () => true : undefined} />}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);

const stepRace = RaceSimulationEngine.prototype.step;
/** The running race, for a page that wants to put its horses somewhere: `w.stage` is called before every step. */
RaceSimulationEngine.prototype.step = function (dt, input) {
  w.sim = this;
  w.stage?.(this);
  stepRace.call(this, dt, input);
};

const aim = CameraDirector.prototype.update;
CameraDirector.prototype.update = function (p) {
  w.director = this;
  aim.call(this, p);
  // A page may put its own lens somewhere, to look at a horse from close by
  w.eye?.(p);
};

let drove = false;
/** Plays like a decent human: drives on the beat, drifts inside, whips in the straight. */
function autopilot(h: HudSnapshot) {
  const c = w.ctl.current as RaceControllerHandle;
  if (h.phase === 'countdown' && !h.startGate.locked && h.startGate.cursor > 78 && h.startGate.cursor < 89) c.triggerStartGate();
  if (h.phase !== 'racing') return;
  if (h.pace) {
    const beat = c.beat();
    const onBeat = beat < 0.08 && !drove;
    drove = beat < 0.08;
    if (onBeat && !h.tempo) c.triggerRhythm();
    if (h.tempo) {
      const step = !h.pace.stretch ? (h.stamina < (h.breathDue ?? 0) - 6 ? 'hold' : 'cruise') : (h.allOutFrom ?? 0) > h.remainingMeters ? 'all' : 'push';
      if (onBeat || step !== h.tempo) c.setTempo(step);
    }
    const g = c.gauge();
    const attack = h.pace.stretch && !h.ride?.launch && (h.allOutFrom ?? 0) > h.remainingMeters;
    if (!g && !h.tempo) c.setPush(attack);
    if (g) c.setPush(g.held ? attack || g.fill < g.middle + 1 : !g.spilled && g.since > 0.28);
    c.setEasePace(!g && !h.pace.stretch && h.pace.effort > h.pace.high);
  }
  c.setJoystickSteer(h.blockedAhead ? (h.freeSide === 'left' ? -0.8 : 0.8) : h.lane > 2.2 ? (courseFor(hippo, cfg.surface).clockwise ? 0.35 : -0.35) : 0);
  if (h.driveReady && !h.isSprinting && h.sprintCharges > 0 && c.beat() < 0.12) c.triggerSprint();
}

w.run = async (o: { seconds?: number; fps?: number; auto?: boolean; until?: string; max?: number; draw?: boolean }) => {
  const fps = o.fps ?? 30;
  const stop = o.until ? (new Function('h', `return (${o.until})`) as (h: HudSnapshot) => boolean) : null;
  const total = Math.round((o.seconds ?? o.max ?? 60) * fps);
  let i = 0;
  const step = () => {
    clock += 1000 / fps;
    const list = frames;
    frames = [];
    flushSync(() => list.forEach((f) => f(clock)));
    if (o.auto !== false && w.hud) autopilot(w.hud);
  };
  for (; i < total; i++) {
    draw = o.draw === true;
    step();
    if (i % 20 === 0) await new Promise((r) => setTimeout(r, 0));
    if (stop && w.hud && stop(w.hud)) break;
  }
  draw = true;
  step();
  const h = w.hud as HudSnapshot | null;
  return h && { t: h.raceTimeSec.toFixed(2), rank: h.rank, rem: h.remainingMeters, kmh: h.speedKmh, st: h.stamina, cin: h.cinematic, phase: h.phase, cam: h.cameraMode };
};
w.shoot = () => { draw = true; };
w.ready = true;
