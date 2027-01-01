/**
 * A lower leg at racing pace swings at over twenty metres a second: on every photograph and every film it is a streak, and a leg
 * that stands razor-sharp in the picture looks drawn. This lays a handful of thin see-through legs around the real one, spread
 * over the way it covers while a shutter is open. A leg that stands on the ground has none.
 */
import * as THREE from 'three';
import { HORSES_STAY_SHARP } from './RaceMaterials';

const GHOSTS = 7;
/** Seconds the shutter stands open. */
const SHUTTER = 1 / 70;

export interface LegPaint {
  coat: THREE.Color;
  dark: THREE.Color;
  /** 0..1 how black the legs are below. */
  points: number;
  socks: THREE.Vector4;
  seed: number;
  /** Colour of the bandages, where the horse wears them. */
  wrap: THREE.Color | null;
}

const cut = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** The legs from just above knee and hock down, taken from the body. Shared by the whole field. */
function legsOf(body: THREE.BufferGeometry): THREE.BufferGeometry {
  const had = cut.get(body);
  if (had) return had;
  const at = body.getAttribute('position');
  const from = body.getIndex()!;
  const index: number[] = [];
  for (let i = 0; i < from.count; i += 3) {
    const t = [from.getX(i), from.getX(i + 1), from.getX(i + 2)];
    if (t.every((v) => at.getY(v) < 0.66)) index.push(...t);
  }
  const geo = new THREE.InstancedBufferGeometry();
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) geo.setAttribute(name, body.getAttribute(name));
  geo.setIndex(index);
  geo.instanceCount = GHOSTS;
  cut.set(body, geo);
  return geo;
}

export class LegBlur {
  readonly mesh: THREE.SkinnedMesh;
  private readonly was: Float32Array;
  private readonly last: Float32Array;
  private readonly texture: THREE.DataTexture;
  private readonly open = { value: 0 };
  private started = false;

  constructor(body: THREE.BufferGeometry, private readonly skeleton: THREE.Skeleton, paint: LegPaint) {
    const size = Math.ceil(Math.sqrt(skeleton.bones.length * 4) / 4) * 4;
    this.was = new Float32Array(size * size * 4);
    this.last = new Float32Array(skeleton.bones.length * 16);
    this.texture = new THREE.DataTexture(this.was, size, size, THREE.RGBAFormat, THREE.FloatType);
    this.texture.needsUpdate = true;
    const mat = new THREE.MeshLambertMaterial({
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    // Under the long lens horses mark their own pixels, and so does their blur
    Object.defineProperty(mat, 'blendDstAlpha', { get: () => (HORSES_STAY_SHARP.value ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor), set: () => {} });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        tWas: { value: this.texture }, uOpen: this.open,
        uCoat: { value: paint.coat }, uDark: { value: paint.dark }, uPoints: { value: paint.points }, uSocks: { value: paint.socks }, uSeed: { value: paint.seed },
        uWrap: { value: paint.wrap ?? new THREE.Color() }, uWrapped: { value: paint.wrap ? 1 : 0 },
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          uniform sampler2D tWas; uniform float uOpen; varying vec3 vLeg; varying float vThin;
          mat4 wasBone(float i) { int w = textureSize(tWas, 0).x, j = int(i) * 4, x = j % w, y = j / w;
            return mat4(texelFetch(tWas, ivec2(x, y), 0), texelFetch(tWas, ivec2(x + 1, y), 0), texelFetch(tWas, ivec2(x + 2, y), 0), texelFetch(tWas, ivec2(x + 3, y), 0)); }`)
        .replace('#include <skinning_vertex>', /* glsl */ `#include <skinning_vertex>
          vLeg = position;
          vec4 before = bindMatrix * vec4(position, 1.0);
          before = wasBone(skinIndex.x) * before * skinWeight.x + wasBone(skinIndex.y) * before * skinWeight.y + wasBone(skinIndex.z) * before * skinWeight.z + wasBone(skinIndex.w) * before * skinWeight.w;
          vec3 way = (transformed - (bindMatrixInverse * before).xyz) * uOpen;
          float far = length(way); way *= min(1.0, 0.34 / max(far, 1e-4));
          float k = (float(gl_InstanceID) + 0.5) / ${GHOSTS.toFixed(1)} * 2.0 - 1.0;
          transformed += way * k * 0.5;
          // Thickest in the middle of its way; nothing at all where the leg hardly moves
          vThin = (1.0 - 0.6 * abs(k)) * smoothstep(0.02, 0.10, far) * smoothstep(0.66, 0.52, position.y);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uCoat, uDark, uWrap; uniform float uPoints, uSeed, uWrapped; uniform vec4 uSocks; varying vec3 vLeg; varying float vThin;')
        .replace('#include <color_fragment>', /* glsl */ `
          vec3 c = mix(uCoat, uDark, (1.0 - smoothstep(0.42, 0.80, vLeg.y)) * uPoints * 0.93);
          float front = step(0.0, vLeg.x), right = step(0.0, vLeg.z);
          float sock = front > 0.5 ? mix(uSocks.x, uSocks.y, right) : mix(uSocks.z, uSocks.w, right);
          float sockH = 0.25 + 0.14 * fract(uSeed * 1.7 + front * 0.37 + right * 0.61);
          c = mix(c, vec3(0.62, 0.60, 0.56), sock * (1.0 - smoothstep(sockH, sockH + 0.03, vLeg.y)));
          c = mix(c, uWrap, uWrapped * smoothstep(0.20, 0.22, vLeg.y) * (1.0 - smoothstep(0.42, 0.44, vLeg.y)));
          c = mix(c, vec3(0.06, 0.05, 0.045), 1.0 - smoothstep(0.080, 0.086, vLeg.y));
          if (vThin < 0.01) discard;
          diffuseColor = vec4(c, 0.24 * vThin);`);
    };
    mat.customProgramCacheKey = () => 'hrs-leg-blur-1';
    this.mesh = new THREE.SkinnedMesh(legsOf(body), mat);
    this.mesh.name = 'legblur';
    this.mesh.bindMode = THREE.DetachedBindMode;
    this.mesh.bind(skeleton, new THREE.Matrix4());
    this.mesh.boundingSphere = body.boundingSphere!.clone();
    this.mesh.renderOrder = 2;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }

  private shown = false;

  /** Call once the bones of this frame are written, `dt` seconds after the last time. */
  step(dt: number, wanted: boolean) {
    const now = this.skeleton.boneMatrices as Float32Array;
    // Seen from outside again: the last pose was the one for the rider's own eyes, no way was covered between the two
    if (wanted !== this.shown) {
      this.shown = wanted;
      this.started = false;
      this.open.value = 0;
    }
    const fresh = this.started && dt > 0.0005 && dt < 0.12;
    // While the clock stands still the last streak stays as it was
    if (dt > 0.0005) {
      if (wanted) {
        this.was.set(this.last);
        this.texture.needsUpdate = true;
      }
      this.last.set(now.subarray(0, this.last.length));
      this.open.value = fresh ? Math.min(1.6, SHUTTER / dt) : 0;
      this.started = true;
    }
    this.mesh.visible = wanted && this.open.value > 0;
  }

  dispose() {
    this.texture.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
