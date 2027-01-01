import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clapperboard, Pause, Play, RotateCcw, X } from 'lucide-react';
import { ReplayControls, ReplayHud as ReplayState } from '../engine/ReplayStage';
import { ClipCaption } from '../engine/FinishClip';
import { ReplayCut } from '../engine/ReplayPlayer';
import { CameraMode } from '../types/game';
import { OnBack } from '../utils/backStack';
import { formatRaceTime } from '../utils/timeFormat';
import { FilmMaker, ShareClip } from './ShareClip';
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

/** Longest film, in seconds of playing time: what a story or a reel still takes. */
const LONGEST = 60;
const SHORTEST = 2;
/** A finger that stays put this briefly is a tap; anything else turns the camera. */
const TAP_MS = 350;
const TAP_PX = 12;

interface ReplayHudProps {
  state: ReplayState;
  title: string;
  controls: () => ReplayControls | null;
  /** The saved clips only hold the last seconds, so there is nothing to choose there. */
  canChooseScope: boolean;
  /** Without it nothing can be filmed. */
  share?: { film: FilmMaker; caption: ClipCaption };
  onExit: () => void;
}

export const ReplayHud: React.FC<ReplayHudProps> = ({ state, title, controls, canChooseScope, share, onExit }) => {
  const c = () => controls();
  const [shown, setShown] = useState(false);
  const [cut, setCut] = useState<ReplayCut | null>(null);
  const [filming, setFilming] = useState(false);

  // The picture belongs to the race: a tap on it brings the player up, the next one puts it away
  const busy = useRef(false);
  busy.current = cut !== null || filming;
  useEffect(() => {
    let down: { x: number; y: number; at: number; id: number } | null = null;
    const onDown = (e: PointerEvent) => {
      const onControls = e.target instanceof Element && e.target.closest('.rph button, .rph input, .rph-row, .prz-film');
      down = onControls || !e.isPrimary ? null : { x: e.clientX, y: e.clientY, at: e.timeStamp, id: e.pointerId };
    };
    const onUp = (e: PointerEvent) => {
      if (down?.id === e.pointerId && !busy.current && e.timeStamp - down.at < TAP_MS && Math.hypot(e.clientX - down.x, e.clientY - down.y) < TAP_PX) setShown((s) => !s);
      down = null;
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);
  const covered = shown && !filming;
  useEffect(() => void c()?.setCovered(covered), [covered]);

  // Playing time of the film: a tape at half speed takes twice as long
  const pace = state.autoSpeed ? 1 : state.speed;
  const playing = (part: number) => (part * state.seconds) / pace;
  const longest = Math.min(1, (LONGEST * pace) / Math.max(1, state.seconds));
  const picked = cut && { from: cut.from, to: Math.min(cut.to, cut.from + longest) };
  const openCut = () => {
    const tape = c()?.widen();
    if (!tape) return;
    const from = Math.max(0, Math.min(1 - 10 / tape.seconds, tape.at - 5 / tape.seconds));
    setCut({ from, to: Math.min(1, from + 10 / tape.seconds) });
  };
  const moveCut = (end: 'from' | 'to', at: number) => {
    if (!picked) return;
    const least = (SHORTEST * pace) / Math.max(1, state.seconds);
    if (!state.paused) c()?.togglePause();
    if (end === 'from') {
      const from = Math.min(at, 1 - least);
      setCut({ from, to: Math.min(1, Math.max(from + least, Math.min(picked.to, from + longest))) });
      c()?.seek(from);
    } else {
      const to = Math.max(at, least);
      setCut({ from: Math.max(0, Math.min(to - least, Math.max(picked.from, to - longest))), to });
      c()?.seek(to);
    }
  };
  const preview = () => {
    if (!picked) return;
    if (state.paused) c()?.seek(picked.from);
    c()?.togglePause();
  };
  // The preview stops where the film will
  const over = picked !== null && !filming && !state.paused && state.progress >= picked.to;
  useEffect(() => {
    if (over) c()?.togglePause();
  }, [over]);

  const place = state.order.findIndex((h) => h.isPlayer) + 1;
  if (filming && share && picked)
    return (
      <ShareClip
        film={share.film}
        caption={share.caption}
        cut={picked}
        onClose={() => {
          setFilming(false);
          c()?.seek(picked.from);
        }}
      />
    );
  if (!shown) return <p className={`rph-hint ${state.progress >= 1 ? 'stay' : ''}`} key={state.progress >= 1 ? 'end' : 'start'}>Oynatıcı için ekrana dokun</p>;

  const speeds = (
    <div className="rph-row" role="group" aria-label="Hız">
      {SPEEDS.map((s) => (
        <button key={s.label} type="button" onClick={() => c()?.setSpeed(s.value)}
          aria-pressed={s.value === null ? state.autoSpeed : !state.autoSpeed && state.speed === s.value}>{s.label}</button>
      ))}
    </div>
  );
  const cameras = CAMERAS.map((k) => (
    <button key={k.label} type="button" onClick={() => c()?.setCamera(k.mode)}
      aria-pressed={k.mode === null ? state.autoCamera : !state.autoCamera && state.camera === k.mode}>{k.label}</button>
  ));

  if (picked)
    return (
      <div className="rph">
        <OnBack run={() => setCut(null)} />
        <header>
          <div>
            <strong>Bölüm seç</strong>
            <span>Kamera ve hız videoya da geçer</span>
          </div>
          <button type="button" onClick={() => setCut(null)} aria-label="Bölüm seçmeyi kapat"><X size={24} /></button>
        </header>
        <footer>
          <div className="rph-time">
            <b>{Math.round(playing(picked.to - picked.from))} saniyelik video</b>
            <span>{state.remaining > 0 ? `Finişe ${state.remaining} m` : 'Finiş'}</span>
          </div>
          <div className="rph-trim" style={{ '--from': picked.from, '--to': picked.to, '--now': state.progress } as React.CSSProperties}>
            <i />
            {(['from', 'to'] as const).map((end) => (
              <input key={end} type="range" min={0} max={2000} value={Math.round(picked[end] * 2000)} aria-label={end === 'from' ? 'Videonun başı' : 'Videonun sonu'}
                onChange={(e) => moveCut(end, Number(e.target.value) / 2000)} />
            ))}
          </div>
          <div className="rph-make">
            <button type="button" onClick={preview}>{state.paused ? <Play size={20} fill="currentColor" /> : <Pause size={20} fill="currentColor" />} {state.paused ? 'Önizle' : 'Durdur'}</button>
            <button type="button" className="go" onClick={() => setFilming(true)}><Clapperboard size={20} /> Videoyu hazırla</button>
          </div>
          {speeds}
          <div className="rph-row" role="group" aria-label="Kamera açısı">{cameras}</div>
        </footer>
      </div>
    );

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
        {share && <button type="button" className="rph-cut" onClick={openCut}><Clapperboard size={20} /> Bir bölümü video yap, paylaş</button>}
        {speeds}
        <div className="rph-row" role="group" aria-label="Kamera açısı">
          {cameras}
          {canChooseScope && (
            <button type="button" className="scope" onClick={() => c()?.setScope(state.scope === 'full' ? 'last500' : 'full')}>
              {state.scope === 'full' ? 'Son 500 metreyi izle' : 'Bütün yarışı izle'}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};
