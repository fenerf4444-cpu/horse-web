import { MIRROR_LINE, ReplayHud } from './ReplayStage';

/** Lying down, as the race itself is watched: both rails, the field ahead and whoever comes alongside fit into the picture. */
export const CLIP_WIDTH = 1280;
export const CLIP_HEIGHT = 720;
const FPS = 30;
const END_CARD_SEC = 2.8;
/** The first nose stands on the line this long before the card comes. */
const MIRROR_SEC = 2.3;
/** The card waits a little for the caller to finish his sentence. */
const PATIENCE_SEC = 2.5;
const TITLE_SEC = 2.1;
/** Darkened sky behind the lettering. */
const SHADE = 190;
const SITE = 'playhorsefun.pages.dev';
const DISPLAY = '"Barlow Condensed", sans-serif';
const TEXT = '"Plus Jakarta Sans", sans-serif';

export interface ClipCaption {
  raceName: string;
  place: string;
  podium: { name: string; jockey: string; note: string; silk: string; isPlayer: boolean }[];
}

/** MP4 first: Instagram takes nothing else. Phones that cannot write it still get a WebM. */
const FORMATS = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

export function clipFormat(): string | null {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
  return FORMATS.find((f) => MediaRecorder.isTypeSupported(f)) ?? null;
}

/** The wordmark drawn once at the size it is needed; redrawing the SVG on every frame would cost too much. */
async function loadLogo(width: number): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = './brand/horsefun.webp';
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = width;
  cv.height = Math.round((width * img.naturalHeight) / img.naturalWidth);
  cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
  return cv;
}

/** Films the race picture with the game's name on it. The caller hands over every frame right after it is rendered. */
export class FinishClip {
  readonly done: Promise<Blob | null>;
  private readonly g: CanvasRenderingContext2D;
  private readonly recorder: MediaRecorder;
  private readonly parts: Blob[] = [];
  private readonly picture: MediaStream;
  private readonly shade: CanvasGradient;
  private ending = 0;
  private age = 0;
  private shot = -1;
  private sinceCut = 9;
  private late = 0;
  private cancelled = false;

  static async create(canvas: HTMLCanvasElement, caption: ClipCaption, sound: MediaStream | null): Promise<FinishClip> {
    const format = clipFormat();
    if (!format) throw new Error('This phone cannot record video');
    const [logo] = await Promise.all([loadLogo(480), document.fonts.load(`900 40px ${DISPLAY}`), document.fonts.load(`700 30px ${TEXT}`)]);
    return new FinishClip(canvas, caption, sound, logo, format);
  }

  private constructor(canvas: HTMLCanvasElement, private readonly caption: ClipCaption, sound: MediaStream | null, private readonly logo: HTMLCanvasElement, format: string) {
    canvas.width = CLIP_WIDTH;
    canvas.height = CLIP_HEIGHT;
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.shade = this.g.createLinearGradient(0, 0, 0, SHADE);
    this.shade.addColorStop(0, 'rgba(6,14,28,.55)');
    this.shade.addColorStop(1, 'rgba(6,14,28,0)');
    this.picture = canvas.captureStream(FPS);
    this.recorder = new MediaRecorder(new MediaStream([...this.picture.getVideoTracks(), ...(sound?.getAudioTracks() ?? [])]), {
      mimeType: format, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 192_000,
    });
    this.recorder.ondataavailable = (e) => e.data.size > 0 && this.parts.push(e.data);
    this.done = new Promise((resolve, reject) => {
      this.recorder.onstop = () => {
        this.picture.getTracks().forEach((t) => t.stop());
        document.removeEventListener('visibilitychange', this.onVisibility);
        resolve(this.cancelled || this.parts.length === 0 ? null : new Blob(this.parts, { type: format.split(';')[0] }));
      };
      this.recorder.onerror = () => reject(new Error('Recording failed'));
    });
    document.addEventListener('visibilitychange', this.onVisibility);
    this.recorder.start(1000);
  }

  /** The game stands still in the background, so the film does too. */
  private readonly onVisibility = () => {
    if (document.hidden && this.recorder.state === 'recording') this.recorder.pause();
    else if (!document.hidden && this.recorder.state === 'paused') this.recorder.resume();
  };

  cancel() {
    this.cancelled = true;
    if (this.recorder.state !== 'inactive') this.recorder.stop();
  }

  /** Returns how much of the film is done, 1 when it is finished. */
  frame(race: HTMLCanvasElement, mirrored: boolean, tape: ReplayHud, dt: number, speaking = false): number {
    if (this.recorder.state === 'inactive') return 1;
    const { g } = this;
    this.age += dt;
    this.sinceCut += dt;
    if (tape.shot !== this.shot) {
      if (this.shot >= 0) this.sinceCut = 0;
      this.shot = tape.shot;
    }
    const mirror = tape.mirror && tape.progress >= 1 && tape.remaining <= 4;
    // Every cut lands with a small push of the lens; the mirror goes slowly closer
    const push = 1 + 0.07 * Math.max(0, 1 - this.sinceCut / 0.22) ** 2 + (mirror ? 0.035 * Math.min(1, this.ending / MIRROR_SEC) : 0);
    g.save();
    g.setTransform(mirrored ? -push : push, 0, 0, push, (CLIP_WIDTH * (mirrored ? 1 + push : 1 - push)) / 2, (CLIP_HEIGHT * (1 - push)) / 2);
    g.drawImage(race, 0, 0, CLIP_WIDTH, CLIP_HEIGHT);
    g.restore();
    g.fillStyle = this.shade;
    g.fillRect(0, 0, CLIP_WIDTH, SHADE);
    if (tape.progress >= 1) {
      const hold = mirror ? MIRROR_SEC : 0;
      if (mirror && this.ending < hold) this.mirror(tape, CLIP_WIDTH * (0.5 + (MIRROR_LINE - 0.5) * push * (mirrored ? -1 : 1)));
      this.ending += dt;
      if (this.ending >= hold) this.endCard(Math.min(1, (this.ending - hold) / 0.45));
      if (this.ending >= hold + END_CARD_SEC) {
        if (speaking && (this.late += dt) < PATIENCE_SEC) return 0.99;
        this.recorder.stop();
        return 1;
      }
    } else {
      this.live(tape);
      if (this.age < TITLE_SEC) this.title(this.age);
    }
    return tape.progress * 0.85 + Math.min(1, this.ending / (MIRROR_SEC + END_CARD_SEC)) * 0.14;
  }

  private mark(width: number, x: number, y: number) {
    const h = (width * this.logo.height) / this.logo.width;
    this.g.drawImage(this.logo, x, y, width, h);
    return y + h;
  }

  private write(text: string, x: number, y: number, font: string, colour = '#fff', align: CanvasTextAlign = 'left', width?: number) {
    const { g } = this;
    g.font = font;
    g.textAlign = align;
    g.fillStyle = colour;
    g.fillText(text, x, y, width);
  }

  /** Small and along the top, so that the race itself has the picture. */
  private live(tape: ReplayHud) {
    const { g } = this;
    this.mark(176, 30, 22);
    this.write(tape.remaining > 0 ? `${tape.remaining} m` : 'FİNİŞ', CLIP_WIDTH - 34, 84, `italic 900 66px ${DISPLAY}`, '#ffc52e', 'right');
    const own = tape.order.findIndex((h) => h.isPlayer);
    const shown = own > 2 ? [0, 1, own] : [0, 1, 2];
    shown.forEach((i, col) => {
      const h = tape.order[i];
      if (!h) return;
      const x = 262 + col * 214;
      this.write(`${i + 1}`, x, 66, `italic 900 36px ${DISPLAY}`, h.isPlayer ? '#ffc52e' : '#fff', 'right');
      // A pale rim: dark silks would be lost against a dark sky
      g.fillStyle = 'rgba(255,255,255,.8)';
      g.fillRect(x + 8, 39, 14, 30);
      g.fillStyle = h.silk;
      g.fillRect(x + 10, 41, 10, 26);
      this.write(h.name, x + 30, 66, `900 33px ${DISPLAY}`, h.isPlayer ? '#ffc52e' : '#fff', 'left', 150);
    });
  }

  /** The name of the race over the first shot, gone again before the next one. */
  private title(age: number) {
    const { g, caption } = this;
    const a = Math.min(1, age / 0.3, (TITLE_SEC - age) / 0.4);
    g.globalAlpha = Math.max(0, a);
    const y = 600 + (1 - Math.min(1, age / 0.35)) * 22;
    g.fillStyle = 'rgba(6,14,28,.62)';
    g.fillRect(0, y - 66, 720, 124);
    g.fillStyle = '#ffc52e';
    g.fillRect(0, y - 66, 12, 124);
    this.write(caption.raceName, 42, y - 4, `italic 900 54px ${DISPLAY}`, '#fff', 'left', 650);
    this.write(caption.place, 42, y + 36, `600 24px ${TEXT}`, '#ffd97a', 'left', 650);
    g.globalAlpha = 1;
  }

  /** The picture of the line itself: a flash, the hairline on the first nose and who it belongs to. */
  private mirror(tape: ReplayHud, line: number) {
    const { g, caption } = this;
    const t = this.ending;
    const first = tape.order[0];
    const shown = Math.min(1, t / 0.25);
    this.mark(176, 30, 22);
    g.fillStyle = `rgba(255,48,48,${0.9 * shown})`;
    g.fillRect(line - 1.5, 104, 3, 470);
    g.globalAlpha = shown;
    g.fillStyle = '#d8231f';
    g.beginPath();
    g.roundRect(CLIP_WIDTH - 274, 26, 244, 58, 12);
    g.fill();
    this.write('FOTO FİNİŞ', CLIP_WIDTH - 152, 69, `italic 900 41px ${DISPLAY}`, '#fff', 'center');
    if (first) {
      const y = 592 + (1 - shown) * 20;
      const x = CLIP_WIDTH / 2 - 320;
      g.fillStyle = first.isPlayer ? '#ffc52e' : 'rgba(6,14,28,.82)';
      g.beginPath();
      g.roundRect(x, y, 640, 98, 20);
      g.fill();
      const ink = first.isPlayer ? '#14213d' : '#fff';
      g.fillStyle = first.silk;
      g.beginPath();
      g.roundRect(x + 26, y + 23, 16, 52, 6);
      g.fill();
      this.write(first.name, x + 62, y + 67, `italic 900 54px ${DISPLAY}`, ink, 'left', 340);
      this.write(caption.podium[0]?.note ?? '', x + 612, y + 64, `800 40px ${DISPLAY}`, ink, 'right', 200);
    }
    g.globalAlpha = 1;
    // The shutter
    if (t < 0.32) {
      g.fillStyle = `rgba(255,255,255,${0.95 * (1 - t / 0.32)})`;
      g.fillRect(0, 0, CLIP_WIDTH, CLIP_HEIGHT);
    }
  }

  /** The name of the game and of the race on the left, who won it on the right. */
  private endCard(shown: number) {
    const { g, caption } = this;
    g.globalAlpha = shown;
    g.fillStyle = 'rgba(8,20,40,.78)';
    g.fillRect(0, 0, CLIP_WIDTH, CLIP_HEIGHT);
    const middle = 320;
    const under = this.mark(430, middle - 215, 84 + (1 - shown) * 24);
    this.write(caption.raceName, middle, under + 62, `italic 900 42px ${DISPLAY}`, '#fff', 'center', 540);
    this.write(caption.place, middle, under + 102, `600 23px ${TEXT}`, '#c9dcf5', 'center', 540);
    this.write(SITE, middle, under + 166, `800 31px ${TEXT}`, '#ffc52e', 'center', 540);
    caption.podium.forEach((p, i) => {
      const x = 640;
      const y = 176 + i * 126;
      g.fillStyle = p.isPlayer ? '#ffc52e' : 'rgba(255,255,255,.13)';
      g.beginPath();
      g.roundRect(x, y, 590, 108, 22);
      g.fill();
      const ink = p.isPlayer ? '#14213d' : '#fff';
      this.write(`${i + 1}`, x + 54, y + 76, `italic 900 66px ${DISPLAY}`, ink, 'center');
      g.fillStyle = p.silk;
      g.beginPath();
      g.roundRect(x + 96, y + 27, 16, 54, 6);
      g.fill();
      this.write(p.name, x + 134, y + 54, `900 46px ${DISPLAY}`, ink, 'left', 250);
      this.write(p.jockey, x + 134, y + 87, `600 24px ${TEXT}`, ink, 'left', 250);
      this.write(p.note, x + 564, y + 66, `800 32px ${DISPLAY}`, ink, 'right', 170);
    });
    g.globalAlpha = 1;
  }
}
