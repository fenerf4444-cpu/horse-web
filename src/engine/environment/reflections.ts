import * as THREE from 'three';
import { Atmosphere, createSkyDome, SkyMood } from './atmosphere';

/** Image-based light of the sky. When the weather turns, two prefiltered skies are blended into the one in use. */
export class SkyReflections {
  readonly texture: THREE.Texture;
  private readonly targets: THREE.WebGLRenderTarget[];
  private readonly blend: { target: THREE.WebGLRenderTarget; scene: THREE.Scene; camera: THREE.Camera; mat: THREE.ShaderMaterial } | null = null;
  private shown = -1;

  constructor(private readonly renderer: THREE.WebGLRenderer, atm: Atmosphere, skies: THREE.Texture[], private readonly mood: SkyMood) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const looks = atm.opening ? [atm.opening, atm] : [atm];
    this.targets = looks.map((look, i) => {
      const scene = new THREE.Scene();
      const dome = createSkyDome(look, skies[i], true);
      scene.add(dome);
      const target = pmrem.fromScene(scene, 0.015, 0.1, 100);
      dome.geometry.dispose();
      (dome.material as THREE.Material).dispose();
      return target;
    });
    pmrem.dispose();
    if (this.targets.length < 2) {
      this.texture = this.targets[0].texture;
      return;
    }
    const like = this.targets[0];
    const target = new THREE.WebGLRenderTarget(like.width, like.height, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false,
    });
    target.texture.mapping = like.texture.mapping;
    const mat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { a: { value: this.targets[0].texture }, b: { value: this.targets[1].texture }, t: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D a, b; uniform float t; varying vec2 vUv; void main() { gl_FragColor = mix(texture2D(a, vUv), texture2D(b, vUv), t); }',
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    this.blend = { target, scene: new THREE.Scene().add(quad), camera: new THREE.Camera(), mat };
    this.texture = target.texture;
    this.update();
  }

  /** Cheap enough to call every frame: it only draws when the light has visibly moved on. */
  update() {
    const t = this.mood.mix.value;
    if (!this.blend || Math.abs(t - this.shown) < 0.02) return;
    this.shown = t;
    const { target, scene, camera, mat } = this.blend;
    mat.uniforms.t.value = t;
    const before = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(target);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(before);
  }

  dispose() {
    for (const t of this.targets) t.dispose();
    this.blend?.target.dispose();
    this.blend?.mat.dispose();
  }
}
