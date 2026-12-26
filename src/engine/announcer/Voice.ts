import { AnnouncerLanguage, clipOfName, Tone } from './phrases';

/** Where one clip lies in its pack: first byte, length in bytes, length in seconds. */
type Index = Record<string, [number, number, number]>;

const PACKS = 'spiker/';
/** Names from the live programme change every day; tools/spiker speaks them on GitHub and leaves them on this branch. */
const DAILY_NAMES = 'https://raw.githubusercontent.com/fenerf4444-cpu/horse-web/spiker-names/';
const LOUDNESS = 0.72;

/** Kurdish and Turkish are one and the same speaker, so they share the names. */
const namesOf = (lang: AnnouncerLanguage) => (lang === 'en' ? 'en' : 'tr');
/** File name of a daily clip; tools/spiker/daily.ts builds the same one. */
export const fileOfName = (clip: string) => `${clip.slice(1).replace(/[^a-z0-9.]/g, (c) => `-${c.codePointAt(0)!.toString(16)}`)}.mp3`;

let kept: { lang: AnnouncerLanguage; clips: Map<string, AudioBuffer> } | null = null;

/** The recorded voice of the race caller: knows which clips there are and plays one at a time. */
export class Voice {
  private clips = new Map<string, AudioBuffer>();
  private playing: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private wanted = '';
  private readonly missing = new Set<string>();

  constructor(private readonly output: () => { ctx: AudioContext; destination: AudioNode } | null) {}

  /** Fetches and decodes what a race in this language needs. Whatever fails to arrive is simply not said. */
  async load(lang: AnnouncerLanguage, names: readonly string[]) {
    const id = `${lang}|${names.join()}`;
    if (this.wanted === id) return;
    this.wanted = id;
    if (kept?.lang !== lang) kept = { lang, clips: new Map() };
    const clips = (this.clips = kept.clips);
    const ctx = this.output()?.ctx;
    if (!ctx) {
      this.wanted = '';
      return;
    }
    const nameClips = new Set(names.flatMap((n) => (['calm', 'hot'] as Tone[]).map((t) => clipOfName(n, t))));
    await Promise.all([
      this.unpack(ctx, clips, lang, () => true),
      this.unpack(ctx, clips, `${namesOf(lang)}-names`, (key) => nameClips.has(key)),
    ]);
    await Promise.all(
      [...nameClips].filter((key) => !clips.has(key) && !this.missing.has(`${lang}${key}`)).map(async (key) => {
        try {
          const res = await fetch(`${DAILY_NAMES}${namesOf(lang)}/${fileOfName(key)}`);
          if (!res.ok) throw new Error(String(res.status));
          clips.set(key, await ctx.decodeAudioData(await res.arrayBuffer()));
        } catch {
          this.missing.add(`${lang}${key}`);
        }
      })
    );
  }

  private async unpack(ctx: AudioContext, clips: Map<string, AudioBuffer>, pack: string, wanted: (key: string) => boolean) {
    try {
      const index = (await (await fetch(`${PACKS}${pack}.json`)).json()) as Index;
      const todo = Object.entries(index).filter(([key]) => wanted(key) && !clips.has(key));
      if (todo.length === 0) return;
      const bytes = await (await fetch(`${PACKS}${pack}.bin`)).arrayBuffer();
      for (const [key, [at, length]] of todo) clips.set(key, await ctx.decodeAudioData(bytes.slice(at, at + length)));
    } catch {
      // No voice then; the race goes on without one
      this.wanted = '';
    }
  }

  has(clip: string): boolean {
    return this.clips.has(clip);
  }

  /** Starts a clip and returns how many seconds it lasts. */
  play(clip: string, rate: number): number {
    const buffer = this.clips.get(clip);
    const out = this.output();
    if (!buffer || !out) return 0;
    this.stop();
    const source = out.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = out.ctx.createGain();
    gain.gain.value = LOUDNESS;
    source.connect(gain).connect(out.destination);
    source.onended = () => gain.disconnect();
    source.start();
    this.playing = { source, gain };
    return buffer.duration / rate;
  }

  stop() {
    if (!this.playing) return;
    const { source, gain } = this.playing;
    this.playing = null;
    const now = source.context.currentTime;
    gain.gain.setTargetAtTime(0, now, 0.02);
    try {
      source.stop(now + 0.1);
    } catch {
      // It had ended by itself
    }
  }
}
