import React from 'react';
import { ANNOUNCER_LANGUAGES } from '../engine/announcer/phrases';
import { GameSettings } from '../types/game';

type Level = 'raceVolume' | 'crowdVolume' | 'announcerVolume' | 'musicVolume';

const LEVELS: [Level, string][] = [
  ['raceVolume', 'Yarış sesi'],
  ['crowdVolume', 'Tribün'],
  ['announcerVolume', 'Spiker sesi'],
  ['musicVolume', 'Müzik'],
];

/** Everything that is heard, on one small card. Every change is kept for the next visit by whoever owns the settings. */
export const SoundPanel: React.FC<{ settings: GameSettings; onChange: (next: GameSettings) => void }> = ({ settings, onChange }) => (
  <div className="clay-card-soft w-full p-3 rounded-2xl flex flex-col gap-1 text-left text-slate-800">
    {LEVELS.map(([key, label]) => {
      const off = key === 'announcerVolume' && !settings.commentaryEnabled;
      return (
        <label key={key} className={`min-h-[44px] grid grid-cols-[92px_1fr_38px] items-center gap-2 text-sm font-bold ${off ? 'opacity-45' : ''}`}>
          <span>{label}</span>
          <input
            type="range" min={0} max={1} step={0.05} value={settings[key]} disabled={off}
            onChange={(e) => onChange({ ...settings, [key]: Number(e.target.value) })}
            className="w-full h-11 accent-amber-500"
          />
          <span className="text-right tabular-nums">{Math.round(settings[key] * 100)}</span>
        </label>
      );
    })}
    <button
      type="button" role="switch" aria-checked={settings.commentaryEnabled}
      onClick={() => onChange({ ...settings, commentaryEnabled: !settings.commentaryEnabled })}
      className="min-h-[48px] flex items-center justify-between gap-3 text-sm font-bold"
    >
      <span>Spiker anlatsın</span>
      <span className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${settings.commentaryEnabled ? 'bg-emerald-600' : 'bg-slate-400'}`}>
        <i className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white transition-transform ${settings.commentaryEnabled ? 'translate-x-5' : ''}`} />
      </span>
    </button>
    {settings.commentaryEnabled && (
      <div role="radiogroup" aria-label="Spikerin dili" className="grid grid-cols-3 gap-1">
        {ANNOUNCER_LANGUAGES.map((l) => (
          <button
            key={l.id} type="button" role="radio" aria-checked={settings.announcerLanguage === l.id}
            onClick={() => onChange({ ...settings, announcerLanguage: l.id })}
            className={`min-h-[44px] rounded-xl text-sm font-bold ${settings.announcerLanguage === l.id ? 'bg-amber-400 text-slate-900' : 'text-slate-700'}`}
          >
            {l.label}
          </button>
        ))}
      </div>
    )}
  </div>
);
