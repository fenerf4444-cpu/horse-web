import { WEATHER_NAMES } from '../data/weather';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OnBack } from '../utils/backStack';
import { ArrowLeft, ChevronLeft, ChevronRight, Dice5 } from 'lucide-react';
import { CareerSaveData } from '../types/game';
import { TjkComputedRunner, TjkHippodromeProgram, TjkHippodromeSummary, TjkRaceEntry, TjkSilkSpec } from '../types/tjk';
import { fetchDailyHippodromes, fetchHippodromeProgram } from '../engine/TjkDataService';
import { playUiSound } from '../engine/AudioEngine';
import { Showcase3DCanvas } from './Showcase3DCanvas';
import { inOwnColours, loadSilk, silkIdOf, silkUrl } from '../engine/silkImage';
import './tjkScreen.css';

type Step = 'hippos' | 'races' | 'mount';

export interface TjkLaunchPayload {
  dateStr: string;
  program: TjkHippodromeProgram;
  race: TjkRaceEntry;
  runner: TjkComputedRunner;
  isRandomPick: boolean;
}

interface TjkLiveModeScreenProps {
  save: CareerSaveData;
  initialContext?: { dateStr?: string; hippoKey?: string; raceNo?: number } | null;
  onStartTjkRace: (payload: TjkLaunchPayload) => void;
  onBack: () => void;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return getTodayIsoDate();
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  dt.setDate(dt.getDate() + deltaDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const STYLES: Record<TjkComputedRunner['style'], string> = { KACAK: 'Kaçak', ORTA: 'Orta grup', BEKLEME: 'Beklemeci' };
const SURFACES: Record<TjkRaceEntry['surface'], string> = { turf: 'Çim', dirt: 'Kum', synthetic: 'Sentetik' };
const COATS: Record<TjkComputedRunner['horse']['coat'], string> = { DORU: 'doru', AL: 'al', KIR: 'kır', YAGIZ: 'yağız', KULA: 'kula' };
const dayName = (iso: string) =>
  iso === getTodayIsoDate() ? 'Bugün' : new Date(`${iso}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });

const Silk: React.FC<{ silk: TjkSilkSpec; image: string | null; number: number }> = ({ silk, image, number }) => {
  const [missing, setMissing] = useState(false);
  if (image && !missing) {
    return (
      <div className="tj-silk">
        <img src={silkUrl(image)} alt="" onError={() => setMissing(true)} />
        <i />
        <b>{number}</b>
      </div>
    );
  }
  const uid = `silk_${number}_${silk.bodyColor.replace('#', '')}_${silk.pattern}`;
  return (
    <div className="tj-silk">
      <svg viewBox="0 0 64 64">
        <defs>
          <clipPath id={`${uid}_torso`}>
            <path d="M18 18 L46 18 L48 56 L16 56 Z" />
          </clipPath>
        </defs>
        {/* Helmet / Cap */}
        <path d="M22 14 C22 7, 42 7, 42 14 Z" fill={silk.capColor} stroke="#0f172a" strokeWidth="1.5" />
        <rect x="38" y="12.5" width="8" height="2.4" rx="1" fill={silk.accentColor} />
        {/* Sleeves */}
        <path d="M18 18 L7 31 L13 36 L19 27 Z" fill={silk.sleeveColor} stroke="#0f172a" strokeWidth="1.5" />
        <path d="M46 18 L57 31 L51 36 L45 27 Z" fill={silk.sleeveColor} stroke="#0f172a" strokeWidth="1.5" />
        {/* Torso Base */}
        <path d="M18 18 L46 18 L48 56 L16 56 Z" fill={silk.bodyColor} stroke="#0f172a" strokeWidth="1.6" />
        {/* Pattern Overlay */}
        <g clipPath={`url(#${uid}_torso)`}>
          {silk.pattern === 'stripes' && (
            <>
              <rect x="23" y="16" width="4.5" height="42" fill={silk.accentColor} />
              <rect x="36.5" y="16" width="4.5" height="42" fill={silk.accentColor} />
            </>
          )}
          {silk.pattern === 'sash' && (
            <polygon points="14,18 22,18 50,56 42,56" fill={silk.accentColor} />
          )}
          {silk.pattern === 'halves' && (
            <rect x="32" y="16" width="18" height="42" fill={silk.accentColor} />
          )}
          {silk.pattern === 'checks' && (
            <>
              <rect x="16" y="18" width="16" height="19" fill={silk.accentColor} />
              <rect x="32" y="37" width="16" height="19" fill={silk.accentColor} />
            </>
          )}
          {silk.pattern === 'diamond' && (
            <polygon points="32,23 41,36 32,49 23,36" fill={silk.accentColor} />
          )}
          {silk.pattern === 'dots' && (
            <>
              <circle cx="25" cy="27" r="3" fill={silk.accentColor} />
              <circle cx="39" cy="27" r="3" fill={silk.accentColor} />
              <circle cx="32" cy="37" r="3" fill={silk.accentColor} />
              <circle cx="25" cy="47" r="3" fill={silk.accentColor} />
              <circle cx="39" cy="47" r="3" fill={silk.accentColor} />
            </>
          )}
          {silk.pattern === 'stars' && (
            <>
              <polygon points="32,24 34,30 40,30 35,34 37,40 32,36 27,40 29,34 24,30 30,30" fill={silk.accentColor} />
            </>
          )}
        </g>
        {/* Collar */}
        <path d="M26 18 Q32 23 38 18" fill="none" stroke={silk.accentColor} strokeWidth="2" />
        <circle cx="32" cy="37" r="5.5" fill="#d0101c" stroke="#fff" strokeWidth="1.3" />
      </svg>
      <b>{number}</b>
    </div>
  );
};

/** The day's programme: racecourse, race, horse. Touching a horse starts the race on it. */
export const TjkLiveModeScreen: React.FC<TjkLiveModeScreenProps> = ({ initialContext, onStartTjkRace, onBack }) => {
  const [dateStr, setDateStr] = useState(() => initialContext?.dateStr || getTodayIsoDate());
  const [step, setStep] = useState<Step>('hippos');
  const [live, setLive] = useState(true);
  const [hippodromes, setHippodromes] = useState<TjkHippodromeSummary[] | null>(null);
  const [program, setProgram] = useState<TjkHippodromeProgram | null>(null);
  const [raceNo, setRaceNo] = useState(1);
  const [shownNo, setShownNo] = useState<number | null>(null);
  /** Only the latest request may fill the screen. */
  const request = useRef(0);

  const openHippo = useCallback(async (date: string, hippo: TjkHippodromeSummary, wantedRace?: number) => {
    const id = ++request.current;
    setProgram(null);
    setStep(wantedRace ? 'mount' : 'races');
    const next = await fetchHippodromeProgram(date, hippo);
    if (id !== request.current) return;
    setProgram(next);
    setRaceNo(next.races.some((r) => r.no === wantedRace) ? wantedRace! : (next.races[0]?.no ?? 1));
  }, []);

  const openDay = useCallback(async (date: string, hippoKey?: string, wantedRace?: number) => {
    const id = ++request.current;
    setDateStr(date);
    setHippodromes(null);
    setProgram(null);
    setStep('hippos');
    const res = await fetchDailyHippodromes(date);
    if (id !== request.current) return;
    setLive(res.source === 'tjk_live');
    setHippodromes(res.hippodromes);
    const back = hippoKey && res.hippodromes.find((h) => h.key === hippoKey);
    if (back) void openHippo(date, back, wantedRace);
  }, [openHippo]);

  useEffect(() => {
    void openDay(dateStr, initialContext?.hippoKey, initialContext?.raceNo);
    // Only when the screen opens; later days are opened by the date buttons.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const race = program?.races.find((r) => r.no === raceNo) ?? program?.races[0] ?? null;
  const [, setSilksIn] = useState(0);
  useEffect(() => {
    // Ready before the horses line up, so the riders walk out in their real colours
    let gone = false;
    const ids = (race?.runners ?? []).map((r) => silkIdOf(r.horse.silkText)).filter((id) => id !== null);
    void Promise.all(ids.map(loadSilk)).then(() => !gone && setSilksIn((k) => k + 1));
    return () => {
      gone = true;
    };
  }, [race]);
  const favourite = useMemo(() => race && [...race.runners].sort((a, b) => b.pFinal - a.pFinal)[0], [race]);
  const byAgf = race?.runners.some((r) => r.horse.agf1 > 0) ?? false;
  const shown = race?.runners.find((r) => r.horse.no === shownNo) ?? favourite;

  const back = () => {
    playUiSound('back', 0.4, false);
    if (step === 'mount') setStep('races');
    else if (step === 'races') setStep('hippos');
    else onBack();
  };
  const browse = (by: number) => {
    if (!race || !shown) return;
    playUiSound('tab', 0.35, false);
    const i = race.runners.indexOf(shown);
    setShownNo(race.runners[(i + by + race.runners.length) % race.runners.length].horse.no);
  };
  const ride = (runner: TjkComputedRunner, isRandomPick = false) => {
    if (!program || !race) return;
    playUiSound('confirm', 0.55, false);
    onStartTjkRace({ dateStr, program, race, runner, isRandomPick });
  };
  const openRace = (no: number) => {
    playUiSound('confirm', 0.4, false);
    setRaceNo(no);
    setShownNo(null);
    setStep('mount');
  };

  const title = step === 'hippos' ? 'Canlı yarışlar' : step === 'races' ? (program?.city ?? 'Koşular') : race ? `${program?.city} ${race.no}. koşu` : 'Koşu';

  return (
    <div className="tj clay-screen-bg">
      {step !== 'hippos' && <OnBack run={back} />}
      <header className="tj-top">
        <button type="button" className="clay-btn-cream clay-press" onClick={back} aria-label="Geri"><ArrowLeft size={22} /></button>
        <div className="tj-title">
          <h1>{title}</h1>
          {step === 'mount' && race ? (
            <p>{race.distanceMeters} m {SURFACES[race.surface].toLocaleLowerCase('tr')}, {(race.reported?.weather || WEATHER_NAMES[race.weather]).toLocaleLowerCase('tr')}{Number.isFinite(race.reported?.tempC) ? ` ${race.reported!.tempC}°` : ''}{race.reported?.going ? `, pist ${race.reported.going.toLocaleLowerCase('tr')}` : ''}</p>
          ) : step !== 'hippos' && <p>{dayName(dateStr)}</p>}
        </div>
        {step === 'hippos' && (
          <div className="tj-day clay-inset">
            <button type="button" onClick={() => void openDay(shiftIsoDate(dateStr, -1))} aria-label="Önceki gün"><ChevronLeft size={20} /></button>
            <label>
              {dayName(dateStr)}
              <input type="date" value={dateStr} onChange={(e) => e.target.value && void openDay(e.target.value)} aria-label="Yarış günü" />
            </label>
            <button type="button" onClick={() => void openDay(shiftIsoDate(dateStr, 1))} aria-label="Sonraki gün"><ChevronRight size={20} /></button>
          </div>
        )}
      </header>

      {step === 'hippos' && (
        <main className="tj-list">
          {!hippodromes && <p className="tj-wait">Günün programı geliyor</p>}
          {hippodromes?.length === 0 && <p className="tj-wait">Bu gün için yarış yok. Başka bir gün seç.</p>}
          {hippodromes?.map((h) => (
            <button key={h.key} type="button" className="tj-row clay-card clay-press" onClick={() => { playUiSound('confirm', 0.45, false); void openHippo(dateStr, h); }}>
              <span><strong>{h.city}</strong><small>{h.isNight ? 'Gece' : 'Gündüz'}, ilk koşu {h.firstRaceTime}, {h.surfaces.map((x) => SURFACES[x].toLocaleLowerCase('tr')).join(' ve ')}</small></span>
              <b>{h.raceCount}<small>koşu</small></b>
              <ChevronRight size={24} />
            </button>
          ))}
          {hippodromes && !live && <p className="tj-note">Günün bültenine ulaşılamadı. Oyunun kendi hazırladığı günlük program gösteriliyor.</p>}
        </main>
      )}

      {step === 'races' && (
        <main className="tj-list">
          {!program && <p className="tj-wait">Koşular geliyor</p>}
          {program?.races.map((r) => (
            <button key={r.no} type="button" className="tj-row clay-card clay-press" onClick={() => openRace(r.no)}>
              <em>{r.no}</em>
              <span><strong>{r.name.replace(/^\d+\. Koşu · /, '')}</strong><small>{r.time}, {r.breed === 'ARAP' ? 'Arap' : 'İngiliz'}, {r.runners.length} at, {r.prizeLabel}</small></span>
              <b>{r.distanceMeters}<small>{SURFACES[r.surface].toLocaleLowerCase('tr')}</small></b>
              <ChevronRight size={24} />
            </button>
          ))}
        </main>
      )}

      {step === 'mount' && !race && <p className="tj-wait">Atlar geliyor</p>}
      {step === 'mount' && race && shown && (
        <main className="tj-mount">
          <section className="tj-stage" aria-label={`${shown.horse.name} yakından`}>
            <Showcase3DCanvas mode="window" horse={shown.gameHorse} jockey={inOwnColours(shown.gameJockey)} number={shown.horse.no} equippedGear={shown.gameHorse.defaultGear} autoRotate />
            <button type="button" className="prev clay-btn-cream" onClick={() => browse(-1)} aria-label="Önceki at"><ChevronLeft size={26} /></button>
            <button type="button" className="next clay-btn-cream" onClick={() => browse(1)} aria-label="Sonraki at"><ChevronRight size={26} /></button>
            <div className="tj-plate">
              <div>
                <h2>{shown.horse.no}. {shown.horse.name}</h2>
                <p>{shown.horse.age} yaşında {COATS[shown.horse.coat]}, {STYLES[shown.style].toLocaleLowerCase('tr')}. Jokey {shown.horse.jockeyName}</p>
                <p className="tj-points"><b>{shown.points}</b>/100 puan</p>
              </div>
              <button type="button" className="clay-btn-amber clay-press" onClick={() => ride(shown)}>Yarış</button>
            </div>
          </section>

          <nav className="tj-races" aria-label="Koşular">
            {program!.races.map((r) => (
              <button key={r.no} type="button" aria-pressed={r.no === race.no} onClick={() => openRace(r.no)}>{r.no}. koşu</button>
            ))}
          </nav>

          <div className="tj-hint">
            <span>Atına dokun, yarış başlasın. <small>Büyük sayı atın 100 üzerinden puanı: koşunun handikap seviyesi ve {byAgf ? 'AGF’deki yeri' : 'son koşuları'}.</small></span>
            <button type="button" className="clay-btn-cream clay-press" onClick={() => ride(race.runners[Math.floor(Math.random() * race.runners.length)], true)}>
              <Dice5 size={20} /> Rastgele
            </button>
          </div>

          <div className="tj-runners">
            {[...race.runners].sort((a, b) => b.pFinal - a.pFinal).map((r) => (
              <button key={r.horse.no} type="button" className={`tj-runner clay-press ${r === shown ? 'on' : ''}`} onClick={() => ride(r)}>
                <Silk silk={r.horse.silk} image={silkIdOf(r.horse.silkText)} number={r.horse.no} />
                <span>
                  <strong>{r.horse.name}</strong>
                  <small>{r.horse.jockeyName}, {r.horse.weightKg.toFixed(0)} kg, {STYLES[r.style].toLocaleLowerCase('tr')}</small>
                  <i style={{ '--v': r.points / 100 } as React.CSSProperties} />
                </span>
                <b className={r === favourite ? 'fav' : ''}>{r.points}<small>{byAgf ? 'AGF' : 'Şans'} %{(r.pFinal * 100).toFixed(0)}</small></b>
              </button>
            ))}
          </div>
        </main>
      )}
    </div>
  );
};
