import React, { useEffect, useState } from 'react';
import { Pause, Zap } from 'lucide-react';
import type { HudSnapshot, RaceControllerHandle } from './RaceCanvas3D';
import { count } from '../utils/metrics';

/** What a new player sees first: one button to the gates. */
export function FirstRaceOffer({ onRace, onSkip }: { onRace: () => void; onSkip: () => void }) {
  return (
    <div className="absolute inset-0 z-30 bg-[#0d1c38]/70 flex flex-col items-center justify-center gap-4 p-6 text-center">
      <img src="./brand/horsefun.webp" alt="horsefun" className="w-[min(70vw,360px)] short:w-[180px]" />
      <p className="max-w-xs text-base font-bold text-white drop-shadow">Son düzlük. Üçüncüsün. Tek tuşla atağa kalk.</p>
      <button type="button" onClick={onRace} className="min-h-[64px] px-10 clay-cushion-amber font-display-turf text-3xl font-black tracking-wide">
        HEMEN YARIŞ
      </button>
      <button type="button" onClick={onSkip} className="min-h-[44px] px-4 text-sm font-bold text-sky-100 underline underline-offset-4">
        Menüye geç
      </button>
    </div>
  );
}

interface HudProps {
  hud: HudSnapshot;
  controllerRef: React.MutableRefObject<RaceControllerHandle | null>;
  onPause: () => void;
  onCareer: () => void;
  onDaily: () => void;
  onMenu: () => void;
}

/** The whole screen of the first race: place, metres left and the one button. */
export function FirstRaceHud({ hud, controllerRef, onPause, onCareer, onDaily, onMenu }: HudProps) {
  const [gone, setGone] = useState(false);
  const [over, setOver] = useState(false);
  const home = hud.phase === 'cooldown' || hud.phase === 'finished';

  useEffect(() => {
    if (!home) return;
    count('first_finish');
    // A moment to watch the horses pass the post before the card covers them
    const t = window.setTimeout(() => setOver(true), 2600);
    return () => window.clearTimeout(t);
  }, [home]);

  const attack = () => {
    controllerRef.current?.triggerSprint();
    count('first_go');
    setGone(true);
  };

  if (over) {
    const won = hud.rank === 1;
    return (
      <div className="absolute inset-0 z-30 bg-[#0d1c38]/70 flex items-center justify-center p-4">
        <div className="anim-modal-enter w-full max-w-sm max-h-full overflow-y-auto clay-card p-5 flex flex-col gap-2.5 text-center">
          <h2 className="font-display-turf text-4xl font-black italic text-slate-900">{won ? 'Kazandın!' : `${hud.rank}. oldun`}</h2>
          <p className="text-sm font-semibold text-slate-600">
            {won ? 'Sırada kendi atın ve kendi hikâyen var.' : 'Bir dahakine biraz daha erken ya da geç bas. Sırada kendi hikâyen var.'}
          </p>
          <button type="button" onClick={onCareer} className="min-h-[52px] clay-cushion-amber font-extrabold text-base">Kariyere başla</button>
          <button type="button" onClick={onDaily} className="min-h-[48px] clay-btn-emerald clay-press font-extrabold text-sm">Günün Koşusu</button>
          <button type="button" onClick={onMenu} className="min-h-[44px] clay-btn-cream clay-press font-extrabold text-sm">Ana menü</button>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-between p-3 pointer-events-none">
      <div className="flex items-start justify-between gap-2">
        <div className="clay-card px-4 py-2 font-display-turf font-black italic text-2xl text-slate-900 tabular-nums">
          {hud.rank}. · {Math.max(0, Math.ceil(hud.remainingMeters))} m
        </div>
        <button type="button" onClick={onPause} aria-label="Duraklat" className="pointer-events-auto min-w-[44px] min-h-[44px] clay-btn-cream clay-press flex items-center justify-center">
          <Pause className="w-5 h-5" />
        </button>
      </div>
      {!home && (
        <div className="self-end flex flex-col items-center gap-2 pb-3 pr-2">
          {gone ? (
            <p className="px-5 py-2 rounded-full clay-card-dark text-lg font-black text-white">Hadi, hadi!</p>
          ) : (
            <>
              <p className="px-4 py-1.5 rounded-full clay-card-dark text-sm font-bold text-white">Hazır olunca bas</p>
              <button
                type="button"
                onPointerDown={attack}
                // A key press on the focused button arrives as a click without a pointer
                onClick={(e) => e.detail === 0 && attack()}
                className="pointer-events-auto select-none touch-none min-h-[96px] min-w-[200px] px-8 clay-cushion-amber anim-clay-pulse font-display-turf text-4xl font-black tracking-wide flex items-center justify-center gap-2"
              >
                <Zap className="w-8 h-8 fill-current" />
                ATAK!
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
