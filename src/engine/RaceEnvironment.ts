import * as THREE from 'three';
import { createTrackLife } from './environment/trackLife';
import { JOCKEYS } from '../data/roster';
import { createCrowdFlair } from './environment/crowdFlair';
import { DynamicWeatherState, GraphicsQuality, HorseSimState, SurfaceType, WeatherType } from '../types/game';
import { createSkyDome, getAtmosphere, sunDirection } from './environment/atmosphere';
import { TrackEffects } from './environment/effects';
import { createGround } from './environment/ground';
import { createCrowd, createGrass, createTrees } from './environment/sprites';
import {
  createBoards,
  createFlags,
  createFloodlights,
  createGlassMaterial,
  createGrandstand,
  createHorizon,
  createPosts,
  createRails,
  createStartGate,
  createVideoBoard,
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
  setTitle: (title: string) => void;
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
  isSoftwareGl: boolean;
  quality: GraphicsQuality;
}): RaceEnvironment {
  const { renderer, track, surface, weather, quality, isSoftwareGl } = params;
  const hippo = track.config;
  const atm = getAtmosphere(weather);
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
  scene.fog = new THREE.FogExp2(atm.fogColor, atm.fogDensity);
  renderer.toneMappingExposure = atm.exposure;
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
  sun.shadow.intensity = atm.shadowStrength;
  scene.add(sun, sun.target);
  const lightRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), sunDir).normalize();
  const lightUp = new THREE.Vector3().crossVectors(sunDir, lightRight);
  const texel = (2 * shadowRange) / shadowSize;
  const hemi = new THREE.HemisphereLight(atm.fogColor, atm.bounce, atm.night ? 0.5 : 0.32);
  scene.add(hemi);

  const skyTex = loadTexture(atm.skyUrl, true);
  const sky = createSkyDome(atm, skyTex);
  scene.add(sky);
  let envTarget: THREE.WebGLRenderTarget | null = null;
  let disposed = false;

  const wind = { uTime: { value: 0 }, uWind: { value: atm.wind } };

  // ---------------------------------------------------------------- built world
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 });
  const concrete = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  const glass = createGlassMaterial(atm.night);
  textures.push(glass.texture);
  const stand = createGrandstand({ track, material: concrete, glass: glass.material, night: atm.night });
  const dry = { metropolis: 0.35, steppe: 1, coastal: 0.5, mediterranean: 0.8, highland: 0.3, arena: 0.6 }[hippo.environmentTheme];
  const ground = createGround({
    track, surface, loadTexture, dryField: dry, apronFrom: stand.from, apronTo: stand.to,
  });
  const boards = createBoards(track);
  const posts = createPosts(track, paint);
  const gate = createStartGate(track, paint);
  const video = createVideoBoard(track, paint);
  const lights = createFloodlights(track, paint, atm.night);
  const horizon = createHorizon(track, hippo, atm.night);
  const flags = createFlags(track, wind);
  textures.push(boards.texture, video.texture, flags.texture, ...posts.textures, ...gate.textures, ...lights.textures, ...horizon.textures);
  const crowd = createCrowd({
    seats: stand.seats,
    accent: hippo.adBoardColors,
    atmosphere: atm,
    loadTexture,
    uniforms: wind,
    limit: isSoftwareGl ? 1400 : quality === 'low' ? 1800 : quality === 'medium' ? 3200 : 5200,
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
    ground.mesh, createRails(track, paint), stand.group, boards.mesh, posts.group, posts.inner,
    gate.group, video.group, lights.group, horizon.group, flags.mesh, crowd.mesh, flair.group, trees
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
  }
  const life = createTrackLife(track, paint, wind.uTime, atm.night);
  scene.add(life.group);
  const effects = new TrackEffects(surface, atm, detail);
  scene.add(effects.group);

  const ready = Promise.all(pending).then(() => {
    if (disposed || renderer.getContext().isContextLost()) return;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const dome = createSkyDome(atm, skyTex, true);
    envScene.add(dome);
    envTarget = pmrem.fromScene(envScene, 0.015, 0.1, 100);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = atm.envIntensity;
    dome.geometry.dispose();
    (dome.material as THREE.Material).dispose();
    pmrem.dispose();
    for (const t of textures) renderer.initTexture(t);
  });

  // ---------------------------------------------------------------- per-frame state
  const finish = track.sampleCenterline(track.finishArcS);
  let time = 0;
  let gateSwing = 0;
  let gateRoll = 0;
  let boardTimer = 0;
  let title = hippo.name.toLocaleUpperCase('tr-TR');
  let mood = 0.15;
  const snapped = new THREE.Vector3();

  const updateWeatherAndEffects: RaceEnvironment['updateWeatherAndEffects'] = (
    dt, horses, focus, gateOpened, dynamicWeather, isReplay = false
  ) => {
    time += dt;
    wind.uTime.value = time;
    const wet = dynamicWeather?.trackWetness ?? atm.wetness;
    const rain = Math.max(atm.rain, dynamicWeather?.drizzleIntensity ?? 0);
    const mist = dynamicWeather?.mistDensity ?? 0;
    const glare = dynamicWeather?.sunGlareIntensity ?? 0;
    wind.uWind.value = atm.wind + rain * 0.4;
    ground.uniforms.uWet.value = wet;
    (scene.fog as THREE.FogExp2).density = atm.fogDensity + mist * 0.004 + rain * (1 - atm.rain) * 0.0008;
    sun.intensity = atm.sunIntensity * (1 + glare * 0.18 - (rain - atm.rain) * 0.25);

    // Shadow frustum follows the field in whole texels so edges never shimmer.
    const a = Math.round(focus.dot(lightRight) / texel) * texel;
    const b = Math.round(focus.dot(lightUp) / texel) * texel;
    const c = focus.dot(sunDir);
    snapped.set(0, 0, 0).addScaledVector(lightRight, a).addScaledVector(lightUp, b).addScaledVector(sunDir, c);
    sun.target.position.copy(snapped);
    sun.position.copy(snapped).addScaledVector(sunDir, 95);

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
    const wanted = !gateOpened ? 0.18 : remaining > 700 ? 0.2 : remaining > 0 ? 0.3 + 0.7 * (1 - remaining / 700) : 0.95;
    mood += (wanted - mood) * Math.min(1, dt * 1.5);
    crowd.setExcitement(mood);
    flair.setExcitement(mood);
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
    hoofSink: surface === 'dirt' ? 0.015 : surface === 'turf' ? 0.009 + atm.wetness * 0.007 : 0.003,
    setTitle: (t) => (title = t.toLocaleUpperCase('tr-TR')),
    updateWeatherAndEffects,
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
      envTarget?.dispose();
      scene.environment = null;
    },
  };
}
