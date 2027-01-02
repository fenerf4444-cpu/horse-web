import { HIPPODROMES } from '../data/roster';
import { courseFor } from '../data/tracks';
import type { SurfaceType } from '../types/game';
import { formatRaceTime } from '../utils/timeFormat';
import { TrackGeometryEngine } from './TrackGeometryEngine';

const DISPLAY = '"Barlow Condensed", sans-serif';
const TEXT = '"Plus Jakarta Sans", sans-serif';
export const SITE = 'playhorsefun.pages.dev';

export const SHAPES = {
  story: { label: 'Hikâye', width: 1080, height: 1920 },
  post: { label: 'Gönderi', width: 1080, height: 1350 },
} as const;
export type Shape = keyof typeof SHAPES;

export const THEMES = {
  night: { label: 'Gece', from: '#050d20', to: '#1a4a9a', line: '#9cc8ff', accent: '#ffc52e' },
  dusk: { label: 'Gün batımı', from: '#1f0a2e', to: '#d4502e', line: '#ffc68a', accent: '#ffcf5a' },
  turf: { label: 'Çim', from: '#041c15', to: '#1b8a52', line: '#a8f2c6', accent: '#ffe066' },
} as const;
export type Theme = keyof typeof THEMES;

export interface CardContent {
  /** The rider, or the horse where the rider has no name. */
  who: string;
  /** "Karayel ile" and the like, under the name. */
  under: string;
  /** What there is to boast about. */
  ribbon: string;
  /** The one large number, and what it is. */
  big: string;
  place: string;
  facts: [label: string, value: string][];
  /** Drawn behind everything as a line of light. */
  course?: { hippodrome: string; surface: SurfaceType };
  portrait?: string;
  /** The rider's own poster picture, upright; fills the whole card. */
  hero?: string | null;
  /** The picture from the finish, used where there is no poster picture or the rider prefers it. */
  photo?: string | null;
  /** Draws the others in. */
  dare: string;
  /** The room in which the time can be beaten. */
  code?: string;
  /** What goes along with the picture, link included. */
  text: string;
  file: string;
}

export const clock = (seconds: number) => formatRaceTime(seconds).replace(' dk', '');

const picture = (url: string | null | undefined) =>
  new Promise<HTMLImageElement | null>((done) => {
    if (!url) return done(null);
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = url;
  });

const CAPS = (v: string) => v.toLocaleUpperCase('tr-TR');
const rgba = (hex: string, a: number) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${a})`;

/** The grain of printed paper, one tile of it. */
function grain(): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 192;
  const g = cv.getContext('2d')!;
  const dots = g.createImageData(192, 192);
  for (let i = 0; i < dots.data.length; i += 4) {
    dots.data[i] = dots.data[i + 1] = dots.data[i + 2] = Math.random() * 255;
    dots.data[i + 3] = 20;
  }
  g.putImageData(dots, 0, 0);
  return cv;
}

/** The rider's poster: one large picture, and under it the name, the time and where it was ridden. */
export async function drawCard(canvas: HTMLCanvasElement, card: CardContent, shape: Shape, theme: Theme): Promise<void> {
  const [logo, portrait, photo, hero] = await Promise.all([
    picture('./brand/horsefun.webp'), picture(card.portrait), picture(card.photo), picture(card.hero),
    document.fonts.load(`italic 900 40px ${DISPLAY}`), document.fonts.load(`900 40px ${DISPLAY}`), document.fonts.load(`700 30px ${TEXT}`),
  ]);
  const { width: W, height: H } = SHAPES[shape];
  const colour = THEMES[theme];
  const tall = shape === 'story';
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  const M = 76;
  // The apps lay their own bars over the top and the foot of a story
  const top = tall ? 190 : 74;
  const foot = tall ? H - 200 : H - 74;

  const write = (text: string, x: number, y: number, font: string, fill: string | CanvasGradient, align: CanvasTextAlign = 'left', width?: number, spacing = 0) => {
    g.font = font;
    g.letterSpacing = `${spacing}px`;
    g.fillStyle = fill;
    g.textAlign = align;
    g.fillText(text, x, y, width);
    g.letterSpacing = '0px';
  };
  /** The largest size, up to `most`, at which the words fit without being squeezed. */
  const fit = (text: string, width: number, most: number, least: number) => {
    g.font = `italic 900 ${most}px ${DISPLAY}`;
    return Math.max(least, Math.min(most, Math.floor((most * width) / Math.max(1, g.measureText(text).width))));
  };
  const fade = (y0: number, y1: number, stops: [number, number][], hex = colour.from) => {
    const f = g.createLinearGradient(0, y0, 0, y1);
    for (const [at, a] of stops) f.addColorStop(at, rgba(hex, a));
    g.fillStyle = f;
    g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0));
  };

  // Everything is set from the foot upwards
  const name = CAPS(card.who);
  const nameSize = fit(name, W - M * 2, tall ? 176 : 150, 76);
  const bigSize = tall ? 268 : 226;
  const footLine = foot - 22;
  const factsTop = foot - 92 - (tall ? 148 : 132);
  const bigLine = factsTop - 44;
  const nameLine = bigLine - bigSize * 0.72 - 92;
  const tagTop = nameLine - nameSize * 0.74 - 104;

  const hippodrome = card.course && HIPPODROMES.find((h) => h.id === card.course!.hippodrome);
  const outline = hippodrome ? new TrackGeometryEngine(courseFor(hippodrome, card.course!.surface), 0).getMinimapOutline(160) : null;
  /** The course as a line, fitted into a box. */
  const trace = (x: number, y: number, w: number, h: number) => {
    if (!outline) return;
    const xs = outline.map((p) => p.x);
    const zs = outline.map((p) => p.z);
    const [x0, z0] = [Math.min(...xs), Math.min(...zs)];
    const [dx, dz] = [Math.max(...xs) - x0, Math.max(...zs) - z0];
    const k = Math.min(w / dx, h / dz);
    g.beginPath();
    outline.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](x + w - dx * k + (p.x - x0) * k, y + (h - dz * k) / 2 + (p.z - z0) * k));
    g.closePath();
  };

  // The picture
  const sky = g.createLinearGradient(0, 0, W * 0.35, H);
  sky.addColorStop(0, colour.from);
  sky.addColorStop(0.55, colour.to);
  sky.addColorStop(1, colour.from);
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  if (hero) {
    const k = W / hero.naturalWidth;
    // A post is shorter: it loses sky and ground, never the rider
    g.drawImage(hero, 0, Math.max(H - hero.naturalHeight * k, tall ? 0 : -200), W, hero.naturalHeight * k);
  } else if (photo) {
    const high = tagTop + 150;
    const k = Math.max(W / photo.naturalWidth, high / photo.naturalHeight);
    g.drawImage(photo, (W - photo.naturalWidth * k) * 0.5, (high - photo.naturalHeight * k) * 0.5, photo.naturalWidth * k, photo.naturalHeight * k);
    // It melts into the poster instead of ending at an edge
    fade(high - 320, high + 2, [[0, 0], [1, 1]]);
    g.fillStyle = colour.from;
    g.fillRect(0, high, W, H - high);
  } else {
    g.save();
    g.lineJoin = 'round';
    trace(-60, top + 140, W + 20, tagTop - top - 120);
    for (const [size, alpha] of [[70, 0.07], [36, 0.1], [5, 0.7]]) {
      g.globalAlpha = alpha;
      g.lineWidth = size;
      g.strokeStyle = colour.line;
      g.stroke();
    }
    g.restore();
    if (portrait) {
      const size = Math.min(W * 0.86, tagTop - top + 60);
      const [cx, cy] = [W / 2, tagTop + 70 - size / 2];
      const glow = g.createRadialGradient(cx, cy, 0, cx, cy, size * 0.66);
      glow.addColorStop(0, 'rgba(255,255,255,.42)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = glow;
      g.fillRect(0, cy - size, W, size * 2);
      // The picture ends straight through the neck; let it fade out instead
      const bust = document.createElement('canvas');
      bust.width = bust.height = Math.round(size);
      const b = bust.getContext('2d')!;
      b.imageSmoothingQuality = 'high';
      b.drawImage(portrait, 0, 0, bust.width, bust.height);
      b.globalCompositeOperation = 'destination-out';
      for (const [x, y] of [[0.3, 0], [0, -0.3]]) {
        const out = b.createLinearGradient(0, y ? size : 0, x * size, y ? size * (1 + y) : 0);
        out.addColorStop(0, '#000');
        out.addColorStop(1, 'transparent');
        b.fillStyle = out;
        b.fillRect(0, 0, size, size);
      }
      g.drawImage(bust, cx - size / 2, cy - size / 2);
    }
  }
  // One light over picture and lettering: the colour of the poster rises from the foot and closes the corners
  g.globalCompositeOperation = 'soft-light';
  g.fillStyle = rgba(colour.to, 0.16);
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  fade(0, top + 300, [[0, 0.66], [0.4, 0.34], [1, 0]]);
  fade(tagTop - 260, H, [[0, 0], [0.24, 0.34], [0.42, 0.78], [0.6, 0.93], [1, 1]]);
  const corners = g.createRadialGradient(W / 2, H * 0.42, W * 0.45, W / 2, H * 0.42, H * 0.72);
  corners.addColorStop(0, 'rgba(0,0,0,0)');
  corners.addColorStop(1, 'rgba(0,0,0,.34)');
  g.fillStyle = corners;
  g.fillRect(0, 0, W, H);
  // A blade of light behind the name
  g.save();
  g.globalCompositeOperation = 'screen';
  g.translate(W * 0.8, nameLine);
  g.rotate(-0.16);
  const blade = g.createRadialGradient(0, 0, 0, 0, 0, W * 0.7);
  blade.addColorStop(0, rgba(colour.to, 0.55));
  blade.addColorStop(1, rgba(colour.to, 0));
  g.scale(1, 0.16);
  g.fillStyle = blade;
  g.fillRect(-W, -W, W * 2, W * 2);
  g.restore();

  const gold = (y0: number, y1: number) => {
    const f = g.createLinearGradient(0, y0, 0, y1);
    f.addColorStop(0, '#fff6d4');
    f.addColorStop(0.38, colour.accent);
    f.addColorStop(0.62, '#e0940f');
    f.addColorStop(1, '#ffe08a');
    return f;
  };
  const rule = (y: number) => {
    const f = g.createLinearGradient(M, 0, W - M, 0);
    f.addColorStop(0, rgba(colour.accent, 0.9));
    f.addColorStop(1, rgba(colour.accent, 0.12));
    g.fillStyle = f;
    g.fillRect(M, y, W - M * 2, 2);
  };

  // Head: whose game it is, and which race
  if (logo) g.drawImage(logo, M - 8, top - 18, 236, (236 * logo.naturalHeight) / logo.naturalWidth);
  const [race, ...where] = card.place.split(', ');
  // A word to a line, so that the rider's head stays free
  where.forEach((w, i) => write(CAPS(w), W - M, top + 30 + i * 36, `${i ? 600 : 800} 25px ${TEXT}`, i ? 'rgba(255,255,255,.86)' : '#fff', 'right', 300, 2));

  // What there is to boast about
  const ribbon = CAPS(card.ribbon);
  g.font = `italic 900 44px ${DISPLAY}`;
  g.letterSpacing = '2px';
  const wide = g.measureText(ribbon).width + 64;
  g.letterSpacing = '0px';
  g.fillStyle = gold(tagTop, tagTop + 62);
  g.beginPath();
  g.moveTo(M + 14, tagTop);
  g.lineTo(M + wide + 14, tagTop);
  g.lineTo(M + wide, tagTop + 62);
  g.lineTo(M, tagTop + 62);
  g.closePath();
  g.fill();
  write(ribbon, M + 38, tagTop + 46, `italic 900 44px ${DISPLAY}`, '#14213d', 'left', undefined, 2);
  g.shadowColor = 'rgba(0,0,0,.6)';
  g.shadowBlur = 16;
  write(CAPS(race), M + wide + 42, tagTop + 45, `italic 900 40px ${DISPLAY}`, '#fff', 'left', W - M * 2 - wide - 42, 1);

  g.shadowColor = 'rgba(0,0,0,.55)';
  g.shadowBlur = 26;
  g.shadowOffsetY = 6;
  write(name, M - 4, nameLine, `italic 900 ${nameSize}px ${DISPLAY}`, '#fff', 'left', W - M * 2);
  write(card.under, M, nameLine + 52, `600 32px ${TEXT}`, 'rgba(255,255,255,.9)', 'left', W - M * 2);
  const lap = card.course ? 214 : 0;
  write(card.big, M - 8, bigLine, `italic 900 ${fit(card.big, W - M * 2 - lap, bigSize, 120)}px ${DISPLAY}`, gold(bigLine - bigSize * 0.7, bigLine), 'left');
  g.shadowColor = 'transparent';
  g.shadowBlur = g.shadowOffsetY = 0;
  if (outline) {
    g.lineJoin = 'round';
    trace(W - M - 190, bigLine - bigSize * 0.7, 190, bigSize * 0.7);
    g.lineWidth = 12;
    g.strokeStyle = rgba(colour.line, 0.16);
    g.stroke();
    g.lineWidth = 3.5;
    g.strokeStyle = rgba(colour.line, 0.95);
    g.stroke();
  }

  rule(factsTop);
  const cell = (W - M * 2) / Math.max(1, card.facts.length);
  card.facts.forEach(([label, value], i) => {
    const x = M + i * cell;
    if (i) {
      g.fillStyle = 'rgba(255,255,255,.22)';
      g.fillRect(x, factsTop + 30, 2, tall ? 92 : 80);
    }
    write(value, x + (i ? 28 : 0), factsTop + 78, `italic 900 58px ${DISPLAY}`, '#fff', 'left', cell - 40);
    write(label, x + (i ? 28 : 0), factsTop + 116, `600 25px ${TEXT}`, 'rgba(255,255,255,.82)', 'left', cell - 40);
  });
  rule(foot - 92);

  // Foot: the challenge and where to take it up
  write(CAPS(card.dare), M, footLine, `italic 900 46px ${DISPLAY}`, colour.accent, 'left', W * 0.46, 1);
  write(card.code ? `Oda ${card.code}  ·  ${SITE}` : SITE, W - M, footLine - 4, `700 ${card.code ? 25 : 30}px ${TEXT}`, '#fff', 'right', W * 0.46);

  // A printer's border, open where the slash of the colour runs through it
  const edge = 30;
  g.strokeStyle = rgba(colour.accent, 0.5);
  g.lineWidth = 2;
  g.strokeRect(edge, edge, W - edge * 2, H - edge * 2);
  g.strokeStyle = colour.accent;
  g.lineWidth = 6;
  for (const [x, y, sx, sy] of [[edge, edge, 1, 1], [W - edge, edge, -1, 1], [edge, H - edge, 1, -1], [W - edge, H - edge, -1, -1]]) {
    g.beginPath();
    g.moveTo(x + sx * 58, y);
    g.lineTo(x, y);
    g.lineTo(x, y + sy * 58);
    g.stroke();
  }
  g.globalCompositeOperation = 'overlay';
  g.fillStyle = g.createPattern(grain(), 'repeat')!;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
}
