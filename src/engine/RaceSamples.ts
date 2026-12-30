import murmurUrl from '../assets/audio/crowd_murmur.mp3?url';
import roarUrl from '../assets/audio/crowd_roar.mp3?url';
import surgeUrl from '../assets/audio/crowd_surge.mp3?url';
import dirtUrl from '../assets/audio/hoof_dirt.mp3?url';
import turfUrl from '../assets/audio/hoof_turf.mp3?url';
import wetUrl from '../assets/audio/hoof_wet.mp3?url';
import packUrl from '../assets/audio/pack.mp3?url';
import startUrl from '../assets/audio/start.mp3?url';
import neighUrl from '../assets/audio/neigh.mp3?url';
import snortUrl from '../assets/audio/snort.mp3?url';
import whinnyUrl from '../assets/audio/whinny.mp3?url';
import whipUrl from '../assets/audio/whip.mp3?url';
import { SurfaceType } from '../types/game';

/** Layout written by tools/audio/build.py. */
const LEAD_SEC = 0.1;
const SLOT_SEC = 0.42;
const VARIANTS = 12;
const LOOP_SEC = 8;
/** Audio wrapped round both ends of every loop, so the encoder's silence never sounds. */
export const LOOP_PAD = 0.25;

/** Single sounds; those with a slot length hold four takes in a row. Cut by tools/audio/recorded.py. */
const SHOTS = {
  start: { url: startUrl, slot: 0 },
  whip: { url: whipUrl, slot: 0.4 },
  snort: { url: snortUrl, slot: 0 },
  neigh: { url: neighUrl, slot: 0 },
  whinny: { url: whinnyUrl, slot: 0 },
};
export type ShotName = keyof typeof SHOTS;

/** Footfalls of a transverse gallop within one stride; the gap after the last is the moment of suspension. */
export const FOOTFALLS = [0.02, 0.16, 0.34, 0.5] as const;
/** The leading hind leg catches the whole horse and is heard above the rest, which run away from it: that makes the beat. */
const FOOT_WEIGHT = [1.38, 0.95, 0.68, 0.84];
const FOOT_PITCH = [0.88, 0.98, 1.05, 1];
const LOOKAHEAD_SEC = 0.12;
const AUDIBLE_METERS = 34;
const MAX_CLOSE_HORSES = 4;

export interface GallopRunner {
  id: string;
  isPlayer: boolean;
  worldX: number;
  worldZ: number;
  speedKmh: number;
  stridePhase: number;
}

interface Stride {
  phase: number;
  unwrapped: number;
  rate: number;
  at: number;
  played: number[];
  last: number;
}

const buffers = new Map<string, Promise<AudioBuffer | null>>();

export function loadAudio(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
  let p = buffers.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => r.arrayBuffer())
      .then((b) => ctx.decodeAudioData(b))
      .catch(() => {
        buffers.delete(url);
        return null;
      });
    buffers.set(url, p);
  }
  return p;
}

export function loopOf(ctx: AudioContext, buffer: AudioBuffer | null, to: AudioNode, rate = 1): AudioBufferSourceNode | null {
  if (!buffer) return null;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.loopStart = LOOP_PAD / 2;
  src.loopEnd = LOOP_PAD / 2 + LOOP_SEC;
  src.playbackRate.value = rate;
  src.connect(to);
  src.start(0, LOOP_PAD / 2 + Math.random() * LOOP_SEC);
  return src;
}

/** Some decoders keep the MP3 encoder's silence; measure how far the first strike moved. */
function findShift(buffer: AudioBuffer): number {
  const d = buffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > 0.06) return i / buffer.sampleRate - LEAD_SEC;
  return 0;
}

/** Hoof strikes scheduled ahead of time from the stride phase, plus the grandstand recordings. */
export class RaceSamples {
  private hoof = new Map<string, { buffer: AudioBuffer; shift: number }>();
  private surge: AudioBuffer | null = null;
  private readonly shots = new Map<ShotName, AudioBuffer>();
  private packGain: GainNode;
  private packSource: AudioBufferSourceNode | null = null;
  private murmurGain: GainNode;
  private roarGain: GainNode;
  private readonly strides = new Map<string, Stride>();
  private readonly near: { r: GallopRunner; d: number }[] = [];
  private lastVariant = 0;
  /** How heavy each horse lands today: 1 is the middle, lower is heavier. */
  weight: (id: string) => number = () => 1;

  constructor(
    private readonly ctx: AudioContext,
    private readonly hoofBus: AudioNode,
    private readonly crowdBus: AudioNode
  ) {
    const gain = (to: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(to);
      return g;
    };
    this.packGain = gain(hoofBus);
    this.murmurGain = gain(crowdBus);
    this.roarGain = gain(crowdBus);
    for (const [key, url] of [['turf', turfUrl], ['dirt', dirtUrl], ['wet', wetUrl]] as const) {
      void loadAudio(ctx, url).then((buffer) => buffer && this.hoof.set(key, { buffer, shift: findShift(buffer) }));
    }
    void loadAudio(ctx, packUrl).then((b) => (this.packSource = loopOf(ctx, b, this.packGain)));
    void loadAudio(ctx, murmurUrl).then((b) => loopOf(ctx, b, this.murmurGain));
    void loadAudio(ctx, roarUrl).then((b) => loopOf(ctx, b, this.roarGain));
    for (const name of Object.keys(SHOTS) as ShotName[]) void loadAudio(ctx, SHOTS[name].url).then((b) => b && this.shots.set(name, b));
    void loadAudio(ctx, surgeUrl).then((b) => (this.surge = b));
  }

  setCrowd(murmur: number, roar: number) {
    const t = this.ctx.currentTime;
    this.murmurGain.gain.setTargetAtTime(murmur, t, 0.5);
    this.roarGain.gain.setTargetAtTime(roar, t, 0.35);
  }

  playSurge(gain: number) {
    if (!this.surge || this.ctx.state !== 'running') return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.surge;
    src.playbackRate.value = 0.94 + Math.random() * 0.12;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.crowdBus);
    src.onended = () => g.disconnect();
    src.start();
  }

  /** Plays one take of a recorded sound. Returns false while it is still loading, so the caller can make do. */
  playShot(name: ShotName, to: AudioNode, gain: number, pan = 0, rate = 1): boolean {
    const buffer = this.shots.get(name);
    if (!buffer || this.ctx.state !== 'running') return false;
    const { slot } = SHOTS[name];
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    const g = this.ctx.createGain();
    g.gain.value = gain;
    let tail: AudioNode = src.connect(g);
    if (typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-0.7, Math.min(0.7, pan));
      tail = g.connect(p);
    }
    tail.connect(to);
    src.onended = () => tail.disconnect();
    if (slot) src.start(this.ctx.currentTime, Math.floor(Math.random() * 4) * slot, slot);
    else src.start();
    return true;
  }

  silenceGallop() {
    this.packGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
    this.strides.clear();
  }

  updateGallop(
    runners: readonly GallopRunner[],
    listener: { x: number; z: number },
    forward: { x: number; z: number },
    surface: SurfaceType,
    wet: boolean
  ) {
    const now = this.ctx.currentTime;
    if (this.ctx.state !== 'running') return;
    const flen = Math.hypot(forward.x, forward.z) || 1;
    const rx = -forward.z / flen;
    const rz = forward.x / flen;
    this.near.length = 0;
    let rumble = 0;
    let speed = 0;
    for (const r of runners) {
      const d = Math.hypot(r.worldX - listener.x, r.worldZ - listener.z);
      if (!r.isPlayer && r.speedKmh > 20) rumble += 1 / (1 + (d / 9) ** 2);
      speed = Math.max(speed, r.speedKmh);
      if (d < AUDIBLE_METERS) this.near.push({ r, d });
      else this.strides.delete(r.id);
    }
    this.packGain.gain.setTargetAtTime(Math.min(0.14, rumble * 0.06), now, 0.25);
    this.packSource?.playbackRate.setTargetAtTime(0.8 + Math.min(1, speed / 65) * 0.22, now, 0.4);

    const bank = this.hoof.get(wet ? 'wet' : surface === 'dirt' ? 'dirt' : 'turf');
    this.near.sort((a, b) => Number(b.r.isPlayer) - Number(a.r.isPlayer) || a.d - b.d);
    for (let n = 0; n < this.near.length; n++) {
      const { r, d } = this.near[n];
      let s = this.strides.get(r.id);
      if (!s || now - s.at > 0.4) {
        s = { phase: r.stridePhase, unwrapped: r.stridePhase, rate: 0, at: now, played: [-1, -1, -1, -1], last: 0 };
        this.strides.set(r.id, s);
        continue;
      }
      const dt = now - s.at;
      if (dt < 0.004) continue;
      let step = r.stridePhase - s.phase;
      if (step < -0.5) step += 1;
      s.phase = r.stridePhase;
      s.at = now;
      s.unwrapped += Math.max(0, step);
      const seen = Math.max(0, step) / dt;
      s.rate = s.rate === 0 ? seen : s.rate + (seen - s.rate) * Math.min(1, dt * 14);
      if (!bank || n >= MAX_CLOSE_HORSES || r.speedKmh < 8 || s.rate < 0.15) continue;
      // The faster the horse underneath goes, the harder every landing comes up through the saddle
      const effort = r.isPlayer ? Math.max(0, Math.min(1, (r.speedKmh - 48) / 18)) : 0;
      const level = (r.isPlayer ? 1.2 + effort * 0.35 : 0.62) / (1 + (d / 8) ** 1.6);
      const pan = Math.max(-0.85, Math.min(0.85, ((r.worldX - listener.x) * rx + (r.worldZ - listener.z) * rz) / (d + 2.5)));
      for (let k = 0; k < 4; k++) {
        const next = Math.floor(s.unwrapped - FOOTFALLS[k]) + 1 + FOOTFALLS[k];
        const wait = (next - s.unwrapped) / s.rate;
        if (wait > LOOKAHEAD_SEC || next < s.played[k] + 0.5) continue;
        s.played[k] = next;
        const slow = Math.min(1, s.rate / 1.9);
        this.strike(bank, k < 2, now + Math.max(0, wait + (Math.random() - 0.5) * 0.009), level * FOOT_WEIGHT[k], pan, (surface === 'synthetic' ? 1.12 : 1) * this.weight(r.id) * FOOT_PITCH[k] * (0.72 + 0.28 * slow), d);
        if (r.isPlayer && d < 6) this.thud(now + Math.max(0, wait), (0.08 + effort * 0.2) * FOOT_WEIGHT[k]);
      }
    }
  }

  /** The weight behind the player's own hooves: a short low knock, pitched so that a phone speaker still carries it. */
  private thud(at: number, gain: number) {
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(118, at);
    osc.frequency.exponentialRampToValueAtTime(48, at + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
    osc.connect(g).connect(this.hoofBus);
    osc.onended = () => g.disconnect();
    osc.start(at);
    osc.stop(at + 0.14);
  }

  private strike(
    bank: { buffer: AudioBuffer; shift: number },
    hind: boolean,
    at: number,
    gain: number,
    pan: number,
    rate: number,
    distance: number
  ) {
    let v = Math.floor(Math.random() * VARIANTS);
    if (v === this.lastVariant) v = (v + 1) % VARIANTS;
    this.lastVariant = v;
    const src = this.ctx.createBufferSource();
    src.buffer = bank.buffer;
    src.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
    const g = this.ctx.createGain();
    g.gain.value = gain * (0.88 + Math.random() * 0.24);
    let head: AudioNode = src;
    if (distance > 9) {
      const air = this.ctx.createBiquadFilter();
      air.type = 'lowpass';
      air.frequency.value = Math.max(700, 5200 - distance * 150);
      src.connect(air);
      head = air;
    }
    head.connect(g);
    let tail: AudioNode = g;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      tail = p;
    }
    tail.connect(this.hoofBus);
    src.onended = () => tail.disconnect();
    const offset = LEAD_SEC + bank.shift + (hind ? 0 : VARIANTS * SLOT_SEC) + v * SLOT_SEC - 0.004;
    src.start(at, Math.max(0, offset), SLOT_SEC - 0.03);
  }
}
