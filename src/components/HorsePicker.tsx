import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Table } from 'lucide-react';
import { JOCKEYS } from '../data/roster';
import { stableHorses } from '../data/stable';
import { signatureOf } from '../data/signatures';
import { playUiSound } from '../engine/AudioEngine';
import { distanceMisfit, LEG_TYPES } from '../engine/pacing';
import { dayForm, dayPoints, MOOD_WORDS } from '../engine/raceDay';
import { planFor, rememberPlan } from '../engine/racePlans';
import { PLANS, plansFor } from '../engine/tactics';
import { horsePoints, outOf100 } from '../engine/raceRating';
import { applyUpgradesToStats } from '../engine/RaceSimulationEngine';
import { getHorseUpgrades } from '../engine/SaveGameManager';
import { CareerSaveData, HorseBaseStats, HorseProfile, RunningStyle, SurfaceType, TrackConditionType, WeatherType } from '../types/game';
import { portraitOf } from './horsePortraits';
import { HorseTable } from './HorseTable';
import './horsePicker.css';

export type Suitability = { tone: 'good' | 'mid' | 'bad'; label: string };

interface HorsePickerProps {
  save: CareerSaveData;
  masterVolume: number;
  horseId: string;
  jockeyId: string;
  title: string;
  subtitle: string;
  cta: string;
  /** The race being entered; without it the horse is judged on its own. */
  race?: { surface: SurfaceType; distanceMeters: number; /** Of the race itself: the mood of the day follows from it. */ seed?: number; weather?: WeatherType; going?: TrackConditionType };
  suitability?: (horse: HorseProfile) => Suitability;
  onHorse: (id: string) => void;
  onJockey: (id: string) => void;
  onConfirm: () => void;
  onBack: () => void;
}


const SURFACES: Record<SurfaceType, string> = { turf: 'Çim', dirt: 'Kum', synthetic: 'Sentetik' };
const COATS: Record<HorseProfile['visuals']['coat'], string> = { doru: 'Doru', al: 'Al', kir: 'Kır', siyah: 'Siyah', yagiz: 'Yağız', kula: 'Kula', boz: 'Boz' };
const STATS: [keyof HorseBaseStats, string][] = [
  ['speed', 'Hız'],
  ['stamina', 'Dayanım'],
  ['sprint', 'Sprint'],
  ['acceleration', 'Kalkış'],
  ['cornering', 'Viraj'],
  ['wetTrack', 'Islak pist'],
];
const DOTS = { good: '#1d9a58', mid: '#e79a18', bad: '#d5453f' };
const NEAR = 800;
const FAR = 2800;
const at = (m: number) => `${(Math.max(0, Math.min(1, (m - NEAR) / (FAR - NEAR))) * 100).toFixed(1)}%`;

export function distanceNote(range: [number, number], meters: number): { ok: boolean; text: string } {
  const off = distanceMisfit(range, meters);
  if (off === 0) return { ok: true, text: `${meters} m tam ona göre` };
  return off > 0
    ? { ok: false, text: `${off} m uzun, gücü erken biter` }
    : { ok: false, text: `${-off} m kısa, temposu zor oturur` };
}

/** Full-screen horse choice, laid over the live 3D stage that shows the horse being considered. */
export const HorsePicker: React.FC<HorsePickerProps> = (props) => {
  const { save, masterVolume, race, suitability, onBack } = props;
  const horses = stableHorses();
  const index = Math.max(0, horses.findIndex((h) => h.id === props.horseId));
  const horse = horses[index];
  const [, planChanged] = useState(0);
  const [table, setTable] = useState(false);
  const plan = planFor(horse);
  const day = race?.seed === undefined ? null : dayForm({ ...race, seed: race.seed }, horse);
  const stats = applyUpgradesToStats(horse.stats, getHorseUpgrades(save, horse.id), save.highestUnlockedStage);
  const verdict = suitability?.(horse);
  const note = race && distanceNote(horse.preferredDistances, race.distanceMeters);
  const surfaceFits = !race || horse.preferredSurfaces.includes(race.surface);
  const signature = signatureOf(horse);
  const stripRef = useRef<HTMLDivElement>(null);
  const infoRef = useRef<HTMLElement>(null);

  const pick = (i: number) => {
    playUiSound('tab', masterVolume, false);
    props.onHorse(horses[(i + horses.length) % horses.length].id);
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const tableRef = useRef(table);
  tableRef.current = table;
  const indexRef = useRef(index);
  indexRef.current = index;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft') pickRef.current(indexRef.current - 1);
      else if (e.code === 'ArrowRight') pickRef.current(indexRef.current + 1);
      else if (e.code === 'Escape') (tableRef.current ? setTable(false) : onBack());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  useEffect(() => {
    const strip = stripRef.current;
    const card = strip?.children[index] as HTMLElement | undefined;
    if (!strip || !card) return;
    strip.scrollTo({
      left: card.offsetLeft - strip.offsetLeft - (strip.clientWidth - card.offsetWidth) / 2,
      top: card.offsetTop - strip.offsetTop - (strip.clientHeight - card.offsetHeight) / 2,
    });
    infoRef.current?.scrollTo({ top: 0 });
  }, [index]);

  return (
    <div className="hp" role="dialog" aria-label="At seçimi">
      <header className="hp-top">
        <button type="button" className="hp-back clay-btn-cream clay-press" onClick={onBack} aria-label="Geri">
          <ArrowLeft size={22} />
        </button>
        <div className="hp-race">
          <b>{props.title}</b>
          <span>{props.subtitle}</span>
        </div>
        <button type="button" className="hp-table clay-btn-amber clay-press" onClick={() => { playUiSound('tab', masterVolume, false); setTable(true); }}>
          <Table size={18} /> Tablo
        </button>
      </header>

      <div className="hp-stage">
        <button type="button" className="clay-btn-cream clay-press" onClick={() => pick(index - 1)} aria-label="Önceki at">
          <ChevronLeft size={26} />
        </button>
        <button type="button" className="clay-btn-cream clay-press" onClick={() => pick(index + 1)} aria-label="Sonraki at">
          <ChevronRight size={26} />
        </button>
      </div>

      <div className="hp-strip" ref={stripRef}>
        {horses.map((h, i) => {
          const fit = suitability?.(h);
          return (
            <button key={h.id} type="button" className="hp-horse" aria-pressed={i === index} onClick={() => pick(i)}>
              <img src={portraitOf(h.id)} alt="" width={256} height={256} />
              {fit && <span className="dot" style={{ background: DOTS[fit.tone] }} title={fit.label} />}
              <span className="name">{h.name}</span>
              <span className="style">{LEG_TYPES[h.style].label}</span>
            </button>
          );
        })}
      </div>

      <section className="hp-info" ref={infoRef} aria-live="polite">
        <div className="hp-head">
          <div>
            <h2>{horse.name}</h2>
            <p>
              {horse.morphology.breed === 'arap' ? 'Safkan Arap' : 'Safkan İngiliz'}, {horse.coatUnknown ? 'donu bilinmiyor' : COATS[horse.visuals.coat].toLocaleLowerCase('tr')}
              {horse.estimated && ', puanlar tahmini'}
            </p>
          </div>
          <div className="hp-points"><b>{horsePoints(horse, stats)}<small>/100</small></b>{verdict && <span className={`hp-verdict ${verdict.tone}`}>{verdict.label}</span>}</div>
        </div>

        {day && (
          <div className="hp-label" style={{ margin: 0 }}>
            <span>Bugün</span>
            <b className={dayPoints(day) >= 1 ? 'ok' : dayPoints(day) <= -2 ? 'warn' : ''}>
              {MOOD_WORDS[day.mood]}, {day.trip > 0.25 ? 'mesafe tam ona göre' : day.trip < -0.25 ? 'mesafe ona ters' : 'mesafeyi idare eder'}
            </b>
          </div>
        )}

        <div>
          <div className="hp-label">
            <span>Taktik</span>
            <b>{plan === horse.style ? 'Atına en uygunu' : 'Senin seçimin'}</b>
          </div>
          <div className="hp-legs" role="radiogroup" aria-label="Taktik" style={{ gridTemplateColumns: `repeat(${plansFor(horse.style).length}, 1fr)` }}>
            {plansFor(horse.style).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={s === plan} className={s === plan ? 'on' : ''}
                onClick={() => { playUiSound('tab', masterVolume, false); rememberPlan(horse.id, s); planChanged((n) => n + 1); }}>
                {PLANS[s].label}
              </button>
            ))}
          </div>
          <p className="hp-plan">{PLANS[plan].how}</p>
        </div>

        <div>
          <div className="hp-label">
            <span>İdeal mesafe</span>
            {note ? <b className={note.ok ? 'ok' : 'warn'}>{note.text}</b> : <b>{horse.preferredDistances.join(' - ')} m</b>}
          </div>
          <div className="hp-dist">
            <i style={{ left: at(horse.preferredDistances[0]), right: `calc(100% - ${at(horse.preferredDistances[1])})` }} />
            {race && <em style={{ left: at(race.distanceMeters) }} />}
          </div>
          <div className="hp-dist-scale">
            <span>{NEAR} m</span>
            <span>
              {horse.preferredDistances[0]} - {horse.preferredDistances[1]} m
            </span>
            <span>{FAR} m</span>
          </div>
        </div>

        <div className="hp-label" style={{ margin: 0 }}>
          <span>Sevdiği pist</span>
          <b className={race ? (surfaceFits ? 'ok' : 'warn') : ''}>
            {horse.preferredSurfaces.map((s) => SURFACES[s]).join(', ')}
            {race && !surfaceFits && ` (bu koşu ${SURFACES[race.surface].toLocaleLowerCase('tr')})`}
          </b>
        </div>

        <div className="hp-stats">
          {STATS.map(([key, label]) => (
            <div key={key} className="hp-stat">
              <span>{label}</span>
              <i style={{ '--v': Math.max(0.04, outOf100(stats[key]) / 100) } as React.CSSProperties} />
              <b>{outOf100(stats[key])}</b>
            </div>
          ))}
        </div>

        <p className="hp-sign">
          <b>{signature.name}.</b> {signature.how}
        </p>

        <div>
          <div className="hp-label">
            <span>Jokey</span>
            <b>{JOCKEYS.find((j) => j.id === props.jockeyId)?.specialtyLabel}</b>
          </div>
          <div className="hp-jockeys">
            {JOCKEYS.map((j) => (
              <button
                key={j.id}
                type="button"
                aria-pressed={j.id === props.jockeyId}
                onClick={() => {
                  playUiSound('tab', masterVolume, false);
                  props.onJockey(j.id);
                }}
              >
                <i style={{ background: j.silkPrimary }} />
                {j.name}
              </button>
            ))}
          </div>
        </div>
      </section>

      {table && <HorseTable horses={horses} horseId={horse.id} race={race} onClose={() => setTable(false)} onPick={(id) => { playUiSound('tab', masterVolume, false); props.onHorse(id); setTable(false); }} />}

      <div className="hp-cta">
        <button type="button" className="clay-btn-amber clay-press" onClick={props.onConfirm}>
          {props.cta}
          <ChevronRight size={24} strokeWidth={3} />
        </button>
      </div>
    </div>
  );
};
