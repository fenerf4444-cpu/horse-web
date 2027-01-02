const WINDOW = 60;
/** A frame that took longer than this missed the sixtieth of a second it was due in. */
const LATE_MS = 21;

/**
 * Finds the sharpest picture the phone can draw sixty times a second.
 *
 * It judges by the middle frame of the last sixty, so one stutter while something loads does not cost sharpness, and it
 * climbs back: a 60 Hz screen never shows a frame in less than 16.7 ms, so "keeps up" is all there is to go by.
 */
export class AdaptiveResolution {
  /** The thick of the grass goes before the sharpness of the horses does. */
  lean = false;
  private readonly times: number[] = [];
  private calm = 0;
  private sinceRaise = Infinity;
  private ceiling: number;

  constructor(public scale: number, max: number) {
    this.ceiling = max;
  }

  /** One frame took `ms`; true when `scale` or `lean` changed. */
  step(ms: number, max: number): boolean {
    this.times.push(ms);
    if (this.times.length < WINDOW) return false;
    const sorted = [...this.times].sort((a, b) => a - b);
    const late = this.times.filter((t) => t > LATE_MS).length / WINDOW;
    this.times.length = 0;
    const middle = sorted[WINDOW >> 1];
    this.sinceRaise += 1;
    const top = Math.min(max, this.ceiling);

    if (middle > LATE_MS) {
      this.calm = 0;
      if (this.sinceRaise <= 5) this.ceiling = Math.max(0.75, this.scale - 0.15);
      // Below one picture point per point the horses turn to blocks: only for a phone that is hopelessly behind
      const floor = middle > 30 ? 0.75 : 1;
      const thinned = !this.lean;
      this.lean = true;
      if (thinned && middle <= 28) return true;
      const next = Math.max(Math.min(floor, this.scale), this.scale - (middle > 28 ? 0.3 : 0.15));
      const moved = next !== this.scale;
      this.scale = Math.round(next * 100) / 100;
      return moved || thinned;
    }
    this.calm = late < 0.08 ? this.calm + 1 : 0;
    if (this.calm >= 3 && this.scale < top - 0.01) {
      this.calm = 0;
      this.sinceRaise = 0;
      this.scale = Math.round(Math.min(top, this.scale + 0.15) * 100) / 100;
      return true;
    }
    return false;
  }
}
