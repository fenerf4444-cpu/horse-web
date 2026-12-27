import React from 'react';
import { mapPoint, PROVINCE_BORDERS, RACING_PROVINCES, TURKEY_LAND } from '../data/turkeyMap';
import './turkeyMap.css';

export interface MapCity {
  id: string;
  name: string;
  lat: number;
  lon: number;
  wins: number;
  dimmed: boolean;
}

const VIEW = { x: -14, y: -66, w: 1028, h: 566 };
/** Where each name stands, in map units: clear of the neighbours, with a line back to the course itself. */
const LABEL_AT: Record<string, [number, number]> = {
  veliefendi: [88, 10], final_arena: [284, -22], kartepe: [420, 62], osmangazi: [160, 238], ankara: [420, 160],
  sirinyer: [86, 356], antalya: [250, 456], yesiloba: [446, 436], sanliurfa: [672, 440], elazig: [668, 196], diyarbakir: [842, 352],
  kapadokya: [520, 300], trabzon: [700, 40], erzurum: [840, 116], van: [946, 214], edirne: [18, -28], bodrum: [110, 440],
};
const WINS_TO_MASTER = 10;

const place = (x: number, y: number) => ({ left: `${((x - VIEW.x) / VIEW.w) * 100}%`, top: `${((y - VIEW.y) / VIEW.h) * 100}%` });

export const TurkeyMap: React.FC<{ cities: MapCity[]; selectedId: string; onSelect: (id: string) => void }> = ({ cities, selectedId, onSelect }) => (
  <div className="tmap" style={{ aspectRatio: `${VIEW.w} / ${VIEW.h}` }}>
    <svg viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} aria-hidden="true">
      <path d={TURKEY_LAND} className="shore" />
      <path d={TURKEY_LAND} className="land" />
      {Object.entries(RACING_PROVINCES).map(([id, d]) => (
        <path key={id} d={d} className={`home ${id === selectedId || (id === 'veliefendi' && selectedId === 'final_arena') ? 'on' : ''}`} />
      ))}
      <path d={PROVINCE_BORDERS} className="borders" />
      <path d={TURKEY_LAND} className="coast" />
      <text x="560" y="2">Karadeniz</text>
      <text x="30" y="430" transform="rotate(-62 30 430)">Ege</text>
      <text x="560" y="488">Akdeniz</text>
      {cities.map((c) => {
        const p = mapPoint(c.lat, c.lon);
        const [x, y] = LABEL_AT[c.id] ?? [p.x, p.y - 40];
        return (
          <g key={c.id} className={c.id === selectedId ? 'pin on' : 'pin'}>
            <path d={`M${p.x} ${p.y}L${x} ${y}`} />
            <circle cx={p.x} cy={p.y} r="8" />
          </g>
        );
      })}
    </svg>
    {cities.map((c) => {
      const p = mapPoint(c.lat, c.lon);
      const [x, y] = LABEL_AT[c.id] ?? [p.x, p.y - 40];
      return (
        <button
          key={c.id} type="button" style={place(x, y)} aria-pressed={c.id === selectedId} onClick={() => onSelect(c.id)}
          className={`${c.id === selectedId ? 'on' : ''} ${c.dimmed ? 'dim' : ''} ${c.wins >= WINS_TO_MASTER ? 'won' : ''}`}
        >
          {c.name}
          {c.wins > 0 && <b>{c.wins >= WINS_TO_MASTER ? '★' : c.wins}</b>}
        </button>
      );
    })}
  </div>
);
