import type { HorseSimState } from '../types/game';
import { ClientMessage, HorseReport, RaceCard, REINED_IN, SPRINTING } from './protocol';

/** Reports a second: often enough to follow a lane change, seldom enough for the free plan. */
const OWN_EVERY_MS = 125;
const PACED_EVERY_MS = 250;
/** Without news for this long a horse is ridden on by the computer, on every phone alike. */
const STALE_SECONDS = 1.5;
/** Further behind the clock than this and the computer rides our horse while we catch up. */
const LOST_SECONDS = 2;
const RUSH_STEPS = 40;
const STEP = 1 / 60;

const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;

/**
 * One online race as the simulation sees it: the common clock, where the horses on other phones are, and what the
 * others need to know about ours. The simulation stays in charge of everything it can see for itself.
 */
export class RaceLink {
  /** The computer has our reins because this phone fell far behind: a call came in, or the course loaded slowly. */
  autopilot = false;
  private readonly heard = new Map<number, { at: number; report: HorseReport }>();
  private readonly homes = new Map<number, number>();
  private readonly sentHome = new Map<number, number>();
  /** Every horse past the post here, measured or estimated. */
  private readonly seen = new Map<number, number>();
  private gone: number[];
  private credit = 0;
  private lastOwn = -Infinity;
  private lastPaced = -Infinity;
  private readonly me: number;

  constructor(
    readonly card: RaceCard,
    private readonly seat: number,
    private pacer: number,
    gone: number[],
    /** Milliseconds on the clock of the server. */
    private readonly serverNow: () => number,
    private readonly send: (m: ClientMessage) => void
  ) {
    this.gone = gone;
    this.me = card.field.findIndex((f) => f.seat === seat);
  }

  private clock() {
    return (this.serverNow() - this.card.startAt) / 1000;
  }

  secondsToGates() {
    return -this.clock();
  }

  /** Somebody sat on this horse when the gates opened, still there or not: the same answer on every phone. */
  isRidden(index: number) {
    return this.card.field[index]?.seat != null;
  }

  isRider(index: number) {
    const seat = this.card.field[index]?.seat ?? null;
    return seat !== null && !this.gone.includes(seat);
  }

  private owns(index: number) {
    return index === this.me || (!this.isRider(index) && this.pacer === this.seat);
  }

  /** How many steps the simulation has to make now to keep up with the room; normally one. */
  stepsDue(phase: string, raceTimeSec: number): number {
    if (phase !== 'racing') return 1;
    const behind = this.clock() - raceTimeSec;
    if (behind > LOST_SECONDS || (this.autopilot && behind > 0.1)) {
      this.autopilot = true;
      return Math.max(1, Math.min(RUSH_STEPS, Math.floor(behind / STEP)));
    }
    this.autopilot = false;
    if (behind < -1) return 0;
    if (Math.abs(behind) < 0.04) return 1;
    // Small differences are made up gradually, a step here and there, so nobody sees them
    this.credit += Math.max(-0.5, Math.min(1, behind));
    if (this.credit >= 1) {
      this.credit -= 1;
      return 2;
    }
    if (this.credit <= -1) {
      this.credit += 1;
      return 0;
    }
    return 1;
  }

  isAway(index: number, raceTimeSec: number): boolean {
    if (this.owns(index)) return false;
    const last = this.heard.get(index);
    return last !== undefined && raceTimeSec - last.at < STALE_SECONDS;
  }

  /** Carries a horse on from the last report of its owner. A gallop changes slowly, so a fifth of a second hardly shows. */
  carry(h: HorseSimState, raceTimeSec: number, dt: number, /** Course metres per metre galloped: less than 1 out wide on a bend. */ ratio: number) {
    const last = this.heard.get(h.index);
    if (!last) return;
    const [, distance, speed, lane, drift, effort, breath, flags, strikes] = last.report;
    const age = Math.max(-1, Math.min(STALE_SECONDS, raceTimeSec - last.at));
    const before = h.speedKmh;
    const rate = speed * ratio;
    const ahead = distance + rate * age - (h.distance + rate * dt);
    // Never backwards: a horse shown too far forward waits for its true place to come up
    h.distance += Math.max(0, rate * dt + ahead * Math.min(1, dt * 6));
    h.lane += (lane + drift * Math.max(0, Math.min(0.3, age)) - h.lane) * Math.min(1, dt * 8);
    h.lateralVelocity += (drift - h.lateralVelocity) * Math.min(1, dt * 8);
    h.speedKmh += (speed * 3.6 - h.speedKmh) * Math.min(1, dt * 6);
    h.speedMs = h.speedKmh / 3.6;
    h.targetSpeedKmh = speed * 3.6;
    h.accelerationMs2 = (h.speedKmh - before) / 3.6 / dt;
    h.maxSpeedReachedKmh = Math.max(h.maxSpeedReachedKmh, h.speedKmh);
    h.pace.effort = effort;
    h.stamina = breath;
    h.isCheckingRein = (flags & REINED_IN) !== 0;
    h.sprint.activeBoostRemaining = (flags & SPRINTING) !== 0 ? 0.3 : Math.min(0, h.sprint.activeBoostRemaining);
    if (strikes > (h.whipTriggerCount ?? 0)) {
      h.whipTriggerCount = strikes;
      h.whipSide = h.whipSide === 'left' ? 'right' : 'left';
      h.lastWhipSide = h.whipSide;
    }
  }

  homeTime(index: number) {
    return this.homes.get(index);
  }

  /** A horse has passed the post in our simulation; the others are told if it is ours to say. */
  crossed(index: number, time: number) {
    this.seen.set(index, time);
    if (!this.owns(index) || this.homes.has(index)) return;
    this.homes.set(index, time);
    this.sentHome.set(index, time);
    this.send({ t: 'home', r: this.card.no, h: [[index, round(time, 3)]] });
  }

  report(horses: readonly HorseSimState[], raceTimeSec: number, phase: string) {
    if (phase !== 'racing' && phase !== 'cooldown') return;
    const now = performance.now();
    const own = now - this.lastOwn >= OWN_EVERY_MS;
    const paced = this.pacer === this.seat && now - this.lastPaced >= PACED_EVERY_MS;
    if (!own && !paced) return;
    if (own) this.lastOwn = now;
    if (paced) this.lastPaced = now;
    const h = horses.filter((o) => !o.finished && (o.index === this.me ? own : paced && this.owns(o.index))).map(reportOf);
    if (h.length > 0) this.send({ t: 's', r: this.card.no, c: round(raceTimeSec, 3), h });
  }

  // ---- what the room tells us

  hear(at: number, reports: HorseReport[]) {
    for (const report of reports) {
      if (this.owns(report[0])) continue;
      const last = this.heard.get(report[0]);
      if (!last || at > last.at) this.heard.set(report[0], { at, report });
    }
  }

  hearHome(list: [number, number][]) {
    for (const [index, time] of list) this.homes.set(index, time);
  }

  setPacer(seat: number, gone: number[]) {
    this.pacer = seat;
    this.gone = gone;
    // Horses that have just become ours may already be home on this phone
    for (const [index, time] of this.seen) this.crossed(index, time);
  }

  /** After a lost connection: what the room may have missed. */
  repeat() {
    if (this.sentHome.size > 0) this.send({ t: 'home', r: this.card.no, h: [...this.sentHome].map(([i, time]) => [i, round(time, 3)]) });
  }
}

function reportOf(h: HorseSimState): HorseReport {
  return [
    h.index, round(h.distance, 2), round(h.speedMs, 2), round(h.lane, 2), round(h.lateralVelocity, 2), Math.round(h.pace.effort), Math.round(h.stamina),
    (h.sprint.activeBoostRemaining > 0 ? SPRINTING : 0) | (h.isCheckingRein ? REINED_IN : 0), h.whipTriggerCount ?? 0,
  ];
}
