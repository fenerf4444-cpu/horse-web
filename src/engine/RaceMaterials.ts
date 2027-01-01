import * as THREE from 'three';
import furUrl from '../assets/race/fur.webp?url';
import reliefUrl from '../assets/race/relief.webp?url';
import { loadSilk, SilkImage, silkNow } from './silkImage';
import { HorseProfile, JockeyProfile } from '../types/game';

/** Shared across every rig: cheap value noise used for coat, silk and leather detail */
const GLSL_NOISE = /* glsl */ `
float hrsHash(vec3 p){ p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hrsNoise(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hrsHash(i), hrsHash(i + vec3(1,0,0)), f.x), mix(hrsHash(i + vec3(0,1,0)), hrsHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hrsHash(i + vec3(0,0,1)), hrsHash(i + vec3(1,0,1)), f.x), mix(hrsHash(i + vec3(0,1,1)), hrsHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 hrsBump(vec3 n, vec3 viewPos, float h, float k){
  vec3 dx = dFdx(viewPos), dy = dFdy(viewPos);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  // Where two cloths meet the height jumps within one pixel: such a cliff would turn the pixel black
  float lim = 1.2 * min(length(dx), length(dy));
  vec2 rise = clamp(vec2(dFdx(h), dFdy(h)), -lim, lim);
  vec3 g = sign(det) * (rise.x * r1 + rise.y * r2) * k;
  return normalize(abs(det) * n - g);
}
// The same for a surface whose rise per pixel across and up the screen is already known
vec3 hrsTilt(vec3 n, vec3 viewPos, vec2 rise){
  vec3 dx = dFdx(viewPos), dy = dFdy(viewPos);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  return normalize(abs(det) * n - sign(det) * (rise.x * r1 + rise.y * r2));
}
float hrsDots(vec3 p, float much){
  vec3 id = floor(p), f = fract(p) - .5; float h = hrsHash(id + 3.);
  if (h > much) return 0.;
  vec3 at = (vec3(hrsHash(id + 11.), hrsHash(id + 23.), hrsHash(id + 37.)) - .5) * .5;
  float r = .10 + .22 * hrsHash(id + 51.);
  return 1. - smoothstep(r * .55, r, length(f - at));
}
// What the track throws up: a thin film of dust and, close to, a fine spray of specks a few millimetres wide. \`much\` 0..1
float hrsGrime(vec3 p, float much, float away){
  float film = much * (.10 + .34 * smoothstep(.35, .8, hrsNoise(p * 7.) * .6 + hrsNoise(p * 19.) * .4));
  float close = 1. - smoothstep(3.5, 9., away);
  if (close > .01) film = max(film, close * max(.75 * hrsDots(p * 58., much * .20), .6 * hrsDots(p * 125. + 7., much * .26)));
  return film;
}`;

/** 1 while the picture is developed through the lens: horses and riders then mark their pixels, and the rush of the world leaves them sharp. */
export const HORSES_STAY_SHARP = { value: 0 };

/** The muscles under the coat; whatever is strapped on top has to move with them. */
const FLEX = /* glsl */ `
float hrsFlex(vec3 p, float phase, float speed){
  float s = p.z < 0. ? -1. : 1.;
  vec3 a = (p - vec3(-.52, 1.2, s * .2)) * vec3(4.2, 4.2, 5.), b = (p - vec3(.44, 1.2, s * .18)) * vec3(5., 4.2, 5.);
  return (exp(-dot(a, a)) * sin(6.2832 * (phase + .10) + s * .35) + exp(-dot(b, b)) * sin(6.2832 * (phase + .55) + s * .35)) * .017 * speed;
}
// The same for all that lies on the coat: muscles, and the ribs that widen with every breath
float hrsSwell(vec3 p, float phase, float speed, float time, float breath){
  vec3 r = (p - vec3(-.02, 1.15, 0.)) * vec3(3.4, 3., 1.);
  return hrsFlex(p, phase, speed) + exp(-dot(r, r)) * (.007 * sin(6.2832 * phase + time * 1.6 * (1. - speed)) - .013 * breath);
}`;
/** Carries straps and cloths along with the skin below them. */
const RIDE_ON_SKIN = 'if (position.y > .75 && position.x < .85) transformed += normalize(vec3(0., (position.y - 1.2) * .5, position.z) + 1e-5) * (hrsSwell(position, uPhase, uSpeed, uTime, uBreath) + .002);';
/** Depth of a point `cm` nearer to the eye, so that a bulging shoulder never swallows the strap that lies on it. */
const onTop = (metres: string) => `{ float far = length(mvPosition.xyz); vec4 lifted = projectionMatrix * vec4(mvPosition.xyz * (1. - min(.2, (${metres}) / max(far, .01))), 1.); gl_Position.z = lifted.z / lifted.w * gl_Position.w; }`;

const VERT_DECL = /* glsl */ `
attribute vec4 aData;
varying vec3 vBind;
varying vec3 vBindN;
varying vec4 vData;
uniform float uTime;
uniform float uSpeed;
uniform float uPhase;
`;

export interface RigUniforms {
  uTime: { value: number };
  uSpeed: { value: number };
  uPhase: { value: number };
  uSweat: { value: number };
  uWet: { value: number };
  uDirt: { value: number };
  /** How far the rider's face is into each expression: smile, open mouth, effort, blink, surprise. */
  uFace: { value: number[] };
  /** 1 while the picture is taken through this rider's eyes: closer arms, separate hands. */
  uOwn: { value: number };
  /** 1 while the hands are the finely carved ones. */
  uFine: { value: number };
  /** -1 breathing in to 1 breathing out: nostrils and flanks go with it. */
  uBreath: { value: number };
  /** 1 paints the loose mane on the coat; 0 leaves the crest bare for one that is plaited, tied up or cropped. */
  uManePaint: { value: number };
}

export function createRigUniforms(): RigUniforms {
  return {
    uTime: { value: 0 },
    uSpeed: { value: 0 },
    uPhase: { value: 0 },
    uSweat: { value: 0 },
    uWet: { value: 0 },
    uDirt: { value: 0 },
    uFace: { value: [0, 0, 0, 0, 0] },
    uOwn: { value: 0 },
    uFine: { value: 0 },
    uBreath: { value: 0 },
    uManePaint: { value: 1 },
  };
}

function patch(
  mat: THREE.MeshStandardMaterial,
  key: string,
  uniforms: Record<string, { value: unknown }>,
  opts: { vertexDecl?: string; vertex?: string; project?: string; fragDecl: string; color: string; rough?: string; normal?: string; emissive?: string; after?: string; keepAlpha?: boolean }
) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uSharp: HORSES_STAY_SHARP });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_DECL}\n${opts.vertexDecl ?? ''}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n vBind = position; vBindN = normal; vData = aData;\n${opts.vertex ?? ''}`
      )
      .replace('#include <project_vertex>', `#include <project_vertex>\n${opts.project ?? ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vBind; varying vec3 vBindN; varying vec4 vData;\nuniform float uTime, uSpeed, uPhase, uSweat, uWet, uDirt, uSharp;\n${GLSL_NOISE}\n${opts.fragDecl}`
      )
      .replace('#include <color_fragment>', `#include <color_fragment>\n${opts.color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${opts.rough ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${opts.normal ?? ''}`)
      .replace('#include <opaque_fragment>', `${opts.emissive ?? ''}\n#include <opaque_fragment>`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${opts.keepAlpha ? '' : 'gl_FragColor.a *= 1. - uSharp;'}`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${opts.after ?? ''}`);
  };
  mat.customProgramCacheKey = () => key;
}

/** Greys are born dark and whiten with the years: 0 iron grey with a black mane, 0.5 full of dapples, 1 white. Null for every other coat. */
export function greyOf(horse: HorseProfile): number | null {
  const { coat, coatHex } = horse.visuals;
  if (coat !== 'kir' && coat !== 'boz') return null;
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(coatHex).getHSL(hsl, THREE.SRGBColorSpace);
  return THREE.MathUtils.clamp(Math.max(0, (hsl.l - 0.42) / 0.46) ** 2.6, 0.12, 1);
}

/** Roster mane colours are drawn for the menus; hair in daylight is deeper and browner. */
export const maneColor = (horse: HorseProfile) => {
  const grey = greyOf(horse);
  if (grey !== null) return new THREE.Color(0.03, 0.03, 0.034).lerp(new THREE.Color(0.6, 0.585, 0.56), THREE.MathUtils.smoothstep(grey, 0.3, 0.95));
  const c = new THREE.Color(horse.visuals.maneHex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s * (hsl.l > 0.35 ? 0.8 : 0.55), hsl.l > 0.5 ? hsl.l * 0.74 : hsl.l * 0.55);
  // Even a black mane is a very dark brown in the sun
  return c.setRGB(Math.max(c.r, 0.017), Math.max(c.g, 0.0125), Math.max(c.b, 0.0105));
};

/* ------------------------------------------------------------------ COAT */

/** What lies under the skin and the hair on top of it, see tools/models/relief.py. Flat until the pictures are here. */
const flatMap = () => {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};
const uRelief = { value: null as THREE.Texture | null };
const uFur = { value: null as THREE.Texture | null };
let coatMaps: Promise<void> | null = null;
export function loadCoatMaps(): Promise<void> {
  if (coatMaps) return coatMaps;
  uRelief.value ??= flatMap();
  uFur.value ??= flatMap();
  if (typeof document === 'undefined') return (coatMaps = Promise.resolve());
  const loader = new THREE.TextureLoader();
  const load = async (url: string, into: { value: THREE.Texture | null }, wrap: THREE.Wrapping) => {
    try {
      const t = await loader.loadAsync(url);
      t.wrapS = t.wrapT = wrap;
      t.anisotropy = 4;
      into.value = t;
    } catch (err) {
      console.warn('At dokusu yüklenemedi', err);
    }
  };
  return (coatMaps = Promise.all([load(reliefUrl, uRelief, THREE.ClampToEdgeWrapping), load(furUrl, uFur, THREE.RepeatWrapping)]).then(() => {}));
}

export function createCoatMaterial(horse: HorseProfile, u: RigUniforms): THREE.MeshStandardMaterial {
  void loadCoatMaps();
  const v = horse.visuals;
  const coat = v.coat;
  const base = new THREE.Color(v.coatHex);
  const second = new THREE.Color(v.secondaryCoatHex);
  const dark = new THREE.Color(v.maneHex).lerp(new THREE.Color('#0c0908'), coat === 'kir' ? 0.25 : 0.55);
  const muzzle = new THREE.Color(v.muzzleHex);
  if (coat === 'al') muzzle.lerp(new THREE.Color('#6b4a3c'), 0.6);
  const blackPoints = coat === 'doru' || coat === 'kula' || coat === 'kir' || coat === 'boz' ? 1 : coat === 'al' ? 0.12 : 0.5;
  let h = 0;
  for (let i = 0; i < horse.id.length; i++) h = (h * 31 + horse.id.charCodeAt(i)) % 997;
  // #RRGGBB roster colors are quite saturated; pull them to photographic coat values
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  // Chestnuts and bays read as paint when they are this pure: real coats are browner and deeper.
  base.setHSL(hsl.h + (hsl.h < 0.09 ? (coat === 'al' ? 0.026 : 0.012) : 0), hsl.s * (coat === 'al' ? 0.88 : coat === 'doru' ? 0.84 : 0.92), Math.min(hsl.l, 0.78) * (coat === 'kir' ? 0.92 : coat === 'al' ? 0.66 : coat === 'doru' ? 0.78 : 0.92));
  second.getHSL(hsl);
  const grey = greyOf(horse);
  second.setHSL(hsl.h + (coat === 'al' ? 0.018 : 0), hsl.s * 0.8, hsl.l * (coat === 'kir' ? 0.96 : coat === 'al' ? 0.72 : 0.9));
  if (grey !== null) {
    // Between the hairs lies dark skin: iron at first, porcelain at the end
    const white = Math.pow(grey, 1.35);
    base.setRGB(0.085, 0.087, 0.095).lerp(new THREE.Color(0.7, 0.69, 0.665), white);
    second.setRGB(0.035, 0.036, 0.041).lerp(new THREE.Color(0.52, 0.515, 0.505), white);
    dark.setRGB(0.02, 0.02, 0.023).lerp(new THREE.Color(0.42, 0.41, 0.4), Math.max(0, grey - 0.45) * 1.8);
    muzzle.setRGB(0.045, 0.041, 0.043).lerp(new THREE.Color(0.2, 0.155, 0.145), Math.max(0, grey - 0.8) * 5);
  }

  const mat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, envMapIntensity: 0.55 });
  mat.userData.legs = { coat: base, dark, points: blackPoints, socks: new THREE.Vector4(...(v.socks.map((s) => (s ? 1 : 0)) as [number, number, number, number])), seed: h * 0.137 };
  patch(
    mat,
    'hrs-coat-18',
    {
      ...u,
      uRelief,
      uFur,
      uBase: { value: base },
      uSecond: { value: second },
      uDark: { value: dark },
      uMuzzle: { value: muzzle },
      uMane: { value: maneColor(horse) },
      uPoints: { value: blackPoints },
      uBlaze: { value: v.hasBlaze ? 1 : 0 },
      uSocks: { value: new THREE.Vector4(...(v.socks.map((s) => (s ? 1 : 0)) as [number, number, number, number])) },
      uGrey: { value: grey ?? -1 },
      // Tan nose, eye and flank of a brown horse; the black hairs along the back of a sooty one
      uMealy: { value: coat === 'yagiz' ? 1 : coat === 'doru' ? Math.max(0, ((h * 7) % 10) / 6 - 0.6) : 0 },
      uSooty: { value: coat === 'al' ? ((h * 3) % 10) / 22 : ((h * 3) % 10) / 11 },
      uMark: { value: (h * 11) % 5 },
      uDapple: { value: coat === 'kir' || coat === 'boz' ? Math.max(0.55, v.dappleIntensity) : v.dappleIntensity * 0.6 },
      uSeed: { value: h * 0.137 },
    },
    {
      vertexDecl: `uniform float uBreath; varying float vLens;${FLEX}`,
      vertex: /* glsl */ `
        vLens = max(1., projectionMatrix[1][1] / 2.14);
        // Muscle bellies bunch and release with the stride
        transformed += normal * hrsSwell(position, uPhase, uSpeed, uTime, uBreath);
        // Nostrils open wide on every breath in
        vec3 nq = (vec3(position.xy, abs(position.z)) - vec3(1.652, 1.487, .052)) * vec3(24., 26., 30.);
        transformed += vec3(.004, .003, sign(position.z) * .011) * exp(-dot(nq, nq)) * (.45 - .55 * uBreath);`,
      fragDecl: /* glsl */ `
        uniform sampler2D uRelief, uFur; varying float vLens;
        uniform vec3 uBase, uSecond, uDark, uMuzzle, uMane; uniform float uManePaint, uPoints, uBlaze, uDapple, uSeed, uGrey, uMealy, uSooty, uMark; uniform vec4 uSocks;
        // Rings of a dappled coat: 1 in the middle of a light spot, 0 on the dark net between them
        float rings(vec3 p){
          vec3 c = floor(p - .5); float near = 9., next = 9.;
          for (int i = 0; i <= 1; i++) for (int j = 0; j <= 1; j++) for (int k = 0; k <= 1; k++) {
            vec3 o = c + vec3(i, j, k);
            vec3 q = o + .5 + (fract(sin(vec3(dot(o, vec3(12.7, 31.1, 7.4)), dot(o, vec3(26.9, 18.3, 24.6)), dot(o, vec3(11.3, 27.1, 12.4)))) * 437.58) - .5) * .7 - p;
            float d = dot(q, q); if (d < near) { next = near; near = d; } else if (d < next) next = d;
          }
          return smoothstep(0., .62, sqrt(next) - sqrt(near));
        }
        float seg(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return distance(p, a + d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); }
        float groove(vec2 p, vec2 a, vec2 b, float w){ float d = seg(p, a, b) / w; return exp(-d * d); }`,
      color: /* glsl */ `
        vec3 b = vBind; float ao = vData.x / 255.0;
        // How near the horse looks: a long lens brings the detail of the coat back
        float off_ = length(vViewPosition) / vLens;
        float n1 = hrsNoise(b * 5.0 + uSeed), n2 = hrsNoise(b * 21.0 + uSeed);
        // The coat lies back along the body, down the neck and down the legs
        float down = max(1.0 - smoothstep(.72, .98, b.y), smoothstep(.62, .85, b.x) * (1. - smoothstep(1.15, 1.3, b.x)) * .75);
        vec2 lay = normalize(mix(vec2(1., .28), vec2(.18, 1.), down));
        vec3 bn = normalize(vBindN);
        float sideOn = smoothstep(.25, .65, abs(bn.z));
        // Hair on the flank is laid out from the side, on the back and the breast from above
        vec2 bodyLay = vec2(b.x + .28 * b.y, b.y - .28 * b.x) / 1.04 + .012 * n1, legLay = vec2(b.y + .18 * b.x, .18 * b.y - b.x) / 1.016 + .012 * n1, backLay = vec2(b.x, b.z) + .012 * n1;
        const float HAIR = 6.2;
        vec3 furS = mix(texture2D(uFur, bodyLay * HAIR), texture2D(uFur, legLay * HAIR), down).rgb, furT = texture2D(uFur, backLay * HAIR).rgb;
        float coarse = mix(texture2D(uFur, mix(bodyLay, legLay, step(.5, down)) * 2.3 + .37).b, .5, .3);
        float fur = mix(mix(furT.b, furS.b, sideOn), coarse, .35);
        vec2 furRise = mix(vec2(dot(furT.rg - .5, dFdx(backLay)), dot(furT.rg - .5, dFdy(backLay))),
          mix(vec2(dot(furS.rg - .5, dFdx(bodyLay)), dot(furS.rg - .5, dFdy(bodyLay))), vec2(dot(furS.rg - .5, dFdx(legLay)), dot(furS.rg - .5, dFdy(legLay))), down), sideOn);
        // Up close the coat is made of single hairs: thinner than the tile, lying in small tufts that part over the muscles
        float hairNear = 1. - smoothstep(2.2, 7.5, off_);
        if (hairNear > .01) {
          // Which way the hair lies changes at a line: the slopes are taken before it, or the line would show as a seam
          vec2 tuftLay = sideOn < .5 ? backLay : down < .5 ? bodyLay : legLay;
          vec2 layX = sideOn < .5 ? dFdx(backLay) : down < .5 ? dFdx(bodyLay) : dFdx(legLay), layY = sideOn < .5 ? dFdy(backLay) : down < .5 ? dFdy(bodyLay) : dFdy(legLay);
          float seam = min(abs(sideOn - .5) , mix(1., abs(down - .5), step(.5, sideOn)));
          hairNear *= smoothstep(.0, .12, seam);
          vec2 wave = tuftLay + .006 * vec2(0., hrsNoise(vec3(tuftLay * 23., 3.)) - .5);
          vec3 fine = textureGrad(uFur, wave * 15.7 + .21, layX * 15.7, layY * 15.7).rgb;
          float tufts = hrsNoise(vec3(wave * vec2(34., 150.), 1.7)) * .6 + hrsNoise(vec3(wave * vec2(60., 330.), 5.1)) * .4;
          fur = mix(fur, clamp(fur * .45 + fine.b * .40 + tufts * .34 - .09, 0., 1.), hairNear);
          furRise += hairNear * .55 * vec2(dot(fine.rg - .5, layX), dot(fine.rg - .5, layY));
        }
        // Muscles, tendons and veins, seen from the side; the ones at work stand out more with every stride
        vec3 relief = texture2D(uRelief, vec2((b.x + .92) / 2.64, b.y / 1.98)).rgb;
        float swing = 6.2832 * uPhase + (b.z < 0. ? -.35 : .35);
        float strain = 1. + uSpeed * (.25 + .45 * exp(-dot((b.xy - vec2(-.52, 1.15)) * 2.6, (b.xy - vec2(-.52, 1.15)) * 2.6)) * sin(swing + .63)
          + .45 * exp(-dot((b.xy - vec2(.46, 1.15)) * 2.8, (b.xy - vec2(.46, 1.15)) * 2.8)) * sin(swing + 3.46) + .25 * smoothstep(.6, .8, b.x) * smoothstep(1.2, 1.05, b.x) * sin(swing + 1.6));
        // From the rail only light and shade tell the muscles apart, so they are drawn a little deeper there
        strain *= 1. + .75 * smoothstep(2.5, 9., off_);
        vec2 slope = (relief.rg - .50196) * sideOn * strain;
        float fold = clamp((.5 - relief.b) * 2.2, 0., 1.) * sideOn * strain, crown = clamp((relief.b - .5) * 2., 0., 1.) * sideOn * strain;
        vec3 c = mix(uBase, uSecond, clamp(.18 + .5 * n1 - .55 * (b.y - 1.15) * -1.0, 0.0, .75));
        // sun-bleached flank, darker topline
        c = mix(c, uSecond, smoothstep(1.42, 1.6, b.y) * (1.0 - smoothstep(.45, .7, b.x)) * .55);
        c *= mix(1.0, 1.22, smoothstep(1.05, .88, b.y) * smoothstep(.75, .95, b.y) * (1.0 - uPoints * .5));
        c = mix(c, uDark, uSooty * .55 * smoothstep(1.28, 1.56, b.y + .10 * (n1 - .5)) * (1. - smoothstep(.55, .9, b.x)));
        if (uGrey >= 0.) {
          // The face and the belly whiten first, the legs, the hocks and the quarters last
          float late = smoothstep(.85, .35, b.y) * .8 + .35 * exp(-dot((b.xy - vec2(-.62, 1.2)) * 2.6, (b.xy - vec2(-.62, 1.2)) * 2.6));
          float early = smoothstep(1.15, 1.45, b.x);
          c = mix(c, uSecond, clamp(late, 0., 1.) * (1. - uGrey));
          c = mix(c, uBase * 1.5 + .03, early * (1. - uGrey) * .7);
          float where_ = smoothstep(.75, 1.02, b.y) * (1. - smoothstep(.55, 1.05, b.x)) * exp(-pow((uGrey - .5) * 3.1, 2.));
          float ring = where_ > .02 ? rings(b * vec3(17., 19., 17.) + vec3(n1, hrsNoise(b * 9. + 5.), n2 * .35) * 1.1) : 0.;
          c = mix(c, mix(uSecond * .8, uBase * 1.3 + .02, ring), where_ * (.22 + .5 * hrsNoise(b * 3.4 + uSeed)));
          // Hairs of both colours side by side
          c *= 1. + (hrsNoise(b * 260.) - .5) * .5 * (1. - uGrey);
          // Flecks of rust on an old one
          float fleck = smoothstep(.76, .84, hrsNoise(b * 95. + uSeed)) * smoothstep(.86, .97, uGrey) * step(.5, fract(uSeed * 3.1));
          c = mix(c, vec3(.20, .11, .07), fleck * .65);
        } else if (uDapple > .02) {
          vec3 q = b * 13.0 + n1; float d = hrsNoise(q) * .6 + hrsNoise(q * 1.9 + 4.0) * .4;
          float where_ = smoothstep(.85, 1.1, b.y) * (1.0 - smoothstep(.75, 1.05, b.x));
          c = mix(c, c * 1.45 + .03, smoothstep(.5, .72, d) * uDapple * where_);
          c = mix(c, uSecond, smoothstep(.48, .30, d) * uDapple * where_ * .6);
        }
        float legs = 1.0 - smoothstep(.42, .80, b.y + (n1 - .5) * .12);
        c = mix(c, uDark, legs * uPoints * .93);
        // head: dark muzzle, eye socket and ear tips
        float mz = 1.0 - smoothstep(.07, .24, distance(b * vec3(1., 1., .8), vec3(1.60, 1.455, 0.)));
        c = mix(c, uMuzzle, mz * .9);
        // A pale tan ring behind the dark nose, round the eye, in the flank and behind the elbow
        vec3 tan_ = vec3(.30, .135, .052);
        float mealy = smoothstep(.13, .20, distance(b.xy, vec2(1.63, 1.45))) * (1. - smoothstep(.22, .33, distance(b.xy, vec2(1.60, 1.455)))) * smoothstep(1.32, 1.42, b.x);
        mealy = max(mealy, .8 * exp(-dot((b.xy - vec2(-.33, 1.03)) * 8., (b.xy - vec2(-.33, 1.03)) * 8.)));
        mealy = max(mealy, .7 * exp(-dot((b.xy - vec2(.30, 1.03)) * 9., (b.xy - vec2(.30, 1.03)) * 9.)));
        c = mix(c, tan_, clamp(mealy * uMealy, 0., 1.) * .4);
        float eyeD = distance(vec3(b.xy, abs(b.z)), vec3(1.366, 1.631, .095));
        // Bare dark skin right round the eye, a short-haired fold above it
        c = mix(c, uDark * .8 + vec3(.012, .009, .008), (1.0 - smoothstep(.022, .040, eyeD)) * .9);
        c *= 1. + .22 * exp(-pow((eyeD - .055) * 60., 2.)) * smoothstep(1.62, 1.67, b.y);
        c = mix(c, uDark, smoothstep(1.86, 1.93, b.y) * .6);
        float nost = distance(vec3(b.xy, abs(b.z)), vec3(1.652, 1.487, .052));
        // white markings
        float top = dot(normalize(vBindN), normalize(vec3(.55, .84, 0.)));
        float stripeW = .020 + .012 * hrsNoise(vec3(b.x * 14., uSeed, 1.)) + .010 * smoothstep(1.42, 1.34, b.x);
        // Star, thin stripe, full blaze, star and snip, or broad and crooked
        stripeW *= uMark < .5 ? 1.15 : uMark < 1.5 ? .42 : uMark < 2.5 ? 1. : uMark < 3.5 ? .85 : 1.5;
        float star = 1. - smoothstep(.052, .066, abs(b.x - 1.375) + .010 * (hrsNoise(b * 70.) - .5));
        if (uMark < .5) stripeW *= star; else if (uMark > 2.5 && uMark < 3.5) stripeW *= max(star, smoothstep(1.555, 1.585, b.x));
        float blaze = uBlaze * step(.001, stripeW) * smoothstep(.15, .45, top) * (1.0 - smoothstep(stripeW, stripeW + .007, abs(b.z + .006 * sin(b.x * 21. + uSeed)))) * smoothstep(1.27, 1.31, b.x) * (1. - smoothstep(1.62, 1.66, b.x));
        blaze *= smoothstep(.034, .046, distance(b.xy, vec2(1.652, 1.487))) * max(smoothstep(1.508, 1.520, b.y), smoothstep(1.60, 1.59, b.x));
        c = mix(c, vec3(.80, .77, .73), blaze);
        c = mix(c, vec3(.028, .012, .012), (1.0 - smoothstep(.010, .026, nost)) * .85);
        float front = step(0.0, b.x); float right = step(0.0, b.z);
        float sock = front > .5 ? mix(uSocks.x, uSocks.y, right) : mix(uSocks.z, uSocks.w, right);
        float sockH = .25 + .14 * fract(uSeed * 1.7 + front * .37 + right * .61);
        float sk = sock * (1.0 - smoothstep(sockH, sockH + .022, b.y + (hrsNoise(b * 60.) - .5) * .035));
        c = mix(c, vec3(.80, .78, .74), sk);
        // Below knee and hock there is only bone and tendon under the skin: a groove between them, pale worn joints, shade on the inner side
        float shank = smoothstep(.13, .18, b.y) * (1. - smoothstep(.50, .62, b.y));
        float round_ = dot(bn, normalize(vec3(front > .5 ? -.55 : -.75, 0., sign(b.z) * .8)));
        c *= 1. - .34 * shank * exp(-pow((round_ - .80) * 7., 2.)) + .16 * shank * smoothstep(.2, .9, bn.x);
        c *= 1. - .42 * (1. - smoothstep(.55, .85, b.y)) * smoothstep(.15, .9, -bn.z * sign(b.z));
        c *= 1. - .30 * exp(-pow((b.y - .145) * 34., 2.)) * smoothstep(0., .7, -bn.x);
        // hooves
        float hoof = 1.0 - smoothstep(.080, .086, b.y);
        vec3 hoofC = mix(vec3(.040, .034, .030), vec3(.25, .20, .15), sk * .75) * (.75 + .45 * hrsNoise(vec3(b.x * 6., b.y * 160., b.z * 6.)));
        c = mix(c, hoofC, hoof);
        c *= mix(1., .34 + 1.32 * fur, (.55 + .35 * smoothstep(5., 1.5, off_)) * (1.0 - hoof));
        c *= 1. - .30 * min(fold, 1.) + .14 * crown;
        // lighter where the skin is stretched over muscle, deeper along the back
        c *= 1. + .16 * sideOn * (exp(-dot((b.xy - vec2(-.56, 1.24)) * 4.6, (b.xy - vec2(-.56, 1.24)) * 4.6)) + exp(-dot((b.xy - vec2(.44, 1.18)) * 6., (b.xy - vec2(.44, 1.18)) * 6.)));
        c *= mix(1., .8, smoothstep(1.4, 1.58, b.y) * (1. - smoothstep(.5, .8, b.x)));
        c *= mix(.36, 1.0, smoothstep(.10, .92, ao));
        // The mane lies over to the right in thick, wavy locks; the loose hair cards only fray its edge
        float along = (b.x - .46) / .70, over = b.z + .012;
        float inMane = smoothstep(-.02, .05, along) * (1. - smoothstep(1.0, 1.05, along)) * smoothstep(1.36, 1.44, b.y) * uManePaint;
        float mane = 0., locks = 0.;
        if (inMane > .01) {
          float fall = max(0., over) + max(0., 1.0 - normalize(vBindN).y) * .10;
          float flow = b.x + fall * 1.15 + .012 * sin(fall * 60. + n1 * 9.);
          float clump = hrsNoise(vec3(flow * 34., fall * 5., 2.));
          float strand = hrsNoise(vec3(flow * 150., fall * 9., 5.)) * .6 + hrsNoise(vec3(flow * 420., fall * 14., 9.)) * .4;
          float reach = .075 + .085 * clump + .03 * strand;
          mane = inMane * smoothstep(-.004, .016, over + .004 * (strand - .5)) * (1. - smoothstep(reach - .02, reach, fall));
          locks = clump * .62 + strand * .38;
          c = mix(c, uMane * (.30 + .62 * locks * locks), mane);
          c *= 1. - .35 * (1. - mane) * inMane * smoothstep(reach + .03, reach, fall) * step(0., over);
        }
        // The track sticks to the legs and the belly first; what the horses in front throw back hits the chest and the face
        float dirt = hrsGrime(b, uDirt * clamp(.22 + .9 * smoothstep(1.2, .35, b.y) + .45 * smoothstep(.6, 1.2, b.x) + .3 * uWet, 0., 1.), off_);
        c = mix(c, mix(vec3(.23, .165, .10), vec3(.10, .072, .048), uWet), dirt * .8);
        // inside of the mouth, tongue, teeth
        float mouthPart = floor(vData.y + .5);
        if (mouthPart > .5) {
          c = mouthPart < 1.5 ? vec3(.07, .014, .017) : mouthPart < 2.5 ? mix(vec3(.60, .17, .19), vec3(.42, .09, .11), smoothstep(.004, .0, abs(b.z)) * .8) * (.86 + .28 * n2) : vec3(.66, .58, .40) * (.8 + .3 * n2);
          hoof = 0.; fur = .5; slope = furRise = vec2(0.);
        }
        float sweatM = (mouthPart > .5 ? 0. : 1.) * uSweat * (smoothstep(.45, .9, n1 + .35 * smoothstep(.55, .9, b.x) * (1. - smoothstep(1.1, 1.2, b.x))));
        c *= 1.0 - .28 * max(sweatM, uWet * .8);
        // White lather where the reins rub the neck and along the edge of the cloth
        float rub = exp(-pow((b.x - .86 - .5 * (b.y - 1.42)) * 7., 2.)) * smoothstep(1.18, 1.3, b.y) * (1. - smoothstep(1.5, 1.6, b.y)) + exp(-pow((b.x - .40) * 11., 2.)) * smoothstep(1.0, 1.1, b.y) * (1. - smoothstep(1.3, 1.42, b.y)) * .8;
        float foam = smoothstep(.55, .85, uSweat) * sideOn * rub * smoothstep(.35, .75, hrsNoise(b * vec3(18., 26., 18.)) * .55 + hrsNoise(b * 95.) * .45) * (1. - uWet) * (mouthPart > .5 ? 0. : 1.);
        c = mix(c, c * .6 + vec3(.26, .25, .235), foam * .2);
        // Groomed and fit: the colour is deep, not chalky
        c = max(vec3(0.), mix(vec3(dot(c, vec3(.3, .55, .15))), c, 1.12));
        diffuseColor.rgb = c;`,
      rough: /* glsl */ `
        roughnessFactor = mix(.60, .50, n1) + (fur - .5) * .08;
        roughnessFactor = mix(roughnessFactor, .34, max(sweatM * .7, uWet * .8));
        // Seen from the saddle the coat is hair, not lacquer
        roughnessFactor += .20 * (1. - smoothstep(1.2, 3., off_));
        roughnessFactor = mix(roughnessFactor, .8, mane);
        roughnessFactor = mix(roughnessFactor, .8, dirt);
        roughnessFactor = mix(roughnessFactor, .55, hoof);
        if (mouthPart > .5) roughnessFactor = .24;`,
      normal: /* glsl */ `
        float hgt = n2 * .0005 * (1. - smoothstep(3., 9., off_)) * smoothstep(.7, 2.2, off_);
        // Bone under thin skin: the brow, the hollow above it, the long cheek bone and the tendons of the face
        vec2 fe = b.xy - vec2(1.366, 1.631);
        float faceOn = sideOn * smoothstep(1.24, 1.30, b.x);
        hgt += faceOn * (.0055 * exp(-pow((length(fe * vec2(1., 1.25)) - .043) * 58., 2.)) * smoothstep(-.02, .025, fe.y) - .005 * exp(-dot((fe - vec2(-.045, .062)) * 30., (fe - vec2(-.045, .062)) * 30.)));
        hgt += faceOn * .0032 * groove(b.xy, vec2(1.395, 1.575), vec2(1.505, 1.505), .010) - faceOn * .0016 * (groove(b.xy, vec2(1.45, 1.50), vec2(1.57, 1.475), .008) + groove(b.xy, vec2(1.53, 1.56), vec2(1.61, 1.50), .009));
        hgt += mane * (.004 + locks * .011) * smoothstep(.022, .05, b.z);
        float vd = off_;
        // Where the flank folds in full stretch the skinned normal can turn inwards: bend it back towards the eye
        float away = dot(normal, normalize(vViewPosition));
        if (away < 0.) normal = normalize(normal - 2. * away * normalize(vViewPosition));
        normal = hrsBump(normal, -vViewPosition, hgt, 1.0 - smoothstep(9.0, 26.0, vd));
        normal = hrsTilt(normal, -vViewPosition, vec2(dot(slope, dFdx(b.xy)), dot(slope, dFdy(b.xy))) * (1. - mane) + furRise * .9 * (1. - hoof) * (1. - mane) * (1. - smoothstep(5., 14., vd)));`,
      emissive: /* glsl */ `
        outgoingLight -= .85 * mane * (reflectedLight.directSpecular + reflectedLight.indirectSpecular);
        // The bright ground and the open sky reach into the shaded side: muscles stay readable against the light
        float inSun = clamp(dot(reflectedLight.directDiffuse, vec3(.333)) / max(.004, dot(diffuseColor.rgb, vec3(.333)) * .5), 0., 1.);
        outgoingLight += reflectedLight.indirectDiffuse * 1.05 * (1. - inSun);
        // velvet rim of short hair catching the sky
        vec3 eye = normalize(vViewPosition);
        float rim = pow(1.0 - clamp(dot(normalize(normal), eye), 0.0, 1.0), 3.5);
        outgoingLight += diffuseColor.rgb * rim * .5 * (1.0 - hoof) * step(0., away);
        #if NUM_DIR_LIGHTS > 0
          // Silky streak of light across the lie of the hair, only where the sun really reaches
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          vec3 strand = cross(py, normal) * dot(dFdx(b.xy), lay) + cross(normal, px) * dot(dFdy(b.xy), lay);
          strand = normalize(strand * sign(dot(px, cross(py, normal))) + 1e-7);
          vec3 sunDir = directionalLights[0].direction;
          float th = dot(strand, normalize(sunDir + eye)) + (fur - .5) * .22;
          float lit = clamp(dot(reflectedLight.directDiffuse, vec3(.333)) / max(.02, dot(diffuseColor.rgb, vec3(.333))) , 0., 1.6);
          float gloss = pow(max(0., 1. - th * th), 26.) * .50 * (.8 + .6 * crown) + pow(max(0., 1. - th * th), 130.) * .44;
          // The shine sits on the hairs, not between them
          gloss *= mix(1., .35 + 1.3 * fur, hairNear);
          gloss *= 1. - .7 * max(mane, 1. - smoothstep(1., 2.6, off_));
          outgoingLight += (diffuseColor.rgb * 1.15 + .035) * gloss * lit * (1. + .8 * max(sweatM, uWet)) * (1. - hoof) * (1. - legs * .6);
        #endif`,
    }
  );
  return mat;
}

/* ----------------------------------------------------------------- SILKS */

const PATTERN_ID: Record<string, number> = {
  solid: 0,
  stripes: 1,
  sash: 2,
  diamond: 3,
  stars: 4,
  halves: 5,
  checks: 6,
  dots: 7,
};

const SKINS = ['#a8714f', '#c98f6b', '#b57b55', '#8f5c3e', '#d3a17f', '#754a31', '#bd8a68'] as const;
const HAIRS = ['#0c0908', '#17100c', '#24170f', '#3a2616', '#4a3322', '#6b6460'] as const;

/** Every rider has a face of their own, the same one in every race: skin, beard, bones, and the goggles they like. */
function riderOf(id: string) {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 33 + id.charCodeAt(i)) % 100003;
  const t = (k: number) => ((h * k) % 101) / 100;
  const of = <T>(list: readonly T[], k: number) => list[Math.floor((h * k) % 97) % list.length];
  return {
    skin: of(SKINS, 3),
    hair: of(HAIRS, 5),
    beard: Math.max(0, t(17) * 1.5 - 0.5),
    /** Width of the head, length of the nose, weight of the jaw, height of the cheekbones: -1 to 1. */
    bones: new THREE.Vector4(t(7) * 2 - 1, t(11) * 2 - 1, t(13) * 2 - 1, t(19) * 2 - 1),
    /** 0 smoked, 1 clear, 2 amber, 3 mirrored in the stable's colours. */
    lens: of([0, 3, 1, 2, 0, 3, 1], 23),
    /** Peak of the cap: black, the cap's own colour or white. */
    peak: of([0, 1, 0, 2, 1], 29),
  };
}

export function createJockeyMaterial(jockey: JockeyProfile, u: RigUniforms): THREE.MeshStandardMaterial {
  const c = (hex: string) => new THREE.Color(hex);
  const rider = riderOf(jockey.id);
  const pal = [
    c(jockey.silkPrimary),
    c(jockey.sleeveColor ?? jockey.silkSecondary),
    c('#dcdcd8'),
    c('#0d0c0c'),
    c(rider.skin),
    c(jockey.helmetColor),
    c('#101012'),
    c('#0b1016'),
    c('#141416'),
    c('#111111'),
    c('#e6e6e2'),
  ];
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, envMapIntensity: 0.6 });
  const uSilk = { value: null as THREE.Texture | null };
  const uHasSilk = { value: 0 };
  if (jockey.silkImage) {
    const wear = (silk: SilkImage | null) => {
      if (!silk) return;
      uSilk.value = silk.texture;
      uHasSilk.value = 1;
    };
    const now = silkNow(jockey.silkImage);
    if (now) wear(now);
    else void loadSilk(jockey.silkImage).then(wear);
  }
  patch(
    mat,
    'hrs-silk-17',
    {
      ...u,
      uSilk,
      uHasSilk,
      uPal: { value: pal },
      uBones: { value: rider.bones },
      uBeard: { value: rider.beard },
      uCrop: { value: c(rider.hair) },
      uLens: { value: rider.lens },
      uPeak: { value: rider.peak === 1 ? c(jockey.helmetColor) : rider.peak === 2 ? c('#dcdcd8') : c('#101012') },
      uAlt: { value: c(jockey.silkSecondary) },
      uSleeveAlt: { value: c(jockey.sleeveSecondary ?? jockey.silkPrimary) },
      uPattern: { value: PATTERN_ID[jockey.extraSilkPattern ?? jockey.silkPattern] ?? 0 },
    },
    {
      vertexDecl: 'attribute vec3 face0, face1, face2, face3, face4; uniform float uFace[5], uOwn; uniform vec4 uBones;',
      vertex: /* glsl */ `
        // The bones of this rider's own face; cap and goggles sit on them
        if (aData.y > 3.5 && position.x > .47 && position.y > 1.94) {
          vec3 q = position; float f = smoothstep(1.95, 2.0, q.y), low = 1. - smoothstep(1.975, 2.02, q.y);
          transformed.z *= 1. + f * .07 * uBones.x + f * low * .13 * uBones.z;
          transformed.x += f * low * smoothstep(.62, .68, q.x) * .006 * uBones.z;
          float nose = exp(-dot((q - vec3(.703, 2.034, 0.)) * vec3(38., 48., 62.), (q - vec3(.703, 2.034, 0.)) * vec3(38., 48., 62.)));
          transformed += vec3(.0065, -.003, 0.) * nose * uBones.y; transformed.z *= 1. + .3 * nose * uBones.w;
          vec3 ck = (vec3(q.xy, abs(q.z)) - vec3(.655, 2.035, .055)) * vec3(34., 46., 46.);
          transformed.z += sign(q.z) * .0055 * uBones.w * exp(-dot(ck, ck));
        }
        transformed += face0 * uFace[0] + face1 * uFace[1] + face2 * uFace[2] + face3 * uFace[3] + face4 * uFace[4];
        float cloth_ = 1.0 - step(1.5, aData.y);
        float flut = sin(position.x * 26. - uTime * 34.) * sin(position.z * 19. + uTime * 21.) + .6 * sin(position.y * 31. + uTime * 27.);
        // Air gets under the jacket: it fills over the back and runs off it in slow swells
        float fill = step(aData.y, .5) * smoothstep(.15, .7, normal.y) * uSpeed;
        transformed += normal * fill * (1. - uOwn) * (.011 + .010 * sin(position.x * 13. + uTime * 15.) * (.6 + .4 * sin(uTime * 2.3)));
        transformed += normal * cloth_ * (uSpeed * (.0065 * flut + .006) * (1. + .7 * uOwn) - .014 * uOwn);`,
      fragDecl: /* glsl */ `
        uniform sampler2D uSilk; uniform float uHasSilk, uFine, uBeard, uLens; uniform vec3 uCrop, uPeak;
        uniform vec3 uPal[11]; uniform vec3 uAlt, uSleeveAlt; uniform int uPattern;
        // Thin cloth in the wind: crests run across the way it is pulled, never two alike, and travel back with the air
        float ridge_(vec3 q){ float r = 1. - abs(hrsNoise(q) * 2. - 1.); return r * r; }
        float folds(vec3 p, float s, int part, float t){
          vec3 warp = vec3(hrsNoise(p * 9. + 1.3), hrsNoise(p * 8. + 7.1), hrsNoise(p * 10. + 3.7)) * 1.3;
          vec3 q = part == 0 ? vec3(s * 15. + t, p.y * 6., p.z * 8.) : part == 1 ? vec3(p.x * 15. + t, p.y * 17., p.z * 6.) : vec3(p.x * 20., p.y * 23., p.z * 15.);
          return ridge_(q + warp) * .84 + ridge_(q * 1.9 + warp * .9 + 5.) * .16;
        }
        float star5(vec2 p, float r){ float a = atan(p.x, p.y) + 3.14159; float s = 6.28318 / 5.; float m = cos(floor(.5 + a / s) * s - a) * length(p); return smoothstep(.006, -.006, m - r * .62) * step(length(p), r * 1.25); }`,
      color: /* glsl */ `
        int part = int(vData.y + .5); float ao = vData.x / 255.0; vec3 b = vBind;
        if (part == 0 && b.y > 1.6 && b.x * .816 + b.y * .578 < 1.2) ao = max(ao, .6);
        // Seen from near the hands are the finely carved ones
        if (uFine > .5 && (abs(vData.y - 8.) < .5 || abs(vData.y - 10.) < .5)) discard;
        // Jacket and breeches meet in one clean line across the hips, whichever of the two shells lies on top
        float lap = b.y * .816 - b.x * .578;
        float waist = b.x * .816 + b.y * .578 - (part == 0 ? 0. : max(0., mix(1.36, 1.40, smoothstep(.03, .09, abs(b.z))) - lap) * 1.35);
        if ((part == 0 || part == 2) && b.y > 1.6 && waist < 1.4) part = waist > 1.118 ? 0 : 2;
        vec3 c = uPal[clamp(part, 0, 10)];
        if (part == 2 && b.y > 1.6) c *= 1. - .35 * smoothstep(1.104, 1.110, waist);
        float s = b.x * .93 + b.y * .37, z = b.z;
        if (part == 0) {
          float m = 0.0; float cs = 1.005;
          if (uPattern == 1) m = smoothstep(.45, .55, abs(fract((s - .7) * 6.2) * 2. - 1.));
          else if (uPattern == 2) m = 1. - smoothstep(.040, .046, abs((s - cs) + z * .95));
          else if (uPattern == 3) m = 1. - smoothstep(.96, 1.0, abs(s - cs) / .15 + abs(z) / .115);
          else if (uPattern == 4) { vec2 g = vec2(z, s - cs) / .105; vec2 id = floor(g + .5); m = star5((g - id) * .105, .036); }
          else if (uPattern == 5) m = smoothstep(-.002, .002, z);
          else if (uPattern == 6) m = step(.5, fract(floor((s - .7) * 11.) * .5 + floor(z * 11. + 20.) * .5));
          else if (uPattern == 7) { vec2 g = vec2(z, s) / .085; vec2 f = fract(g) - .5; m = 1. - smoothstep(.27, .31, length(f)); }
          c = mix(c, uAlt, m);
        } else if (part == 1) {
          float t = (b.y - 1.6) / .36;
          c = mix(c, uSleeveAlt, smoothstep(.48, .52, abs(fract(t * 1.6 + .1) * 2. - 1.)) * step(.5, float(uPattern == 1 || uPattern == 4 || uPattern == 2)));
        } else if (part == 5) {
          c = mix(c, uAlt, (1. - smoothstep(.015, .019, abs(z))) * .9);
        }
        if (uHasSilk > .5) {
          // The official drawing: chest and back read the jacket, both arms its left sleeve, the helmet the cap
          vec2 at = vec2(-1.);
          if (part == 0) at = vec2(.60 + (z < 0. ? .31 : .19) * clamp(z / .19, -1., 1.), mix(.17, .93, clamp((1.17 - s) / .46, 0., 1.)));
          else if (part == 1) {
            float upper = clamp((1.955 - b.y) / .25, 0., 1.), fore = clamp((b.x - .49) / .15, 0., 1.);
            vec2 mid = mix(mix(vec2(.175, .25), vec2(.105, .56), upper), vec2(.25, .765), fore * step(b.y, 1.76));
            at = mid + vec2(clamp((abs(z) - .20) / .07, -1., 1.) * -.045, 0.);
          } else if (part == 5) at = vec2(.5 + clamp(z / .10, -1., 1.) * .42, mix(.98, .06, clamp((b.y - 2.09) / .125, 0., 1.)));
          if (at.x > -.5) c = texture2D(uSilk, part == 5 ? vec2(at.x, .75 + at.y * .25) : vec2(at.x, at.y * .75)).rgb;
        }
        if (part == 0) {
          // The game's own mark: a red dot with a pale rim in the middle of the chest and of the back
          float d = length(vec2(z, s - .95));
          c = mix(c, vec3(.90, .89, .86), 1. - smoothstep(.052, .055, d));
          c = mix(c, vec3(.72, .012, .02), 1. - smoothstep(.043, .046, d));
        }
        float w1 = part <= 2 ? folds(b, s, part, uTime * uSpeed * (part == 2 ? 0. : 5.)) : hrsNoise(b * vec3(24., 24., 30.));
        // Light catches the crests, the valleys between them keep their shade
        if (part <= 1) c *= .70 + .42 * smoothstep(.05, .75, w1);
        else if (part == 2) c *= .86 + .15 * smoothstep(.0, .6, w1);
        float w2 = hrsNoise(b * 70.);
        if (part == 4) {
          // Baked face: brightness and redness of real skin, tinted per rider; stubble around the jaw
          float tone = vData.z / 127.5, red = vData.w / 127.5;
          c *= tone * (.95 + .1 * w2);
          c.gb *= mix(1.0, 2.0 - red, .55);
          float grain = hrsNoise(b * 900.) * .6 + hrsNoise(b * 380.) * .4;
          // Shaven jaw and upper lip, never the lips themselves
          float jaw_ = (1. - smoothstep(1.995, 2.022, b.y - .35 * max(0., abs(b.z) - .03))) * smoothstep(1.955, 1.972, b.y) * smoothstep(.585, .62, b.x) * (1. - smoothstep(1.12, 1.28, red));
          c = mix(c, uCrop + c * .22, jaw_ * uBeard * smoothstep(.25, .8, grain) * .8);
          // Short hair below the cap
          float nape = smoothstep(.0, .012, (b.y - 2.03) * .5 + (.585 - b.x) + .006 * (grain - .5));
          c = mix(c, uCrop * (.6 + .9 * grain), nape * smoothstep(2.0, 2.02, b.y));
          c *= 1. - .10 * hrsNoise(b * 260.);
          // White stock round the neck, tucked into the jacket
          float up_ = b.x * .85 + b.y * .53;
          if (up_ < 1.487 && b.y < 2.02) c = vec3(.74, .73, .70) * (.74 + .26 * smoothstep(.0, .5, abs(fract(up_ * 95. + w1 * .6) - .5)));
        }
        if (part == 6 && b.x > .60 && (b.y > 2.105 || b.x > .706) && b.y > 2.0) c = uPeak;
        if (part == 7) {
          // mirrored lens in the colours of the stable, brighter towards the top
          float sky_ = smoothstep(2.062, 2.100, b.y + .10 * abs(z));
          float streak = smoothstep(.0, .3, sin((b.y - z * .55) * 95. + 1.)) * .5;
          if (uLens > .5 && uLens < 1.5) { if (streak < .47 || abs(z) > .060) discard; c = vec3(.50, .53, .55); }
          else c = uLens < .5 ? mix(vec3(.010, .012, .015), vec3(.07, .085, .10), sky_) : uLens < 2.5 ? mix(vec3(.20, .055, .006), vec3(.55, .27, .04), sky_) : mix(mix(uPal[5], uAlt, .35) * .16, mix(uPal[5], uAlt, .35) * .7 + .06, sky_);
        }
        if (part == 8) {
          // Creased pale leather: worn light on the ridges, dark in the folds
          float fold = abs(hrsNoise(b * vec3(46., 70., 58.)) * 2. - 1.) * .65 + abs(hrsNoise(b * 135. + 3.) * 2. - 1.) * .35;
          c = mix(vec3(.17, .155, .14), vec3(.52, .495, .455), smoothstep(.02, .5, fold));
          c *= .8 + .4 * hrsNoise(b * 420.);
        }
        if (part == 9) {
          float out_ = vData.z / 255. * 180.;
          c = out_ < 10. ? vec3(.008) : out_ < 26. ? mix(vec3(.16, .085, .035), vec3(.05, .025, .012), smoothstep(19., 26., out_)) : vec3(.66, .62, .58);
        } else if (part == 11) c = vec3(.70, .66, .56) * (.62 + .38 * smoothstep(.0, .22, abs(fract(z * 128.) - .5)));
        c *= mix(.42, 1.0, smoothstep(.08, .9, ao));
        float splat = hrsGrime(b, uDirt * (part == 7 ? .2 : .75) * smoothstep(-.3, .6, b.x), length(vViewPosition)) * smoothstep(1., 2.6, length(vViewPosition));
        c = mix(c, mix(vec3(.23, .165, .10), vec3(.10, .072, .048), uWet), splat * .7);
        c *= 1. - .22 * uWet * step(float(part), 2.5);
        diffuseColor.rgb = c;`,
      rough: /* glsl */ `
        if (part <= 1) roughnessFactor = .60; else if (part == 2) roughnessFactor = .84; else if (part == 3) roughnessFactor = .30;
        else if (part == 4) roughnessFactor = .55; else if (part == 5) roughnessFactor = .34; else if (part == 7) roughnessFactor = .06; else if (part == 9) roughnessFactor = .05; else if (part == 11) roughnessFactor = .25; else if (part == 8) roughnessFactor = .46 + .16 * w2; else roughnessFactor = .5;`,
      normal: /* glsl */ `
        float vd = length(vViewPosition);
        float hg = (part <= 1 ? w1 * (part == 1 ? .0060 : .0078) + hrsNoise(vBind * 620.) * .00022 : part == 2 ? w1 * .0034 + hrsNoise(vBind * 700.) * .0002 : part == 3 ? w1 * .0015 : part == 8 ? (abs(hrsNoise(vBind * vec3(46., 70., 58.)) * 2. - 1.) * .65 + abs(hrsNoise(vBind * 135. + 3.) * 2. - 1.) * .35) * .0032 : 0.);
        // Two cloths of different make meet at the waist: no step between their folds, or the seam sparkles
        if (part == 0 || part == 2) hg *= smoothstep(.0, .014, abs(waist - 1.118));
        normal = hrsBump(normal, -vViewPosition, hg, 1. - smoothstep(6., 18., vd));`,
      emissive: /* glsl */ `
        // The gloves in front of the lens face away from the sun: sky light along the knuckles keeps their creases readable
        if (part == 8) {
          float skyward = .5 + .5 * dot(normalize(normal), normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz));
          float edge = pow(1. - clamp(dot(normalize(normal), normalize(vViewPosition)), 0., 1.), 2.5);
          outgoingLight += (vec3(.007, .007, .008) + diffuseColor.rgb * .35) * (skyward * skyward + edge) * (1. - smoothstep(1., 2.5, vd));
        }`,
    }
  );
  return mat;
}

/* ------------------------------------------------------------------ TACK */

/** `reins` are the bones the reins hang on: through the rider's own eyes finer ones are drawn. */
export function createLeatherMaterial(accentHex: string, bridleHex: string, u: RigUniforms, reins: number[] = []): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, envMapIntensity: 0.55, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  patch(
    mat,
    `hrs-leather-8-${reins.join()}`,
    { ...u, uAccent: { value: new THREE.Color(accentHex) }, uBridle: { value: new THREE.Color(bridleHex) } },
    {
      vertexDecl: `varying float vRein; uniform float uBreath;${FLEX}`,
      // Only the rein on this side of the neck is lifted off it: the far one stays hidden behind
      project: onTop('vRein > .05 && aData.x < .5 ? .14 * smoothstep(-.3, .25, dot(modelMatrix[2].xyz, cameraPosition - modelMatrix[3].xyz) * sign(position.z)) : aData.x > 2.5 && aData.x < 3.5 ? .035 : aData.x > 1.5 && aData.x < 2.5 && position.x < .9 ? .014 : aData.x > .5 && aData.x < 1.5 ? .009 : position.x < .5 ? .030 : .010'),
      vertex: `${RIDE_ON_SKIN}
        vRein = 0.; ${reins.map((b) => `vRein += dot(skinWeight, vec4(equal(skinIndex, vec4(${b}.))));`).join(' ')}`,
      fragDecl: 'uniform vec3 uAccent, uBridle; uniform float uOwn; varying float vRein;',
      color: /* glsl */ `
        int part = int(vData.x + .5); vec3 c = uBridle;
        if (part == 1) c = vec3(.82, .82, .80); else if (part == 2) c = uAccent; else if (part == 3) c = vec3(.50, .49, .47) * (.75 + .35 * hrsNoise(vBind * 210.)); else if (part == 4) c = vec3(.010, .006, .005); else if (part == 5) c = vec3(.020, .015, .013); else if (part == 6) c = vec3(.006, .005, .005);
        float glint = 0.;
        if (part == 4) {
          // A big brown eye: the pupil a lying oval, a paler rim, a thin line of white in the corner
          vec2 e = (vBind.xy - vec2(1.366, 1.631)) / .0195; float d = length(e * vec2(.92, 1.));
          float fibre = hrsNoise(vec3(atan(e.y, e.x) * 9., d * 3., 1.));
          c = mix(vec3(.060, .022, .008), vec3(.020, .008, .004), smoothstep(.35, .85, d)) * (.6 + .8 * fibre);
          c = mix(vec3(.0025, .003, .005), c, smoothstep(.75, 1.05, length((e - vec2(0., .04)) * vec2(1.55, 2.9))));
          c = mix(c, vec3(.32, .26, .22), smoothstep(.90, 1.0, abs(e.x)) * .55);
          glint = 1. - smoothstep(.10, .20, length((e - vec2(.22, .34)) * vec2(1., 1.5)));
          glint = max(glint, .16 * smoothstep(.15, .6, e.y) * (1. - smoothstep(.62, .9, d)));
        }
        if (uOwn > .5 && vRein > .004) discard;
        c *= .8 + .35 * hrsNoise(vBind * 80.);
        // The reins: brown leather at the bit, dimpled black rubber where the hands hold them
        if (part == 0 && vRein > .05) {
          float grip_ = smoothstep(1.18, 1.12, vBind.x);
          c = mix(vec3(.046, .023, .013) * (.7 + .5 * hrsNoise(vBind * 46.)), vec3(.014, .013, .013) * (.6 + .9 * step(.45, hrsNoise(vBind * 330.))), grip_);
        }
        // Worn edges and a line of stitching on the straps
        if (part == 0 && vBind.x > .5) c += .018 * smoothstep(.62, .9, hrsNoise(vBind * vec3(60., 60., 25.)));
        // The saddle: one piece of black calf, finely grained
        if (part == 0 && vBind.x < .5) c = vec3(.016, .014, .013) * (.75 + .5 * hrsNoise(vBind * 320.));
        diffuseColor.rgb = c;`,
      emissive: 'outgoingLight += vec3(.75, .82, .9) * glint * (part == 4 ? 1. : 0.);',
      rough: 'roughnessFactor = part == 5 ? .38 : part == 4 ? .04 : part == 3 ? .30 : part == 1 ? .8 : vRein > .05 ? .74 : vBind.x < .5 ? .62 : .52;\n',
      normal: 'if (part == 3) metalnessFactor = .9;',
    }
  );
  return mat;
}

/** Lets the shaft of a whip bend away from the hand: `from` the grip along `along`, stiff at first and soft at the tip. */
export function makeFlexible<T extends THREE.Material>(mat: T, u: { uGrip: { value: THREE.Vector3 }; uShaft: { value: THREE.Vector3 }; uFlex: { value: THREE.Vector3 } }): T {
  const before = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uGrip, uShaft, uFlex;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n { float reach = max(0., dot(position - uGrip, uShaft)) / .6; transformed += uFlex * reach * reach; }');
  };
  mat.customProgramCacheKey = () => `${key}-flex`;
  return mat;
}

const clothTexCache = new Map<string, THREE.CanvasTexture>();

function contrastText(hex: string): string {
  const c = new THREE.Color(hex);
  return c.r * 0.35 + c.g * 0.55 + c.b * 0.1 > 0.32 ? '#101014' : '#ffffff';
}

/** Number cloth: u runs tail→withers, v runs right flank→spine→left flank */
export function createNumberClothTexture(num: number, hex: string, trimHex: string, mirrored = false): THREE.CanvasTexture {
  const key = `${num}_${hex}_${trimHex}_${mirrored}`;
  const hit = clothTexCache.get(key);
  if (hit) return hit;
  const W = 256;
  const H = 512;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  g.fillStyle = hex;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(0,0,0,0.10)';
  g.lineWidth = 1;
  for (let i = -H; i < W; i += 14) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + H, H);
    g.moveTo(i + H, 0);
    g.lineTo(i, H);
    g.stroke();
  }
  g.strokeStyle = trimHex;
  g.lineWidth = 12;
  g.strokeRect(6, 6, W - 12, H - 12);
  const label = (v: number, rot: number) => {
    g.save();
    g.translate(W * 0.30, (1 - v) * H);
    g.rotate(rot);
    if (mirrored) g.scale(-1, 1);
    g.fillStyle = contrastText(hex);
    g.font = '900 118px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(num), 0, 4);
    g.restore();
  };
  label(0.15, 0);
  label(0.85, Math.PI);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  clothTexCache.set(key, tex);
  return tex;
}

export function createClothMaterial(map: THREE.Texture, u: RigUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.78, side: THREE.DoubleSide });
  patch(mat, 'hrs-cloth-3', { ...u }, {
    vertexDecl: `uniform float uBreath;${FLEX}`,
    project: onTop('.012'),
    vertex: RIDE_ON_SKIN + 'transformed += normal * uSpeed * .006 * smoothstep(.5, 0., min(uv.y, 1. - uv.y) * 2.6) * sin(uTime * 26. + position.x * 18.);',
    fragDecl: '',
    color: 'diffuseColor.rgb *= .85 + .2 * hrsNoise(vBind * 60.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.23,.165,.10), hrsGrime(vBind, uDirt * .7, length(vViewPosition)) * .7);',
  });
  return mat;
}

/** Blinker hood (eye cups open) or leg wraps */
export function createHoodMaterial(hex: string, accentHex: string, u: RigUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide });
  patch(
    mat,
    'hrs-hood-4',
    { ...u, uCol: { value: new THREE.Color(hex) }, uAccent: { value: new THREE.Color(accentHex) } },
    {
      project: onTop('.006'),
      fragDecl: 'uniform vec3 uCol, uAccent;',
      color: /* glsl */ `
        float ed = distance(vBind.xy, vec2(1.372, 1.631));
        if (ed < .036) discard;
        float earD = distance(vec3(vBind.xy, abs(vBind.z)), vec3(1.205, 1.80, .07)); if (earD < .05) discard;
        vec3 c = mix(uCol, mix(uCol * .45, uAccent, .22), 1. - smoothstep(.041, .045, ed));
        c = mix(c, uAccent, 1. - smoothstep(.010, .013, abs(vBind.z)));
        diffuseColor.rgb = c * (.82 + .3 * hrsNoise(vBind * 90.));`,
    }
  );
  return mat;
}

export function createWrapMaterial(hex: string, accentHex: string, u: RigUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  patch(
    mat,
    'hrs-wrap-2',
    { ...u, uCol: { value: new THREE.Color(hex) }, uAccent: { value: new THREE.Color(accentHex) } },
    {
      fragDecl: 'uniform vec3 uCol, uAccent;',
      color: /* glsl */ `
        float yy = vBind.y; vec3 c = mix(uCol, uAccent, step(.455, yy));
        c *= .8 + .25 * smoothstep(.1, .3, fract(yy * 26. + atan(vBind.z, vBind.x) * .16));
        c = mix(c, vec3(.23, .165, .10), hrsGrime(vBind, uDirt, length(vViewPosition)) * .85);
        diffuseColor.rgb = c;`,
    }
  );
  return mat;
}

/* ------------------------------------------------------------------ HAIR */

let strandTex: THREE.DataTexture | null = null;

/**
 * Light on hair does not shine off a surface but off thousands of round threads: a pale band across the locks where
 * the thread stands square to the light, and a deeper one in the colour of the hair a little further down.
 */
export const HAIR_SHINE = /* glsl */ `
  vec3 threadShine(vec3 normal, vec3 thread, vec3 tone, float strand) {
    #if NUM_DIR_LIGHTS > 0
      thread = normalize(thread + normal * (strand - .5) * .5);
      vec3 half_ = normalize(directionalLights[0].direction + normalize(vViewPosition));
      float c = dot(thread, half_), d = dot(normalize(thread - normal * .16), half_);
      float lit = smoothstep(-.15, .5, dot(normal, directionalLights[0].direction));
      return directionalLights[0].color * lit * (vec3(.010, .0095, .009) * pow(max(0., 1. - c * c), 46.) + (tone * .42 + .0008) * pow(max(0., 1. - d * d), 11.)) * (.12 + 2.1 * strand * strand);
    #else
      return vec3(0.);
    #endif
  }
  vec3 hairShine(vec3 normal, vec2 along, vec3 tone, float strand) {
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 ux = dFdx(along), uy = dFdy(along);
    vec3 thread = px * uy.x - py * ux.x; float size = length(thread);
    return size < 1e-9 ? vec3(0.) : threadShine(normal, thread / size, tone, strand);
  }`;

function getStrandTexture(): THREE.DataTexture {
  if (strandTex) return strandTex;
  const W = 512;
  const H = 256;
  const data = new Uint8Array(W * H * 4);
  let seed = 11;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const alpha = new Float32Array(W * H);
  const lum = new Float32Array(W * H).fill(0.55);
  for (let col = 0; col < 4; col++) {
    const x0 = col * 128;
    for (let s = 0; s < 118; s++) {
      const bx = 8 + rnd() * 112;
      const bend = (rnd() - 0.5) * 34;
      const len = 0.55 + rnd() * 0.45;
      const w = 0.8 + rnd() * 1.7;
      const l = 0.35 + rnd() * 0.65;
      for (let y = 0; y < H * len; y++) {
        const t = y / (H * len);
        const cx = bx + (64 - bx) * t * t * 0.35 + bend * t * t;
        const hw = w * (1 - t * 0.75);
        for (let x = Math.max(0, Math.floor(cx - hw)); x <= Math.min(127, Math.ceil(cx + hw)); x++) {
          const i = y * W + x0 + x;
          const a = Math.max(0, 1 - Math.abs(x - cx) / (hw + 0.5));
          if (a > 0.15) lum[i] = l;
          alpha[i] = Math.max(alpha[i], Math.min(1, a * 1.7));
        }
      }
    }
  }
  for (let i = 0; i < W * H; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = lum[i] * 255;
    data[i * 4 + 3] = alpha[i] * 255;
  }
  strandTex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  strandTex.generateMipmaps = true;
  strandTex.minFilter = THREE.LinearMipmapLinearFilter;
  strandTex.magFilter = THREE.LinearFilter;
  strandTex.needsUpdate = true;
  return strandTex;
}

export function createHairMaterial(horse: HorseProfile, u: RigUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: getStrandTexture(),
    roughness: 0.72,
    side: THREE.DoubleSide,
    alphaTest: 0.34,
    alphaToCoverage: true,
    // The strands' alpha is for the coverage only: left in the picture, the page behind the canvas shines through the hair
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    envMapIntensity: 0.4,
  });
  // Under the lens the hair marks its pixels too, by what it covers
  Object.defineProperty(mat, 'blendDstAlpha', { get: () => (HORSES_STAY_SHARP.value ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor), set: () => {} });
  patch(
    mat,
    'hrs-hair-12',
    { ...u, uHair: { value: maneColor(horse) } },
    {
      vertexDecl: 'uniform float uOwn; varying vec3 vThread;',
      // Which way the hair runs, bending with the bones: taken from the flat pieces of a card the shine would jump from piece to piece
      project: /* glsl */ `
        vec3 run = tail > .5 ? vec3(mix(-.06, -.72, smoothstep(1.05, 1.44, position.y)), -1., 0.) : vec3(-.25, -1., sign(position.z) * .25);
        #ifdef USE_SKINNING
          run = (bindMatrixInverse * skinMatrix * bindMatrix * vec4(run, 0.)).xyz;
        #endif
        vThread = (modelViewMatrix * vec4(run, 0.)).xyz;`,
      vertex: /* glsl */ `
        float r = aData.x / 255., rnd = aData.y / 255. * 6.283, tail = aData.z / 255.;
        float k = r * r;
        // A well kept tail is a full one: the locks stand off from the dock and part towards the tips
        if (tail > .5) {
          float mid = mix(mix(-.965, -.95, smoothstep(.82, 1.08, position.y)), -.80, smoothstep(1.08, 1.42, position.y));
          float full = 1. + .85 * smoothstep(1.40, 1.05, position.y) * (.75 + .5 * sin(rnd * 5.) * .5);
          transformed.xz = vec2(mid + (position.x - mid) * full, position.z * full * 1.1);
          transformed.y -= .07 * r * r;
        }
        float gust = sin(uTime * (9. + rnd) + rnd * 3. - r * 4.) ;
        vec3 mv = vec3(-.070, .042, .0) * (1. - tail) + vec3(-.05, .05, 0.) * tail;
        // Seen from the saddle the mane lies along the crest instead of whipping at the lens
        float lens = distance((modelMatrix * vec4(position, 1.)).xyz, cameraPosition);
        k *= mix(.22, 1., smoothstep(1.0, 2.4, lens));
        // The rider's own view has loose locks of its own
        if (uOwn > .5 && tail < .5) transformed = vec3(0., 1.4, 0.);
        transformed += k * uSpeed * (mv * (1.0 + .35 * gust) + vec3(0., .022 * sin(6.2832 * uPhase + rnd), .030 * gust));
        // The neck swells and turns under the mane: the locks ride on it, not in it
        transformed.z += sign(position.z) * r * (1. - tail) * .016;
        transformed += k * (1. - uSpeed) * vec3(.006 * sin(uTime * 1.3 + rnd), 0., .010 * sin(uTime * 1.1 + rnd));`,
      fragDecl: 'uniform vec3 uHair; varying vec3 vThread; float hStrand;',
      after: HAIR_SHINE,
      keepAlpha: true,
      color: /* glsl */ `
        float lum = diffuseColor.r; float r = vData.x / 255.;
        // Up close every card splits into single hairs
        float lensNear = 1. - smoothstep(.9, 2.6, length(vViewPosition));
        float hairs = hrsNoise(vec3(vMapUv.x * 72. + sin(vMapUv.y * 5. + vData.y) * .8, vMapUv.y * 1.6, vData.y)) * .7 + hrsNoise(vec3(vMapUv.x * 190., vMapUv.y * 2.4, 7.)) * .3;
        diffuseColor.a *= mix(1., smoothstep(.16 + .20 * r, .32 + .20 * r, hairs) * 1.3, lensNear);
        // Locks that start further down grow out of the others hair by hair, not with a straight edge
        if (vData.z > 127.) diffuseColor.a *= (1.35 + .5 * r) * smoothstep(0., .07, r - .16 * hrsHash(vec3(floor(vMapUv.x * 420.), vData.y, 3.)));
        lum *= mix(1., .55 + .9 * hairs, lensNear);
        // From afar the single hairs are gone, the locks are not
        lum *= mix(.62 + .95 * smoothstep(.3, .75, hrsNoise(vec3(vMapUv.x * 26., vMapUv.y * 2.2, vData.y * .7))), 1., lensNear);
        hStrand = clamp(lum * .7 + hairs * .5, 0., 1.);
        // Deep shade at the roots, single sun-bleached hairs towards the tips
        diffuseColor.rgb = uHair * (.22 + .95 * lum) * (.40 + .60 * r) + vec3(.002, .0013, .001) * lum;
        diffuseColor.rgb += (uHair * .45 + vec3(.003, .0018, .001)) * r * r * smoothstep(.55, .95, hrsNoise(vec3(vMapUv.x * 300., vMapUv.y * 1.5, vData.y)));`,
      // Cards borrow the body's normal so hair shades as one mass instead of flat strips
      normal: 'normal = normalize(vNormal);',
      emissive: '// Round threads do not gleam like a surface: their own shine takes the place of it\n outgoingLight -= .85 * (reflectedLight.directSpecular + reflectedLight.indirectSpecular); outgoingLight += threadShine(normal, normalize(vThread), uHair, hStrand);',
    }
  );
  return mat;
}
