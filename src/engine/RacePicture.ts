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
  /** Picture heights that water has run down the glass since the start. */
  flow?: number;
  /** 0..1 how much the shot is graded like a film: for replays, the director's shots and the saved video. */
  film?: number;
  /** What sticks to the rider's goggles, and 0..1 of sand or spray in the air before them. */
  /** 0..1 snow that lands on the glass and melts, 0..1 water flung up by the hooves in front, and how bright the day is. */
  flakes?: number;
  splash?: number;
  lit?: number;
  /** A long lens on a television camera: metres to what it is focused on and the height of the ground there, 0..1 how open it stands. */
  focus?: { distance: number; ground: number; open: number; smear: number } | null;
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
  private readonly lens: THREE.ShaderMaterial;
  private readonly final: THREE.ShaderMaterial;
  /** The frame as the long lens draws what it is not focused on. */
  private readonly far: THREE.WebGLRenderTarget;
  private readonly was = { at: new THREE.Vector3(), view: new THREE.Matrix4(), known: false };
  private readonly turn = new THREE.Matrix4();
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
    this.far = target();
    this.lens = pass(
      {
        tFrame: null, uRay: new THREE.Matrix4(), uWas: new THREE.Matrix4(), uMoved: new THREE.Vector3(), uHigh: 1, uFocus: 10, uOpen: 0, uAspect: 1, uSmear: 0,
      },
      /* glsl */ `
      uniform sampler2D tFrame; uniform mat4 uRay, uWas; uniform vec3 uMoved; uniform float uHigh, uFocus, uOpen, uAspect, uSmear; varying vec2 vUv;
      void main() {
        // There is no depth to read back, but a racecourse is flat: where the ray meets the ground says how far away things are
        vec4 q = uRay * vec4(vUv * 2.0 - 1.0, -1.0, 1.0); vec3 ray = normalize(q.xyz / q.w);
        float d = ray.y < -0.0005 ? min(uHigh / -ray.y, 260.0) : 260.0;
        float off = abs(d - uFocus) / d;
        // Only what lies well behind or before the horses softens, and never so far that it cannot be read
        float wide = uOpen * smoothstep(0.30, 1.10, off) * min(off, 1.5);
        // The same point one frame ago: a camera that swings with the horses wipes the world behind them
        vec4 was = uWas * vec4(ray * d + uMoved, 1.0);
        vec2 swipe = was.w > 0.01 ? (was.xy / was.w * 0.5 + 0.5 - vUv) * uSmear : vec2(0.0);
        float run = length(swipe * vec2(uAspect, 1.0)); swipe *= min(1.0, 0.03 / max(run, 1e-5)); run = min(run, 0.03);
        // Every pixel turns its own pattern of samples; the final pass smooths the grain of it
        float spin = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 sum = vec3(0.0); float all = 0.0;
        for (int i = 0; i < 24; i++) {
          float k = (float(i) + 0.5) / 24.0, a = float(i) * 2.39996 + spin;
          vec2 at = vUv + sqrt(k) * wide * vec2(cos(a) / uAspect, sin(a)) + swipe * (fract(float(i) * 0.618034) - 0.5);
          vec4 s = texture2D(tFrame, clamp(at, 0.001, 0.999));
          // Horses stay out of it; lamps and the sky through the leaves open into discs
          float w = (s.a + 0.0005) * (1.0 + 2.0 * smoothstep(0.80, 1.0, dot(s.rgb, vec3(0.3, 0.55, 0.15))));
          sum += s.rgb * w; all += w;
        }
        gl_FragColor = vec4(sum / all, smoothstep(0.0008, 0.0035, max(wide, run * 0.5)));
      }`
    );
    this.final = pass(
      {
        tFar: null, uLong: 0, uSoft: new THREE.Vector2(),
        tFrame: null, tGlow: null, uSun: new THREE.Vector2(), uSunColor: new THREE.Color(), uSunOn: 0, uAspect: 1, uDrops: 0, uRush: 0, uTime: 0, uFlow: 0, uFilm: 0,
        tGrit: NOTHING, uTexel: new THREE.Vector2(), uFlakes: 0, uSplash: 0, uLit: 1, uHaze: 0, uGrit: new THREE.Color(),
      },
      /* glsl */ `
      uniform sampler2D tFrame, tGlow, tGrit, tFar; uniform float uLong; uniform vec2 uSoft; uniform vec2 uSun; uniform vec3 uSunColor, uGrit; uniform float uHaze, uFlakes, uSplash, uLit; uniform vec2 uTexel;
      uniform float uSunOn, uAspect, uDrops, uRush, uTime, uFlow, uFilm; varying vec2 vUv;
      vec3 rnd3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
      float soft(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(rnd3(vec3(i, 1.0)).x, rnd3(vec3(i + vec2(1.0, 0.0), 1.0)).x, f.x), mix(rnd3(vec3(i + vec2(0.0, 1.0), 1.0)).x, rnd3(vec3(i + 1.0, 1.0)).x, f.x), f.y); }
      /**
       * The glass in lanes that run down it, each at its own pace: nothing on it ever jumps or goes out, it only moves on.
       * xy = place in the cell, zw = the cell.
       */
      vec4 lanes(vec2 uv, float n, float seed, float pace) {
        vec2 g = uv * n; float lane = floor(g.x); vec3 h = rnd3(vec3(lane, seed, 7.0));
        // Holding on and letting go: the lane never stands quite still and never runs back
        float run = uFlow * n * pace * (0.55 + 0.9 * h.x);
        run += 0.10 * sin(run * 2.3 + h.y * 6.28);
        g.y += run + h.z * 11.0;
        return vec4(fract(g) - 0.5, lane, floor(g.y));
      }
      /** One sheet of drops: xy = way the glass bends the picture, z = cover, w = how round the edge is. */
      vec4 sheet(vec2 uv, float n, float seed, float much, float pace) {
        vec4 c = lanes(uv, n, seed, pace); vec2 f = c.xy;
        vec3 h = rnd3(vec3(c.zw, seed));
        float life = uTime * (0.07 + 0.10 * h.z) + h.x * 9.0; float turn = floor(life); float t = fract(life);
        vec3 k = rnd3(vec3(c.zw + 17.0, seed + turn));
        // Too little water for this one yet: it is smaller, not missing
        float fed = smoothstep(0.0, 0.10, much * 0.62 - k.z);
        if (fed <= 0.0) return vec4(0.0);
        vec2 at = (k.xy - 0.5) * vec2(0.56, 0.24) - vec2(0.0, 0.16);
        at.x += 0.05 * sin(c.w * 1.7 + uFlow * n * 1.3 + h.y * 6.28);
        // It lands with a splash, runs, and dries up little by little
        float r = (0.04 + 0.125 * k.x * k.x) * smoothstep(0.0, 0.012, t) * (1.0 - smoothstep(0.45, 1.0, t)) * fed;
        r *= 1.0 + 0.28 * exp(-t * 90.0);
        vec2 d = f - at; float quick = clamp(uRush, 0.0, 1.0);
        // Never a true circle: surface tension fights the wind and the dirt on the glass
        float turnA = atan(d.x, d.y);
        float wob = 1.0 + 0.13 * sin(turnA * 2.0 + h.y * 6.28) + 0.07 * sin(turnA * 3.0 + k.y * 6.28 + uTime * 3.0 * uRush);
        float tail = 1.0 + (0.5 + 1.1 * quick) * step(0.0, d.y);
        float l = length(vec2(d.y / tail, d.x * (1.0 + 0.25 * quick))) / max(r * wob, 0.001);
        vec4 drop = vec4(d / max(r, 0.001), 1.0 - smoothstep(0.88, 1.0, l), min(l, 1.0));
        if (drop.z < 0.05 && d.y > 0.0) {
          // The wet track it leaves above itself, thinning and breaking up
          float len = (0.10 + 0.55 * k.x) * (0.35 + 0.65 * quick), s = d.y / len;
          float wide = r * (0.34 + 0.2 * sin(d.y * 60.0 + h.y * 9.0)) * (1.0 - 0.6 * s);
          float w = abs(d.x) / max(wide, 0.001);
          float trail = (1.0 - smoothstep(0.6, 1.0, w)) * (1.0 - smoothstep(0.3, 1.0, s));
          if (trail > 0.05) drop = vec4(vec2(d.x / max(wide, 0.001) * 0.55, 0.0), trail * 0.75, w * 0.6);
        }
        return drop;
      }
      /** Water flung up by the hooves: it bursts on the glass, breaks into beads and runs down. */
      vec4 burst(vec2 uv, float seed) {
        vec4 c = lanes(uv, 2.6, seed, 0.9); vec2 f = c.xy;
        float life = uTime * 0.55 + rnd3(vec3(c.zw, seed)).x * 5.0; float t = fract(life);
        vec3 k = rnd3(vec3(c.zw + 5.0, seed + floor(life)));
        float fed = smoothstep(0.0, 0.15, uSplash - k.z);
        if (fed <= 0.0) return vec4(0.0);
        vec2 d = f - (k.xy - 0.5) * 0.4;
        // Drawn out upwards as it runs
        d.y /= 1.0 + 1.1 * t * step(0.0, d.y);
        float rr = length(d), a = atan(d.y, d.x);
        float spoke = soft(vec2(a * 3.2 + k.x * 40.0, seed)), thin = soft(vec2(a * 9.0 + k.y * 40.0, seed + 3.0));
        float reach = (0.09 + 0.30 * spoke * thin) * smoothstep(0.0, 0.07, t) * fed;
        float bead = smoothstep(0.35, 0.7, soft(vec2(a * 7.0 + k.x * 30.0, rr * 26.0 - t * 2.0)));
        float hole = smoothstep(0.02, 0.11, rr - t * 0.10);
        float z = smoothstep(reach, reach * 0.82, rr) * mix(1.0, bead, smoothstep(0.03, 0.09, rr)) * hole * (1.0 - smoothstep(0.2, 1.0, t));
        return vec4(d / max(reach, 0.01) * 0.8 + (vec2(thin, spoke) - 0.5) * 0.9, z * 0.85, 0.35 + 0.65 * smoothstep(0.75, 0.2, z));
      }
      /** Flakes on the glass: rgb-less, xy = bend of the melt water, z = cover, w = 1 ice .. 0 water. */
      vec4 flakes(vec2 uv, float n, float seed) {
        vec4 c = lanes(uv, n, seed, 0.6); vec2 f = c.xy;
        vec3 h = rnd3(vec3(c.zw, seed));
        float life = uTime * (0.13 + 0.14 * h.z) + h.x * 7.0; float t = fract(life);
        vec3 k = rnd3(vec3(c.zw + 31.0, seed + floor(life)));
        float fed = smoothstep(0.0, 0.08, uFlakes * 0.55 - k.z);
        if (fed <= 0.0) return vec4(0.0);
        float melt = smoothstep(0.30, 0.62, t);
        vec2 at = (k.xy - 0.5) * 0.5; vec2 d = f - at;
        float r = (0.07 + 0.20 * k.x * k.x * k.x) * smoothstep(0.0, 0.01, t) * fed;
        // Melting it slumps, and the water draws out above it as it runs away
        d.y /= 1.0 + 0.9 * melt * step(0.0, d.y);
        float spin = k.y * 6.28; float a = atan(d.y, d.x) + spin, rr = length(d);
        // A clump of crystals: ragged arms and gaps while frozen, drawn together into a bead as it melts
        float arms = 0.70 + 0.06 * cos(a * 6.0) + 0.62 * (soft(vec2(a * 1.6 + 20.0, k.x * 30.0 + seed)) - 0.5) + 0.62 * (soft(d * 34.0 + k.xy * 50.0) - 0.5);
        float edge = mix(r * arms, r * 0.42, melt) * (1.0 - smoothstep(0.62, 1.0, t));
        float z = 1.0 - smoothstep(edge * mix(0.30, 0.86, melt), max(edge, 0.0005), rr);
        float holes = mix(0.62 + 0.38 * smoothstep(0.25, 0.6, soft(d * 70.0 + k.yx * 40.0)), 1.0, melt);
        return vec4(d / max(edge, 0.001), z * holes, 1.0 - melt);
      }
      /** Grains that shoot past the eyes: crisp chips, each with its own shade. */
      vec2 chips(float a, float rr, float lanes, float seed, float tempo) {
        float cell = floor(a * lanes); float lane = rnd3(vec3(cell, seed, 3.0)).x;
        float way = lane * 9.0 - uTime * tempo * (0.7 + 0.8 * lane); float fly = 1.0 - fract(way); float at = 0.05 + fly * fly * 1.05;
        vec3 k = rnd3(vec3(cell, floor(way) + 40.0, seed));
        if (k.y > uHaze * 0.72) return vec2(0.0);
        // Mostly dust-fine, now and then a real grain
        float size = (0.0007 + 0.0030 * k.z * k.z * k.z * k.z) * (0.4 + 2.0 * at);
        float across = (fract(a * lanes) - 0.5 - (k.x - 0.5) * 0.5) / lanes * rr;
        // A crumb with corners, smeared along its flight; what is close to the glass is out of focus
        float corner = 1.0 + 0.35 * sin(k.x * 40.0 + 5.0 * atan(across, rr - at));
        float z = 1.0 - smoothstep(0.25, 1.0, length(vec2((rr - at) / (size * (1.6 + 5.0 * at)), across / size)) * corner);
        return vec2(z * smoothstep(0.07, 0.2, at) * (0.55 + 0.45 * k.z), 0.42 + 0.68 * k.x * k.x + 0.1 * k.y);
      }
      void main() {
        vec2 uv = vUv; vec2 c = uv - vec2(0.5, 0.56);
        vec4 drop = vec4(0.0);
        vec2 q = vec2(uv.x * uAspect, uv.y);
        if (uSplash > 0.01) drop = burst(q, 21.0);
        if (uDrops > 0.01) {
          if (drop.z < 0.05) drop = sheet(q, 6.5, 1.0, uDrops * 0.8, 1.0);
          if (drop.z < 0.05) drop = sheet(q + 3.7, 13.0, 5.0, uDrops, 0.75);
          if (drop.z < 0.05) drop = sheet(q + 8.1, 25.0, 9.0, uDrops * 1.25, 0.4);
          if (drop.z < 0.05) drop = sheet(q + 5.3, 52.0, 13.0, uDrops * 0.7, 0.2);
        }
        vec4 ice = vec4(0.0);
        if (uFlakes > 0.01) {
          ice = flakes(q, 5.5, 2.0);
          if (ice.z < 0.05) ice = flakes(q + 4.4, 10.0, 6.0);
          if (ice.z < 0.05) ice = flakes(q + 7.9, 19.0, 11.0);
          // What has melted is water again and bends the picture
          if (ice.z > 0.05 && drop.z < 0.05) drop = vec4(ice.xy, ice.z * (1.0 - ice.w), length(ice.xy));
        }
        vec3 col = texture2D(tFrame, uv).rgb;
        if (uLong > 0.0) { vec4 soft_ = (texture2D(tFar, uv + uSoft * vec2(1.0, 0.4)) + texture2D(tFar, uv + uSoft * vec2(-0.4, 1.0)) + texture2D(tFar, uv + uSoft * vec2(-1.0, -0.4)) + texture2D(tFar, uv + uSoft * vec2(0.4, -1.0))) * 0.25; col = mix(col, soft_.rgb, soft_.a * texture2D(tFrame, uv).a); }
        if (drop.z > 0.01) {
          // A drop is a tiny wide lens: it shows the whole scene upside down, dark at the top rim and bright below
          vec2 look = uv - drop.xy * vec2(0.085 / uAspect, 0.085) * (0.25 + 1.2 * drop.w * drop.w);
          vec3 seen = texture2D(tFrame, clamp(look, 0.002, 0.998)).rgb;
          float rim = smoothstep(0.5, 1.0, drop.w);
          seen = seen * (1.10 - 0.72 * rim * smoothstep(-0.3, 0.8, drop.y)) + 0.26 * uLit * rim * smoothstep(0.15, -0.9, drop.y);
          float spark = length((drop.xy - vec2(-0.32, 0.42)) * vec2(1.0, 1.5));
          seen += uLit * (0.85 * smoothstep(0.24, 0.08, spark) + 0.18 * smoothstep(0.5, 0.1, length(drop.xy - vec2(0.34, -0.48))));
          col = mix(col, seen, drop.z * 0.95);
        }
        if (ice.z * ice.w > 0.01) {
          // Ice scatters the light: bright on the side of the sky, blue-grey below, sparkling where a crystal catches it
          float grainy = soft(q * 190.0) * 0.6 + soft(q * 420.0) * 0.4;
          vec3 white = vec3(0.86, 0.90, 0.96) * (0.52 + 0.30 * smoothstep(-0.8, 0.9, ice.y) + 0.34 * grainy) * (0.35 + 0.72 * uLit);
          col = mix(col, white + 0.12 * uLit * smoothstep(0.82, 0.95, grainy), ice.z * ice.w * 0.86);
        }
        if (uHaze > 0.01) {
          // Sand in the air: a veil that thickens low in the picture and grains that shoot outwards past the eyes
          float a = atan(c.y, c.x * uAspect), rr = length(c * vec2(uAspect, 1.0));
          float veil = uHaze * (0.03 + 0.22 * smoothstep(0.75, 0.05, uv.y) * (0.6 + 0.8 * soft(vec2(q.x * 5.0 + uTime * 0.7, q.y * 4.0 - uTime * 2.6))));
          col = mix(col, uGrit, clamp(veil, 0.0, 0.6));
          vec2 chip = chips(a, rr, 41.0, 3.0, 2.6);
          if (chip.x < 0.05) chip = chips(a + 0.7, rr, 67.0, 8.0, 3.4);
          if (chip.x < 0.05) chip = chips(a + 1.9, rr, 103.0, 14.0, 4.2);
          if (chip.x < 0.05) chip = chips(a + 2.6, rr, 171.0, 23.0, 3.8);
          if (chip.x < 0.05) chip = chips(a + 4.1, rr, 239.0, 31.0, 4.7);
          vec3 stone = mix(uGrit, vec3(dot(uGrit, vec3(0.34))), 0.35);
          col = mix(col, stone * chip.y, chip.x * 0.9);
        }
        vec4 grit = texture2D(tGrit, uv);
        // Whatever sticks to the glass stands proud of it: lit from above, with a thin shadow beneath
        float above = texture2D(tGrit, uv + uTexel * vec2(-0.6, 1.4)).a, below = texture2D(tGrit, uv - uTexel * vec2(-0.6, 1.4)).a;
        col *= 1.0 - 0.38 * above * (1.0 - grit.a);
        if (grit.a > 0.004) {
          float relief = clamp(1.0 + (below - above) * 0.75, 0.45, 1.7);
          col = col * (1.0 - grit.a) + grit.rgb * relief * (0.35 + 0.85 * dot(uGrit, vec3(0.6)));
        }
        vec3 glow = texture2D(tGlow, uv).rgb;
        vec2 s = (uv - uSun) * vec2(uAspect, 1.0); float ds = length(s);
        glow = glow * (0.5 + 0.22 * uFilm) * mix(vec3(1.0), vec3(1.12, 1.0, 0.88), uFilm) + uSunColor * uSunOn * (0.30 * exp(-ds * 4.0) + (0.07 + 0.045 * uFilm) * exp(-ds * 1.2) + uFilm * 0.16 * exp(-abs(s.y) * 70.0) * exp(-abs(s.x) * 2.2));
        col = 1.0 - (1.0 - col) * (1.0 - clamp(glow, 0.0, 0.92));
        // Film grade: quieter colour, more depth, darker corners
        float l = dot(col, vec3(0.3, 0.59, 0.11));
        // Real film light keeps the greens and yellows quiet; only the strong reds stay strong
        col = mix(vec3(l), col, 0.95 + 0.30 * smoothstep(0.02, 0.22, col.r - max(col.g, col.b))
          + 0.45 * smoothstep(0.08, 0.45, col.r - col.b) * smoothstep(0.45, 0.8, l)
          + 0.42 * smoothstep(0.03, 0.20, col.b - col.r) * smoothstep(-0.02, 0.06, col.b - col.g));
        // Grass keeps its own colour when low light turns everything else to honey
        float grass = smoothstep(0.0, 0.07, col.g - col.b) * smoothstep(-0.10, -0.01, col.g - col.r) * (1.0 - smoothstep(0.03, 0.12, col.g - col.r)) * (1.0 - smoothstep(0.42, 0.62, l));
        col = mix(col, vec3(l) + (col - vec3(l)) * 1.18 + l * vec3(-0.17, 0.085, -0.03), grass * 0.45);
        // Mown turf in full sun is green, not neon
        col = mix(col, vec3(l) * vec3(1.06, 1.0, 0.86), 0.46 * smoothstep(0.05, 0.24, col.g - max(col.r, col.b)));
        // Sand, earth and brown coats stay brown under an orange sun instead of turning to clay; silks, whose red is pure, keep theirs
        col = mix(col, vec3(l) * vec3(1.10, 0.99, 0.84), 0.25 * smoothstep(0.08, 0.34, col.r - col.b) * smoothstep(0.02, 0.07, col.g - col.b) * (1.0 - smoothstep(0.40, 0.70, l)));
        col = mix(col, col * col * (3.0 - 2.0 * col), 0.30);
        col *= 1.0 - 0.24 * (1.0 - 0.6 * smoothstep(0.45, 0.85, l)) * smoothstep(0.35, 1.05, length((uv - 0.5) * vec2(min(uAspect, 1.5), 1.05)));
        if (uFilm > 0.01) {
          // Printed on film: cool shade, warm light, blacks that never quite close, and a grain that lives in the middle tones
          float k = dot(col, vec3(0.3, 0.59, 0.11));
          vec3 print_ = col + vec3(-0.012, 0.002, 0.020) * (1.0 - smoothstep(0.0, 0.42, k)) + vec3(0.030, 0.012, -0.022) * smoothstep(0.35, 0.9, k);
          print_ = mix(print_, print_ * print_ * (3.0 - 2.0 * print_), 0.22);
          print_ = 0.012 + print_ * 0.982;
          float grain = rnd3(vec3(gl_FragCoord.xy * 0.71, floor(uTime * 24.0))).x + rnd3(vec3(gl_FragCoord.yx * 0.37, floor(uTime * 24.0) + 7.0)).y - 1.0;
          print_ += grain * 0.020 * smoothstep(0.02, 0.3, k) * (1.0 - 0.7 * smoothstep(0.55, 1.0, k));
          col = mix(col, print_, uFilm);
        }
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
      this.far.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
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
    u.uLong.value = p.focus && p.focus.open > 0.01 ? 1 : 0;
    if (p.focus && u.uLong.value) {
      const l = this.lens.uniforms;
      const long = camera.projectionMatrix.elements[5];
      l.tFrame.value = this.frame;
      // Eye to world without the place of the camera, so that the numbers stay small
      l.uRay.value.copy(camera.matrixWorld).setPosition(0, 0, 0).multiply(camera.projectionMatrixInverse);
      l.uHigh.value = Math.max(0.3, camera.position.y - p.focus.ground);
      l.uFocus.value = p.focus.distance;
      // The longer the lens, the wider its glass
      l.uOpen.value = Math.min(0.0062, (0.0042 * long * long) / p.focus.distance) * p.focus.open;
      l.uAspect.value = w / h;
      l.uMoved.value.copy(camera.position).sub(this.was.at);
      l.uWas.value.copy(this.was.view);
      l.uSmear.value = this.was.known && l.uMoved.value.length() < 3 ? p.focus.smear : 0;
      this.draw(this.lens, this.far);
      u.tFar.value = this.far.texture;
      u.uSoft.value.set(1.9 / w, 1.9 / h);
    }
    this.turn.copy(camera.matrixWorld).setPosition(0, 0, 0).invert();
    this.was.view.multiplyMatrices(camera.projectionMatrix, this.turn);
    this.was.at.copy(camera.position);
    this.was.known = u.uLong.value === 1;
    u.tFrame.value = this.frame;
    u.tGlow.value = b.texture;
    u.uSun.value.set(sx, sy);
    u.uSunColor.value.copy(p.sunColor);
    u.uSunOn.value = on;
    u.uAspect.value = w / h;
    u.uDrops.value = p.drops;
    // The long lens wipes the world by itself
    u.uRush.value = u.uLong.value ? 0 : p.rush;
    u.uFlakes.value = p.flakes ?? 0;
    u.uSplash.value = p.splash ?? 0;
    u.uLit.value = p.lit ?? 1;
    if (p.grit) {
      const glass = p.grit.texture.image as { width: number; height: number };
      u.uTexel.value.set(1 / glass.width, 1 / glass.height);
    }
    u.uTime.value = p.time % 600;
    u.uFlow.value = p.flow ?? 0;
    u.uFilm.value = p.film ?? 0;
    u.tGrit.value = p.grit?.texture ?? NOTHING;
    u.uHaze.value = p.grit?.haze ?? 0;
    if (p.grit) u.uGrit.value.copy(p.grit.color);
    this.draw(this.final, null);
  }

  dispose() {
    this.frame?.dispose();
    for (const t of [...this.glow, this.far]) t.dispose();
    for (const m of [this.bright, this.shafts, this.soften, this.lens, this.final]) m.dispose();
    this.quad.geometry.dispose();
  }
}

const _to = new THREE.Vector3();
const _gaze = new THREE.Vector3();

/** Pulls the focus of the television cameras: it sits on the horse nearest the middle of the picture and glides to the next one. */
export class FocusPuller {
  private at = 0;
  private open = 0;
  private readonly from = new THREE.Vector3();
  private readonly out = { distance: 10, ground: 0, open: 0, smear: 0 };

  /** `wanted` 0..1: how open the lens stands in this shot; 0 in the saddle and behind the player's own horse, where everything must stay readable. */
  pull(camera: THREE.PerspectiveCamera, horses: readonly { worldX: number; worldY: number; worldZ: number }[], wanted: number, dt: number, smear: number) {
    const out = this.out;
    const cut = this.from.distanceToSquared(camera.position) > 9;
    this.from.copy(camera.position);
    camera.getWorldDirection(_gaze);
    let least = Infinity;
    let distance = 0;
    for (const h of horses) {
      _to.set(h.worldX, h.worldY + 1.1, h.worldZ).sub(camera.position);
      const d = _to.length();
      const off = Math.acos(THREE.MathUtils.clamp(_to.dot(_gaze) / Math.max(d, 0.01), -1, 1)) * (1 + d * 0.01);
      if (off >= least) continue;
      least = off;
      distance = d;
      out.ground = h.worldY;
    }
    // Nobody in the picture: then it is about the place, and the place is sharp
    const half = THREE.MathUtils.degToRad(camera.fov) * 0.5 * Math.max(1, camera.aspect);
    // From high up a shallow focus turns racehorses into toys
    const high = THREE.MathUtils.smoothstep(camera.position.y - out.ground, 3, 9);
    const open = least < half && distance < 70 ? wanted * (1 - 0.8 * high) : 0;
    const ease = cut || this.at === 0 ? 1 : 1 - Math.exp(-dt * 5);
    this.at += (Math.max(2, distance) - this.at) * (distance > 0 ? ease : 0);
    // Back in the saddle everything is sharp at once
    this.open += (open - this.open) * (cut || wanted === 0 ? 1 : 1 - Math.exp(-dt * 4));
    out.distance = Math.max(2, this.at);
    out.open = this.open;
    out.smear = smear;
    return out;
  }
}
