import { ReplayHud } from './ReplayStage';

/** Upright, the shape Reels, Stories and Shorts want. */
export const CLIP_WIDTH = 720;
export const CLIP_HEIGHT = 1280;
const FPS = 30;
const END_CARD_SEC = 3;
/** Darkened sky behind the lettering. */
const SHADE = 440;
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
  private cancelled = false;

  static async create(canvas: HTMLCanvasElement, caption: ClipCaption, sound: MediaStream | null): Promise<FinishClip> {
    const format = clipFormat();
    if (!format) throw new Error('This phone cannot record video');
    const [logo] = await Promise.all([loadLogo(560), document.fonts.load(`900 40px ${DISPLAY}`), document.fonts.load(`700 30px ${TEXT}`)]);
    return new FinishClip(canvas, caption, sound, logo, format);
  }

  private constructor(canvas: HTMLCanvasElement, private readonly caption: ClipCaption, sound: MediaStream | null, private readonly logo: HTMLCanvasElement, format: string) {
    canvas.width = CLIP_WIDTH;
    canvas.height = CLIP_HEIGHT;
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.shade = this.g.createLinearGradient(0, 0, 0, SHADE);
    this.shade.addColorStop(0, 'rgba(6,14,28,.72)');
    this.shade.addColorStop(1, 'rgba(6,14,28,0)');
    this.picture = canvas.captureStream(FPS);
    this.recorder = new MediaRecorder(new MediaStream([...this.picture.getVideoTracks(), ...(sound?.getAudioTracks() ?? [])]), {
      mimeType: format, videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 128_000,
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
  frame(race: HTMLCanvasElement, mirrored: boolean, tape: ReplayHud, dt: number): number {
    if (this.recorder.state === 'inactive') return 1;
    const { g } = this;
    g.save();
    if (mirrored) g.setTransform(-1, 0, 0, 1, CLIP_WIDTH, 0);
    g.drawImage(race, 0, 0, CLIP_WIDTH, CLIP_HEIGHT);
    g.restore();
    g.fillStyle = this.shade;
    g.fillRect(0, 0, CLIP_WIDTH, SHADE);
    if (tape.progress >= 1) {
      this.ending += dt;
      this.endCard(Math.min(1, this.ending / 0.45));
      if (this.ending >= END_CARD_SEC) {
        this.recorder.stop();
        return 1;
      }
    } else this.live(tape);
    return tape.progress * 0.9 + Math.min(1, this.ending / END_CARD_SEC) * 0.1;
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

  /** Everything sits at the top: the lower part of a reel lies under the app's own caption and buttons. */
  private live(tape: ReplayHud) {
    const { g } = this;
    this.mark(236, 24, 84);
    this.write(tape.remaining > 0 ? `${tape.remaining} m` : 'FİNİŞ', CLIP_WIDTH - 36, 154, `italic 900 88px ${DISPLAY}`, '#ffc52e', 'right');
    if (tape.remaining > 0) this.write('finişe', CLIP_WIDTH - 40, 192, `700 28px ${TEXT}`, '#fff', 'right');
    const own = tape.order.findIndex((h) => h.isPlayer);
    const shown = own > 2 ? [0, 1, own] : [0, 1, 2];
    shown.forEach((i, row) => {
      const h = tape.order[i];
      if (!h) return;
      const y = 280 + row * 44;
      this.write(`${i + 1}`, 60, y, `italic 900 38px ${DISPLAY}`, h.isPlayer ? '#ffc52e' : '#fff', 'right');
      g.fillStyle = h.silk;
      g.fillRect(72, y - 26, 12, 28);
      this.write(h.name, 96, y, `900 37px ${DISPLAY}`, h.isPlayer ? '#ffc52e' : '#fff', 'left', 300);
    });
  }

  private endCard(shown: number) {
    const { g, caption } = this;
    g.globalAlpha = shown;
    g.fillStyle = 'rgba(8,20,40,.78)';
    g.fillRect(0, 0, CLIP_WIDTH, CLIP_HEIGHT);
    this.mark(520, 100, 150 + (1 - shown) * 30);
    this.write(caption.raceName, CLIP_WIDTH / 2, 610, `italic 900 46px ${DISPLAY}`, '#fff', 'center', CLIP_WIDTH - 80);
    this.write(caption.place, CLIP_WIDTH / 2, 654, `600 26px ${TEXT}`, '#c9dcf5', 'center', CLIP_WIDTH - 80);
    caption.podium.forEach((p, i) => {
      const y = 700 + i * 118;
      g.fillStyle = p.isPlayer ? '#ffc52e' : 'rgba(255,255,255,.13)';
      g.beginPath();
      g.roundRect(48, y, CLIP_WIDTH - 96, 102, 22);
      g.fill();
      const ink = p.isPlayer ? '#14213d' : '#fff';
      this.write(`${i + 1}`, 104, y + 71, `italic 900 66px ${DISPLAY}`, ink, 'center');
      g.fillStyle = p.silk;
      g.beginPath();
      g.roundRect(146, y + 24, 16, 54, 6);
      g.fill();
      this.write(p.name, 184, y + 50, `900 46px ${DISPLAY}`, ink, 'left', 270);
      this.write(p.jockey, 184, y + 83, `600 25px ${TEXT}`, ink, 'left', 270);
      this.write(p.note, CLIP_WIDTH - 76, y + 62, `800 32px ${DISPLAY}`, ink, 'right', 190);
    });
    this.write(SITE, CLIP_WIDTH / 2, 1118, `800 34px ${TEXT}`, '#ffc52e', 'center');
    g.globalAlpha = 1;
  }
}
