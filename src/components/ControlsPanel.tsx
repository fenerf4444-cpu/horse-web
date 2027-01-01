import React from 'react';
import { GameSettings } from '../types/game';
import { askForTilt, canTilt } from '../utils/tilt';
import { Card, Choice, Switch } from './settingsBits';
import './settings.css';

const HOW = {
  buttons: 'Dört tuş: Bastır, İt, Rahat, Topla. Seçtiğin tempo sürer. Halka kapanırken seçili tuşa dokun.',
  rhythm: 'Tek tuş: halka kapanırken Sür’e dokun. Son düzlükte atak için Sür’ü basılı tut.',
  gauge: 'Tek çubuk: basılı tut, altın pencerede bırak. Son düzlükte atak için ağzına kadar doldur.',
} as const;

type Props = { settings: GameSettings; onChange: (next: GameSettings) => void };

/** How the horse is ridden. The same card is in the settings and in the pause menu, and takes effect at once. */
export const ControlsPanel: React.FC<Props & { onGuide?: () => void }> = ({ settings, onChange, onGuide }) => {
  const set = (part: Partial<GameSettings>) => onChange({ ...settings, ...part });
  return (
    <Card title="Sürüş">
      <Choice
        label="Tempo" value={settings.tempoControl} options={[['buttons', 'Tuşlarla'], ['rhythm', 'Ritimle'], ['gauge', 'Çubukla']]} onPick={(tempoControl) => set({ tempoControl })}
        note={`${HOW[settings.tempoControl]} Üçü de aynı gücü verir, üst üste üç isabet atı derin nefes aldırır. Oyun her açılışta Tuşlarla başlar.`}
      />
      {onGuide && <button type="button" className="st-plain" onClick={onGuide}>Nasıl sürülür, göster</button>}
      <Choice
        label="Yön" value={settings.steerControl}
        options={[['buttons', 'Tuşlar'], ['drag', 'Kaydırma'], ...(canTilt() ? [['tilt', 'Eğme'] as const] : [])]}
        onPick={async (steerControl) => { if (steerControl !== 'tilt' || (await askForTilt())) set({ steerControl }); }}
      />
      <Choice label="Tuş boyu" value={settings.buttonScale} options={[[0.85, 'Küçük'], [1, 'Normal'], [1.15, 'Büyük']]} onPick={(buttonScale) => set({ buttonScale })} />
      <Choice label="Tempo tuşları" value={settings.leftHandedMobile ? 'left' : 'right'} options={[['right', 'Sağda'], ['left', 'Solda']]} onPick={(side) => set({ leftHandedMobile: side === 'left' })} />
    </Card>
  );
};

/** What is written over the picture of the race. */
export const RaceViewPanel: React.FC<Props> = ({ settings, onChange }) => {
  const set = (part: Partial<GameSettings>) => onChange({ ...settings, ...part });
  return (
    <Card title="Yarış ekranında">
      <Switch label="Koşu sırası şeridi" on={!!settings.orderStrip} onChange={(orderStrip) => set({ orderStrip })} />
      {settings.orderStrip && (
        <Choice
          label="Yatayda görünümü" value={settings.fieldView ?? 'top'} options={[['top', 'Üstte atlar'], ['side', 'Sağda liste']]} onPick={(fieldView) => set({ fieldView })}
          note="Üstte: bütün atlar yandan, ekranın en üstünde. Sağda: isim listesi, tempo tuşlarının tam üstünde."
        />
      )}
      <Switch label="Biniciler üstünde isimler" on={settings.nameTags !== false} onChange={(nameTags) => set({ nameTags })} />
      <Switch label="Spikerin sözleri" on={settings.callerText !== false} onChange={(callerText) => set({ callerText })} />
      <Switch label="Büyük yazı" on={settings.hudTextScale === 'large'} onChange={(on) => set({ hudTextScale: on ? 'large' : 'normal' })} />
    </Card>
  );
};
