import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Pointer } from 'lucide-react';
import { playUiSound } from '../engine/AudioEngine';
import { GOOD_SEC, LATENCY_SEC, PERFECT_SEC, RING } from '../engine/riding';
import type { GameSettings, TempoControl } from '../types/game';
import { OnBack } from '../utils/backStack';
import './rideGuide.css';

/** Slower than a gallop, so that the first three touches succeed. */
const BEAT = 1.25;
const FILL = 1.5;
const GOLD = 62;
const DEEP = 2.6;

const STEPS = [
  { id: 'all', label: 'Bastır', does: 'Tek büyük atak. Son düzlüğe sakla.' },
  { id: 'push', label: 'İt', does: 'Yer kazanırsın, nefes harcar.' },
  { id: 'cruise', label: 'Rahat', does: 'Yarışın çoğu burada geçer.' },
  { id: 'hold', label: 'Topla', does: 'At yavaşlar, nefesini toplar.' },
] as const;

const TEXT: Record<TempoControl, { title: string; says: string }[]> = {
  buttons: [
    { title: 'Tempoyu dört tuş verir', says: 'Birine dokun, at o tempoda gider. Altın çerçeveyle yanan tuş o anın en doğru temposudur.' },
    { title: 'Üç doğru dokunuş, derin nefes', says: 'Beyaz halka tuşa kapandığı an seçili tuşa dokun. Üst üste üç kez tutturursan at derin nefes alır ve birkaç saniye hızlanır. Kaçırırsan baştan sayarsın.' },
    { title: 'Son düzlükte tek atak', says: 'Nefes çubuğundaki metre, kalan metreye yetince Bastır. Erken basarsan nefes bitişe yetmez. Kamçı parlayınca vur.' },
  ],
  rhythm: [
    { title: 'Tempoyu tek tuş verir', says: 'Sür’e halkayla birlikte dokundukça at temposunu bulur. Nefesi azalırsa Dizgin’i basılı tut.' },
    { title: 'Üç doğru dokunuş, derin nefes', says: 'Beyaz halka tuşa kapandığı an Sür’e dokun. Üst üste üç kez tutturursan at derin nefes alır ve birkaç saniye hızlanır. Kaçırırsan baştan sayarsın.' },
    { title: 'Son düzlükte tek atak', says: 'Nefesin kalan metreye yetince Sür’ü basılı tut. Erken davranırsan nefes bitişe yetmez. Kamçı parlayınca vur.' },
  ],
  gauge: [
    { title: 'Tempoyu tek çubuk verir', says: 'Basılı tut, çubuk dolar. Altın pencerede bırak. Pencere yukarıdaysa at hızlanır, aşağıdaysa dinlenir.' },
    { title: 'Üç isabet, derin nefes', says: 'Çubuk altın pencereye girince parmağını kaldır. Üst üste üç kez tutturursan at derin nefes alır ve birkaç saniye hızlanır. Kaçırırsan baştan sayarsın.' },
    { title: 'Son düzlükte tek atak', says: 'Nefesin kalan metreye yetince çubuğu ağzına kadar doldur. Erken davranırsan nefes bitişe yetmez. Kamçı parlayınca vur.' },
  ],
};

interface Props {
  settings: GameSettings;
  /** What the last button says. */
  cta: string;
  onDone: () => void;
  onBack: () => void;
  onNever?: () => void;
}

/** Three pictures on the way into the first race: the controls, the three touches in time (to be tried at once) and the attack. */
export const RideGuide: React.FC<Props> = ({ settings, cta, onDone, onBack, onNever }) => {
  const [at, setAt] = useState(0);
  const mode = settings.tempoControl;
  const page = TEXT[mode][at];
  const last = at === TEXT[mode].length - 1;
  const back = () => (at ? setAt(at - 1) : onBack());
  return (
    <div className={`rg ${settings.leftHandedMobile ? 'rg-left' : ''}`} role="dialog" aria-label="Nasıl sürülür">
      <OnBack run={back} />
      <header>
        <button type="button" onClick={back} aria-label="Geri"><ArrowLeft size={22} /></button>
        <ol aria-label={`${at + 1}. adım, toplam ${TEXT[mode].length}`}>{TEXT[mode].map((p, i) => <li key={p.title} className={i <= at ? 'on' : ''} />)}</ol>
        <button type="button" onClick={onDone}>Atla</button>
      </header>
      <section className="rg-show" key={`${mode}${at}`}>
        {at === 0 ? <Controls mode={mode} /> : at === 1 ? <Practice mode={mode} volume={settings.masterVolume} /> : <Attack mode={mode} />}
      </section>
      <section className="rg-text" aria-live="polite">
        <h2>{page.title}</h2>
        <p>{page.says}</p>
      </section>
      <footer>
        <button type="button" className="clay-btn-amber clay-press" onClick={() => { playUiSound('confirm', settings.masterVolume, false); if (last) onDone(); else setAt(at + 1); }}>{last ? cta : 'Devam'}</button>
        {last && onNever && <button type="button" className="rg-never" onClick={onNever}>Bir daha gösterme</button>}
      </footer>
    </div>
  );
};

const Controls: React.FC<{ mode: TempoControl }> = ({ mode }) => {
  if (mode === 'buttons') {
    return (
      <ul className="rg-ladder">
        {STEPS.map((s, i) => <li key={s.id} data-step={s.id} style={{ '--i': i } as React.CSSProperties}><span>{s.does}</span><b>{s.label}</b></li>)}
      </ul>
    );
  }
  if (mode === 'rhythm') return <div className="rg-pair"><span className="rg-pad small">Dizgin<small>nefes topla</small></span><span className="rg-pad">Sür<small>halkada dokun</small></span></div>;
  return <div className="rg-pair"><i className="rg-tube demo"><u /><em /></i><p>Tut<br />ve altında<br />bırak</p></div>;
};

type Verdict = { n: number; text: string; good: boolean };

/** The same ring, the same bar and the same windows as in the race. A finger shows how; the first touch takes over from it. */
const Practice: React.FC<{ mode: TempoControl; volume: number }> = ({ mode, volume }) => {
  const root = useRef<HTMLDivElement | null>(null);
  const [run, setRun] = useState(0);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [tried, setTried] = useState(false);
  const s = useRef({ clock: 0, run: 0, deep: 0, breath: 58, mine: false, fill: 0, held: false, wait: 0.5, shown: -1, n: 0, press: 0 });
  const bar = mode === 'gauge';

  const judge = (offSec: number) => {
    const g = s.current;
    const off = Math.abs(offSec - LATENCY_SEC);
    const hit = off <= GOOD_SEC;
    if (g.deep > 0) return;
    g.run = hit ? g.run + 1 : 0;
    g.breath = Math.max(30, Math.min(100, g.breath + (hit ? 3 : -4)));
    let text = !hit ? (offSec < 0 ? 'Erken' : 'Geç') : off <= PERFECT_SEC ? 'Tam isabet' : 'İyi';
    if (g.run >= RING) {
      g.deep = DEEP;
      g.breath = Math.min(100, g.breath + 18);
      text = 'Derin nefes!';
    }
    if (g.mine) playUiSound(hit ? 'confirm' : 'nav', volume * 0.8, false);
    setRun(g.run);
    setVerdict({ n: ++g.n, text, good: hit });
  };
  const touch = () => {
    const g = s.current;
    const phase = (g.clock % BEAT) / BEAT;
    judge((phase > 0.5 ? phase - 1 : phase) * BEAT);
    g.press = 0.16;
  };
  const letGo = () => {
    const g = s.current;
    if (!g.held) return;
    g.held = false;
    g.wait = 0.45;
    judge(((g.fill - GOLD) / 100) * FILL);
  };

  useEffect(() => {
    let id = 0;
    let was = performance.now();
    const turn = (now: number) => {
      const g = s.current;
      const el = root.current;
      const dt = Math.min(0.05, (now - was) / 1000);
      was = now;
      const before = Math.floor((g.clock - LATENCY_SEC) / BEAT);
      g.clock += dt;
      g.press = Math.max(0, g.press - dt);
      if (g.deep > 0) {
        g.deep -= dt;
        if (g.deep <= 0) { g.deep = 0; g.run = 0; setRun(0); }
      }
      if (!g.mine) g.breath += (58 - g.breath) * dt * (g.deep > 0 ? 0 : 0.25);
      if (bar) {
        g.wait -= dt;
        if (!g.mine && !g.held && g.wait <= 0) { g.held = true; g.fill = 0; }
        if (g.held) {
          g.fill += (dt / FILL) * 100;
          if (g.fill >= 100 || (!g.mine && g.fill >= GOLD + 2)) letGo();
        } else g.fill = Math.max(0, g.fill - dt * 420);
      } else if (!g.mine && Math.floor((g.clock - LATENCY_SEC) / BEAT) > before) touch();
      if (el) {
        const beat = (g.clock % BEAT) / BEAT;
        el.style.setProperty('--ring', (1 + (1 - beat) * 0.75).toFixed(3));
        el.style.setProperty('--ring-on', (beat < 0.08 ? 0 : 0.3 + beat * 0.7).toFixed(2));
        el.style.setProperty('--breath', `${g.breath.toFixed(1)}%`);
        el.style.setProperty('--fill', (Math.min(100, g.fill) / 100).toFixed(3));
        el.classList.toggle('now', bar ? g.held && Math.abs(g.fill - GOLD) <= (GOOD_SEC / FILL) * 100 : beat > 0.86 || beat < 0.13);
        el.classList.toggle('down', bar ? g.held : g.press > 0);
      }
      id = requestAnimationFrame(turn);
    };
    id = requestAnimationFrame(turn);
    return () => cancelAnimationFrame(id);
  }, [mode]);

  const take = () => {
    const g = s.current;
    if (g.mine) return;
    g.mine = true;
    g.run = 0;
    g.deep = 0;
    g.held = false;
    setRun(0);
    setTried(true);
  };
  const half = (GOOD_SEC / FILL) * 100;
  return (
    <div ref={root} className={`rg-try ${run >= RING ? 'deep' : ''}`}>
      <div className="rg-count" aria-label={`${run} / ${RING}`}>{Array.from({ length: RING }, (_, i) => <i key={i} className={run > i ? 'on' : ''}>{i + 1}</i>)}</div>
      <button
        type="button" className={bar ? 'rg-hold' : mode === 'rhythm' ? 'rg-pad' : 'rg-key'} aria-label={bar ? 'Basılı tut, altında bırak' : 'Halka kapanınca dokun'}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          e.preventDefault();
          take();
          if (!bar) return touch();
          e.currentTarget.setPointerCapture(e.pointerId);
          s.current.held = true;
          s.current.fill = 0;
        }}
        onPointerUp={() => bar && letGo()} onPointerCancel={() => bar && letGo()}
      >
        {bar ? <i className="rg-tube"><u /><em style={{ bottom: `${GOLD - half}%`, height: `${half * 2}%` }} /></i> : <><i className="rg-halo" />{mode === 'rhythm' ? 'Sür' : 'Rahat'}</>}
        {!tried && <Pointer className="rg-finger" size={46} aria-hidden="true" />}
      </button>
      <p className={`rg-verdict ${verdict?.good ? 'good' : ''}`} key={verdict?.n}>{verdict?.text ?? '\u00a0'}</p>
      <div className="rg-breath"><i /><span>Nefes</span></div>
      <p className="rg-hint">{tried ? 'Üst üste üç kez tuttur' : 'Şimdi sen dene'}</p>
    </div>
  );
};

const Attack: React.FC<{ mode: TempoControl }> = ({ mode }) => (
  <div className="rg-attack">
    <div className="rg-road"><i /><b>Kalan 450 m</b></div>
    <div className="rg-breath"><i /><span>Nefes</span><b>{mode === 'buttons' ? 'Bastır' : 'Atak'}: son 450 m</b></div>
    <div className="rg-pair">
      <span className="rg-pad whip">Kamçı</span>
      {mode === 'buttons' ? <span className="rg-key all">Bastır</span> : mode === 'rhythm' ? <span className="rg-pad held">Sür<small>basılı tut</small></span> : <i className="rg-tube full"><u /></i>}
    </div>
  </div>
);

type Shown = Pick<Props, 'settings' | 'cta' | 'onNever'> & { go?: () => void; cancelled?: () => void };
let shown: Shown | null = null;
let redraw: () => void = () => {};
/** Puts the pictures over whatever is on the screen; null takes them away. */
export const showGuide = (next: Shown | null) => {
  shown = next;
  redraw();
};

/** Stands beside the screens of the game, so that any of them can call for the pictures. */
export const GuideHost: React.FC = () => {
  const [, again] = useState(0);
  useEffect(() => {
    redraw = () => again((n) => n + 1);
    redraw();
    return () => { redraw = () => {}; };
  }, []);
  if (!shown) return null;
  const { go, cancelled, onNever, ...rest } = shown;
  const close = (then?: () => void) => () => { showGuide(null); then?.(); };
  return <RideGuide {...rest} onDone={close(go)} onBack={close(cancelled)} onNever={onNever && close(() => { onNever(); go?.(); })} />;
};
