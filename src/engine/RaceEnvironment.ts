import * as THREE from 'three';
import { createTrackLife } from './environment/trackLife';
import { createRaceday } from './environment/raceday';
import { JOCKEYS } from '../data/roster';
import { createCrowdFlair } from './environment/crowdFlair';
import { DynamicWeatherState, GraphicsQuality, HorseSimState, SurfaceType, WeatherType } from '../types/game';
import { createSkyDome, getAtmosphere, type SkyLook, SkyMood, sunDirection } from './environment/atmosphere';
import { SkyReflections } from './environment/reflections';
import { TrackEffects } from './environment/effects';
import { createGround } from './environment/ground';
import { createTurfBlades } from './environment/turfBlades';
import { createCrowd, createGrass, createTrees } from './environment/sprites';
import {
  createBoards,
  createCourseFlags,
  createFlags,
  createFloodlights,
  createGlassMaterial,
  createGrandstand,
  createHorizon,
  createPosts,
  createRails,
  createStartGate,
  createVideoBoard,
  weathered,
} from './environment/structures';
import { TrackGeometryEngine } from './TrackGeometryEngine';

export interface RaceEnvironment {
  scene: THREE.Scene;
  /** Resolves when every texture is decoded, so the race never starts half-dressed. */
  ready: Promise<void>;
  finishLinePos: THREE.Vector3;
  finishLineHeading: number;
  photoInnerPostGroup: THREE.Group;
  /** Metres the hooves sink into the ground. */
  hoofSink: number;
  muzzles: Map<string, THREE.Vector3>;
  /** The weather right now, and where its sun stands. */
  mood: SkyMood;
  sunDir: THREE.Vector3;
  /** How much of the sun gets through the clouds, 0..1. */
  sunShine: () => number;
  /** Drops that fall, 0..1, whatever they come from. */
  rainfall: () => number;
  /** 0..1 of snow in the air. */
  snowfall: () => number;
  /** Seconds since the last lightning; the thunder follows it. */
  lastBolt: () => number;
  setTitle: (title: string) => void;
  /** Gets the stands on their feet, 0..1; 0 leaves the crowd to the race again. */
  rouse: (much: number) => void;
  /** Swings the tail doors of a starting stall, 0 shut to 1 open. */
  openTail: (stall: number, open: number) => void;
  /** Puts a fresh picture of the leader on the big screen. */
  broadcast: (leader: HorseSimState, viewer: THREE.PerspectiveCamera) => void;
  /** Through whose eyes the picture is taken, if anybody's. */
  seenBy: (riderId: string | null) => void;
  updateWeatherAndEffects: (
    dt: number,
    horses: HorseSimState[],
    focusPos: THREE.Vector3,
    gateOpened: boolean,
    dynamicWeather?: DynamicWeatherState,
    isReplay?: boolean
  ) => void;
  dispose: () => void;
}

const GATE_OPEN_ANGLE = Math.PI * 0.54;

export function buildRaceEnvironment(params: {
  renderer: THREE.WebGLRenderer;
  track: TrackGeometryEngine;
  surface: SurfaceType;
  weather: WeatherType;
  /** The sky picked for this race; left out, the plain one of the weather. */
  look?: SkyLook;
  isSoftwareGl: boolean;
  /** A phone: fewer blades of grass, the picture is small. */
  isCompactGpu?: boolean;
  quality: GraphicsQuality;
}): RaceEnvironment {
  const { renderer, track, surface, weather, quality, isSoftwareGl, isCompactGpu } = params;
  const hippo = track.config;
  const atm = getAtmosphere(weather, params.look);
  const detail = quality === 'low' ? 0.45 : quality === 'medium' ? 0.75 : 1;
  const scene = new THREE.Scene();
  const textures: THREE.Texture[] = [];
  const pending: Promise<void>[] = [];
  const loader = new THREE.TextureLoader();
  const anisotropy = Math.min(quality === 'low' ? 2 : 8, renderer.capabilities.getMaxAnisotropy());

  const loadTexture = (url: string, srgb: boolean): THREE.Texture => {
    let done: () => void = () => {};
    pending.push(new Promise((r) => (done = r)));
    const t = loader.load(url, () => done(), undefined, () => {
      console.warn('[race] texture failed to load', url);
      done();
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    textures.push(t);
    return t;
  };

  // ---------------------------------------------------------------- light and sky
  const mood = new SkyMood(atm);
  const fog = new THREE.FogExp2(atm.fogColor, mood.fogDensity);
  fog.color = mood.fog;
  scene.fog = fog;
  renderer.toneMappingExposure = mood.exposure;
  const sunDir = sunDirection(atm);
  const sun = new THREE.DirectionalLight(atm.sunColor, atm.sunIntensity);
  const shadowSize = quality === 'ultra' ? 2048 : quality === 'high' ? 1536 : 1024;
  const shadowRange = quality === 'ultra' ? 22 : 18;
  sun.castShadow = !isSoftwareGl && quality !== 'low';
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -shadowRange;
  sun.shadow.camera.right = sun.shadow.camera.top = shadowRange;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 170;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const lightRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), sunDir).normalize();
  const lightUp = new THREE.Vector3().crossVectors(sunDir, lightRight);
  const texel = (2 * shadowRange) / shadowSize;
  const hemi = new THREE.HemisphereLight(atm.fogColor, atm.bounce, atm.night ? 0.5 : 0.32);
  scene.add(hemi);
  if (atm.night) {
    // Masts stand all round the course: what one leaves dark another lights from the far side
    for (const [turn, high, strength] of [[2.5, 0.42, 1.25], [-1.9, 0.55, 0.7]]) {
      const fill = new THREE.DirectionalLight(atm.sunColor, strength);
      fill.position.set(Math.cos(atm.sunAzimuth + turn), high, Math.sin(atm.sunAzimuth + turn));
      scene.add(fill);
    }
  }

  const skyTex = loadTexture(atm.skyUrl, true);
  const openingTex = atm.opening && atm.opening.skyUrl !== atm.skyUrl ? loadTexture(atm.opening.skyUrl, true) : skyTex;
  const sky = createSkyDome(atm, skyTex, false, { opening: openingTex, mood });
  scene.add(sky);
  let reflections: SkyReflections | null = null;
  let disposed = false;

  const wind = { uTime: { value: 0 }, uWind: { value: atm.wind }, uLight: mood.sprite, uCrowdLight: mood.crowd };

  // ---------------------------------------------------------------- built world
  const soil = atm.snow ? '#b9c0c8' : surface === 'turf' ? '#4a4a2c' : '#6b4f36';
  const paint = weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.02 }), soil, 0.05);
  const concrete = weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }), '#6f6a60', 0.12, true);
  const glass = createGlassMaterial(atm.night);
  textures.push(glass.texture);
  const stand = createGrandstand({ track, material: concrete, glass: glass.material, night: atm.night });
  const dry = { metropolis: 0.35, steppe: 1, coastal: 0.5, mediterranean: 0.8, highland: 0.3, arena: 0.6 }[hippo.environmentTheme];
  const ground = createGround({
    track, surface, loadTexture, dryField: dry, lush: atm.night ? 0.8 : 1 - 0.14 * Math.min(1, atm.rain), shade: atm.night ? 0 : 0.85 * (1 - Math.min(1, atm.rain * 1.5)), apronFrom: stand.from, apronTo: stand.to,
  });
  const raceday = createRaceday(track, paint, stand, isSoftwareGl ? 0 : detail);
  const boards = createBoards(track);
  const posts = createPosts(track, paint);
  const gate = createStartGate(track, paint);
  const video = createVideoBoard(track, paint);
  const lights = createFloodlights(track, paint, atm.night);
  ground.uniforms.uLampOn.value = atm.night ? 1 : 0;
  const horizon = createHorizon(track, hippo, atm.night, atm.snow);
  const flags = createFlags(track, wind);
  const courseFlags = createCourseFlags(track, paint, wind);
  textures.push(raceday.texture, raceday.tufts, boards.texture, video.texture, flags.texture, courseFlags.texture, ...courseFlags.textures, ...posts.textures, ...gate.textures, ...lights.textures, ...horizon.textures);
  const crowd = createCrowd({
    seats: stand.seats,
    accent: hippo.adBoardColors,
    atmosphere: atm,
    loadTexture,
    uniforms: wind,
    limit: isSoftwareGl ? 1400 : quality === 'low' ? 1800 : quality === 'medium' ? 3600 : 7600,
  });
  const flair = createCrowdFlair({
    track,
    seats: stand.seats,
    silks: JOCKEYS.map((j) => [j.silkPrimary, j.silkSecondary]),
    atmosphere: atm,
    uniforms: wind,
    detail: isSoftwareGl ? 0.6 : Math.max(0.35, detail),
  });
  const trees = createTrees({ track, atmosphere: atm, loadTexture, uniforms: wind, density: detail });
  scene.add(
    ground.mesh, raceday.group, createRails(track, paint), stand.group, boards.mesh, posts.group, posts.inner,
    gate.group, video.group, lights.group, horizon.group, flags.mesh, courseFlags.group, crowd.mesh, flair.group, trees
  );
  if (detail > 0.5 && !isSoftwareGl) {
    const grass = createGrass({
      track,
      atmosphere: atm,
      count: quality === 'ultra' ? 9000 : quality === 'high' ? 6000 : 3000,
      apron: [stand.from, stand.to],
      uniforms: wind,
    });
    textures.push(grass.userData.texture as THREE.Texture);
    scene.add(grass);
    scene.add(createTurfBlades({ track, surface, ground: ground.uniforms, wind, apron: [stand.from, stand.to], density: (quality === 'ultra' ? 1.5 : quality === 'high' ? 1 : 0.6) * (isCompactGpu ? 0.55 : 1) }));
  }
  const life = createTrackLife(track, wind.uTime, atm.night);
  scene.add(life.group);
  const effects = new TrackEffects(surface, atm, detail, wind.uLight);
  scene.add(effects.group);

  const ready = Promise.all(pending).then(() => {
    if (disposed || renderer.getContext().isContextLost()) return;
    reflections = new SkyReflections(renderer, atm, atm.opening ? [openingTex, skyTex] : [skyTex], mood);
    scene.environment = reflections.texture;
    scene.environmentIntensity = mood.envIntensity;
    for (const t of textures) renderer.initTexture(t);
  });

  // ---------------------------------------------------------------- per-frame state
  const finish = track.sampleCenterline(track.finishArcS);
  let time = 0;
  let gateSwing = 0;
  let gateRoll = 0;
  let boardTimer = 0;
  let title = hippo.name.toLocaleUpperCase('tr-TR');
  let excitement = 0.15;
  let roused = 0;
  let falling = mood.rain;
  let bolt = -9;
  let nextBolt = 3 + Math.random() * 5;
  const snapped = new THREE.Vector3();
  const gaze = new THREE.Vector3();

  const updateWeatherAndEffects: RaceEnvironment['updateWeatherAndEffects'] = (
    dt, horses, focus, gateOpened, dynamicWeather, isReplay = false
  ) => {
    time += dt;
    wind.uTime.value = time;
    let front = 0;
    for (const h of horses) front = Math.max(front, h.distance);
    mood.set(front / track.raceDistance);
    // The moon and the stars stay where they are
    if (!atm.night) mood.drift.value = Math.min(0.012, time * 0.00007 * mood.wind);
    reflections?.update();
    scene.environmentIntensity = mood.envIntensity;
    renderer.toneMappingExposure = mood.exposure;
    // A sky that clears up for the finish decides for itself how wet it still is
    const wet = atm.opening ? mood.wetness : Math.max(mood.wetness, dynamicWeather?.trackWetness ?? 0);
    const rain = atm.opening ? mood.rain : Math.max(mood.rain, dynamicWeather?.drizzleIntensity ?? 0);
    falling = rain;
    const mist = atm.opening ? 0 : (dynamicWeather?.mistDensity ?? 0);
    const glare = dynamicWeather?.sunGlareIntensity ?? 0;
    wind.uWind.value = mood.wind + rain * 0.4;
    ground.uniforms.uWet.value = wet;
    ground.uniforms.uSnowy.value = atm.snow ? 1 : 0;
    // Under a broken sky patches of shade wander over the grass; a closed one has none
    ground.uniforms.uClouds.value.set(time * 0.011 * mood.wind, atm.night ? 0 : 0.8 * mood.shadowStrength * (1 - Math.min(1, rain * 2)), time * 0.004);
    fog.density = mood.fogDensity + mist * 0.004;
    sun.color.copy(mood.sun);
    let flash = 0;
    if (atm.lightning) {
      if (time > nextBolt) {
        bolt = time;
        nextBolt = time + 7 + Math.random() * 11;
      }
      const t = time - bolt;
      // Two strokes, the second one weaker
      flash = t < 0.09 ? 1 : t > 0.16 && t < 0.42 ? 0.55 * (1 - (t - 0.16) / 0.26) : 0;
      renderer.toneMappingExposure *= 1 + flash * 1.1;
    }
    sun.intensity = mood.sunIntensity * (1 + glare * 0.12 + flash * 4);
    sun.shadow.intensity = mood.shadowStrength;
    if (mood.skyFill > 0) {
      hemi.color.copy(mood.sprite.value);
      hemi.intensity = mood.skyFill;
    } else hemi.color.copy(mood.fog);
    // A short shutter: only enough drag to keep the grain from flickering, never a smear
    ground.uniforms.uMotion.value.set(effects.travel.x, effects.travel.z).multiplyScalar(0.0009);

    // Shadow frustum follows the field in whole texels so edges never shimmer.
    const a = Math.round(focus.dot(lightRight) / texel) * texel;
    const b = Math.round(focus.dot(lightUp) / texel) * texel;
    const c = focus.dot(sunDir);
    snapped.set(0, 0, 0).addScaledVector(lightRight, a).addScaledVector(lightUp, b).addScaledVector(sunDir, c);
    sun.target.position.copy(snapped);
    sun.position.copy(snapped).addScaledVector(sunDir, 95);

    if (atm.night) {
      // The four masts nearest to the field throw their light back from the wet ground
      [...lights.heads].sort((p, q) => p.distanceToSquared(focus) - q.distanceToSquared(focus)).slice(0, 4).forEach((p, i) => ground.uniforms.uLamps.value[i].copy(p));
    }

    // Ground remembers where the field has been.
    let lead = -Infinity;
    let tail = Infinity;
    let latSum = 0;
    let remaining = Infinity;
    for (const h of horses) {
      lead = Math.max(lead, h.distance);
      tail = Math.min(tail, h.distance);
      latSum += track.laneToLateralOffset(h.lane);
      remaining = Math.min(remaining, track.raceDistance - h.distance);
    }
    if (horses.length > 0) {
      const pack = ground.uniforms.uPack.value;
      pack.x = Math.min(track.lapLength - 4, Math.max(-10, lead - 1));
      pack.y = track.wrapS(track.raceDistanceToArcS(lead));
      pack.z += (latSum / horses.length - pack.z) * Math.min(1, dt * 0.4);
      pack.w = 4.6;
      life.update(lead, tail);
    }

    // Crowd gets on its feet as the field turns for home.
    const wanted = !gateOpened ? Math.max(0.18, roused) : Math.max(roused, remaining > 700 ? 0.2 : remaining > 0 ? 0.3 + 0.7 * (1 - remaining / 700) : 0.95);
    excitement += (wanted - excitement) * Math.min(1, dt * 1.5);
    crowd.setExcitement(excitement);
    flair.setExcitement(excitement);
    flair.holdConfetti(!!isReplay);
    if (gateOpened && remaining <= 0 && !isReplay) flair.celebrate();

    if (isReplay) {
      gate.group.visible = false;
    } else if (gateOpened) {
      if (gateSwing < 1) {
        gateSwing = Math.min(1, gateSwing + dt * 5.5);
        const e = 1 - Math.pow(1 - gateSwing, 3);
        gate.doors.forEach((d, i) => (d.rotation.y = (i % 2 === 0 ? 1 : -1) * e * GATE_OPEN_ANGLE));
      }
      if (tail > 14 && gateRoll < 1) {
        gateRoll = Math.min(1, gateRoll + dt * 0.14);
        const e = gateRoll * gateRoll * (3 - 2 * gateRoll);
        gate.group.position.lerpVectors(gate.home, gate.away, e);
      }
    }

    boardTimer -= dt;
    if (boardTimer <= 0 && horses.length > 0) {
      boardTimer = 1;
      const order = [...horses].sort((p, q) => p.rank - q.rank).slice(0, 5);
      video.draw(
        order.map((h) => ({
          place: h.rank,
          number: h.saddleNumber ?? h.gateNumber + 1,
          name: h.profile.name.toLocaleUpperCase('tr-TR'),
          color: h.jockey.silkPrimary,
        })),
        Math.max(0, Math.round(remaining / 10) * 10),
        title
      );
    }
    effects.update(dt, time, horses, focus, rain, wet);
  };

  return {
    scene,
    ready,
    finishLinePos: new THREE.Vector3(finish.x, 0, finish.z),
    finishLineHeading: finish.headingRad,
    photoInnerPostGroup: posts.inner,
    mood,
    sunDir,
    sunShine: () => (atm.night ? 0 : Math.min(1, Math.max(0, mood.sunIntensity / 4 - 0.12)) * (atm.sunElevation < 0.5 ? 1 : 0.35)),
    rainfall: () => (atm.snow ? 0 : falling),
    snowfall: () => (atm.snow ? falling : 0),
    lastBolt: () => time - bolt,
    muzzles: effects.muzzles,
    hoofSink: surface === 'dirt' ? 0.015 : surface === 'turf' ? 0.009 + atm.wetness * 0.007 : 0.003,
    openTail: gate.openTail,
    rouse: (much) => {
      roused = much;
      // They were at it before the picture came on
      excitement = Math.max(excitement, much);
    },
    setTitle: (t) => (title = t.toLocaleUpperCase('tr-TR')),
    broadcast: (h, viewer) => {
      const at = video.group.position;
      snapped.subVectors(at, viewer.position);
      if (snapped.length() > 330 || snapped.dot(viewer.getWorldDirection(gaze)) < 0) return;
      // The camera car itself drives where this picture is taken from
      life.group.visible = false;
      video.broadcast(renderer, scene, { x: h.worldX, z: h.worldZ, headingRad: h.headingRad });
      life.group.visible = true;
    },
    updateWeatherAndEffects,
    seenBy: (id) => {
      effects.riderId = id;
    },
    dispose: () => {
      disposed = true;
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh && !(o as THREE.Sprite).isSprite && !(o as THREE.Points).isPoints) return;
        if (m.geometry) m.geometry.dispose();
        (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x?.dispose());
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      });
      textures.forEach((t) => t.dispose());
      sun.shadow.dispose();
      video.dispose();
      reflections?.dispose();
      scene.environment = null;
    },
  };
}
