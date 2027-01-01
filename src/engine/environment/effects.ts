import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HorseSimState, SurfaceType } from '../../types/game';
import { Atmosphere, sunDirection } from './atmosphere';

const FOOT_PHASES = [0.02, 0.16, 0.34, 0.5];
/** Hind right, hind left, fore right, fore left. */
const FOOT_LONG = [-0.72, -0.62, 0.5, 0.68];
const FOOT_LAT = [0.15, -0.15, 0.12, -0.12];

interface Puff {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; max: number; size: number; spin: number; heavy: number;
}

const blank = (): Puff => ({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, spin: 0, heavy: 0 });

/** Dust, clods, hoof prints and rain. Every pool is fixed-size; nothing allocates while racing. */
export class TrackEffects {
  public readonly group = new THREE.Group();
  /** The horse whose rider's eyes are the lens: what the others throw up flies at it. */
  public riderId: string | null = null;
  /** Clods vanish between these two distances from the lens, metres. */
  private readonly clodNear = { value: new THREE.Vector2(1.2, 3.2) };
  private readonly dry = new THREE.Color();
  private readonly soaked = new THREE.Color();
  private readonly tint = new THREE.Color();
  /** Velocity of the field, m/s. */
  public readonly travel = new THREE.Vector3();
  private readonly lastFocus = new THREE.Vector3(NaN, 0, 0);
  private readonly puffs: Puff[];
  private readonly clods: Puff[];
  private readonly puffMesh: THREE.Mesh;
  private readonly puffPos: THREE.InstancedBufferAttribute;
  private readonly puffDat: THREE.InstancedBufferAttribute;
  private readonly clodMesh: THREE.InstancedMesh;
  private readonly printMesh: THREE.Mesh;
  private readonly printDat: THREE.InstancedBufferAttribute;
  private readonly rainMesh: THREE.Mesh | null = null;
  private readonly curtainMesh: THREE.Mesh | null = null;
  private readonly rainUniforms = { uTime: { value: 0 }, uAmount: { value: 0 }, uTravel: { value: this.travel }, uSnow: { value: 0 }, uGust: { value: 0 } };
  private readonly lastBeat = new Map<string, number>();
  private readonly puffMat: THREE.ShaderMaterial;
  private puffCursor = 0;
  private clodCursor = 0;
  private printCursor = 0;
  private printCount: number;
  /** 0 on a warm day, 1 in the snow: how much of a horse's breath is seen. */
  private readonly chill: number;
  /** Where every horse's nostrils are, kept up to date by whoever poses the horses. */
  public readonly muzzles = new Map<string, THREE.Vector3>();
  private readonly nextSteam = new Map<string, number>();
  private readonly homeAt = new Map<string, number>();
  private readonly nextBreath = new Map<string, number>();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(
    private readonly surface: SurfaceType,
    atmosphere: Atmosphere,
    detail: number,
    light: { value: THREE.Color }
  ) {
    // Overcast, wet and floodlit air is cold enough to see a horse breathe
    this.chill = atmosphere.snow ? 1 : atmosphere.night || atmosphere.rain > 0 ? 0.45 : 0;
    const puffCount = Math.round((atmosphere.snow ? 460 : 300) * detail);
    this.puffs = Array.from({ length: puffCount }, blank);
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.puffPos = new THREE.InstancedBufferAttribute(new Float32Array(puffCount * 4), 4);
    this.puffDat = new THREE.InstancedBufferAttribute(new Float32Array(puffCount * 2), 2);
    this.puffPos.setUsage(THREE.DynamicDrawUsage);
    this.puffDat.setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute('iPos', this.puffPos);
    quad.setAttribute('iDat', this.puffDat);
    quad.instanceCount = puffCount;
    this.dry.set(surface === 'dirt' ? '#bda98e' : surface === 'turf' ? '#d9dcd2' : '#8d8478');
    this.soaked.set(surface === 'dirt' ? '#a09484' : surface === 'turf' ? '#d9dcd2' : '#a3a09b');
    const dust = surface === 'dirt' ? '#bda98e' : surface === 'turf' ? '#d9dcd2' : '#8d8478';
    this.puffMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uColor: { value: new THREE.Color(dust) },
          uBreath: { value: new THREE.Color('#e9eef4') },
          uStrength: { value: surface === 'dirt' ? 0.5 : 0.2 },
          uLight: { value: null },
        },
      ]),
      vertexShader: /* glsl */ `
        #include <common>
        #include <fog_pars_vertex>
        attribute vec4 iPos; attribute vec2 iDat; varying vec2 vP; varying float vA; varying float vSeed; varying float vBreath;
        void main() {
          vA = abs(iDat.x); vBreath = step(iDat.x, 0.0); vSeed = iDat.y;
          float c = cos(iDat.y), s = sin(iDat.y);
          vP = position.xy;
          vec4 mvPosition = viewMatrix * vec4(iPos.xyz, 1.0);
          mvPosition.xy += mat2(c, s, -s, c) * position.xy * iPos.w;
          // fade when the lens is inside the cloud
          vA *= vBreath > 0.5 ? smoothstep(0.3, 1.2, -mvPosition.z) : smoothstep(0.8, 3.2, -mvPosition.z);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <fog_pars_fragment>
        uniform vec3 uColor, uBreath, uLight; uniform float uStrength; varying vec2 vP; varying float vA, vSeed, vBreath;
        float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
        void main() {
          float r = length(vP);
          float cloud = n(vP * 2.1 + vSeed * 7.0) * 0.6 + n(vP * 4.7 - vSeed * 3.0) * 0.4;
          float a = smoothstep(1.0, 0.15, r + (0.5 - cloud) * 0.75) * vA * mix(uStrength, 0.95, vBreath);
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(uColor, uBreath, vBreath) * uLight * (0.86 + 0.32 * cloud + 0.12 * vP.y), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.puffMat.uniforms.uLight = light;
    this.puffMesh = new THREE.Mesh(quad, this.puffMat);
    this.puffMesh.frustumCulled = false;
    this.puffMesh.renderOrder = 20;

    const clodCount = Math.round(760 * detail);
    this.clods = Array.from({ length: clodCount }, blank);
    // Corners shared by all faces: a crumbling lump is rounded, not cut like a stone
    const ball = new THREE.IcosahedronGeometry(1, detail > 0.5 ? 3 : 2);
    ball.deleteAttribute('uv');
    ball.deleteAttribute('normal');
    const clodGeo = mergeVertices(ball, 1e-3);
    ball.dispose();
    const cp = clodGeo.getAttribute('position');
    for (let i = 0; i < cp.count; i++) {
      const [x, y, z] = [cp.getX(i), cp.getY(i), cp.getZ(i)];
      // A torn-off lump: broken lobes, and crumbs along every edge
      const k = 0.72 + 0.24 * Math.abs(Math.sin(x * 3.1 + y * 2.3 + 1)) + 0.2 * Math.sin(y * 5.7 + z * 4.1) + 0.07 * Math.sin(x * 9 + z * 7) * Math.sin(y * 8 + x * 4);
      cp.setXYZ(i, cp.getX(i) * k, cp.getY(i) * k * 0.7, cp.getZ(i) * k);
    }
    clodGeo.computeVertexNormals();
    const clodMat = new THREE.MeshLambertMaterial();
    clodMat.onBeforeCompile = (shader) => {
      shader.uniforms.uNear = this.clodNear;
      // A clod flying past the lens would fill the picture; let it vanish first.
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uNear; varying vec3 vLump;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLump = position * 1.7 + instanceMatrix[3].w;
        transformed *= smoothstep(uNear.x, uNear.y, distance((modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz, cameraPosition));`
      );
      // Grains on the lump: each catches the light its own way, and the hollows between the lobes stay damp and dark
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          varying vec3 vLump;
          float lumpHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          float lump(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(lumpHash(i), lumpHash(i + vec3(1, 0, 0)), f.x), mix(lumpHash(i + vec3(0, 1, 0)), lumpHash(i + vec3(1, 1, 0)), f.x), f.y),
              mix(mix(lumpHash(i + vec3(0, 0, 1)), lumpHash(i + vec3(1, 0, 1)), f.x), mix(lumpHash(i + vec3(0, 1, 1)), lumpHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`
        )
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat coarse = lump(vLump * 2.6), fine = lump(vLump * 11.0);\ndiffuseColor.rgb *= (0.42 + 0.75 * coarse) * (0.62 + 0.76 * fine);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + 0.9 * (vec3(lump(vLump * 11.0 + 5.0), lump(vLump * 11.0 + 23.0), lump(vLump * 11.0 + 41.0)) - 0.5) + 0.8 * (vec3(lump(vLump * 4.0 + 9.0), lump(vLump * 4.0 + 31.0), lump(vLump * 4.0 + 57.0)) - 0.5));');
    };
    this.clodMesh = new THREE.InstancedMesh(
      clodGeo,
      clodMat,
      clodCount
    );
    this.clodMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.clodMesh.frustumCulled = false;
    for (let i = 0; i < clodCount; i++) this.clodMesh.setColorAt(i, this.dry);
    this.clodMesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);

    this.printCount = Math.round(1100 * detail);
    const flat = new THREE.InstancedBufferGeometry();
    flat.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    flat.setIndex([0, 2, 1, 0, 3, 2]);
    this.printDat = new THREE.InstancedBufferAttribute(new Float32Array(this.printCount * 4), 4);
    this.printDat.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < this.printCount; i++) this.printDat.setY(i, -50);
    flat.setAttribute('iDat', this.printDat);
    flat.instanceCount = this.printCount;
    this.printMesh = new THREE.Mesh(
      flat,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        uniforms: {
          uDark: { value: new THREE.Color(surface === 'turf' ? '#141d0a' : '#2a1d12') },
          uDeep: { value: surface === 'turf' ? 0.2 : surface === 'dirt' ? 0.74 : 0.5 },
          uSun: { value: sunDirection(atmosphere) },
          uSoft: { value: 0.25 + 0.75 * atmosphere.shadowStrength },
        },
        vertexShader: /* glsl */ `
          attribute vec4 iDat; varying vec2 vP, vAxis; varying float vFar, vOwn;
          void main() {
            float c = cos(iDat.w), s = sin(iDat.w); vP = position.xz; vAxis = vec2(c, s); vOwn = fract(iDat.x * 3.7 + iDat.z * 5.3);
            vec2 o = mat2(c, s, -s, c) * (position.xz * 0.165);
            vec4 mv = viewMatrix * vec4(iDat.x + o.x, iDat.y + 0.012, iDat.z + o.y, 1.0);
            vFar = 1.0 - smoothstep(16.0, 34.0, -mv.z);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uDark, uSun; uniform float uDeep, uSoft; varying vec2 vP, vAxis; varying float vFar, vOwn;
          float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
          float n(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f);
            return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
          // The shoe as it left the ground: an iron bow pressed in, the frog between its arms, sand pushed up behind and around
          float rise(vec2 p) {
            p += (vec2(n(p * 5.0 + vOwn * 40.0), n(p * 5.0 + 9.0 + vOwn * 40.0)) - 0.5) * 0.22;
            float r = length(p * vec2(0.92, 1.08));
            float sole = 1.0 - smoothstep(0.40, 0.60, r);
            float bow = exp(-pow((r - 0.43) / 0.10, 2.0)) * smoothstep(-0.42, -0.20, p.x);
            float rim = exp(-pow((r - 0.68) / 0.10, 2.0)) * (0.45 + 0.75 * smoothstep(0.1, -0.5, p.x));
            return rim * 0.55 - sole * 0.55 - bow * 0.50 + (n(p * 13.0) - 0.5) * 0.30 * (1.0 - smoothstep(0.7, 1.0, r));
          }
          void main() {
            float e = 0.05, at = rise(vP);
            vec2 g = vec2(rise(vP + vec2(e, 0.0)) - at, rise(vP + vec2(0.0, e)) - at) / e;
            vec2 sun = vec2(dot(uSun.xz, vAxis), dot(uSun.xz, vec2(-vAxis.y, vAxis.x)));
            float lit = clamp(-dot(g, sun) * 0.34, -1.0, 1.0) * uSoft + min(0.0, at) * 0.42;
            float fade = (1.0 - smoothstep(0.78, 0.98, length(vP))) * uDeep * vFar;
            gl_FragColor = lit < 0.0 ? vec4(uDark, min(0.85, -lit) * fade) : vec4(1.0, 0.86, 0.66, min(0.30, lit * 0.34) * fade);
          }`,
      })
    );
    this.printMesh.frustumCulled = false;
    this.printMesh.renderOrder = 2;
    this.group.add(this.printMesh, this.clodMesh, this.puffMesh);

    this.rainUniforms.uSnow.value = atmosphere.snow ? 1 : 0;
    if (atmosphere.rain > 0 || detail > 0.4) {
      const drops = Math.round(2300 * Math.max(0.4, detail));
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      const r = new Float32Array(drops * 3);
      for (let i = 0; i < r.length; i++) r[i] = Math.random();
      g.setAttribute('iRnd', new THREE.InstancedBufferAttribute(r, 3));
      g.instanceCount = drops;
      this.rainMesh = new THREE.Mesh(
        g,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: this.rainUniforms,
          vertexShader: /* glsl */ `
            attribute vec3 iRnd; uniform float uTime, uAmount, uSnow, uGust; uniform vec3 uTravel; varying float vA; varying vec4 vS;
            void main() {
              vS = vec4(0.0);
              vec3 box = mix(vec3(26.0, 13.0, 26.0), vec3(17.0, 9.0, 17.0), uSnow);
              vec3 v = mix(vec3(1.2 + 3.4 * uGust, -11.5 - iRnd.x * 3.0, 0.5 + 1.8 * uGust), vec3(0.9 + sin(iRnd.y * 40.0) * 0.5, -1.25 - iRnd.x * 0.7, 0.5), uSnow);
              if (uSnow < 0.5 && iRnd.x < 0.3) {
                // What the drops do where they land: a crown of water that jumps up and is gone
                float at = uTime * 3.2 + iRnd.y * 7.0; float turn = floor(at), t = fract(at);
                vec2 spot = fract(sin(vec2(dot(iRnd.xy + turn, vec2(12.99, 78.23)), dot(iRnd.zy + turn, vec2(39.35, 11.14)))) * 43758.5);
                vec3 g = vec3(mod(spot * 18.0 - cameraPosition.xz, 18.0) - 9.0 + cameraPosition.xz, 0.0).xzy;
                float rise = 0.07 * sin(min(1.0, t * 2.5) * 3.14159);
                vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
                vA = step(iRnd.z, uAmount) * step(t, 0.4) * position.y * smoothstep(2.0, 6.0, distance(g, cameraPosition));
                gl_Position = projectionMatrix * viewMatrix * vec4(g + right * position.x * (0.018 + 0.05 * t) + vec3(0.0, rise * position.y + 0.01, 0.0), 1.0);
                return;
              }
              vec3 p = mod(iRnd * box + v * uTime - cameraPosition, box) - box * 0.5 + cameraPosition;
              float far = distance(p, cameraPosition);
              if (uSnow > 0.5) {
                // A flake flutters; the open shutter draws it out along its path past the lens, and close by it is out of focus
                p += vec3(sin(uTime * 2.1 + iRnd.x * 60.0), 0.4 * sin(uTime * 3.3 + iRnd.z * 50.0), cos(uTime * 1.7 + iRnd.y * 70.0)) * 0.16;
                float r = (0.011 + 0.024 * iRnd.y * iRnd.y) * (1.0 + 1.8 * smoothstep(3.5, 0.8, far));
                vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p + (uTravel - v) * 0.0065, 1.0);
                vec2 dir = b.xy - a.xy; float len = length(dir); dir = len > 1e-4 ? dir / len : vec2(0.0, 1.0);
                float along = position.y * (len + 2.0 * r) - r;
                a.xy += dir * along + vec2(dir.y, -dir.x) * position.x * 2.0 * r;
                vS = vec4(position.x * 2.0 * r, along, len, r);
                vA = step(iRnd.z, uAmount) * smoothstep(0.45, 1.1, far) * mix(1.9, 0.9, smoothstep(3.0, 0.8, far)) * sqrt(2.0 * r / (len + 2.0 * r)) * (1.0 - smoothstep(6.5, 8.5, far));
                gl_Position = projectionMatrix * a;
                return;
              }
              // What the eye sees is the drop's path past the moving lens
              vec3 up = -(v - uTravel) * 0.034;
              vec3 toCam = normalize(cameraPosition - p);
              vec3 side = normalize(cross(up, toCam)) * 0.011;
              // A drop right at the lens would cross the picture as a white bar
              vA = step(iRnd.z, uAmount) * position.y * smoothstep(0.9, 2.4, far);
              gl_Position = projectionMatrix * viewMatrix * vec4(p + side * position.x + up * position.y, 1.0);
            }`,
          fragmentShader: /* glsl */ `
            varying float vA; varying vec4 vS;
            void main() {
              if (vA < 0.01) discard;
              float a = vA * 0.38; vec3 c = vec3(0.82, 0.87, 0.93);
              if (vS.w > 0.0) {
                float d = length(vec2(vS.x, vS.y - clamp(vS.y, 0.0, vS.z))) / vS.w;
                a = min(0.95, vA * 0.62 * (1.0 - smoothstep(0.25, 1.0, d))); c = vec3(0.93, 0.95, 0.99);
              }
              gl_FragColor = vec4(c, a);
            }`,
        })
      );
      this.rainMesh.frustumCulled = false;
      this.rainMesh.renderOrder = 30;
      this.group.add(this.rainMesh);

      // Rain further off is not single drops but grey sheets that the wind drags across the track
      const sheets = new THREE.InstancedBufferGeometry();
      sheets.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
      sheets.setIndex([0, 1, 2, 0, 2, 3]);
      const count = Math.round(56 * Math.max(0.5, detail));
      const at = new Float32Array(count * 3);
      for (let i = 0; i < at.length; i++) at[i] = Math.random();
      sheets.setAttribute('iRnd', new THREE.InstancedBufferAttribute(at, 3));
      sheets.instanceCount = count;
      this.curtainMesh = new THREE.Mesh(
        sheets,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          uniforms: { ...this.rainUniforms, uLight: light },
          vertexShader: /* glsl */ `
            attribute vec3 iRnd; uniform float uTime, uAmount, uGust; varying vec2 vP; varying float vA, vSeed;
            void main() {
              vec2 box = vec2(84.0); vec2 drift = vec2(2.4, 1.1) * uTime;
              vec2 c = mod(iRnd.xy * box + drift - cameraPosition.xz, box) - box * 0.5; float far = length(c);
              vec2 side = normalize(vec2(-c.y, c.x) + 1e-4); float wide = 2.6 + 3.4 * iRnd.z;
              vec3 p = vec3(c.x + cameraPosition.x, 0.0, c.y + cameraPosition.z);
              p.xz += side * position.x * wide; p.y = position.y * (10.0 + 4.0 * iRnd.z);
              p.x += position.y * (0.6 + 2.4 * uGust);
              vP = vec2(position.x * wide, p.y); vSeed = iRnd.x * 37.0;
              vA = smoothstep(9.0, 17.0, far) * (1.0 - smoothstep(34.0, 42.0, far)) * uAmount * (0.45 + 0.9 * uGust) * (1.0 - position.x * position.x);
              gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
            }`,
          fragmentShader: /* glsl */ `
            uniform float uTime; uniform vec3 uLight; varying vec2 vP; varying float vA, vSeed;
            float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
            void main() {
              float col = floor(vP.x * 26.0); float k = h(vec2(col, vSeed));
              float y = vP.y * (0.42 + 0.3 * k) + uTime * (5.2 + 2.2 * k) + k * 19.0;
              float streak = step(0.52, h(vec2(col, floor(y) + vSeed))) * smoothstep(0.0, 0.35, fract(y)) * smoothstep(1.0, 0.55, fract(y));
              float a = vA * (0.05 + 0.34 * streak * smoothstep(0.5, 0.1, abs(fract(vP.x * 26.0) - 0.5))) * smoothstep(0.0, 1.2, vP.y);
              if (a < 0.003) discard;
              gl_FragColor = vec4(uLight * 0.85 + 0.08, a);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }`,
        })
      );
      this.curtainMesh.frustumCulled = false;
      this.curtainMesh.renderOrder = 29;
      if (!atmosphere.snow) this.group.add(this.curtainMesh);
    }
  }

  /** Colours the clod about to be thrown: earth, or water off a soaked track. */
  private paintClod(wetness: number) {
    const c = this.tint;
    if (Math.random() < wetness * 0.55 - 0.12) {
      c.set('#8b959b').multiplyScalar(0.45 + Math.random() * 0.4);
      this.clods[this.clodCursor].size *= 0.45;
    } else {
      c.set(this.surface === 'turf' ? (Math.random() < 0.35 ? '#4c5a26' : '#43381f') : this.surface === 'dirt' ? '#66584a' : '#3a332c');
      c.multiplyScalar((0.8 + Math.random() * 0.45) * (1 - 0.42 * Math.min(1, wetness)));
    }
    this.clodMesh.setColorAt(this.clodCursor, c);
    this.clodMesh.instanceColor!.needsUpdate = true;
  }

  private spawn(pool: Puff[], cursor: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number) {
    const p = pool[cursor];
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = life; p.max = life; p.size = size;
    p.spin = Math.random() * 6.28;
  }

  update(dt: number, time: number, horses: HorseSimState[], focus: THREE.Vector3, rain: number, wetness: number) {
    const dusty = Math.max(0, 1 - wetness * 1.1);
    // Wet turf throws up a pale spray instead of dust
    const spray = Math.min(1, wetness * 1.3) * (this.surface === 'dirt' ? 0.8 : 1);
    (this.puffMat.uniforms.uColor.value as THREE.Color).copy(this.dry).lerp(this.soaked, Math.min(1, wetness * 1.4));
    this.puffMat.uniforms.uStrength.value = this.surface === 'dirt' ? 0.5 - 0.16 * Math.min(1, wetness) : 0.2 + 0.1 * Math.min(1, wetness);
    const rider = this.riderId ? horses.find((h) => h.id === this.riderId) : undefined;
    this.clodNear.value.set(rider ? 0.28 : 1.2, rider ? 0.95 : 3.2);
    const jump = this.lastFocus.distanceToSquared(focus);
    if (dt > 0.001 && jump < 9) this.travel.lerp(this.p.subVectors(focus, this.lastFocus).divideScalar(dt), Math.min(1, dt * 6));
    this.lastFocus.copy(focus);
    for (const h of horses) {
      if (this.chill > 0) this.breathe(h, time, Math.hypot(h.worldX - focus.x, h.worldZ - focus.z));
      if (h.speedKmh < 10) continue;
      let beat = 0;
      for (let k = 0; k < 4; k++) if (h.stridePhase >= FOOT_PHASES[k]) beat = k;
      if (this.lastBeat.get(h.id) === beat) continue;
      this.lastBeat.set(h.id, beat);
      const dx = h.worldX - focus.x;
      const dz = h.worldZ - focus.z;
      if (dx * dx + dz * dz > 75 * 75) continue;
      const fx = Math.cos(h.headingRad);
      const fz = Math.sin(h.headingRad);
      const x = h.worldX + fx * FOOT_LONG[beat] - fz * FOOT_LAT[beat];
      const z = h.worldZ + fz * FOOT_LONG[beat] + fx * FOOT_LAT[beat];
      this.printDat.setXYZW(this.printCursor, x, h.worldY, z, h.headingRad + (Math.random() - 0.5) * 0.3);
      this.printCursor = (this.printCursor + 1) % this.printCount;
      this.printDat.needsUpdate = true;

      const effort = Math.min(1, h.speedKmh / 62) * (h.sprint.activeBoostRemaining > 0 ? 1.35 : 1);
      const hind = beat < 2;
      const throwN = this.surface === 'synthetic' ? 2 : Math.round((hind ? 8 : 4) * (1 + wetness));
      for (let c = 0; c < throwN; c++) {
        const k = 2.2 + Math.random() * 4.2 * effort;
        this.spawn(
          this.clods, this.clodCursor, x, h.worldY + 0.05, z,
          -fx * k + (Math.random() - 0.5) * 1.5 + fx * h.speedMs * 0.16,
          1.6 + Math.random() * 3.2 * effort,
          -fz * k + (Math.random() - 0.5) * 1.5 + fz * h.speedMs * 0.16,
          1.0, 0.007 + Math.random() ** 4 * (0.055 + 0.02 * wetness)
        );
        this.paintClod(wetness);
        this.clodCursor = (this.clodCursor + 1) % this.clods.length;
      }
      if (rider && rider !== h) this.pelt(rider, h, x, z, wetness);
      if (Math.max(dusty, spray) > 0.05 && Math.random() < (this.surface === 'dirt' ? 1 : 0.5 + 0.4 * spray)) {
        const drag = h.speedMs * 0.3;
        this.spawn(
          this.puffs, this.puffCursor, x - fx * 0.2, h.worldY + 0.12, z - fz * 0.2,
          fx * drag + (Math.random() - 0.5) * 1.1, 0.5 + Math.random() * 0.8, fz * drag + (Math.random() - 0.5) * 1.1,
          1.1 + Math.random() * 1.1, (0.3 + Math.random() * 0.25) * (0.6 + 0.4 * effort)
        );
        this.puffs[this.puffCursor].heavy = Math.max(dusty, spray);
        this.puffCursor = (this.puffCursor + 1) % this.puffs.length;
      }
    }

    for (let i = 0; i < this.puffs.length; i++) {
      const p = this.puffs[i];
      if (p.life <= 0) {
        this.puffDat.setX(i, 0);
        this.puffPos.setY(i, -50);
        continue;
      }
      p.life -= dt;
      const breath = p.heavy < 0;
      const drag = Math.exp(-dt * (breath ? 4.4 : 1.9));
      p.vx *= drag; p.vy *= drag; p.vz *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const t = 1 - Math.max(0, p.life) / p.max;
      this.puffPos.setXYZW(i, p.x, p.y + t * 0.3, p.z, p.size * (breath ? 1 + 9.5 * Math.sqrt(t) : 1 + t * 3.6));
      this.puffDat.setXY(i, Math.min(1, t * (breath ? 22 : 7)) * (1 - t) * (1 - t) * p.heavy, p.spin + t * 0.5);
    }
    this.puffPos.needsUpdate = true;
    this.puffDat.needsUpdate = true;

    for (let i = 0; i < this.clods.length; i++) {
      const p = this.clods[i];
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= 9.81 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.01) p.life = 0;
      }
      const s = p.life > 0 ? p.size : 0;
      this.e.set(p.spin + time * 9, p.spin * 2 + time * 7, 0);
      this.m.compose(this.p.set(p.x, p.y, p.z), this.q.setFromEuler(this.e), this.s.setScalar(s));
      this.clodMesh.setMatrixAt(i, this.m);
    }
    this.clodMesh.instanceMatrix.needsUpdate = true;

    if (this.rainMesh) {
      this.rainUniforms.uTime.value = time;
      // The wind comes and goes, and the rain with it
      const gust = 0.5 + 0.32 * Math.sin(time * 0.47) + 0.18 * Math.sin(time * 1.31 + 2);
      this.rainUniforms.uGust.value += (gust - this.rainUniforms.uGust.value) * Math.min(1, dt * 2);
      this.rainUniforms.uAmount.value = rain * (0.8 + 0.35 * this.rainUniforms.uGust.value);
      this.rainMesh.visible = rain > 0.02;
      this.curtainMesh!.visible = rain > 0.12;
    }
  }

  /**
   * Two jets of steam, one from each nostril. At a gallop a horse breathes once a stride, out as the forehand lands; pulled up
   * it blows fast and slows down. The jet is thin and quick at the nostril, then the air takes hold of it and it hangs behind.
   */
  private breathe(h: HorseSimState, time: number, away: number) {
    if (away > 60) return;
    const fx = Math.cos(h.headingRad), fz = Math.sin(h.headingRad);
    const galloping = h.speedKmh > 24;
    const since = h.finished ? time - (this.homeAt.get(h.id) ?? this.homeAt.set(h.id, time).get(h.id)!) : 0;
    const blow = h.finished ? 0.62 + Math.min(0.75, since * 0.03) : 1.7;
    const phase = galloping ? h.stridePhase : ((time + h.gateNumber * 0.37) / blow) % 1;
    const out = phase > 0.06 && phase < (galloping ? 0.5 : 0.52);
    const steam = this.chill * (h.finished ? 1.15 : 1);
    if (out && time > (this.nextBreath.get(h.id) ?? 0)) {
      const close = away < 22;
      this.nextBreath.set(h.id, time + (close ? 0.045 : 0.13));
      const nose = this.muzzles.get(h.id);
      const nx = nose?.x ?? h.worldX + fx * 1.78, ny = nose?.y ?? h.worldY + 1.42, nz = nose?.z ?? h.worldZ + fz * 1.78;
      const jet = (galloping ? 2.6 : 1.9) * (1 - (phase - 0.06) * 0.9);
      for (const side of close ? [-1, 1] : [0]) {
        const aside = side * (0.5 + Math.random() * 0.25);
        this.spawn(
          this.puffs, this.puffCursor, nx - fz * side * 0.05, ny - 0.03, nz + fx * side * 0.05,
          fx * (h.speedMs + jet) - fz * aside, -0.55 * jet + (Math.random() - 0.5) * 0.3, fz * (h.speedMs + jet) + fx * aside,
          (galloping ? 0.62 : 1.25) * (0.8 + Math.random() * 0.4), (close ? 0.032 : 0.06) * (0.85 + Math.random() * 0.4)
        );
        this.puffs[this.puffCursor].heavy = -steam;
        this.puffCursor = (this.puffCursor + 1) % this.puffs.length;
      }
    }
    // Pulled up in the cold, a wet coat smokes along the neck and the loins
    if (h.finished && away < 24 && time > (this.nextSteam.get(h.id) ?? 0)) {
      this.nextSteam.set(h.id, time + 0.1);
      const along = -0.95 + Math.random() * 1.9;
      this.spawn(
        this.puffs, this.puffCursor, h.worldX + fx * along - fz * (Math.random() - 0.5) * 0.4, h.worldY + 1.55, h.worldZ + fz * along + fx * (Math.random() - 0.5) * 0.4,
        fx * h.speedMs, 0.5 + Math.random() * 0.3, fz * h.speedMs, 1.5 + Math.random() * 0.7, 0.055
      );
      this.puffs[this.puffCursor].heavy = -0.3 * this.chill;
      this.puffCursor = (this.puffCursor + 1) % this.puffs.length;
    }
  }

  /** What the hooves in front send into the rider's face. */
  private pelt(rider: HorseSimState, h: HorseSimState, x: number, z: number, wetness: number) {
    const fx = Math.cos(rider.headingRad);
    const fz = Math.sin(rider.headingRad);
    const ahead = (h.worldX - rider.worldX) * fx + (h.worldZ - rider.worldZ) * fz;
    const aside = Math.abs((h.worldZ - rider.worldZ) * fx - (h.worldX - rider.worldX) * fz);
    if (ahead < 2 || ahead > 13 || aside > 1.8) return;
    const share = this.surface === 'dirt' ? 1 : this.surface === 'turf' ? 0.35 + 0.5 * wetness : 0.3;
    const n = Math.round((8 + Math.random() * 8) * share * (1.15 - ahead / 16));
    for (let i = 0; i < n; i++) {
      const t = 0.3 + Math.random() * 0.34 + ahead * 0.012;
      const lat = (Math.random() - 0.5) * 2.6;
      const run = rider.speedMs * t + 0.5;
      const tx = rider.worldX + fx * run - fz * lat;
      const tz = rider.worldZ + fz * run + fx * lat;
      const ty = rider.worldY + 1.75 + (Math.random() - 0.35) * 1.3;
      this.spawn(
        this.clods, this.clodCursor, x, h.worldY + 0.06, z,
        (tx - x) / t, (ty - h.worldY) / t + 4.9 * t, (tz - z) / t,
        t + 0.25, 0.003 + Math.random() ** 4 * (0.022 + 0.016 * wetness)
      );
      this.paintClod(wetness);
      this.clodCursor = (this.clodCursor + 1) % this.clods.length;
    }
  }
}
