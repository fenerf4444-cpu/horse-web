import React from 'react';
import { HudSnapshot } from './RaceCanvas3D';

/** Metres between two dots before they begin to overlap, and the longest field the strip shows to scale. */
const TIGHT = 4.4;
const LONGEST = 64;

/** The running order as a thin upright strip: the leader on top, every horse as far below as it is behind on the course. */
export const RunningStrip: React.FC<{ runners: HudSnapshot['runners']; distance: number; rivalId?: string }> = ({ runners, distance, rivalId }) => {
  const order = [...runners].sort((a, b) => a.rank - b.rank);
  const lead = order[0]?.progress ?? 0;
  let last = -TIGHT;
  const rows = order.map((r) => {
    last = Math.max(last + TIGHT, (lead - r.progress) * distance);
    return { r, at: last };
  });
  const scale = Math.max(LONGEST / 2, Math.min(LONGEST, last), rows.length * TIGHT);
  return (
    <ol className="lrh-strip" aria-label="Koşu sırası">
      {rows.map(({ r, at }, i) => (
        <li
          key={r.id} className={`${r.isPlayer ? 'me' : ''} ${rivalId === r.id ? 'dare' : ''}`} aria-label={`${r.rank}. ${r.name}`}
          style={{ top: `${(Math.min(scale, at) / scale) * 100}%`, background: r.silkColor, zIndex: r.isPlayer ? 30 : 20 - i }}
        >
          {r.number}
        </li>
      ))}
    </ol>
  );
};
