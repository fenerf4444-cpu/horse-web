import * as THREE from 'three';
import concreteUrl from '../../assets/race/concrete_d.jpg?url';
import dirtColorUrl from '../../assets/race/dirt_d.jpg?url';
import dirtNormalUrl from '../../assets/race/dirt_n.jpg?url';
import turfColorUrl from '../../assets/race/turf_d.jpg?url';
import turfNormalUrl from '../../assets/race/turf_n.jpg?url';
import { SurfaceType } from '../../types/game';
import { TrackGeometryEngine } from '../TrackGeometryEngine';

export const INNER_COURSE_GAP = 3.6;
export const INNER_COURSE_WIDTH = 13;

/** Noise and shade shared by the ground and the blades of grass that stand on it, so that the two always agree. */
export const GROUND_GLSL = /* glsl */ `
        float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float gNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + 1.0), f.x), f.y);
        }
        vec3 gTreeShade(vec2 p, float lat, float n1) {
          float reach = smoothstep(uHalfW * 0.15, uHalfW * 1.05, abs(lat + (n1 - 0.5) * 7.0)) * (1.0 - smoothstep(uHalfW + 16.0, uHalfW + 46.0, abs(lat)));
          float crown = gNoise(p * 0.092 + 3.0) * 0.72 + gNoise(p * 0.62) * 0.28;
          float leaves = gNoise(p * 2.1) * 0.6 + gNoise(p * 5.3) * 0.4;
          float shade = smoothstep(0.44, 0.56, crown + (leaves - 0.5) * 0.24) * (0.8 + 0.2 * smoothstep(0.75, 0.55, leaves)) * reach * uShade * (1.0 - uWet);
          return mix(vec3(1.0), vec3(0.46, 0.52, 0.56), shade);
        }
        /** Where many fields have galloped the sward wears thin: x = how tired the grass is, y = how much bare earth shows. */
        vec2 gWorn(vec2 p, float lat, float n2) {
          float rail = smoothstep(uHalfW * 0.35, -uHalfW * 0.75, lat) * smoothstep(-uHalfW + 0.1, -uHalfW + 0.7, lat);
          float broad = gNoise(p * vec2(0.13, 0.27) + 51.0) * 0.55 + gNoise(p * vec2(0.47, 0.83) + 13.0) * 0.45;
          float torn = gNoise(p * vec2(1.9, 3.1) + 5.0) * 0.5 + gNoise(p * 5.7) * 0.3 + n2 * 0.2;
          float much = smoothstep(0.46, 0.78, broad + rail * 0.20);
          return vec2(much * (0.35 + 0.65 * rail), smoothstep(0.50, 0.70, torn + (much - 0.5) * 0.42) * much * (0.12 + 0.88 * rail));
        }
        vec3 gCloudShade(vec2 p) {
          if (uClouds.y < 0.01) return vec3(1.0);
          vec2 cq = p * 0.0075 + uClouds.xz;
          float cloud = smoothstep(0.50, 0.68, gNoise(cq) * 0.62 + gNoise(cq * 2.3 + 4.0) * 0.26 + gNoise(cq * 6.1) * 0.12);
          return mix(vec3(1.0), vec3(0.60, 0.66, 0.74), cloud * uClouds.y);
        }`;

export interface GroundUniforms {
  uWet: { value: number };
  /** 0..1 of fresh snow lying on the ground. */
  uSnowy: { value: number };
  /** x = length of ground already run over, y = arc position of the leader, z = mean lateral, w = spread. */
  uPack: { value: THREE.Vector4 };
  /** Ground covered while the shutter is open, in metres: smears the grain along the gallop. */
  uMotion: { value: THREE.Vector2 };
  /** Floodlights whose light the ground throws back at night. */
  uLamps: { value: THREE.Vector3[] };
  uLampOn: { value: number };
  uHalfW: { value: number };
  uLush: { value: number };
  uShade: { value: number };
  uDry: { value: number };
  /** Shadows of drifting clouds: x, z = how far they have travelled, y = how dark they are. */
  uClouds: { value: THREE.Vector3 };
}

/**
 * One mesh for the whole hippodrome floor. Rows follow the oval, so banking, racing surface, inner course,
 * apron and fields share a single draw call and never z-fight.
 */
export function createGround(params: {
  track: TrackGeometryEngine;
  surface: SurfaceType;
  loadTexture: (url: string, srgb: boolean) => THREE.Texture;
  dryField: number;
  /** 1 in daylight; floodlights and rain clouds leave less of the green. */
  lush: number;
  /** How sharply the trees along the course throw their shade on the grass, 0 under cloud and at night. */
  shade: number;
  apronFrom: number;
  apronTo: number;
}): { mesh: THREE.Mesh; uniforms: GroundUniforms } {
  const { track, surface, loadTexture } = params;
  const halfW = track.config.trackWidth * 0.5;
  const R = track.turnRadius;
  const lats = [
    -R,
    -R * 0.6,
    -halfW - INNER_COURSE_GAP - INNER_COURSE_WIDTH - 4,
    -halfW - 2,
    -halfW,
    -halfW * 0.5,
    0,
    halfW * 0.5,
    halfW,
    halfW + 3,
    halfW + 16,
    halfW + 60,
    halfW + 260,
    halfW + 1000,
  ].sort((a, b) => a - b);
  const columns = 288;
  const pos: number[] = [];
  const nor: number[] = [];
  const trk: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= columns; i++) {
    const s = (i / columns) * track.lapLength;
    const c = track.sampleCenterline(s === track.lapLength ? 0 : s);
    const bank = track.getTurnBankFactor(s);
    for (const lat of lats) {
      const across = THREE.MathUtils.clamp((lat + halfW) / (2 * halfW), 0, 1);
      const settle = lat > halfW ? 1 - THREE.MathUtils.smoothstep(lat, halfW + 3, halfW + 60) : 1;
      pos.push(c.x + c.normalX * lat, bank * across * 0.28 * settle, c.z + c.normalZ * lat);
      nor.push(0, 1, 0);
      trk.push(lat, s);
    }
  }
  const n = lats.length;
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j;
      idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aTrack', new THREE.Float32BufferAttribute(trk, 2));
  geo.setIndex(idx);

  const uniforms = {
    uWet: { value: 0 },
    uSnowy: { value: 0 },
    uPack: { value: new THREE.Vector4(-10, 0, 0, 1) },
    uMotion: { value: new THREE.Vector2() },
    uLamps: { value: Array.from({ length: 4 }, () => new THREE.Vector3(0, 31, 1e4)) },
    uLampOn: { value: 0 },
    uClouds: { value: new THREE.Vector3() },
    tTurf: { value: loadTexture(turfColorUrl, true) },
    tTurfN: { value: loadTexture(turfNormalUrl, false) },
    tDirt: { value: loadTexture(dirtColorUrl, true) },
    tDirtN: { value: loadTexture(dirtNormalUrl, false) },
    tConcrete: { value: loadTexture(concreteUrl, true) },
    uHalfW: { value: halfW },
    uInner: { value: new THREE.Vector2(-halfW - INNER_COURSE_GAP - INNER_COURSE_WIDTH, -halfW - INNER_COURSE_GAP) },
    uSurface: { value: surface === 'turf' ? 0 : surface === 'dirt' ? 1 : 2 },
    uFinish: { value: track.finishArcS },
    uApron: { value: new THREE.Vector2(params.apronFrom, params.apronTo) },
    uDry: { value: params.dryField },
    uLush: { value: params.lush },
    uShade: { value: params.shade },
    uLap: { value: track.lapLength },
  };

  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aTrack; varying vec2 vTrack; varying vec3 vWPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTrack = aTrack; vWPos = (modelMatrix * vec4(position, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D tTurf, tTurfN, tDirt, tDirtN, tConcrete;
        uniform float uSnowy, uWet, uHalfW, uSurface, uFinish, uDry, uLush, uShade, uLap; uniform vec2 uInner, uApron; uniform vec4 uPack; uniform vec2 uMotion; uniform vec3 uLamps[4], uClouds; uniform float uLampOn;
        varying vec2 vTrack; varying vec3 vWPos;
        ${GROUND_GLSL}
        float gBand(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
        vec3 gTurf(vec2 p, vec2 dx, vec2 dy, float macro) {
          vec3 a = textureGrad(tTurf, p * 0.42, dx * 0.42, dy * 0.42).rgb;
          vec3 b = textureGrad(tTurf, vec2(p.y, -p.x) * 0.093, dx.yx * 0.093, dy.yx * 0.093).rgb;
          return a * mix(vec3(0.72), b * 5.2, 0.55) * (0.78 + 0.4 * macro);
        }
        /** Hoof cups scattered over trodden ground: xy = slope, z = depth. */
        vec3 gHoof(vec2 p, float amount) {
          vec3 r = vec3(0.0);
          vec2 id = floor(p);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 c = id + vec2(float(x), float(y));
            float k = gHash(c);
            if (k > amount) continue;
            vec2 d = p - c - vec2(gHash(c + 3.7), gHash(c + 9.1));
            float a = gHash(c + 5.3) * 0.9 - 0.45;
            d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d / vec2(0.31, 0.24);
            float l = length(d) + (gNoise(p * 11.0) - 0.5) * 0.55;
            float wall = smoothstep(1.0, 0.72, l) * smoothstep(0.45, 0.72, l);
            r.xy += d / max(l, 0.05) * (wall - 0.45 * smoothstep(1.35, 1.1, l) * smoothstep(0.95, 1.1, l));
            r.z = max(r.z, smoothstep(0.95, 0.6, l));
          }
          return r;
        }
        vec3 gN;  float gRough; float gGrass;`
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        {
          float lat = vTrack.x, s = vTrack.y;
          vec2 p = vWPos.xz, dx = dFdx(p), dy = dFdy(p);
          float px = max(length(dx), length(dy));
          float still = 1.0 - 0.75 * smoothstep(0.02, 0.12, length(uMotion));
          if (dot(dx, uMotion) * dot(dx, uMotion) > dot(dy, uMotion) * dot(dy, uMotion)) dx += uMotion * sign(dot(dx, uMotion)); else dy += uMotion * sign(dot(dy, uMotion));
          float n1 = gNoise(p * 0.11), n2 = gNoise(p * 0.9), n3 = gNoise(p * 0.021);
          float edge = (gNoise(p * 2.3) - 0.5) * 0.35 + (n2 - 0.5) * 0.3;
          float w = 0.05 + px;
          float course = gBand(lat, -uHalfW, uHalfW, 0.02 + px);
          float courseSoft = gBand(lat + edge * step(uHalfW - 1.2, abs(lat)), -uHalfW - 0.25, uHalfW + 0.25, w);
          float inner = gBand(lat + edge, uInner.x, uInner.y, w);
          float isDirt = uSurface < 0.5 ? 0.0 : courseSoft;
          float apron = smoothstep(uHalfW + 2.4 - px, uHalfW + 2.6 + px, lat) * step(lat, uHalfW + 46.0)
            * gBand(s, uApron.x, uApron.y, 0.2 + px);

          // ---- turf with mowing bands -----------------------------------------------------------------
          float macro = n1 * 0.55 + n3 * 0.45;
          vec3 turf = gTurf(p, dx, dy, macro);
          float raceTurf = uSurface < 0.5 ? course : inner;
          float mowS = smoothstep(-0.12, 0.12, sin(s * 0.3491) * 1.0);
          float mowL = smoothstep(-0.1, 0.1, sin(lat * 0.9));
          float mow = mix(0.5 + 0.5 * sin(p.x * 0.16) * sin(p.y * 0.16), abs(mowS - mowL * 0.45), raceTurf);
          turf = mix(vec3(dot(turf, vec3(0.3, 0.6, 0.1))), turf, 0.86) * 0.78;
          turf *= mix(0.84, 1.15, mow) * mix(vec3(1.0), vec3(1.04, 1.06, 0.92), raceTurf);
          // Well-watered racing turf: deep green, also under a low yellow sun
          turf *= mix(vec3(0.84, 0.84, 0.80), vec3(0.82, 0.86, 0.84), raceTurf) * uLush;
          float straw = smoothstep(0.45, 0.85, n3 * 0.6 + n1 * 0.4) * uDry * 0.20 * (1.0 - raceTurf);
          turf = mix(turf, vec3(0.36, 0.30, 0.17) * (0.6 + turf.g * 2.2), straw);
          // Racing turf is watered and rolled: it holds its green even under an orange sky
          turf *= mix(vec3(0.62, 0.90, 0.52), vec3(0.80, 0.94, 0.52), raceTurf);
          vec2 worn = gWorn(p, lat, n2) * raceTurf * (uSurface < 0.5 ? 1.0 : 0.3);
          turf = mix(turf, vec3(dot(turf, vec3(0.3, 0.6, 0.1))) * vec3(1.26, 1.10, 0.60), worn.x * 0.62);
          turf = mix(turf, vec3(0.165, 0.122, 0.078) * (0.55 + 0.9 * gNoise(p * 9.0)), worn.y * 0.72);
          // Off the course nobody waters or rolls: clover, tired patches and long tufts, no two metres the same
          float wild = 1.0 - raceTurf;
          float tuft = gNoise(p * 1.55) * 0.5 + gNoise(p * 4.3 + 9.0) * 0.5;
          float clover = smoothstep(0.52, 0.72, gNoise(p * 0.34 + 21.0) * 0.6 + n2 * 0.4);
          float tired = smoothstep(0.50, 0.78, gNoise(p * 0.17 + 40.0) * 0.55 + gNoise(p * 1.1 + 3.0) * 0.45);
          turf = mix(turf, vec3(dot(turf, vec3(0.3, 0.6, 0.1))) * vec3(1.16, 1.12, 0.62), wild * (0.18 + 0.34 * tired));
          turf = mix(turf, turf * vec3(0.66, 0.86, 0.72), wild * clover * 0.7);
          turf *= 1.0 + wild * (tuft - 0.5) * 0.62 * clamp(1.0 - px * 5.0, 0.0, 1.0);
          turf = mix(turf, vec3(0.20, 0.15, 0.10) * (0.7 + 0.6 * tuft), wild * smoothstep(0.80, 0.90, gNoise(p * 0.42 + 60.0) * 0.75 + tuft * 0.25) * 0.55);
          vec2 tn = textureGrad(tTurfN, p * 0.42, dx * 0.42, dy * 0.42).xy * 2.0 - 1.0;

          // ---- harrowed sand --------------------------------------------------------------------------
          // Behind the leader the trodden look grows over a whole field's length, in patches, so no edge ever crosses the track
          float since = mod(uPack.y - s, uLap);
          float patchy = (gNoise(p * 0.23) * 0.6 + gNoise(p * 0.71) * 0.4 - 0.5);
          float ran = smoothstep(0.0, 26.0, since + patchy * 22.0) * (1.0 - smoothstep(uPack.x - 34.0, uPack.x, since + patchy * 16.0))
            * exp(-pow((lat + patchy * 3.0 - uPack.z) / max(1.5, uPack.w), 2.0));
          vec3 da = textureGrad(tDirt, p * 0.36, dx * 0.36, dy * 0.36).rgb;
          vec3 db = textureGrad(tDirt, p.yx * 0.071, dx.yx * 0.071, dy.yx * 0.071).rgb;
          vec3 dirt = da * mix(vec3(1.0), db * 3.6, 0.5) * mix(vec3(1.05, 0.98, 0.88), vec3(0.86, 0.84, 0.82), step(1.5, uSurface));
          // Racecourse sand is washed and screened: a pale grey brown, not red earth
          dirt = mix(dirt, vec3(dot(dirt, vec3(0.34, 0.52, 0.14))) * vec3(1.16, 1.05, 0.90), 0.55) * 1.14;
          dirt *= 0.82 + 0.34 * macro;
          float wob = (gNoise(vec2(s * 0.09, floor(lat / 2.6))) - 0.5) * 0.9;
          // No two passes of the harrow leave the same comb
          float hx = (lat + wob + (gNoise(vec2(lat * 3.0, s * 0.35)) - 0.5) * 0.16 + (gNoise(p * 1.3) - 0.5) * 0.10) * mix(23.0, 34.0, gNoise(vec2(floor(lat / 2.6) * 3.7, s * 0.03)));
          float ridgeFade = clamp(1.0 - px * 6.5, 0.0, 1.0) * (1.0 - ran * 0.85) * (uSurface > 1.5 ? 0.25 : 1.0);
          // The harrow never bites evenly: its rows fade out and come back, and loose sand lies over them.
          float bite = smoothstep(0.32, 0.68, gNoise(vec2(lat * 0.55, s * 0.16)) * 0.6 + gNoise(p * 1.7) * 0.4);
          ridgeFade *= mix(0.25 + 0.75 * bite, 0.75 + 0.25 * bite, uWet);
          float ridge = sin(hx) * (0.6 + 0.8 * gNoise(vec2(lat * 5.0, s * 1.3)));
          float passBand = smoothstep(0.75, 1.0, abs(sin(lat * 1.208)));
          dirt *= 1.0 + (0.075 + 0.10 * uWet) * ridge * ridgeFade - 0.12 * passBand * (1.0 - ran);
          float churn = gNoise(p * 5.2) * 0.6 + gNoise(p * 11.0) * 0.4;
          dirt *= 1.0 - ran * (0.10 + 0.34 * smoothstep(0.62, 0.3, churn));
          // Loose crumbs and pebbles the photo texture is too soft to show up close.
          float near = clamp(1.0 - px * 55.0, 0.0, 1.0) * still;
          // Grains lie at every angle: turned layers keep the lattice of the noise out of the picture
          vec2 ga = mat2(0.83, 0.56, -0.56, 0.83) * p * 46.0 + 1.6 * gNoise(p * 9.0), gb = mat2(0.42, -0.91, 0.91, 0.42) * p * 97.0;
          float crumb = gNoise(ga) * 0.6 + gNoise(gb) * 0.4;
          dirt *= 1.0 + (crumb - 0.5) * 0.42 * near;
          // Clods the size of a fist, lighter on their dry tops, with shade in the hollows between them.
          float mid = clamp(1.0 - px * 14.0, 0.0, 1.0) * mix(0.55, 1.0, still);
          // Turned and bent, so that the lattice of the noise never shows as rows
          vec2 cp = mat2(0.79, 0.61, -0.61, 0.79) * p + (vec2(gNoise(p * 2.7 + 5.0), gNoise(p * 2.3 + 17.0)) - 0.5) * 0.55;
          float clod = gNoise(cp * 7.3) * 0.45 + gNoise(mat2(0.33, 0.94, -0.94, 0.33) * cp * 12.7) * 0.35 + gNoise(mat2(-0.5, 0.87, -0.87, -0.5) * cp * 21.0) * 0.2;
          dirt *= 1.0 + (clod - 0.5) * (0.34 + 0.5 * ran) * mid;
          float dry = smoothstep(0.42, 0.74, gNoise(p * 0.37 + 4.0) * 0.55 + gNoise(p * 2.9) * 0.45);
          dirt = mix(dirt, vec3(dot(dirt, vec3(0.4, 0.5, 0.1))) * vec3(1.42, 1.12, 0.80), dry * (0.38 + 0.2 * smoothstep(0.5, 0.7, clod) * mid) * (1.0 - uWet));
          // Damp patches left by the water cart.
          dirt *= 1.0 - 0.16 * smoothstep(0.45, 0.75, gNoise(vec2(s * 0.05, lat * 0.45)) * 0.7 + n2 * 0.3);
          float trod = clamp(ran * 0.75 + (uSurface > 1.5 ? 0.0 : 0.10), 0.0, 1.0) * max(course, courseSoft);
          vec3 hoof = px < 0.05 ? gHoof(p * 2.5, trod * mix(0.7, 0.2, raceTurf)) * (1.0 - smoothstep(0.02, 0.05, px)) : vec3(0.0);
          dirt *= 1.0 - hoof.z * (0.10 + 0.22 * gNoise(p * 9.0));
          vec2 dn = textureGrad(tDirtN, p * 0.36, dx * 0.36, dy * 0.36).xy * 2.0 - 1.0;
          dn *= 1.5 + ran * 1.6;
          dn += vec2(gNoise(ga + vec2(0.35, 0.0)) - gNoise(ga), gNoise(ga) - gNoise(ga + vec2(0.0, 0.35))) * 0.9 * near;
          dn += vec2(gNoise(cp * 7.3 + vec2(0.3, 0.0)) - gNoise(cp * 7.3), gNoise(cp * 7.3) - gNoise(cp * 7.3 + vec2(0.0, 0.3))) * (0.9 + 1.4 * ran) * mid;
          vec2 pit = vec2(hoof.x, -hoof.y) * 1.25;

          // ---- paving ---------------------------------------------------------------------------------
          vec3 pave = textureGrad(tConcrete, p * 0.16, dx * 0.16, dy * 0.16).rgb * vec3(0.86, 0.84, 0.8);
          vec2 slab = abs(fract(p / 3.0) - 0.5);
          pave *= 1.0 - 0.35 * smoothstep(0.485 - px * 0.3, 0.497, max(slab.x, slab.y));

          // Turf the field has galloped over: bruised, scuffed, with divots down to the soil.
          float blade = gNoise(mat2(0.77, 0.64, -0.64, 0.77) * p * vec2(31.0, 38.0)) * 0.55 + gNoise(gb * 0.81) * 0.45;
          turf *= 1.0 + (blade - 0.5) * 0.5 * near;
          float scuff = raceTurf * trod;
          turf = mix(turf, vec3(dot(turf, vec3(0.3, 0.6, 0.1))) * vec3(1.02, 0.92, 0.62), scuff * 0.18 * smoothstep(0.35, 0.7, churn));
          float divot = hoof.z * raceTurf * smoothstep(0.35, 0.75, gNoise(p * 7.0) + 0.15);
          turf = mix(turf, vec3(0.115, 0.078, 0.045) * (0.7 + 0.6 * crumb), divot * 0.45);

          vec3 col = mix(turf, dirt, isDirt);
          vec2 nn = mix(tn * vec2(0.9, -0.9) + pit * 0.32 * raceTurf, dn * vec2(1.0, -1.0) + pit, isDirt);
          // worn strip along the running rail
          float rail = exp(-pow((lat + uHalfW + 0.2) / 0.5, 2.0)) + exp(-pow((lat - uHalfW - 0.2) / 0.5, 2.0));
          col *= 1.0 - 0.22 * rail;
          col = mix(col, pave, apron);
          nn *= 1.0 - apron * 0.9;

          // Shade of the trees reaching over the rails: crowns with ragged edges and spots of sun between the leaves
          col *= mix(gTreeShade(p, lat, n1), vec3(1.0), apron) * gCloudShade(p);

          float line = 1.0 - smoothstep(0.11, 0.13 + px, abs(s - uFinish));
          col = mix(col, vec3(0.86) * (0.75 + 0.35 * n2), line * course * 0.85);

          float puddle = smoothstep(0.60, 0.80, mix(gNoise(p * vec2(0.55, 0.5) + 7.0), gNoise(vec2(lat * 1.3, s * 0.12) + 7.0), isDirt) * 0.7 + n1 * 0.3) * uWet * max(max(isDirt, apron * 0.8), raceTurf * 0.7);
          // Rain takes the yellow out of the grass and deepens it
          col *= mix(vec3(1.0), mix(vec3(0.78, 0.68, 0.86), vec3(0.60), isDirt), uWet);
          col = mix(col, vec3(dot(col, vec3(0.34, 0.52, 0.14))) * vec3(1.10, 1.0, 0.88), 0.55 * uWet * isDirt);
          col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))) * vec3(0.92, 1.12, 0.78), 0.42 * uWet * (1.0 - isDirt) * (1.0 - apron));
          col = mix(col, col * 0.80, puddle);
          gRough = mix(mix(0.93, 0.98, isDirt), mix(0.80, 0.42, max(isDirt, apron)), uWet);
          gRough = mix(gRough, mix(0.2, 0.07, max(isDirt, apron)), puddle);
          if (uSnowy > 0.01) {
            // Fresh snow lies in the hollows and along the rails; where the field gallops it is trodden into the ground
            float ridden = smoothstep(uHalfW * 1.05, uHalfW * 0.55, abs(lat)) * (0.45 + 0.35 * isDirt);
            float lies = gNoise(p * 0.7) * 0.36 + gNoise(p * 3.1 + 5.0) * 0.30 + gNoise(p * 11.0) * 0.20 + gNoise(p * 37.0) * 0.14;
            // Off the course it covers everything, a few blades and hollows showing; on the course it is trodden to slush
            float bar = mix(0.12, 0.30, step(abs(lat), uHalfW + 1.0)) + 0.40 * ridden + 0.10 * hoof.z;
            float snow = smoothstep(bar, bar + 0.26, lies) * uSnowy * (1.0 - 0.35 * apron);
            float drift = gNoise(p * vec2(0.55, 1.3)) * 0.6 + gNoise(p * 5.0) * 0.4;
            vec3 white = mix(vec3(0.66, 0.73, 0.84), vec3(0.88, 0.91, 0.95), smoothstep(0.25, 0.75, drift)) * (0.90 + 0.16 * gNoise(p * 41.0));
            // Where it thins out the wet ground greys it from below
            vec3 slush = mix(col * vec3(0.62, 0.62, 0.66), white * 0.66, 0.42);
            float thin = smoothstep(bar - 0.16, bar + 0.05, lies) * uSnowy * (1.0 - apron);
            col = mix(mix(col, slush, thin * 0.75), white, snow * 0.94);
            nn += (vec2(gNoise(p * 5.0 + vec2(0.3, 0.0)), gNoise(p * 5.0 + vec2(0.0, 0.3))) - gNoise(p * 5.0)) * 0.7 * snow;
            gRough = mix(gRough, 0.9, snow); puddle *= 1.0 - snow; nn *= 1.0 - 0.6 * snow;
          }
          nn *= (1.0 - puddle) / (1.0 + px * 9.0);
          vec2 across = vec2(0.0);
          { vec2 g1 = vec2(dFdx(lat), dFdy(lat)); float det = dx.x * dy.y - dx.y * dy.x;
            if (abs(det) > 1e-12) across = vec2(g1.x * dy.y - g1.y * dx.y, g1.y * dx.x - g1.x * dy.x) / det; }
          nn += across * cos(hx) * (-0.13 - 0.10 * uWet) * ridgeFade * isDirt * (1.0 - apron) * (1.0 - 0.6 * puddle);
          gN = normalize(vec3(nn.x, 1.0, nn.y));
          gGrass = (1.0 - isDirt) * (1.0 - apron) * (1.0 - 0.6 * puddle);
          diffuseColor.rgb = col;
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        if (uLampOn * uWet > 0.05) {
          // Each mast is a long broken streak on wet ground, brightest where the rows lean towards it
          vec3 away = reflect(normalize(vWPos - cameraPosition), normalize(vec3(gN.x * 0.75, 1.0, gN.z * 0.75)));
          float shine = 0.0;
          for (int i = 0; i < 4; i++) {
            vec3 to = uLamps[i] - vWPos; float far = length(to); to /= far;
            // Wide up and down, narrow across: the way a light lies on rippled water
            vec2 flatTo = normalize(to.xz), flatAway = normalize(away.xz);
            float side = 1.0 - max(0.0, dot(flatTo, flatAway)), rise = away.y - to.y;
            shine += exp(-side * 42.0) * exp(-rise * rise * 9.0) / (1.0 + far * far * 0.00016);
          }
          totalEmissiveRadiance += vec3(1.0, 0.97, 0.90) * shine * uWet * uLampOn * mix(0.2, 1.7, 1.0 - gRough);
        }`
      )
      // A sward swallows the glare that a flat sheet of its colour would throw back at a low sun
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 1.0 - 0.75 * gGrass; material.specularColorBlended *= 1.0 - 0.75 * gGrass; material.specularF90 *= 1.0 - 0.75 * gGrass;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace(
        '#include <normal_fragment_maps>',
        'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);'
      );
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
