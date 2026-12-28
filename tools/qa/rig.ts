// Dev-only turntable for the runner rig: /tools/qa/rig.html
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { inOwnColours, loadSilk } from '../../src/engine/silkImage';
import { HorseLook, readLook } from '../../src/data/look';
import type { EquippedHorseGear } from '../../src/types/game';
import { HORSES, JOCKEYS } from '../../src/data/roster';
import { buildHorseRig, updateHorseRigAnimation, preloadHorseGlbModel, HorseAnimParams } from '../../src/engine/HorseMeshBuilder';

const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight);
r.toneMapping = THREE.ACESFilmicToneMapping;
r.shadowMap.enabled = true;
document.body.append(r.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#9fb6cf');
const pm = new THREE.PMREMGenerator(r);
scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
const sun = new THREE.DirectionalLight('#fff0d8', 3);
sun.position.set(4, 7, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 1 }));
floor.receiveShadow = true;
scene.add(floor);
const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 100);

type Shot = { turnout?: Partial<HorseLook>; gear?: EquippedHorseGear; horse?: number; jockey?: number; silk?: string; cam: [number, number, number]; look: [number, number, number]; fov?: number; settle?: number; seq?: number; mask?: boolean; cut?: boolean; hide?: string; portrait?: boolean; head?: boolean; p?: Partial<HorseAnimParams> };
(window as unknown as { shot: (s: Shot[]) => Promise<string> }).shot = async (shots) => {
  await preloadHorseGlbModel();
  const cv = document.createElement('canvas');
  const cols = Math.ceil(Math.sqrt(shots.length));
  cv.width = innerWidth * cols;
  cv.height = innerHeight * Math.ceil(shots.length / cols);
  const g = cv.getContext('2d')!;
  await Promise.all(shots.map((s) => s.silk && loadSilk(s.silk)));
  shots.forEach((s, i) => {
    const rig = buildHorseRig({ ...HORSES[s.horse ?? 0], look: s.turnout && readLook(s.turnout), ownCloth: true }, inOwnColours({ ...JOCKEYS[s.jockey ?? 0], silkImage: s.silk }), (s.horse ?? 0) + 1, 4, s.gear);
    scene.add(rig.root);
    if (s.p?.ownEyes) rig.jockeyHead.visible = !!s.head;
    const base: HorseAnimParams = { animState: 'cruise', stridePhase: 0, speedKmh: 60, curvature: 0, jockeyLean: 0.6, jockeyLookYaw: 0, jockeyCelebrate: 0, isWet: false, elapsedSec: 0, stamina: 70 };
    const T = s.settle ?? 1.5;
    const ph = s.p?.stridePhase ?? 0;
    for (let t = 0; t <= T; t += 1 / 60) {
      const o = { ...base, ...s.p, elapsedSec: t, stridePhase: (ph + (t - T) * 2.6 + 100) % 1 };
      if (s.p?.whipTriggerCount && t < T - 0.5 * (s.seq ?? 0.5)) o.whipTriggerCount = 0;
      updateHorseRigAnimation(rig, o);
    }
    cam.position.set(...s.cam);
    cam.fov = s.fov ?? 35;
    cam.updateProjectionMatrix();
    cam.lookAt(...s.look);
    cam.updateMatrixWorld();
    rig.updateLod(cam);
    // near hands are chosen by distance, one pose late
    updateHorseRigAnimation(rig, { ...base, ...s.p, elapsedSec: T + 1 / 60, stridePhase: ph });
    rig.updateLod(cam);
    if (s.hide) rig.root.traverse((o) => { if (o.name && new RegExp(s.hide!).test(o.name)) o.visible = false; });
    if (s.mask) {
      // Black cut-out on white, the source of the logo silhouette.
      scene.background = new THREE.Color('#fff');
      scene.environmentIntensity = sun.intensity = 0;
      floor.visible = false;
      rig.root.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m && !Array.isArray(m) && m.transparent) o.visible = false;
      });
    }
    if (s.portrait || s.cut) {
      // Selection screen thumbnails show just the horse on nothing; the app icon keeps its rider.
      scene.background = null;
      r.setClearColor(0, 0);
      floor.visible = false;
      rig.root.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if ((s.portrait && /^(jockey|whip|cloth|hood)/.test(o.name)) || (m && !Array.isArray(m) && m.transparent)) o.visible = false;
      });
    }
    r.render(scene, cam);
    g.drawImage(r.domElement, (i % cols) * innerWidth, Math.floor(i / cols) * innerHeight);
    scene.remove(rig.root);
    rig.dispose();
  });
  return shots.some((s) => s.portrait || s.cut) ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', 0.9);
};
