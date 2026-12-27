import * as THREE from 'three';

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export interface PictureState {
  /** Direction towards the sun, and how much of its light gets through (0..1). */
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunStrength: number;
  /** 0..1 rain on the lens. */
  drops: number;
  /** 0..1 how hard the edges of the picture rush past. */
  rush: number;
  time: number;
  /** What sticks to the rider's goggles, and 0..1 of sand or spray in the air before them. */
  grit?: { texture: THREE.Texture; haze: number; color: THREE.Color } | null;
}

const NOTHING = new THREE.DataTexture(new Uint8Array(4), 1, 1);
NOTHING.needsUpdate = true;

/**
 * The lens in front of the finished frame: light that spills around the sun, rain on the glass, speed at the edges
 * and a film grade. It works on a copy of the canvas, so the scene keeps its own antialiasing and materials.
 */
export class RacePicture {
  private frame: THREE.FramebufferTexture | null = null;
  private readonly glow: THREE.WebGLRenderTarget[];
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly quad: THREE.Mesh;
  private readonly bright: THREE.ShaderMaterial;
  private readonly shafts: THREE.ShaderMaterial;
  private readonly soften: THREE.ShaderMaterial;
  private readonly final: THREE.ShaderMaterial;
  private readonly size = new THREE.Vector2();
  private readonly sun = new THREE.Vector3();
  private readonly gaze = new THREE.Vector3();

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const target = () =>
      new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.glow = [target(), target()];
    const pass = (uniforms: Record<string, unknown>, fragmentShader: string) =>
      new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false, toneMapped: false, vertexShader: QUAD, fragmentShader,
        uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
      });
    this.bright = pass({ tFrame: null, uTexel: new THREE.Vector2() }, /* glsl */ `
      uniform sampler2D tFrame; uniform vec2 uTexel; varying vec2 vUv;
      void main() {
        vec3 c = (texture2D(tFrame, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tFrame, vUv + uTexel * vec2(1.0, -1.0)).rgb
          + texture2D(tFrame, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tFrame, vUv + uTexel).rgb) * 0.25;
        float l = dot(c, vec3(0.3, 0.55, 0.15));
        gl_FragColor = vec4(c * smoothstep(0.70, 1.0, l), 1.0);
      }`);
    this.shafts = pass({ tFrame: null, uSun: new THREE.Vector2(), uRays: 0 }, /* glsl */ `
      uniform sampler2D tFrame; uniform vec2 uSun; uniform float uRays; varying vec2 vUv;
      void main() {
        vec2 step_ = (uSun - vUv) * 0.92 / 14.0;
        float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5);
        vec2 p = vUv + step_ * j; vec3 sum = vec3(0.0); float w = 1.0, all = 0.0;
        for (int i = 0; i < 14; i++) { sum += texture2D(tFrame, clamp(p, 0.002, 0.998)).rgb * w; all += w; w *= 0.93; p += step_; }
        gl_FragColor = vec4(mix(texture2D(tFrame, vUv).rgb, sum / all, uRays), 1.0);
      }`);
    this.soften = pass({ tFrame: null, uStep: new THREE.Vector2() }, /* glsl */ `
      uniform sampler2D tFrame; uniform vec2 uStep; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tFrame, vUv).rgb * 0.227;
        c += (texture2D(tFrame, vUv + uStep * 1.385).rgb + texture2D(tFrame, vUv - uStep * 1.385).rgb) * 0.316;
        c += (texture2D(tFrame, vUv + uStep * 3.231).rgb + texture2D(tFrame, vUv - uStep * 3.231).rgb) * 0.0703;
        gl_FragColor = vec4(c, 1.0);
      }`);
    this.final = pass(
      {
        tFrame: null, tGlow: null, uSun: new THREE.Vector2(), uSunColor: new THREE.Color(), uSunOn: 0, uAspect: 1, uDrops: 0, uRush: 0, uTime: 0,
        tGrit: NOTHING, uHaze: 0, uGrit: new THREE.Color(),
      },
      /* glsl */ `
      uniform sampler2D tFrame, tGlow, tGrit; uniform vec2 uSun; uniform vec3 uSunColor, uGrit; uniform float uHaze;
      uniform float uSunOn, uAspect, uDrops, uRush, uTime; varying vec2 vUv;
      vec3 rnd3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
      /** One sheet of drops: xy = way the glass bends the picture, z = cover, w = how round the edge is. */
      vec4 sheet(vec2 uv, float n, float seed) {
        vec2 g = uv * n; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
        vec3 h = rnd3(vec3(id, seed));
        float life = uTime * (0.16 + 0.22 * h.z) + h.x * 9.0; float turn = floor(life); float t = fract(life);
        vec3 k = rnd3(vec3(id + 17.0, seed + turn));
        if (k.z > uDrops * 0.62) return vec4(0.0);
        // A drop lands, sits, then lets go and runs down
        vec2 at = (k.xy - 0.5) * 0.62; float run = smoothstep(0.62, 1.0, t);
        // Standing still it runs down, at a gallop the wind drives it out to the rim
        vec2 out_ = normalize(id + 0.5 - n * vec2(0.5 * uAspect, 0.45) + 0.01);
        at += run * run * 0.34 * mix(vec2(0.0, -1.0), out_, clamp(uRush * 1.4, 0.0, 0.85));
        float r = (0.035 + 0.095 * k.x * k.x) * smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(0.82, 1.0, t));
        vec2 d = f - at; d.y *= mix(0.86, 0.6, run); d.x *= 1.0 + 0.25 * run * step(0.0, d.y) * d.y / max(r, 0.01);
        float l = length(d) / max(r, 0.001);
        return vec4(d / max(r, 0.001), 1.0 - smoothstep(0.86, 1.0, l), l);
      }
      void main() {
        vec2 uv = vUv; vec2 c = uv - vec2(0.5, 0.56);
        vec4 drop = vec4(0.0);
        if (uDrops > 0.01) {
          vec2 q = vec2(uv.x * uAspect, uv.y);
          drop = sheet(q, 9.0, 1.0);
          if (drop.z < 0.05) drop = sheet(q + 3.7, 17.0, 5.0);
          if (drop.z < 0.05) drop = sheet(q + 8.1, 27.0, 9.0);
        }
        vec3 col = texture2D(tFrame, uv).rgb;
        if (uRush > 0.01) {
          // The world tears past at the rim of the picture while the horse underneath stays sharp
          float r = length(c * vec2(min(uAspect, 1.4), 1.0));
          float edge = smoothstep(0.34, 0.86, r) * uRush * (1.0 - 0.85 * smoothstep(0.30, 0.0, uv.y) * smoothstep(0.42, 0.2, abs(c.x)));
          vec2 pull = -c * edge * 0.055;
          col = (col + texture2D(tFrame, uv + pull * 0.25).rgb + texture2D(tFrame, uv + pull * 0.5).rgb
            + texture2D(tFrame, uv + pull * 0.75).rgb + texture2D(tFrame, uv + pull).rgb) * 0.2;
        }
        if (drop.z > 0.01) {
          vec2 look = uv - drop.xy * vec2(0.055 / uAspect, 0.055) * (0.4 + drop.w * drop.w);
          vec3 seen = texture2D(tFrame, clamp(look, 0.002, 0.998)).rgb;
          float rim = smoothstep(0.55, 1.0, drop.w);
          seen = seen * (1.12 - 0.55 * rim * smoothstep(-0.2, 0.8, drop.y)) + 0.20 * rim * smoothstep(0.1, -0.9, drop.y);
          seen += 0.65 * smoothstep(0.34, 0.12, length(drop.xy - vec2(-0.34, 0.42)));
          col = mix(col, seen, drop.z * 0.92);
        }
        if (uHaze > 0.01) {
          // Sand in the air: a veil that thickens low in the picture and grains that shoot outwards past the eyes
          float a = atan(c.y, c.x * uAspect), rr = length(c * vec2(uAspect, 1.0));
          vec2 cell = vec2(floor(a * 34.0), 0.0); float lane = rnd3(vec3(cell, 3.0)).x;
          float fly = fract(lane * 7.0 - uTime * (2.2 + 2.6 * lane) + 0.0); float at = 0.10 + fly * fly * 1.0;
          float grain = step(1.0 - uHaze * 0.55, rnd3(vec3(cell, floor(lane * 7.0 - uTime * (2.2 + 2.6 * lane)) + 9.0)).y)
            * smoothstep(0.075 * at + 0.004, 0.0, abs(rr - at)) * smoothstep(0.5, 0.18, abs(fract(a * 34.0) - 0.5)) * smoothstep(0.1, 0.3, at);
          float veil = uHaze * (0.05 + 0.26 * smoothstep(0.75, 0.05, uv.y));
          col = mix(col, uGrit, clamp(veil + grain * 0.62, 0.0, 0.8));
        }
        vec4 grit = texture2D(tGrit, uv);
        if (grit.a > 0.004) col = col * (1.0 - grit.a) + grit.rgb * (0.35 + 0.85 * dot(uGrit, vec3(0.6)));
        vec3 glow = texture2D(tGlow, uv).rgb;
        vec2 s = (uv - uSun) * vec2(uAspect, 1.0); float ds = length(s);
        glow = glow * 0.5 + uSunColor * uSunOn * (0.30 * exp(-ds * 4.0) + 0.07 * exp(-ds * 1.2));
        col = 1.0 - (1.0 - col) * (1.0 - clamp(glow, 0.0, 0.92));
        // Film grade: quieter colour, more depth, darker corners
        float l = dot(col, vec3(0.3, 0.59, 0.11));
        // Real film light keeps the greens and yellows quiet; only the strong reds stay strong
        col = mix(vec3(l), col, 0.95 + 0.30 * smoothstep(0.02, 0.22, col.r - max(col.g, col.b))
          + 0.45 * smoothstep(0.08, 0.45, col.r - col.b) * smoothstep(0.45, 0.8, l));
        // Grass keeps its own colour when low light turns everything else to honey
        float grass = smoothstep(0.0, 0.07, col.g - col.b) * smoothstep(-0.10, -0.01, col.g - col.r) * (1.0 - smoothstep(0.03, 0.12, col.g - col.r)) * (1.0 - smoothstep(0.42, 0.62, l));
        col = mix(col, vec3(l) + (col - vec3(l)) * 1.18 + l * vec3(-0.17, 0.085, -0.03), grass * 0.45);
        col = mix(col, col * col * (3.0 - 2.0 * col), 0.30);
        col *= 1.0 - 0.24 * smoothstep(0.35, 1.05, length((uv - 0.5) * vec2(min(uAspect, 1.5), 1.05)));
        gl_FragColor = vec4(col, 1.0);
      }`
    );
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.final);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  private draw(mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.scene, this.camera);
  }

  /** Call right after the scene has been drawn to the canvas. */
  develop(camera: THREE.PerspectiveCamera, p: PictureState) {
    const r = this.renderer;
    r.getDrawingBufferSize(this.size);
    const { x: w, y: h } = this.size;
    if (w < 8 || h < 8) return;
    if (!this.frame || this.frame.image.width !== w || this.frame.image.height !== h) {
      this.frame?.dispose();
      this.frame = new THREE.FramebufferTexture(w, h);
      this.frame.minFilter = this.frame.magFilter = THREE.LinearFilter;
      for (const t of this.glow) t.setSize(Math.ceil(w / 5), Math.ceil(h / 5));
    }
    r.copyFramebufferToTexture(this.frame);

    this.sun.copy(camera.position).addScaledVector(p.sunDir, 500).project(camera);
    const ahead = THREE.MathUtils.smoothstep(camera.getWorldDirection(this.gaze).dot(p.sunDir), 0.15, 0.6);
    const on = this.sun.z < 1 ? ahead * p.sunStrength : 0;
    const sx = this.sun.x * 0.5 + 0.5;
    const sy = this.sun.y * 0.5 + 0.5;
    const [a, b] = this.glow;
    this.bright.uniforms.tFrame.value = this.frame;
    this.bright.uniforms.uTexel.value.set(1.6 / w, 1.6 / h);
    this.draw(this.bright, a);
    this.shafts.uniforms.tFrame.value = a.texture;
    this.shafts.uniforms.uSun.value.set(sx, sy);
    this.shafts.uniforms.uRays.value = on * 0.85;
    this.draw(this.shafts, b);
    for (const [from, to, dx, dy] of [[b, a, 1, 0], [a, b, 0, 1]] as const) {
      this.soften.uniforms.tFrame.value = from.texture;
      this.soften.uniforms.uStep.value.set((dx * 1.7) / a.width, (dy * 1.7) / a.height);
      this.draw(this.soften, to);
    }
    const u = this.final.uniforms;
    u.tFrame.value = this.frame;
    u.tGlow.value = b.texture;
    u.uSun.value.set(sx, sy);
    u.uSunColor.value.copy(p.sunColor);
    u.uSunOn.value = on;
    u.uAspect.value = w / h;
    u.uDrops.value = p.drops;
    u.uRush.value = p.rush;
    u.uTime.value = p.time % 600;
    u.tGrit.value = p.grit?.texture ?? NOTHING;
    u.uHaze.value = p.grit?.haze ?? 0;
    if (p.grit) u.uGrit.value.copy(p.grit.color);
    this.draw(this.final, null);
  }

  dispose() {
    this.frame?.dispose();
    for (const t of this.glow) t.dispose();
    for (const m of [this.bright, this.shafts, this.soften, this.final]) m.dispose();
    this.quad.geometry.dispose();
  }
}
