import * as THREE from 'three';
import { courseFor } from '../../src/data/tracks';
import { HIPPODROMES, HORSES, JOCKEYS } from '../../src/data/roster';
import { buildHorseRig, preloadHorseGlbModel, updateHorseRigAnimation } from '../../src/engine/HorseMeshBuilder';
import { buildRaceEnvironment } from '../../src/engine/RaceEnvironment';
import { TrackGeometryEngine } from '../../src/engine/TrackGeometryEngine';

/** Dev-only scenery viewer: `await window.show({...})` renders one frame. */
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const w = window as unknown as Record<string, unknown>;
w.show = async (o: any) => {
  renderer.setSize(o.w, o.h);
  const track = new TrackGeometryEngine(courseFor(HIPPODROMES[o.hippo ?? 0], o.surface), o.dist ?? 1600);
  const env = buildRaceEnvironment({ renderer, track, surface: o.surface, weather: o.weather, isSoftwareGl: false, quality: o.quality ?? 'high' });
  await Promise.all([env.ready, preloadHorseGlbModel()]);
  const cam = new THREE.PerspectiveCamera(o.fov ?? 55, o.w / o.h, 0.14, 1300);
  const horses: any[] = [];
  for (let i = 0; i < (o.n ?? 8); i++) {
    const d = (o.d ?? 0) - (o.d ? ((i * 37) % 11) * 1.1 : 0);
    const p = track.sampleHorsePosition(d, i % track.config.laneCount);
    const rig = buildHorseRig(HORSES[i], JOCKEYS[i % JOCKEYS.length], i + 1, 8, HORSES[i].defaultGear, { isPlayer: i === 0, showNameplate: false });
    env.scene.add(rig.root);
    rig.root.position.set(p.x, p.y, p.z);
    rig.root.rotation.y = -p.headingRad;
    horses.push({ id: HORSES[i].id, profile: HORSES[i], jockey: JOCKEYS[i % JOCKEYS.length], rank: i + 1, gateNumber: i, distance: d, lane: i, worldX: p.x, worldY: p.y, worldZ: p.z, headingRad: p.headingRad, speedKmh: o.d ? 60 : 0, speedMs: o.d ? 16.6 : 0, stridePhase: (i * 0.37) % 1, sprint: { activeBoostRemaining: 0 }, rig });
  }
  const at = track.sampleHorsePosition(o.d ?? 0, o.lane ?? 4);
  const focus = new THREE.Vector3(at.x, at.y, at.z);
  const F = new THREE.Vector3(at.tangentX, 0, at.tangentZ), N = new THREE.Vector3(at.normalX, 0, at.normalZ);
  for (let k = 0; k < 40; k++) {
    for (const h of horses) if (o.d) {
      const back = (39 - k) * 0.05;
      const p = track.sampleHorsePosition(h.distance - back * 16.6, h.lane);
      Object.assign(h, { worldX: p.x, worldZ: p.z, stridePhase: (h.stridePhase + 0.05 * 2.4) % 1 });
    }
    env.updateWeatherAndEffects(0.05, horses, focus, Boolean(o.d), undefined, false);
  }
  for (const h of horses) for (let k = 0; k < 4; k++) updateHorseRigAnimation(h.rig, { animState: o.d ? 'gallop' : 'idle', stridePhase: h.stridePhase, speedKmh: h.speedKmh, curvature: at.curvature, jockeyLean: 0.7, jockeyLookYaw: 0, jockeyCelebrate: 0, isWet: false, legLength: 1, elapsedSec: 1 + k * 0.05, stamina: 60, isCheckingRein: false, accelerationMs2: 0, wetnessLevel: 0, bodyLength: 1, sprintRemaining: 0, whipSide: 'right', whipTriggerCount: 0, headToHeadStretch: 0 } as any);
  const V = (a: number[]) => focus.clone().addScaledVector(F, a[0]).addScaledVector(N, a[2]).add(new THREE.Vector3(0, a[1], 0));
  cam.position.copy(V(o.from));
  cam.lookAt(V(o.to));
  cam.updateMatrixWorld();
  horses.forEach((h) => h.rig.updateLod?.(cam));
  const t = performance.now();
  renderer.render(env.scene, cam);
  const info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
  const url = renderer.domElement.toDataURL('image/jpeg', 0.9);
  env.dispose();
  return { url, info, ms: performance.now() - t };
};
w.ready = true;
