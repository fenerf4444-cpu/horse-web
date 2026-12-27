import * as THREE from 'three';
import { HorseSimState, SurfaceType } from '../../types/game';
import { Atmosphere } from './atmosphere';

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
  private readonly rainUniforms = { uTime: { value: 0 }, uAmount: { value: 0 }, uTravel: { value: this.travel }, uSnow: { value: 0 } };
  private readonly lastBeat = new Map<string, number>();
  private readonly puffMat: THREE.ShaderMaterial;
  private puffCursor = 0;
  private clodCursor = 0;
  private printCursor = 0;
  private printCount: number;
  private readonly cold: boolean;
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
    this.cold = atmosphere.night || atmosphere.rain > 0;
    const puffCount = Math.round(300 * detail);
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
    const dust = surface === 'dirt' ? '#c2a27c' : surface === 'turf' ? '#d9dcd2' : '#8d8478';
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
          vA *= smoothstep(0.8, 3.2, -mvPosition.z);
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
          float a = smoothstep(1.0, 0.15, r + (0.5 - cloud) * 0.75) * vA * mix(uStrength, 0.55, vBreath);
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

    const clodCount = Math.round(260 * detail);
    this.clods = Array.from({ length: clodCount }, blank);
    const clodGeo = new THREE.IcosahedronGeometry(1, 0);
    const cp = clodGeo.getAttribute('position');
    for (let i = 0; i < cp.count; i++) {
      const k = 0.75 + 0.45 * Math.abs(Math.sin(cp.getX(i) * 9 + cp.getY(i) * 5 + cp.getZ(i) * 7));
      cp.setXYZ(i, cp.getX(i) * k, cp.getY(i) * k * 0.7, cp.getZ(i) * k);
    }
    const clodMat = new THREE.MeshLambertMaterial({ color: surface === 'turf' ? '#43381f' : surface === 'dirt' ? '#7d5f42' : '#3a332c' });
    clodMat.onBeforeCompile = (shader) => {
      // A clod flying past the lens would fill the picture; let it vanish first.
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed *= smoothstep(1.2, 3.2, distance((modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz, cameraPosition));`
      );
    };
    this.clodMesh = new THREE.InstancedMesh(
      clodGeo,
      clodMat,
      clodCount
    );
    this.clodMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.clodMesh.frustumCulled = false;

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
          uDeep: { value: surface === 'turf' ? 0.2 : 0.62 },
        },
        vertexShader: /* glsl */ `
          attribute vec4 iDat; varying vec2 vP; varying float vFar;
          void main() {
            float c = cos(iDat.w), s = sin(iDat.w); vP = position.xz;
            vec2 o = mat2(c, s, -s, c) * (position.xz * vec2(0.13, 0.11));
            vec4 mv = viewMatrix * vec4(iDat.x + o.x, iDat.y + 0.012, iDat.z + o.y, 1.0);
            vFar = 1.0 - smoothstep(16.0, 34.0, -mv.z);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uDark; uniform float uDeep; varying vec2 vP; varying float vFar;
          void main() {
            float r = length(vP * vec2(0.95, 1.0));
            float hole = 1.0 - smoothstep(0.45, 0.78, r);
            float rim = smoothstep(0.66, 0.82, r) * (1.0 - smoothstep(0.82, 1.0, r)) * step(vP.x, 0.2);
            gl_FragColor = vec4(mix(uDark, vec3(0.75, 0.62, 0.45), rim), (hole * uDeep + rim * uDeep * 0.35) * vFar);
          }`,
      })
    );
    this.printMesh.frustumCulled = false;
    this.printMesh.renderOrder = 2;
    this.group.add(this.printMesh, this.clodMesh, this.puffMesh);

    this.rainUniforms.uSnow.value = atmosphere.snow ? 1 : 0;
    if (atmosphere.rain > 0 || detail > 0.4) {
      const drops = Math.round(1500 * Math.max(0.4, detail));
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
            attribute vec3 iRnd; uniform float uTime, uAmount, uSnow; uniform vec3 uTravel; varying float vA;
            void main() {
              vec3 box = vec3(26.0, 13.0, 26.0);
              vec3 v = mix(vec3(1.6, -11.5 - iRnd.x * 3.0, 0.8), vec3(0.9 + sin(iRnd.y * 40.0) * 0.5, -1.25 - iRnd.x * 0.7, 0.5), uSnow);
              if (uSnow < 0.5 && iRnd.x < 0.3) {
                // What the drops do where they land: a crown of water that jumps up and is gone
                float at = uTime * 3.2 + iRnd.y * 7.0; float turn = floor(at), t = fract(at);
                vec2 spot = fract(sin(vec2(dot(iRnd.xy + turn, vec2(12.99, 78.23)), dot(iRnd.zy + turn, vec2(39.35, 11.14)))) * 43758.5);
                vec3 g = vec3(mod(spot * 18.0 - cameraPosition.xz, 18.0) - 9.0 + cameraPosition.xz, 0.0).xzy;
                float rise = 0.09 * sin(min(1.0, t * 2.5) * 3.14159);
                vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
                vA = step(iRnd.z, uAmount) * step(t, 0.4) * position.y * 1.5 * smoothstep(0.9, 2.4, distance(g, cameraPosition));
                gl_Position = projectionMatrix * viewMatrix * vec4(g + right * position.x * (0.03 + 0.09 * t) + vec3(0.0, rise * position.y + 0.01, 0.0), 1.0);
                return;
              }
              vec3 p = mod(iRnd * box + v * uTime - cameraPosition, box) - box * 0.5 + cameraPosition;
              // What the eye sees is the drop's path past the moving lens
              vec3 up = -(v - uTravel) * mix(0.034, 0.004, uSnow);
              up += normalize(up + 1e-5) * 0.028 * uSnow;
              vec3 toCam = normalize(cameraPosition - p);
              vec3 side = normalize(cross(up, toCam)) * mix(0.011, 0.04 + 0.03 * iRnd.y, uSnow);
              // A drop right at the lens would cross the picture as a white bar
              vA = step(iRnd.z, uAmount) * mix(position.y, 2.1, uSnow) * smoothstep(0.9, 2.4, distance(p, cameraPosition));
              gl_Position = projectionMatrix * viewMatrix * vec4(p + side * position.x + up * position.y, 1.0);
            }`,
          fragmentShader: `varying float vA; void main() { if (vA < 0.01) discard; gl_FragColor = vec4(0.82, 0.87, 0.93, vA * 0.38); }`,
        })
      );
      this.rainMesh.frustumCulled = false;
      this.rainMesh.renderOrder = 30;
      this.group.add(this.rainMesh);
    }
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
    const spray = this.surface === 'dirt' ? 0 : Math.min(1, wetness * 1.3);
    const jump = this.lastFocus.distanceToSquared(focus);
    if (dt > 0.001 && jump < 9) this.travel.lerp(this.p.subVectors(focus, this.lastFocus).divideScalar(dt), Math.min(1, dt * 6));
    this.lastFocus.copy(focus);
    for (const h of horses) {
      if ((this.cold || h.finished) && time > (this.nextBreath.get(h.id) ?? 0) && Math.hypot(h.worldX - focus.x, h.worldZ - focus.z) < 30) {
        this.nextBreath.set(h.id, time + (h.speedKmh > 30 ? 0.42 : 1.15) * (0.9 + Math.random() * 0.2));
        const fx = Math.cos(h.headingRad), fz = Math.sin(h.headingRad);
        const go = h.speedMs * 0.86 + 0.7;
        this.spawn(this.puffs, this.puffCursor, h.worldX + fx * 1.78, h.worldY + 1.42, h.worldZ + fz * 1.78, fx * go, -0.25, fz * go, 0.6, 0.06);
        this.puffs[this.puffCursor].heavy = -1;
        this.puffCursor = (this.puffCursor + 1) % this.puffs.length;
      }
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
      const throwN = this.surface === 'synthetic' ? 1 : Math.round((hind ? 3 : 1) * (1 + wetness));
      for (let c = 0; c < throwN; c++) {
        const k = 2.2 + Math.random() * 4.2 * effort;
        this.spawn(
          this.clods, this.clodCursor, x, h.worldY + 0.05, z,
          -fx * k + (Math.random() - 0.5) * 1.5 + fx * h.speedMs * 0.16,
          1.6 + Math.random() * 3.2 * effort,
          -fz * k + (Math.random() - 0.5) * 1.5 + fz * h.speedMs * 0.16,
          1.0, 0.018 + Math.random() * Math.random() * (0.05 + 0.02 * wetness)
        );
        this.clodCursor = (this.clodCursor + 1) % this.clods.length;
      }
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
      const drag = Math.exp(-dt * 1.9);
      p.vx *= drag; p.vy *= drag; p.vz *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const t = 1 - Math.max(0, p.life) / p.max;
      this.puffPos.setXYZW(i, p.x, p.y + t * 0.3, p.z, p.size * (1 + t * 3.6));
      this.puffDat.setXY(i, Math.min(1, t * 7) * (1 - t) * (1 - t) * p.heavy, p.spin + t * 0.5);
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
      this.rainUniforms.uAmount.value = rain;
      this.rainMesh.visible = rain > 0.02;
    }
  }
}
