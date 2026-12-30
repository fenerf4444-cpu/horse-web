/**
 * Close sounds that no recording of a race has clean: the breath of the horse underneath, rain on the helmet,
 * sand on the goggles. Built once from noise, played by the race.
 */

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

/**
 * One breath of a galloping horse. Out: the forehand lands, the gut rides forward and the air is slammed out through
 * wide nostrils, with a rattle in the throat that grows as the horse tires. In: shorter, thinner and rising.
 */
export function breathTake(rate: number, out: boolean, rattle: number, seed: number): Float32Array {
  const rnd = seeded(seed * 7919 + 11);
  const n = Math.floor(rate * (out ? 0.3 : 0.2));
  const air = new Float32Array(n).map(() => rnd() * 2 - 1);
  const chest = band(air, rate, 210 + rnd() * 50, 2.2);
  const throat = band(air, rate, 520 + rnd() * 120, 1.6);
  const nose = band(air, rate, out ? 1350 + rnd() * 250 : 2100 + rnd() * 300, 0.9);
  // The blast itself, up where a phone speaker still carries it
  const blast = band(air, rate, out ? 3300 + rnd() * 700 : 3900, 0.55);
  // Neighbouring bands take turns in sign, or they would cancel out where they meet
  const y = new Float32Array(n);
  let turn = 0;
  let beat = 34 + rnd() * 8;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    // Flutter of the soft parts: uneven, slowing as the air runs out
    if (i % 200 === 0) beat = (out ? 46 : 60) * (1 - 0.35 * t) * (0.86 + rnd() * 0.28);
    turn += beat / rate;
    const flap = 0.5 + 0.5 * Math.cos(turn * 2 * Math.PI);
    const rough = 1 - rattle * (1 - flap ** 2.2);
    const swell = out ? Math.min(1, t / 0.07) * (1 - t) ** 1.7 : Math.sin(Math.PI * t ** 0.8) ** 1.4;
    y[i] = swell * (out
      ? (chest[i] * (2.1 + 1.5 * rattle) - throat[i] * 1.5) * rough + nose[i] * (0.95 - 0.35 * rattle) * (0.55 + 0.45 * rough) - blast[i] * 0.42 * (0.35 + 0.65 * rough)
      : throat[i] * 0.8 * rough + nose[i] * 1.1);
  }
  return level(y, 0.9);
}

/**
 * The long blow of a horse working hard: air driven through loose nostrils, which clap shut and open some twenty times a second
 * and slow down as it runs out. Every so often it takes the place of an ordinary breath.
 */
export function flutterTake(rate: number, seed: number): Float32Array {
  const rnd = seeded(seed * 6151 + 3);
  const n = Math.floor(rate * (0.46 + rnd() * 0.16));
  const air = new Float32Array(n).map(() => rnd() * 2 - 1);
  const chest = band(air, rate, 260 + rnd() * 60, 1.8);
  const throat = band(air, rate, 640 + rnd() * 160, 1.5);
  const nose = band(air, rate, 1700 + rnd() * 400, 0.8);
  const hiss = band(air, rate, 4200, 0.6);
  const y = new Float32Array(n);
  const beat = 27 + rnd() * 7;
  let turn = 0;
  let clap = 1;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    turn += (beat * (1 - 0.42 * t) * clap) / rate;
    if (turn >= 1) {
      turn -= 1;
      clap = 0.82 + rnd() * 0.36;
    }
    // Shut most of the beat, then torn open: a sharp front and a quick fall
    const open = turn < 0.08 ? turn / 0.08 : Math.exp(-(turn - 0.08) * 3.4);
    const swell = Math.min(1, t / 0.05) * (1 - t) ** 1.25;
    y[i] = swell * ((chest[i] * 2 - throat[i] * 1.7) * (0.25 + 0.75 * open) + nose[i] * 1.2 * open - hiss[i] * 0.55 * open ** 1.5);
  }
  return level(y, 0.9);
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
  private readonly out: AudioBuffer[] = [];
  private readonly rough: AudioBuffer[] = [];
  private readonly inn: AudioBuffer[] = [];
  private readonly flutter: AudioBuffer[] = [];
  /** Breaths until the horse blows out hard again. */
  private untilFlutter = 5;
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
      this.out.push(make(breathTake(rate, true, 0.25, i + 1)));
      this.rough.push(make(breathTake(rate, true, 0.85, i + 9)));
      this.inn.push(make(breathTake(rate, false, 0.3, i + 17)));
      this.flutter.push(make(flutterTake(rate, i + 1)));
      this.sand.push(make(gritTake(rate, false, i + 1)));
      this.mud.push(make(gritTake(rate, true, i + 5)));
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

  private play(b: AudioBuffer, gain: number, pan: number, rate: number, delay = 0, cut = 0) {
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
    src.start(at);
  }

  /** A whole breath, out now and in again before the next landing. `effort` and `spent` 0..1. */
  breathe(o: { effort: number; spent: number; gain: number; pan?: number; strideSec?: number; metres?: number }) {
    const pick = (list: AudioBuffer[]) => list[Math.floor(Math.random() * list.length)];
    const cut = o.metres && o.metres > 2 ? Math.max(900, 5200 - o.metres * 700) : 0;
    const loud = o.gain * (0.36 + 0.64 * o.effort);
    const deep = 1.06 - 0.16 * o.effort - 0.05 * o.spent + (Math.random() - 0.5) * 0.06;
    const rough = Math.min(1, o.spent * 1.25);
    // Hard work and an empty tank bring it on more often; the horses alongside are heard doing it as well
    if (o.metres ? Math.random() < 0.05 : --this.untilFlutter <= 0) {
      if (!o.metres) this.untilFlutter = Math.round(8 - 3 * o.effort - 2 * o.spent + Math.random() * 4);
      this.play(pick(this.flutter), loud * 1.25, o.pan ?? 0, deep * 0.98, 0, cut);
      return;
    }
    this.play(pick(this.out), loud * (1 - rough * 0.75), o.pan ?? 0, deep, 0, cut);
    if (rough > 0.05) this.play(pick(this.rough), loud * rough * 1.05, o.pan ?? 0, deep, 0, cut);
    this.play(pick(this.inn), loud * (0.3 + 0.25 * o.spent), o.pan ?? 0, 0.95 + Math.random() * 0.1, (o.strideSec ?? 0.42) * 0.52, cut);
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
