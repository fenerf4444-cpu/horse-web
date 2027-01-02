import * as THREE from 'three';
import { HorseSimState, SurfaceType } from '../types/game';

/** What a surface throws back at whoever gallops behind: how much, dry and soaked. */
const THROWN: Record<SurfaceType, [dry: number, wet: number]> = { dirt: [1, 1], turf: [0.4, 0.85], synthetic: [0.3, 0.45] };
/** Metres behind a horse in which its hooves reach the face of the next one. */
const NEAR = 2.2;
const FAR = 13;
/** Metres of ground left and right of the one in front that the spray covers. */
const WIDTH = 1.35;
/** Lines of the picture of the glass; its width follows the screen. */
const LINES = 640;
/** Sizes of what lands are given for a glass this many lines high. */
const SIZE = 512;
/** The blots are drawn once and used again and again: so many to a row, half of them dry, half of them wet. */
const ROW = 4;
const CELL = 256;
const MOST = 96;

/** 0..1: how much of what the field throws up lands on this horse and rider. */
export function sprayOn(h: HorseSimState, field: readonly HorseSimState[], surface: SurfaceType, wetness: number): number {
  if (h.finished || h.speedKmh < 30) return 0;
  const fx = Math.cos(h.headingRad);
  const fz = Math.sin(h.headingRad);
  let sum = 0;
  for (const o of field) {
    if (o === h) continue;
    const dx = o.worldX - h.worldX;
    const dz = o.worldZ - h.worldZ;
    const ahead = dx * fx + dz * fz;
    if (ahead < NEAR || ahead > FAR || o.speedKmh < 30) continue;
    const aside = Math.abs(dz * fx - dx * fz);
    sum += Math.max(0, 1 - aside / WIDTH) * (1 - (ahead - NEAR) / (FAR - NEAR));
  }
  const [dry, wet] = THROWN[surface];
  return Math.min(1, sum * 1.5) * (dry + (wet - dry) * Math.min(1, wetness * 1.3));
}

export interface GritHit {
  /** 0..1. */
  size: number;
  mud: boolean;
}

interface Tone {
  core: string;
  edge: string;
}
const TONES: Record<SurfaceType, { dry: Tone; wet: Tone }> = {
  dirt: { dry: { core: '112,86,61', edge: '141,114,86' }, wet: { core: '58,42,28', edge: '92,70,48' } },
  turf: { dry: { core: '70,66,38', edge: '104,102,64' }, wet: { core: '44,40,22', edge: '74,72,42' } },
  synthetic: { dry: { core: '74,66,58', edge: '104,94,84' }, wet: { core: '46,42,38', edge: '76,70,64' } },
};

const _clear = new THREE.Color();

/** One handful of sand or one clod on its way down the glass. Places and lengths are shares of the picture's height. */
interface Blot {
  x: number;
  y: number;
  size: number;
  turn: number;
  cell: number;
  mud: boolean;
  /** How easily it slides, and where it is between holding on and letting go. */
  loose: number;
  beat: number;
  age: number;
  life: number;
  /** How far it is drawn out upwards, in its own sizes. */
  drawn: number;
}

/**
 * The rider's goggles behind other horses: sand rattles on them, mud sticks. Nothing that lands disappears at a stroke: the wind
 * and the water push it down the glass, the faster the horse goes the faster, and on the way it is drawn out and thins.
 */
export class Kickback {
  /** 0..1 spray in the air in front of the eyes right now. */
  haze = 0;
  /** What hit the glass during the last update. */
  readonly hits: GritHit[] = [];
  /** Width of the picture over its height: grains stay round on a tall phone. */
  aspect = 1;
  /** Hoof water on the glass right now, 0..1. */
  splash = 0;
  private due = 0;
  private readonly blots: Blot[] = [];
  private readonly glass: THREE.WebGLRenderTarget;
  private readonly atlas: THREE.CanvasTexture;
  private readonly place = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private blank = true;

  constructor(private readonly surface: SurfaceType) {
    this.atlas = new THREE.CanvasTexture(this.bake());
    this.atlas.premultiplyAlpha = true;
    this.glass = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.attributes.position);
    this.place.setUsage(THREE.DynamicDrawUsage);
    this.look.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aPlace', this.place);
    this.geometry.setAttribute('aLook', this.look);
    this.material = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { tAtlas: { value: this.atlas }, uAspect: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aPlace; attribute vec3 aLook; uniform float uAspect; varying vec2 vAt; varying vec3 vLook; varying float vTurn;
        void main() {
          vAt = position.xy; vLook = aLook; vTurn = aPlace.w;
          // Only the upper half is drawn out: the blot runs, and leaves its tail behind
          vec2 p = vec2(position.x / (1.0 + 0.10 * aLook.z), position.y * (1.0 + aLook.z * step(0.0, position.y))) * aPlace.z;
          gl_Position = vec4((aPlace.x + p.x) / uAspect * 2.0 - 1.0, (aPlace.y + p.y) * 2.0 - 1.0, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tAtlas; varying vec2 vAt; varying vec3 vLook; varying float vTurn;
        void main() {
          if (dot(vAt, vAt) > 1.0) discard;
          float c = cos(vTurn), s = sin(vTurn); vec2 p = mat2(c, s, -s, c) * vAt * 0.49 + 0.5;
          vec2 cell = vec2(mod(vLook.x, ${ROW}.0), floor(vLook.x / ${ROW}.0));
          vec4 dirt = texture2D(tAtlas, (cell + p) / ${ROW}.0);
          // The tail is thinner the longer it gets and the higher it reaches
          float up = max(0.0, vAt.y);
          gl_FragColor = dirt * vLook.y * mix(1.0, (1.0 - up) * (1.0 - 0.35 * up), min(1.0, vLook.z));
        }`,
    });
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  /** Colour and cover of what sticks to the glass. */
  get texture(): THREE.Texture {
    return this.glass.texture;
  }

  clear() {
    this.blots.length = 0;
    this.splash = this.haze = 0;
  }

  /** `speed` 0..1: how hard the wind of the gallop presses on the glass. */
  update(dt: number, spray: number, wetness: number, rain: number, speed: number) {
    this.hits.length = 0;
    this.haze += (spray - this.haze) * Math.min(1, dt * (spray > this.haze ? 5 : 2.2));
    const water = spray * Math.min(1, Math.max(0, wetness - 0.3) * 1.6);
    this.splash += (water - this.splash) * Math.min(1, dt * (water > this.splash ? 6 : 0.9));
    if (this.splash < 0.005) this.splash = 0;
    if (dt <= 0) return;
    if (spray > 0.04) {
      this.due -= dt * (2 + 10 * spray);
      let n = 0;
      while (this.due <= 0 && n++ < 4) {
        this.due += 0.5 + Math.random();
        this.land(Math.min(1, spray * (0.35 + 0.8 * Math.random() ** 2)), wetness);
      }
    }
    const flow = 0.012 + 0.33 * speed ** 1.4 + 0.07 * rain;
    // A glass that fills up sheds faster
    const crowd = 1 + Math.max(0, this.blots.length - MOST * 0.6) / (MOST * 0.25);
    for (let i = this.blots.length - 1; i >= 0; i--) {
      const b = this.blots[i];
      b.age += (dt * crowd) / b.life;
      b.beat += dt * (1.1 + speed * 1.6) * b.loose;
      // It clings for a moment when it lands, then goes by fits and starts, never back up
      const grip = Math.min(1, (b.age * b.life) / 0.5) * (0.35 + 0.95 * (0.5 + 0.5 * Math.sin(b.beat)) ** 2);
      const v = flow * b.loose * grip;
      b.y -= v * dt;
      b.x += Math.sin(b.beat * 0.7 + b.turn) * v * 0.10 * dt;
      b.drawn += (Math.min(b.mud ? 1.9 : 1.1, (v / b.size) * (b.mud ? 1.3 : 0.9)) - b.drawn) * Math.min(1, dt * 1.6);
      if (b.age >= 1 || b.y < -b.size * (1 + b.drawn)) this.blots.splice(i, 1);
    }
  }

  private land(size: number, wetness: number) {
    const mud = Math.random() < wetness * 1.4;
    this.hits.push({ size, mud });
    if (this.blots.length >= MOST) return;
    const aspect = Math.max(0.3, Math.min(2.4, this.aspect));
    // Most of it comes from below; the middle of the view stays the clearest
    let x = Math.random();
    const y = Math.random() * 0.82;
    if (Math.hypot(x - 0.5, y - 0.55) < 0.2) x += x < 0.5 ? -0.26 : 0.26;
    const radius = mud ? ((5 + size * 19) / 24) * (CELL / 2) : 26 + size * 74;
    this.blots.push({
      x: x * this.aspect, y, size: (radius * Math.sqrt(aspect)) / SIZE, turn: Math.random() * 6.28, mud,
      cell: Math.floor(Math.random() * ROW * (ROW / 2)) + (mud ? ROW * (ROW / 2) : 0),
      loose: 0.55 + 0.9 * Math.random() + (mud ? 0.25 * size : 0), beat: Math.random() * 6.28,
      age: 0, life: mud ? 9 + 7 * Math.random() : 3.5 + 3.5 * Math.random(), drawn: 0,
    });
  }

  /** Draws the glass as it is now; call before the picture is developed. */
  paint(renderer: THREE.WebGLRenderer) {
    const n = this.blots.length;
    if (n === 0 && this.blank) return;
    const width = Math.round(LINES * Math.max(0.4, Math.min(2.4, this.aspect)));
    if (this.glass.width !== width) this.glass.setSize(width, LINES);
    this.blots.forEach((b, i) => {
      this.place.setXYZW(i, b.x, b.y, b.size, b.turn);
      // Dries and crumbles over the second half of its time
      const left = Math.min(1, (1 - b.age) / 0.55);
      this.look.setXYZ(i, b.cell, left * left * (3 - 2 * left) * (1 - 0.16 * Math.min(1.5, b.drawn)), b.drawn);
    });
    this.place.needsUpdate = this.look.needsUpdate = true;
    this.geometry.instanceCount = n;
    this.material.uniforms.uAspect.value = this.aspect;
    const before = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(_clear);
    renderer.setRenderTarget(this.glass);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    if (n > 0) renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(before);
    renderer.setClearColor(_clear, alpha);
    this.blank = n === 0;
  }

  /** Every blot there is, side by side on one sheet. */
  private bake(): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = cv.height = ROW * CELL;
    const g = cv.getContext('2d')!;
    for (let i = 0; i < ROW * ROW; i++) {
      const mud = i >= ROW * (ROW / 2);
      const tone = TONES[this.surface][mud ? 'wet' : 'dry'];
      const x = ((i % ROW) + 0.5) * CELL;
      // The sheet is turned over on its way to the card
      const y = ROW * CELL - (Math.floor(i / ROW) + 0.5) * CELL;
      const shade = (rgb: string, by: number) => rgb.split(',').map((v) => Math.min(255, Math.round(Number(v) * by))).join(',');
      /** A chip with corners of its own; the light on it comes from the lens shader. */
      const chip = (cx: number, cy: number, r: number, a: number, by: number, corners: number) => {
        g.fillStyle = `rgba(${shade(Math.random() < 0.5 ? tone.core : tone.edge, by)},${a})`;
        g.beginPath();
        const turn = Math.random() * 6.28;
        for (let k = 0; k < corners; k++) {
          const t = turn + (k / corners) * 6.283;
          const rr = r * (0.7 + Math.random() * 0.45);
          g.lineTo(cx + Math.cos(t) * rr, cy + Math.sin(t) * rr);
        }
        g.closePath();
        g.fill();
      };
      if (mud) {
        const r = 24;
        const out = Math.random() * 6.28;
        // It bursts to one side: a lumpy heart, fingers, and flecks beyond them
        for (let k = 0; k < 9; k++) {
          const a = Math.random() * 6.28;
          const d = r * 0.42 * Math.random();
          chip(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.45 + Math.random() * 0.4), 0.9, 0.75 + Math.random() * 0.4, 11);
        }
        for (let k = 0; k < 9; k++) {
          const a = out + (Math.random() - 0.5) * 2.6;
          const reach = r * (0.8 + Math.random() ** 2 * 1.1);
          for (let d = r * 0.6; d < reach; d += 2.4) chip(x + Math.cos(a) * d, y + Math.sin(a) * d, Math.max(1, r * 0.34 * (1 - (d / reach) ** 2) + 0.6), 0.9, 0.8 + Math.random() * 0.3, 7);
          chip(x + Math.cos(a) * reach, y + Math.sin(a) * reach, 1 + Math.random() * r * 0.14, 0.9, 0.9, 8);
        }
        // Grit and wet highlights in the clod, and a ragged rim
        for (let k = 0; k < 150; k++) {
          const a = Math.random() * 6.28;
          const d = r * 1.02 * Math.sqrt(Math.random());
          chip(x + Math.cos(a) * d, y + Math.sin(a) * d, 0.7 + Math.random() ** 3 * 3.2, 0.35 + Math.random() * 0.5, 0.45 + Math.random() * 1.05, 5 + (k % 3));
        }
        for (let k = 0; k < 90; k++) {
          const a = out + (Math.random() - 0.5) * 3.4;
          const d = r * (1 + Math.random() ** 1.6 * 3.4);
          chip(x + Math.cos(a) * d, y + Math.sin(a) * d, 0.5 + Math.random() ** 3 * 2.4, 0.85, 0.8 + Math.random() * 0.4, 6);
        }
      } else {
        // A handful of sand: a film of dust, hundreds of fine grains, a few real chips
        const reach = CELL / 2 - 8;
        const film = g.createRadialGradient(x, y, 0, x, y, reach);
        film.addColorStop(0, `rgba(${tone.edge},.2)`);
        film.addColorStop(1, `rgba(${tone.edge},0)`);
        g.fillStyle = film;
        g.fillRect(x - reach, y - reach, reach * 2, reach * 2);
        const grains = 110 + Math.round(Math.random() * 90);
        for (let k = 0; k < grains; k++) {
          const a = Math.random() * 6.28;
          const d = reach * Math.random() ** 0.8;
          chip(x + Math.cos(a) * d, y + Math.sin(a) * d, 0.9 + Math.random() ** 7 * 4, 0.6 + Math.random() * 0.4, 0.5 + Math.random() * 0.85, 5 + (k % 3));
        }
      }
    }
    return cv;
  }

  /** Colour of the sand in the air in the light of the day, as it looks on the screen. */
  air(out: THREE.Color, mood: { sprite: { value: THREE.Color } }, wetness: number): THREE.Color {
    const [r, g, b] = TONES[this.surface][wetness > 0.35 ? 'wet' : 'dry'].edge.split(',').map((v) => Number(v) / 255);
    const s = mood.sprite.value;
    const light = 0.35 + 0.75 * Math.min(1, Math.sqrt(s.r * 0.3 + s.g * 0.55 + s.b * 0.15));
    return out.setRGB(r * light, g * light, b * light);
  }

  dispose() {
    this.glass.dispose();
    this.atlas.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
