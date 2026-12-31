import * as THREE from 'three';

const COUNT = 150;
const DEPTH = 34;

/**
 * Streaks of air rushing past the lens, one draw call that lives in camera space.
 * They stay out of the middle of the picture, where the rider has to look.
 */
export class WindStreaks {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = { uTravel: { value: 0 }, uOn: { value: 0 }, uWide: { value: 1 } };
  private on = 0;

  constructor() {
    const corner = new Float32Array(COUNT * 4 * 2);
    const seed = new Float32Array(COUNT * 4 * 3);
    const index: number[] = [];
    for (let i = 0; i < COUNT; i++) {
      const s = [(i + Math.random() * 0.8) / COUNT, Math.random(), Math.random()];
      for (let c = 0; c < 4; c++) {
        corner.set([c % 2 ? 1 : -1, c < 2 ? 0 : 1], (i * 4 + c) * 2);
        seed.set(s, (i * 4 + c) * 3);
      }
      const o = i * 4;
      index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 4 * 3), 3));
    geo.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
    geo.setIndex(index);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec2 corner; attribute vec3 seed;
        uniform float uTravel, uOn, uWide; varying float vA, vSide, vAlong;
        void main() {
          float a = seed.x * 6.28318;
          float r = mix(1.5, 4.2, seed.y);
          float z = -${DEPTH}. + mod(seed.z * ${DEPTH}. + uTravel * (.8 + .5 * seed.y), ${DEPTH}.);
          float len = .25 + (.5 + 1.6 * seed.y * seed.y) * uOn;
          vec3 p = vec3(cos(a) * r * uWide, sin(a) * r, z - corner.y * len);
          p.xy += vec2(-sin(a), cos(a)) * corner.x * mix(.004, .011, seed.y); vSide = corner.x; vAlong = corner.y;
          vA = smoothstep(-${DEPTH}., -20., z) * (1. - smoothstep(-3., -.6, z)) * step(1. - uOn, fract(seed.x * 37.7) + .12) ;
          gl_Position = projectionMatrix * vec4(p, 1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOn; varying float vA, vSide, vAlong;
        // Dust and chaff in the air, soft on every side: never a drawn line
        void main() { gl_FragColor = vec4(vec3(.93, .92, .88), vA * .34 * (1. - vSide * vSide) * smoothstep(0., .2, vAlong) * smoothstep(1., .35, vAlong) * min(1., uOn * 1.6)); }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
  }

  /** `strength` 0..1; `dt` is race time, so the streaks slow down with a slow-motion shot. */
  update(dt: number, strength: number, speedMs: number, aspect: number) {
    this.on += (strength - this.on) * Math.min(1, dt * 5);
    this.mesh.visible = this.on > 0.03;
    this.uniforms.uOn.value = this.on;
    this.uniforms.uWide.value = Math.min(1.5, Math.max(0.75, aspect));
    this.uniforms.uTravel.value = (this.uniforms.uTravel.value + dt * (speedMs * 1.5 + this.on * 22)) % (DEPTH * 1000);
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
