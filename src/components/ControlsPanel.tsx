import React from 'react';
import { GameSettings } from '../types/game';
import { askForTilt, canTilt } from '../utils/tilt';

const Choice = <T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (v: T) => void }) => (
  <div role="radiogroup" aria-label={label} className="flex flex-col gap-1">
    <span className="text-sm font-bold">{label}</span>
    <span className="grid gap-1" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map(([id, text]) => (
        <button
          key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onPick(id)}
          className={`min-h-[44px] px-1 rounded-xl text-sm font-bold ${value === id ? 'bg-amber-400 text-slate-900' : 'bg-white/60 text-slate-700'}`}
        >
          {text}
        </button>
      ))}
    </span>
  </div>
);

const HOW = {
  buttons: 'Dört tuş: Bastır, İt, Rahat, Topla. Seçtiğin tempo sürer. Üstündeki halka kapanırken aynı tuşa dokun; üst üste üç doğru dokunuş halkayı doldurur, at derin nefes alıp hızlanır.',
  gauge: 'Yetenek isteyen sürüş. Basılı tut, çubuk dolar; altın pencerede bırak. Pencerenin yeri doğru tempoyu gösterir: tam isabet atı hızlandırır, üst üste üçü derin nefes aldırır. Kısa ya da geç bırakırsan nefes yanar.',
  rhythm: 'Halka kapanınca Sür’e dokun. Ritmi tutan daha hızlı gider, atı da daha iyi nefes alır.',
} as const;

/** How the horse is ridden. The same card is in the settings and in the pause menu, and takes effect at once. */
export const ControlsPanel: React.FC<{ settings: GameSettings; onChange: (next: GameSettings) => void }> = ({ settings, onChange }) => {
  const set = (part: Partial<GameSettings>) => onChange({ ...settings, ...part });
  return (
    <div className="clay-card-soft w-full p-3 rounded-2xl flex flex-col gap-2.5 text-left text-slate-800">
      <Choice label="Tempo" value={settings.tempoControl} options={[['buttons', 'Tuşlarla'], ['rhythm', 'Ritimle'], ['gauge', 'Çubukla']]} onPick={(tempoControl) => set({ tempoControl })} />
      <p className="text-[13px] font-medium text-slate-600 leading-snug -mt-1">{HOW[settings.tempoControl]}</p>
      <Choice
        label="Yön" value={settings.steerControl}
        options={[['buttons', 'Tuşlar'], ['drag', 'Kaydırma'], ...(canTilt() ? [['tilt', 'Eğme'] as const] : [])]}
        onPick={async (steerControl) => { if (steerControl !== 'tilt' || (await askForTilt())) set({ steerControl }); }}
      />
      <Choice label="Tuş boyu" value={settings.buttonScale} options={[[0.85, 'Küçük'], [1, 'Normal'], [1.15, 'Büyük']]} onPick={(buttonScale) => set({ buttonScale })} />
      <Choice label="Tempo tuşları" value={settings.leftHandedMobile ? 'left' : 'right'} options={[['right', 'Sağda'], ['left', 'Solda']]} onPick={(side) => set({ leftHandedMobile: side === 'left' })} />
      <Choice label="Koşu sırası şeridi" value={settings.orderStrip ? 'on' : 'off'} options={[['on', 'Göster'], ['off', 'Gizle']]} onPick={(v) => set({ orderStrip: v === 'on' })} />
      <Choice label="Biniciler üstünde isimler" value={settings.nameTags !== false ? 'on' : 'off'} options={[['on', 'Göster'], ['off', 'Gizle']]} onPick={(v) => set({ nameTags: v === 'on' })} />
      <Choice label="Spikerin sözleri ekranda" value={settings.callerText !== false ? 'on' : 'off'} options={[['on', 'Göster'], ['off', 'Gizle']]} onPick={(v) => set({ callerText: v === 'on' })} />
    </div>
  );
};
