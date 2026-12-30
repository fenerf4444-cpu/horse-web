import type { HorseSimState } from '../types/game';
import { effortOf } from './pacing';

/**
 * Riding with one thumb: hold, and the bar fills like the push of the arms along the neck; let go inside the gold window.
 * Where the window stands is what an old hand would ask of the horse now, so hitting it is riding the right tempo, and how
 * exactly it is hit is what the stroke is worth. There is nothing to save up and spend: every stroke stands for itself.
 */
export interface GaugeState {
  /** 0-100. */
  fill: number;
  held: boolean;
  /** Ran over the top; the thumb has to come off before the next stroke. */
  spilled: boolean;
  /** Middle and half width of the gold window. */
  middle: number;
  half: number;
  /** Strokes made. */
  strokes: number;
  /** Tempo the last stroke asked for, and seconds since it. */
  aim: number;
  since: number;
  /** Strokes in the window in a row. */
  streak: number;
  last: GaugeQuality | null;
}
export type GaugeQuality = 'perfect' | 'good' | 'short' | 'late';

/** Seconds from empty to full. */
const FILL_SEC = 1.15;
const HALF = 8.5;
/** Three good strokes in a row and more is asked of the hand, down to this. */
const TIGHT = 6.8;
export const BULLSEYE = 3.4;
/** Fingers and screens are late rather than early. */
const LATENCY_SEC = 0.03;
/** Seconds without a stroke after which the horse drops the bridle. */
const FORGOTTEN_SEC = 1.7;

export const createGauge = (): GaugeState => ({ fill: 0, held: false, spilled: false, middle: 50, half: HALF, strokes: 0, aim: 50, since: 0, streak: 0, last: null });

/** The window is never twice in the same place, but in the same places for everybody. */
const wander = (n: number) => (((n * 0.618034) % 1) - 0.5) * 17;
const place = (g: GaugeState, tempo: number) => Math.max(25, Math.min(89, tempo + wander(g.strokes)));

function judge(g: GaugeState): GaugeQuality {
  const off = g.fill - (LATENCY_SEC / FILL_SEC) * 100 - g.middle;
  return Math.abs(off) <= BULLSEYE ? 'perfect' : Math.abs(off) <= g.half ? 'good' : off < 0 ? 'short' : 'late';
}

/** One step of the bar. Returns how good a stroke was in the step it ends. */
export function rideGauge(h: HorseSimState, dt: number, held: boolean): GaugeQuality | null {
  const g = (h.ride.gauge ??= createGauge());
  const wanted = effortOf(h.ride.advice.step, h.pace);
  g.since += dt;
  if (!held) g.spilled = false;
  if (held && !g.spilled) {
    if (!g.held) {
      g.held = true;
      g.fill = 0;
    }
    g.fill = Math.min(100, g.fill + (dt / FILL_SEC) * 100);
    if (g.fill < 100) return null;
    g.spilled = true;
  } else if (!g.held) {
    // Between two strokes the window follows the race; under the thumb it stands still
    g.middle += (place(g, wanted) - g.middle) * Math.min(1, dt * 14);
    g.fill = Math.max(0, g.fill - dt * 420);
    if (g.since > FORGOTTEN_SEC) {
      g.aim = h.pace.center - h.pace.half - 4;
      g.streak = 0;
    }
    return null;
  }
  const q = judge(g);
  g.held = false;
  g.last = q;
  g.since = 0;
  g.aim = Math.max(12, Math.min(100, wanted + (g.fill - g.middle) * (q === 'late' ? 0.8 : q === 'short' ? 0.6 : 0.4)));
  g.streak = q === 'perfect' || q === 'good' ? g.streak + 1 : 0;
  g.strokes += 1;
  g.half = g.streak >= 3 ? Math.max(TIGHT, HALF - (g.streak - 2) * 0.35) : HALF;
  return q;
}

/** Takes the horse to the tempo of the last stroke. */
export function followGauge(h: HorseSimState, dt: number) {
  const way = (h.ride.gauge?.aim ?? 50) - h.pace.effort;
  h.pace.effort = Math.max(12, Math.min(100, h.pace.effort + Math.max(-30 * dt, Math.min(26 * dt, way))));
}
