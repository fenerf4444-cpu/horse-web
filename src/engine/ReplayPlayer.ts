import { ReplayFrame } from '../types/game';
import { RaceView } from './RaceView';

/** `last500` is the last 500 metres, offered when the race is over; `clip` is the last 400 metres, `cut` the stretch the viewer picked; both are for filming. `line` is the television replay of the last 100. */
export type ReplayScope = 'finish' | 'last500' | 'full' | 'clip' | 'cut' | 'line';
/** A stretch of the full tape, both ends from 0 to 1. */
export interface ReplayCut {
  from: number;
  to: number;
}
const CLIP_METERS = 400;
const LINE_METERS = 100;
const LAST_METERS = 500;
/** A horse is measured at the withers; its nose is there this much earlier. */
export const NOSE_METERS = 2.12;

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
  /** How much slower than usual the film runs at this moment, for its slow motion shots. */
  ramp = 1;
  /** The tape stops with the first nose on the line. */
  atPost = false;
  private cursor = 0;
  private from = 0;
  private to = 1;

  constructor(
    private readonly frames: readonly ReplayFrame[],
    private readonly totalMeters: number,
    /** Metres from the post at which the last bend begins. */
    private readonly lastBend: number,
    private readonly playerId?: string
  ) {}

  private playerIn(f: ReplayFrame) {
    return f.horses.find((h) => h.id === this.playerId);
  }

  start(scope: ReplayScope, cut?: ReplayCut) {
    this.scope = scope;
    const f = this.frames;
    const bend = f.findIndex((x) => x.leaderRemainingMeters <= (scope === 'clip' ? CLIP_METERS : scope === 'line' ? LINE_METERS : scope === 'last500' ? LAST_METERS : this.lastBend));
    this.from = scope === 'full' || scope === 'cut' ? 0 : Math.max(0, bend);
    const last = f.length - 1;
    let home = f.findIndex((x) => x.leaderRemainingMeters <= 0);
    if (home < 0) home = last;
    const won = home;
    // The tape runs until the player is home too, but does not wait for other stragglers.
    const own = f.findIndex((x) => (this.playerIn(x)?.distance ?? 0) >= this.totalMeters);
    home = Math.max(home, own);
    this.to = Math.max(this.from + 1, Math.min(last, home + Math.round(AFTER_FINISH_SEC * REPLAY_HZ)));
    // The official picture takes over the moment the first nose is there
    const post = Math.max(f.findIndex((x) => x.leaderRemainingMeters <= NOSE_METERS), won - 6);
    this.atPost = scope === 'line' || scope === 'clip';
    if (this.atPost) this.to = Math.max(this.from + 1, post);
    if (cut) {
      [this.from, this.to] = [cut.from * this.to, Math.max(cut.from * this.to + 1, cut.to * this.to)];
      // Running on past the post would leave the last picture to an empty track
      this.atPost = this.to >= post && this.from < post - REPLAY_HZ;
      if (this.atPost) this.to = post;
    }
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
    const now = this.frame;
    // Slow at the post for the winner and for the player, brisk while nobody of interest is near it.
    // The television replay is slow from its first metre and slowest on the line
    if (this.scope === 'line') return 0.6 - 0.4 * Math.min(1, Math.max(0, (74 - now.leaderRemainingMeters) / 60));
    // The film rides its shots at full speed and stretches the last strides into the mirror
    if (this.atPost) return this.ramp * (1 - 0.76 * Math.min(1, Math.max(0, (32 - now.leaderRemainingMeters) / 26)));
    const toPost = (d: number | undefined) => (d === undefined ? now.leaderRemainingMeters : Math.abs(this.totalMeters - d));
    const lead = now.horses[0]?.distance === undefined ? undefined : Math.max(...now.horses.map((h) => h.distance!));
    const rem = Math.min(toPost(lead), toPost(this.playerIn(now)?.distance));
    const near = Math.max(0, Math.min(1, (70 - rem) / 55));
    return 1 - 0.78 * near * near * (3 - 2 * near);
  }

  /** Race seconds on the stretch being shown. */
  get seconds(): number {
    return (this.to - this.from) / REPLAY_HZ;
  }

  /** Metres the leader had left where the shown stretch begins and ends. */
  get stretch(): [from: number, to: number] {
    const at = (i: number) => this.frames[Math.min(this.frames.length - 1, Math.floor(i))].leaderRemainingMeters;
    return [at(this.from), at(this.to)];
  }

  /** Shows the full tape without moving from the present picture. */
  widen(): { at: number; seconds: number } {
    const at = this.cursor;
    this.start('full');
    this.cursor = Math.min(this.to, at);
    this.paused = true;
    return { at: this.progress, seconds: this.seconds };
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
