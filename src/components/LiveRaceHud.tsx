import React, { useEffect, useRef, useState, useMemo } from 'react';
import { noteFor, noteText, RIDE_TEXT, wording } from '../data/hints';
import { ChevronLeft, ChevronRight, Clapperboard, Drone, Eye, LucideIcon, Mic, Pause, Rotate3d, Tv, Video, Volume2 } from 'lucide-react';
import { GameSettings, TempoStep } from '../types/game';
import { formatRaceTime } from '../utils/timeFormat';
import { ParadeCard } from '../engine/Parade';
import { HudSnapshot, RaceControllerHandle } from './RaceCanvas3D';
import { RideEvent, WHIP_LIMIT } from '../engine/riding';
import { IS_APP } from '../utils/platform';
import { PLANS } from '../engine/tactics';
import { FieldStrip } from './FieldStrip';
import { RunningStrip } from './RunningStrip';
import { StrokeBar } from './StrokeBar';
import type { GaugeQuality } from '../engine/gauge';
import { TrackMap } from './TrackMap';
import './liveRaceHud.css';

interface LiveRaceHudProps {
  hud: HudSnapshot;
  settings: GameSettings;
  controllerRef: React.MutableRefObject<RaceControllerHandle | null>;
  onPause: () => void;
  onOpenResults: () => void;
  /** Shows the last 500 metres again; left out where there is no tape to show. */
  onReplayLast?: () => void;
  tutorialStep?: string | null;
}

const CAMERA_NAMES: Record<string, string> = {
  director: 'Yönetmen', follow: 'Takip', sprint: 'Takip', drone: 'Dron', jockey: 'Jokey gözü', tv: 'TV yayını', orbit360: '360°', photofinish: 'Foto finiş',
};
/** The button shows the camera that is on, so a glance tells which one it is. */
const CAMERA_ICONS: Record<string, LucideIcon> = { director: Clapperboard, follow: Video, sprint: Video, jockey: Eye, tv: Tv, drone: Drone, orbit360: Rotate3d };
const LIVE_CAMERAS = ['director', 'follow', 'jockey', 'tv', 'drone'] as const;

/** What the tempo gauge is telling the rider, in a few words. */
function tempoText(p: NonNullable<HudSnapshot['pace']>, driveReady: boolean, short: number, waiting: boolean): { text: string; tone: string } {
  if (p.stretch && waiting) return { text: 'Nefesin kalan metreye yetince Sür’ü basılı tut: atak!', tone: 'low' };
  if (p.stretch && short > 25) return { text: `Bu hızla nefes ${Math.round(short / 10) * 10} m kala biter`, tone: 'warn' };
  if (p.stretch) return driveReady ? { text: 'Nefesin bitişe yeter, kamçıla!', tone: 'go' } : { text: 'Ritimle sür! Kamçıyı beklet', tone: 'warn' };
  if (p.revolution) return { text: 'Akıştasın! Nefes korunuyor', tone: 'go' };
  if (p.inZone) return { text: 'Tempo güzel, böyle tut', tone: 'ok' };
  return p.effort > p.high ? { text: 'Çok hızlı! Dizgini çek', tone: 'warn' } : { text: 'Yavaş! Halka kapanınca Sür’e dokun', tone: 'low' };
}
/** From the most to the least the rider can ask, the way the buttons stand on the screen. */
const TEMPO_STEPS: { id: TempoStep; label: string }[] = [
  { id: 'all', label: 'Bastır' },
  { id: 'push', label: 'İt' },
  { id: 'cruise', label: 'Rahat' },
  { id: 'hold', label: 'Topla' },
];

/** The attack is the rider's own to time: until the moment is nearly gone the old hand holds his tongue. */
const ownMoment = (hud: HudSnapshot) => !hud.ride?.launch && hud.plan?.advice.why === 'home' && !hud.ride?.momentGone;

/** What an old hand says to the rider: one tempo, and why. */
function adviceText(hud: HudSnapshot): { text: string; tone: string } {
  const { step, why } = hud.plan!.advice;
  const heard = hud.tempo === step;
  const tone = heard ? 'go' : why === 'breath' || why === 'spent' ? 'warn' : 'low';
  const reach = Math.round((hud.allOutFrom ?? 0) / 10) * 10;
  if (ownMoment(hud) || (why === 'save' && !hud.ride?.launch)) return { text: 'İt ve kolla: nefesin kalan metreye yetince Bastır', tone: 'low' };
  switch (why) {
    case 'spent': return { text: 'Nefesi bitti: Topla', tone };
    case 'breath': return { text: heard ? 'Nefes topluyorsun' : 'Biraz nefes aldır: Topla', tone };
    case 'home': return { text: heard ? 'Nefesin yeter, kamçıla!' : 'Nefesin yeter: Bastır!', tone };
    case 'save': return { text: heard ? `Böyle it, son ${reach} metrede bastır` : `Şimdi İt, bastırmayı son ${reach} metreye sakla`, tone };
    case 'behind': return step === 'push' ? { text: heard ? 'Yerine gidiyorsun' : 'Yerin daha önde: biraz İt', tone } : { text: heard ? 'Acele yok, yerin açılır' : 'Nefesi koru: Rahat', tone };
    case 'ahead': return { text: heard ? 'Öndesin, rahat git' : 'Yerinden öndesin: Rahat', tone };
    default: return { text: heard ? 'Yerin tam, böyle git' : 'Yerin tam: Rahat', tone };
  }
}

/** The window says how much; the words say why. */
function barText(hud: HudSnapshot): { text: string; tone: string } {
  if (ownMoment(hud) || (hud.plan!.advice.why === 'save' && !hud.ride?.launch)) return { text: 'Nefesin kalan metreye yetince çubuğu ağzına kadar doldur: atak!', tone: 'low' };
  switch (hud.plan!.advice.why) {
    case 'spent': return { text: 'Nefesi bitti: kısa tut, dinlendir', tone: 'warn' };
    case 'breath': return { text: 'Nefes aldır: kısa tut', tone: 'warn' };
    case 'home': return { text: hud.ride?.launch ? 'Nefesin yeter, kamçıla!' : 'Nefesin yeter: ağzına kadar doldur!', tone: 'go' };
    case 'save': return { text: `Diri tut, atağı son ${Math.round((hud.allOutFrom ?? 0) / 10) * 10} metreye sakla`, tone: 'low' };
    case 'behind': return { text: 'Yerin daha önde: uzun tut', tone: 'low' };
    case 'ahead': return { text: 'Yerinden öndesin, rahat git', tone: 'low' };
    default: return { text: 'Yerin tam, altında bırak', tone: 'go' };
  }
}

const GATE_TEXT: Record<string, { text: string; tone: string }> = {
  perfect: { text: 'Müthiş çıkış!', tone: 'good' },
  good: { text: 'İyi çıkış', tone: 'ok' },
  early: { text: 'Erken davrandın', tone: 'bad' },
  missed: { text: 'Geç kaldın', tone: 'bad' },
};

/** Small verdict over the buttons for each stroke. */
const STROKE_TEXT: Partial<Record<RideEvent, { text: string; tone: string }>> = {
  perfect: { text: 'Tam ritim', tone: 'good' },
  good: { text: 'İyi', tone: 'ok' },
  miss: { text: 'Ritim kaçtı', tone: 'bad' },
  whip_perfect: { text: 'Tam vuruş', tone: 'good' },
  whip_off: { text: 'Zamansız vuruş', tone: 'bad' },
  whip_empty: { text: 'Boşuna vurma!', tone: 'bad' },
};

/** Fills by a third with every touch in time; full, it turns gold and drains while the horse runs on the deep breath. */
const BreathRing: React.FC<{ ring: number; deep: number; round?: boolean }> = ({ ring, deep, round }) => (
  <svg className={`lrh-fill ${deep > 0 ? 'deep' : ''} n${ring}`} aria-hidden="true">
    {(['bed', 'run'] as const).map((part) => (
      <rect key={part} className={part} x="4" y="4" rx={round ? '46%' : 16} ry={round ? '46%' : 16} pathLength={300}
        style={part === 'run' ? { strokeDashoffset: 300 - (deep > 0 ? deep * 300 : ring * 100) } : undefined} />
    ))}
  </svg>
);

/** Some phone browsers draw their bars over the page without telling it. */
function underSystemBars(): boolean {
  if (IS_APP || document.fullscreenElement || !window.matchMedia('(pointer: coarse)').matches) return false;
  return window.innerHeight >= Math.max(screen.height, 1) - 2 || (window.innerWidth > window.innerHeight && window.innerWidth >= Math.max(screen.width, screen.height) - 2);
}

/** Who is cantering past the stands, and how good it is today. */
const HorseCard: React.FC<{ card: ParadeCard }> = ({ card }) => (
  <div className={`lrh-card ${card.isPlayer ? 'mine' : ''}`}>
    <header>
      <i style={{ background: card.colors[0] }}><b style={{ background: card.colors[1] }} /><em>{card.number}</em></i>
      <div><strong>{card.name}</strong><span>{card.jockey}{card.isPlayer ? ', senin atın' : ''}</span></div>
      <p><b>{card.rating}</b><span>{card.best ? 'En yüksek puan' : 'Yarış puanı'}</span></p>
    </header>
    <ul>
      {card.skills.map((k) => (
        <li key={k.label}><span>{k.label}</span><i><b style={{ width: `${k.value}%` }} /></i><em>{k.value}</em></li>
      ))}
    </ul>
    {card.mood && <q>Bugün: {card.mood}</q>}
    <small>{card.place} / {card.total}. Sonraki at için ekrana dokun</small>
  </div>
);

export const LiveRaceHud: React.FC<LiveRaceHudProps> = ({
  hud, settings, controllerRef, onPause, onOpenResults, onReplayLast, tutorialStep,
}) => {
  const ctl = () => controllerRef.current;
  const [pop, setPop] = useState<{ id: number; text: string; tone: string } | null>(null);
  const [camLabel, setCamLabel] = useState<string | null>(null);
  const seen = useRef({ pop: 0, gate: 'none' as string, mode: hud.cameraMode as string });

  const flash = (text: string, tone: string) => setPop({ id: ++seen.current.pop, text, tone });

  // Which way the breath is really going, read from the last three seconds of it
  const breathTrail = useRef<[number, number][]>([]);
  const trail = breathTrail.current;
  if (trail.length && hud.raceTimeSec < trail[trail.length - 1][0]) trail.length = 0;
  if (hud.phase === 'racing' && (!trail.length || hud.raceTimeSec - trail[trail.length - 1][0] >= 0.25)) trail.push([hud.raceTimeSec, hud.stamina]);
  while (trail.length && hud.raceTimeSec - trail[0][0] > 3) trail.shift();
  const breathMove = trail.length ? hud.stamina - trail[0][1] : 0;

  const inFlow = hud.pace?.revolution ?? false;
  const wasStretch = useRef(false);
  useEffect(() => {
    if (inFlow) flash('Akışı buldun!', 'good');
  }, [inFlow]);
  useEffect(() => {
    const stretch = hud.pace?.stretch ?? false;
    if (hud.isSprinting && !stretch && !wasStretch.current) flash('Erken kamçı! Nefesi yaktın', 'bad');
    wasStretch.current = stretch;
  }, [hud.isSprinting, hud.pace?.stretch]);

  const ev = hud.rideEvent;
  const [stroke, setStroke] = useState<{ seq: number; text: string; tone: string } | null>(null);
  useEffect(() => {
    if (!ev) return;
    const big = RIDE_TEXT[ev.kind];
    if (big) flash(wording(ev.kind, big.text), big.tone);
    const small = STROKE_TEXT[ev.kind];
    if (small) setStroke({ seq: ev.seq, tone: small.tone, text: ev.kind === 'perfect' && (hud.ride?.combo ?? 0) > 1 ? `${small.text} x${hud.ride!.combo}` : small.text });
  }, [ev?.seq]);

  const [touch, setTouch] = useState<{ seq: number; kind: string } | null>(null);
  useEffect(() => {
    if (ev?.kind === 'deep_breath') setTouch({ seq: ev.seq, kind: 'deep' });
    else if (ev?.kind.startsWith('breath_')) setTouch({ seq: ev.seq, kind: ev.kind.slice(7) });
  }, [ev?.seq]);

  const [barStroke, setBarStroke] = useState<{ seq: number; quality: GaugeQuality; run: number } | null>(null);
  useEffect(() => {
    if (ev?.kind.startsWith('gauge_')) setBarStroke({ seq: ev.seq, quality: ev.kind.slice(6) as GaugeQuality, run: controllerRef.current?.gauge()?.streak ?? 0 });
  }, [ev?.seq]);

  const rushCall = hud.rushCall;
  useEffect(() => {
    if (rushCall) flash(rushCall.text, 'final');
  }, [rushCall?.seq]);

  // The rings follow the gallop itself, frame by frame, not the slower HUD.
  const pads = useRef<HTMLDivElement | null>(null);
  const riding = hud.phase === 'racing';
  useEffect(() => {
    if (!riding) return;
    let id = 0;
    const turn = () => {
      const beat = controllerRef.current?.beat() ?? 0;
      pads.current?.style.setProperty('--ring', (1 + (1 - beat) * 0.55).toFixed(3));
      pads.current?.style.setProperty('--ring-on', (beat < 0.1 ? 0 : 0.2 + beat * 0.8).toFixed(2));
      pads.current?.classList.toggle('lrh-now', beat > 0.88 || beat < 0.15);
      id = requestAnimationFrame(turn);
    };
    id = requestAnimationFrame(turn);
    return () => cancelAnimationFrame(id);
  }, [riding]);

  const gateQuality = hud.startGate.quality;
  useEffect(() => {
    if (gateQuality !== seen.current.gate && GATE_TEXT[gateQuality]) flash(GATE_TEXT[gateQuality].text, GATE_TEXT[gateQuality].tone);
    seen.current.gate = gateQuality;
  }, [gateQuality]);

  useEffect(() => {
    const live = hud.cameraMode === 'director' && riding ? `${hud.cameraMode}:${hud.onAir}` : hud.cameraMode;
    if (live === seen.current.mode) return;
    const chosen = !live.startsWith(seen.current.mode.split(':')[0]);
    seen.current.mode = live;
    // The director says so when he puts the player in the saddle; other cuts explain themselves.
    if (!chosen && hud.onAir !== 'jockey') return;
    setCamLabel(chosen ? CAMERA_NAMES[hud.cameraMode] ?? null : CAMERA_NAMES.jockey);
  }, [hud.cameraMode, hud.onAir, riding]);
  useEffect(() => {
    if (!camLabel) return;
    const t = window.setTimeout(() => setCamLabel(null), 1300);
    return () => window.clearTimeout(t);
  }, [camLabel]);

  useEffect(() => {
    if (!pop) return;
    const t = window.setTimeout(() => setPop(null), 900);
    return () => window.clearTimeout(t);
  }, [pop]);

  const slot = Math.floor(hud.raceTimeSec / 7);
  const note = riding ? ((slot % 2 ? noteFor(hud, false) : null) ?? noteFor(hud)) : null;
  // A hint that stays on finds other words after a while; a warning stands still
  const spell = note && note.tone !== 'bad' ? slot : 0;
  const noteWords = useMemo(() => (note ? noteText(note.key, hud) : ''), [note?.key, spell]);

  if (hud.intro) {
    return (
      <div className="lrh lrh-intro">
        <div className="lrh-bars" />
        {hud.parade ? <HorseCard card={hud.parade} key={hud.parade.number} /> : (
          <div className="lrh-title">
            <strong>{hud.introTitle}</strong>
            <span>{hud.distanceMeters} metre, {hud.totalRunners} at</span>
            {hud.townNote && <small>{hud.townNote}</small>}
          </div>
        )}
        <button type="button" className="lrh-skip" onClick={() => ctl()?.skipIntro()}>Geç</button>
        <button type="button" className="lrh-skip lrh-sound" onClick={onPause}><Volume2 size={20} aria-hidden="true" />Ses</button>
      </div>
    );
  }

  if (hud.encore) {
    const { step, winner } = hud.encore;
    return (
      <div className="lrh lrh-intro lrh-encore">
        <div className="lrh-bars" />
        {!!hud.wipeSeq && <div className="lrh-wipe" key={`w${hud.wipeSeq}`}><i /></div>}
        {step === 'tape' ? (
          <div className="lrh-again"><span>Tekrar</span><strong>{hud.encore.remaining > 0 ? `Son ${hud.encore.remaining} m` : 'Finiş'}</strong></div>
        ) : (
          <div className={`lrh-winner ${winner.isPlayer ? 'mine' : ''}`}>
            <i style={{ background: winner.colors[0] }}><b style={{ background: winner.colors[1] }} /><em>{winner.number}</em></i>
            <div><small>Kazanan</small><strong>{winner.name}</strong><span>{winner.jockey}, {winner.time}</span></div>
          </div>
        )}
        <button type="button" className="lrh-skip" onClick={() => ctl()?.skipEncore()}>Geç</button>
      </div>
    );
  }

  if (hud.photo) {
    return (
      <div className="lrh lrh-photo" onPointerDown={() => ctl()?.skipPhoto()}>
        <div className="lrh-shot">
          <div className="lrh-zoom" style={{ transformOrigin: `${hud.photo.noses[0]?.x ?? 50}% ${hud.photo.noses[0]?.y ?? 45}%` }}>
            <img src={hud.photo.url} alt="Fotofiniş karesi" />
            {hud.photo.noses.map((n, i) => (
              <i key={n.place} className={`lrh-nose ${n.isPlayer ? 'me' : ''}`} style={{ left: `${n.x}%`, animationDelay: `${1.1 + i * 0.35}s` }}>
                <b style={{ top: `${Math.max(4, n.y - 24 + i * 9)}%` }}>{n.name}<small>{n.number}</small></b>
              </i>
            ))}
          </div>
          <strong>Fotofiniş</strong>
        </div>
        <h3>Resmî sonuç</h3>
        <ol>
          {hud.photo.rows.map((r, i) => (
            <li key={r.place} className={r.isPlayer ? 'me' : ''} style={{ animationDelay: `${2.5 + i * 0.3}s` }}>
              <em>{r.place}</em>
              <i style={{ background: r.silk }} />
              <span>{r.name}</span>
              <small>{r.gap}</small>
            </li>
          ))}
        </ol>
        <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => { ctl()?.skipEncore(); ctl()?.skipPhoto(); }}>Geç</button>
      </div>
    );
  }

  const countdown = hud.phase === 'countdown';
  const racing = hud.phase === 'racing';
  const done = hud.phase === 'cooldown' || hud.phase === 'finished';
  // At the start gate the buttons stay fully lit even while the gate shot is still running.
  const cinematic = hud.cinematic !== null && hud.phase !== 'countdown';
  const press = (fn: () => void) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  };
  const drive = () => (countdown ? ctl()?.triggerStartGate() : ctl()?.triggerRhythm());
  const CameraIcon = CAMERA_ICONS[hud.cameraMode] ?? Video;
  const nextCamera = () => {
    const i = LIVE_CAMERAS.indexOf(hud.cameraMode as (typeof LIVE_CAMERAS)[number]);
    ctl()?.setCameraMode(LIVE_CAMERAS[(i + 1) % LIVE_CAMERAS.length]);
  };
  const me = hud.runners.find((r) => r.isPlayer);
  const pace = hud.pace;
  const pulling = (hud.ride?.rein ?? 0) > 0.3;
  const askTempo = (step: TempoStep) => (countdown ? step === 'all' && ctl()?.triggerStartGate() : ctl()?.setTempo(step));
  /** The thumb may slide from one step to the next without letting go. */
  const slideTempo = (e: React.PointerEvent) => {
    if (!e.buttons || countdown) return;
    const step = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-step]')?.dataset.step as TempoStep | undefined;
    if (step && step !== hud.tempo) ctl()?.setTempo(step);
  };
  const steerBy = (side: number) => press(() => ctl()?.setJoystickSteer(side));
  const buttons = settings.tempoControl === 'buttons';
  const gauge = settings.tempoControl === 'gauge';
  const tempo = !pace || !racing ? null : gauge && hud.plan ? barText(hud) : buttons && hud.plan ? adviceText(hud) : pulling ? { text: 'Nefes topluyorsun', tone: 'go' } : tempoText(pace, hud.driveReady ?? false, hud.breathShort ?? 0, !hud.ride?.launch);
  const ride = hud.ride;
  const flowing = !racing ? 'hold' : breathMove >= 1 ? 'fill' : breathMove <= -1 ? 'burn' : 'hold';
  const level = hud.stamina < 25 ? 'low' : hud.stamina < 50 ? 'mid' : '';
  const strikes = ride?.strikes ?? 0;
  // Through the rider's eyes the hands and the neck belong at the bottom of the picture: the gauges slim down.
  const pov = racing && !cinematic && (hud.cameraMode === 'jockey' || hud.onAir === 'jockey');

  return (
    <div className={`lrh ${settings.leftHandedMobile ? 'lrh-left' : ''} ${cinematic ? 'lrh-cine' : ''} ${pov ? 'lrh-pov' : ''} ${underSystemBars() ? 'lrh-under' : ''} ${settings.hudTextScale === 'large' ? 'lrh-large' : ''}`} style={{ '--pad': settings.buttonScale } as React.CSSProperties}>
      <div className="lrh-bars" />
      {hud.cinematic === 'home' && <div className="lrh-pass">Son 400 metre!</div>}
      {!!hud.flashSeq && <div className="lrh-flash" />}
      {!!hud.wipeSeq && <div className="lrh-wipe" key={`w${hud.wipeSeq}`}><i /></div>}
      {hud.signature && (
        <div className={`lrh-sign ${hud.signature.byPlayer ? 'mine' : ''}`} key={`s${hud.signature.seq}`}>
          <strong>{hud.signature.name}</strong>
          <span>{hud.signature.horse}</span>
        </div>
      )}
      {(hud.isSprinting || hud.adrenaline) && !cinematic && <div className="lrh-speed" />}
      {hud.adrenaline && <div className="lrh-pulse" />}
      {!cinematic && hud.contactSide && hud.contactFlash > 0.05 && (
        <div className={`lrh-bump lrh-bump-${hud.contactSide}`} style={{ opacity: hud.contactFlash * 0.8 }} />
      )}

      {hud.starring && (cinematic || done) && (
        <div className={`lrh-star ${hud.starring.isPlayer ? 'mine' : ''} ${done ? 'home' : ''}`} key={`n${hud.starring.jockey}${hud.starring.horse}`}>
          <i style={{ background: hud.starring.colors[0] }}><b style={{ background: hud.starring.colors[1] }} /></i>
          <div><strong>{hud.starring.jockey}</strong><span>{hud.starring.number} {hud.starring.horse}</span></div>
        </div>
      )}
      {hud.dare && hud.phase === 'countdown' && !hud.intro && (
        <p className="lrh-dare"><b>{hud.dare.from}</b> {hud.dare.says}<em>{hud.dare.text}: +{hud.dare.reward} jeton</em></p>
      )}

      <header className="lrh-top">
        <div className="lrh-rank" aria-label={`${hud.rank}. sıradasın`}>
          <b key={hud.rank}>{hud.rank}</b>
          <span>/{hud.totalRunners}</span>
        </div>
        <TrackMap outline={hud.minimapOutline} finish={hud.minimapFinish} distance={hud.distanceMeters} runners={hud.runners} rivalId={hud.dare?.kind === 'beat' ? hud.dare.rivalId : undefined}>
          <b className="lrh-remain">{done ? 'Finiş' : `${hud.remainingMeters} m`}</b>
        </TrackMap>
        <button type="button" className="lrh-icon" onClick={nextCamera} aria-label={`Kamerayı değiştir. Şimdi: ${CAMERA_NAMES[hud.cameraMode] ?? hud.cameraMode}`}><CameraIcon key={hud.cameraMode} size={21} /></button>
        <button type="button" className="lrh-icon" onClick={onPause} aria-label="Duraklat"><Pause size={19} /></button>
      </header>

      {!countdown && settings.orderStrip !== false && <RunningStrip runners={hud.runners} distance={hud.distanceMeters} rivalId={hud.dare?.kind === 'beat' ? hud.dare.rivalId : undefined} />}
      {!countdown && settings.orderStrip !== false && settings.fieldView !== 'side' && <FieldStrip runners={hud.runners} distance={hud.distanceMeters} rivalId={hud.dare?.kind === 'beat' ? hud.dare.rivalId : undefined} />}

      {hud.said && settings.callerText !== false && !cinematic && !done && <p key={`c${hud.said.seq}`} className="lrh-said"><Mic size={14} aria-hidden="true" />{hud.said.text}</p>}
      {camLabel && <div className="lrh-cam"><CameraIcon size={18} aria-hidden="true" />{camLabel}</div>}
      {tutorialStep && !cinematic && !countdown && <p className="lrh-tip">{tutorialStep}</p>}
      {hud.cinematic === 'overtake' && <div className="lrh-pass">{hud.duelTitle}</div>}
      {pop && !cinematic && !hud.signature?.byPlayer && <div key={`p${pop.id}`} className={`lrh-pop lrh-${pop.tone}`}>{pop.text}</div>}
      {racing && !cinematic && !pop && !hud.signature?.byPlayer && hud.driveReady && !hud.isSprinting && hud.sprintCharges > 0 && <div className="lrh-pop lrh-final">Şimdi! Kamçıla!</div>}
      {racing && !cinematic && hud.blockedAhead && hud.freeSide && (
        <div className={`lrh-advice ${hud.freeSide}`}>{hud.freeSide === 'left' ? 'Sol boş' : 'Sağ boş'}</div>
      )}

      {countdown && (
        <div className="lrh-gate">
          <strong>{hud.startGate.locked ? GATE_TEXT[gateQuality]?.text ?? 'Hazır' : 'Yeşilde bas, kapıdan fırla!'}</strong>
          <div className="lrh-gatebar">
            <span className="ok" /><span className="best" />
            <i style={{ left: `${hud.startGate.locked ? hud.startGate.lockedCursor : hud.startGate.cursor}%` }} />
          </div>
        </div>
      )}

      {!done && (
        <footer className="lrh-bottom">
          <div className="lrh-gauge">
            {note && <div className={`lrh-lap ${note.tone}`}>{noteWords}</div>}
            {hud.plan && !pace?.stretch && !done && (
              <button type="button" className="lrh-plan" style={{ '--trust': hud.plan.trust } as React.CSSProperties} aria-label={`Taktik: ${PLANS[hud.plan.id].label}. Değiştirmek için dokun`} onPointerDown={press(() => ctl()?.nextPlan())}>
                <b>{PLANS[hud.plan.id].label}</b>
                <span>{hud.plan.places[0]}. ile {hud.plan.places[1]}. arası</span>
              </button>
            )}
            <div className={`lrh-kmh ${hud.surging ? 'up' : ''}`}><b>{Math.round(hud.speedKmh)}</b> km/sa</div>
            {settings.steerControl === 'drag' ? <div className="lrh-steerhint">Sürükle: sağa sola yön, geri çekince dizgin</div>
              : <div className="lrh-steerhint">{settings.steerControl === 'tilt' ? 'Telefonu eğerek yön ver. ' : ''}Ekranı kaydır: etrafa bak</div>}
            {settings.steerControl === 'buttons' && (
              <div className="lrh-turn">
                {([[-1, 'Sola'], [1, 'Sağa']] as const).map(([side, label]) => (
                  <button key={side} type="button" aria-label={label} disabled={countdown} className={hud.freeSide === (side < 0 ? 'left' : 'right') ? 'ask' : ''}
                    onPointerDown={steerBy(side)} onPointerUp={steerBy(0)} onPointerCancel={steerBy(0)} onPointerLeave={steerBy(0)} onContextMenu={(e) => e.preventDefault()}>
                    {side < 0 ? <ChevronLeft size={34} aria-hidden="true" /> : <ChevronRight size={34} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="lrh-pads" ref={pads}>
            {stroke && racing && !gauge && (!buttons || stroke.text.includes('vur')) && <b key={stroke.seq} className={`lrh-stroke lrh-${stroke.tone}`}>{stroke.text}</b>}
            {!buttons && !gauge && <button
              type="button" className={`lrh-pad lrh-rein ${ride?.burnout ? 'hot' : ''}`} disabled={countdown}
              onPointerDown={press(() => { ctl()?.triggerRein(); ctl()?.setEasePace(true); })}
              onPointerUp={press(() => ctl()?.setEasePace(false))}
              onPointerCancel={press(() => ctl()?.setEasePace(false))}
              onPointerLeave={press(() => ctl()?.setEasePace(false))}
              onContextMenu={(e) => e.preventDefault()}
            >
              Dizgin<small>nefes topla</small>
            </button>}
            <button
              type="button" className={`lrh-pad lrh-whip ${hud.driveReady ? 'hot' : pace?.stretch ? '' : 'early'}`} disabled={countdown || ride?.balking}
              style={{ '--temper': ride?.temper ?? 0 } as React.CSSProperties}
              onPointerDown={press(() => ctl()?.triggerSprint())} onContextMenu={(e) => e.preventDefault()}
            >
              {pace?.stretch && racing && <i className="lrh-ring" />}
              Kamçı
              {pace?.stretch ? (
                <span className="lrh-pips">
                  {Array.from({ length: hud.sprintMaxCharges }, (_, i) => <i key={i} className={i < hud.sprintCharges ? 'on' : ''} />)}
                </span>
              ) : <small>son düzlükte</small>}
              {strikes > 0 && <em className={strikes >= WHIP_LIMIT ? 'over' : ''}>{strikes}/{WHIP_LIMIT}</em>}
            </button>
            {gauge ? (
              <StrokeBar controllerRef={controllerRef} waiting={countdown} racing={racing} stroke={barStroke} ring={ride?.ring ?? 0} deep={ride?.deep ?? 0} onStart={() => ctl()?.triggerStartGate()} />
            ) : buttons ? (
              <div className={`lrh-ladder ${countdown ? 'gate' : ''}`} role="radiogroup" aria-label="Tempo" onPointerMove={slideTempo}>
                {TEMPO_STEPS.map((s) => (
                  <button key={s.id} type="button" role="radio" data-step={s.id} aria-checked={racing && hud.tempo === s.id} disabled={countdown && s.id !== 'all'}
                    className={`${racing && hud.tempo === s.id ? 'on' : ''} ${racing && hud.plan?.advice.step === s.id && hud.tempo !== s.id && !ownMoment(hud) ? 'ask' : ''}`}
                    onPointerDown={press(() => askTempo(s.id))} onContextMenu={(e) => e.preventDefault()}>
                    {racing && hud.tempo === s.id && <><i className="lrh-halo" /><BreathRing ring={ride?.ring ?? 0} deep={ride?.deep ?? 0} /></>}
                    {racing && hud.tempo === s.id && touch && <i key={touch.seq} className={`lrh-touch ${touch.kind}`} />}
                    {countdown && s.id === 'all' ? 'Çık!' : s.label}
                  </button>
                ))}
              </div>
            ) : <button
              type="button" className={`lrh-pad lrh-drive ${countdown || tempo?.tone === 'low' || pace?.stretch ? 'ready' : ''}`}
              onPointerDown={press(() => { drive(); if (!countdown) ctl()?.setPush(true); })}
              onPointerUp={press(() => ctl()?.setPush(false))}
              onPointerCancel={press(() => ctl()?.setPush(false))}
              onPointerLeave={press(() => ctl()?.setPush(false))}
              onContextMenu={(e) => e.preventDefault()}
            >
              {racing && <><i className="lrh-ring" /><BreathRing ring={ride?.ring ?? 0} deep={ride?.deep ?? 0} round /></>}
              {countdown ? 'Çık!' : 'Sür'}
              <small>{countdown ? 'yeşilde bas' : 'halkada dokun'}</small>
            </button>}
          </div>
          {pace && (
            <div className={`lrh-tempo ${tempo?.tone ?? ''} ${buttons || gauge ? 'plain' : ''}`}>
              <div className="lrh-breathbox">
                <div className="lrh-breathhead">
                  <span className="name">{ride?.burnout ? 'Nefes bitti' : 'Nefes'}</span>
                  <strong className={level}>%{hud.stamina}</strong>
                  <span className={`move ${flowing}`}>{flowing === 'burn' ? '▼ harcıyor' : flowing === 'fill' ? '▲ topluyor' : '● korunuyor'}</span>
                  {(ride?.windWon ?? 0) >= 0.1 && <u className={ride!.wind > 2 ? 'on' : ''}>+{ride!.windWon.toFixed(1).replace('.', ',')}</u>}
                  {(buttons || gauge) && racing && <b>{gauge ? 'Atak' : 'Bastır'}: son {Math.round((hud.allOutFrom ?? 0) / 10) * 10} m</b>}
                </div>
                <div className="lrh-breathbar">
                  <div className={`lrh-breath ${flowing} ${level}`} role="meter" aria-label="Atın nefesi" aria-valuenow={hud.stamina} aria-valuemin={0} aria-valuemax={100}>
                    <i style={{ width: `${hud.stamina}%` }} />
                  </div>
                  {(buttons || gauge) && racing && hud.breathDue !== undefined && (
                    <em className={`lrh-due ${hud.stamina < hud.breathDue - 5 ? 'behind' : ''}`} style={{ left: `${hud.breathDue}%` }} title="İyi sürüşte nefesin burada olmalı" />
                  )}
                </div>
              </div>
              <p>{tempo?.text ?? (buttons || gauge ? (countdown ? 'Kapı açılınca Çık!' : '\u00a0') : 'Tempoyu yeşilde tut')}</p>
              {!buttons && !gauge && <div className="lrh-track">
                {pace.stretch ? <span className="zone all" /> : <span className="zone" style={{ left: `${pace.low}%`, width: `${pace.high - pace.low}%` }}><i style={{ width: `${pace.flow * 100}%` }} /></span>}
                <b style={{ left: `${pace.effort}%` }} />
              </div>}
            </div>
          )}
        </footer>
      )}

      {done && !cinematic && (
        <div className="lrh-result">
          <b>{hud.rank}.</b>
          <span>{hud.rank === 1 ? 'Kazandın!' : hud.rank <= 3 ? 'Kürsüdesin!' : 'Koşu tamamlandı'}</span>
          <small>{me?.name} · {formatRaceTime(hud.raceTimeSec)}</small>
          <button type="button" onClick={onOpenResults}>Sonuçları gör</button>
          {onReplayLast && <button type="button" className="again" onClick={onReplayLast}>Son 500 metreyi tekrar izle</button>}
        </div>
      )}
    </div>
  );
};
