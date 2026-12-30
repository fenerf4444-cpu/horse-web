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
  dusk: { label: 'Gün batımı', from: '#2a0f45', to: '#e2542f', line: '#ffb45e', accent: '#ffd25a' },
  night: { label: 'Gece', from: '#050d20', to: '#1a4a9a', line: '#5fa8ff', accent: '#ffc52e' },
  turf: { label: 'Çim', from: '#04271c', to: '#1b8a52', line: '#8df0b4', accent: '#ffe066' },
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
  /** The picture from the finish; takes the place of the portrait. */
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

export async function drawCard(canvas: HTMLCanvasElement, card: CardContent, shape: Shape, theme: Theme): Promise<void> {
  const [logo, portrait, photo] = await Promise.all([
    picture('./brand/horsefun.webp'), picture(card.portrait), picture(card.photo),
    document.fonts.load(`italic 900 40px ${DISPLAY}`), document.fonts.load(`900 40px ${DISPLAY}`), document.fonts.load(`700 30px ${TEXT}`),
  ]);
  const { width: W, height: H } = SHAPES[shape];
  const colour = THEMES[theme];
  const tall = shape === 'story';
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, W * 0.35, H);
  sky.addColorStop(0, colour.from);
  sky.addColorStop(1, colour.to);
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);

  const write = (text: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = 'left', width?: number) => {
    g.font = font;
    g.fillStyle = fill;
    g.textAlign = align;
    g.fillText(text, x, y, width);
  };
  const M = 72;
  // The apps lay their own bars over the top and the foot of a story
  const top = tall ? 210 : 56;
  const foot = tall ? H - 300 : H - 56;

  const hippodrome = card.course && HIPPODROMES.find((h) => h.id === card.course!.hippodrome);
  if (hippodrome) {
    const points = new TrackGeometryEngine(courseFor(hippodrome, card.course!.surface), 0).getMinimapOutline(160);
    const xs = points.map((p) => p.x);
    const zs = points.map((p) => p.z);
    const [x0, z0] = [Math.min(...xs), Math.min(...zs)];
    const k = Math.min((W * 1.15) / (Math.max(...xs) - x0), (H * 0.6) / (Math.max(...zs) - z0));
    g.save();
    g.translate(W / 2, tall ? 700 : 500);
    g.rotate(-0.22);
    g.translate((-(Math.max(...xs) - x0) * k) / 2, (-(Math.max(...zs) - z0) * k) / 2);
    g.beginPath();
    points.forEach((p, i) => (i ? g.lineTo((p.x - x0) * k, (p.z - z0) * k) : g.moveTo((p.x - x0) * k, (p.z - z0) * k)));
    g.closePath();
    g.lineJoin = 'round';
    for (const [size, alpha] of [[92, 0.1], [54, 0.14], [7, 0.75]]) {
      g.globalAlpha = alpha;
      g.lineWidth = size;
      g.strokeStyle = colour.line;
      g.stroke();
    }
    g.restore();
  }

  if (logo) g.drawImage(logo, M - 6, top, 300, (300 * logo.naturalHeight) / logo.naturalWidth);
  g.font = `italic 900 52px ${DISPLAY}`;
  const ribbon = card.ribbon.toLocaleUpperCase('tr-TR');
  const wide = Math.min(560, g.measureText(ribbon).width) + 56;
  g.fillStyle = colour.accent;
  g.beginPath();
  g.moveTo(W - wide - 26, top + 40);
  g.lineTo(W, top + 40);
  g.lineTo(W, top + 124);
  g.lineTo(W - wide - 52, top + 124);
  g.closePath();
  g.fill();
  write(ribbon, W - 28, top + 100, `italic 900 52px ${DISPLAY}`, '#14213d', 'right', 560);

  // Picture, name, time: laid out from the foot upwards
  const factsTop = foot - 300;
  const bigLine = factsTop - 50;
  const nameLine = bigLine - 330;
  const heroTop = top + 210;
  const heroHeight = nameLine - 118 - heroTop;
  if (photo) {
    g.save();
    g.beginPath();
    g.moveTo(0, heroTop + 44);
    g.lineTo(W, heroTop);
    g.lineTo(W, heroTop + heroHeight - 44);
    g.lineTo(0, heroTop + heroHeight);
    g.closePath();
    g.clip();
    const k = Math.max(W / photo.naturalWidth, heroHeight / photo.naturalHeight);
    g.drawImage(photo, (W - photo.naturalWidth * k) / 2, heroTop + (heroHeight - photo.naturalHeight * k) * 0.55, photo.naturalWidth * k, photo.naturalHeight * k);
    g.restore();
    g.strokeStyle = colour.accent;
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(0, heroTop + heroHeight);
    g.lineTo(W, heroTop + heroHeight - 44);
    g.stroke();
  } else if (portrait) {
    const size = Math.min(620, heroHeight + 110);
    const glow = g.createRadialGradient(W - size * 0.52, heroTop + size * 0.5, 0, W - size * 0.52, heroTop + size * 0.5, size * 0.62);
    glow.addColorStop(0, 'rgba(255,255,255,.4)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, heroTop - 200, W, size + 400);
    g.imageSmoothingQuality = 'high';
    // The picture ends straight through the neck; let it fade out instead
    const bust = document.createElement('canvas');
    bust.width = bust.height = Math.round(size);
    const b = bust.getContext('2d')!;
    b.imageSmoothingQuality = 'high';
    b.drawImage(portrait, 0, 0, bust.width, bust.height);
    b.globalCompositeOperation = 'destination-out';
    for (const [x, y] of [[0.3, 0], [0, -0.3]]) {
      const fade = b.createLinearGradient(0, y ? size : 0, x * size, y ? size * (1 + y) : 0);
      fade.addColorStop(0, '#000');
      fade.addColorStop(1, 'transparent');
      b.fillStyle = fade;
      b.fillRect(0, 0, size, size);
    }
    g.drawImage(bust, W - size - 20, nameLine - 60 - size);
  }

  write(card.who, M, nameLine, `italic 900 118px ${DISPLAY}`, '#fff', 'left', W - M * 2);
  write(card.under, M, nameLine + 62, `700 36px ${TEXT}`, 'rgba(255,255,255,.88)', 'left', W - M * 2);
  g.font = `italic 900 300px ${DISPLAY}`;
  write(card.big, M - 8, bigLine, `italic 900 300px ${DISPLAY}`, colour.accent, 'left', W - M * 2 + 16);

  write(card.place, M, factsTop + 14, `700 38px ${TEXT}`, '#fff', 'left', W - M * 2);
  const cell = (W - M * 2 - 20 * (card.facts.length - 1)) / Math.max(1, card.facts.length);
  card.facts.forEach(([label, value], i) => {
    const x = M + i * (cell + 20);
    g.fillStyle = 'rgba(4,12,28,.42)';
    g.beginPath();
    g.roundRect(x, factsTop + 40, cell, 128, 24);
    g.fill();
    write(value, x + 24, factsTop + 105, `italic 900 58px ${DISPLAY}`, '#fff', 'left', cell - 48);
    write(label, x + 24, factsTop + 146, `600 27px ${TEXT}`, 'rgba(255,255,255,.85)', 'left', cell - 48);
  });

  g.fillStyle = '#fff';
  g.beginPath();
  g.roundRect(M, foot - 104, W - M * 2, 104, 28);
  g.fill();
  g.font = `800 34px ${TEXT}`;
  const where = card.code ? `Oda ${card.code}` : SITE;
  const room = g.measureText(where).width;
  write(where, W - M - 30, foot - 40, `800 34px ${TEXT}`, '#0b4aa0', 'right');
  write(card.dare, M + 30, foot - 34, `italic 900 54px ${DISPLAY}`, '#14213d', 'left', W - M * 2 - room - 90);
  if (card.code) write(SITE, W / 2, foot + (tall ? 58 : 38), `700 ${tall ? 32 : 26}px ${TEXT}`, 'rgba(255,255,255,.9)', 'center');
}
