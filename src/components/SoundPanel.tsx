import React from 'react';
import { ANNOUNCER_LANGUAGES } from '../engine/announcer/phrases';
import { GameSettings } from '../types/game';
import { Card, Choice, Slider, Switch } from './settingsBits';
import './settings.css';

type Level = 'masterVolume' | 'raceVolume' | 'crowdVolume' | 'announcerVolume' | 'musicVolume';

const LEVELS: [Level, string][] = [
  ['masterVolume', 'Genel ses'],
  ['raceVolume', 'Yarış sesi'],
  ['crowdVolume', 'Tribün'],
  ['announcerVolume', 'Spiker'],
  ['musicVolume', 'Müzik'],
];

/** Everything that is heard, on one card. Every change is kept for the next visit by whoever owns the settings. */
export const SoundPanel: React.FC<{ settings: GameSettings; onChange: (next: GameSettings) => void }> = ({ settings, onChange }) => (
  <Card title="Ses">
    <div>
      {LEVELS.map(([key, label]) => (
        <Slider key={key} label={label} value={settings[key]} shown={String(Math.round(settings[key] * 100))} off={key === 'announcerVolume' && !settings.commentaryEnabled} onChange={(v) => onChange({ ...settings, [key]: v })} />
      ))}
    </div>
    <Switch label="Spiker anlatsın" on={settings.commentaryEnabled} onChange={(commentaryEnabled) => onChange({ ...settings, commentaryEnabled })} />
    {settings.commentaryEnabled && <Choice label="Spikerin dili" value={settings.announcerLanguage} options={ANNOUNCER_LANGUAGES.map((l) => [l.id, l.label] as const)} onPick={(announcerLanguage) => onChange({ ...settings, announcerLanguage })} />}
  </Card>
);
