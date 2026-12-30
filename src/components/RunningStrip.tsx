import React from 'react';
import { HudSnapshot } from './RaceCanvas3D';

/** Share of the strip one name needs to stay readable, and the longest field in metres the strip shows to scale. */
const ROW = 9.4;
const LONGEST = 64;

/** The running order by name: the leader on top, every horse below it, further apart where the field is. */
export const RunningStrip: React.FC<{ runners: HudSnapshot['runners']; distance: number; rivalId?: string }> = ({ runners, distance, rivalId }) => {
  const order = [...runners].sort((a, b) => a.rank - b.rank);
  const lead = order[0]?.progress ?? 0;
  const behind = order.map((r) => (lead - r.progress) * distance);
  const scale = Math.max(LONGEST / 2, Math.min(LONGEST, behind[behind.length - 1] ?? 0));
  const row = Math.min(ROW, 100 / order.length);
  const last = 100 - row;
  let next = 0;
  // Never one over another, and always enough room left for those still to come
  const top = behind.map((m, i) => {
    const at = Math.min(Math.max(next, (m / scale) * last), last - (order.length - 1 - i) * row);
    next = at + row;
    return at;
  });
  return (
    <ol className="lrh-strip" aria-label="Koşu sırası">
      {order.map((r, i) => (
        <li
          key={r.id} className={`${r.isPlayer ? 'me' : ''} ${rivalId === r.id ? 'dare' : ''}`} aria-label={`${r.rank}. ${r.name}, ${r.number} numara`}
          style={{ top: `${top[i]}%`, height: `${row}%`, borderColor: r.silkColor }}
        >
          <b>{r.name}</b><small>{r.number}</small>
        </li>
      ))}
    </ol>
  );
};
