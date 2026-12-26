import { apiUrl } from '../utils/platform';
import * as THREE from 'three';
import { JockeyProfile } from '../types/game';

/**
 * The owner's colours exactly as the Jockey Club draws them. Each official picture is a small
 * drawing of a cap above a jacket; it is cleaned of its black outlines and laid out in a texture
 * the rider's jersey and helmet read from.
 */
export interface SilkImage {
  texture: THREE.CanvasTexture;
  body: string;
  accent: string;
  sleeve: string;
  cap: string;
}

const SIZE = 256;
/** Darker than this can be the pen. */
const INK = 62;
/** Share of the texture height given to the jacket; the cap sits underneath. */
export const JACKET_SHARE = 0.75;
const cache = new Map<string, Promise<SilkImage | null>>();
const ready = new Map<string, SilkImage>();

/** Number of the official drawing in a link such as .../formaftp/1027.jpg, or null for anything else. */
export function silkIdOf(forma: string): string | null {
  return /\/formaftp\/(\d{1,8})\.jpg$/i.exec(forma.trim())?.[1] ?? null;
}
export const silkUrl = (id: string) => apiUrl(`/api/tjk/silk?id=${id}`);
export const silkNow = (id: string | undefined): SilkImage | null => (id ? (ready.get(id) ?? null) : null);

/** The drawing also decides the colours around the rider: saddle cloth, running order, speech bubbles. */
export function inOwnColours(j: JockeyProfile): JockeyProfile {
  const silk = silkNow(j.silkImage);
  return silk ? { ...j, silkPrimary: silk.body, silkSecondary: silk.accent, sleeveColor: silk.sleeve, sleeveSecondary: silk.sleeve, helmetColor: silk.cap } : j;
}

type Box = [x0: number, y0: number, x1: number, y1: number];
type Rgb = [number, number, number];
const hex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const apart = (a: ArrayLike<number>, i: number, c: Rgb) => Math.abs(a[i] - c[0]) + Math.abs(a[i + 1] - c[1]) + Math.abs(a[i + 2] - c[2]);

/** Bounding box of the drawing among the rows [from, to), specks left out. Thin outlines may be broken into pieces. */
function bounds(ink: Uint8Array, w: number, from: number, to: number): Box | null {
  const seen = new Uint8Array(ink.length);
  let best: Box | null = null;
  for (let s = from * w; s < to * w; s++) {
    if (!ink[s] || seen[s]) continue;
    const box: Box = [w, to, 0, 0];
    const stack = [s];
    seen[s] = 1;
    let n = 0;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i / w) | 0;
      n++;
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy, j = ny * w + nx;
          if (nx < 0 || nx >= w || ny < from || ny >= to || !ink[j] || seen[j]) continue;
          seen[j] = 1;
          stack.push(j);
        }
    }
    if (n < 12) continue;
    best = best ? [Math.min(best[0], box[0]), Math.min(best[1], box[1]), Math.max(best[2], box[2]), Math.max(best[3], box[3])] : box;
  }
  return best;
}

/** The few flat colours of the drawing, most common first. */
function palette(px: Uint8ClampedArray, use: (i: number) => boolean): { c: Rgb; n: number }[] {
  const bins = new Map<number, { c: Rgb; n: number }>();
  for (let i = 0; i < px.length / 4; i++) {
    if (!use(i)) continue;
    const o = i * 4;
    const k = ((px[o] >> 4) << 8) | ((px[o + 1] >> 4) << 4) | (px[o + 2] >> 4);
    const b = bins.get(k) ?? { c: [0, 0, 0] as Rgb, n: 0 };
    b.c[0] += px[o]; b.c[1] += px[o + 1]; b.c[2] += px[o + 2]; b.n++;
    bins.set(k, b);
  }
  const total = [...bins.values()].reduce((a, b) => a + b.n, 0) || 1;
  const out: { c: Rgb; n: number }[] = [];
  for (const b of [...bins.values()].sort((a, z) => z.n - a.n)) {
    const c = b.c.map((v) => v / b.n) as Rgb;
    const near = out.find((o) => apart(c, 0, o.c) < 95);
    if (near) near.n += b.n;
    else if (b.n / total > 0.003 && out.length < 10) out.push({ c, n: b.n });
  }
  return out.filter((o) => o.n / total > 0.018).sort((a, z) => z.n - a.n).slice(0, 6);
}

export function layOutSilk(img: CanvasImageSource, w: number, h: number): SilkImage | null {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; // some of the drawings are transparent
  g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, w, h);
  const px = data.data;
  const lum = (i: number) => px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11;
  const n = w * h;
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i++) ink[i] = Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) < 205 ? 1 : 0;
  const perRow = (y: number) => {
    let c = 0;
    for (let x = 0; x < w; x++) c += ink[y * w + x];
    return c;
  };
  // the blank rows between cap and jacket
  let y = 0;
  while (y < h && !perRow(y)) y++;
  y += 5;
  while (y < h * 0.5 && perRow(y)) y++;
  if (y >= h * 0.5) return null;
  const cap = bounds(ink, w, 0, y);
  const jacket = bounds(ink, w, y, h);
  if (!cap || !jacket || jacket[2] - jacket[0] < w * 0.5) return null;

  // Paper outside the drawing: whatever can be reached from the edge without crossing ink.
  // The flood keeps a pixel away from it, so it cannot slip through a gap in a thin outline.
  const wall = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const x = i % w;
    for (let dy = -1; dy <= 1 && !wall[i]; dy++)
      for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < w && ink[i + dy * w + dx]) wall[i] = 1;
  }
  const paper = new Uint8Array(n);
  const stack: number[] = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let r = 0; r < h; r++) stack.push(r * w, r * w + w - 1);
  while (stack.length) {
    const i = stack.pop()!;
    if (i < 0 || i >= n || paper[i] || wall[i]) continue;
    paper[i] = 1;
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    stack.push(i - w, i + w);
  }
  const reached = paper.slice();
  for (let i = 0; i < n; i++) {
    if (!reached[i]) continue;
    const x = i % w;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const j = i + dy * w + dx;
        if (x + dx >= 0 && x + dx < w && j >= 0 && j < n && !ink[j]) paper[j] = 1;
      }
  }
  // The gap between arm and body is paper too: a small white patch ringed by the pen
  const seen = new Uint8Array(n);
  for (let s = jacket[1] * w; s < n; s++) {
    if (seen[s] || paper[s] || ink[s]) continue;
    const patch = [s];
    seen[s] = 1;
    let ring = 0, dark = 0, sx = 0;
    for (let q = 0; q < patch.length; q++) {
      const i = patch[q];
      sx += i % w;
      for (const j of [i - 1, i + 1, i - w, i + w]) {
        if (j < 0 || j >= n || seen[j]) continue;
        if (!ink[j]) { seen[j] = 1; patch.push(j); }
        else {
          // the pen itself sits one pixel behind its soft edge
          const beyond = j + (j - i);
          ring++;
          if (Math.min(lum(j), beyond >= 0 && beyond < n ? lum(beyond) : 255) <= INK) dark++;
        }
      }
    }
    const u = (sx / patch.length - jacket[0]) / (jacket[2] - jacket[0]);
    if (patch.length < n * 0.02 && dark > ring * 0.7 && ((u > 0.12 && u < 0.36) || (u > 0.7 && u < 0.9))) for (const i of patch) paper[i] = 1;
  }
  // Thin dark lines are the pen, wide dark areas are cloth
  const pen = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (paper[i] || lum(i) > INK) continue;
    const x = i % w, r = (i / w) | 0;
    let dark = 0, all = 0;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const j = (r + dy) * w + x + dx;
        if (x + dx < 0 || x + dx >= w || r + dy < 0 || r + dy >= h || paper[j]) continue;
        all++;
        if (lum(j) <= INK) dark++;
      }
    if (dark / all < 0.5) pen[i] = 1;
    // The button band is drawn as a dark strip down the front, on dark cloth or not
    const ju = (x - jacket[0]) / (jacket[2] - jacket[0]), jw = jacket[2] - jacket[0];
    if (!pen[i] && r >= jacket[1] && ju > 0.55 && ju < 0.67) {
      const left = Math.round(jacket[0] + jw * 0.5), right = Math.round(jacket[0] + jw * 0.72);
      if (lum(r * w + left) > INK || lum(r * w + right) > INK) pen[i] = 1;
    }
  }
  const cloth = (i: number) => !paper[i] && !pen[i];
  // Colours are read where the drawing is flat, not from the blends along its edges
  const flat = (i: number) => {
    const c: Rgb = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
    let same = 0;
    for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < n && apart(px, j * 4, c) < 70) same++;
    return same >= 3;
  };
  let colours = palette(px, (i) => cloth(i) && flat(i));
  // A dark or grey colour that never fills an area is a thicker or paler pen
  const penLike = (c: Rgb) => {
    const top = Math.max(...c);
    if (top < 80 || (top < 200 && top - Math.min(...c) < 60)) return true;
    // cloth darkened by the pen beside it
    return colours.some((o) => {
      const t = top / Math.max(...o.c);
      return t > 0.35 && t < 0.88 && apart(c, 0, o.c.map((v) => v * t) as Rgb) < 45;
    });
  };
  const solid = (c: Rgb) => {
    let area = 0, core = 0;
    for (let i = 0; i < n; i++) {
      if (paper[i] || apart(px, i * 4, c) > 80) continue;
      area++;
      const x = i % w, r = (i / w) | 0;
      if (x < 2 || r < 2 || x > w - 3 || r > h - 3) continue;
      if ([i - 2, i + 2, i - 2 * w, i + 2 * w].every((j) => apart(px, j * 4, c) <= 80)) core++;
    }
    return core > area * 0.1;
  };
  // White that is only the inside of the collar and the soft edge against the paper is not cloth
  const worn = (c: Rgb) => {
    let area = 0;
    for (let i = 2 * w + 2; i < n - 2 * w - 2; i++) {
      if (paper[i] || pen[i] || apart(px, i * 4, c) > 60) continue;
      const u = (i % w - jacket[0]) / (jacket[2] - jacket[0]), v = ((i / w | 0) - jacket[1]) / (jacket[3] - jacket[1]);
      if (v > -0.05 && v < 0.2 && u > 0.35 && u < 0.75) continue;
      let edge = false;
      for (let dy = -2; dy <= 2 && !edge; dy++) for (let dx = -2; dx <= 2; dx++) if (paper[i + dy * w + dx]) edge = true;
      if (!edge) area++;
    }
    return area > n * 0.006;
  };
  const kept = colours.filter(({ c }) => (!penLike(c) || solid(c)) && (Math.min(...c) < 200 || worn(c)));
  if (kept.length) colours = kept;
  if (colours.length === 0) return null;
  const snap = new Uint8Array(n);
  const sure = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let best = 1e9;
    colours.forEach((c, k) => {
      const d = apart(px, i * 4, c.c);
      if (d < best) { best = d; snap[i] = k; }
    });
    // washed out against the paper: any colour could be nearest
    const washed = Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) > Math.min(...colours[snap[i]].c) + 40;
    sure[i] = best < 110 && !washed ? 1 : 0;
  }
  // Pen strokes and the paper around the jacket take the colour of the nearest cloth
  const filled = new Uint8Array(n);
  for (let i = 0; i < n; i++) filled[i] = cloth(i) && sure[i] ? 1 : 0;
  for (let pass = 0; pass < 14; pass++) {
    const add: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      if (filled[i]) continue;
      const votes = new Array(colours.length).fill(0);
      let any = false;
      const x = i % w;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const j = i + dy * w + dx;
        if (x + dx < 0 || x + dx >= w || j < 0 || j >= n || !filled[j]) continue;
        votes[snap[j]] += dx && dy ? 0.7 : 1;
        any = true;
      }
      if (any) add.push([i, votes.indexOf(Math.max(...votes))]);
    }
    for (const [i, k] of add) { snap[i] = k; filled[i] = 1; }
  }
  // Enlarged by voting between neighbours, which keeps the edges of stars and stripes clean
  const out = document.createElement('canvas');
  out.width = out.height = SIZE;
  const og = out.getContext('2d')!;
  const big = og.createImageData(SIZE, SIZE);
  const tally = new Float32Array(colours.length);
  const paint = (box: Box, x0: number, y0: number, W: number, H: number, counts: Record<string, number[]>, zone: (u: number, v: number) => string | null) => {
    for (let r = 0; r < H; r++)
      for (let c = 0; c < W; c++) {
        const u = (c + 0.5) / W, v = (r + 0.5) / H;
        const sx = box[0] + u * (box[2] - box[0]) - 0.5, sy = box[1] + v * (box[3] - box[1]) - 0.5;
        const ix = Math.floor(sx), iy = Math.floor(sy);
        tally.fill(0);
        for (let dy = -1; dy <= 2; dy++)
          for (let dx = -1; dx <= 2; dx++) {
            const x = Math.min(w - 1, Math.max(0, ix + dx)), yy = Math.min(h - 1, Math.max(0, iy + dy));
            const d = (ix + dx - sx) ** 2 + (iy + dy - sy) ** 2;
            tally[snap[yy * w + x]] += Math.exp(-d * 1.6);
          }
        let k = 0;
        for (let q = 1; q < tally.length; q++) if (tally[q] > tally[k]) k = q;
        const o = ((y0 + r) * SIZE + x0 + c) * 4;
        big.data.set([...colours[k].c, 255], o);
        const z = zone(u, v);
        if (z) (counts[z] ??= new Array(colours.length).fill(0))[k]++;
      }
  };
  const counts: Record<string, number[]> = {};
  const jh = SIZE * JACKET_SHARE;
  paint(jacket, 0, 0, SIZE, jh, counts, (u, v) => (v > 0.2 && v < 0.92 && u > 0.33 && u < 0.76 ? 'body' : v > 0.25 && v < 0.72 && u < 0.2 && u > 0.06 ? 'sleeve' : null));
  paint([cap[0], cap[1], cap[2], cap[1] + (cap[3] - cap[1]) * 0.74], 0, jh, SIZE, SIZE - jh, counts, (u, v) => (u > 0.15 && u < 0.85 && v > 0.15 ? 'cap' : null));
  og.putImageData(big, 0, 0);
  const rank = (z: string) => (counts[z] ?? [1]).map((c, k) => ({ c, k })).sort((a, b) => b.c - a.c);
  const top = (z: string) => hex(colours[rank(z)[0].k].c);
  const body = rank('body');
  const texture = new THREE.CanvasTexture(out);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 4;
  const sleeve = top('sleeve');
  const main = hex(colours[body[0].k].c);
  const second = body[1] && body[1].c > body[0].c * 0.05 ? hex(colours[body[1].k].c) : sleeve !== main ? sleeve : top('cap');
  return { texture, body: main, accent: second, sleeve, cap: top('cap') };
}

/** Fetches and prepares the drawing once; null when it is missing or not the usual layout. */
export function loadSilk(id: string): Promise<SilkImage | null> {
  let p = cache.get(id);
  if (!p) {
    p = new Promise<SilkImage | null>((done) => {
      const img = new Image();
      img.onload = () => {
        try {
          const silk = layOutSilk(img, img.naturalWidth, img.naturalHeight);
          if (silk) ready.set(id, silk);
          done(silk);
        } catch {
          done(null);
        }
      };
      img.onerror = () => {
        cache.delete(id); // a dropped connection may work the next time
        done(null);
      };
      img.src = silkUrl(id);
    });
    cache.set(id, p);
  }
  return p;
}
