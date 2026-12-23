import { ReplayFrame } from '../types/game';
import { RaceView } from './RaceView';

export type ReplayScope = 'finish' | 'full';

/** Recorded frames per second; the view fills in the rest. */
export const REPLAY_HZ = 30;
const AFTER_FINISH_SEC = 1.6;

/** Transport of the replay: where the tape stands, how fast it runs and which stretch of it is shown. */
export class ReplayPlayer {
  paused = false;
  speed = 1;
  /** Until the viewer picks a speed the tape slows down by itself near the post. */
  autoSpeed = true;
  scope: ReplayScope = 'finish';
  focus: 'player' | 'leader' = 'player';
  private cursor = 0;
  private from = 0;
  private to = 1;

  constructor(
    private readonly frames: readonly ReplayFrame[],
    private readonly totalMeters: number,
    /** Metres from the post at which the last bend begins. */
    private readonly lastBend: number
  ) {}

  start(scope: ReplayScope) {
    this.scope = scope;
    const f = this.frames;
    const bend = f.findIndex((x) => x.leaderRemainingMeters <= this.lastBend);
    this.from = scope === 'full' ? 0 : Math.max(0, bend);
    const last = f.length - 1;
    let home = f.findIndex((x) => x.leaderRemainingMeters <= 0);
    if (home < 0) home = last;
    // Let everyone who is close reach the line, but do not wait for stragglers.
    this.to = Math.max(this.from + 1, Math.min(last, home + Math.round(AFTER_FINISH_SEC * REPLAY_HZ)));
    this.restart();
  }

  restart() {
    this.cursor = this.from;
    this.paused = false;
  }

  /** Current speed of the tape in race seconds per second. */
  get rate(): number {
    if (this.paused) return 0;
    if (!this.autoSpeed) return this.speed;
    const rem = this.frames[Math.floor(this.cursor)]?.leaderRemainingMeters ?? 0;
    const near = Math.max(0, Math.min(1, (70 - rem) / 55));
    return 1 - 0.78 * near * near * (3 - 2 * near);
  }

  get progress(): number {
    return Math.max(0, Math.min(1, (this.cursor - this.from) / Math.max(1, this.to - this.from)));
  }

  get frame(): ReplayFrame {
    return this.frames[Math.min(this.frames.length - 1, Math.floor(this.cursor))];
  }

  seek(frac: number) {
    this.cursor = this.from + Math.max(0, Math.min(1, frac)) * (this.to - this.from);
  }

  /** One recorded frame back or forth, with the tape stopped. */
  nudge(delta: number) {
    this.paused = true;
    this.cursor = Math.max(this.from, Math.min(this.to, Math.round(this.cursor) + delta));
  }

  /** Moves the tape and poses `view`; returns the race seconds that went by. */
  advance(dt: number, view: RaceView): number {
    const step = dt * this.rate;
    this.cursor += step * REPLAY_HZ;
    if (this.cursor >= this.to) {
      this.cursor = this.to;
      this.paused = true;
    }
    const i = Math.min(this.frames.length - 1, Math.floor(this.cursor));
    view.replay(this.frames[i], this.frames[Math.min(this.frames.length - 1, i + 1)], this.cursor - i, this.totalMeters);
    return step;
  }
}
