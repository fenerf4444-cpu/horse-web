import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { playUiSound } from '../engine/AudioEngine';
import { DEFAULT_KEY_BINDINGS } from '../engine/SaveGameManager';
import type { GameSettings, KeyBindingConfig } from '../types/game';
import { showPrivacyChoices, useAds } from '../utils/ads';
import { OnBack } from '../utils/backStack';
import { ControlsPanel, RaceViewPanel } from './ControlsPanel';
import { Card, Choice, Slider, Switch } from './settingsBits';
import { SoundPanel } from './SoundPanel';
import './settings.css';

const TABS = [['ride', 'Sürüş'], ['picture', 'Görüntü'], ['sound', 'Ses'], ['game', 'Oyun']] as const;
type Tab = (typeof TABS)[number][0];

const KEYS: [keyof KeyBindingConfig, string][] = [
  ['steerLeft', 'Sola'], ['steerRight', 'Sağa'], ['rhythm', 'Sür'], ['rein', 'Dizgin'], ['sprint', 'Kamçı'], ['ease', 'Tempo tut'], ['camera', 'Kamera'],
];
const keyName = (code: string) => (code === 'Space' ? 'Boşluk' : code.startsWith('Shift') ? 'Shift' : code.replace(/^(Key|Digit|Arrow)/, ''));
/** A phone has no keys to assign. */
const HAS_KEYS = window.matchMedia('(any-hover: hover) and (any-pointer: fine)').matches;

interface Props {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onGuide: () => void;
  onBack: () => void;
}

export const SettingsScreen: React.FC<Props> = ({ settings, onChange, onGuide, onBack }) => {
  const [tab, setTab] = useState<Tab>('ride');
  const [asking, setAsking] = useState<keyof KeyBindingConfig | null>(null);
  const { privacyChoices } = useAds();
  const set = (part: Partial<GameSettings>) => onChange({ ...settings, ...part });
  const keys: KeyBindingConfig = { ...DEFAULT_KEY_BINDINGS, ...(settings.keyBindings ?? {}) };
  const leave = () => { playUiSound('back', settings.masterVolume, false); onBack(); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!asking) {
        if (e.code === 'Escape') leave();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') set({ keyBindings: { ...keys, [asking]: e.code } });
      setAsking(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  return (
    <div className="st clay-screen-bg">
      <OnBack run={leave} />
      <header className="st-top">
        <button type="button" className="clay-btn-cream clay-press" onClick={leave} aria-label="Geri"><ArrowLeft size={22} /></button>
        <h1>Ayarlar</h1>
        <div className="st-tabs" role="tablist">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { playUiSound('tab', settings.masterVolume, false); setTab(id); }}>{label}</button>
          ))}
        </div>
      </header>
      <main className="st-body" key={tab}>
        <div>
          {tab === 'ride' && (
            <>
              <ControlsPanel settings={settings} onChange={onChange} onGuide={onGuide} />
              <Card title="Dokunuş">
                <Slider label="Hassaslık" min={0.6} max={1.6} step={0.1} value={settings.joystickSensitivity} shown={settings.joystickSensitivity.toFixed(1).replace('.', ',')} onChange={(joystickSensitivity) => set({ joystickSensitivity })} />
                <Switch label="Titreşim" on={settings.vibrationEnabled} onChange={(vibrationEnabled) => set({ vibrationEnabled })} />
                <Switch label="Kamera sarsıntısını azalt" on={settings.reducedCameraMotion} onChange={(reducedCameraMotion) => set({ reducedCameraMotion })} />
              </Card>
              {HAS_KEYS && (
                <div className="st-wide">
                  <Card title="Klavye">
                    <div className="st-keys">
                      {KEYS.map(([key, label]) => (
                        <button key={key} type="button" aria-pressed={asking === key} onClick={() => setAsking(asking === key ? null : key)}>{label}<b>{asking === key ? 'Tuşa bas' : keyName(keys[key])}</b></button>
                      ))}
                    </div>
                    <button type="button" className="st-plain" onClick={() => { setAsking(null); set({ keyBindings: { ...DEFAULT_KEY_BINDINGS } }); }}>Tuşları ilk haline döndür</button>
                  </Card>
                </div>
              )}
            </>
          )}
          {tab === 'picture' && (
            <>
              <Card title="Görüntü">
                <Choice label="Kalite" value={settings.graphicsQuality} options={[['low', 'Hafif'], ['medium', 'Orta'], ['high', 'Yüksek'], ['ultra', 'En iyi']]} onPick={(graphicsQuality) => set({ graphicsQuality })} />
                <Switch label="Akıcılığı koru" note="Telefon zorlanınca görüntü kendiliğinden hafifler." on={settings.adaptiveResolution} onChange={(adaptiveResolution) => set({ adaptiveResolution })} />
                <Choice label="Yarış ışığı" value={settings.cinematicSky === false ? 'real' : 'film'} options={[['film', 'Film gibi'], ['real', 'Gerçek hava']]} onPick={(v) => set({ cinematicSky: v === 'film' })} />
                <Choice label="Renk körlüğü" value={settings.colorBlindPalette ?? 'none'} options={[['none', 'Kapalı'], ['deuteranopia', 'Kırmızı, yeşil'], ['tritanopia', 'Mavi, sarı']]} onPick={(colorBlindPalette) => set({ colorBlindPalette })} />
              </Card>
              <RaceViewPanel settings={settings} onChange={onChange} />
            </>
          )}
          {tab === 'sound' && <SoundPanel settings={settings} onChange={onChange} />}
          {tab === 'game' && (
            <>
              <Card title="Yarış akışı">
                <Switch label="Sinematik geçişler" note="Açılış, at tanıtımı ve bitiş sahneleri" on={settings.cinematicOvertakes} onChange={(cinematicOvertakes) => set({ cinematicOvertakes })} />
                <Switch label="Jokeyler laf atsın" on={settings.banterEnabled} onChange={(banterEnabled) => set({ banterEnabled })} />
                <Switch label="Kariyerde sonraki yarışa geç" on={settings.autoAdvanceCareer} onChange={(autoAdvanceCareer) => set({ autoAdvanceCareer })} />
                <Switch label="Yarıştan önce sürüşü anlat" note="Oyunu her açışında ilk yarıştan önce" on={settings.rideGuide !== false} onChange={(rideGuide) => set({ rideGuide })} />
              </Card>
              <Card title="Hakkında">
                <p>horsefun bağımsız bir oyundur, Türkiye Jokey Kulübü ile bağlantısı yoktur. Program ve AGF bilgileri TJK’nin herkese açık bülteninden, harita Natural Earth’ten alınır. Pistlerin biçimi © OpenStreetMap katkıcıları ve Copernicus Sentinel verilerinden çıkarıldı. Seyirciler: Made with Crayon Humans by Crayon (CC BY 4.0), değiştirilerek kullanıldı. Atların kas kabartması: “1801005 - Ping Pong”, Arty Lobster, Sketchfab (CC BY 4.0), değiştirilerek kullanıldı.</p>
                {privacyChoices && <button type="button" className="st-plain" onClick={() => void showPrivacyChoices()}>Reklam ve gizlilik izinleri</button>}
              </Card>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
