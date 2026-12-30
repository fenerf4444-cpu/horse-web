import React, { useEffect, useRef } from 'react';
import type { GaugeQuality } from '../engine/gauge';
import type { RaceControllerHandle } from './RaceCanvas3D';
import './strokeBar.css';

const WORDS: Record<GaugeQuality, string> = { perfect: 'Tam isabet', good: 'İyi', short: 'Kısa', late: 'Geç' };

interface Props {
  controllerRef: React.MutableRefObject<RaceControllerHandle | null>;
  /** In the stalls: the same thumb sends the horse out. */
  waiting: boolean;
  racing: boolean;
  stroke: { seq: number; quality: GaugeQuality; run: number } | null;
  /** Good strokes in a row towards a deep breath (0-3), and how much of the breath is left (0-1). */
  ring: number;
  deep: number;
  onStart: () => void;
}

/** Hold to fill, let go in the gold. The whole column under the thumb is the button, so nobody has to look for it. */
export const StrokeBar: React.FC<Props> = ({ controllerRef, waiting, racing, stroke, ring, deep, onStart }) => {
  const bar = useRef<HTMLButtonElement | null>(null);
  // Drawn with every frame of the race, not with the slower HUD
  useEffect(() => {
    if (!racing) return;
    let id = 0;
    const draw = () => {
      const g = controllerRef.current?.gauge();
      const el = bar.current;
      if (g && el) {
        el.style.setProperty('--fill', (g.fill / 100).toFixed(4));
        el.style.setProperty('--low', `${(g.middle - g.half).toFixed(2)}%`);
        el.style.setProperty('--high', `${(g.half * 2).toFixed(2)}%`);
        const off = g.fill - g.middle;
        el.dataset.now = !g.held ? 'rest' : Math.abs(off) <= g.half ? 'gold' : off > 0 ? 'over' : 'fill';
      }
      id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [racing, controllerRef]);
  const hold = (on: boolean) => controllerRef.current?.setPush(on);
  useEffect(() => () => hold(false), []);

  return (
    <div className={`sb ${deep > 0 ? 'sb-deep' : ''}`}>
      {stroke && racing && <b key={stroke.seq} className={`sb-word sb-${stroke.quality}`}>{WORDS[stroke.quality]}{(stroke.quality === 'perfect' || stroke.quality === 'good') && stroke.run > 1 ? ` x${stroke.run}` : ''}</b>}
      <span className="sb-dots" aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} className={deep > 0 ? (deep > (n - 1) / 3 ? 'on' : '') : ring >= n ? 'on' : ''} />)}</span>
      <button
        ref={bar} type="button" className={waiting ? 'sb-gate' : ''} aria-label={waiting ? 'Çık' : 'Basılı tut, altın pencerede bırak'}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (waiting) return onStart();
          e.currentTarget.setPointerCapture(e.pointerId);
          hold(true);
        }}
        onPointerUp={() => hold(false)} onPointerCancel={() => hold(false)} onLostPointerCapture={() => hold(false)} onContextMenu={(e) => e.preventDefault()}
      >
        <span className="sb-tube">
          <i className="sb-run" />
          <i className="sb-gold" />
        </span>
        <em>{waiting ? 'Çık!' : 'Tut, bırak'}</em>
      </button>
    </div>
  );
};
