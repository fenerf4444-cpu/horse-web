type OrientationEvents = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/** Degrees the phone is tipped for full lock. */
const FULL_LOCK = 20;
const DEAD = 2.5;

export const canTilt = () => typeof DeviceOrientationEvent !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/** iPhones ask first, and only while a finger is on a button. */
export async function askForTilt(): Promise<boolean> {
  const events = DeviceOrientationEvent as OrientationEvents;
  if (!events.requestPermission) return true;
  try {
    return (await events.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

/** Steers by tipping the phone like a tray. The way it is held when the race begins counts as straight on. */
export class TiltSteering {
  /** -1 left to 1 right, as seen on the screen. */
  public steer = 0;
  private level: number | null = null;
  private angle = 0;

  private readonly read = (e: DeviceOrientationEvent) => {
    const turned = ((screen.orientation?.angle ?? 0) + 360) % 360;
    const tip = turned === 90 ? e.beta : turned === 270 ? -(e.beta ?? 0) : turned === 180 ? -(e.gamma ?? 0) : e.gamma;
    if (tip === null) return;
    if (this.level === null || turned !== this.angle) this.level = tip;
    this.angle = turned;
    const off = tip - this.level;
    this.steer = Math.abs(off) < DEAD ? 0 : Math.max(-1, Math.min(1, (off - Math.sign(off) * DEAD) / (FULL_LOCK - DEAD)));
  };

  constructor() {
    window.addEventListener('deviceorientation', this.read);
  }
  /** However the phone is held now is straight on. */
  public recentre() {
    this.level = null;
    this.steer = 0;
  }
  public dispose() {
    window.removeEventListener('deviceorientation', this.read);
  }
}
