import * as THREE from 'three';
import { SurfaceType } from '../../types/game';
import { TrackGeometryEngine } from '../TrackGeometryEngine';
import { GROUND_GLSL, GroundUniforms, INNER_COURSE_GAP, INNER_COURSE_WIDTH } from './ground';
import { seededRandom } from './meshBuilder';

/** What a blade has to know about the spot it stands on: how far out it lies, the banking and the mowing bands. */
function plan(track: TrackGeometryEngine) {
  const reach = new THREE.Vector2(track.straightLength / 2 + track.turnRadius + 50, track.turnRadius + 50);
  const W = Math.min(512, Math.ceil(reach.x));
  const H = Math.min(320, Math.ceil(reach.y));
  const data = new Uint16Array(W * H * 4);
  const half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const { lat, s } = track.placeAt((((i + 0.5) / W) * 2 - 1) * reach.x, (((j + 0.5) / H) * 2 - 1) * reach.y);
      const k = (j * W + i) * 4;
      data[k] = half(THREE.MathUtils.clamp(lat, -120, 120));
      data[k + 1] = half(track.getTurnBankFactor(s));
      data[k + 2] = half(Math.sin(s * 0.3491));
    }
  const texture = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { texture, reach };
}

/** A handful of curved blades; `uv.y` runs from root to tip, `uv.x` is a number of the blade's own. */
function tuft(blades: number, joints: number, spread: number): THREE.InstancedBufferGeometry {
  const rnd = seededRandom(31 + blades);
  const pos: number[] = [];
  const uv: number[] = [];
  const side: number[] = [];
  const bow: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < blades; b++) {
    const at = [(rnd() - 0.5) * spread, (rnd() - 0.5) * spread];
    const a = rnd() * Math.PI * 2;
    const lean = 0.12 + rnd() * 0.6;
    const tall = 0.55 + rnd() * 0.45;
    const own = rnd();
    const [sx, sz] = [Math.cos(a), Math.sin(a)];
    const first = pos.length / 3;
    for (let j = 0; j <= joints; j++) {
      const t = j / joints;
      const over = lean * t * t * tall;
      const tip = j === joints;
      for (const e of tip ? [0] : [-1, 1]) {
        pos.push(at[0], t * tall * (1 - lean * 0.3 * t), at[1]);
        bow.push(-sz * over, sx * over);
        uv.push(own, t);
        side.push(sx * e * (1 - t * 0.55), sz * e * (1 - t * 0.55));
      }
      if (j > 0) {
        const p = first + (j - 1) * 2;
        if (tip) idx.push(p, p + 1, p + 2);
        else idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
      }
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 2));
  geo.setAttribute('aBow', new THREE.Float32BufferAttribute(bow, 2));
  geo.setIndex(idx);
  return geo;
}

/**
 * The sward itself: short blades standing on the mown courses around the spot the lens looks at, and rougher ones beside them.
 * They take their colour from the same recipe as the painted ground and their light and shadows from the scene.
 */
export function createTurfBlades(params: {
  track: TrackGeometryEngine;
  surface: SurfaceType;
  ground: GroundUniforms;
  wind: { uTime: { value: number }; uWind: { value: number } };
  apron: [number, number];
  density: number;
}): THREE.Group {
  const { track, ground } = params;
  const group = new THREE.Group();
  group.name = 'turfblades';
  const halfW = track.config.trackWidth / 2;
  const where = plan(track);
  const finish = track.sampleCenterline(track.finishArcS);
  const rnd = seededRandom(17);
  const gaze = new THREE.Vector3();

  /** Puts the middle of a ring where the lens meets the ground, never farther off than a blade can be told from the next. */
  const aimAt = (camera: THREE.PerspectiveCamera, R: number, centre: THREE.Vector2): number => {
    const zoom = Math.tan(((camera.fov ?? 50) * Math.PI) / 360);
    camera.getWorldDirection(gaze);
    const flat = Math.max(0.05, Math.hypot(gaze.x, gaze.z));
    const hit = gaze.y < -0.02 ? (camera.position.y / -gaze.y) * flat : 1e3;
    const far = Math.min(hit, Math.max(R * 0.72, (R * 0.34) / zoom));
    centre.set(camera.position.x + (gaze.x / flat) * far, camera.position.z + (gaze.z / flat) * far);
    return zoom;
  };

  const ring = (count: number, R: number, blades: number, joints: number, spread: number, wide: number, hole: number) => {
    const geo = tuft(blades, joints, spread);
    const own = new Float32Array(count * 4).map(() => rnd());
    geo.setAttribute('iOwn', new THREE.InstancedBufferAttribute(own, 4));
    geo.instanceCount = count;
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const uCentre = { value: new THREE.Vector2() };
    const uPixel = { value: 0.001 };
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        uWet: ground.uWet, uSnowy: ground.uSnowy, uClouds: ground.uClouds, uHalfW: ground.uHalfW, uLush: ground.uLush, uShade: ground.uShade, uDry: ground.uDry,
        uTime: params.wind.uTime, uWind: params.wind.uWind, uCentre, uPixel,
        tPlan: { value: where.texture },
        uReach: { value: where.reach },
        uInner: { value: new THREE.Vector2(-halfW - INNER_COURSE_GAP - INNER_COURSE_WIDTH, -halfW - INNER_COURSE_GAP) },
        uTurfRace: { value: params.surface === 'turf' ? 1 : 0 },
        uApron: { value: new THREE.Vector2(...params.apron).subScalar(track.straightLength / 2) },
        uWire: { value: new THREE.Vector4(finish.x, finish.z, finish.tangentX, finish.tangentZ) },
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute vec4 iOwn; attribute vec2 aSide, aBow;
          uniform sampler2D tPlan; uniform vec2 uReach, uCentre, uInner, uApron; uniform vec3 uClouds; uniform vec4 uWire;
          uniform float uWet, uSnowy, uHalfW, uLush, uShade, uDry, uTime, uWind, uTurfRace, uPixel;
          varying vec3 vBlade; varying float vTip;
          ${GROUND_GLSL}`)
        .replace('#include <begin_vertex>', /* glsl */ `
          const float R = ${R.toFixed(1)};
          vec2 p = mod(iOwn.xy * 2.0 * R - uCentre, 2.0 * R) - R + uCentre;
          vec4 spot = texture2D(tPlan, p / uReach * 0.5 + 0.5);
          float lat = spot.r, race = step(abs(lat), uHalfW - 0.02), inner = step(uInner.x, lat) * step(lat, uInner.y);
          float mown = max(race, inner);
          float paved = step(uHalfW + 2.3, lat) * step(uApron.x, p.x) * step(p.x, uApron.y) * step(0.0, p.y);
          float r = distance(p, uCentre) / R;
          float keep = (1.0 - paved) * (1.0 - race * (1.0 - uTurfRace)) * (1.0 - smoothstep(0.72, 0.98, r + iOwn.z * 0.12)) * smoothstep(${(hole - 0.15).toFixed(2)}, ${hole.toFixed(2)}, r + 0.001);
          float n1 = gNoise(p * 0.11), n2 = gNoise(p * 0.9), n3 = gNoise(p * 0.021), churn = gNoise(p * 5.2);
          float macro = n1 * 0.55 + n3 * 0.45;
          // Mown short on the courses, left longer beside them; nowhere the same for two steps
          vec2 worn = gWorn(p, lat, n2) * mown * mix(0.3, 1.0, uTurfRace);
          keep *= step(worn.y * 0.95, fract(iOwn.w * 41.7));
          float high = mix(0.085 + 0.055 * n2, 0.050 + 0.026 * churn, mown) * (0.7 + 0.6 * iOwn.z) * mix(1.0, 0.55, uSnowy) * keep;
          float a = iOwn.w * 6.2832; mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
          vec2 sideways = turn * aSide;
          vec3 transformed = vec3(p.x, spot.g * clamp((lat + uHalfW) / (2.0 * uHalfW), 0.0, 1.0) * 0.28 * (1.0 - smoothstep(uHalfW + 3.0, uHalfW + 60.0, lat)), p.y);
          transformed.y += position.y * high - 0.004;
          transformed.xz += turn * (position.xz + aBow * high) * step(0.001, keep);
          float gust = sin(uTime * 2.1 + p.x * 0.5 + p.y * 0.8) * 0.6 + sin(uTime * 5.3 + p.x * 2.1 + iOwn.z * 6.0) * 0.4;
          transformed.xz += vec2(0.8, 0.6) * gust * uWind * uv.y * uv.y * high * 0.22;
          // Never thinner than a pixel, or the sward would sparkle
          float away = distance(transformed, cameraPosition);
          transformed.xz += sideways * max(${wide.toFixed(4)}, away * uPixel * 0.62) * step(0.001, keep);
          vTip = uv.y;

          vec3 turf = vec3(TURF_R, TURF_G, TURF_B) * (0.324 + 2.86 * vec3(TURF_R, TURF_G, TURF_B)) * (0.78 + 0.4 * macro);
          float mow = mix(0.5 + 0.5 * sin(p.x * 0.16) * sin(p.y * 0.16), abs(smoothstep(-0.12, 0.12, spot.b) - smoothstep(-0.1, 0.1, sin(lat * 0.9)) * 0.45), mown);
          turf = mix(vec3(dot(turf, vec3(0.3, 0.6, 0.1))), turf, 0.86) * 0.78;
          turf *= mix(0.84, 1.15, mow) * mix(vec3(1.0), vec3(1.04, 1.06, 0.92), mown) * mix(vec3(0.84, 0.84, 0.80), vec3(0.82, 0.86, 0.84), mown) * uLush * mix(vec3(0.62, 0.90, 0.52), vec3(0.80, 0.94, 0.52), mown);
          turf = mix(turf, vec3(dot(turf, vec3(0.3, 0.6, 0.1))) * vec3(1.26, 1.10, 0.60), worn.x * 0.62);
          float wild = 1.0 - mown;
          float tired = smoothstep(0.50, 0.78, gNoise(p * 0.17 + 40.0) * 0.55 + gNoise(p * 1.1 + 3.0) * 0.45);
          turf = mix(turf, vec3(dot(turf, vec3(0.3, 0.6, 0.1))) * vec3(1.16, 1.12, 0.62), wild * (0.18 + 0.34 * tired));
          turf = mix(turf, turf * vec3(0.66, 0.86, 0.72), wild * smoothstep(0.52, 0.72, gNoise(p * 0.34 + 21.0) * 0.6 + n2 * 0.4) * 0.7);
          // Every blade has its own green; here and there a dry one
          float mine = fract(uv.x + iOwn.z * 7.31);
          turf *= mix(vec3(0.78, 0.86, 0.72), vec3(1.26, 1.16, 1.10), mine);
          turf = mix(turf, vec3(0.30, 0.25, 0.12), step(mix(0.93, 0.975, mown), mine) * 0.75);
          turf *= gTreeShade(p, lat, n1) * gCloudShade(p);
          turf = mix(turf, vec3(0.62), (1.0 - smoothstep(0.11, 0.14, abs(dot(p - uWire.xy, uWire.zw)))) * race * 0.8);
          turf *= mix(vec3(1.0), vec3(0.78, 0.68, 0.86), uWet);
          turf = mix(turf, vec3(dot(turf, vec3(0.3, 0.55, 0.15))) * vec3(0.92, 1.12, 0.78), 0.42 * uWet);
          turf = mix(turf, vec3(0.70, 0.75, 0.82), uSnowy * (0.55 + 0.4 * uv.y));
          vBlade = turf;`)
        .replace(/TURF_R/g, '0.2091').replace(/TURF_G/g, '0.2901').replace(/TURF_B/g, '0.0949')
        // Lit like the ground it stands on, each blade a little turned to its own side
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3((fract(iOwn.w * 9.7) - 0.5) * 0.5, 1.0, (fract(iOwn.w * 23.3) - 0.5) * 0.5));');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBlade; varying float vTip;')
        // Dark between the roots, light towards the tips
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vBlade * (0.62 + 0.78 * vTip);')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
        .replace('#include <opaque_fragment>', /* glsl */ `
          #if NUM_DIR_LIGHTS > 0
            // Against the sun the light comes through the blades
            float through = pow(max(0.0, dot(normalize(-vViewPosition), directionalLights[0].direction)), 3.0) * vTip;
            outgoingLight += reflectedLight.directDiffuse * vec3(1.1, 1.25, 0.5) * through;
          #endif
          #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => `turf-blades-${R}`;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.onBeforeRender = (renderer, _scene, camera) => {
      const zoom = aimAt(camera as THREE.PerspectiveCamera, R, uCentre.value);
      uPixel.value = (2 * zoom) / renderer.domElement.height;
    };
    group.add(mesh);
  };
  /** Clods and crumbs that lie loose on harrowed sand. */
  const crumbs = (count: number, R: number) => {
    const geo = new THREE.InstancedBufferGeometry();
    const corner = [[1, 0.15], [0.1, 0.9], [-0.95, -0.1], [0.05, -1]];
    const pos: number[] = [];
    corner.forEach((a, i) => {
      const b = corner[(i + 1) % 4];
      pos.push(a[0], 0, a[1], 0.12, 1, 0.08, b[0], 0, b[1]);
    });
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    geo.setAttribute('iOwn', new THREE.InstancedBufferAttribute(new Float32Array(count * 4).map(() => rnd()), 4));
    geo.instanceCount = count;
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const uCentre = { value: new THREE.Vector2() };
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        uWet: ground.uWet, uSnowy: ground.uSnowy, uClouds: ground.uClouds, uHalfW: ground.uHalfW, uShade: ground.uShade, uCentre,
        tPlan: { value: where.texture }, uReach: { value: where.reach },
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute vec4 iOwn; uniform sampler2D tPlan; uniform vec2 uReach, uCentre; uniform vec3 uClouds; uniform float uWet, uSnowy, uHalfW, uShade; varying vec3 vBlade;
          ${GROUND_GLSL}`)
        .replace('#include <beginnormal_vertex>', 'float a = iOwn.w * 6.2832; mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a)); vec3 objectNormal = vec3(turn * normal.xz, normal.y).xzy;')
        .replace('#include <begin_vertex>', /* glsl */ `
          const float R = ${R.toFixed(1)};
          vec2 p = mod(iOwn.xy * 2.0 * R - uCentre, 2.0 * R) - R + uCentre;
          vec4 spot = texture2D(tPlan, p / uReach * 0.5 + 0.5);
          float lat = spot.r, near = 1.0 - smoothstep(0.55, 1.0, distance(p, uCentre) / R);
          // They gather in drifts, small ones everywhere and a big one now and then
          float heap = smoothstep(0.35, 0.75, gNoise(p * 1.9) * 0.6 + gNoise(p * 6.1) * 0.4);
          float size = (0.006 + 0.024 * pow(iOwn.z, 5.0)) * (0.5 + 0.8 * heap) * near * step(abs(lat), uHalfW - 0.05) * (1.0 - 0.8 * uSnowy);
          vec3 transformed = vec3(p.x, spot.g * clamp((lat + uHalfW) / (2.0 * uHalfW), 0.0, 1.0) * 0.28, p.y);
          transformed.xz += turn * (position.xz * vec2(1.0, 0.6 + 0.5 * fract(iOwn.w * 7.7))) * size;
          transformed.y += position.y * size * (0.5 + 0.5 * fract(iOwn.w * 13.1)) - size * 0.1;
          float n1 = gNoise(p * 0.11), macro = n1 * 0.55 + gNoise(p * 0.021) * 0.45;
          vec3 sand = vec3(0.2507, 0.1760, 0.1144) * (0.5 + 1.8 * vec3(0.2507, 0.1760, 0.1144)) * vec3(${params.surface === 'dirt' ? '1.05, 0.98, 0.88' : '0.60, 0.58, 0.60'}) * (0.82 + 0.34 * macro);
          sand = mix(sand, vec3(dot(sand, vec3(0.34, 0.52, 0.14))) * vec3(1.16, 1.05, 0.90), 0.55) * 1.14;
          sand *= mix(0.55, 1.2, fract(iOwn.z * 17.3)) * gTreeShade(p, lat, n1) * gCloudShade(p);
          vBlade = mix(sand, vec3(dot(sand, vec3(0.34, 0.52, 0.14))) * vec3(0.62, 0.57, 0.50), uWet * 0.85);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBlade;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vBlade;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    mat.customProgramCacheKey = () => `sand-crumbs-${params.surface}`;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.onBeforeRender = (_r, _s, camera) => aimAt(camera as THREE.PerspectiveCamera, R, uCentre.value);
    group.add(mesh);
  };
  const d = params.density;
  if (params.surface !== 'turf') crumbs(Math.round(15000 * d), 9);
  ring(Math.round(11000 * d), 7.5, 10, 2, 0.2, 0.0032, -1);
  ring(Math.round(8500 * d), 20, 9, 1, 0.5, 0.005, -1);
  (group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.addEventListener('dispose', () => where.texture.dispose());
  return group;
}

/** Takes out half the blades, once, for a phone that cannot keep up. They lie in no order, so the sward thins evenly. */
export function thinTurf(scene: THREE.Scene) {
  const group = scene.getObjectByName('turfblades');
  if (!group || group.userData.thinned) return;
  group.userData.thinned = true;
  group.traverse((o) => {
    const geo = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined;
    if (geo?.isInstancedBufferGeometry) geo.instanceCount = Math.ceil(geo.instanceCount * 0.5);
  });
}
