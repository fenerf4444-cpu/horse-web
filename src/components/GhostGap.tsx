import React from 'react';
import { Ghost, ghostAt } from '../engine/ghost';
import type { HudSnapshot } from './RaceCanvas3D';

/** How far the friend's ghost is ahead or behind. */
export function GhostGap({ ghost, hud }: { ghost: Ghost; hud: HudSnapshot }) {
  if (hud.phase !== 'racing' || hud.intro) return null;
  const at = ghostAt(ghost, hud.raceTimeSec);
  const gap = at.distance - (hud.distanceMeters - hud.remainingMeters);
  const who = ghost.name || 'Hayalet';
  return (
    <p className="absolute left-1/2 -translate-x-1/2 top-[22%] z-20 pointer-events-none whitespace-nowrap px-3 py-1 rounded-full clay-card-dark text-xs font-extrabold text-white tabular-nums">
      {at.finished ? `${who} finişte` : Math.abs(gap) < 0.5 ? `${who} ile başa baş` : `${who} ${Math.abs(gap).toFixed(0)} m ${gap > 0 ? 'önde' : 'geride'}`}
    </p>
  );
}
