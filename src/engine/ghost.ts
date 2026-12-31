/**
 * A run as others can race against it: where the horse was, five times a second. It travels inside the shared link itself,
 * so no server keeps it.
 */

export const GHOST_STEP = 0.2;

export interface Ghost {
  /** The daily race it was run in, as a day number. */
  day: number;
  timeSec: number;
  place: number;
  name: string;
  /** Metres run and lane, every GHOST_STEP seconds from the opening of the gates. */
  trail: [number, number][];
}

/** 1 to 2 minutes is 300 to 600 points; anything far longer is not a race of ours. */
const MAX_POINTS = 1500;

export function ghostAt(g: Ghost, raceTimeSec: number): { distance: number; lane: number; speedMs: number; finished: boolean } {
  const i = Math.max(0, Math.min(g.trail.length - 1, raceTimeSec / GHOST_STEP));
  const a = g.trail[Math.floor(i)] ?? [0, 0];
  const b = g.trail[Math.ceil(i)] ?? a;
  const f = i - Math.floor(i);
  return {
    distance: a[0] + (b[0] - a[0]) * f,
    lane: a[1] + (b[1] - a[1]) * f,
    speedMs: (b[0] - a[0]) / GHOST_STEP,
    finished: raceTimeSec >= g.timeSec,
  };
}

/** version, day (2), time in ms (3), place, name length, name, then decimetres gained and lane (×20) per point. */
export function packGhost(g: Ghost): string {
  const name = new TextEncoder().encode(g.name.slice(0, 16));
  const ms = Math.round(g.timeSec * 1000);
  const bytes = [1, g.day >> 8, g.day & 255, ms >> 16, (ms >> 8) & 255, ms & 255, g.place, name.length, ...name];
  let dm = 0;
  for (const [distance, lane] of g.trail.slice(0, MAX_POINTS)) {
    // The rounding error is carried on, so the horse never drifts from where it really was
    const step = Math.max(0, Math.min(255, Math.round(distance * 10) - dm));
    dm += step;
    bytes.push(step, Math.max(0, Math.min(255, Math.round(lane * 20))));
  }
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Null for anything that is not a whole, believable run: the text comes from a stranger. */
export function readGhost(text: string): Ghost | null {
  if (text.length > MAX_POINTS * 3 || !/^[\w-]+$/.test(text)) return null;
  let b: number[];
  try {
    b = Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const [version, d1, d2, t1, t2, t3, place, n] = b;
  const from = 8 + n;
  if (version !== 1 || n > 48 || b.length < from + 20 || (b.length - from) % 2 !== 0) return null;
  const name = new TextDecoder().decode(new Uint8Array(b.slice(8, from))).replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16);
  const trail: [number, number][] = [];
  let dm = 0;
  for (let i = from; i < b.length; i += 2) {
    dm += b[i];
    trail.push([dm / 10, b[i + 1] / 20]);
  }
  const timeSec = ((t1 << 16) | (t2 << 8) | t3) / 1000;
  if (timeSec < 30 || timeSec > 300 || place < 1 || place > 20) return null;
  return { day: (d1 << 8) | d2, timeSec, place, name, trail };
}

/** The ghost a shared link carries, if this page was opened from one. The mark is taken off so a reload starts clean. */
export function ghostFromAddress(): Ghost | null {
  const text = /^#g=(.+)$/.exec(window.location.hash)?.[1];
  if (!text) return null;
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return readGhost(text);
}
