import * as THREE from 'three';
import { TrackGeometryEngine } from '../TrackGeometryEngine';
import { Atmosphere } from './atmosphere';
import { seededRandom } from './meshBuilder';
import { SeatSpot } from './structures';

const CONFETTI_SECONDS = 20;

export interface CrowdFlair {
  group: THREE.Group;
  /** A replay of the drive to the line has no paper in the air yet. */
  holdConfetti: (held: boolean) => void;
  /** Shared with the crowd: 0 relaxed, 1 everyone on their feet. */
  setExcitement: (v: number) => void;
  /** Paper falls over the finish straight, once. */
  celebrate: () => void;
}

/** What the crowd holds and throws: flags in racing silks, camera flashes and confetti. */
export function createCrowdFlair(params: {
  track: TrackGeometryEngine;
  seats: SeatSpot[];
  silks: [string, string][];
  atmosphere: Atmosphere;
  uniforms: { uTime: { value: number }; uCrowdLight: { value: THREE.Color } };
  detail: number;
}): CrowdFlair {
  const { track, seats, silks, atmosphere } = params;
  const group = new THREE.Group();
  const rnd = seededRandom(90210);
  const uMood = { value: 0.15 };
  const uTime = params.uniforms.uTime;
  const pick = (count: number) => {
    const keep = Math.min(1, count / Math.max(1, seats.length));
    return seats.filter(() => rnd() < keep);
  };
  const c = new THREE.Color();

  // ---------------------------------------------------------------- flags
  const holders = pick(Math.round(150 * params.detail));
  const cloth = new THREE.PlaneGeometry(1, 1, 5, 1).translate(0.5, 0.5, 0);
  const flags = new THREE.InstancedBufferGeometry();
  flags.setIndex(cloth.index);
  flags.setAttribute('position', cloth.attributes.position);
  const pos: number[] = [];
  const one: number[] = [];
  const two: number[] = [];
  for (const s of holders) {
    pos.push(s.x, s.y, s.z, rnd());
    const silk = silks[Math.floor(rnd() * silks.length)];
    c.set(silk[0]);
    one.push(c.r, c.g, c.b);
    c.set(silk[1]);
    two.push(c.r, c.g, c.b);
  }
  flags.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 4));
  flags.setAttribute('iOne', new THREE.InstancedBufferAttribute(new Float32Array(one), 3));
  flags.setAttribute('iTwo', new THREE.InstancedBufferAttribute(new Float32Array(two), 3));
  flags.instanceCount = holders.length;
  const flagMat = new THREE.ShaderMaterial({
    fog: true,
    side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uLight: { value: new THREE.Color(atmosphere.night ? '#a9b2c8' : atmosphere.spriteLight) } },
    ]),
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      attribute vec4 iPos; attribute vec3 iOne, iTwo; uniform float uTime, uMood;
      varying vec2 vUv; varying vec3 vOne, vTwo; varying float vShade, vKind;
      void main() {
        vec3 toCam = cameraPosition - iPos.xyz; toCam.y = 0.0;
        vec3 side = normalize(vec3(toCam.z, 0.0, -toCam.x) + 1e-5);
        float r = iPos.w;
        float show = smoothstep(r * 0.62, r * 0.62 + 0.14, uMood);
        // The pole swings over the head; the cloth lags behind it.
        float swing = sin(uTime * (3.2 + r * 2.4) + r * 40.0) * (0.25 + 0.5 * uMood);
        float k = position.x;
        float ripple = sin(k * 5.0 - uTime * 11.0 + r * 20.0) * 0.07 * k;
        vec2 p = vec2(k * (0.75 + r * 0.45) + 0.02, 0.32 + position.y * (0.42 + r * 0.2) + ripple);
        if (r > 0.5) p.x = -p.x;
        float s = sin(swing), co = cos(swing);
        p = mat2(co, s, -s, co) * p;
        vec3 w = iPos.xyz + vec3(0.0, 1.62 + 0.12 * abs(sin(uTime * 5.0 + r * 31.0)) * uMood, 0.0)
          + (side * p.x + vec3(0.0, p.y, 0.0)) * show;
        vUv = position.xy; vOne = iOne; vTwo = iTwo; vKind = floor(fract(r * 37.0) * 4.0);
        vShade = 0.86 + 1.6 * ripple;
        vec4 mvPosition = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uLight; varying vec2 vUv; varying vec3 vOne, vTwo; varying float vShade, vKind;
      void main() {
        float m = vKind < 0.5 ? step(0.5, vUv.y)
          : vKind < 1.5 ? step(0.5, fract(vUv.x * 2.5))
          : vKind < 2.5 ? step(length((vUv - 0.5) * vec2(1.6, 1.0)), 0.3)
          : step(abs(vUv.x - vUv.y), 0.22);
        gl_FragColor = vec4(mix(vOne, vTwo, m) * uLight * vShade * 1.35, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  flagMat.uniforms.uTime = uTime;
  flagMat.uniforms.uMood = uMood;
  flagMat.uniforms.uLight = params.uniforms.uCrowdLight;

  // ---------------------------------------------------------------- camera flashes
  const shooters = pick(Math.round(260 * params.detail));
  const flashes = new THREE.BufferGeometry();
  const fp: number[] = [];
  const fs: number[] = [];
  for (const s of shooters) {
    fp.push(s.x, s.y + 1.55, s.z);
    fs.push(rnd());
  }
  flashes.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  flashes.setAttribute('aSeed', new THREE.Float32BufferAttribute(fs, 1));
  const flashMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime, uMood, uDim: { value: atmosphere.night ? 1 : 0.75 } },
    vertexShader: /* glsl */ `
      attribute float aSeed; uniform float uTime, uMood; varying float vA;
      void main() {
        // Everyone fires at a random moment inside their own window of a few seconds.
        float t = uTime * 0.42 + aSeed * 17.0; float n = floor(t);
        float when = fract(sin(n * 12.98 + aSeed * 78.2) * 43758.5);
        float d = fract(t) - when;
        vA = step(0.0, d) * exp(-max(d, 0.0) * 70.0) * smoothstep(0.35, 0.85, uMood);
        vec4 mv = viewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = vA > 0.02 ? clamp(900.0 / -mv.z, 5.0, 46.0) : 0.0;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDim; varying float vA;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float core = exp(-dot(p, p) * 7.0) + 0.5 * exp(-abs(p.x) * 14.0 - abs(p.y) * 2.6) + 0.5 * exp(-abs(p.y) * 14.0 - abs(p.x) * 2.6);
        gl_FragColor = vec4(vec3(0.92, 0.96, 1.0) * core * vA * uDim, 1.0);
      }`,
  });

  // ---------------------------------------------------------------- confetti
  const finish = track.sampleCenterline(track.finishArcS);
  const paper = new THREE.InstancedBufferGeometry();
  const count = Math.round(900 * params.detail);
  const bits = new Float32Array(count * 4);
  for (let i = 0; i < bits.length; i++) bits[i] = rnd();
  const tint = new Float32Array(count * 3);
  const papers = ['#ffc52e', '#e30a17', '#ffffff', '#1b8f5a', '#2f6fc4', '#ffc52e'];
  for (let i = 0; i < count; i++) c.set(papers[Math.floor(rnd() * papers.length)]).toArray(tint, i * 3);
  paper.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  paper.setIndex([0, 1, 2, 0, 2, 3]);
  paper.setAttribute('iRnd', new THREE.InstancedBufferAttribute(bits, 4));
  paper.setAttribute('iTint', new THREE.InstancedBufferAttribute(tint, 3));
  paper.instanceCount = count;
  const uStart = { value: -1 };
  const paperMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime,
      uStart,
      uCentre: { value: new THREE.Vector3(finish.x + 10, 0, finish.z) },
      uHalf: { value: track.config.trackWidth / 2 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 iRnd; attribute vec3 iTint; uniform float uTime, uStart, uHalf; uniform vec3 uCentre; varying vec3 vC;
      void main() {
        float t = uTime - uStart - iRnd.w * 1.4;
        // Cannons on the outer rail throw it up, then it drifts down over the track.
        float up = 1.0 - exp(-max(t, 0.0) * 3.2);
        vec3 p = uCentre + vec3((iRnd.x - 0.5) * 78.0, 0.0, uHalf + 2.0 - up * iRnd.y * (uHalf * 2.0 + 4.0));
        p.y = up * (7.0 + 8.0 * iRnd.z) - max(t, 0.0) * (0.9 + iRnd.z * 0.9);
        p.xz += vec2(sin(t * 1.7 + iRnd.x * 20.0), cos(t * 1.3 + iRnd.y * 20.0)) * 0.6;
        float a = t * (3.0 + iRnd.y * 6.0) + iRnd.x * 6.28;
        vec3 u = vec3(cos(a), 0.0, sin(a)); vec3 v = vec3(sin(a) * sin(a * 0.7), cos(a * 0.7), -cos(a) * sin(a * 0.7));
        float size = step(0.0, t) * step(0.02, p.y) * (0.09 + 0.07 * iRnd.z);
        vC = iTint * (0.6 + 0.55 * abs(cos(a * 0.7)));
        gl_Position = projectionMatrix * viewMatrix * vec4(p + (u * position.x + v * position.y * 0.62) * size, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC;
      void main() {
        gl_FragColor = vec4(vC, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const flagMesh = new THREE.Mesh(flags, flagMat);
  const flashMesh = new THREE.Points(flashes, flashMat);
  const paperMesh = new THREE.Mesh(paper, paperMat);
  for (const m of [flagMesh, flashMesh, paperMesh]) m.frustumCulled = false;
  flashMesh.renderOrder = 4;
  paperMesh.visible = false;
  paperMesh.onAfterRender = () => {
    if (uTime.value - uStart.value > CONFETTI_SECONDS) paperMesh.visible = false;
  };
  group.add(flagMesh, flashMesh, paperMesh);

  return {
    group,
    holdConfetti: (held) => {
      paperMesh.visible = !held && uStart.value >= 0 && uTime.value - uStart.value <= CONFETTI_SECONDS;
    },
    setExcitement: (v) => (uMood.value = v),
    celebrate: () => {
      if (uStart.value >= 0) return;
      uStart.value = uTime.value;
      paperMesh.visible = true;
    },
  };
}
