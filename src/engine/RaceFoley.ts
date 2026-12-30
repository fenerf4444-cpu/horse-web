import blowUrl from '../assets/audio/breath_blow.mp3?url';
import inUrl from '../assets/audio/breath_in.mp3?url';
import outUrl from '../assets/audio/breath_out.mp3?url';
import cicadasUrl from '../assets/audio/town_cicadas.mp3?url';
import cricketsUrl from '../assets/audio/town_crickets.mp3?url';
import crowsUrl from '../assets/audio/town_crows.mp3?url';
import dovesUrl from '../assets/audio/town_doves.mp3?url';
import gardenUrl from '../assets/audio/town_garden.mp3?url';
import gullsUrl from '../assets/audio/town_gulls.mp3?url';
import steppeUrl from '../assets/audio/town_steppe.mp3?url';
import type { WeatherType } from '../types/game';
import { isRaining } from '../data/weather';
import { loadAudio, loopOf } from './RaceSamples';

/**
 * What is heard close by: the breath of the horses, cut from recordings of real ones by tools/audio/breath.py, rain on the
 * helmet and sand on the goggles, both built from noise, and the air of the town the course lies in.
 */

/** Layout written by tools/audio/breath.py. */
const LEAD_SEC = 0.02;
const SLOT_SEC = 0.6;
const BREATHS = { out: { url: outUrl, takes: 5 }, in: { url: inUrl, takes: 5 }, blow: { url: blowUrl, takes: 4 } };
type BreathName = keyof typeof BREATHS;

const AIR = { gulls: gullsUrl, cicadas: cicadasUrl, doves: dovesUrl, garden: gardenUrl, crows: crowsUrl, steppe: steppeUrl, crickets: cricketsUrl };
type AirName = keyof typeof AIR;
const TOWN_AIR: Record<string, AirName[]> = {
  veliefendi: ['gulls'], sirinyer: ['cicadas', 'gulls'], yesiloba: ['cicadas'], osmangazi: ['garden'], antalya: ['cicadas', 'garden'], ankara: ['crows', 'steppe'],
  elazig: ['steppe', 'crows'], kartepe: ['crows', 'garden'], sanliurfa: ['doves'], diyarbakir: ['doves', 'steppe'], kapadokya: ['steppe', 'doves'],
  trabzon: ['gulls', 'garden'], erzurum: ['steppe'], van: ['gulls', 'steppe'], edirne: ['garden', 'crows'], bodrum: ['cicadas', 'gulls'],
};
const AIR_LEVEL: Record<AirName, number> = { gulls: 0.2, cicadas: 0.09, doves: 0.22, garden: 0.2, crows: 0.13, steppe: 0.16, crickets: 0.1 };

/** What tells one horse from another with the eyes shut. */
export interface HorseVoice {
  /** A big chest breathes lower, and lands heavier. */
  pitch: number;
  /** Strides from one hard blow to the next. */
  every: number;
  /** 0..1: how much its throat rattles. */
  rasp: number;
}

/** The same horse sounds a little different from one race to the next, and nothing like the one beside it. */
export function voiceOf(horseId: string, race: number): HorseVoice {
  let h = race | 0;
  for (const c of horseId) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const draw = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5) >>> 0) / 4294967296;
  draw();
  return { pitch: 0.86 + draw() * 0.26, every: 2 + Math.floor(draw() * 3), rasp: draw() };
}

type Rand = () => number;
const seeded = (seed: number): Rand => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Two-pole resonance over a signal, in place on a copy. */
function band(x: Float32Array, rate: number, hz: number, q: number): Float32Array {
  const w = (2 * Math.PI * hz) / rate;
  const a = Math.sin(w) / (2 * q);
  const [b0, a0, a1, a2] = [a, 1 + a, -2 * Math.cos(w), 1 - a];
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * (x[i] - x2) - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = y[i] = v;
  }
  return y;
}

function level(x: Float32Array, peak: number): Float32Array {
  let top = 1e-6;
  for (const v of x) top = Math.max(top, Math.abs(v));
  return x.map((v) => (v / top) * peak);
}

/** Four seconds of rain that joins up with itself. `hard` is what it sounds like under a helmet. */
export function rainLoop(rate: number, hard: boolean): Float32Array {
  const rnd = seeded(hard ? 77 : 31);
  const n = rate * 4;
  const noise = new Float32Array(n).map(() => rnd() * 2 - 1);
  const hiss = band(noise, rate, hard ? 1500 : 3300, 0.45);
  const y = hiss.map((v) => v * (hard ? 0.1 : 0.35));
  for (let k = 0; k < (hard ? 420 : 900); k++) {
    const at = Math.floor(rnd() * n);
    const f = hard ? 620 + rnd() ** 2 * 1700 : 1800 + rnd() * 3600;
    const size = (hard ? 0.34 : 0.13) * (0.2 + rnd() ** 3);
    const tail = Math.floor(rate * (hard ? 0.02 : 0.007));
    for (let i = 0; i < tail; i++) y[(at + i) % n] += size * Math.sin((2 * Math.PI * f * i) / rate) * Math.exp((-6 * i) / tail);
  }
  // The filter starts from silence: fold the end over the beginning
  const fold = Math.floor(rate * 0.05);
  for (let i = 0; i < fold; i++) y[i] = y[i] * (i / fold) + y[n - fold + i] * (1 - i / fold);
  return level(y, 0.8);
}

/** A handful of sand, or one lump of mud, on plastic. */
export function gritTake(rate: number, mud: boolean, seed: number): Float32Array {
  const rnd = seeded(seed * 104729 + 5);
  const n = Math.floor(rate * (mud ? 0.12 : 0.16));
  const y = new Float32Array(n);
  const grains = mud ? 3 : 11 + Math.floor(rnd() * 8);
  for (let k = 0; k < grains; k++) {
    const at = Math.floor(rnd() ** 1.6 * n * 0.7);
    const f = mud ? 240 + rnd() * 260 : 2300 + rnd() * 3800;
    const len = Math.floor(rate * (mud ? 0.045 : 0.004 + rnd() * 0.004));
    const size = mud ? 1 : 0.25 + rnd() ** 2;
    for (let i = 0; i < len && at + i < n; i++) y[at + i] += size * Math.exp((-6 * i) / len) * (Math.sin((2 * Math.PI * f * i) / rate) * 0.7 + (rnd() * 2 - 1) * 0.5);
  }
  return level(y, 0.8);
}

const TAKES = 4;

export class RaceFoley {
  private readonly breaths = new Map<BreathName, { buffer: AudioBuffer; shift: number }>();
  /** Strides since each horse last blew out hard. */
  private readonly strides = new Map<string, number>();
  private readonly lastTake = new Map<BreathName, number>();
  private air: { gain: GainNode; source: AudioBufferSourceNode | null; level: number; next: number }[] = [];
  private readonly sand: AudioBuffer[] = [];
  private readonly mud: AudioBuffer[] = [];
  private readonly rainAir: GainNode;
  private readonly rainHelmet: GainNode;
  private readonly noise: AudioBuffer;

  constructor(private readonly ctx: AudioContext, private readonly bus: AudioNode) {
    const rate = ctx.sampleRate;
    const make = (x: Float32Array) => {
      const b = ctx.createBuffer(1, x.length, rate);
      b.getChannelData(0).set(x);
      return b;
    };
    for (let i = 0; i < TAKES; i++) {
      this.sand.push(make(gritTake(rate, false, i + 1)));
      this.mud.push(make(gritTake(rate, true, i + 5)));
    }
    for (const name of Object.keys(BREATHS) as BreathName[]) {
      void loadAudio(ctx, BREATHS[name].url).then((buffer) => {
        if (!buffer) return;
        // Some decoders keep the encoder's silence in front
        const d = buffer.getChannelData(0);
        const first = d.findIndex((v) => Math.abs(v) > 0.02);
        this.breaths.set(name, { buffer, shift: Math.max(0, first / buffer.sampleRate - LEAD_SEC - 0.004) });
      });
    }
    const loop = (x: Float32Array) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      const src = ctx.createBufferSource();
      src.buffer = make(x);
      src.loop = true;
      src.connect(g).connect(bus);
      src.start();
      return g;
    };
    this.noise = make(rainLoop(rate, false));
    this.rainAir = loop(rainLoop(rate, false));
    this.rainHelmet = loop(rainLoop(rate, true));
  }

  private play(b: AudioBuffer, gain: number, pan: number, rate: number, delay = 0, cut = 0, from = 0, length = b.duration) {
    if (this.ctx.state !== 'running' || gain < 0.002) return;
    const at = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    let tail: AudioNode = src.connect(g);
    if (cut) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cut;
      tail = tail.connect(f);
    }
    if (typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      tail = tail.connect(p);
    }
    tail.connect(this.bus);
    src.onended = () => tail.disconnect();
    src.start(at, from, length);
  }

  private take(name: BreathName, gain: number, pan: number, rate: number, delay: number, cut: number) {
    const b = this.breaths.get(name);
    if (!b) return;
    const { takes } = BREATHS[name];
    let n = Math.floor(Math.random() * takes);
    if (n === this.lastTake.get(name)) n = (n + 1) % takes;
    this.lastTake.set(name, n);
    this.play(b.buffer, gain, pan, rate * (0.97 + Math.random() * 0.06), delay, cut, LEAD_SEC + b.shift + n * SLOT_SEC, SLOT_SEC - 0.05);
  }

  /**
   * One stride, one breath, as at a real gallop: out as the forehand lands, in again before the next landing. Every few strides
   * the horse blows out hard, and that is what carries over the hooves. `effort` and `spent` 0..1.
   */
  breathe(o: { id: string; voice: HorseVoice; effort: number; spent: number; gain: number; pan?: number; strideSec?: number; metres?: number }) {
    const { voice, effort, spent } = o;
    const pan = o.pan ?? 0;
    const cut = o.metres && o.metres > 2 ? Math.max(900, 5200 - o.metres * 700) : 0;
    const loud = o.gain * (0.42 + 0.58 * effort);
    // Hard work opens the throat: lower, and rougher as the tank empties
    const pitch = voice.pitch * (1.1 - 0.1 * effort - 0.05 * spent);
    const since = (this.strides.get(o.id) ?? Math.floor(Math.random() * 3)) + 1;
    const due = since >= voice.every - (spent > 0.55 ? 1 : 0) + (effort < 0.35 ? 1 : 0);
    this.strides.set(o.id, due ? 0 : since);
    if (due) {
      this.take(Math.random() < 0.35 + 0.4 * voice.rasp ? 'blow' : 'out', loud * 1.5, pan, pitch, 0, cut);
      if (voice.rasp > 0.4 || spent > 0.5) this.take('out', loud * (0.35 + 0.5 * spent), pan, pitch * 0.84, 0.012, cut || 2600);
    } else this.take('out', loud * (0.5 + 0.35 * spent), pan, pitch * 1.06, 0, cut);
    this.take('in', loud * (0.3 + 0.35 * spent), pan, pitch * 1.1, (o.strideSec ?? 0.42) * 0.56, cut);
  }

  /** The air over the course: what lives there, and by night the crickets. Nothing sings in the rain. */
  town(id: string, weather: WeatherType, bus: AudioNode) {
    for (const a of this.air) {
      a.source?.stop();
      a.gain.disconnect();
    }
    const own = TOWN_AIR[id] ?? ['gulls'];
    const dark = weather === 'night';
    const names: AirName[] = isRaining(weather) || weather === 'snow' || weather === 'windy' ? own.filter((n) => n === 'steppe') : dark ? ['crickets', ...own.filter((n) => n === 'steppe')] : own;
    this.air = names.map((name) => {
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      gain.connect(bus);
      const a = { gain, source: null as AudioBufferSourceNode | null, level: AIR_LEVEL[name], next: 0 };
      void loadAudio(this.ctx, AIR[name]).then((b) => {
        if (this.air.includes(a)) a.source = loopOf(this.ctx, b, gain, 0.94 + Math.random() * 0.12);
      });
      return a;
    });
  }

  /** It comes and goes, and the rush of the gallop covers most of it. `rush` 0..1. */
  blowAir(rush: number, gain: number) {
    const t = this.ctx.currentTime;
    for (const a of this.air) {
      if (t < a.next) continue;
      a.next = t + 2.5 + Math.random() * 4;
      a.gain.gain.setTargetAtTime(a.level * gain * (1 - 0.45 * rush) * (0.35 + Math.random() * 0.65), t, 1.2);
    }
  }

  grit(size: number, mud: boolean, gain: number) {
    const list = mud ? this.mud : this.sand;
    this.play(list[Math.floor(Math.random() * list.length)], gain * (0.3 + 0.7 * size), (Math.random() - 0.5) * 0.9, 0.85 + Math.random() * 0.35);
  }

  /** The dirty goggles go down with one pull. */
  goggles(gain: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.4;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    f.frequency.setValueAtTime(2600, t);
    f.frequency.exponentialRampToValueAtTime(700, t + 0.22);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    src.connect(f).connect(g).connect(this.bus);
    src.onended = () => g.disconnect();
    src.start(t, Math.random() * 2, 0.3);
  }

  /** `under`: heard from beneath the helmet. */
  rain(amount: number, under: boolean) {
    const t = this.ctx.currentTime;
    this.rainAir.gain.setTargetAtTime(amount * (under ? 0.075 : 0.11), t, 0.4);
    this.rainHelmet.gain.setTargetAtTime(under ? amount * 0.12 : 0, t, 0.25);
  }
}
