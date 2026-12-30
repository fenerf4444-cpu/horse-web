/** Screens on their own, for a look without the way there: `ui.html?guide=buttons|rhythm|gauge` or `ui.html?settings`. */
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/fonts';
import '../../src/index.css';
import { RideGuide } from '../../src/components/RideGuide';
import { SettingsScreen } from '../../src/components/SettingsScreen';
import { createDefaultSettings } from '../../src/engine/SaveGameManager';
import type { GameSettings, TempoControl } from '../../src/types/game';

const q = new URLSearchParams(location.search);
const Page = () => {
  const [settings, setSettings] = useState<GameSettings>({ ...createDefaultSettings(), tempoControl: (q.get('guide') ?? 'buttons') as TempoControl });
  return q.has('settings')
    ? <SettingsScreen settings={settings} onChange={setSettings} onGuide={() => {}} onBack={() => {}} />
    : <RideGuide settings={settings} cta="Yarışa gir" onDone={() => {}} onBack={() => {}} onNever={() => {}} />;
};
createRoot(document.getElementById('root')!).render(<Page />);
