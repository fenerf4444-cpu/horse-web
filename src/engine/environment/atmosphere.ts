import * as THREE from 'three';
import skyBreezyUrl from '../../assets/race/sky_breezy.webp?url';
import skyCirrusUrl from '../../assets/race/sky_cirrus.webp?url';
import skyCumulusUrl from '../../assets/race/sky_cumulus.webp?url';
import skyDayUrl from '../../assets/race/sky_day.webp?url';
import skyOvercastUrl from '../../assets/race/sky_overcast.jpg?url';
import skyGreyUrl from '../../assets/race/sky_grey.webp?url';
import skyRedUrl from '../../assets/race/sky_red.webp?url';
import skyStarsUrl from '../../assets/race/sky_stars.webp?url';
import skyGoldUrl from '../../assets/race/sky_gold.webp?url';
import skyStormUrl from '../../assets/race/sky_storm.webp?url';
import { WeatherType } from '../../types/game';

export interface Atmosphere {
  skyUrl: string;
  /** Horizontal position of the sun inside the panorama (0..1). */
  skySunU: number;
  /** Where the moon hangs when the light comes from somewhere else, such as the floodlights. */
  skyAzimuth?: number;
  skyGain: THREE.ColorRepresentation;
  sunAzimuth: number;
  sunElevation: number;
  sunColor: THREE.ColorRepresentation;
  sunIntensity: number;
  envIntensity: number;
  /** Soft light from the whole sky, in its own colour; without it a plain hemisphere is used. */
  skyFill?: number;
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
  /** Flakes instead of drops. */
  snow?: boolean;
  lightning?: boolean;
  /** What the sky looks like at the off, when the weather turns during the race. */
  opening?: Atmosphere;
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

/** Blue noon with towers of white cloud. */
const CUMULUS: Atmosphere = {
  ...CLEAR,
  skyUrl: skyCumulusUrl,
  skySunU: 0.6003,
  sunElevation: deg(40),
  sunColor: '#fff0d6',
  sunIntensity: 4.3,
  envIntensity: 0.7,
  fogColor: '#c3d3dd',
};

/** Clouds driven over a deep blue sky, the sun lower and warmer. */
const BREEZY: Atmosphere = {
  ...CLEAR,
  skyUrl: skyBreezyUrl,
  skySunU: 0.6375,
  sunAzimuth: deg(-58),
  sunElevation: deg(24),
  sunColor: '#ffe3b8',
  sunIntensity: 4.2,
  envIntensity: 0.72,
  fogColor: '#bccfe2',
  wind: 1.9,
};

/** A fine morning: ice clouds high up, long soft shadows. */
const MORNING: Atmosphere = {
  ...CLEAR,
  skyUrl: skyCirrusUrl,
  skySunU: 0.6389,
  sunAzimuth: deg(-128),
  sunElevation: deg(19),
  sunColor: '#ffdcae',
  sunIntensity: 4,
  envIntensity: 0.72,
  fogColor: '#c6cddd',
  fogDensity: 0.0015,
  wind: 0.7,
};

/** Low sun straight down the home stretch, a little to the infield side: the field runs home into the light. */
const GOLD: Atmosphere = {
  ...CLEAR,
  skyUrl: skyGoldUrl,
  skySunU: 0.7041,
  sunAzimuth: deg(-15),
  sunElevation: deg(13),
  sunColor: '#ffd3a6',
  skyFill: 2.1,
  sunIntensity: 4.4,
  envIntensity: 0.95,
  bounce: '#77703c',
  fogColor: '#c79b74',
  fogDensity: 0.00165,
  exposure: 1.04,
  spriteLight: '#ffd7a0',
  shadowStrength: 0.85,
  wind: 1.2,
};

/** The same clouds an hour earlier: slate blue, with one tear of light on the horizon. */
const STORM: Atmosphere = {
  ...GOLD,
  skyUrl: skyStormUrl,
  sunColor: '#c3cfe6',
  skyFill: 6.5,
  sunIntensity: 1.15,
  envIntensity: 1.35,
  bounce: '#4f5c46',
  fogColor: '#566171',
  fogDensity: 0.0024,
  exposure: 1.08,
  spriteLight: '#9aa6b4',
  shadowStrength: 0.5,
  wetness: 1,
  rain: 0.85,
  wind: 1.9,
};

/** The sky burns out red: the sun a hand above the horizon, everything rimmed in it. */
const CRIMSON: Atmosphere = {
  ...GOLD,
  skyUrl: skyRedUrl,
  sunElevation: deg(9),
  sunColor: '#ffae8a',
  sunIntensity: 3.9,
  skyFill: 2,
  bounce: '#5f6b46',
  fogColor: '#9a6258',
  fogDensity: 0.0017,
  spriteLight: '#e8a48a',
  exposure: 1,
};

/** A flat grey day: soft light from everywhere, hardly a shadow. */
const GREY: Atmosphere = {
  ...STORM,
  skyUrl: skyGreyUrl,
  sunElevation: deg(40),
  sunColor: '#e9edf0',
  sunIntensity: 1.6,
  skyFill: 3.1,
  envIntensity: 0.9,
  bounce: '#5a5f50',
  fogColor: '#8c9296',
  fogDensity: 0.0024,
  exposure: 1.02,
  spriteLight: '#b9bfc0',
  shadowStrength: 0.45,
  wetness: 0.12,
  rain: 0,
  wind: 1.4,
};

/** Skies a race can be run under. */
export type SkyLook = 'blue' | 'cumulus' | 'breezy' | 'morning' | 'gold' | 'crimson' | 'grey' | 'storm-gold' | 'storm-crimson' | 'grey-crimson';

const LOOKS: Record<SkyLook, Atmosphere> = {
  blue: CLEAR,
  cumulus: CUMULUS,
  breezy: BREEZY,
  morning: MORNING,
  gold: { ...GOLD, opening: { ...GOLD, sunIntensity: 4.2 } },
  crimson: { ...CRIMSON, opening: { ...GOLD, sunIntensity: 4.4 } },
  grey: GREY,
  'storm-gold': { ...GOLD, wetness: 0.12, sunIntensity: 3.6, opening: { ...STORM, rain: 0, wetness: 0.3 } },
  'storm-crimson': { ...CRIMSON, wetness: 0.12, opening: { ...STORM, rain: 0, wetness: 0.3 } },
  'grey-crimson': { ...CRIMSON, wetness: 0.1, opening: GREY },
};

/** Which skies suit the weather of the day. Nothing here claims rain on a dry day or the other way round. */
const SKIES: Partial<Record<WeatherType, SkyLook[]>> = {
  // Mostly a low sun: long shadows over the grass and a shine on the coats
  sunny: ['breezy', 'cumulus', 'gold', 'morning', 'breezy', 'blue'],
  sunset: ['crimson', 'gold'],
  partly_cloudy: ['cumulus', 'breezy', 'blue', 'storm-gold'],
  overcast: ['grey', 'storm-crimson', 'grey-crimson'],
  windy: ['breezy', 'gold', 'storm-crimson'],
  light_rain: ['storm-gold', 'storm-crimson'],
};

/** Picks the sky for one race. The same race always gets the same one. */
export function skyFor(weather: WeatherType, race: string): SkyLook | undefined {
  const list = SKIES[weather];
  if (!list) return undefined;
  let h = 7;
  for (let i = 0; i < race.length; i++) h = (h * 31 + race.charCodeAt(i)) >>> 0;
  return list[h % list.length];
}

export function getAtmosphere(weather: WeatherType, look?: SkyLook): Atmosphere {
  if (look) {
    const a = LOOKS[look];
    // The clouds break towards the finish and the last of the rain falls through the light
    if (weather === 'light_rain') return { ...a, wetness: 0.6, rain: 0.35, opening: STORM };
    return weather === 'windy' ? { ...a, wind: 2.2 } : a;
  }
  return plainAtmosphere(weather);
}

const NIGHT: Atmosphere = {
  ...CLEAR,
  skyUrl: skyStarsUrl,
  skySunU: 0.7041,
  skyAzimuth: deg(-15),
  sunAzimuth: deg(-100),
  sunElevation: deg(58),
  sunColor: '#fff6e4',
  sunIntensity: 3.1,
  envIntensity: 0.6,
  bounce: '#2c3230',
  fogColor: '#141c30',
  fogDensity: 0.0021,
  exposure: 1.12,
  spriteLight: '#8c9785',
  shadowStrength: 0.75,
  night: true,
};

function plainAtmosphere(weather: WeatherType): Atmosphere {
  switch (weather) {
    case 'sunset':
      return GOLD;
    case 'night':
      return NIGHT;
    case 'night_rain':
      return { ...NIGHT, skyGain: '#6a7078', wetness: 0.85, rain: 0.7, wind: 1.6, fogColor: '#1a2233', fogDensity: 0.0034, sunIntensity: 2.8, exposure: 1.14 };
    case 'snow':
      return { ...GREY, skyGain: '#f2f5f8', fogColor: '#c3cad1', fogDensity: 0.0052, spriteLight: '#d3dade', wetness: 0.3, rain: 0.85, snow: true, wind: 1.2, exposure: 1.06 };
    case 'thunderstorm':
      return { ...STORM, rain: 1, fogDensity: 0.0036, sunIntensity: 0.8, exposure: 0.94, wind: 2.4, lightning: true };
    case 'heavy_rain':
      return { ...STORM, opening: { ...STORM, rain: 1, fogDensity: 0.0036, sunIntensity: 0.9 }, rain: 1, fogDensity: 0.0032 };
    case 'light_rain':
      // The storm blows itself out during the race and the field comes home in gold on wet turf
      return { ...GOLD, wetness: 0.6, rain: 0.35, opening: STORM };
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
      return { ...GOLD, wetness: 0.12, sunIntensity: 3.6, opening: { ...STORM, rain: 0, wetness: 0.3 } };
    case 'windy':
      return { ...BREEZY, wind: 2.3 };
    case 'partly_cloudy':
      return CUMULUS;
    case 'sunny':
    default:
      return CLEAR;
  }
}

export function sunDirection(a: Atmosphere, target = new THREE.Vector3()): THREE.Vector3 {
  const c = Math.cos(a.sunElevation);
  return target.set(Math.cos(a.sunAzimuth) * c, Math.sin(a.sunElevation), Math.sin(a.sunAzimuth) * c);
}

const _a = new THREE.Color();
const _b = new THREE.Color();

/** The weather at this moment of the race. Everything that is lit by the sky reads its colours from here. */
export class SkyMood {
  /** 0 = as at the off, 1 = as at the finish. */
  readonly mix = { value: 0 };
  /** How far the wind has carried the clouds since the off, in turns of the sky. */
  readonly drift = { value: 0 };
  readonly fog: THREE.Color;
  readonly sprite: { value: THREE.Color };
  readonly crowd: { value: THREE.Color };
  readonly sun = new THREE.Color();
  sunIntensity = 0;
  envIntensity = 0;
  skyFill = 0;
  fogDensity = 0;
  exposure = 1;
  shadowStrength = 1;
  wetness = 0;
  rain = 0;
  wind = 1;

  constructor(private readonly end: Atmosphere) {
    this.fog = new THREE.Color(end.fogColor);
    this.sprite = { value: new THREE.Color(end.spriteLight) };
    this.crowd = { value: new THREE.Color() };
    this.set(0);
  }

  set(progress: number) {
    const b = this.end;
    const a = b.opening ?? b;
    const t = THREE.MathUtils.smoothstep(progress, 0.08, 0.72);
    this.mix.value = t;
    const num = (k: 'sunIntensity' | 'envIntensity' | 'fogDensity' | 'exposure' | 'shadowStrength' | 'wetness' | 'rain' | 'wind') => a[k] + (b[k] - a[k]) * t;
    const col = (out: THREE.Color, k: 'fogColor' | 'spriteLight' | 'sunColor') => out.copy(_a.set(a[k])).lerp(_b.set(b[k]), t);
    col(this.fog, 'fogColor');
    col(this.sprite.value, 'spriteLight');
    col(this.sun, 'sunColor');
    if (b.night) this.crowd.value.set('#a9b2c8');
    else this.crowd.value.copy(this.sprite.value);
    this.sunIntensity = num('sunIntensity');
    this.envIntensity = num('envIntensity');
    this.skyFill = (a.skyFill ?? 0) + ((b.skyFill ?? 0) - (a.skyFill ?? 0)) * t;
    this.fogDensity = num('fogDensity');
    this.exposure = num('exposure');
    this.shadowStrength = num('shadowStrength');
    this.wetness = num('wetness');
    this.rain = num('rain');
    this.wind = num('wind');
  }
}

/** Panorama files hold elevations +90° .. -5.6° (544 of 1024 rows). */
const SKY_V_SPAN = 544 / 1024;

export function createSkyDome(
  a: Atmosphere,
  tex: THREE.Texture,
  boostForReflections = false,
  /** Second sky and how far it has taken over, for weather that turns. */
  turning?: { opening: THREE.Texture; mood: SkyMood }
): THREE.Mesh {
  for (const t of turning ? [tex, turning.opening] : [tex]) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
  }
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: !boostForReflections,
    fog: false,
    toneMapped: false,
    uniforms: {
      tSky: { value: tex },
      tOpening: { value: turning?.opening ?? tex },
      uMix: turning?.mood.mix ?? { value: 1 },
      uDrift: turning?.mood.drift ?? { value: 0 },
      uTurn: { value: a.skySunU - ((a.skyAzimuth ?? a.sunAzimuth) / (Math.PI * 2) + 0.5) },
      uFog: { value: turning?.mood.fog ?? new THREE.Color(a.fogColor) },
      uGround: { value: new THREE.Color(a.bounce) },
      uGain: { value: new THREE.Color(a.skyGain) },
      uHaze: { value: THREE.MathUtils.clamp(a.fogDensity * 60, 0.05, 0.45) },
      uBoost: { value: boostForReflections ? 1 : 0 },
      uTexel: { value: new THREE.Vector2(1 / 4096, 1 / 1088) },
      uNight: { value: a.night && !boostForReflections ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSky, tOpening; uniform vec2 uTexel; uniform float uMix, uTurn, uBoost, uHaze, uDrift, uNight; uniform vec3 uFog, uGround, uGain;
      varying vec3 vDir;
      float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float wisp(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + 1.0), f.x), f.y); }
      vec3 look(vec2 at) { return mix(textureLod(tOpening, at, 0.0).rgb, textureLod(tSky, at, 0.0).rgb, uMix); }
      void main() {
        vec3 d = normalize(vDir);
        float u = atan(d.z, d.x) / 6.2831853 + 0.5 + uTurn + uDrift;
        float v = acos(clamp(d.y, -1.0, 1.0)) / 3.14159265 / ${SKY_V_SPAN.toFixed(5)};
        vec2 at = vec2(u, 1.0 - min(v, 0.93));
        vec3 c = look(at) * uGain;
        if (uNight < 0.5 && uBoost < 0.5) {
          // The photograph is softer than the lens: its cloud edges are torn finer and their contrast brought back.
          // On a dome of d, not on the flat picture, so that the grain is as fine overhead as at the horizon
          vec2 q = d.xz / (0.22 + max(d.y, 0.0)) * 46.0;
          vec2 tear = vec2(wisp(q) * 0.5 + wisp(q * 2.3 + 7.0) * 0.3 + wisp(q * 5.1 + 3.0) * 0.2, wisp(q + 31.0) * 0.5 + wisp(q * 2.3 + 19.0) * 0.3 + wisp(q * 5.1 + 11.0) * 0.2) - 0.5;
          vec2 to = at + tear * uTexel * 5.0, w = uTexel * 5.0;
          vec3 sharp = look(to) * uGain;
          vec3 round_ = (look(to + vec2(w.x, 0.0)) + look(to - vec2(w.x, 0.0)) + look(to + vec2(0.0, w.y)) + look(to - vec2(0.0, w.y))) * 0.25 * uGain;
          float white = smoothstep(0.55, 0.12, (sharp.b - sharp.r) / max(0.05, sharp.b));
          c = max(vec3(0.0), sharp + (sharp - round_) * 0.5 + (tear.x * 0.045) * sharp * white * smoothstep(0.02, 0.2, d.y));
        }
        if (uNight > 0.5) {
          // The painted stars are as big as lamps: take them out, keep the clouds, and set fine ones of many strengths behind those
          vec3 low = vec3(0.0); float all = 0.0;
          for (int i = 0; i < 9; i++) {
            float a = float(i) * 2.4, far = sqrt(float(i) + 0.5) * 0.0022;
            vec3 s = textureLod(tSky, at + vec2(cos(a) * 0.5, sin(a)) * far, 0.0).rgb * uGain;
            float w = 1.0 / (0.0006 + pow(dot(s, vec3(0.3333)), 2.0));
            low += s * w; all += w;
          }
          low /= all;
          c = low;
          vec3 g = d * 170.0; vec3 cell = floor(g);
          float r = hash3(cell);
          if (r > 0.988) {
            vec3 to = cell + 0.3 + 0.4 * vec3(hash3(cell + 7.0), hash3(cell + 19.0), hash3(cell + 31.0));
            float size = max(0.10, length(fwidth(g)) * 0.42);
            float open = 1.0 - smoothstep(0.02, 0.16, dot(low, vec3(0.3333)));
            float mag = pow(hash3(cell + 3.0), 5.0) * 0.8 + 0.08;
            c += mix(vec3(0.75, 0.84, 1.0), vec3(1.0, 0.88, 0.72), hash3(cell + 11.0)) * mag * open * exp(-dot(g - to, g - to) / (size * size)) * smoothstep(0.03, 0.3, d.y);
          }
        }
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
