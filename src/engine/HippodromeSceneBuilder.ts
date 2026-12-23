import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  DynamicWeatherState,
  GraphicsQuality,
  HippodromeConfig,
  HorseSimState,
  SurfaceType,
  WeatherType,
} from '../types/game';
import {
  createAdBoardTexture,
  createDistanceMarkerTexture,
  createFieldGroundTexture,
  createFinishBannerTexture,
  createSurfaceBumpTexture,
  createSurfaceTexture,
  createToteBoardTexture,
} from './ProceduralTextures';
import { TrackGeometryEngine } from './TrackGeometryEngine';

export interface HippodromeSceneBundle {
  scene: THREE.Scene;
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  finishLinePos: THREE.Vector3;
  finishLineHeading: number;
  photoInnerPostGroup: THREE.Group;
  gateDoors: THREE.Group[];
  sampleTrackWearDepth: (distanceMeters: number, lane: number) => number;
  updateWeatherAndEffects: (
    dt: number,
    horses: HorseSimState[],
    focusPos: THREE.Vector3,
    gateOpened: boolean,
    dynamicWeather?: DynamicWeatherState,
    isReplay?: boolean
  ) => void;
  setQuality: (q: GraphicsQuality) => void;
  dispose: () => void;
}

interface WeatherPalette {
  skyColor: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  exposure: number;
  isWet: boolean;
  rainCount: number;
  isNight: boolean;
}

export function getWeatherPalette(weather: WeatherType, hippo: HippodromeConfig): WeatherPalette {
  switch (weather) {
    case 'night':
      return {
        skyColor: '#0b1220',
        fogColor: '#0f192b',
        fogDensity: 0.0022,
        sunColor: '#e0ecff',
        sunIntensity: 1.55,
        sunPos: [40, 85, 65],
        hemiSky: '#3b5b8c',
        hemiGround: '#1a222d',
        hemiIntensity: 0.72,
        exposure: 1.15,
        isWet: false,
        rainCount: 0,
        isNight: true,
      };
    case 'sunset':
      return {
        skyColor: '#e88b5a',
        fogColor: '#d98862',
        fogDensity: 0.0018,
        sunColor: '#ffb36b',
        sunIntensity: 2.35,
        sunPos: [-120, 32, -80],
        hemiSky: '#f5a97f',
        hemiGround: '#3d2c20',
        hemiIntensity: 0.75,
        exposure: 1.12,
        isWet: false,
        rainCount: 0,
        isNight: false,
      };
    case 'heavy_rain':
      return {
        skyColor: '#4c5b6b',
        fogColor: '#556575',
        fogDensity: 0.0036,
        sunColor: '#c7d6e6',
        sunIntensity: 1.2,
        sunPos: [40, 90, 40],
        hemiSky: '#7d8fa1',
        hemiGround: '#252d24',
        hemiIntensity: 0.78,
        exposure: 0.98,
        isWet: true,
        rainCount: 1600,
        isNight: false,
      };
    case 'light_rain':
      return {
        skyColor: '#697b8c',
        fogColor: '#728496',
        fogDensity: 0.0024,
        sunColor: '#dde8f2',
        sunIntensity: 1.45,
        sunPos: [50, 95, 50],
        hemiSky: '#98aab8',
        hemiGround: '#2e382b',
        hemiIntensity: 0.78,
        exposure: 1.04,
        isWet: true,
        rainCount: 650,
        isNight: false,
      };
    case 'foggy':
      return {
        skyColor: '#b5c2cc',
        fogColor: '#b9c6cf',
        fogDensity: 0.0052,
        sunColor: '#f3f4f6',
        sunIntensity: 1.35,
        sunPos: [30, 80, 50],
        hemiSky: '#cbd5e1',
        hemiGround: '#3d4537',
        hemiIntensity: 0.85,
        exposure: 1.05,
        isWet: false,
        rainCount: 0,
        isNight: false,
      };
    case 'overcast':
      return {
        skyColor: '#8d9dad',
        fogColor: '#96a6b5',
        fogDensity: 0.0019,
        sunColor: '#f1f5f9',
        sunIntensity: 1.65,
        sunPos: [45, 95, 45],
        hemiSky: '#b0becb',
        hemiGround: '#38452e',
        hemiIntensity: 0.82,
        exposure: 1.06,
        isWet: false,
        rainCount: 0,
        isNight: false,
      };
    case 'partly_cloudy':
      return {
        skyColor: hippo.horizonColor,
        fogColor: hippo.horizonColor,
        fogDensity: 0.00125,
        sunColor: '#fff5e0',
        sunIntensity: 2.32,
        sunPos: [75, 110, 55],
        hemiSky: '#93c5fd',
        hemiGround: '#334725',
        hemiIntensity: 0.70,
        exposure: 1.05,
        isWet: false,
        rainCount: 0,
        isNight: false,
      };
    case 'windy':
      return {
        skyColor: '#7eb2d6',
        fogColor: '#95bed9',
        fogDensity: 0.0014,
        sunColor: '#fff7e6',
        sunIntensity: 2.38,
        sunPos: [85, 105, 65],
        hemiSky: '#bae6fd',
        hemiGround: '#3a4a29',
        hemiIntensity: 0.70,
        exposure: 1.05,
        isWet: false,
        rainCount: 0,
        isNight: false,
      };
    case 'sunny':
    default:
      return {
        skyColor: hippo.horizonColor,
        fogColor: hippo.horizonColor,
        fogDensity: 0.00105,
        sunColor: '#fff4dc',
        sunIntensity: 2.58,
        sunPos: [85, 115, 65],
        hemiSky: '#a8d8ff',
        hemiGround: '#3a4e26',
        hemiIntensity: 0.68,
        exposure: 1.06,
        isWet: false,
        rainCount: 0,
        isNight: false,
      };
  }
}

export function buildHippodromeScene(params: {
  renderer: THREE.WebGLRenderer;
  track: TrackGeometryEngine;
  surface: SurfaceType;
  weather: WeatherType;
  isSoftwareGl: boolean;
  quality: GraphicsQuality;
}): HippodromeSceneBundle {
  const { renderer, track, surface, weather, isSoftwareGl } = params;
  const hippo = track.config;
  const disposables: { dispose: () => void }[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };
  const registerTex = <T extends THREE.Texture>(t: T): T => {
    disposables.push(t);
    return t;
  };

  const scene = new THREE.Scene();

  // Mandatory studio reflection environment via RoomEnvironment
  if (!renderer.getContext().isContextLost()) {
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    scene.environment = envTex;
    disposables.push(envTex);
    pmremGenerator.dispose();
  }

  const palette = getWeatherPalette(weather, hippo);
  scene.background = new THREE.Color(palette.skyColor);
  scene.fog = new THREE.FogExp2(palette.fogColor, palette.fogDensity);
  renderer.toneMappingExposure = palette.exposure;

  // Lighting Rig (Key + Hemisphere + subtle Rim)
  const keyLight = new THREE.DirectionalLight(palette.sunColor, palette.sunIntensity);
  keyLight.position.set(...palette.sunPos);
  keyLight.castShadow = !isSoftwareGl && params.quality !== 'low';
  const shadowSize = params.quality === 'ultra' ? 2048 : params.quality === 'high' ? 1536 : 1024;
  keyLight.shadow.mapSize.width = shadowSize;
  keyLight.shadow.mapSize.height = shadowSize;
  const d = 34;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.camera.near = 10;
  keyLight.shadow.camera.far = 260;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.018;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const hemiLight = new THREE.HemisphereLight(
    palette.hemiSky,
    palette.hemiGround,
    palette.hemiIntensity
  );
  scene.add(hemiLight);

  const fillLight = new THREE.DirectionalLight(
    palette.isNight ? '#60a5fa' : '#cbdcf7',
    palette.isNight ? 0.42 : 0.54
  );
  fillLight.position.set(-palette.sunPos[0] * 0.85, 48, -palette.sunPos[2] * 0.85);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(palette.isNight ? '#93c5fd' : '#fff4e0', 0.72);
  rimLight.position.set(-70, 55, -80);
  scene.add(rimLight);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // Extended Textured Ground Plane (2400m diameter outdoor terrain, never flat blank plane)
  const fieldTex = createFieldGroundTexture(hippo.groundTint, palette.isWet, maxAniso);
  const outerGroundGeo = trackGeo(new THREE.CircleGeometry(1200, 64));
  outerGroundGeo.rotateX(-Math.PI / 2);
  const outerGroundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: fieldTex,
      roughness: palette.isWet ? 0.62 : 0.96,
      metalness: 0.0,
      envMapIntensity: palette.isWet ? 0.75 : 0.16,
    })
  );
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.position.y = -0.06;
  outerGround.receiveShadow = true;
  scene.add(outerGround);

  // ---------------- DYNAMIC GROUND WEAR & DEEPENING TRACK SHADER ----------------
  // Wear texture dimensions: W=192 across track width (0=inside rail, 1=outside rail),
  // H=1536 along track lap arc (0..1 wraps cleanly).
  const WEAR_W = 192;
  const WEAR_H = 1536;
  const wearData = new Uint8Array(WEAR_W * WEAR_H * 4);
  const wearTex = new THREE.DataTexture(wearData, WEAR_W, WEAR_H, THREE.RGBAFormat);
  wearTex.wrapS = THREE.ClampToEdgeWrapping;
  wearTex.wrapT = THREE.RepeatWrapping;
  wearTex.minFilter = THREE.LinearFilter;
  wearTex.magFilter = THREE.LinearFilter;
  wearTex.needsUpdate = true;
  disposables.push(wearTex);

  const surfaceIndex = surface === 'turf' ? 0 : surface === 'dirt' ? 1 : 2;
  const trackTex = createSurfaceTexture(surface, palette.isWet, maxAniso);
  const trackBumpTex = createSurfaceBumpTexture(surface, maxAniso);
  const trackMatPbr = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex,
      bumpMap: trackBumpTex,
      bumpScale: surface === 'dirt' ? 0.064 : surface === 'turf' ? 0.042 : 0.028,
      roughness: palette.isWet ? (surface === 'synthetic' ? 0.24 : 0.34) : surface === 'dirt' ? 0.88 : 0.82,
      metalness: palette.isWet ? 0.08 : 0.0,
      envMapIntensity: palette.isWet ? 1.15 : 0.22,
    })
  );

  trackMatPbr.customProgramCacheKey = () => 'hippo_track_wear_v1';
  trackMatPbr.onBeforeCompile = (shader) => {
    shader.uniforms.uWearMap = { value: wearTex };
    shader.uniforms.uSurfaceType = { value: surfaceIndex };
    shader.uniforms.uIsWet = { value: palette.isWet ? 1.0 : 0.0 };
    shader.uniforms.uSunGlare = { value: 0.0 };
    shader.uniforms.uMist = { value: 0.0 };
    trackMatPbr.userData.shader = shader;

    shader.vertexShader =
      `
      attribute vec2 aWearUv;
      uniform sampler2D uWearMap;
      uniform int uSurfaceType;
      uniform float uIsWet;
      varying vec2 vWearUv;
      varying float vRutDepth;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vWearUv = aWearUv;
      vec4 wSample = texture2D(uWearMap, aWearUv);
      float wDepth = wSample.r;
      float wChurn = wSample.g;
      // Physical rut deepening: Dirt trenches deepest (-0.102m), wet turf next (-0.072m), synthetic subtle (-0.022m)
      float depthScale = uSurfaceType == 1 ? 0.102 : (uSurfaceType == 0 ? (0.044 + uIsWet * 0.028) : 0.022);
      float displacedBerm = max(0.0, wChurn - wDepth * 0.62) * 0.028;
      float microRidge = sin(aWearUv.x * 220.0) * 0.012 * wChurn;
      transformed.y -= wDepth * depthScale;
      transformed.y += displacedBerm + microRidge * depthScale * 18.0;
      vRutDepth = wDepth;
      `
    );

    shader.fragmentShader =
      `
      uniform sampler2D uWearMap;
      uniform int uSurfaceType;
      uniform float uIsWet;
      uniform float uSunGlare;
      uniform float uMist;
      varying vec2 vWearUv;
      varying float vRutDepth;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      // Procedural horseshoe-arc tread micro-detail inside worn hoof lanes
      float hoofPrintPattern(vec2 uv) {
        vec2 grid = vec2(uv.x * 84.0, uv.y * 920.0);
        vec2 id = floor(grid);
        vec2 gv = fract(grid) - 0.5;
        float h = hash21(id);
        gv.x += (h - 0.5) * 0.25;
        gv.y += (fract(h * 17.3) - 0.5) * 0.25;
        float d = length(gv);
        float horseshoe = smoothstep(0.36, 0.24, abs(d - 0.24)) * step(-0.18, gv.y);
        return horseshoe * smoothstep(0.25, 0.85, h);
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      vec4 wearTexVal = texture2D(uWearMap, vWearUv);
      float wear = clamp(wearTexVal.r * 1.15, 0.0, 1.0);
      float churn = clamp(wearTexVal.g, 0.0, 1.0);
      float hoofPrint = hoofPrintPattern(vWearUv);
      float combinedWear = clamp(wear * (0.55 + 0.75 * hoofPrint) + churn * 0.35, 0.0, 1.0);

      // Dynamic dampness darkens track albedo smoothly during light drizzle
      diffuseColor.rgb *= mix(1.0, 0.78, clamp(uIsWet, 0.0, 1.0));

      if (uSurfaceType == 0) {
        // TURF: Wears down from lush green to scuffed turf and ripped dark earth divots
        vec3 tornEarth = mix(vec3(0.21, 0.14, 0.08), vec3(0.11, 0.07, 0.04), clamp(uIsWet, 0.0, 1.0));
        vec3 scuffedTurf = vec3(0.18, 0.25, 0.10);
        float grassRipNoise = hash21(floor(vec2(vWearUv.x * 140.0, vWearUv.y * 1200.0)));
        float rippedDivot = smoothstep(0.28, 0.78, combinedWear * (0.75 + 0.55 * grassRipNoise));
        diffuseColor.rgb = mix(diffuseColor.rgb, scuffedTurf, clamp(wear * 0.78, 0.0, 0.78));
        diffuseColor.rgb = mix(diffuseColor.rgb, tornEarth, rippedDivot * (0.68 + uIsWet * 0.22));
      } else if (uSurfaceType == 1) {
        // DIRT: Smooth raked sand deepens into dark compacted hoof trenches with kicked-up loose sand berms
        vec3 deepTrench = mix(vec3(0.24, 0.15, 0.08), vec3(0.12, 0.08, 0.04), clamp(uIsWet, 0.0, 1.0));
        vec3 looseRim = mix(vec3(0.60, 0.46, 0.30), vec3(0.29, 0.21, 0.13), clamp(uIsWet, 0.0, 1.0));
        float rimMask = clamp(churn - wear * 0.62, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, looseRim, rimMask * 0.66);
        diffuseColor.rgb = mix(diffuseColor.rgb, deepTrench, clamp(combinedWear * 0.88, 0.0, 0.90));
      } else {
        // SYNTHETIC: Darkened compressed wax-fiber ribbons & kicked rubber crumbs
        vec3 compressed = vec3(0.10, 0.12, 0.16);
        diffuseColor.rgb = mix(diffuseColor.rgb, compressed, combinedWear * 0.74);
      }

      // Golden sun glare warm surface bloom across damp/smooth track lanes
      diffuseColor.rgb += vec3(0.14, 0.10, 0.04) * uSunGlare * (0.35 + 0.65 * (1.0 - combinedWear));
      // Subtle misty ground haze wash
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.80, 0.84), uMist * 0.14);
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      #include <roughnessmap_fragment>
      float wRough = texture2D(uWearMap, vWearUv).r;
      // Continuous dynamic wetness sheen + glossy puddle reflections inside depressed hoof ruts
      float dynamicRough = mix(roughnessFactor, uSurfaceType == 2 ? 0.22 : 0.34, clamp(uIsWet, 0.0, 1.0));
      roughnessFactor = mix(dynamicRough, 0.12, clamp(wRough * uIsWet * 0.92, 0.0, 0.88));
      if (uIsWet < 0.2 && uSurfaceType == 1) {
        roughnessFactor = clamp(roughnessFactor + wRough * 0.12, 0.15, 0.98);
      }
      if (uSunGlare > 0.05) {
        roughnessFactor = clamp(roughnessFactor - uSunGlare * 0.12, 0.10, 0.98);
      }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `
      #include <normal_fragment_maps>
      float hCenter = texture2D(uWearMap, vWearUv).r + hoofPrintPattern(vWearUv) * 0.35 * texture2D(uWearMap, vWearUv).r;
      vec3 dPosX = dFdx(vViewPosition);
      vec3 dPosY = dFdy(vViewPosition);
      float dhx = dFdx(hCenter);
      float dhy = dFdy(hCenter);
      float bumpStrength = uSurfaceType == 1 ? 0.65 : (uSurfaceType == 0 ? 0.44 : 0.30);
      normal = normalize(normal - (dhx * cross(normal, dPosY) + dhy * cross(dPosX, normal)) * bumpStrength);
      `
    );
  };

  // Higher-tessellation track ribbon (560 rings x 14 lateral segments across lanes) so vertex displacement is crisp
  const segments = 560;
  const acrossSegs = 14;
  const halfW = hippo.trackWidth * 0.5;
  const ribbonPositions: number[] = [];
  const ribbonUvs: number[] = [];
  const ribbonWearUvs: number[] = [];
  const ribbonIndices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const frac = i / segments;
    const s = frac * track.lapLength;
    const c = track.sampleCenterline(s);
    const bankOuter = track.getTurnBankFactor(s) * 0.28;

    for (let j = 0; j <= acrossSegs; j++) {
      const aFrac = j / acrossSegs; // 0 = inside rail, 1 = outside rail
      const latOffset = -halfW + aFrac * hippo.trackWidth;
      const px = c.x + c.normalX * latOffset;
      const pz = c.z + c.normalZ * latOffset;
      const py = aFrac * bankOuter;

      ribbonPositions.push(px, py, pz);
      ribbonUvs.push(aFrac, frac * 14);
      ribbonWearUvs.push(aFrac, frac);
    }
  }

  const stride = acrossSegs + 1;
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < acrossSegs; j++) {
      const a = i * stride + j;
      const b = i * stride + j + 1;
      const c = (i + 1) * stride + j;
      const dIdx = (i + 1) * stride + j + 1;
      ribbonIndices.push(a, c, b);
      ribbonIndices.push(b, c, dIdx);
    }
  }

  const trackRibbonGeo = trackGeo(new THREE.BufferGeometry());
  trackRibbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(ribbonPositions, 3));
  trackRibbonGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ribbonUvs, 2));
  trackRibbonGeo.setAttribute('aWearUv', new THREE.Float32BufferAttribute(ribbonWearUvs, 2));
  trackRibbonGeo.setIndex(ribbonIndices);
  trackRibbonGeo.computeVertexNormals();
  const trackMesh = new THREE.Mesh(trackRibbonGeo, trackMatPbr);
  trackMesh.receiveShadow = true;
  scene.add(trackMesh);

  // Groomed Outer & Inner Maintenance Verge Strips so the racing corridor separates sharply
  const buildVergeStrip = (latStart: number, latEnd: number, mat: THREE.Material) => {
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const s = (i / segments) * track.lapLength;
      const c = track.sampleCenterline(s);
      const bankY = latStart > 0 ? track.getTurnBankFactor(s) * 0.28 : 0;
      pos.push(c.x + c.normalX * latStart, bankY - 0.015, c.z + c.normalZ * latStart);
      pos.push(c.x + c.normalX * latEnd, bankY - 0.015, c.z + c.normalZ * latEnd);
    }
    for (let i = 0; i < segments; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const dIdx = a + 3;
      idx.push(a, c, b, b, c, dIdx);
    }
    const geo = trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    scene.add(m);
  };

  const vergeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: surface === 'dirt' ? '#574a38' : '#1b361f',
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.15,
    })
  );
  buildVergeStrip(-halfW - 2.6, -halfW, vergeMat);
  buildVergeStrip(halfW, halfW + 2.6, vergeMat);

  let currentWetness = palette.isWet ? 1.0 : 0.0;

  // CPU mirror of GPU rut depth displacement so hoof rigs sit inside actual track ruts (Zero GC)
  const sampleTrackWearDepth = (distanceMeters: number, lane: number): number => {
    const arcS = track.raceDistanceToArcS(distanceMeters);
    const lapFrac = ((arcS / track.lapLength) % 1 + 1) % 1;
    const lateral = track.laneToLateralOffset(lane);
    const acrossFrac = Math.max(0.02, Math.min(0.98, (lateral + halfW) / hippo.trackWidth));
    const cx = Math.floor(acrossFrac * (WEAR_W - 1));
    const cy = Math.floor(lapFrac * (WEAR_H - 1));
    const idx = (cy * WEAR_W + cx) * 4;
    const wDepth = wearData[idx] / 255;
    const depthScale =
      surfaceIndex === 1 ? 0.102 : surfaceIndex === 0 ? 0.044 + currentWetness * 0.028 : 0.022;
    return wDepth * depthScale;
  };

  // Stamp a hoof imprint into the dynamic track wear DataTexture
  const stampHoofWear = (distanceMeters: number, lane: number, isSprinting: boolean, isCorner: boolean) => {
    const arcS = track.raceDistanceToArcS(distanceMeters);
    const lapFrac = ((arcS / track.lapLength) % 1 + 1) % 1;
    const lateral = track.laneToLateralOffset(lane);
    const acrossFrac = Math.max(0.02, Math.min(0.98, (lateral + halfW) / hippo.trackWidth));

    const cx = Math.floor(acrossFrac * (WEAR_W - 1));
    const cy = Math.floor(lapFrac * (WEAR_H - 1));
    const intensity = (isSprinting ? 26 : 16) + (isCorner ? 8 : 0);

    for (let dy = -1; dy <= 1; dy++) {
      const py = (cy + dy + WEAR_H) % WEAR_H;
      for (let dx = -1; dx <= 1; dx++) {
        const px = Math.max(0, Math.min(WEAR_W - 1, cx + dx));
        const idx = (py * WEAR_W + px) * 4;
        const falloff = dx === 0 && dy === 0 ? 1.0 : dx === 0 || dy === 0 ? 0.55 : 0.25;
        wearData[idx] = Math.min(255, wearData[idx] + Math.round(intensity * falloff));
        wearData[idx + 1] = Math.min(
          255,
          wearData[idx + 1] + Math.round((isSprinting ? 32 : 18) * falloff)
        );
        wearData[idx + 2] = Math.min(255, wearData[idx + 2] + Math.round(14 * falloff));
        wearData[idx + 3] = 255;
      }
    }
  };

  // Inner & Outer Dual-Rail White Running Rails (Instanced posts + top & lower rails)
  const railPostCount = 160;
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.06, 1.18, 6));
  postGeo.translate(0, 0.59, 0);
  const railBarGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.08, track.lapLength / railPostCount + 0.35));
  const lowerBarGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.05, track.lapLength / railPostCount + 0.35));
  const whiteRailMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.36, metalness: 0.08, envMapIntensity: 0.5 })
  );

  const buildRailRing = (radialOffset: number, yBase = 0) => {
    const posts = new THREE.InstancedMesh(postGeo, whiteRailMat, railPostCount);
    const topBars = new THREE.InstancedMesh(railBarGeo, whiteRailMat, railPostCount);
    const lowBars = new THREE.InstancedMesh(lowerBarGeo, whiteRailMat, railPostCount);
    posts.castShadow = true;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < railPostCount; i++) {
      const s = (i / railPostCount) * track.lapLength;
      const c = track.sampleCenterline(s);
      const bankY = yBase > 0 ? track.getTurnBankFactor(s) * yBase : 0;
      const px = c.x + c.normalX * radialOffset;
      const pz = c.z + c.normalZ * radialOffset;

      dummy.position.set(px, bankY, pz);
      dummy.rotation.set(0, -c.headingRad + Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      posts.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, bankY + 1.10, pz);
      dummy.updateMatrix();
      topBars.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, bankY + 0.56, pz);
      dummy.updateMatrix();
      lowBars.setMatrixAt(i, dummy.matrix);
    }
    posts.instanceMatrix.needsUpdate = true;
    topBars.instanceMatrix.needsUpdate = true;
    lowBars.instanceMatrix.needsUpdate = true;
    posts.computeBoundingSphere();
    topBars.computeBoundingSphere();
    lowBars.computeBoundingSphere();
    scene.add(posts, topBars, lowBars);
  };

  buildRailRing(-halfW - 0.45, 0);
  buildRailRing(halfW + 0.45, 0.28);

  // Decorative Infield Landscaped Boxwood Hedges & Flower Clusters inside the Inner Rail
  if (params.quality !== 'low') {
    const hedgeCount = isSoftwareGl ? 36 : 68;
    const innerHedgeGeo = trackGeo(new THREE.BoxGeometry(2.4, 0.62, 0.74));
    innerHedgeGeo.translate(0, 0.31, 0);
    const innerHedgeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.isWet ? '#1f4423' : '#2d5c2c',
        roughness: 0.86,
        envMapIntensity: 0.14,
      })
    );
    const innerHedges = new THREE.InstancedMesh(innerHedgeGeo, innerHedgeMat, hedgeCount);
    innerHedges.castShadow = !isSoftwareGl;
    innerHedges.receiveShadow = true;
    const hDummy = new THREE.Object3D();
    const hCol = new THREE.Color();
    for (let i = 0; i < hedgeCount; i++) {
      const s = (i / hedgeCount) * track.lapLength;
      const c = track.sampleCenterline(s);
      const lat = -(halfW + 1.95);
      hDummy.position.set(c.x + c.normalX * lat, -0.02, c.z + c.normalZ * lat);
      hDummy.rotation.set(0, -c.headingRad + Math.PI / 2, 0);
      hDummy.scale.set(0.95 + (i % 3) * 0.14, 0.85 + (i % 4) * 0.1, 0.95);
      hDummy.updateMatrix();
      innerHedges.setMatrixAt(i, hDummy.matrix);
      hCol.setHSL(0.32 + (i % 3) * 0.014, 0.44, 0.25 + (i % 4) * 0.03);
      innerHedges.setColorAt(i, hCol);
    }
    innerHedges.instanceMatrix.needsUpdate = true;
    if (innerHedges.instanceColor) innerHedges.instanceColor.needsUpdate = true;
    innerHedges.computeBoundingSphere();
    scene.add(innerHedges);
  }

  // Trackside Ad Boards along home straight & turns
  const adLabels = ['HİPODROM LEGENDS', hippo.name.toUpperCase(), 'ŞAMPİYONLUK KUPASI', 'SAFKAN TÜRKİYE'];
  const adBoardGeo = trackGeo(new THREE.BoxGeometry(8.5, 1.25, 0.25));
  for (let i = 0; i < 16; i++) {
    const s = (i / 16) * track.lapLength;
    const c = track.sampleCenterline(s);
    const tex = createAdBoardTexture(
      adLabels[i % adLabels.length],
      hippo.adBoardColors[0],
      hippo.adBoardColors[1]
    );
    const mat = trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
    const board = new THREE.Mesh(adBoardGeo, mat);
    const distOut = halfW + 2.3;
    board.position.set(c.x + c.normalX * distOut, 0.65, c.z + c.normalZ * distOut);
    board.rotation.y = -c.headingRad;
    board.castShadow = true;
    scene.add(board);
  }

  // Distance Furlong Markers (800m, 600m, 400m, 300m, 200m, 100m before finish) on BOTH track sides
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.1, 3.0, 8));
  poleGeo.translate(0, 1.5, 0);
  const signGeo = trackGeo(new THREE.BoxGeometry(0.16, 1.5, 1.65));

  for (const distMark of [800, 600, 400, 300, 200, 100]) {
    if (distMark >= track.raceDistance) continue;
    const sMark = track.raceDistanceToArcS(track.raceDistance - distMark);
    const c = track.sampleCenterline(sMark);
    const accent =
      distMark === 100
        ? '#ef4444'
        : distMark === 200
          ? '#f97316'
          : distMark <= 400
            ? '#f59e0b'
            : '#38bdf8';
    const signTex = createDistanceMarkerTexture(`${distMark}m`, accent);
    const signMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: '#ffffff',
        emissiveMap: signTex,
        emissiveIntensity: palette.isNight ? 0.48 : 0.16,
        roughness: 0.32,
      })
    );

    const bankY = track.getTurnBankFactor(sMark) * 0.28;
    const placements: { sideSign: number; yBase: number }[] = [
      { sideSign: -1, yBase: 0 },
      { sideSign: 1, yBase: bankY },
    ];
    for (const pl of placements) {
      const radial = pl.sideSign * (halfW + 1.15);
      const pole = new THREE.Mesh(poleGeo, whiteRailMat);
      pole.position.set(c.x + c.normalX * radial, pl.yBase, c.z + c.normalZ * radial);
      scene.add(pole);

      const signBoard = new THREE.Mesh(signGeo, signMat);
      signBoard.position.set(pole.position.x, pl.yBase + 2.95, pole.position.z);
      signBoard.rotation.y = -c.headingRad;
      signBoard.castShadow = true;
      scene.add(signBoard);
    }
  }

  // Infield Live Tote Telemetry Board facing Home Straight
  const toteSample = track.sampleCenterline(track.straightLength * 0.45);
  const toteGroup = new THREE.Group();
  toteGroup.position.set(
    toteSample.x - toteSample.normalX * (halfW + 14),
    0,
    toteSample.z - toteSample.normalZ * (halfW + 14)
  );
  toteGroup.rotation.y = -toteSample.headingRad;
  const toteLegGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 3.2, 8));
  for (const lx of [-4.2, 4.2]) {
    const leg = new THREE.Mesh(toteLegGeo, whiteRailMat);
    leg.position.set(lx, 1.6, 0);
    toteGroup.add(leg);
  }
  const toteTex = createToteBoardTexture(hippo.name, hippo.adBoardColors[1]);
  const toteScreen = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(11.5, 5.4, 0.45)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: toteTex,
        emissive: '#ffffff',
        emissiveMap: toteTex,
        emissiveIntensity: palette.isNight ? 0.65 : 0.22,
        roughness: 0.3,
      })
    )
  );
  toteScreen.position.set(0, 5.2, 0);
  toteGroup.add(toteScreen);
  scene.add(toteGroup);

  // Iconic Finish Post, Overhead Finish Arch Banner & Photo Finish Mirror Tower at finishArcS
  const finishSample = track.sampleCenterline(track.finishArcS);
  const finishLinePos = new THREE.Vector3(finishSample.x, 0, finishSample.z);

  const finishTowerMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.28, metalness: 0.22 })
  );
  const finishCrimsonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: '#7f1d1d',
      emissiveIntensity: palette.isNight ? 0.55 : 0.18,
      roughness: 0.3,
    })
  );
  const finishGoldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.25, metalness: 0.78 })
  );
  const finishArch = new THREE.Group();
  finishArch.position.copy(finishLinePos);
  finishArch.rotation.y = -finishSample.headingRad;

  const photoInnerPostGroup = new THREE.Group();
  photoInnerPostGroup.name = 'photoInnerPostGroup';

  const innerPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.044, 0.056, 6.5, 12)), finishTowerMat);
  innerPost.position.set(0, 3.25, -halfW - 1.15);
  innerPost.castShadow = true;
  const innerCrimsonCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.062, 0.062, 1.25, 12)),
    finishCrimsonMat
  );
  innerCrimsonCollar.position.set(0, 2.2, -halfW - 1.15);

  const discGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.07, 20));
  discGeo.rotateZ(Math.PI / 2);
  const innerMirrorDisc = new THREE.Mesh(discGeo, finishCrimsonMat);
  innerMirrorDisc.position.set(0, 4.35, -halfW - 1.15);
  const innerMirrorCore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 18)).rotateZ(Math.PI / 2),
    finishTowerMat
  );
  innerMirrorCore.position.copy(innerMirrorDisc.position);

  const finishSphere = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.17, 14, 12)), finishGoldMat);
  finishSphere.position.set(0, 6.62, -halfW - 1.15);
  photoInnerPostGroup.add(
    innerPost,
    innerCrimsonCollar,
    innerMirrorDisc,
    innerMirrorCore,
    finishSphere
  );

  const outerPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.088, 7.0, 12)), finishTowerMat);
  outerPost.position.set(0, 3.5, halfW + 1.45);
  outerPost.castShadow = true;
  const outerCrimsonCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.084, 0.084, 1.4, 12)),
    finishCrimsonMat
  );
  outerCrimsonCollar.position.set(0, 2.3, halfW + 1.45);
  const outerMirrorDisc = new THREE.Mesh(discGeo, finishCrimsonMat);
  outerMirrorDisc.position.set(0, 4.35, halfW + 1.45);
  const outerMirrorCore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 18)).rotateZ(Math.PI / 2),
    finishTowerMat
  );
  outerMirrorCore.position.copy(outerMirrorDisc.position);

  // Razor-thin vertical crimson mirror laser sight behind track edge
  const wirePostSight = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 5.4, 8)),
    trackMat(new THREE.MeshBasicMaterial({ color: '#ef4444' }))
  );
  wirePostSight.position.set(0, 2.7, halfW + 1.18);

  // Overhead Finish Arch Crossbeam & Banner (above track at y=5.7m)
  const bannerTex = createFinishBannerTexture(hippo.name, hippo.adBoardColors[1]);
  const finishBanner = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 1.45, hippo.trackWidth + 2.6)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: bannerTex,
        emissive: '#ffffff',
        emissiveMap: bannerTex,
        emissiveIntensity: palette.isNight ? 0.62 : 0.22,
        roughness: 0.32,
      })
    )
  );
  finishBanner.position.set(0, 5.82, 0.15);
  finishBanner.castShadow = true;

  // Razor-sharp chalk white finish line + 2.5cm center mirror filament (replaces wide checkerboard mat)
  const lineStrip = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.11, hippo.trackWidth + 0.4)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: '#f8fafc',
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    )
  );
  lineStrip.rotation.x = -Math.PI / 2;
  lineStrip.position.y = 0.055;

  const wireGroundFilament = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.026, hippo.trackWidth + 0.4)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ef4444',
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    )
  );
  wireGroundFilament.rotation.x = -Math.PI / 2;
  wireGroundFilament.position.y = 0.058;

  finishArch.add(
    photoInnerPostGroup,
    outerPost,
    outerCrimsonCollar,
    outerMirrorDisc,
    outerMirrorCore,
    wirePostSight,
    finishBanner,
    lineStrip,
    wireGroundFilament
  );
  scene.add(finishArch);

  // Starting Gate Stalls at startArcS (raceDistance = 0)
  const startSample = track.sampleCenterline(track.raceDistanceToArcS(0));
  const gateGroup = new THREE.Group();
  gateGroup.position.set(startSample.x, 0, startSample.z);
  gateGroup.rotation.y = -startSample.headingRad;

  const gateMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35, metalness: 0.72 })
  );
  const gateAccentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: hippo.adBoardColors[1], roughness: 0.4 })
  );
  const gateRedTrimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.42, metalness: 0.15 })
  );

  const gateTopBeam = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.22, hippo.trackWidth + 2.4)),
    gateMetalMat
  );
  gateTopBeam.position.set(0, 4.28, 0);
  gateTopBeam.castShadow = true;
  gateGroup.add(gateTopBeam);

  // Overhead Crimson Canopy Fascia & Starter Beacon Stand
  const gateFascia = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.24, hippo.trackWidth + 2.5)),
    gateRedTrimMat
  );
  gateFascia.position.set(0.28, 4.30, 0);
  gateGroup.add(gateFascia);

  const beaconPole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.08, 0.10, 4.9, 8)),
    gateMetalMat
  );
  beaconPole.position.set(0.2, 2.45, halfW + 1.65);
  const beaconLamp = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.22, 10, 8)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ef4444',
        emissive: '#ef4444',
        emissiveIntensity: palette.isNight ? 2.2 : 0.85,
        roughness: 0.25,
      })
    )
  );
  beaconLamp.position.set(0.2, 5.02, halfW + 1.65);
  gateGroup.add(beaconPole, beaconLamp);

  const gateDoors: THREE.Group[] = [];
  const stallDividerGeo = trackGeo(new THREE.BoxGeometry(3.4, 2.3, 0.08));
  const doorPanelGeo = trackGeo(new THREE.BoxGeometry(0.06, 1.85, track.laneWidth * 0.44));
  const stallNumGeo = trackGeo(new THREE.PlaneGeometry(0.56, 0.46));

  for (let l = 0; l <= hippo.laneCount; l++) {
    const lat = track.laneToLateralOffset(l - 0.5);
    const divider = new THREE.Mesh(stallDividerGeo, gateMetalMat);
    divider.position.set(-0.6, 1.35, lat);
    divider.castShadow = true;
    gateGroup.add(divider);

    if (l < hippo.laneCount) {
      const centerLat = track.laneToLateralOffset(l);

      // Overhead numbered gate plaque facing approaching camera (1..N)
      const numCanvas = document.createElement('canvas');
      numCanvas.width = 64;
      numCanvas.height = 64;
      const nCtx = numCanvas.getContext('2d');
      if (nCtx) {
        nCtx.fillStyle = '#0f172a';
        nCtx.fillRect(0, 0, 64, 64);
        nCtx.strokeStyle = hippo.adBoardColors[1];
        nCtx.lineWidth = 4;
        nCtx.strokeRect(2, 2, 60, 60);
        nCtx.fillStyle = '#f8fafc';
        nCtx.font = 'bold 38px sans-serif';
        nCtx.textAlign = 'center';
        nCtx.textBaseline = 'middle';
        nCtx.fillText(String(l + 1), 32, 34);
      }
      const numTex = new THREE.CanvasTexture(numCanvas);
      numTex.colorSpace = THREE.SRGBColorSpace;
      disposables.push(numTex);
      const numMat = trackMat(new THREE.MeshBasicMaterial({ map: numTex, side: THREE.DoubleSide }));
      const numPlate = new THREE.Mesh(stallNumGeo, numMat);
      numPlate.position.set(0.38, 4.26, centerLat);
      numPlate.rotation.y = Math.PI / 2;
      gateGroup.add(numPlate);

      for (const side of [-1, 1]) {
        const hinge = new THREE.Group();
        hinge.position.set(1.1, 1.2, centerLat + side * (track.laneWidth * 0.46));
        const panel = new THREE.Mesh(doorPanelGeo, gateAccentMat);
        panel.position.set(0, 0, -side * (track.laneWidth * 0.22));
        hinge.add(panel);
        gateGroup.add(hinge);
        gateDoors.push(hinge);
      }
    }
  }
  scene.add(gateGroup);

  // Ornamental Infield Lake, Stone Curbing & Landscaped Flower Gardens (inside oval center)
  const infieldHalfZ = Math.max(0, track.turnRadius - halfW - 10);
  if (infieldHalfZ >= 14) {
    const pondGroup = new THREE.Group();
    const pondR = Math.min(13.5, infieldHalfZ * 0.56);
    const pondScaleX = 1.95;

    // Mirror-calm ornamental water basin
    const waterGeo = trackGeo(new THREE.CircleGeometry(pondR, 40));
    waterGeo.rotateX(-Math.PI / 2);
    waterGeo.scale(pondScaleX, 1, 1);
    const waterMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: palette.isNight ? '#0a2536' : '#0f5268',
        roughness: 0.11,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        envMapIntensity: palette.isNight ? 0.8 : 1.35,
      })
    );
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = 0.04;
    pondGroup.add(waterMesh);

    // Dressed stone pond rim curbing
    const rimGeo = trackGeo(new THREE.TorusGeometry(pondR + 0.35, 0.42, 8, 44));
    rimGeo.rotateX(Math.PI / 2);
    rimGeo.scale(pondScaleX, 1, 1);
    const rimMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.82, metalness: 0.06 })
    );
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.y = 0.06;
    rimMesh.receiveShadow = true;
    pondGroup.add(rimMesh);

    // Central limestone fountain plinth + manicured garden hedge clusters flanking the pond
    const plinth = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.1, 1.5, 0.9, 12)),
      rimMat
    );
    plinth.position.y = 0.45;
    pondGroup.add(plinth);

    const hedgeGeo = trackGeo(new THREE.DodecahedronGeometry(1.2, 0));
    const hedgeMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#1f5e2c', roughness: 0.88 })
    );
    const flowerGeo = trackGeo(new THREE.SphereGeometry(0.28, 6, 5));
    const flowerColors = ['#f43f5e', '#f59e0b', '#f8fafc', '#fb7185'];
    for (let f = 0; f < 10; f++) {
      const ang = (f / 10) * Math.PI * 2;
      const fx = Math.cos(ang) * (pondR * pondScaleX + 2.3);
      const fz = Math.sin(ang) * (pondR + 2.1);
      const hedge = new THREE.Mesh(hedgeGeo, hedgeMat);
      hedge.position.set(fx, 0.55, fz);
      hedge.scale.set(1.3, 0.65, 1.1);
      pondGroup.add(hedge);

      const bloomMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: flowerColors[f % flowerColors.length],
          roughness: 0.7,
        })
      );
      const bloom = new THREE.Mesh(flowerGeo, bloomMat);
      bloom.position.set(fx, 1.12, fz);
      pondGroup.add(bloom);
    }

    scene.add(pondGroup);
  }

  // Grandstand Architecture, Paddock & Backstretch Stables (unique per Hippodrome)
  const grandstandGroup = buildGrandstand(hippo, track, palette.isNight, trackGeo, trackMat, registerTex);
  scene.add(grandstandGroup);

  // Floodlight Towers
  buildFloodlightTowers(hippo, track, palette.isNight, scene, trackGeo, trackMat);

  // Instanced Crowd Spectators
  buildCrowdInstanced(hippo, track, scene, trackGeo, trackMat);

  // Surrounding Environment: Composite Trees, Hedges & Distant Horizon Ridges/City
  buildEnvironmentProps(hippo, track, palette.isNight, scene, trackGeo, trackMat, registerTex);

  // Wind-animated Stadium Flags along Home Stretch & Inner Rail
  const flagUniforms = { uTime: { value: 0 }, uWind: { value: weather === 'windy' || weather === 'heavy_rain' ? 1.85 : 1.0 } };
  const flagPoleGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.05, 5.2, 6));
  flagPoleGeo.translate(0, 2.6, 0);
  const flagPoleMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.6, roughness: 0.3 }));
  const flagClothGeo = trackGeo(new THREE.PlaneGeometry(1.5, 0.72, 8, 2));
  flagClothGeo.translate(0.75, 4.7, 0);
  const flagClothMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.65,
      side: THREE.DoubleSide,
    })
  );
  flagClothMat.customProgramCacheKey = () => 'hippo_flag_wind_v1';
  flagClothMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = flagUniforms.uTime;
    shader.uniforms.uWind = flagUniforms.uWind;
    shader.vertexShader =
      `
      uniform float uTime;
      uniform float uWind;
      ` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float waveMask = clamp(position.x / 1.5, 0.0, 1.0);
      float flutter = sin(position.x * 5.2 - uTime * (6.2 * uWind)) * 0.16 * waveMask * uWind;
      float droop = waveMask * 0.08 * sin(uTime * 2.4);
      transformed.z += flutter;
      transformed.y += droop;
      `
    );
  };

  const flagCount = 14;
  const flagPoles = new THREE.InstancedMesh(flagPoleGeo, flagPoleMat, flagCount);
  const flagCloths = new THREE.InstancedMesh(flagClothGeo, flagClothMat, flagCount);
  const flagDummy = new THREE.Object3D();
  const flagCol = new THREE.Color();
  for (let i = 0; i < flagCount; i++) {
    const s = (i / flagCount) * track.lapLength;
    const c = track.sampleCenterline(s);
    const lat = halfW + 2.8;
    flagDummy.position.set(c.x + c.normalX * lat, 0, c.z + c.normalZ * lat);
    flagDummy.rotation.set(0, -c.headingRad + 0.18, 0);
    flagDummy.scale.setScalar(1);
    flagDummy.updateMatrix();
    flagPoles.setMatrixAt(i, flagDummy.matrix);
    flagCloths.setMatrixAt(i, flagDummy.matrix);
    flagCol.set(i % 2 === 0 ? hippo.adBoardColors[1] : '#f59e0b');
    flagCloths.setColorAt(i, flagCol);
  }
  flagPoles.instanceMatrix.needsUpdate = true;
  flagCloths.instanceMatrix.needsUpdate = true;
  if (flagCloths.instanceColor) flagCloths.instanceColor.needsUpdate = true;
  flagPoles.computeBoundingSphere();
  flagCloths.computeBoundingSphere();
  scene.add(flagPoles, flagCloths);

  // Wind-swaying Turf Grass Tufts along infield & outer verge (InstancedMesh + GPU wind shader)
  if (params.quality !== 'low') {
    const bladeCount = isSoftwareGl ? 180 : 420;
    const bladeGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.56, 3));
    bladeGeo.translate(0, 0.28, 0);
    const bladeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.isWet ? '#234a26' : '#326b32',
        roughness: 0.88,
        envMapIntensity: 0.15,
      })
    );
    bladeMat.customProgramCacheKey = () => 'hippo_grass_wind_v1';
    bladeMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = flagUniforms.uTime;
      shader.uniforms.uWind = flagUniforms.uWind;
      shader.vertexShader =
        `
        uniform float uTime;
        uniform float uWind;
        ` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float hMask = clamp(position.y / 0.56, 0.0, 1.0);
        vec4 instPos = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          instPos = instanceMatrix * instPos;
        #endif
        float gust = sin(uTime * 2.6 + instPos.x * 0.18 + instPos.z * 0.22) * 0.12 * hMask * uWind;
        transformed.x += gust;
        transformed.z += gust * 0.45;
        `
      );
    };
    const grassInst = new THREE.InstancedMesh(bladeGeo, bladeMat, bladeCount);
    const gDummy = new THREE.Object3D();
    const gCol = new THREE.Color();
    for (let i = 0; i < bladeCount; i++) {
      const s = (i / bladeCount) * track.lapLength + (i % 3) * 1.4;
      const c = track.sampleCenterline(s);
      const innerSide = i % 2 === 0 ? -1 : 1;
      const lat = innerSide * (halfW + 1.1 + ((i * 7) % 19) * 0.12);
      gDummy.position.set(c.x + c.normalX * lat, -0.02, c.z + c.normalZ * lat);
      gDummy.rotation.set(0, (i * 1.3) % (Math.PI * 2), 0);
      gDummy.scale.set(0.85 + (i % 4) * 0.18, 0.75 + (i % 5) * 0.16, 0.85 + (i % 3) * 0.15);
      gDummy.updateMatrix();
      grassInst.setMatrixAt(i, gDummy.matrix);
      gCol.setHSL(0.30 + (i % 5) * 0.012, 0.48, 0.30 + (i % 4) * 0.04);
      grassInst.setColorAt(i, gCol);
    }
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    grassInst.computeBoundingSphere();
    scene.add(grassInst);
  }

  // Pooled Surface Particle System (Dirt dust / Turf divots / Mud splashes)
  const particleCount = params.quality === 'low' ? 140 : 320;
  const pColor =
    surface === 'turf'
      ? palette.isWet
        ? '#262418'
        : '#3d3422'
      : surface === 'dirt'
        ? palette.isWet
          ? '#4a331d'
          : '#a88057'
        : '#4b5563';
  const particleGeo = trackGeo(new THREE.DodecahedronGeometry(0.048, 0));
  const particleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: pColor,
      roughness: 0.9,
      transparent: true,
      opacity: 0.85,
    })
  );
  const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, particleCount);
  particleMesh.frustumCulled = false;
  scene.add(particleMesh);

  const pState = Array.from({ length: particleCount }, () => ({
    x: 0,
    y: -50,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 0.6,
    scale: 1,
  }));
  let pCursor = 0;

  // Pooled Feathered Volumetric Hoof Dust Cloud Plumes (matches sunlit golden dust trails)
  const dustCount = params.quality === 'low' ? 96 : 220;
  const dustCanvas = document.createElement('canvas');
  dustCanvas.width = 128;
  dustCanvas.height = 128;
  const dCtx = dustCanvas.getContext('2d');
  if (dCtx) {
    const lobes = [
      [64, 68, 56, 0.72],
      [44, 72, 42, 0.56],
      [84, 72, 42, 0.56],
      [56, 48, 40, 0.52],
      [74, 52, 38, 0.48],
    ] as const;
    for (const [lx, ly, lr, alpha] of lobes) {
      const grad = dCtx.createRadialGradient(lx, ly, 2, lx, ly, lr);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      grad.addColorStop(0.48, `rgba(255, 255, 255, ${(alpha * 0.48).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      dCtx.fillStyle = grad;
      dCtx.beginPath();
      dCtx.arc(lx, ly, lr, 0, Math.PI * 2);
      dCtx.fill();
    }
  }
  const dustCloudTex = new THREE.CanvasTexture(dustCanvas);
  dustCloudTex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(dustCloudTex);

  const buildCrossDustGeometry = () => {
    const angles = [0, Math.PI / 3, -Math.PI / 3];
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vertOffset = 0;

    for (const ang of angles) {
      const p = new THREE.PlaneGeometry(0.68, 0.50);
      p.rotateY(ang);
      const pAttr = p.attributes.position as THREE.BufferAttribute;
      const nAttr = p.attributes.normal as THREE.BufferAttribute;
      const uAttr = p.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pAttr.count; i++) {
        positions.push(pAttr.getX(i), pAttr.getY(i), pAttr.getZ(i));
        normals.push(nAttr.getX(i), nAttr.getY(i), nAttr.getZ(i));
        uvs.push(uAttr.getX(i), uAttr.getY(i));
      }
      const idx = p.index;
      if (idx) {
        for (let i = 0; i < idx.count; i++) {
          indices.push(idx.getX(i) + vertOffset);
        }
      }
      vertOffset += pAttr.count;
      p.dispose();
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    return g;
  };

  const dustGeo = trackGeo(buildCrossDustGeometry());
  const dustMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: surface === 'dirt' ? '#dfbe8e' : palette.isWet ? '#64748b' : '#c0cbb0',
      map: dustCloudTex,
      transparent: true,
      opacity: palette.isWet ? 0.26 : 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, dustCount);
  dustMesh.frustumCulled = false;
  scene.add(dustMesh);

  const dState = Array.from({ length: dustCount }, () => ({
    x: 0,
    y: -50,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 0.95,
    scale: 1,
  }));
  let dCursor = 0;

  // Dynamic Rain / Drizzle Particle System (active even on dynamic mid-race drizzle)
  const maxRainCount = weather === 'heavy_rain' ? 1600 : params.quality === 'low' ? 450 : 850;
  const rGeo = trackGeo(new THREE.BufferGeometry());
  const rainPositions = new Float32Array(maxRainCount * 3);
  for (let i = 0; i < maxRainCount; i++) {
    rainPositions[i * 3] = (Math.random() - 0.5) * 90;
    rainPositions[i * 3 + 1] = Math.random() * 38;
    rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
  }
  rGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = trackMat(
    new THREE.PointsMaterial({
      color: '#cbd5e1',
      size: weather === 'heavy_rain' ? 0.24 : 0.16,
      transparent: true,
      opacity: palette.rainCount > 0 ? 0.55 : 0,
      depthWrite: false,
    })
  );
  const rainPoints = new THREE.Points(rGeo, rainMat);
  rainPoints.frustumCulled = false;
  rainPoints.visible = palette.rainCount > 0;
  scene.add(rainPoints);

  // Sun Glare Halo Sprite (Güneş Parlaması)
  const glareCanvas = document.createElement('canvas');
  glareCanvas.width = 256;
  glareCanvas.height = 256;
  const gCtx = glareCanvas.getContext('2d');
  if (gCtx) {
    const grad = gCtx.createRadialGradient(128, 128, 4, 128, 128, 126);
    grad.addColorStop(0, 'rgba(255, 250, 224, 1.0)');
    grad.addColorStop(0.22, 'rgba(255, 220, 145, 0.72)');
    grad.addColorStop(0.55, 'rgba(253, 186, 116, 0.22)');
    grad.addColorStop(1, 'rgba(253, 186, 116, 0.0)');
    gCtx.fillStyle = grad;
    gCtx.fillRect(0, 0, 256, 256);
  }
  const glareTex = new THREE.CanvasTexture(glareCanvas);
  disposables.push(glareTex);
  const glareMat = trackMat(
    new THREE.SpriteMaterial({
      map: glareTex,
      color: palette.sunColor,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const sunGlareSprite = new THREE.Sprite(glareMat);
  sunGlareSprite.scale.set(95, 95, 1);
  scene.add(sunGlareSprite);

  // Drifting Low Mist Planes (Sis Katmanları)
  const mistCanvas = document.createElement('canvas');
  mistCanvas.width = 256;
  mistCanvas.height = 256;
  const mCtx = mistCanvas.getContext('2d');
  if (mCtx) {
    const grad = mCtx.createRadialGradient(128, 128, 12, 128, 128, 126);
    grad.addColorStop(0, 'rgba(226, 232, 240, 0.42)');
    grad.addColorStop(0.55, 'rgba(203, 213, 225, 0.18)');
    grad.addColorStop(1, 'rgba(203, 213, 225, 0.0)');
    mCtx.fillStyle = grad;
    mCtx.fillRect(0, 0, 256, 256);
  }
  const mistTex = new THREE.CanvasTexture(mistCanvas);
  disposables.push(mistTex);
  const mistMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const mistGeo = trackGeo(new THREE.PlaneGeometry(140, 75));
  mistGeo.rotateX(-Math.PI / 2);
  const mistLayers: { mesh: THREE.Mesh; baseX: number; baseZ: number; speed: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const mesh = new THREE.Mesh(mistGeo, mistMat);
    const angle = (i / 6) * Math.PI * 2;
    const rad = track.turnRadius * 0.85;
    const bx = Math.cos(angle) * rad;
    const bz = Math.sin(angle) * rad * 0.7;
    mesh.position.set(bx, 1.4 + (i % 3) * 1.1, bz);
    scene.add(mesh);
    mistLayers.push({ mesh, baseX: bx, baseZ: bz, speed: 1.5 + (i % 3) * 0.7 });
  }

  // Conditioning Sweat/Breath Vapor Pool (Kondisyon / Nefes Buharı)
  const vaporCount = params.quality === 'low' ? 60 : 120;
  const vaporGeo = trackGeo(new THREE.SphereGeometry(0.11, 6, 6));
  const vaporMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#e2e8f0',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  const vaporMesh = new THREE.InstancedMesh(vaporGeo, vaporMat, vaporCount);
  vaporMesh.frustumCulled = false;
  scene.add(vaporMesh);

  const vState = Array.from({ length: vaporCount }, () => ({
    x: 0,
    y: -50,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 0.8,
    scale: 1,
  }));
  let vCursor = 0;
  let elapsedVisualTime = 0;

  const dummyP = new THREE.Object3D();
  let gateOpenProgress = 0;
  let gateClearProgress = 0;
  const lastWearStride = new Map<string, number>();

  const updateWeatherAndEffects = (
    dt: number,
    horses: HorseSimState[],
    focusPos: THREE.Vector3,
    gateOpened: boolean,
    dynamicWeather?: DynamicWeatherState,
    isReplay = false
  ) => {
    elapsedVisualTime += dt;
    flagUniforms.uTime.value = elapsedVisualTime;

    const drizzle = dynamicWeather?.drizzleIntensity ?? (palette.isWet ? 0.6 : 0);
    const sunGlare = dynamicWeather?.sunGlareIntensity ?? 0;
    const mist = dynamicWeather?.mistDensity ?? 0;
    const wetness = dynamicWeather?.trackWetness ?? (palette.isWet ? 1.0 : 0);
    currentWetness = wetness;
    flagUniforms.uWind.value = (weather === 'windy' || weather === 'heavy_rain' ? 1.85 : 1.0) + drizzle * 0.6;

    // Live track ground shader & particle wetness uniforms
    const trackShader = trackMatPbr.userData.shader;
    if (trackShader) {
      trackShader.uniforms.uIsWet.value = wetness;
      trackShader.uniforms.uSunGlare.value = sunGlare;
      trackShader.uniforms.uMist.value = mist;
    }
    if (surface === 'turf') {
      particleMat.color.set(wetness > 0.35 ? '#201e14' : '#3d3422');
      dustMat.color.set(wetness > 0.35 ? '#94a3b8' : '#c0cbb0');
      dustMat.opacity = wetness > 0.35 ? 0.24 : 0.28;
    } else if (surface === 'dirt') {
      particleMat.color.set(wetness > 0.35 ? '#432d18' : '#8f6239');
      dustMat.color.set(wetness > 0.35 ? '#967c60' : '#dfbe8e');
      dustMat.opacity = wetness > 0.35 ? 0.24 : 0.40;
    }

    // Dynamic lighting, exposure & fog density
    keyLight.intensity = palette.sunIntensity * (1 + sunGlare * 0.35 - drizzle * 0.16);
    renderer.toneMappingExposure = palette.exposure * (1 + sunGlare * 0.14);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.density = palette.fogDensity + mist * 0.0046 + drizzle * 0.0009;
    }

    // Sun Glare Halo positioning
    sunGlareSprite.position.set(
      focusPos.x + palette.sunPos[0] * 2.2,
      palette.sunPos[1] * 1.45,
      focusPos.z + palette.sunPos[2] * 2.2
    );
    glareMat.opacity = Math.min(0.85, sunGlare * 0.82);
    const glareScale = 78 + sunGlare * 65;
    sunGlareSprite.scale.set(glareScale, glareScale, 1);

    // Drifting Mist Layers
    mistMat.opacity = Math.min(0.45, mist * 0.42);
    for (let i = 0; i < mistLayers.length; i++) {
      const m = mistLayers[i];
      m.mesh.visible = mist > 0.04;
      if (m.mesh.visible) {
        m.mesh.position.x = m.baseX + Math.sin(elapsedVisualTime * 0.14 * m.speed + i) * 28;
        m.mesh.position.z = m.baseZ + Math.cos(elapsedVisualTime * 0.11 * m.speed + i) * 18;
      }
    }

    keyLight.position.set(
      focusPos.x + palette.sunPos[0] * 0.55,
      palette.sunPos[1] * 0.75,
      focusPos.z + palette.sunPos[2] * 0.55
    );
    keyLight.target.position.copy(focusPos);

    if (isReplay) {
      gateClearProgress = 1;
      gateGroup.visible = false;
    } else if (gateOpened) {
      if (gateOpenProgress < 1) {
        gateOpenProgress = Math.min(1, gateOpenProgress + dt * 7.5);
        const angle = gateOpenProgress * (Math.PI * 0.48);
        for (let i = 0; i < gateDoors.length; i++) {
          const dir = i % 2 === 0 ? -1 : 1;
          gateDoors[i].rotation.y = dir * angle;
        }
      }
      const minDist = horses.reduce((minD, h) => Math.min(minD, h.distance), Infinity);
      if (minDist > 7 && gateClearProgress < 1) {
        gateClearProgress = Math.min(1, gateClearProgress + dt * 2.5);
        const slideDist = gateClearProgress * (hippo.trackWidth + 28);
        gateGroup.position.set(
          startSample.x + startSample.normalX * slideDist,
          0,
          startSample.z + startSample.normalZ * slideDist
        );
        if (gateClearProgress >= 1) {
          gateGroup.visible = false;
        }
      }
    }

    let wearDirty = false;
    const footPhases = [0.02, 0.16, 0.34, 0.50];
    // Exact hoof offsets matching 4-beat asymmetric gallop: RR (0), RL (1), FR (2), FL (3)
    const hoofLongOffsets = [-0.62, -0.62, 0.58, 0.58];
    const hoofLatOffsets = [0.19, -0.19, 0.19, -0.19];

    for (const h of horses) {
      if (h.speedKmh < 12) continue;

      let beatIdx = 0;
      for (let k = 0; k < footPhases.length; k++) {
        if (h.stridePhase >= footPhases[k]) beatIdx = k;
      }
      const prevBeat = lastWearStride.get(h.id);
      const hoofStruck = prevBeat !== beatIdx;
      if (hoofStruck) {
        lastWearStride.set(h.id, beatIdx);
      }

      // Stamp physical hoof wear tracks onto the dynamic ground shader DataTexture aligned with 4-beat gallop footfalls
      if (hoofStruck && !isReplay && typeof h.distance === 'number' && typeof h.lane === 'number') {
        const lateralStance = beatIdx === 0 || beatIdx === 2 ? 0.17 : -0.17;
        const longOffset = beatIdx < 2 ? -0.58 : 0.58;
        stampHoofWear(
          h.distance + longOffset,
          h.lane + lateralStance,
          (h.sprint?.activeBoostRemaining ?? 0) > 0,
          h.curvature > 0
        );
        wearDirty = true;
      }

      const distToFocus = Math.hypot(h.worldX - focusPos.x, h.worldZ - focusPos.z);
      if (distToFocus > 55) continue;

      const isBoosting = (h.sprint?.activeBoostRemaining ?? 0) > 0;
      const fwdX = Math.cos(h.headingRad);
      const fwdZ = Math.sin(h.headingRad);
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const backX = -fwdX;
      const backZ = -fwdZ;

      // Exact hoof strike clods & turf/dirt kick synchronized 1:1 to 4-beat gallop impacts
      if (hoofStruck) {
        const hLong = hoofLongOffsets[beatIdx];
        const hLat = hoofLatOffsets[beatIdx];
        const hoofX = h.worldX + fwdX * hLong + rightX * hLat;
        const hoofZ = h.worldZ + fwdZ * hLong + rightZ * hLat;
        const clodBurst = isBoosting ? 3 : 2;
        for (let c = 0; c < clodBurst; c++) {
          const p = pState[pCursor];
          pCursor = (pCursor + 1) % particleCount;
          p.x = hoofX + (Math.random() - 0.5) * 0.14;
          p.y = h.worldY + 0.04;
          p.z = hoofZ + (Math.random() - 0.5) * 0.14;
          const kickSpeed = 2.8 + Math.random() * (isBoosting ? 3.8 : 2.4);
          p.vx = backX * kickSpeed + rightX * ((Math.random() - 0.5) * 0.9);
          p.vy = 1.45 + Math.random() * (isBoosting ? 2.65 : 1.55);
          p.vz = backZ * kickSpeed + rightZ * ((Math.random() - 0.5) * 0.9);
          p.maxLife = surface === 'dirt' ? 0.65 : 0.46;
          p.life = p.maxLife;
          p.scale = (surface === 'dirt' ? 1.52 : 1.06) * (isBoosting ? 1.32 : 1.0);
        }

        // Voluminous golden dust plume bloom kicked directly behind hoof breakover
        const puffBurst = surface === 'dirt' ? (isBoosting ? 3 : 2) : isBoosting ? 2 : 1;
        for (let dIdx = 0; dIdx < puffBurst; dIdx++) {
          const dp = dState[dCursor];
          dCursor = (dCursor + 1) % dustCount;
          dp.x = hoofX + backX * (0.20 + dIdx * 0.12) + (Math.random() - 0.5) * 0.22;
          dp.y = h.worldY + 0.16 + dIdx * 0.05;
          dp.z = hoofZ + backZ * (0.20 + dIdx * 0.12) + (Math.random() - 0.5) * 0.22;
          dp.vx = backX * (1.2 + Math.random() * 1.9) + rightX * ((Math.random() - 0.5) * 0.72);
          dp.vy = 0.48 + Math.random() * 0.76;
          dp.vz = backZ * (1.2 + Math.random() * 1.9) + rightZ * ((Math.random() - 0.5) * 0.72);
          dp.maxLife = surface === 'dirt' ? 1.12 : 0.78;
          dp.life = dp.maxLife;
          dp.scale = (surface === 'dirt' ? 1.64 : 1.12) * (isBoosting ? 1.32 : 1.0);
        }
      } else if (isBoosting && Math.random() < 0.14) {
        // Subtle airborne kick spray between strides during high-speed sprint
        const p = pState[pCursor];
        pCursor = (pCursor + 1) % particleCount;
        p.x = h.worldX + backX * 0.72 + (Math.random() - 0.5) * 0.36;
        p.y = h.worldY + 0.08;
        p.z = h.worldZ + backZ * 0.72 + (Math.random() - 0.5) * 0.36;
        p.vx = backX * (2.6 + Math.random() * 2.5);
        p.vy = 1.4 + Math.random() * 1.8;
        p.vz = backZ * (2.6 + Math.random() * 2.5);
        p.maxLife = 0.42;
        p.life = p.maxLife;
        p.scale = surface === 'dirt' ? 1.3 : 0.9;
      }

      // Horse conditioning breath & sweat vapor emission from muzzle when exerted or in misty/wet air
      const exertion = Math.max(0, (62 - h.stamina) / 50);
      const vaporChance = (exertion * 0.38 + (isBoosting ? 0.16 : 0)) * (0.35 + mist + drizzle * 0.6);
      if (Math.random() < vaporChance) {
        const vp = vState[vCursor];
        vCursor = (vCursor + 1) % vaporCount;
        vp.x = h.worldX + fwdX * 1.25 + (Math.random() - 0.5) * 0.28;
        vp.y = h.worldY + 1.52 + Math.random() * 0.2;
        vp.z = h.worldZ + fwdZ * 1.25 + (Math.random() - 0.5) * 0.28;
        vp.vx = -fwdX * 1.2 + (Math.random() - 0.5) * 0.5;
        vp.vy = 0.72 + Math.random() * 0.65;
        vp.vz = -fwdZ * 1.2 + (Math.random() - 0.5) * 0.5;
        vp.maxLife = 0.75;
        vp.life = vp.maxLife;
        vp.scale = 0.7 + exertion * 0.85;
      }
    }
    if (wearDirty) {
      wearTex.needsUpdate = true;
    }

    for (let i = 0; i < particleCount; i++) {
      const p = pState[i];
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= 9.8 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const s = Math.max(0.01, (p.life / p.maxLife) * p.scale);
        dummyP.position.set(p.x, Math.max(0.02, p.y), p.z);
        dummyP.scale.setScalar(s);
      } else {
        dummyP.position.set(0, -100, 0);
        dummyP.scale.setScalar(0.01);
      }
      dummyP.updateMatrix();
      particleMesh.setMatrixAt(i, dummyP.matrix);
    }
    particleMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < dustCount; i++) {
      const dp = dState[i];
      if (dp.life > 0) {
        dp.life -= dt;
        dp.vx *= Math.max(0, 1 - dt * 1.15);
        dp.vz *= Math.max(0, 1 - dt * 1.15);
        dp.x += dp.vx * dt;
        dp.y += dp.vy * dt;
        dp.z += dp.vz * dt;
        const lifeFrac = Math.max(0, dp.life / dp.maxLife);
        const expand = 1.9 - lifeFrac * 0.88;
        const puffScale = expand * dp.scale * Math.sin(lifeFrac * Math.PI);
        dummyP.position.set(dp.x, Math.max(0.12, dp.y), dp.z);
        dummyP.rotation.set(0, i * 1.17 + (1 - lifeFrac) * 0.65, 0);
        dummyP.scale.setScalar(Math.max(0.01, puffScale));
      } else {
        dummyP.position.set(0, -100, 0);
        dummyP.rotation.set(0, 0, 0);
        dummyP.scale.setScalar(0.01);
      }
      dummyP.updateMatrix();
      dustMesh.setMatrixAt(i, dummyP.matrix);
    }
    dummyP.rotation.set(0, 0, 0);
    dustMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < vaporCount; i++) {
      const vp = vState[i];
      if (vp.life > 0) {
        vp.life -= dt;
        vp.x += vp.vx * dt;
        vp.y += vp.vy * dt;
        vp.z += vp.vz * dt;
        const lifeFrac = vp.life / vp.maxLife;
        const expand = (1.5 - lifeFrac * 0.7) * vp.scale;
        dummyP.position.set(vp.x, vp.y, vp.z);
        dummyP.scale.setScalar(Math.max(0.01, expand * Math.sin(lifeFrac * Math.PI)));
      } else {
        dummyP.position.set(0, -100, 0);
        dummyP.scale.setScalar(0.01);
      }
      dummyP.updateMatrix();
      vaporMesh.setMatrixAt(i, dummyP.matrix);
    }
    vaporMesh.instanceMatrix.needsUpdate = true;

    const activeRain = drizzle > 0.04 || palette.rainCount > 0;
    rainPoints.visible = activeRain;
    if (activeRain) {
      rainMat.opacity = Math.min(0.68, 0.14 + drizzle * 0.52);
      const activeCount = Math.min(
        maxRainCount,
        Math.max(120, Math.floor(maxRainCount * Math.max(0.25, drizzle)))
      );
      rGeo.setDrawRange(0, activeCount);
      const fallSpeed = 20 + drizzle * 18;
      const windX = -2.2 - drizzle * 4.8;
      for (let i = 0; i < activeCount; i++) {
        const idx = i * 3;
        rainPositions[idx] += windX * dt;
        rainPositions[idx + 1] -= fallSpeed * dt;
        if (rainPositions[idx + 1] < 0) {
          rainPositions[idx] = focusPos.x + (Math.random() - 0.5) * 90;
          rainPositions[idx + 1] = 28 + Math.random() * 14;
          rainPositions[idx + 2] = focusPos.z + (Math.random() - 0.5) * 90;
        }
      }
      rainPoints.geometry.attributes.position.needsUpdate = true;
    }
  };

  const setQuality = (q: GraphicsQuality) => {
    if (renderer.getContext().isContextLost()) return;
    const enableShadow = !isSoftwareGl && q !== 'low';
    keyLight.castShadow = enableShadow;
    const targetSize = q === 'ultra' ? 2048 : q === 'high' ? 1536 : 512;
    if (keyLight.shadow.mapSize.width !== targetSize) {
      keyLight.shadow.mapSize.set(targetSize, targetSize);
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
    }
  };

  return {
    scene,
    keyLight,
    hemiLight,
    finishLinePos,
    finishLineHeading: finishSample.headingRad,
    photoInnerPostGroup,
    gateDoors,
    sampleTrackWearDepth,
    updateWeatherAndEffects,
    setQuality,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

function createGrandstandFasciaTexture(hippoName: string, primaryHex: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 1024, 0);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.5, primaryHex);
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 128);

    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 1024, 10);
    ctx.fillRect(0, 118, 1024, 10);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${hippoName.toUpperCase()} HİPODROMU`, 512, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSkylineWindowTexture(isNight: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isNight ? '#111827' : '#3b4a5e';
    ctx.fillRect(0, 0, 256, 512);

    const cols = 12;
    const rows = 28;
    const cellW = 256 / cols;
    const cellH = 512 / rows;
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 0; c < cols; c++) {
        const seed = ((r * 37 + c * 17) % 100) / 100;
        if (isNight) {
          ctx.fillStyle = seed > 0.62 ? '#fef08a' : seed > 0.42 ? '#93c5fd' : '#1e293b';
        } else {
          ctx.fillStyle = seed > 0.68 ? '#bae6fd' : seed > 0.3 ? '#64748b' : '#475569';
        }
        ctx.fillRect(c * cellW + 4, r * cellH + 4, cellW - 8, cellH - 8);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildGrandstand(
  hippo: HippodromeConfig,
  track: TrackGeometryEngine,
  isNight: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T
): THREE.Group {
  const group = new THREE.Group();
  const halfW = hippo.trackWidth * 0.5;
  const standLen = Math.min(184, track.straightLength * 0.78);
  const standCenterX = track.straightLength * 0.1;
  const standZ = track.turnRadius + halfW + 17;

  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#d6dde6', roughness: 0.78, metalness: 0.06 })
  );
  const darkConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.84, metalness: 0.08 })
  );
  const stoneApronMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.88, metalness: 0.04 })
  );
  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color:
        hippo.grandstandStyle === 'modern_cantilever' || hippo.grandstandStyle === 'arena_bowl'
          ? '#1e293b'
          : hippo.grandstandStyle === 'mountain_lodge'
            ? '#5c3a21'
            : '#334155',
      roughness: 0.42,
      metalness: hippo.grandstandStyle === 'mountain_lodge' ? 0.12 : 0.52,
    })
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.34, metalness: 0.72 })
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: hippo.adBoardColors[1], roughness: 0.38, metalness: 0.28 })
  );
  const primaryMat = trackMat(
    new THREE.MeshStandardMaterial({ color: hippo.adBoardColors[0], roughness: 0.48, metalness: 0.18 })
  );
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: isNight ? '#fde68a' : '#7dd3fc',
      emissive: isNight ? '#f59e0b' : '#0ea5e9',
      emissiveIntensity: isNight ? 0.52 : 0.08,
      roughness: 0.1,
      metalness: 0.18,
      clearcoat: 1.0,
    })
  );

  // 1. Trackside Paved Promenade Apron & Retaining Curb
  const apronMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(standLen * 1.16, 0.35, 13.5)),
    stoneApronMat
  );
  apronMesh.position.set(standCenterX, 0.175, standZ - 8.2);
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  const curbWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(standLen * 1.16, 1.05, 0.45)),
    concreteMat
  );
  curbWall.position.set(standCenterX, 0.525, standZ - 14.8);
  curbWall.castShadow = true;
  curbWall.receiveShadow = true;
  group.add(curbWall);

  const curbTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(standLen * 1.16, 0.22, 0.52)),
    accentMat
  );
  curbTrim.position.set(standCenterX, 1.12, standZ - 14.8);
  group.add(curbTrim);

  // 2. Stepped 14-Row Stadium Seating Bowl & Radial Aisle Stairways
  const tierRows = 14;
  const stepGeo = trackGeo(new THREE.BoxGeometry(standLen, 0.72, 1.24));
  const seatRowGeo = trackGeo(new THREE.BoxGeometry(standLen * 0.985, 0.24, 0.46));
  const tierInst = new THREE.InstancedMesh(stepGeo, concreteMat, tierRows);
  const seatInst = new THREE.InstancedMesh(seatRowGeo, primaryMat, tierRows);
  tierInst.castShadow = true;
  tierInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let r = 0; r < tierRows; r++) {
    const y = 0.72 + r * 0.72;
    const z = standZ - 6.8 + r * 1.12;
    dummy.position.set(standCenterX, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tierInst.setMatrixAt(r, dummy.matrix);

    dummy.position.set(standCenterX, y + 0.42, z + 0.14);
    dummy.updateMatrix();
    seatInst.setMatrixAt(r, dummy.matrix);
  }
  tierInst.instanceMatrix.needsUpdate = true;
  seatInst.instanceMatrix.needsUpdate = true;
  group.add(tierInst, seatInst);

  // Rear architectural enclosure wall supporting the grandstand bowl
  const rearWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(standLen, 11.4, 2.2)),
    darkConcreteMat
  );
  rearWall.position.set(standCenterX, 5.7, standZ + 8.9);
  rearWall.castShadow = true;
  group.add(rearWall);

  // Side end-caps closing the tiered seating profile cleanly
  const sideEndGeo = trackGeo(new THREE.BoxGeometry(1.4, 11.0, 17.5));
  for (const sx of [-1, 1]) {
    const endCap = new THREE.Mesh(sideEndGeo, concreteMat);
    endCap.position.set(standCenterX + sx * (standLen * 0.5 + 0.5), 5.5, standZ + 0.6);
    endCap.castShadow = true;
    group.add(endCap);
  }

  // Radial concrete aisle stairs (7 aisles)
  const aisleCount = 7;
  const aisleGeo = trackGeo(new THREE.BoxGeometry(1.5, 0.78, 17.0));
  const aisleInst = new THREE.InstancedMesh(aisleGeo, stoneApronMat, aisleCount);
  for (let a = 0; a < aisleCount; a++) {
    const frac = (a + 1) / (aisleCount + 1) - 0.5;
    dummy.position.set(standCenterX + frac * standLen * 0.92, 5.55, standZ + 0.5);
    dummy.rotation.set(-0.565, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    aisleInst.setMatrixAt(a, dummy.matrix);
  }
  aisleInst.instanceMatrix.needsUpdate = true;
  group.add(aisleInst);

  // Front glass safety balustrade along lower concourse edge
  const concourseGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(standLen, 0.95, 0.08)),
    glassMat
  );
  concourseGlass.position.set(standCenterX, 1.45, standZ - 7.45);
  group.add(concourseGlass);

  // 3. Upper VIP Glass Press Suite & Architectural Mullions
  const suiteY = 12.6;
  const suiteZ = standZ + 8.4;
  const suiteBody = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(standLen * 0.92, 4.2, 4.8)),
    darkConcreteMat
  );
  suiteBody.position.set(standCenterX, suiteY, suiteZ + 0.8);
  suiteBody.castShadow = true;
  group.add(suiteBody);

  const vipGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(standLen * 0.89, 3.25, 0.25)),
    glassMat
  );
  vipGlass.position.set(standCenterX, suiteY + 0.1, suiteZ - 1.58);
  group.add(vipGlass);

  const mullionCount = 17;
  const mullionGeo = trackGeo(new THREE.BoxGeometry(0.24, 3.45, 0.34));
  const mullionInst = new THREE.InstancedMesh(mullionGeo, steelMat, mullionCount);
  for (let m = 0; m < mullionCount; m++) {
    const mx = standCenterX + ((m / (mullionCount - 1)) - 0.5) * standLen * 0.88;
    dummy.position.set(mx, suiteY + 0.1, suiteZ - 1.56);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mullionInst.setMatrixAt(m, dummy.matrix);
  }
  mullionInst.instanceMatrix.needsUpdate = true;
  group.add(mullionInst);

  // 4. Cantilevered Canopy Roof, Underside Steel Trusses & Illuminated Fascia Banner
  const roofY = hippo.grandstandStyle === 'mountain_lodge' ? 16.2 : 17.6;
  const roofDepth = 21.5;
  const roofPitch = hippo.grandstandStyle === 'modern_cantilever' ? 0.11 : 0.08;

  const mainRoof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(standLen * 1.05, 0.65, roofDepth)),
    roofMat
  );
  mainRoof.position.set(standCenterX, roofY, standZ + 1.2);
  mainRoof.rotation.x = roofPitch;
  mainRoof.castShadow = true;
  group.add(mainRoof);

  // Structural steel roof trusses underneath canopy
  const trussCount = 11;
  const trussGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.72, roofDepth * 0.96));
  const trussInst = new THREE.InstancedMesh(trussGeo, steelMat, trussCount);
  for (let t = 0; t < trussCount; t++) {
    const tx = standCenterX + ((t / (trussCount - 1)) - 0.5) * standLen * 0.96;
    dummy.position.set(tx, roofY - 0.52, standZ + 1.2);
    dummy.rotation.set(roofPitch, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    trussInst.setMatrixAt(t, dummy.matrix);
  }
  trussInst.instanceMatrix.needsUpdate = true;
  group.add(trussInst);

  // Illuminated front canopy fascia sign displaying the actual hippodrome name
  const fasciaTex = trackTex(
    createGrandstandFasciaTexture(hippo.name, hippo.adBoardColors[0], hippo.adBoardColors[1])
  );
  const fasciaSign = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(standLen * 0.66, 1.35, 0.26)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: fasciaTex,
        emissive: '#ffffff',
        emissiveMap: fasciaTex,
        emissiveIntensity: isNight ? 0.68 : 0.18,
        roughness: 0.32,
      })
    )
  );
  fasciaSign.position.set(standCenterX, roofY + 0.22, standZ - roofDepth * 0.46);
  group.add(fasciaSign);

  // Canopy columns tailored by grandstandStyle
  if (hippo.grandstandStyle === 'imperial_double' || hippo.grandstandStyle === 'classic_column') {
    const colGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.54, roofY - 1.0, 10));
    for (let i = -5; i <= 5; i++) {
      const col = new THREE.Mesh(colGeo, concreteMat);
      col.position.set(standCenterX + (i / 5) * (standLen * 0.47), (roofY - 1.0) * 0.5, standZ - 8.2);
      col.castShadow = true;
      group.add(col);
    }
  } else if (hippo.grandstandStyle === 'coastal_arch') {
    const archGeo = trackGeo(new THREE.TorusGeometry(standLen * 0.09, 0.34, 8, 18, Math.PI));
    for (let i = -2; i <= 2; i++) {
      const arch = new THREE.Mesh(archGeo, concreteMat);
      arch.position.set(standCenterX + i * (standLen * 0.2), roofY - 4.2, standZ - 8.2);
      group.add(arch);
    }
  } else if (hippo.grandstandStyle === 'mountain_lodge') {
    const timberColGeo = trackGeo(new THREE.BoxGeometry(0.62, roofY - 1.2, 0.62));
    for (let i = -4; i <= 4; i++) {
      const col = new THREE.Mesh(timberColGeo, roofMat);
      col.position.set(standCenterX + (i / 4) * (standLen * 0.46), (roofY - 1.2) * 0.5, standZ - 7.8);
      col.castShadow = true;
      group.add(col);
    }
  } else {
    // Cantilever rear structural steel masts & tension rods
    const mastGeo = trackGeo(new THREE.BoxGeometry(0.55, roofY + 2.6, 0.95));
    for (let i = -4; i <= 4; i++) {
      const mast = new THREE.Mesh(mastGeo, steelMat);
      mast.position.set(standCenterX + (i / 4) * (standLen * 0.46), (roofY + 2.6) * 0.5, standZ + 10.6);
      mast.castShadow = true;
      group.add(mast);
    }
  }

  // Rooftop pennant masts along front canopy edge
  const roofFlagCount = 9;
  const rPoleGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.06, 2.8, 6));
  const rFlagGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.62, 0.04));
  const rPoles = new THREE.InstancedMesh(rPoleGeo, steelMat, roofFlagCount);
  const rFlags = new THREE.InstancedMesh(rFlagGeo, accentMat, roofFlagCount);
  for (let f = 0; f < roofFlagCount; f++) {
    const fx = standCenterX + ((f / (roofFlagCount - 1)) - 0.5) * standLen * 0.92;
    dummy.position.set(fx, roofY + 1.95, standZ - roofDepth * 0.42);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    rPoles.setMatrixAt(f, dummy.matrix);

    dummy.position.set(fx + 0.58, roofY + 2.95, standZ - roofDepth * 0.42);
    dummy.updateMatrix();
    rFlags.setMatrixAt(f, dummy.matrix);
  }
  rPoles.instanceMatrix.needsUpdate = true;
  rFlags.instanceMatrix.needsUpdate = true;
  group.add(rPoles, rFlags);

  // 5. Judge's Photo-Finish & Stewards Tower aligned with finish line
  const finishSample = track.sampleCenterline(track.finishArcS);
  const judgeGroup = new THREE.Group();
  judgeGroup.position.set(finishSample.x, 0, standZ - 12.6);
  const jPedestal = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 8.2, 3.0)), concreteMat);
  jPedestal.position.y = 4.1;
  jPedestal.castShadow = true;
  const jCollar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.6, 0.45, 3.4)), accentMat);
  jCollar.position.y = 8.2;
  const jBooth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 2.8, 3.8)), glassMat);
  jBooth.position.y = 9.8;
  const jRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.1, 0.38, 4.5)), roofMat);
  jRoof.position.y = 11.4;
  judgeGroup.add(jPedestal, jCollar, jBooth, jRoof);
  group.add(judgeGroup);

  // 6. Winner's Circle & Saddling Paddock flanking the home apron
  const winnerGroup = new THREE.Group();
  const winX = Math.max(finishSample.x + 12, standCenterX + standLen * 0.45);
  winnerGroup.position.set(winX, 0, standZ - 9.5);
  const ringGround = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(5.6, 5.6, 0.14, 24)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#27592d', roughness: 0.9 }))
  );
  ringGround.position.y = 0.07;
  const ringRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(5.75, 0.18, 8, 28)),
    concreteMat
  );
  ringRim.rotation.x = Math.PI / 2;
  ringRim.position.y = 0.18;

  const goldMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.35, metalness: 0.45 }));
  const silverMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35, metalness: 0.4 }));
  const bronzeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.45, metalness: 0.35 }));
  const pod1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.95, 1.3)), goldMat);
  pod1.position.set(0, 0.48, 0);
  const pod2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.68, 1.3)), silverMat);
  pod2.position.set(-1.5, 0.34, 0.15);
  const pod3 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.5, 1.3)), bronzeMat);
  pod3.position.set(1.5, 0.25, 0.15);
  winnerGroup.add(ringGround, ringRim, pod1, pod2, pod3);
  group.add(winnerGroup);

  // 7. Opposite Arena Stand (for arena_bowl) & Backstretch Thoroughbred Stables (visible in TV angles)
  if (hippo.grandstandStyle === 'arena_bowl') {
    const oppZ = -(standZ + 2);
    const oppBase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(standLen * 1.04, 9.5, 14)),
      concreteMat
    );
    oppBase.position.set(0, 4.75, oppZ);
    oppBase.castShadow = true;
    const oppGlass = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(standLen * 0.96, 3.1, 2.2)),
      glassMat
    );
    oppGlass.position.set(0, 11.2, oppZ - 2.2);
    const oppRoof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(standLen * 1.08, 0.85, 19)),
      roofMat
    );
    oppRoof.position.set(0, 14.2, oppZ + 1.0);
    oppRoof.rotation.x = -0.09;
    group.add(oppBase, oppGlass, oppRoof);
  } else {
    const barnWallMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.82 }));
    const barnRoofMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: hippo.environmentTheme === 'mediterranean' || hippo.environmentTheme === 'coastal' ? '#9a3412' : '#475569',
        roughness: 0.65,
      })
    );
    const barnDoorMat = trackMat(new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.78 }));
    const barnZ = -(track.turnRadius + halfW + 25);

    const barnBodyGeo = trackGeo(new THREE.BoxGeometry(22, 4.4, 9.2));
    const barnRoofGeo = trackGeo(new THREE.ConeGeometry(13.2, 3.0, 4));
    barnRoofGeo.rotateY(Math.PI / 4);
    barnRoofGeo.scale(1.22, 1.0, 0.56);
    const doorGeo = trackGeo(new THREE.BoxGeometry(1.75, 2.75, 0.18));

    const barnSpan = Math.min(130, track.straightLength * 0.74);
    for (let b = 0; b < 4; b++) {
      const bx = ((b / 3) - 0.5) * barnSpan;
      const barn = new THREE.Group();
      barn.position.set(bx, 0, barnZ);

      const walls = new THREE.Mesh(barnBodyGeo, barnWallMat);
      walls.position.y = 2.2;
      walls.castShadow = true;
      walls.receiveShadow = true;
      const bRoof = new THREE.Mesh(barnRoofGeo, barnRoofMat);
      bRoof.position.y = 5.85;
      bRoof.castShadow = true;
      barn.add(walls, bRoof);

      for (let d = -3; d <= 3; d++) {
        const door = new THREE.Mesh(doorGeo, barnDoorMat);
        door.position.set(d * 2.8, 1.45, 4.65);
        barn.add(door);
      }
      group.add(barn);
    }

    // Backstretch Stewards & Camera Gazebo facing the back straight
    const gazebo = new THREE.Group();
    gazebo.position.set(0, 0, -(track.turnRadius + halfW + 13.5));
    const gBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.8, 3.1, 3.2, 8)), concreteMat);
    gBase.position.y = 1.6;
    const gBooth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.5, 2.5, 2.4, 8)), glassMat);
    gBooth.position.y = 4.4;
    const gCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.4, 1.8, 8)), roofMat);
    gCap.position.y = 6.5;
    gazebo.add(gBase, gBooth, gCap);
    group.add(gazebo);
  }

  return group;
}

function buildFloodlightTowers(
  hippo: HippodromeConfig,
  track: TrackGeometryEngine,
  isNight: boolean,
  scene: THREE.Scene,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
) {
  const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.7, roughness: 0.35 }));
  const lampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: isNight ? '#fef3c7' : '#334155',
      emissiveIntensity: isNight ? 3.5 : 0.1,
    })
  );

  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.75, 26, 8));
  const headGeo = trackGeo(new THREE.BoxGeometry(6, 2.2, 0.6));

  for (let i = 0; i < 8; i++) {
    const s = ((i + 0.5) / 8) * track.lapLength;
    const c = track.sampleCenterline(s);
    const dist = hippo.trackWidth * 0.5 + 14;
    const tx = c.x + c.normalX * dist;
    const tz = c.z + c.normalZ * dist;

    const tower = new THREE.Group();
    tower.position.set(tx, 0, tz);
    tower.rotation.y = -c.headingRad;

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 13;
    const head = new THREE.Mesh(headGeo, lampMat);
    head.position.set(0, 26, -0.5);
    head.rotation.x = 0.45;
    tower.add(pole, head);
    scene.add(tower);
  }
}

function buildCrowdInstanced(
  hippo: HippodromeConfig,
  track: TrackGeometryEngine,
  scene: THREE.Scene,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
) {
  const count = Math.floor(620 * hippo.crowdBaseDensity);
  const specGeo = trackGeo(new THREE.CapsuleGeometry(0.21, 0.52, 4, 6));
  const specMat = trackMat(new THREE.MeshStandardMaterial({ roughness: 0.78 }));
  const inst = new THREE.InstancedMesh(specGeo, specMat, count);

  const standLen = Math.min(176, track.straightLength * 0.74);
  const standCenterX = track.straightLength * 0.1;
  const standZ = track.turnRadius + hippo.trackWidth * 0.5 + 17;

  const dummy = new THREE.Object3D();
  const palette = ['#ef4444', '#f59e0b', '#3b82f6', '#f8fafc', '#10b981', '#e11d48', '#cbd5e1', '#eab308'];
  const c = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const row = i % 14;
    const x = standCenterX + (Math.random() - 0.5) * standLen;
    const y = 1.48 + row * 0.72;
    const z = standZ - 6.7 + row * 1.12 + (Math.random() - 0.5) * 0.25;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, (Math.random() - 0.5) * 0.4, 0);
    dummy.scale.setScalar(0.86 + Math.random() * 0.24);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    c.set(palette[i % palette.length]);
    inst.setColorAt(i, c);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  scene.add(inst);
}

function buildEnvironmentProps(
  hippo: HippodromeConfig,
  track: TrackGeometryEngine,
  isNight: boolean,
  scene: THREE.Scene,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T
) {
  const halfW = hippo.trackWidth * 0.5;
  // Elliptical outer boundary well outside the racing oval so NO distant ridge or skyline tower EVER clips into the track!
  const trackOuterRx = track.straightLength * 0.5 + track.turnRadius + halfW;
  const trackOuterRz = track.turnRadius + halfW;
  const standLen = Math.min(184, track.straightLength * 0.78);
  const standCenterX = track.straightLength * 0.1;
  const standZ = track.turnRadius + halfW + 17;

  // 1. Distant Skyline (metropolis / arena) OR Layered Rolling Mountain Ridges + Coastal Bay
  if (hippo.environmentTheme === 'metropolis' || hippo.environmentTheme === 'arena') {
    const winTex = trackTex(createSkylineWindowTexture(isNight));
    const towerMatA = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#94a3b8',
        map: winTex,
        emissive: isNight ? '#fde68a' : '#000000',
        emissiveMap: winTex,
        emissiveIntensity: isNight ? 0.55 : 0.0,
        roughness: 0.34,
        metalness: 0.42,
      })
    );
    const towerMatB = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#64748b',
        map: winTex,
        emissive: isNight ? '#bae6fd' : '#000000',
        emissiveMap: winTex,
        emissiveIntensity: isNight ? 0.42 : 0.0,
        roughness: 0.42,
        metalness: 0.35,
      })
    );
    const crownMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.6 })
    );

    const towerCount = 34;
    for (let i = 0; i < towerCount; i++) {
      const ang = (i / towerCount) * Math.PI * 2;
      const w = 18 + (i % 4) * 6;
      const d = 16 + ((i + 1) % 3) * 6;
      const h = 34 + ((i * 19) % 58);
      const margin = 215 + (i % 4) * 38;
      const rx = trackOuterRx + margin;
      const rz = trackOuterRz + margin;

      const bGroup = new THREE.Group();
      bGroup.position.set(Math.cos(ang) * rx, 0, Math.sin(ang) * rz);
      bGroup.rotation.y = -ang;

      const mat = i % 2 === 0 ? towerMatA : towerMatB;
      const shaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
      shaft.position.y = h * 0.5;
      const crown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.68, h * 0.22, d * 0.68)), crownMat);
      crown.position.y = h + h * 0.11;
      bGroup.add(shaft, crown);

      if (i % 3 === 0) {
        const spire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.55, 14, 6)), crownMat);
        spire.position.y = h * 1.22 + 7;
        bGroup.add(spire);
      }
      scene.add(bGroup);
    }
  } else {
    // Layered organic mountain ridges (low wide domes, zero pointy cones)
    const ridgeNearMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: hippo.environmentTheme === 'steppe' ? '#5e6a47' : '#3d5836',
        roughness: 0.94,
        envMapIntensity: 0.18,
      })
    );
    const ridgeFarMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: hippo.environmentTheme === 'highland' ? '#5c6b7a' : '#4a615e',
        roughness: 0.96,
        envMapIntensity: 0.14,
      })
    );

    const ridgeGeo = trackGeo(new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52));
    for (let layer = 0; layer < 2; layer++) {
      const count = layer === 0 ? 22 : 26;
      const mat = layer === 0 ? ridgeNearMat : ridgeFarMat;
      const inst = new THREE.InstancedMesh(ridgeGeo, mat, count);
      const rDummy = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        const ang = ((i + layer * 0.45) / count) * Math.PI * 2;
        const margin = layer === 0 ? 210 + (i % 3) * 28 : 310 + (i % 3) * 42;
        const rx = trackOuterRx + margin;
        const rz = trackOuterRz + margin;
        const spanW = layer === 0 ? 78 + (i % 4) * 18 : 112 + (i % 4) * 24;
        const height = layer === 0 ? 22 + ((i * 7) % 18) : 42 + ((i * 11) % 34);
        rDummy.position.set(Math.cos(ang) * rx, -2, Math.sin(ang) * rz);
        rDummy.rotation.set(0, -ang + Math.PI * 0.5, 0);
        rDummy.scale.set(spanW, height, spanW * 0.62);
        rDummy.updateMatrix();
        inst.setMatrixAt(i, rDummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      scene.add(inst);
    }

    if (hippo.environmentTheme === 'coastal') {
      const seaMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: isNight ? '#08253a' : '#0f5c7a',
          roughness: 0.16,
          metalness: 0.22,
          clearcoat: 0.9,
          envMapIntensity: 1.1,
        })
      );
      const sea = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1800, 420)), seaMat);
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, 0.02, -(trackOuterRz + 320));
      scene.add(sea);
    }
  }

  // 2. Manicured Boxwood Hedges framing backstretch & outer perimeter
  const hedgeCount = 64;
  const hedgeGeo = trackGeo(new THREE.BoxGeometry(7.2, 1.35, 1.45));
  hedgeGeo.translate(0, 0.675, 0);
  const hedgeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#215429', roughness: 0.9, envMapIntensity: 0.22 })
  );
  const hedges = new THREE.InstancedMesh(hedgeGeo, hedgeMat, hedgeCount);
  const hDummy = new THREE.Object3D();
  for (let i = 0; i < hedgeCount; i++) {
    const s = ((i + 0.5) / hedgeCount) * track.lapLength;
    const c = track.sampleCenterline(s);
    const offset =
      Math.abs(c.x - standCenterX) < standLen * 0.56 && c.z > track.turnRadius + halfW
        ? halfW + 40
        : halfW + 17.5;
    hDummy.position.set(c.x + c.normalX * offset, 0, c.z + c.normalZ * offset);
    hDummy.rotation.set(0, -c.headingRad, 0);
    hDummy.scale.set(1, 0.85 + (i % 3) * 0.15, 1);
    hDummy.updateMatrix();
    hedges.setMatrixAt(i, hDummy.matrix);
  }
  hedges.instanceMatrix.needsUpdate = true;
  hedges.computeBoundingSphere();
  scene.add(hedges);

  // 3. Composite Multi-Part Trees (Trunk + 3 Layered Foliage Tiers/Puffs/Fronds)
  const treeCount = 210;
  const trunkGeo = trackGeo(
    new THREE.CylinderGeometry(
      hippo.foliageType === 'palm' ? 0.19 : 0.22,
      hippo.foliageType === 'palm' ? 0.34 : 0.42,
      hippo.foliageType === 'palm' ? 6.2 : 3.4,
      8
    )
  );
  trunkGeo.translate(0, hippo.foliageType === 'palm' ? 3.1 : 1.7, 0);
  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: hippo.foliageType === 'palm' ? '#6d533d' : '#4a3222',
      roughness: 0.92,
    })
  );

  let tier1Geo: THREE.BufferGeometry;
  let tier2Geo: THREE.BufferGeometry;
  let tier3Geo: THREE.BufferGeometry;
  let baseFoliageColor = '#2b6133';

  if (hippo.foliageType === 'cypress') {
    baseFoliageColor = '#1d4a27';
    tier1Geo = trackGeo(new THREE.ConeGeometry(1.15, 3.8, 9));
    tier1Geo.translate(0, 3.5, 0);
    tier2Geo = trackGeo(new THREE.ConeGeometry(0.95, 3.8, 9));
    tier2Geo.translate(0, 5.4, 0);
    tier3Geo = trackGeo(new THREE.ConeGeometry(0.68, 3.4, 9));
    tier3Geo.translate(0, 7.3, 0);
  } else if (hippo.foliageType === 'pine') {
    baseFoliageColor = '#1f522d';
    tier1Geo = trackGeo(new THREE.ConeGeometry(2.55, 3.1, 9));
    tier1Geo.translate(0, 3.4, 0);
    tier2Geo = trackGeo(new THREE.ConeGeometry(2.0, 2.9, 9));
    tier2Geo.translate(0, 5.0, 0);
    tier3Geo = trackGeo(new THREE.ConeGeometry(1.35, 2.5, 9));
    tier3Geo.translate(0, 6.6, 0);
  } else if (hippo.foliageType === 'palm') {
    baseFoliageColor = '#2f6e33';
    const mkFrond = (rotY: number) => {
      const g = new THREE.BoxGeometry(3.8, 0.14, 0.72);
      g.rotateZ(-0.22);
      g.rotateY(rotY);
      g.translate(0, 6.2, 0);
      return trackGeo(g);
    };
    tier1Geo = mkFrond(0);
    tier2Geo = mkFrond(Math.PI / 3);
    tier3Geo = mkFrond((Math.PI * 2) / 3);
  } else {
    baseFoliageColor = '#2e6835';
    tier1Geo = trackGeo(new THREE.IcosahedronGeometry(2.05, 1));
    tier1Geo.scale(1.12, 0.88, 1.04);
    tier1Geo.translate(-0.45, 4.4, 0.28);
    tier2Geo = trackGeo(new THREE.IcosahedronGeometry(1.85, 1));
    tier2Geo.scale(1.05, 0.92, 1.08);
    tier2Geo.translate(0.55, 4.8, -0.32);
    tier3Geo = trackGeo(new THREE.IcosahedronGeometry(1.65, 1));
    tier3Geo.scale(1.0, 0.95, 1.0);
    tier3Geo.translate(0.05, 6.0, 0.05);
  }

  const foliageMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: baseFoliageColor,
      roughness: 0.86,
      envMapIntensity: 0.24,
    })
  );

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crown1 = new THREE.InstancedMesh(tier1Geo, foliageMat, treeCount);
  const crown2 = new THREE.InstancedMesh(tier2Geo, foliageMat, treeCount);
  const crown3 = new THREE.InstancedMesh(tier3Geo, foliageMat, treeCount);
  trunks.castShadow = true;
  crown1.castShadow = true;
  crown2.castShadow = true;
  crown3.castShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const safeInfieldZ = Math.max(8, track.turnRadius - halfW - 18);

  for (let i = 0; i < treeCount; i++) {
    let x = 0;
    let z = 0;
    if (i < 160) {
      const s = ((i + 0.3) / 160) * track.lapLength;
      const c = track.sampleCenterline(s);
      let offset = halfW + 30 + (i % 6) * 14;
      x = c.x + c.normalX * offset;
      z = c.z + c.normalZ * offset;
      // Keep grandstand & backstretch stable corridor clear of trees
      if (Math.abs(x - standCenterX) < standLen * 0.58 && z > track.turnRadius + halfW) {
        offset = halfW + 48 + (i % 4) * 10;
        x = c.x + c.normalX * offset;
        z = Math.max(z, standZ + 23 + (i % 3) * 8);
      } else if (Math.abs(x) < standLen * 0.48 && z < -(track.turnRadius + halfW)) {
        offset = halfW + 40 + (i % 4) * 10;
        x = c.x + c.normalX * offset;
        z = Math.min(z, -(track.turnRadius + halfW + 36 + (i % 3) * 8));
      }
    } else {
      x = ((i - 160) / 50 - 0.5) * track.straightLength * 0.78;
      z = (((i % 7) - 3) / 3) * Math.min(46, safeInfieldZ);
      const pondRadiusZ = Math.min(13.5, Math.max(0, track.turnRadius - halfW - 10) * 0.56) + 5.0;
      if (Math.hypot(x / (pondRadiusZ * 1.95), z / pondRadiusZ) < 1.05) {
        const signZ = z >= 0 ? 1 : -1;
        z = signZ * Math.min(safeInfieldZ, pondRadiusZ + 4.5);
      }
    }

    const scale = 0.85 + ((i * 7) % 11) * 0.045;
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, (i * 1.7) % (Math.PI * 2), 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    crown1.setMatrixAt(i, dummy.matrix);
    crown2.setMatrixAt(i, dummy.matrix);
    crown3.setMatrixAt(i, dummy.matrix);

    tint.setHSL(0.28 + (i % 6) * 0.014, 0.42 + (i % 3) * 0.06, 0.34 + (i % 4) * 0.045);
    crown1.setColorAt(i, tint);
    tint.offsetHSL(0.008, 0, 0.04);
    crown2.setColorAt(i, tint);
    tint.offsetHSL(0.006, 0, 0.04);
    crown3.setColorAt(i, tint);
  }

  trunks.instanceMatrix.needsUpdate = true;
  crown1.instanceMatrix.needsUpdate = true;
  crown2.instanceMatrix.needsUpdate = true;
  crown3.instanceMatrix.needsUpdate = true;
  if (crown1.instanceColor) crown1.instanceColor.needsUpdate = true;
  if (crown2.instanceColor) crown2.instanceColor.needsUpdate = true;
  if (crown3.instanceColor) crown3.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crown1.computeBoundingSphere();
  crown2.computeBoundingSphere();
  crown3.computeBoundingSphere();
  scene.add(trunks, crown1, crown2, crown3);
}

const hippodromeMenuIconCache = new Map<string, string>();

/**
 * Builds a characteristic miniature 3D diorama of a hippodrome (track proportions, surface,
 * signature grandstand style, environment skyline/mountains/coast, foliage, and finish arch)
 * for menu cards and hippodrome selection previews.
 */
export function buildHippodromeMenuVisualGroup(
  hippo: HippodromeConfig,
  preferredSurface: SurfaceType = 'turf'
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const accentHex = hippo.adBoardColors?.[1] ?? '#f59e0b';
  const primaryHex = hippo.adBoardColors?.[0] ?? '#0f172a';
  const isArena = hippo.environmentTheme === 'arena';

  // Characteristic oval proportions scaled into a compact ~4.2m tabletop miniature
  const straightHalf = THREE.MathUtils.clamp(0.45 + hippo.straightRatio * 1.45, 0.72, 1.38);
  const turnR = THREE.MathUtils.clamp(0.68 + (hippo.turnRadius - 70) * 0.008, 0.74, 1.15);
  const trackW = THREE.MathUtils.clamp(0.24 + (hippo.trackWidth - 18) * 0.012, 0.26, 0.38);

  // Base pedestal plinth
  const baseW = (straightHalf + turnR + trackW) * 2.24;
  const baseD = (turnR + trackW) * 2.38;
  const baseMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(baseW, 0.24, baseD)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: isArena ? '#111827' : '#1e293b',
        roughness: 0.78,
        metalness: 0.14,
      })
    )
  );
  baseMesh.position.y = -0.14;
  group.add(baseMesh);

  // Turf / Ground top deck tinted by hippodrome biome
  const meadowMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(baseW - 0.12, 0.05, baseD - 0.12)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: hippo.groundTint,
        roughness: 0.9,
        metalness: 0.02,
      })
    )
  );
  meadowMesh.position.y = -0.01;
  group.add(meadowMesh);

  // Coastal water strip for seaside tracks (Şirinyer, Antalya)
  if (hippo.environmentTheme === 'coastal') {
    const seaStrip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(baseW - 0.14, 0.032, 0.56)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: '#0284c7',
          roughness: 0.2,
          metalness: 0.18,
        })
      )
    );
    seaStrip.position.set(0, 0.006, -baseD * 0.42);
    group.add(seaStrip);
  }

  // Oval track ribbon + inner/outer white rails built from sampled centerline
  const samples = 64;
  const sampleOval = (t: number, rOffset: number) => {
    const angle = t * Math.PI * 2;
    const perimStraight = straightHalf * 4;
    const perimArcs = Math.PI * 2 * (turnR + rOffset);
    const total = perimStraight + perimArcs;
    const d = ((t % 1) + 1) % 1 * total;
    const r = turnR + rOffset;
    const arcLen = Math.PI * r;

    if (d < straightHalf * 2) {
      return new THREE.Vector3(-straightHalf + d, 0, r);
    } else if (d < straightHalf * 2 + arcLen) {
      const a = (d - straightHalf * 2) / r;
      return new THREE.Vector3(straightHalf + Math.sin(a) * r, 0, Math.cos(a) * r);
    } else if (d < straightHalf * 4 + arcLen) {
      const sd = d - (straightHalf * 2 + arcLen);
      return new THREE.Vector3(straightHalf - sd, 0, -r);
    } else {
      const a = (d - (straightHalf * 4 + arcLen)) / r;
      return new THREE.Vector3(-straightHalf - Math.sin(a) * r, 0, -Math.cos(a) * r);
    }
    void angle;
  };

  const trackPositions: number[] = [];
  const trackIndices: number[] = [];
  const railOuterPts: THREE.Vector3[] = [];
  const railInnerPts: THREE.Vector3[] = [];

  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const pIn = sampleOval(t, -trackW * 0.5);
    const pOut = sampleOval(t, trackW * 0.5);
    trackPositions.push(pIn.x, 0.025, pIn.z, pOut.x, 0.025, pOut.z);
    if (i < samples) {
      const idx = i * 2;
      trackIndices.push(idx, idx + 1, idx + 2, idx + 1, idx + 3, idx + 2);
    }
    if (i < samples) {
      railInnerPts.push(sampleOval(t, -trackW * 0.54).setY(0.06));
      railOuterPts.push(sampleOval(t, trackW * 0.54).setY(0.06));
    }
  }

  const trackGeoBuf = trackGeo(new THREE.BufferGeometry());
  trackGeoBuf.setAttribute('position', new THREE.Float32BufferAttribute(trackPositions, 3));
  trackGeoBuf.setIndex(trackIndices);
  trackGeoBuf.computeVertexNormals();

  const surfaceColor =
    preferredSurface === 'dirt'
      ? '#b87d4b'
      : preferredSurface === 'synthetic'
        ? '#334155'
        : '#2e8b44';
  const trackSurfaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: surfaceColor,
      roughness: preferredSurface === 'synthetic' ? 0.65 : 0.84,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  group.add(new THREE.Mesh(trackGeoBuf, trackSurfaceMat));

  // Inner & outer crisp white rails
  const railMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.1 })
  );
  for (const pts of [railInnerPts, railOuterPts]) {
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const tube = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(curve, 64, 0.016, 6, true)),
      railMat
    );
    group.add(tube);
  }

  // Finish line gate / gantry on front straight (Z = +turnR)
  const finishX = straightHalf * 0.34;
  const finishZ = turnR;
  const archGroup = new THREE.Group();
  archGroup.position.set(finishX, 0.02, finishZ);
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.34, 8));
  const archMat = trackMat(
    new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.3, metalness: 0.65 })
  );
  for (const zOff of [-trackW * 0.56, trackW * 0.56]) {
    const post = new THREE.Mesh(postGeo, archMat);
    post.position.set(0, 0.17, zOff);
    archGroup.add(post);
  }
  const crossBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 0.07, trackW * 1.24)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: primaryHex,
        emissive: accentHex,
        emissiveIntensity: 0.22,
        roughness: 0.38,
      })
    )
  );
  crossBar.position.set(0, 0.34, 0);
  archGroup.add(crossBar);
  group.add(archGroup);

  // Characteristic grandstand architecture by hippodrome style
  const standZ = turnR + trackW * 0.96;
  const standGroup = new THREE.Group();
  standGroup.position.set(0, 0.02, standZ);
  const standBaseMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.52, metalness: 0.12 })
  );
  const standRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color:
        hippo.grandstandStyle === 'mountain_lodge'
          ? '#7c2d12'
          : hippo.grandstandStyle === 'coastal_arch'
            ? '#0369a1'
            : hippo.grandstandStyle === 'arena_bowl'
              ? '#0f172a'
              : primaryHex,
      roughness: 0.42,
      metalness: 0.32,
    })
  );
  const standAccentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.35, metalness: 0.55 })
  );

  const standLen = straightHalf * 1.45;
  const tiers = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(standLen, 0.22, 0.32)),
    standBaseMat
  );
  tiers.position.y = 0.11;
  standGroup.add(tiers);

  if (hippo.grandstandStyle === 'imperial_double') {
    const upperDeck = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(standLen * 0.9, 0.18, 0.24)),
      standBaseMat
    );
    upperDeck.position.set(0, 0.3, 0.05);
    const roof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(standLen * 1.04, 0.05, 0.42)),
      standRoofMat
    );
    roof.position.set(0, 0.45, -0.02);
    roof.rotation.x = 0.12;
    const crownTrim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(standLen * 1.05, 0.03, 0.05)),
      standAccentMat
    );
    crownTrim.position.set(0, 0.44, -0.22);
    standGroup.add(upperDeck, roof, crownTrim);
  } else if (hippo.grandstandStyle === 'coastal_arch') {
    for (let i = -2; i <= 2; i++) {
      const dome = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.14, 0.15, 0.22, 10, 1, false, 0, Math.PI)),
        standRoofMat
      );
      dome.rotation.z = Math.PI * 0.5;
      dome.rotation.y = Math.PI * 0.5;
      dome.position.set(i * (standLen * 0.2), 0.27, 0);
      standGroup.add(dome);
    }
  } else if (hippo.grandstandStyle === 'mountain_lodge') {
    const gable = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.32, standLen * 1.04, 4)),
      standRoofMat
    );
    gable.rotation.z = Math.PI * 0.5;
    gable.rotation.x = Math.PI * 0.25;
    gable.position.set(0, 0.32, 0);
    standGroup.add(gable);
  } else if (hippo.grandstandStyle === 'modern_cantilever') {
    const glass = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(standLen * 0.92, 0.16, 0.18)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          roughness: 0.15,
          metalness: 0.5,
        })
      )
    );
    glass.position.set(0, 0.26, 0);
    const wing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(standLen * 1.08, 0.04, 0.46)),
      standAccentMat
    );
    wing.position.set(0, 0.4, -0.06);
    wing.rotation.x = -0.14;
    standGroup.add(glass, wing);
  } else if (hippo.grandstandStyle === 'arena_bowl') {
    const roof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(standLen * 1.05, 0.06, 0.44)),
      standRoofMat
    );
    roof.position.set(0, 0.38, 0);
    standGroup.add(roof);
    const backStand = tiers.clone();
    backStand.position.set(0, 0.11, -standZ * 2);
    standGroup.add(backStand);
  } else {
    // classic_column
    for (let i = -3; i <= 3; i++) {
      const col = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.022, 0.025, 0.24, 8)),
        standBaseMat
      );
      col.position.set(i * (standLen * 0.14), 0.28, -0.11);
      standGroup.add(col);
    }
    const roof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(standLen * 1.04, 0.05, 0.38)),
      standRoofMat
    );
    roof.position.set(0, 0.4, 0);
    standGroup.add(roof);
  }
  group.add(standGroup);

  // Characteristic surrounding backdrop & trees
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.9 }));
  const leafColor =
    hippo.foliageType === 'cypress'
      ? '#1b4332'
      : hippo.foliageType === 'palm'
        ? '#16a34a'
        : hippo.foliageType === 'pine'
          ? '#14532d'
          : '#3f7d20';
  const leafMat = trackMat(new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.85 }));

  const treeSpots: [number, number][] = [
    [-straightHalf * 0.65, -turnR - trackW * 0.9],
    [-straightHalf * 0.18, -turnR - trackW * 0.95],
    [straightHalf * 0.42, -turnR - trackW * 0.9],
    [-straightHalf * 0.45, 0.12],
    [straightHalf * 0.32, -0.12],
  ];
  for (const [tx, tz] of treeSpots) {
    const trunk = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.015, 0.022, 0.14, 6)),
      trunkMat
    );
    trunk.position.set(tx, 0.07, tz);
    group.add(trunk);

    const crown =
      hippo.foliageType === 'palm'
        ? new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.085, 0)), leafMat)
        : new THREE.Mesh(
            trackGeo(
              new THREE.ConeGeometry(
                hippo.foliageType === 'cypress' ? 0.052 : 0.085,
                hippo.foliageType === 'cypress' ? 0.26 : 0.2,
                7
              )
            ),
            leafMat
          );
    crown.position.set(tx, hippo.foliageType === 'palm' ? 0.16 : 0.19, tz);
    group.add(crown);
  }

  // Regional skyline / highland mountain accents
  if (hippo.environmentTheme === 'metropolis') {
    const cityMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.65, metalness: 0.25 })
    );
    for (let i = 0; i < 5; i++) {
      const h = 0.28 + (i % 3) * 0.16;
      const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, h, 0.16)), cityMat);
      tower.position.set(-1.1 + i * 0.54, h * 0.5, -baseD * 0.42);
      group.add(tower);
    }
  } else if (hippo.environmentTheme === 'highland') {
    const peakMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.88 })
    );
    for (let i = 0; i < 4; i++) {
      const h = 0.34 + (i % 2) * 0.18;
      const peak = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.28, h, 5)), peakMat);
      peak.position.set(-1.0 + i * 0.66, h * 0.5, -baseD * 0.41);
      group.add(peak);
    }
  } else if (isArena) {
    const lightPoleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fef08a',
        emissive: '#fbbf24',
        emissiveIntensity: 0.9,
      })
    );
    for (const [lx, lz] of [
      [-baseW * 0.42, -baseD * 0.4],
      [baseW * 0.42, -baseD * 0.4],
      [-baseW * 0.42, baseD * 0.4],
      [baseW * 0.42, baseD * 0.4],
    ]) {
      const pole = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.016, 0.02, 0.56, 6)),
        standBaseMat
      );
      pole.position.set(lx, 0.28, lz);
      const head = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.06, 0.04)), lightPoleMat);
      head.position.set(lx, 0.57, lz);
      head.lookAt(0, 0, 0);
      group.add(pole, head);
    }
  }

  return {
    group,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

/**
 * Generates and caches a crisp isometric 2.5D miniature hippodrome thumbnail/icon (PNG data URL)
 * without allocating extra WebGL contexts or blocking React renders.
 */
export function renderHippodromeMenuIcon(
  hippo: HippodromeConfig,
  options?: { surface?: SurfaceType; width?: number; height?: number }
): string {
  const surface = options?.surface ?? 'turf';
  const width = options?.width ?? 192;
  const height = options?.height ?? 128;
  const cacheKey = `${hippo.id}_${surface}_${width}x${height}`;
  const cached = hippodromeMenuIconCache.get(cacheKey);
  if (cached) return cached;

  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const accent = hippo.adBoardColors?.[1] ?? '#f59e0b';
  const primary = hippo.adBoardColors?.[0] ?? '#0f172a';
  const isArena = hippo.environmentTheme === 'arena';

  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  if (isArena) {
    bgGrad.addColorStop(0, '#050914');
    bgGrad.addColorStop(0.55, '#0f172a');
    bgGrad.addColorStop(1, '#090d16');
  } else {
    bgGrad.addColorStop(0, '#0b1628');
    bgGrad.addColorStop(0.45, hippo.horizonColor || '#1e293b');
    bgGrad.addColorStop(1, '#09111d');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Environment backdrop (highland peaks, metropolis skyline, coastal water, or floodlights)
  if (hippo.environmentTheme === 'highland') {
    ctx.fillStyle = '#334155';
    for (let i = 0; i < 4; i++) {
      const px = width * (0.14 + i * 0.24);
      const ph = height * (0.22 + (i % 2) * 0.09);
      ctx.beginPath();
      ctx.moveTo(px - width * 0.14, height * 0.44);
      ctx.lineTo(px, height * 0.44 - ph);
      ctx.lineTo(px + width * 0.14, height * 0.44);
      ctx.closePath();
      ctx.fill();
    }
  } else if (hippo.environmentTheme === 'metropolis') {
    ctx.fillStyle = '#334155';
    for (let i = 0; i < 6; i++) {
      const bx = width * (0.12 + i * 0.14);
      const bh = height * (0.12 + (i % 3) * 0.07);
      ctx.fillRect(bx, height * 0.42 - bh, width * 0.07, bh);
    }
  } else if (hippo.environmentTheme === 'coastal') {
    const seaGrad = ctx.createLinearGradient(0, height * 0.24, 0, height * 0.46);
    seaGrad.addColorStop(0, '#0369a1');
    seaGrad.addColorStop(1, '#0284c7');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, height * 0.26, width, height * 0.18);
  }

  // Isometric plinth & ground deck
  const cx = width * 0.5;
  const cy = height * 0.58;
  const straightHalf = THREE.MathUtils.clamp(0.16 + hippo.straightRatio * 0.14, 0.16, 0.28) * width;
  const rxOuter = straightHalf + width * 0.17;
  const ryOuter = height * 0.24;

  // Plinth base
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(cx, cy + height * 0.06, rxOuter * 1.16, ryOuter * 1.18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Turf / biome ground deck
  ctx.fillStyle = hippo.groundTint || '#245c34';
  ctx.beginPath();
  ctx.ellipse(cx, cy + height * 0.015, rxOuter * 1.12, ryOuter * 1.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Track oval surface
  const trackColor =
    surface === 'dirt' ? '#b87d4b' : surface === 'synthetic' ? '#475569' : '#2e8b44';
  const trackHighlight =
    surface === 'dirt' ? '#d49a68' : surface === 'synthetic' ? '#64748b' : '#3ea357';
  const trackW = Math.max(8, width * 0.075);

  ctx.strokeStyle = trackColor;
  ctx.lineWidth = trackW;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rxOuter * 0.86, ryOuter * 0.80, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = trackHighlight;
  ctx.lineWidth = trackW * 0.35;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rxOuter * 0.86, ryOuter * 0.80, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp inner & outer rails
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rxOuter * 0.86 + trackW * 0.52, ryOuter * 0.80 + trackW * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rxOuter * 0.86 - trackW * 0.52, ryOuter * 0.80 - trackW * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Finish gantry on front stretch
  const gx = cx + straightHalf * 0.45;
  const gy = cy + ryOuter * 0.80;
  ctx.fillStyle = accent;
  ctx.fillRect(gx - 2, gy - height * 0.13, 3, height * 0.14);
  ctx.fillStyle = primary;
  ctx.fillRect(gx - 7, gy - height * 0.15, 13, 4);

  // Characteristic grandstand silhouette
  const standW = straightHalf * 1.45;
  const standY = cy + ryOuter * 1.05;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(cx - standW * 0.5, standY - height * 0.09, standW, height * 0.08);
  ctx.fillStyle =
    hippo.grandstandStyle === 'mountain_lodge'
      ? '#7c2d12'
      : hippo.grandstandStyle === 'coastal_arch'
        ? '#0369a1'
        : primary;
  ctx.fillRect(cx - standW * 0.54, standY - height * 0.13, standW * 1.08, height * 0.045);
  ctx.fillStyle = accent;
  ctx.fillRect(cx - standW * 0.54, standY - height * 0.13, standW * 1.08, 2);

  if (isArena) {
    ctx.fillStyle = '#fef08a';
    for (const [lx, ly] of [
      [cx - rxOuter, cy - ryOuter * 0.8],
      [cx + rxOuter, cy - ryOuter * 0.8],
      [cx - rxOuter, cy + ryOuter * 0.8],
      [cx + rxOuter, cy + ryOuter * 0.8],
    ]) {
      ctx.beginPath();
      ctx.arc(lx, ly - 8, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  hippodromeMenuIconCache.set(cacheKey, dataUrl);
  return dataUrl;
}


