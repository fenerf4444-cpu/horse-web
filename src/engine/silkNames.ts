// The part of the owner's colours that needs no 3D library, so that the menu can open without it.
import type * as THREE from 'three';
import { apiUrl } from '../utils/platform';
import { JockeyProfile } from '../types/game';

export interface SilkImage {
  texture: THREE.CanvasTexture;
  body: string;
  accent: string;
  sleeve: string;
  cap: string;
}

/** Filled by loadSilk. */
export const ready = new Map<string, SilkImage>();

/** Number of the official drawing in a link such as .../formaftp/1027.jpg, or null for anything else. */
export function silkIdOf(forma: string): string | null {
  return /\/formaftp\/(\d{1,8})\.jpg$/i.exec(forma.trim())?.[1] ?? null;
}
export const silkUrl = (id: string) => apiUrl(`/api/tjk/silk?id=${id}`);
export const silkNow = (id: string | undefined): SilkImage | null => (id ? (ready.get(id) ?? null) : null);

/** The drawing also decides the colours around the rider: saddle cloth, running order, speech bubbles. */
export function inOwnColours(j: JockeyProfile): JockeyProfile {
  const silk = silkNow(j.silkImage);
  return silk ? { ...j, silkPrimary: silk.body, silkSecondary: silk.accent, sleeveColor: silk.sleeve, sleeveSecondary: silk.sleeve, helmetColor: silk.cap } : j;
}
