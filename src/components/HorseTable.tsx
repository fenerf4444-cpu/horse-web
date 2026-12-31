import React, { useState } from 'react';
import { X } from 'lucide-react';
import { Course, courseScore, DISTANCES, verdictOf } from '../data/aptitude';
import { usualGoing } from '../data/weather';
import type { HorseProfile, SurfaceType } from '../types/game';
import { portraitOf } from './horsePortraits';

const SURFACE: [SurfaceType, string][] = [['turf', 'Çim'], ['dirt', 'Kum'], ['synthetic', 'Sentetik']];
const SKY = [
  { key: 'dry', label: 'Kuru', going: 'iyi', weather: 'sunny' },
  { key: 'damp', label: 'Nemli', going: 'nemli', weather: 'overcast' },
  { key: 'wet', label: 'Yağışlı', going: 'islak', weather: 'light_rain' },
  { key: 'mud', label: 'Çamur', going: 'agir', weather: 'heavy_rain' },
  { key: 'snow', label: 'Kar', going: usualGoing('snow'), weather: 'snow' },
] as const;
const BREEDS = [['', 'Hepsi'], ['ingiliz', 'İngiliz'], ['arap', 'Arap']] as const;

interface Props {
  horses: HorseProfile[];
  horseId: string;
  /** The race being entered; the table opens on its course. */
  race?: { surface: SurfaceType; distanceMeters: number; weather?: Course['weather']; going?: Course['going'] };
  onPick: (id: string) => void;
  onClose: () => void;
}

function Chips<T extends string | number>({ label, items, value, onChange }: { label: string; items: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="ht-chips" role="radiogroup" aria-label={label}>
      <span>{label}</span>
      {items.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

/** Every horse lined up for one course: who suits it best, and why. */
export const HorseTable: React.FC<Props> = ({ horses, horseId, race, onPick, onClose }) => {
  const nearest = DISTANCES.reduce((a, b) => (Math.abs(b - (race?.distanceMeters ?? 1600)) < Math.abs(a - (race?.distanceMeters ?? 1600)) ? b : a));
  const [surface, setSurface] = useState<SurfaceType>(race?.surface ?? 'turf');
  const [meters, setMeters] = useState(nearest);
  const [sky, setSky] = useState<(typeof SKY)[number]['key']>(
    () => SKY.find((s) => (race?.weather === 'snow' ? s.key === 'snow' : s.going === race?.going))?.key ?? 'dry');
  const [breed, setBreed] = useState('');
  const { going, weather } = SKY.find((s) => s.key === sky)!;
  const course: Course = { surface, meters, going, weather };
  const rows = horses
    .filter((h) => !breed || h.morphology.breed === breed)
    .map((h) => ({ h, score: courseScore(h, course) }))
    .sort((a, b) => b.score - a.score);
  const top = rows[0]?.score ?? 0;

  return (
    <div className="ht" role="dialog" aria-label="At tablosu">
      <header>
        <b>Bu piste kim uygun?</b>
        <button type="button" className="clay-btn-cream clay-press" onClick={onClose} aria-label="Kapat"><X size={20} /></button>
      </header>
      <div className="ht-filters">
        <Chips label="Pist" items={SURFACE} value={surface} onChange={setSurface} />
        <Chips label="Mesafe" items={DISTANCES.map((d) => [d, `${d}`] as const)} value={meters} onChange={setMeters} />
        <Chips label="Hava" items={SKY.map((s) => [s.key, s.label] as const)} value={sky} onChange={setSky} />
        <Chips label="Irk" items={BREEDS} value={breed} onChange={setBreed} />
      </div>
      <ol>
        {rows.map(({ h, score }, i) => {
          const why = verdictOf(h, course);
          const fit = Math.max(1, Math.round(100 - (top - score) * 3));
          return (
            <li key={h.id}>
              <button type="button" aria-pressed={h.id === horseId} className={i < 3 ? `top top${i + 1}` : ''} onClick={() => onPick(h.id)}>
                <span className="ht-no">{i + 1}</span>
                <img src={portraitOf(h.id)} alt="" loading="lazy" width={56} height={56} />
                <span className="ht-who">
                  <b>{h.silks && <i style={{ background: `linear-gradient(135deg, ${h.silks.primary} 50%, ${h.silks.secondary} 50%)` }} />}{h.fullName ?? h.name}</b>
                  <span className="ht-why"><em className="good">+ {why.good}</em><em className="bad">− {why.bad}</em></span>
                  <span className="ht-bar"><i style={{ width: `${Math.max(6, fit)}%` }} /></span>
                </span>
                <span className="ht-score">{fit}<small>uyum</small></span>
              </button>
            </li>
          );
        })}
      </ol>
      <p>Uyum, bu koşuda listenin birincisine göre yakınlıktır. Oyunun tahminidir.</p>
    </div>
  );
};
