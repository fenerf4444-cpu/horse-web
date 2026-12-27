import { AnnouncerLanguage, Clip, packOfHorse, packOfNumber, WORDS } from './phrases';

/** Where one clip lies behind the index of its pack: first byte, length in bytes. */
type Index = Record<string, [number, number]>;

const HOME = 'spiker/';
/** Horses from the live programme change every day; tools/spiker speaks them on GitHub and leaves them on this branch. */
const DAILY = 'https://raw.githubusercontent.com/fenerf4444-cpu/horse-web/spiker-names/';

let kept: { lang: AnnouncerLanguage; packs: Map<string, Map<string, AudioBuffer> | null> } | null = null;

/** The recorded voice of the race caller: knows which clips there are and plays one at a time. */
export class Voice {
  private packs = new Map<string, Map<string, AudioBuffer> | null>();
  private playing: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private wanted = '';
  private loading: Promise<unknown> = Promise.resolve();

  constructor(private readonly output: () => { ctx: AudioContext; destination: AudioNode } | null) {}

  /** Fetches and decodes what a race in this language needs. Whatever fails to arrive is simply not said. */
  async load(lang: AnnouncerLanguage, runners: readonly { number: number; name: string }[]) {
    const id = `${lang}|${runners.map((r) => `${r.number}${r.name}`).join()}`;
    if (this.wanted === id) return void (await this.loading);
    const ctx = this.output()?.ctx;
    if (!ctx) return;
    this.wanted = id;
    // Old races' horses are forgotten, the words and numbers are used again and again
    if (kept?.lang !== lang) kept = { lang, packs: new Map() };
    const packs = (this.packs = kept.packs);
    const horses = runners.map((r) => packOfHorse(r.name));
    for (const p of packs.keys()) if (p.startsWith('h-') && !horses.includes(p)) packs.delete(p);
    const fetchPack = async (pack: string, ...homes: string[]) => {
      if (packs.has(pack)) return;
      for (const home of homes) {
        try {
          const res = await fetch(`${home}${lang}/${pack}.pak`);
          // A server for single-page apps answers with the page itself instead of "not found"
          if (!res.ok || res.headers.get('content-type')?.includes('text/html')) continue;
          packs.set(pack, await unpack(ctx, await res.arrayBuffer()));
          return;
        } catch {
          // The next home, or silence
        }
      }
      if (pack === WORDS) this.wanted = '';
      else packs.set(pack, null);
    };
    await (this.loading = Promise.all([
      fetchPack(WORDS, HOME),
      ...runners.map((r) => fetchPack(packOfNumber(r.number), HOME)),
      ...horses.map((h) => fetchPack(h, HOME, ...(lang === 'ku' ? [] : [DAILY]))),
    ]));
  }

  has({ pack, key }: Clip): boolean {
    return this.packs.get(pack)?.has(key) ?? false;
  }

  /** Starts a clip and returns how many seconds it lasts. */
  play({ pack, key }: Clip, rate: number): number {
    const buffer = this.packs.get(pack)?.get(key);
    const out = this.output();
    if (!buffer || !out) return 0;
    this.stop();
    const source = out.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = out.ctx.createGain();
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
    gain.gain.setTargetAtTime(0, now, 0.03);
    try {
      source.stop(now + 0.15);
    } catch {
      // It had ended by itself
    }
  }
}

/** A pack is the length of its index, the index and then the clips end to end. */
async function unpack(ctx: AudioContext, bytes: ArrayBuffer): Promise<Map<string, AudioBuffer>> {
  const length = new DataView(bytes).getUint32(0, true);
  const index = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, length))) as Index;
  const from = 4 + length;
  const clips = new Map<string, AudioBuffer>();
  await Promise.all(Object.entries(index).map(async ([key, [at, size]]) => clips.set(key, await ctx.decodeAudioData(bytes.slice(from + at, from + at + size)))));
  return clips;
}
