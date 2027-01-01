import * as THREE from 'three';
import crowdUrl from '../../assets/race/crowd.webp?url';
import treesUrl from '../../assets/race/trees.webp?url';
import { HippodromeConfig } from '../../types/game';
import { TrackGeometryEngine } from '../TrackGeometryEngine';
import { Atmosphere } from './atmosphere';
import { hashString, seededRandom } from './meshBuilder';
import { SeatSpot } from './structures';

const _grey = new THREE.Color();

/** Quad standing on the ground, x -0.5..0.5, y 0..1. */
function standingQuad(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

const BILLBOARD = /* glsl */ `
  vec3 toCam = cameraPosition - iPos; toCam.y = 0.0;
  vec3 side = normalize(vec3(toCam.z, 0.0, -toCam.x) + 1e-5);
`;

/** Cells of the 4 by 4 picture: rendered from scanned trees, with their own shade baked in. The last row stands bare for the winter. */
const TREE_CELLS: Record<string, { cell: number; height: number; bare?: number }> = {
  cypress: { cell: 0, height: 14 },
  poplar: { cell: 1, height: 19 },
  pine: { cell: 2, height: 17 },
  palm: { cell: 3, height: 11 },
  broad: { cell: 4, height: 16, bare: 12 },
  olive: { cell: 5, height: 9, bare: 14 },
  young: { cell: 6, height: 12, bare: 13 },
  bush: { cell: 7, height: 4.6, bare: 15 },
  spread: { cell: 8, height: 11, bare: 14 },
  tall: { cell: 9, height: 17, bare: 12 },
  hedge: { cell: 10, height: 6.2 },
  wild: { cell: 11, height: 10, bare: 13 },
};

const FOLIAGE: Record<HippodromeConfig['foliageType'], string[]> = {
  cypress: ['cypress', 'broad', 'cypress', 'olive', 'pine', 'tall'],
  pine: ['pine', 'pine', 'cypress', 'broad', 'spread'],
  palm: ['palm', 'pine', 'olive', 'spread', 'cypress'],
  poplar: ['poplar', 'poplar', 'tall', 'young'],
  mixed: ['broad', 'poplar', 'young', 'pine', 'tall', 'wild'],
};

export function createTrees(params: {
  track: TrackGeometryEngine;
  atmosphere: Atmosphere;
  loadTexture: (url: string, srgb: boolean) => THREE.Texture;
  uniforms: { uTime: { value: number }; uWind: { value: number }; uLight: { value: THREE.Color } };
  density: number;
}): THREE.Group {
  const { track, atmosphere, density } = params;
  const hippo = track.config;
  const rnd = seededRandom(hashString(hippo.id) ^ 991);
  const halfW = hippo.trackWidth / 2;
  const kinds = FOLIAGE[hippo.foliageType];
  const pos: number[] = [];
  const dat: number[] = [];
  const add = (x: number, z: number, kind: string, k = 1) => {
    const t = TREE_CELLS[kind];
    pos.push(x, 0, z);
    // In the snow most leaf trees stand bare, and only the evergreens carry their load
    const cell = atmosphere.snow && t.bare !== undefined && rnd() < 0.8 ? t.bare : t.cell;
    // Trees of one row are not of one age
    const grown = kind === 'hedge' ? 0.92 + rnd() * 0.16 : 0.68 + rnd() * rnd() * 0.35 + rnd() * 0.42;
    dat.push(t.height * k * grown, cell, rnd(), rnd() < 0.5 ? -1 : 1);
  };
  const onInfield = (x: number, z: number, kind: string, k: number) => {
    if (track.lateralAt(x, z) < -halfW - 26) add(x, z, kind, k);
  };
  const standFrom = 0;
  const standTo = track.straightLength;
  const n = Math.round((hippo.landmark ? 60 : 260) * density);
  for (let i = 0; i < n; i++) {
    const s = rnd() * track.lapLength;
    const home = s > standFrom && s < standTo;
    const lat = home ? halfW + 70 + rnd() * 60 : halfW + 17 + Math.pow(rnd(), 1.6) * 90;
    const p = track.sampleCenterline(s);
    add(p.x + p.normalX * lat, p.z + p.normalZ * lat, kinds[Math.floor(rnd() * kinds.length)], home ? 1.3 : 1);
  }
  // Woods all round: a dense edge a few rows deep, so the course runs through a clearing
  const open = hippo.landmark !== undefined;
  const wood = open ? kinds : ['broad', 'pine', 'tall', 'young', kinds[0], 'wild', 'broad', 'spread', 'tall'];
  // Where the country itself is the sight, the trees stand apart and leave the view free
  const rows = open ? 1 : density > 0.9 ? 4 : density > 0.6 ? 3 : 2;
  for (let row = 0; row < rows; row++) {
    for (let s = 0; s < track.lapLength; s += (4.6 + row * 1.6) / Math.max(0.6, density)) {
      const p = track.sampleCenterline(s);
      const behindStand = p.isHomeStraight && s > track.straightLength * 0.1;
      if (open && !behindStand && Math.sin(s * 0.031) + Math.sin(s * 0.0117 + 2) < 0.75) continue;
      const o = halfW + (behindStand ? 74 : 15) + row * 7.5 + rnd() * 7;
      add(p.x + p.normalX * o, p.z + p.normalZ * o, wood[Math.floor(rnd() * wood.length)], (behindStand ? 1.15 : 0.82) + row * 0.13);
      if (row === 0 && !behindStand) add(p.x + p.normalX * (o - 5), p.z + p.normalZ * (o - 5), 'bush', 1.15);
    }
  }
  // and a wood in the middle of the oval, between the stretches
  const inner = track.turnRadius - halfW - 46;
  for (let k = 0; k < (open ? 40 : 230) * density; k++) {
    const x = (rnd() - 0.5) * (track.straightLength * 0.9);
    const z = -inner * (0.05 + 0.8 * rnd());
    if (inner > 10) onInfield(x, z, wood[Math.floor(rnd() * wood.length)], 0.8);
  }
  // clumps in the infield and a clipped hedge line along the inner course
  for (let c = 0; c < 16; c++) {
    const cx = (rnd() - 0.5) * (track.straightLength + track.turnRadius * 0.7);
    const cz = (rnd() - 0.62) * track.turnRadius * 1.15;
    const kind = kinds[Math.floor(rnd() * kinds.length)];
    if (cz > track.turnRadius - halfW - 48) continue;
    for (let k = 0; k < 3 + rnd() * 4; k++) onInfield(cx + (rnd() - 0.5) * 22, cz + (rnd() - 0.5) * 14, kind, 0.85);
    for (let k = 0; k < 4; k++) onInfield(cx + (rnd() - 0.5) * 26, cz + (rnd() - 0.5) * 18, 'bush', 0.8);
  }
  for (let s = 0; s < track.lapLength; s += 3.1 / Math.max(0.6, density)) {
    const p = track.sampleCenterline(s);
    const lat = -halfW - 20.5;
    add(p.x + p.normalX * lat, p.z + p.normalZ * lat, 'hedge', 0.62);
    if (!p.isHomeStraight && rnd() < 0.55) {
      const o = halfW + 7 + rnd() * 5;
      add(p.x + p.normalX * o, p.z + p.normalZ * o, 'bush', 0.7);
    }
  }
  const geo = standingQuad();
  geo.instanceCount = pos.length / 3;
  geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('iDat', new THREE.InstancedBufferAttribute(new Float32Array(dat), 4));
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { tMap: { value: null }, uLight: { value: new THREE.Color(atmosphere.spriteLight) }, uSnow: { value: atmosphere.snow ? 1 : 0 } },
    ]),
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      attribute vec3 iPos; attribute vec4 iDat; uniform float uTime, uWind; varying vec2 vUv; varying vec2 vTint; varying float vY;
      void main() {
        ${BILLBOARD}
        float h = iDat.x;
        float sway = sin(uTime * (0.9 + iDat.z * 0.5) + iPos.x * 0.3 + iPos.z * 0.2) * 0.016 * uWind * uv.y * uv.y * h;
        vec3 w = iPos + side * (position.x * h * 1.02 + sway) + vec3(0.0, position.y * h - 0.05, 0.0);
        vec2 cell = vec2(mod(iDat.y, 4.0), 3.0 - floor(iDat.y / 4.0));
        vUv = (cell + vec2(iDat.w > 0.0 ? uv.x : 1.0 - uv.x, uv.y * 0.99 + 0.005)) * 0.25;
        vTint = vec2(iDat.z, fract(iDat.z * 7.3)); vY = uv.y;
        vec4 mvPosition = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D tMap; uniform vec3 uLight; uniform float uSnow; varying vec2 vUv; varying vec2 vTint; varying float vY;
      void main() {
        vec4 t = texture2D(tMap, vUv);
        // Far away the leaves average out: hold on to the crown instead of letting it thin to nothing
        vec2 px = max(fwidth(vUv) * 2048.0, vec2(1.0));
        float lod = log2(max(px.x, px.y));
        float cover = t.a * (1.0 + lod * 0.28);
        float a = (cover - 0.42) / max(fwidth(cover), 0.0001) + 0.5;
        if (a < 0.5) discard;
        // Bark is grey-brown, never red
        float bark = smoothstep(1.02, 1.35, t.r / max(t.g, 0.004));
        t.rgb = mix(t.rgb, dot(t.rgb, vec3(0.45, 0.45, 0.10)) * vec3(1.16, 0.98, 0.80), bark * 0.82);
        // Sun sifts through the thin leaves of the upper crown, the inside of it stays cool and dark
        float leafLight = dot(t.rgb, vec3(0.35, 0.5, 0.15));
        t.rgb *= mix(mix(vec3(0.72, 0.80, 0.86), vec3(1.14, 1.10, 0.84), smoothstep(0.04, 0.26, leafLight)), vec3(1.0), bark);
        vec3 c = t.rgb * uLight * mix(vec3(0.84, 0.92, 0.86), vec3(1.18, 1.08, 0.88), vTint.x) * (0.84 + 0.3 * vTint.y);
        c *= 0.72 + 0.42 * smoothstep(0.0, 0.8, vY);
        if (uSnow > 0.5) {
          // Snow lies on whatever looks up: the lit side of every branch, and the rim of the crown against the sky
          float open = 1.0 - texture2D(tMap, vUv + vec2(0.0, 0.0035)).a;
          float lit = dot(t.rgb, vec3(0.35, 0.5, 0.15));
          float load = clamp(smoothstep(0.20, 0.42, lit) * 0.85 + open * 0.8, 0.0, 1.0) * (0.45 + 0.55 * smoothstep(0.02, 0.35, vY));
          c = mix(c * vec3(0.72, 0.78, 0.86), uLight * vec3(0.60, 0.64, 0.70), load);
        }
        gl_FragColor = vec4(c * 1.35, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.tMap.value = params.loadTexture(treesUrl, true);
  mat.uniforms.uTime = params.uniforms.uTime;
  mat.uniforms.uWind = params.uniforms.uWind;
  mat.uniforms.uLight = params.uniforms.uLight;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  // Soft ground shadows so nothing floats.
  const sg = new THREE.InstancedBufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  sg.setIndex([0, 2, 1, 0, 3, 2]);
  sg.instanceCount = geo.instanceCount;
  sg.setAttribute('iPos', geo.getAttribute('iPos'));
  sg.setAttribute('iDat', geo.getAttribute('iDat'));
  const reach = Math.min(3.2, 1 / Math.tan(atmosphere.sunElevation));
  const shadow = new THREE.Mesh(
    sg,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: {
        uDir: { value: new THREE.Vector2(-Math.cos(atmosphere.sunAzimuth), -Math.sin(atmosphere.sunAzimuth)) },
        uReach: { value: reach },
        uDark: { value: 0.55 * atmosphere.shadowStrength },
      },
      vertexShader: /* glsl */ `
        attribute vec3 iPos; attribute vec4 iDat; uniform vec2 uDir; uniform float uReach; varying vec2 vP; varying float vFar;
        void main() {
          vP = position.xz; float h = iDat.x; float w = h * (iDat.y < 1.5 ? 0.15 : 0.34);
          vec2 side = vec2(-uDir.y, uDir.x);
          vec2 o = side * position.x * w + uDir * (position.z * 0.5 + 0.42) * h * uReach * 0.95;
          vec4 mv = viewMatrix * vec4(iPos.x + o.x, 0.03, iPos.z + o.y, 1.0);
          vFar = 1.0 - smoothstep(120.0, 220.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying float vFar; uniform float uDark;
        void main() { float d = 1.0 - smoothstep(0.35, 1.0, length(vP)); gl_FragColor = vec4(0.02, 0.03, 0.03, d * uDark * vFar); }`,
    })
  );
  shadow.frustumCulled = false;
  shadow.renderOrder = 1;
  return new THREE.Group().add(shadow, mesh);
}

export interface Crowd {
  mesh: THREE.Mesh;
  /** 0 = relaxed, 1 = everyone on their feet. */
  setExcitement: (v: number) => void;
}

export function createCrowd(params: {
  seats: SeatSpot[];
  accent: [string, string];
  atmosphere: Atmosphere;
  loadTexture: (url: string, srgb: boolean) => THREE.Texture;
  uniforms: { uTime: { value: number }; uCrowdLight: { value: THREE.Color } };
  limit: number;
}): Crowd {
  const { seats, atmosphere } = params;
  const rnd = seededRandom(4242);
  const keep = Math.min(1, params.limit / Math.max(1, seats.length));
  const pos: number[] = [];
  const dat: number[] = [];
  const shirt: number[] = [];
  const pants: number[] = [];
  const c = new THREE.Color();
  const palette = ['#f2f0ea', '#1f2a3d', '#b3202a', '#2f5d8c', '#d7b45a', '#3c4a3a', '#7f8791', '#c9c4b8', '#5b2333', '#b9793c', '#2b2b2e', '#86a8c4', '#c98f98', '#e4e1da', '#55606e', '#a9a294', '#33404f', params.accent[0]];
  const lowers = ['#20252e', '#2c3a55', '#4a443c', '#6b6459', '#15171a', '#38485c'];
  const sit = [0, 1, 2, 3, 4, 5, 6, 7];
  const stand = Array.from({ length: 22 }, (_, i) => i + 10);
  const calm = [8, 9, 10, 11, 12, 13, 14, 15];
  for (const s of seats) {
    if (rnd() > keep) continue;
    pos.push(s.x, s.y, s.z);
    const a = s.standing ? calm[Math.floor(rnd() * calm.length)] : sit[Math.floor(rnd() * sit.length)];
    dat.push(a, stand[Math.floor(rnd() * stand.length)], rnd(), s.shade);
    // Race-day clothes: mostly dark coats, a shirt here and there
    c.set(palette[Math.floor(rnd() * palette.length)]).lerp(_grey.setScalar((c.r + c.g + c.b) / 3), 0.18).multiplyScalar(0.45 + 0.5 * rnd());
    shirt.push(c.r, c.g, c.b);
    c.set(lowers[Math.floor(rnd() * lowers.length)]);
    pants.push(c.r, c.g, c.b);
  }
  const geo = standingQuad();
  geo.instanceCount = pos.length / 3;
  geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('iDat', new THREE.InstancedBufferAttribute(new Float32Array(dat), 4));
  geo.setAttribute('iShirt', new THREE.InstancedBufferAttribute(new Float32Array(shirt), 3));
  geo.setAttribute('iPants', new THREE.InstancedBufferAttribute(new Float32Array(pants), 3));
  const mat = new THREE.ShaderMaterial({
    fog: true,
    side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        tMap: { value: null },
        uLight: { value: new THREE.Color(atmosphere.night ? '#a9b2c8' : atmosphere.spriteLight) },
        uMood: { value: 0.15 },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      attribute vec3 iPos, iShirt, iPants; attribute vec4 iDat; uniform float uTime, uMood;
      varying vec2 vUv; varying vec3 vShirt, vPants, vSkin; varying float vShade;
      void main() {
        ${BILLBOARD}
        // Everybody gets up in their own time, one here, a few there; nobody moves in step with the row
        float up = step(iDat.z, uMood * 1.15 - 0.12);
        float own = fract(iDat.z * 71.3);
        // Some throw their arms up for a moment and take them down again
        float wild = smoothstep(0.7, 0.92, uMood);
        float cheer = step(mix(0.62, -0.1, wild), sin(uTime * (0.55 + own * 0.8) + iDat.z * 40.0)) * step(0.5, uMood) * step(own, 0.65 + 0.25 * wild);
        float alt = mix(iDat.y, 16.0 + floor(fract(iDat.z * 13.7) * 16.0), cheer);
        float cell = floor(mix(iDat.x, alt, up) + 0.5);
        float hop = up * cheer * uMood * 0.09 * abs(sin(uTime * (4.2 + iDat.z * 2.0) + iDat.z * 31.0));
        float size = 0.93 + 0.14 * fract(iDat.z * 5.1);
        float mir = fract(iDat.z * 9.7) < 0.5 ? uv.x : 1.0 - uv.x;
        vUv = (vec2(mod(cell, 8.0), 3.0 - floor(cell / 8.0)) + vec2(mir * 0.98 + 0.01, uv.y * 0.99 + 0.005)) * vec2(0.125, 0.25);
        // Weight goes from one foot to the other: the feet stay where they are
        float lean = sin(uTime * (0.5 + own * 0.7) + iDat.z * 53.0) * (0.02 + 0.045 * up * uMood) * position.y;
        vec3 w = iPos + side * (position.x * size + lean) + vec3(0.0, position.y * 2.0 * size + hop, 0.0);
        vShirt = iShirt; vPants = iPants; vShade = iDat.w;
        vSkin = mix(vec3(0.78, 0.50, 0.36), vec3(0.45, 0.25, 0.16), pow(fract(iDat.z * 17.0), 2.0));
        vec4 mvPosition = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D tMap; uniform vec3 uLight; varying vec2 vUv; varying vec3 vShirt, vPants, vSkin; varying float vShade;
      void main() {
        vec4 t = texture2D(tMap, vUv);
        // Far away a figure is a few pixels wide: it keeps its body instead of flickering in and out
        vec2 px = max(fwidth(vUv) * vec2(1536.0), vec2(1.0));
        if (t.a * (1.0 + log2(max(px.x, px.y)) * 0.3) < 0.45) discard;
        vec3 m = t.rgb / max(t.a, 0.5);
        vec3 c = m.r * vShirt + m.g * vPants + m.b * vSkin + vec3(0.012);
        // Under the roof a full stand reads as one dusky mass with a few bright coats in it, not as confetti
        c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 0.78) * mix(0.72, 1.0, smoothstep(0.15, 0.6, fract(vUv.y * 4.0)));
        gl_FragColor = vec4(c * uLight * vShade * vShade * 1.02, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.tMap.value = params.loadTexture(crowdUrl, false);
  mat.uniforms.uLight = params.uniforms.uCrowdLight;
  mat.uniforms.uTime = params.uniforms.uTime;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, setExcitement: (v) => (mat.uniforms.uMood.value = v) };
}

/** For every point of the ground, how far it lies outside the centerline. Coarse is enough: bends are wide. */
function lateralMap(track: TrackGeometryEngine): { texture: THREE.DataTexture; reach: THREE.Vector2 } {
  const W = 160;
  const H = 80;
  const reach = new THREE.Vector2(track.straightLength / 2 + track.turnRadius + 90, track.turnRadius + 90);
  const data = new Uint16Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const lat = track.lateralAt((((i + 0.5) / W) * 2 - 1) * reach.x, (((j + 0.5) / H) * 2 - 1) * reach.y);
      data[j * W + i] = THREE.DataUtils.toHalfFloat(THREE.MathUtils.clamp(lat, -120, 120));
    }
  const texture = new THREE.DataTexture(data, W, H, THREE.RedFormat, THREE.HalfFloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { texture, reach };
}

/** Grass blades that stay wrapped around the camera; hidden on sand and paving. */
export function createGrass(params: {
  track: TrackGeometryEngine;
  atmosphere: Atmosphere;
  count: number;
  apron: [number, number];
  uniforms: { uTime: { value: number }; uWind: { value: number }; uLight: { value: THREE.Color } };
}): THREE.Mesh {
  const { track, atmosphere } = params;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const rnd = seededRandom(5);
  if (ctx) {
    // A bunch, not a hedge: tall and close in the middle, leaning out and thinning towards the sides. Red how light, blue how dry a blade is
    for (let i = 0; i < 74; i++) {
      const off = (rnd() + rnd() + rnd()) / 1.5 - 1;
      const x = 128 + off * 92;
      const h = (40 + rnd() * 82) * (1 - 0.62 * Math.abs(off));
      const lean = off * 34 + (rnd() - 0.5) * 40;
      const w = 1.5 + rnd() * 1.5;
      ctx.fillStyle = `rgb(${Math.floor(60 + rnd() * 195)},0,${rnd() < 0.13 ? 255 : 0})`;
      ctx.beginPath();
      ctx.moveTo(x - w, 128);
      ctx.quadraticCurveTo(x - w * 0.7 + lean * 0.15, 128 - h * 0.6, x + lean, 128 - h);
      ctx.quadraticCurveTo(x + w * 0.7 + lean * 0.15, 128 - h * 0.55, x + w, 128);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  const geo = standingQuad();
  const pos = new Float32Array(params.count * 4);
  for (let i = 0; i < pos.length; i++) pos[i] = rnd();
  geo.instanceCount = params.count;
  geo.setAttribute('iRnd', new THREE.InstancedBufferAttribute(pos, 4));
  const halfW = track.config.trackWidth / 2;
  const lateral = lateralMap(track);
  const mat = new THREE.ShaderMaterial({
    fog: true,
    side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        tMap: { value: null },
        uLight: { value: new THREE.Color(atmosphere.spriteLight) },
        uSnow: { value: atmosphere.snow ? 1 : 0 },
        tLateral: { value: null },
        uReach: { value: lateral.reach },
        // Under the floodlights the grass is lit far brighter than the sky above it
        uLamp: { value: atmosphere.night ? 4.2 : 1.45 },
        uHalfW: { value: halfW },
        uApron: { value: new THREE.Vector2(params.apron[0], params.apron[1]).subScalar(track.straightLength / 2) },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      attribute vec4 iRnd; uniform float uTime, uWind, uSnow; uniform sampler2D tLateral; uniform vec2 uReach; uniform float uHalfW; uniform vec2 uApron; varying vec2 vUv; varying float vV;
      void main() {
        const float R = 19.0;
        vec2 fwd = -normalize(vec2(viewMatrix[0][2], viewMatrix[2][2]) + 1e-5);
        vec2 c = cameraPosition.xz + fwd * (R * 0.82);
        vec2 p = mod(iRnd.xy * 2.0 * R - c, 2.0 * R) - R + c;
        float lat = texture2D(tLateral, p / uReach * 0.5 + 0.5).r;
        float race = step(abs(lat), uHalfW + 0.1);
        float inner = step(-uHalfW - 16.6, lat) * step(lat, -uHalfW - 3.6);
        float apron = step(uHalfW + 2.3, lat) * step(uApron.x, p.x) * step(p.x, uApron.y) * step(0.0, p.y);
        float keep = 1.0;
        keep *= (1.0 - apron) * (1.0 - max(race, inner));
        float d = distance(p, cameraPosition.xz);
        keep *= 1.0 - smoothstep(R * 1.2, R * 1.75, d);
        float edge = exp(-pow((abs(lat) - uHalfW - 0.9) / 1.1, 2.0));
        float clump = 0.72 + 0.20 * sin(p.x * 1.3 + 2.0 * sin(p.y * 0.7)) + 0.16 * sin(p.y * 2.1 + p.x * 0.4);
        // Snow buries most of it; only the tallest bunches still look out
        keep *= mix(1.0, step(0.86, fract(iRnd.z * 7.3)), uSnow);
        float h = (0.10 + 0.15 * edge) * clump * (0.6 + 0.7 * iRnd.z) * step(0.05, keep) * keep;
        float a = iRnd.w * 3.14159;
        vec3 side = vec3(cos(a), 0.0, sin(a));
        float bend = sin(uTime * 2.4 + p.x * 0.7 + p.y * 0.9) * 0.05 * uWind * uv.y;
        vec3 w = vec3(p.x, 0.0, p.y) + side * (position.x * (0.34 + 0.3 * iRnd.z) + bend) + vec3(0.0, position.y * h, 0.0);
        vUv = uv; vV = iRnd.z;
        vec4 mvPosition = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D tMap; uniform vec3 uLight; uniform float uSnow, uLamp; varying vec2 vUv; varying float vV;
      void main() {
        vec4 t = texture2D(tMap, vUv);
        if (t.a < 0.4) discard;
        vec3 c = mix(vec3(0.052, 0.112, 0.024), vec3(0.112, 0.160, 0.046), vV) * (0.34 + 1.05 * vUv.y) * (0.55 + t.r * 0.75);
        c = mix(c, vec3(0.20, 0.17, 0.085) * (0.45 + 0.7 * vUv.y), t.b * 0.8);
        c = mix(c, vec3(0.62, 0.67, 0.74), uSnow * (0.55 + 0.4 * smoothstep(0.1, 0.7, vUv.y)));
        gl_FragColor = vec4(c * uLight * uLamp, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.tMap.value = tex;
  mat.uniforms.tLateral.value = lateral.texture;
  mat.addEventListener('dispose', () => lateral.texture.dispose());
  mat.uniforms.uTime = params.uniforms.uTime;
  mat.uniforms.uWind = params.uniforms.uWind;
  mat.uniforms.uLight = params.uniforms.uLight;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.texture = tex;
  return mesh;
}
