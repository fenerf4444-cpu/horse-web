import * as THREE from 'three';
import skyDayUrl from '../../assets/race/sky_day.jpg?url';
import skyDuskUrl from '../../assets/race/sky_dusk.jpg?url';
import skyNightUrl from '../../assets/race/sky_night.jpg?url';
import skyOvercastUrl from '../../assets/race/sky_overcast.jpg?url';
import skySunsetUrl from '../../assets/race/sky_sunset.jpg?url';
import { WeatherType } from '../../types/game';

export interface Atmosphere {
  skyUrl: string;
  /** Horizontal position of the sun inside the panorama (0..1). */
  skySunU: number;
  skyGain: THREE.ColorRepresentation;
  sunAzimuth: number;
  sunElevation: number;
  sunColor: THREE.ColorRepresentation;
  sunIntensity: number;
  envIntensity: number;
  bounce: THREE.ColorRepresentation;
  fogColor: THREE.ColorRepresentation;
  fogDensity: number;
  exposure: number;
  /** Tint applied to pre-lit sprites (trees, crowd). */
  spriteLight: THREE.ColorRepresentation;
  shadowStrength: number;
  wetness: number;
  rain: number;
  wind: number;
  night: boolean;
}

const deg = THREE.MathUtils.degToRad;

/**
 * The sun always stands on the infield side (-Z), so the stands and the camera side of the field are lit
 * and shadows stretch across the track.
 */
const CLEAR: Atmosphere = {
  skyUrl: skyDayUrl,
  skySunU: 0.595,
  skyGain: '#ffffff',
  sunAzimuth: deg(-112),
  sunElevation: deg(33),
  sunColor: '#ffe6bf',
  sunIntensity: 4.1,
  envIntensity: 0.62,
  bounce: '#8f8a74',
  fogColor: '#b9c8da',
  fogDensity: 0.00115,
  exposure: 1.0,
  spriteLight: '#fff3df',
  shadowStrength: 0.92,
  wetness: 0,
  rain: 0,
  wind: 1,
  night: false,
};

export function getAtmosphere(weather: WeatherType): Atmosphere {
  switch (weather) {
    case 'sunset':
      return {
        ...CLEAR,
        skyUrl: skySunsetUrl,
        skySunU: 0.601,
        skyGain: '#ffe9d2',
        sunAzimuth: deg(-62),
        sunElevation: deg(15),
        sunColor: '#ffc081',
        sunIntensity: 4.3,
        envIntensity: 0.6,
        bounce: '#8a6c4c',
        fogColor: '#d9b795',
        fogDensity: 0.0017,
        spriteLight: '#ffdcb6',
      };
    case 'night':
      return {
        ...CLEAR,
        skyUrl: skyNightUrl,
        skySunU: 0.62,
        sunAzimuth: deg(-100),
        sunElevation: deg(58),
        sunColor: '#e8f0ff',
        sunIntensity: 2.9,
        envIntensity: 0.55,
        bounce: '#20262c',
        fogColor: '#141c30',
        fogDensity: 0.0021,
        exposure: 1.12,
        spriteLight: '#6f7f9f',
        shadowStrength: 0.75,
        night: true,
      };
    case 'heavy_rain':
      return {
        ...CLEAR,
        skyUrl: skyOvercastUrl,
        skySunU: 0.58,
        skyGain: '#8b929c',
        sunElevation: deg(60),
        sunColor: '#dfe8f2',
        sunIntensity: 1.5,
        envIntensity: 1.35,
        bounce: '#6a6c62',
        fogColor: '#7c8591',
        fogDensity: 0.0042,
        exposure: 1.18,
        spriteLight: '#a9b3bd',
        shadowStrength: 0.4,
        wetness: 1,
        rain: 1,
        wind: 1.9,
      };
    case 'light_rain':
      return {
        ...CLEAR,
        skyUrl: skyOvercastUrl,
        skySunU: 0.58,
        skyGain: '#b4bac2',
        sunElevation: deg(52),
        sunColor: '#eef2f6',
        sunIntensity: 1.5,
        envIntensity: 0.95,
        fogColor: '#98a0ab',
        fogDensity: 0.0026,
        spriteLight: '#c3cad2',
        shadowStrength: 0.5,
        wetness: 0.7,
        rain: 0.45,
        wind: 1.3,
      };
    case 'foggy':
      return {
        ...CLEAR,
        skyUrl: skyOvercastUrl,
        skySunU: 0.58,
        skyGain: '#dfe3e6',
        sunElevation: deg(38),
        sunColor: '#fff2df',
        sunIntensity: 1.7,
        envIntensity: 1.0,
        fogColor: '#c4cbd1',
        fogDensity: 0.0078,
        spriteLight: '#dfe2e2',
        shadowStrength: 0.5,
      };
    case 'overcast':
      return {
        ...CLEAR,
        skyUrl: skyOvercastUrl,
        skySunU: 0.58,
        sunElevation: deg(46),
        sunColor: '#fff6ea',
        sunIntensity: 2.0,
        envIntensity: 0.95,
        fogColor: '#aab2bd',
        fogDensity: 0.0019,
        spriteLight: '#dcdfe0',
        shadowStrength: 0.6,
      };
    case 'windy':
      return {
        ...CLEAR,
        skyUrl: skyDuskUrl,
        skySunU: 0.6,
        sunElevation: deg(24),
        sunColor: '#ffd9a0',
        sunIntensity: 4.3,
        fogColor: '#cfc9bd',
        fogDensity: 0.0015,
        spriteLight: '#ffeccd',
        wind: 2,
      };
    case 'partly_cloudy':
      return { ...CLEAR, sunElevation: deg(38), sunIntensity: 3.7 };
    case 'sunny':
    default:
      return CLEAR;
  }
}

export function sunDirection(a: Atmosphere, target = new THREE.Vector3()): THREE.Vector3 {
  const c = Math.cos(a.sunElevation);
  return target.set(Math.cos(a.sunAzimuth) * c, Math.sin(a.sunElevation), Math.sin(a.sunAzimuth) * c);
}

/** Panorama files hold elevations +90° .. -5.6° (544 of 1024 rows). */
const SKY_V_SPAN = 544 / 1024;

export function createSkyDome(a: Atmosphere, tex: THREE.Texture, boostForReflections = false): THREE.Mesh {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: !boostForReflections,
    fog: false,
    toneMapped: false,
    uniforms: {
      tSky: { value: tex },
      uTurn: { value: a.skySunU - (a.sunAzimuth / (Math.PI * 2) + 0.5) },
      uFog: { value: new THREE.Color(a.fogColor) },
      uGround: { value: new THREE.Color(a.bounce) },
      uGain: { value: new THREE.Color(a.skyGain) },
      uHaze: { value: THREE.MathUtils.clamp(a.fogDensity * 60, 0.05, 0.45) },
      uBoost: { value: boostForReflections ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSky; uniform float uTurn, uBoost, uHaze; uniform vec3 uFog, uGround, uGain;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float u = atan(d.z, d.x) / 6.2831853 + 0.5 + uTurn;
        float v = acos(clamp(d.y, -1.0, 1.0)) / 3.14159265 / ${SKY_V_SPAN.toFixed(5)};
        vec3 c = textureLod(tSky, vec2(u, 1.0 - min(v, 0.93)), 0.0).rgb * uGain;
        c = mix(uFog, c, smoothstep(0.0, uHaze, d.y));
        if (uBoost > 0.5) {
          float l = dot(c, vec3(0.3333));
          c *= 1.0 + 3.5 * pow(l, 6.0);
          c = mix(uGround, c, smoothstep(-0.03, 0.02, d.y));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = boostForReflections ? 0 : 50;
  return mesh;
}
