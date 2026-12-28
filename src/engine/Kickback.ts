import * as THREE from 'three';
import { HorseSimState, SurfaceType } from '../types/game';

/** What a surface throws back at whoever gallops behind: how much, dry and soaked. */
const THROWN: Record<SurfaceType, [dry: number, wet: number]> = { dirt: [1, 1], turf: [0.4, 0.85], synthetic: [0.3, 0.45] };
/** Metres behind a horse in which its hooves reach the face of the next one. */
const NEAR = 2.2;
const FAR = 13;
/** Metres of ground left and right of the one in front that the spray covers. */
const WIDTH = 1.35;
const SIZE = 256;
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
  dirt: { dry: { core: '150,118,82', edge: '176,146,108' }, wet: { core: '58,42,28', edge: '92,70,48' } },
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
    if (this.cover === 0 && this.haze === 0) return;
    this.g.clearRect(0, 0, SIZE, SIZE);
    this.cover = this.haze = this.wipe = this.worn = 0;
    this.texture.needsUpdate = true;
  }

  update(dt: number, spray: number, wetness: number, rain: number) {
    this.hits.length = 0;
    this.changed = false;
    this.haze += (spray - this.haze) * Math.min(1, dt * (spray > this.haze ? 5 : 2.2));
    this.worn += dt;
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
    if (this.cover > FULL && this.worn > PAIR_SEC) {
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
    const blob = (bx: number, by: number, r: number, a: number) => {
      const fill = g.createRadialGradient(bx, by, r * 0.15, bx, by, r);
      fill.addColorStop(0, `rgba(${tone.core},${a})`);
      fill.addColorStop(0.62, `rgba(${tone.edge},${a * 0.85})`);
      fill.addColorStop(1, `rgba(${tone.edge},0)`);
      g.fillStyle = fill;
      g.beginPath();
      g.arc(bx, by, r, 0, 7);
      g.fill();
    };
    if (mud) {
      const r = 3 + size * 12;
      blob(x, y, r, 0.92);
      // It bursts outwards, away from the middle of the glass
      const out = Math.atan2(y - SIZE * 0.45, x - SIZE * 0.5);
      for (let i = 0; i < 6; i++) {
        const a = out + (Math.random() - 0.5) * 2.4;
        const d = r * (0.7 + Math.random() * 1.5);
        blob(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.16 + Math.random() * 0.34), 0.85);
      }
      this.cover += (r * r * 4.2) / (SIZE * SIZE);
    } else {
      const grains = 5 + Math.round(size * 16);
      const wide = 10 + size * 30;
      for (let i = 0; i < grains; i++) blob(x + (Math.random() - 0.5) * wide * 2, y + (Math.random() - 0.5) * wide * 1.4, 0.8 + Math.random() ** 3 * 3.6, 0.8);
      this.cover += (grains * 9) / (SIZE * SIZE);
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
