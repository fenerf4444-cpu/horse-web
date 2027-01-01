import React from 'react';
import { HudSnapshot } from './RaceCanvas3D';

/** The fewest metres the strip spans, so that a bunched field stays bunched on it. */
const WINDOW = 18;

/** The whole field seen from the side, across the top of a phone held sideways: who is where, and by how much. */
export const FieldStrip: React.FC<{ runners: HudSnapshot['runners']; distance: number; rivalId?: string }> = ({ runners, distance, rivalId }) => {
  const lead = Math.max(0, ...runners.map((r) => r.progress)) * distance;
  const behind = (r: HudSnapshot['runners'][number]) => lead - r.progress * distance;
  const span = Math.max(WINDOW, ...runners.map(behind));
  return (
    <div className="lrh-field" role="img" aria-label="Yandan görünüşte atların yerleri">
      {/* Those further from the rail are drawn first and a little higher; the player is never hidden */}
      {[...runners].sort((a, b) => Number(a.isPlayer) - Number(b.isPlayer) || b.lane - a.lane).map((r) => (
        <span
          key={r.id} className={`${r.isPlayer ? 'me' : ''} ${rivalId === r.id ? 'dare' : ''}`}
          style={{ left: `calc((100% - 46px) * ${1 - behind(r) / span})`, bottom: `${3 + Math.min(9, Math.max(0, r.lane) * 1.4)}px`, animationDelay: `${-(r.number % 7) * 0.06}s` }}
        >
          <svg viewBox="0 0 46 34" aria-hidden="true">
            <g className="legs a" stroke={r.coat} strokeWidth="2.4" fill="none" strokeLinecap="round"><path d="M15 23 L8 27 L3 31 M18 24 L15 29 L11 33 M29 24 L34 29 L40 30 M32 23 L38 25 L43 28" /></g>
            <g className="legs b" stroke={r.coat} strokeWidth="2.4" fill="none" strokeLinecap="round"><path d="M15 23 L17 28 L22 32 M18 24 L22 27 L25 31 M29 24 L26 29 L28 33 M32 23 L31 28 L27 30" /></g>
            <path fill={r.coat} d="M13 19 Q15 16 21 17 L29 17 Q33 14 37 10 L39 8 L40 11 L45 15 L43 17 L38 16 Q37 21 34 23 Q29 27 22 25 Q14 26 13 19 Z M14 18 Q8 16 2 21 Q8 20 13 22 Z" />
            <path fill={r.silkColor} stroke="#fff" strokeWidth="0.8" d="M21 16 Q23 9 30 9 L34 13 L31 14 L29 12 L28 17 Z" />
            <circle cx="33" cy="7.5" r="2.6" fill={r.silkColor} stroke="#fff" strokeWidth="0.8" />
          </svg>
          <b style={{ borderColor: r.silkColor }}>{r.number}</b>
        </span>
      ))}
    </div>
  );
};
