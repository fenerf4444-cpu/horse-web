import * as THREE from 'three';
import { HorseSimState, SurfaceType } from '../types/game';

/** What a surface throws back at whoever gallops behind: how much, dry and soaked. */
const THROWN: Record<SurfaceType, [dry: number, wet: number]> = { dirt: [1, 1], turf: [0.4, 0.85], synthetic: [0.3, 0.45] };
/** Metres behind a horse in which its hooves reach the face of the next one. */
const NEAR = 2.2;
const FAR = 13;
/** Metres of ground left and right of the one in front that the spray covers. */
const WIDTH = 1.35;
const SIZE = 512;
/** Share of the goggles that may be covered before the rider pulls the dirty pair down. */
const FULL = 0.2;
const WIPE_SEC = 0.32;
/** Seconds a pair stays on at least. */
const PAIR_SEC = 6;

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

/**
 * The rider's goggles behind other horses: sand rattles on them, mud sticks, rain washes some of it off,
 * and when too little can be seen through them the rider pulls the top pair down to the clean one below.
 */
export class Kickback {
  /** Colour and cover of what sticks to the glass. */
  readonly texture: THREE.CanvasTexture;
  /** 0..1 spray in the air in front of the eyes right now. */
  haze = 0;
  /** What hit the glass during the last update. */
  readonly hits: GritHit[] = [];
  /** True during the one update in which the rider reaches for the goggles. */
  changed = false;
  private readonly g: CanvasRenderingContext2D;
  /** Width of the picture over its height: grains stay round on a tall phone. */
  aspect = 1;
  /** Hoof water on the glass right now, 0..1. */
  splash = 0;
  private cover = 0;
  private wipe = 0;
  private worn = 0;
  private due = 0;
  private fade = 0;

  constructor(private readonly surface: SurfaceType) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = SIZE;
    this.g = cv.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(cv);
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.premultiplyAlpha = true;
  }

  get dirty(): boolean {
    return this.cover > 0.001;
  }

  clear() {
    if (this.cover === 0 && this.haze === 0 && this.splash === 0) return;
    this.g.clearRect(0, 0, SIZE, SIZE);
    this.splash = 0;
    this.cover = this.haze = this.wipe = this.worn = 0;
    this.texture.needsUpdate = true;
  }

  /** `pairs`: the rider can pull a dirty pair down; a camera beside the track has only one glass. */
  update(dt: number, spray: number, wetness: number, rain: number, pairs = true) {
    this.hits.length = 0;
    this.changed = false;
    this.haze += (spray - this.haze) * Math.min(1, dt * (spray > this.haze ? 5 : 2.2));
    this.worn += dt;
    const water = spray * Math.min(1, Math.max(0, wetness - 0.3) * 1.6);
    this.splash += (water - this.splash) * Math.min(1, dt * (water > this.splash ? 6 : 1.6));
    if (this.splash < 0.005) this.splash = 0;
    if (this.wipe > 0) {
      const from = 1 - this.wipe / WIPE_SEC;
      this.wipe = Math.max(0, this.wipe - dt);
      const to = 1 - this.wipe / WIPE_SEC;
      this.g.clearRect(0, from * SIZE - 2, SIZE, (to - from) * SIZE + 4);
      if (this.wipe === 0) {
        this.g.clearRect(0, 0, SIZE, SIZE);
        this.cover = 0;
        this.worn = 0;
      }
      this.texture.needsUpdate = true;
      return;
    }
    if (spray > 0.04) {
      this.due -= dt * (2 + 13 * spray);
      let n = 0;
      while (this.due <= 0 && n++ < 4) {
        this.due += 0.5 + Math.random();
        this.land(Math.min(1, spray * (0.35 + 0.8 * Math.random() ** 2)), wetness);
      }
    }
    this.fade += dt;
    if (this.cover > 0 && this.fade > 0.12) {
      // Dry sand blows off by itself, mud only goes with the rain
      const mud = Math.min(1, wetness * 1.6);
      const off = Math.min(0.3, this.fade * (0.42 * (1 - mud) + 0.05 + 0.22 * rain));
      this.fade = 0;
      this.g.globalCompositeOperation = 'destination-out';
      this.g.fillStyle = `rgba(0,0,0,${off})`;
      this.g.fillRect(0, 0, SIZE, SIZE);
      this.g.globalCompositeOperation = 'source-over';
      this.cover *= 1 - off;
      if (this.cover < 0.002) {
        this.g.clearRect(0, 0, SIZE, SIZE);
        this.cover = 0;
      }
      this.texture.needsUpdate = true;
    }
    if (pairs && this.cover > FULL && this.worn > PAIR_SEC) {
      this.wipe = WIPE_SEC;
      this.changed = true;
    }
  }

  private land(size: number, wetness: number) {
    const mud = Math.random() < wetness * 1.4;
    const tone = TONES[this.surface][mud ? 'wet' : 'dry'];
    const g = this.g;
    // Most of it comes from below; the middle of the view stays the clearest
    let x = Math.random();
    let y = 0.25 + Math.random() * 0.75;
    if (Math.hypot(x - 0.5, y - 0.45) < 0.2) x += x < 0.5 ? -0.26 : 0.26;
    x *= SIZE;
    y *= SIZE;
    const wide = 1 / Math.sqrt(Math.max(0.3, Math.min(2.4, this.aspect)));
    const shade = (rgb: string, by: number) => rgb.split(',').map((v) => Math.min(255, Math.round(Number(v) * by))).join(',');
    /** A chip with corners of its own; the light on it comes from the lens shader. */
    const chip = (cx: number, cy: number, r: number, a: number, by: number, corners: number) => {
      g.fillStyle = `rgba(${shade(Math.random() < 0.5 ? tone.core : tone.edge, by)},${a})`;
      g.beginPath();
      const turn = Math.random() * 6.28;
      for (let i = 0; i < corners; i++) {
        const t = turn + (i / corners) * 6.283;
        const rr = r * (0.7 + Math.random() * 0.45);
        g.lineTo(cx + Math.cos(t) * rr * wide, cy + (Math.sin(t) * rr) / wide);
      }
      g.closePath();
      g.fill();
    };
    if (mud) {
      const r = 5 + size * 19;
      const out = Math.atan2(y - SIZE * 0.45, x - SIZE * 0.5);
      // It bursts outwards, away from the middle of the glass: a lumpy heart, fingers, and flecks beyond them
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * 6.28;
        const d = r * 0.42 * Math.random();
        chip(x + Math.cos(a) * d * wide, y + (Math.sin(a) * d) / wide, r * (0.45 + Math.random() * 0.4), 0.9, 0.75 + Math.random() * 0.4, 11);
      }
      for (let i = 0; i < 9; i++) {
        const a = out + (Math.random() - 0.5) * 2.6;
        const reach = r * (0.8 + Math.random() ** 2 * 1.1);
        for (let d = r * 0.6; d < reach; d += 2.4) chip(x + Math.cos(a) * d * wide, y + (Math.sin(a) * d) / wide, Math.max(1, r * 0.34 * (1 - (d / reach) ** 2) + 0.6), 0.9, 0.8 + Math.random() * 0.3, 7);
        chip(x + Math.cos(a) * reach * wide, y + (Math.sin(a) * reach) / wide, 1 + Math.random() * r * 0.14, 0.9, 0.9, 8);
      }
      for (let i = 0; i < 34; i++) {
        const a = out + (Math.random() - 0.5) * 3.4;
        const d = r * (1 + Math.random() ** 1.6 * 3.4);
        chip(x + Math.cos(a) * d * wide, y + (Math.sin(a) * d) / wide, 0.5 + Math.random() ** 3 * 2.4, 0.85, 0.8 + Math.random() * 0.4, 6);
      }
      this.cover += (r * r * 4) / (SIZE * SIZE);
    } else {
      // A handful of sand: a film of dust, hundreds of fine grains, a few real chips
      const reach = 26 + size * 74;
      const film = g.createRadialGradient(0, 0, 0, 0, 0, reach);
      film.addColorStop(0, `rgba(${tone.edge},${0.10 + size * 0.14})`);
      film.addColorStop(1, `rgba(${tone.edge},0)`);
      g.save();
      g.translate(x, y);
      g.scale(wide, 1 / wide);
      g.fillStyle = film;
      g.fillRect(-reach, -reach, reach * 2, reach * 2);
      g.restore();
      const grains = 60 + Math.round(size * 150);
      for (let i = 0; i < grains; i++) {
        const a = Math.random() * 6.28;
        const d = reach * Math.random() ** 0.8;
        chip(x + Math.cos(a) * d * wide, y + (Math.sin(a) * d) / wide, 0.45 + Math.random() ** 7 * 2.6, 0.6 + Math.random() * 0.4, 0.5 + Math.random() * 0.85, 5 + (i % 3));
      }
      this.cover += (grains * 3) / (SIZE * SIZE);
    }
    this.texture.needsUpdate = true;
    this.hits.push({ size, mud });
  }

  /** Colour of the sand in the air in the light of the day, as it looks on the screen. */
  air(out: THREE.Color, mood: { sprite: { value: THREE.Color } }, wetness: number): THREE.Color {
    const [r, g, b] = TONES[this.surface][wetness > 0.35 ? 'wet' : 'dry'].edge.split(',').map((v) => Number(v) / 255);
    const s = mood.sprite.value;
    const light = 0.35 + 0.75 * Math.min(1, Math.sqrt(s.r * 0.3 + s.g * 0.55 + s.b * 0.15));
    return out.setRGB(r * light, g * light, b * light);
  }

  dispose() {
    this.texture.dispose();
  }
}
