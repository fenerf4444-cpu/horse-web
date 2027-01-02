import { buzz } from '../utils/haptics';
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { HIPPODROMES } from '../data/roster';
import { buildHorseRig, HorseRig, preloadHorseGlbModel, updateHorseRigAnimation } from '../engine/HorseMeshBuilder';
import { buildRaceEnvironment } from '../engine/RaceEnvironment';
import { TrackGeometryEngine } from '../engine/TrackGeometryEngine';
import { detectWebGLCapabilities } from '../engine/WebGLCaps';
import { EquippedHorseGear, HorseProfile, HorseSimState, JockeyProfile } from '../types/game';

export type ShowcaseMode = 'hub' | 'horse' | 'jockey' | 'stable' | 'window';

interface Showcase3DCanvasProps {
  mode: ShowcaseMode;
  horse: HorseProfile;
  jockey: JockeyProfile;
  autoRotate?: boolean;
  equippedGear?: EquippedHorseGear;
  /** On the saddle cloth */
  number?: number;
  onHorseTap?: () => void;
  /** Part of a page that scrolls: up and down moves the page, sideways turns the horse. */
  inPage?: boolean;
  /** Goes up to one part of the horse instead of showing all of it: metres in front of and above its middle, distance, and side. */
  focus?: { x: number; y: number; dist: number; yaw: number };
}

const _look = new THREE.Vector3();
const NO_RUNNERS: HorseSimState[] = [];
/** Sunlit side of the horse with the grandstand behind it. */
const HOME_YAW = -1.02;

/** Menu stage: the chosen horse and jockey standing on the real race track. */
export const Showcase3DCanvas: React.FC<Showcase3DCanvasProps> = ({
  mode,
  horse,
  jockey,
  autoRotate = true,
  equippedGear,
  inPage = false,
  number = 1,
  onHorseTap,
  focus,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({ mode, horse, jockey, autoRotate, equippedGear, number, onHorseTap, focus });
  propsRef.current = { mode, horse, jockey, autoRotate, equippedGear, number, onHorseTap, focus };
  const [contextLost, setContextLost] = useState(false);
  const [dressed, setDressed] = useState(false);

  const yawOffsetRef = useRef(0);
  const pitchOffsetRef = useRef(0.05);
  const zoomOffsetRef = useRef(1.0);
  const draggingRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const pointerDownStartRef = useRef({ x: 0, y: 0 });
  const tapBounceRef = useRef(0);
  const rebuildRigRef = useRef<(() => void) | null>(null);

  const gearKey = JSON.stringify([equippedGear ?? {}, horse.look, horse.visuals]);
  useEffect(() => {
    rebuildRigRef.current?.();
  }, [horse.id, jockey.id, jockey.silkPrimary, jockey.silkSecondary, number, gearKey]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const { isSoftwareGl, isConstrainedCaps } = detectWebGLCapabilities();
    const isCompactGpu =
      window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 640;
    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isCompactGpu || isConstrainedCaps ? 1.5 : 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const sizeOf = (): [number, number] => [
      container.clientWidth || window.innerWidth,
      Math.max(1, container.clientHeight || window.innerHeight),
    ];
    renderer.setSize(...sizeOf());
    container.appendChild(renderer.domElement);

    let frameId = 0;
    let disposed = false;
    let isContextLost = renderer.getContext().isContextLost();
    let lastTime = performance.now();
    let elapsed = 0;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      setContextLost(true);
    };
    const onContextRestored = () => {
      isContextLost = false;
      setContextLost(false);
      if (!disposed) {
        lastTime = performance.now();
        frameId = requestAnimationFrame(tick);
      }
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const track = new TrackGeometryEngine(HIPPODROMES[0], 1600);
    const env = buildRaceEnvironment({
      renderer,
      track,
      surface: 'turf',
      weather: 'sunny',
      isSoftwareGl,
      quality: isConstrainedCaps ? 'low' : isCompactGpu ? 'medium' : 'high',
    });
    const spot = track.sampleHorsePosition(1600 - 30, 3);
    const stage = new THREE.Group();
    stage.position.set(spot.x, spot.y, spot.z);
    stage.rotation.y = -spot.headingRad;
    env.scene.add(stage);
    const camera = new THREE.PerspectiveCamera(42, 1, 0.12, 1300);
    env.scene.add(camera);

    let rig: HorseRig | null = null;
    /** Where the camera has got to on its way to `focus`. */
    const eye = { x: 0, y: 0, dist: 0, yaw: HOME_YAW };
    const setupRig = () => {
      if (disposed || isContextLost) return;
      if (rig) {
        stage.remove(rig.root);
        rig.dispose();
      }
      const cur = propsRef.current;
      rig = buildHorseRig(cur.horse, cur.jockey, cur.number, renderer.capabilities.getMaxAnisotropy(), cur.equippedGear, {
        isPlayer: true,
        showNameplate: false,
      });
      stage.add(rig.root);
    };
    setupRig();
    rebuildRigRef.current = setupRig;
    void Promise.all([env.ready, preloadHorseGlbModel()]).then(() => {
      if (!disposed) setDressed(true);
    });

    function afterDraw(cb: () => void) {
      if (disposed || isContextLost) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl.isContextLost()) {
        isContextLost = true;
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed || isContextLost || gl.isContextLost()) {
          if (sync && gl.isSync(sync)) gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (gl.isSync(sync)) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed || isContextLost) return;
      if (renderer.getContext().isContextLost()) {
        isContextLost = true;
        setContextLost(true);
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;
      const cur = propsRef.current;

      const isBouncing = tapBounceRef.current > 0;
      let bounce = 0;
      if (isBouncing) {
        tapBounceRef.current = Math.max(0, tapBounceRef.current - dt);
        bounce = 1 - tapBounceRef.current / 0.85;
      }
      if (rig) {
        updateHorseRigAnimation(rig, {
          animState: 'gate_wait',
          stridePhase: (elapsed * 0.4) % 1,
          speedKmh: 0,
          curvature: 0,
          jockeyLean: 0.2,
          jockeyLookYaw: isBouncing ? 0 : Math.sin(elapsed * 0.4) * 0.35,
          jockeyCelebrate: isBouncing ? Math.sin(bounce * Math.PI) : 0,
          horseTalk: 0,
          horseTongue: isBouncing || elapsed % 11 > 9.2 ? 1 : 0,
          gogglesUp: true,
          isWet: false,
          legLength: cur.horse.morphology.legLength,
          bodyLength: cur.horse.morphology.bodyLength,
          stamina: 82,
          accelerationMs2: 0,
          elapsedSec: elapsed,
        });
      }

      const [vw, vh] = sizeOf();
      const aspect = vw / vh;
      const portrait = aspect < 1.05;
      const jockeyView = cur.mode === 'jockey';
      // Tall screens keep their lower part for the menu, so the horse is framed in the upper part.
      const picking = cur.mode === 'horse';
      /** A framed picture of its own: the pair fills it, a little above the caption. */
      const framed = cur.mode === 'window';
      const lift = framed ? 0.07 : !portrait ? 0 : cur.mode === 'hub' ? 0.225 : picking ? 0.27 : 0.06;
      const focusY = jockeyView ? 1.95 : 1.3;
      const dist = (framed ? Math.max(4.3, 4.9 / aspect) : jockeyView ? (portrait ? 4 : 3.4) : portrait ? (cur.mode === 'hub' ? 8 : picking ? 8.6 : 6.2) : picking ? 7.4 : 5.4) * zoomOffsetRef.current;
      const sway = cur.autoRotate && !draggingRef.current ? Math.sin(elapsed * 0.22) * 0.42 : 0;
      const goal = cur.focus ?? { x: 0, y: focusY, dist, yaw: HOME_YAW };
      const pull = eye.dist === 0 ? 1 : 1 - Math.exp(-dt * 5);
      for (const k of ['x', 'y', 'yaw'] as const) eye[k] += (goal[k] - eye[k]) * pull;
      eye.dist += ((cur.focus ? goal.dist * (portrait ? 1.35 : 1) * zoomOffsetRef.current : dist) - eye.dist) * pull;
      const yaw = eye.yaw + yawOffsetRef.current + sway * (cur.focus ? 0.4 : 1);
      const pitch = pitchOffsetRef.current;
      camera.aspect = aspect;
      camera.fov = framed ? 42 : portrait ? 56 : 40;
      if (lift) camera.setViewOffset(vw, vh, 0, vh * lift, vw, vh);
      else if (cur.mode === 'hub') camera.setViewOffset(vw, vh, Math.min(vw * 0.56, 540) / 2, 0, vw, vh); // the sheet stands on the right
      else if (picking) camera.setViewOffset(vw, vh, vh <= 520 ? vw * 0.24 : vw * 0.02, 0, vw, vh);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
      camera.position.set(
        eye.x + Math.cos(yaw) * Math.cos(pitch) * eye.dist,
        Math.max(0.35, eye.y + Math.sin(pitch) * eye.dist),
        Math.sin(yaw) * Math.cos(pitch) * eye.dist
      );
      stage.updateMatrixWorld();
      stage.localToWorld(camera.position);
      _look.set(eye.x, eye.y, 0);
      camera.lookAt(stage.localToWorld(_look));

      env.updateWeatherAndEffects(dt, NO_RUNNERS, stage.position, true, undefined, true);
      rig?.updateLod?.(camera);
      renderer.render(env.scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    let orientationTimerA = 0;
    let orientationTimerB = 0;
    const onResize = () => renderer.setSize(...sizeOf());
    const onOrientationChange = () => {
      onResize();
      window.clearTimeout(orientationTimerA);
      window.clearTimeout(orientationTimerB);
      orientationTimerA = window.setTimeout(onResize, 120);
      orientationTimerB = window.setTimeout(onResize, 300);
    };
    const screenOrient = typeof screen !== 'undefined' ? screen.orientation : undefined;
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onOrientationChange);
    screenOrient?.addEventListener?.('change', onOrientationChange);
    window.visualViewport?.addEventListener('resize', onOrientationChange);

    return () => {
      disposed = true;
      rebuildRigRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.clearTimeout(orientationTimerA);
      window.clearTimeout(orientationTimerB);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onOrientationChange);
      screenOrient?.removeEventListener?.('change', onOrientationChange);
      window.visualViewport?.removeEventListener('resize', onOrientationChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      if (rig) {
        stage.remove(rig.root);
        rig.dispose();
      }
      env.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    buzz('tap');
    draggingRef.current = true;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    pointerDownStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - lastPointerRef.current.x;
    const dy = e.clientY - lastPointerRef.current.y;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    yawOffsetRef.current += dx * 0.008;
    pitchOffsetRef.current = THREE.MathUtils.clamp(pitchOffsetRef.current + dy * 0.005, -0.04, 0.6);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (draggingRef.current) {
      const moved = Math.hypot(
        e.clientX - pointerDownStartRef.current.x,
        e.clientY - pointerDownStartRef.current.y
      );
      if (moved < 10) {
        tapBounceRef.current = 0.85;
        propsRef.current.onHorseTap?.();
      }
    }
    draggingRef.current = false;
  };

  const handlePointerLeave = () => {
    draggingRef.current = false;
  };

  const handleWheel = (e: React.WheelEvent) => {
    zoomOffsetRef.current = THREE.MathUtils.clamp(zoomOffsetRef.current + e.deltaY * 0.0008, 0.7, 1.3);
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onWheel={handleWheel}
      className={`relative w-full h-full cursor-grab active:cursor-grabbing bg-[#8fb4d6] ${inPage ? 'touch-pan-y' : 'touch-none'}`}
    >
      <div className={`pointer-events-none absolute inset-0 bg-[#8fb4d6] transition-opacity duration-500 ${dressed ? 'opacity-0' : 'opacity-100'}`} />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#8fb4d6] text-sm font-bold text-white">
          3D Sahne Yeniden Başlatılıyor...
        </div>
      )}
    </div>
  );
};
