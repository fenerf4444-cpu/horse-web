import React, { useEffect, useRef, useState } from 'react';
import { Camera, Pause } from 'lucide-react';
import { CommentaryEvent, GameSettings } from '../types/game';
import { formatRaceTime } from '../utils/timeFormat';
import { HudSnapshot, RaceControllerHandle } from './RaceCanvas3D';
import './liveRaceHud.css';

interface LiveRaceHudProps {
  hud: HudSnapshot;
  commentary: CommentaryEvent | null;
  settings: GameSettings;
  controllerRef: React.MutableRefObject<RaceControllerHandle | null>;
  onPause: () => void;
  onOpenResults: () => void;
  tutorialStep?: string | null;
}

const CAMERA_NAMES: Record<string, string> = {
  director: 'Yönetmen', follow: 'Takip', sprint: 'Takip', drone: 'Dron', jockey: 'Jokey gözü', tv: 'TV yayını', orbit360: '360°', photofinish: 'Foto finiş',
};
const LIVE_CAMERAS = ['director', 'follow', 'jockey', 'tv', 'drone'] as const;

/** What the tempo gauge is telling the rider, in a few words. */
function tempoText(p: NonNullable<HudSnapshot['pace']>, driveReady: boolean): { text: string; tone: string } {
  if (p.stretch) return driveReady ? { text: 'Son düzlük! Sür ve kamçıla!', tone: 'go' } : { text: 'Sür! Kamçıyı biraz beklet', tone: 'warn' };
  if (p.revolution) return { text: 'Akıştasın! Güç korunuyor', tone: 'go' };
  if (p.inZone) return { text: 'Tempo güzel, böyle tut', tone: 'ok' };
  return p.effort > p.high ? { text: 'Çok hızlı! Dizgini tut', tone: 'warn' } : { text: 'Yavaş! Sür’e dokun', tone: 'low' };
}
const GATE_TEXT: Record<string, { text: string; tone: string }> = {
  perfect: { text: 'Müthiş çıkış!', tone: 'good' },
  good: { text: 'İyi çıkış', tone: 'ok' },
  early: { text: 'Erken davrandın', tone: 'bad' },
  missed: { text: 'Geç kaldın', tone: 'bad' },
};

/** Running order: the leaders plus whoever is right around the player. */
function towerRows(runners: HudSnapshot['runners'], size: number) {
  const sorted = [...runners].sort((a, b) => a.rank - b.rank);
  const me = sorted.findIndex((r) => r.isPlayer);
  if (sorted.length <= size || me < size) return sorted.slice(0, size);
  const from = Math.min(me - 1, sorted.length - (size - 2));
  return [...sorted.slice(0, 2), ...sorted.slice(from, from + size - 2)];
}

export const LiveRaceHud: React.FC<LiveRaceHudProps> = ({
  hud, commentary, settings, controllerRef, onPause, onOpenResults, tutorialStep,
}) => {
  const ctl = () => controllerRef.current;
  const [pop, setPop] = useState<{ id: number; text: string; tone: string } | null>(null);
  const [camLabel, setCamLabel] = useState<string | null>(null);
  const seen = useRef({ pop: 0, gate: 'none' as string, mode: hud.cameraMode });

  const flash = (text: string, tone: string) => setPop({ id: ++seen.current.pop, text, tone });

  const inFlow = hud.pace?.revolution ?? false;
  const wasStretch = useRef(false);
  useEffect(() => {
    if (inFlow) flash('Akışı buldun!', 'good');
  }, [inFlow]);
  useEffect(() => {
    const stretch = hud.pace?.stretch ?? false;
    if (hud.isSprinting && !stretch && !wasStretch.current) flash('Erken kamçı! Ritim bozuldu', 'bad');
    wasStretch.current = stretch;
  }, [hud.isSprinting, hud.pace?.stretch]);

  const gateQuality = hud.startGate.quality;
  useEffect(() => {
    if (gateQuality !== seen.current.gate && GATE_TEXT[gateQuality]) flash(GATE_TEXT[gateQuality].text, GATE_TEXT[gateQuality].tone);
    seen.current.gate = gateQuality;
  }, [gateQuality]);

  useEffect(() => {
    if (hud.cameraMode === seen.current.mode) return;
    seen.current.mode = hud.cameraMode;
    setCamLabel(CAMERA_NAMES[hud.cameraMode] ?? null);
    const t = window.setTimeout(() => setCamLabel(null), 1300);
    return () => window.clearTimeout(t);
  }, [hud.cameraMode]);

  useEffect(() => {
    if (!pop) return;
    const t = window.setTimeout(() => setPop(null), 900);
    return () => window.clearTimeout(t);
  }, [pop]);

  if (hud.intro) {
    return (
      <div className="lrh lrh-intro">
        <div className="lrh-bars" />
        <div className="lrh-title">
          <strong>{hud.introTitle}</strong>
          <span>{hud.distanceMeters} metre, {hud.totalRunners} at</span>
        </div>
        <button type="button" className="lrh-skip" onClick={() => ctl()?.skipIntro()}>Geç</button>
      </div>
    );
  }

  if (hud.photo) {
    return (
      <div className="lrh lrh-photo" onPointerDown={() => ctl()?.skipPhoto()}>
        <div className="lrh-shot">
          <img src={hud.photo.url} alt="Fotofiniş karesi" />
          <i className="lrh-scan" />
          <i className="lrh-wire" />
          <strong>Fotofiniş</strong>
        </div>
        <ol>
          {hud.photo.rows.map((r, i) => (
            <li key={r.place} className={r.isPlayer ? 'me' : ''} style={{ animationDelay: `${1.5 + i * 0.32}s` }}>
              <em>{r.place}</em>
              <i style={{ background: r.silk }} />
              <span>{r.name}</span>
              <small>{r.gap}</small>
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => ctl()?.skipPhoto()}>Geç</button>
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
  const nextCamera = () => {
    const i = LIVE_CAMERAS.indexOf(hud.cameraMode as (typeof LIVE_CAMERAS)[number]);
    ctl()?.setCameraMode(LIVE_CAMERAS[(i + 1) % LIVE_CAMERAS.length]);
  };
  const me = hud.runners.find((r) => r.isPlayer);
  const tired = hud.stamina < 25;
  const pace = hud.pace;
  const tempo = pace && racing ? tempoText(pace, hud.driveReady ?? false) : null;
  const lap = hud.onRail ? 'İç kulvar: güç tasarrufu' : hud.draftingActive ? 'Rüzgâr altı: güç tasarrufu' : hud.blockedAhead ? 'Önün kapalı' : null;

  return (
    <div className={`lrh ${settings.leftHandedMobile ? 'lrh-left' : ''} ${cinematic ? 'lrh-cine' : ''} ${settings.hudTextScale === 'large' ? 'lrh-large' : ''}`}>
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
      {hud.isSprinting && !cinematic && <div className="lrh-speed" />}
      {!cinematic && hud.contactSide && hud.contactFlash > 0.05 && (
        <div className={`lrh-bump lrh-bump-${hud.contactSide}`} style={{ opacity: hud.contactFlash * 0.8 }} />
      )}

      <header className="lrh-top">
        <div className="lrh-rank" aria-label={`${hud.rank}. sıradasın`}>
          <b key={hud.rank}>{hud.rank}</b>
          <span>/{hud.totalRunners}</span>
        </div>
        <div className="lrh-course">
          <div className="lrh-remain">
            <b>{done ? 'Finiş' : `${hud.remainingMeters} m`}</b>
            <span>{formatRaceTime(hud.raceTimeSec).replace(' dk', '')}</span>
          </div>
          <div className="lrh-line">
            {hud.runners.map((r) => (
              <i key={r.id} className={r.isPlayer ? 'me' : ''} style={{ left: `${r.progress * 100}%`, background: r.silkColor }} />
            ))}
          </div>
        </div>
        <button type="button" className="lrh-icon" onClick={nextCamera} aria-label="Kamerayı değiştir"><Camera size={22} /></button>
        <button type="button" className="lrh-icon" onClick={onPause} aria-label="Duraklat"><Pause size={22} /></button>
      </header>

      {!countdown && (
        <ol className="lrh-tower" aria-label="Koşu sırası">
          {towerRows(hud.runners, 5).map((r) => (
            <li key={r.id} className={r.isPlayer ? 'me' : ''}>
              <em>{r.rank}</em>
              <i style={{ background: r.silkColor }} />
              <span>{r.name}</span>
            </li>
          ))}
        </ol>
      )}

      {camLabel && <div className="lrh-cam">{camLabel}</div>}
      {commentary && !camLabel && settings.commentaryEnabled && !done && !cinematic && (
        <p className="lrh-comment" key={commentary.text}>{commentary.text}</p>
      )}
      {tutorialStep && !cinematic && <p className="lrh-tip">{tutorialStep}</p>}
      {hud.cinematic === 'overtake' && <div className="lrh-pass">{hud.duelTitle}</div>}
      {pop && !cinematic && !hud.signature?.byPlayer && <div key={`p${pop.id}`} className={`lrh-pop lrh-${pop.tone}`}>{pop.text}</div>}
      {racing && !cinematic && !pop && !hud.signature?.byPlayer && hud.driveReady && !hud.isSprinting && hud.sprintCharges > 0 && <div className="lrh-pop lrh-final">Şimdi! Kamçıla!</div>}
      {racing && !cinematic && hud.laneAdvice && (
        <div className={`lrh-advice ${hud.laneAdvice === 'inside_open' ? 'in' : 'out'}`}>{hud.laneAdvice === 'inside_open' ? 'Sol boş' : 'Sağ boş'}</div>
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
            {lap && <div className={`lrh-lap ${hud.blockedAhead && !hud.onRail && !hud.draftingActive ? 'bad' : ''}`}>{lap}</div>}
            <div className="lrh-kmh"><b>{Math.round(hud.speedKmh)}</b> km/sa</div>
            <div className="lrh-energy" role="meter" aria-label="Atın gücü" aria-valuenow={hud.stamina} aria-valuemin={0} aria-valuemax={100}>
              <i className={tired ? 'low' : ''} style={{ width: `${hud.stamina}%` }} />
              <span>Güç {hud.stamina}</span>
            </div>
            <div className="lrh-steerhint">Yönlendirmek için sürükle</div>
          </div>
          <div className="lrh-pads">
            <button
              type="button" className="lrh-pad lrh-rein" disabled={countdown}
              onPointerDown={press(() => ctl()?.setEasePace(true))}
              onPointerUp={press(() => ctl()?.setEasePace(false))}
              onPointerCancel={press(() => ctl()?.setEasePace(false))}
              onPointerLeave={press(() => ctl()?.setEasePace(false))}
              onContextMenu={(e) => e.preventDefault()}
            >
              Dizgin<small>yavaşlat</small>
            </button>
            <button
              type="button" className={`lrh-pad lrh-whip ${hud.driveReady ? 'hot' : pace?.stretch ? '' : 'early'}`} disabled={countdown || hud.sprintCharges < 1}
              onPointerDown={press(() => ctl()?.triggerSprint())} onContextMenu={(e) => e.preventDefault()}
            >
              Kamçı
              {pace?.stretch ? (
                <span className="lrh-pips">
                  {Array.from({ length: hud.sprintMaxCharges }, (_, i) => <i key={i} className={i < hud.sprintCharges ? 'on' : ''} />)}
                </span>
              ) : <small>son düzlükte</small>}
            </button>
            <button
              type="button" className={`lrh-pad lrh-drive ${countdown || tempo?.tone === 'low' || pace?.stretch ? 'ready' : ''}`}
              onPointerDown={press(() => { drive(); if (!countdown) ctl()?.setPush(true); })}
              onPointerUp={press(() => ctl()?.setPush(false))}
              onPointerCancel={press(() => ctl()?.setPush(false))}
              onPointerLeave={press(() => ctl()?.setPush(false))}
              onContextMenu={(e) => e.preventDefault()}
            >
              {countdown ? 'Çık!' : 'Sür'}
              <small>{countdown ? 'yeşilde bas' : pace?.stretch ? 'basılı tut' : 'dokun: hızlan'}</small>
            </button>
          </div>
          {pace && (
            <div className={`lrh-tempo ${tempo?.tone ?? ''}`}>
              <p>{tempo?.text ?? 'Tempoyu yeşilde tut'}</p>
              <div className="lrh-track">
                {pace.stretch ? <span className="zone all" /> : <span className="zone" style={{ left: `${pace.low}%`, width: `${pace.high - pace.low}%` }}><i style={{ width: `${pace.flow * 100}%` }} /></span>}
                <b style={{ left: `${pace.effort}%` }} />
              </div>
              <div className="lrh-ends"><span>Yavaş</span><span>Hızlı</span></div>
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
        </div>
      )}
    </div>
  );
};
