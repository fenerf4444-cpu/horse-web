import React from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react';
import { ReplayControls, ReplayHud as ReplayState } from '../engine/ReplayStage';
import { CameraMode } from '../types/game';
import { formatRaceTime } from '../utils/timeFormat';
import './replayHud.css';

const SPEEDS: { value: number | null; label: string }[] = [
  { value: null, label: 'Oto' },
  { value: 0.08, label: 'Ultra ağır' },
  { value: 0.25, label: 'Ağır' },
  { value: 0.5, label: 'Yarım' },
  { value: 1, label: 'Normal' },
  { value: 2, label: '2x hızlı' },
  { value: 4, label: '4x hızlı' },
];
const CAMERAS: { mode: CameraMode | null; label: string }[] = [
  { mode: null, label: 'Yönetmen' },
  { mode: 'photofinish', label: 'Fotofiniş' },
  { mode: 'rail', label: 'Yandan' },
  { mode: 'front', label: 'Önden' },
  { mode: 'low', label: 'Yerden' },
  { mode: 'follow', label: 'Arkadan' },
  { mode: 'jockey', label: 'Jokey gözü' },
  { mode: 'heli', label: 'Helikopter' },
  { mode: 'crane', label: 'Yukarıdan' },
  { mode: 'tv', label: 'TV yayını' },
  { mode: 'orbit360', label: '360 çevir' },
];

interface ReplayHudProps {
  state: ReplayState;
  title: string;
  controls: () => ReplayControls | null;
  /** The saved clips only hold the last seconds, so there is nothing to choose there. */
  canChooseScope: boolean;
  onExit: () => void;
}

export const ReplayHud: React.FC<ReplayHudProps> = ({ state, title, controls, canChooseScope, onExit }) => {
  const c = () => controls();
  const place = state.order.findIndex((h) => h.isPlayer) + 1;
  return (
    <div className="rph">
      <header>
        <div>
          <strong>Tekrar</strong>
          <span>{title}</span>
        </div>
        <button type="button" onClick={onExit} aria-label="Tekrarı kapat"><X size={24} /></button>
      </header>

      <ol className="rph-order" aria-label="Bu andaki sıra">
        {state.order.slice(0, 4).map((h, i) => (
          <li key={h.id} className={h.isPlayer ? 'me' : ''}><em>{i + 1}</em><i style={{ background: h.silk }} /><span>{h.name}</span></li>
        ))}
        {place > 4 && <li className="me"><em>{place}</em><i style={{ background: state.order[place - 1].silk }} /><span>{state.order[place - 1].name}</span></li>}
      </ol>

      <footer>
        <div className="rph-time">
          <b>{state.remaining > 0 ? `Finişe ${state.remaining} m` : 'Finiş'}</b>
          <span>{formatRaceTime(state.raceTimeSec)}</span>
        </div>
        <input
          type="range" min={0} max={1000} value={Math.round(state.progress * 1000)} aria-label="Tekrarda ilerle"
          style={{ '--at': `${state.progress * 100}%` } as React.CSSProperties}
          onChange={(e) => c()?.seek(Number(e.target.value) / 1000)}
        />
        <div className="rph-transport">
          <button type="button" onClick={() => c()?.restart()} aria-label="Başa sar"><RotateCcw size={22} /></button>
          <button type="button" onClick={() => c()?.nudge(-1)} aria-label="Bir kare geri"><ChevronLeft size={26} /></button>
          <button type="button" className="play" onClick={() => c()?.togglePause()} aria-label={state.paused ? 'Oynat' : 'Duraklat'}>
            {state.paused ? <Play size={28} fill="currentColor" /> : <Pause size={28} fill="currentColor" />}
          </button>
          <button type="button" onClick={() => c()?.nudge(1)} aria-label="Bir kare ileri"><ChevronRight size={26} /></button>
          <button type="button" className="focus" onClick={() => c()?.setFocus(state.focus === 'player' ? 'leader' : 'player')}>
            <small>İzlenen</small>{state.focus === 'player' ? 'Benim atım' : 'Lider'}
          </button>
        </div>
        <div className="rph-row" role="group" aria-label="Hız">
          {SPEEDS.map((s) => (
            <button key={s.label} type="button" onClick={() => c()?.setSpeed(s.value)}
              aria-pressed={s.value === null ? state.autoSpeed : !state.autoSpeed && state.speed === s.value}>{s.label}</button>
          ))}
        </div>
        <div className="rph-row" role="group" aria-label="Kamera açısı">
          {CAMERAS.map((k) => (
            <button key={k.label} type="button" onClick={() => c()?.setCamera(k.mode)}
              aria-pressed={k.mode === null ? state.autoCamera : !state.autoCamera && state.camera === k.mode}>{k.label}</button>
          ))}
          {canChooseScope && (
            <button type="button" className="scope" onClick={() => c()?.setScope(state.scope === 'finish' ? 'full' : 'finish')}>
              {state.scope === 'finish' ? 'Bütün yarışı izle' : 'Son virajdan izle'}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};
