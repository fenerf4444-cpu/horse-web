import React, { useMemo } from 'react';
import { HudSnapshot } from './RaceCanvas3D';

const W = 100;
const PAD = 7;
/** The field is a few lengths long on a lap of a mile: gaps to the player are drawn this much wider so the dots come apart. */
const SPREAD = 9;

/** The course from above with every horse on it. The long side always lies flat, so it takes little room. */
export const TrackMap: React.FC<{ outline: HudSnapshot['minimapOutline']; runners: HudSnapshot['runners']; rivalId?: string; finish: number; distance: number; children?: React.ReactNode }> = ({ outline, runners, rivalId, finish, distance, children }) => {
  const plan = useMemo(() => {
    if (outline.length < 3) return null;
    const xs = outline.map((p) => p.x);
    const zs = outline.map((p) => p.z);
    const wide = Math.max(...xs) - Math.min(...xs) >= Math.max(...zs) - Math.min(...zs);
    const flat = (p: { x: number; z: number }) => (wide ? { a: p.x, b: p.z } : { a: p.z, b: -p.x });
    const pts = outline.map(flat);
    const minA = Math.min(...pts.map((p) => p.a));
    const minB = Math.min(...pts.map((p) => p.b));
    const k = (W - PAD * 2) / (Math.max(...pts.map((p) => p.a)) - minA);
    const at = (p: { x: number; z: number }) => {
      const q = flat(p);
      return { x: PAD + (q.a - minA) * k, y: PAD + (q.b - minB) * k };
    };
    const post = at(outline[finish] ?? outline[0]);
    const next = at(outline[(finish + 1) % outline.length]);
    const len = Math.hypot(next.x - post.x, next.y - post.y) || 1;
    const nx = (-(next.y - post.y) / len) * 5;
    const ny = ((next.x - post.x) / len) * 5;
    // Outline points are evenly spaced along the course, so distance to the post is a count of points.
    const lap = outline.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - outline[i].x, p.z - outline[i].z), 0);
    const steps = outline.length - 1;
    const along = (progress: number) => {
      const s = (((finish - ((1 - progress) * distance * steps) / lap) % steps) + steps) % steps;
      const i = Math.floor(s);
      const a = at(outline[i]);
      const b = at(outline[i + 1]);
      return { x: a.x + (b.x - a.x) * (s - i), y: a.y + (b.y - a.y) * (s - i) };
    };
    return { along, wire: `M${post.x + nx} ${post.y + ny}L${post.x - nx} ${post.y - ny}`, path: `M${outline.map((p) => { const q = at(p); return `${q.x.toFixed(1)} ${q.y.toFixed(1)}`; }).join('L')}Z`, h: PAD * 2 + (Math.max(...pts.map((p) => p.b)) - minB) * k };
  }, [outline, finish, distance]);
  if (!plan) return null;
  const home = runners.find((r) => r.isPlayer)?.progress ?? 0;
  const widest = 360 / distance;
  // The player is drawn last, over everybody else.
  const order = [...runners].sort((a, b) => Number(a.isPlayer) - Number(b.isPlayer) || b.rank - a.rank);
  return (
    <div className="lrh-map">
    <svg viewBox={`0 0 ${W} ${plan.h.toFixed(1)}`} role="img" aria-label="Pist haritası">
      <path d={plan.path} className="bed" />
      <path d={plan.path} className="way" />
      <path d={plan.wire} className="wire" />
      {order.map((r) => {
        const p = plan.along(r.isPlayer ? home : home + Math.max(-widest, Math.min(widest, (r.progress - home) * SPREAD)));
        return <circle key={r.id} cx={p.x} cy={p.y} r={r.isPlayer ? 4.8 : 3.3} fill={r.isPlayer ? '#ffc52e' : r.silkColor} className={r.isPlayer ? 'me' : r.id === rivalId ? 'dare' : ''} />;
      })}
    </svg>
    {children}
    </div>
  );
};
