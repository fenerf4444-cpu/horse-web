import { AnnouncerLanguage, Clip, packOfHorse, packOfNumber, WORDS } from './phrases';

/** Where one clip lies behind the index of its pack: first byte, length in bytes. */
type Index = Record<string, [number, number]>;

const HOME = 'spiker/';
/** Horses from the live programme change every day; tools/spiker speaks them on GitHub and leaves them on this branch. */
const DAILY = 'https://raw.githubusercontent.com/fenerf4444-cpu/horse-web/spiker-names/';

/** The recordings stay compressed until they are spoken: opened all at once they would fill the memory of a phone. */
type Pack = Map<string, ArrayBuffer>;
/** The mp3s run at a constant 40 kbit/s, so their size tells how long they last. */
const BYTES_PER_SECOND = 5000;

let kept: { lang: AnnouncerLanguage; packs: Map<string, Pack | null> } | null = null;

/** The recorded voice of the race caller: knows which clips there are and plays one at a time. */
export class Voice {
  private packs = new Map<string, Pack | null>();
  private playing: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  /** Counts up with every clip and every silence, so a late one is not spoken any more. */
  private turn = 0;
  private wanted = '';
  private loading: Promise<unknown> = Promise.resolve();

  constructor(private readonly output: () => { ctx: AudioContext; destination: AudioNode } | null) {}

  /** Fetches what a race in this language needs. Whatever fails to arrive is simply not said. */
  async load(lang: AnnouncerLanguage, runners: readonly { number: number; name: string }[]) {
    const id = `${lang}|${runners.map((r) => `${r.number}${r.name}`).join()}`;
    if (this.wanted === id) return void (await this.loading);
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
          packs.set(pack, unpack(await res.arrayBuffer()));
          return;
        } catch {
          // The next home, or silence
        }
      }
      // Tried again, but not with every frame
      if (pack === WORDS) window.setTimeout(() => (this.wanted = ''), 5000);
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
    const bytes = this.packs.get(pack)?.get(key);
    const out = this.output();
    if (!bytes || !out) return 0;
    this.stop();
    const turn = this.turn;
    void out.ctx.decodeAudioData(bytes.slice(0)).then(
      (buffer) => {
        // Cut short before he had opened his mouth
        if (turn !== this.turn) return;
        const source = out.ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = rate;
        const gain = out.ctx.createGain();
        source.connect(gain).connect(out.destination);
        source.onended = () => gain.disconnect();
        source.start();
        this.playing = { source, gain };
      },
      () => {}
    );
    return bytes.byteLength / BYTES_PER_SECOND / rate;
  }

  stop() {
    this.turn += 1;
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
function unpack(bytes: ArrayBuffer): Pack {
  const length = new DataView(bytes).getUint32(0, true);
  const index = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, length))) as Index;
  const from = 4 + length;
  return new Map(Object.entries(index).map(([key, [at, size]]) => [key, bytes.slice(from + at, from + at + size)]));
}
