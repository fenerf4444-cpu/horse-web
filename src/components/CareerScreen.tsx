import React, { useState } from 'react';
import { OnBack } from '../utils/backStack';
import { ArrowLeft, Check, Dumbbell, Lock, Plus } from 'lucide-react';
import { HIPPODROMES, HORSES, JOCKEYS } from '../data/roster';
import { findHorse } from '../data/stable';
import { CHAPTERS, NEW_HORSE, PROLOGUE, StoryLine, StoryOption, TWIST_TEXT } from '../data/story';
import { playUiSound } from '../engine/AudioEngine';
import {
  buyHorse, chapterNo, chapterOf, choose, endingOf, honourWord, lira, nextSeason, prepRace, priceOf, rightsLeft, rivalOf, seasonDone, stageOf, startStory, StoryOutcome, twistOf,
  WINS_PER_RIGHT, winsToNextRight,
} from '../engine/careerStory';
import { LEG_TYPES } from '../engine/pacing';
import { CareerSaveData, StorySave, SurfaceType } from '../types/game';
import { distanceNote, HorsePicker } from './HorsePicker';
import { portraitOf } from './horsePortraits';
import { Showcase3DCanvas } from './Showcase3DCanvas';
import { StoryScene } from './StoryScene';
import './careerScreen.css';

interface CareerScreenProps {
  save: CareerSaveData;
  masterVolume: number;
  /** The race just ridden, told once. */
  outcome: StoryOutcome | null;
  onOutcomeSeen: () => void;
  onSave: (next: CareerSaveData) => void;
  /** `story` is the state the race starts from, which may be newer than the saved one. */
  onRace: (kind: 'main' | 'prep', story: StorySave) => void;
  onStable: () => void;
  onBack: () => void;
}

const SURFACES: Record<SurfaceType, string> = { turf: 'çim', dirt: 'kum', synthetic: 'sentetik' };
type Scene = { title: string; lines: StoryLine[]; then: () => void; back?: () => void; options?: StoryOption[]; choose?: (option: number) => void };

export const CareerScreen: React.FC<CareerScreenProps> = ({ save, masterVolume, outcome, onOutcomeSeen, onSave, onRace, onStable, onBack }) => {
  const story = save.story;
  const horse = findHorse(save.selectedHorseId) ?? HORSES[0];
  const jockey = JOCKEYS.find((j) => j.id === save.selectedJockeyId) ?? JOCKEYS[0];
  const [market, setMarket] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [told, setTold] = useState<Scene | null>(null);
  const [met, setMet] = useState(false);
  const [heardOutcome, setHeardOutcome] = useState(false);

  // ---- Before the first race: who we are, then which horse.
  if (!story) {
    return (
      <div className="cs-first">
        <Showcase3DCanvas mode="horse" horse={horse} jockey={jockey} equippedGear={save.equippedGear} autoRotate />
        {met ? (
          <HorsePicker
            save={save} masterVolume={masterVolume} horseId={horse.id} jockeyId={jockey.id}
            title="İlk atını seç" subtitle="Yolun sonuna kadar yanında o olacak" cta="Bu atla başla"
            onHorse={(id) => onSave({ ...save, selectedHorseId: id })}
            onJockey={(id) => onSave({ ...save, selectedJockeyId: id })}
            onConfirm={() => { playUiSound('confirm', masterVolume, false); onSave({ ...save, story: startStory(horse.id) }); }}
            onBack={onBack}
          />
        ) : (
          <StoryScene title="Dedenin ahırı" lines={PROLOGUE} masterVolume={masterVolume} onDone={() => setMet(true)} onBack={onBack} />
        )}
      </div>
    );
  }

  const put = (next: StorySave, horseId = save.selectedHorseId) => onSave({ ...save, story: next, selectedHorseId: horseId });
  const no = chapterNo(story);
  const chapter = chapterOf(story);
  const stage = stageOf(story);
  const rival = rivalOf(story);
  const city = HIPPODROMES.find((h) => h.id === stage.hippodromeId)!;
  const done = seasonDone(story);
  const record = save.horseRecords[horse.id];
  const note = distanceNote(horse.preferredDistances, stage.distanceMeters);
  const prep = prepRace(story, horse);
  const rights = rightsLeft(story);
  // What the villains are up to is only known once the scene has been heard
  const twist = !done && story.heard >= no ? twistOf(story) : undefined;
  const collected = HORSES.every((h) => story.horses.includes(h.id));

  const race = () => {
    playUiSound('confirm', masterVolume, false);
    if (story.heard >= no) return onRace('main', story);
    const go = (next: StorySave) => { put(next); onRace('main', next); };
    setTold({
      title: `${no}. bölüm: ${chapter.title}`, lines: chapter.before,
      then: () => go({ ...story, heard: no }),
      options: chapter.choice,
      choose: (i) => {
        // Kept at once, so closing the game does not undo an answer
        const next = { ...choose(story, i), heard: no };
        put(next);
        setTold({ title: chapter.title, lines: chapter.choice![i].after, then: () => go(next) });
      },
      back: () => setTold(null),
    });
  };
  const buy = (id: string) => {
    const next = buyHorse(story, id);
    if (!next) return;
    playUiSound('confirm', masterVolume, false);
    setAsking(null);
    setMarket(false);
    put(next, id);
    setTold({ title: 'Yeni at', lines: NEW_HORSE, then: () => setTold(null) });
  };

  if (told) return <SceneOver key={told.lines[0][1]} money={story.money} horse={horse} rival={rival} scene={told} volume={masterVolume} />;

  if (outcome) {
    const ran = CHAPTERS[outcome.chapter - 1];
    const crowned = outcome.advanced && outcome.chapter === CHAPTERS.length;
    const lines = outcome.kind === 'prep' ? [] : crowned ? [...ran.won, ...endingOf(story)] : outcome.rank === 1 ? ran.won : outcome.rank <= ran.goal ? ran.passed : ran.missed;
    const met2 = HORSES.find((h) => h.id === ran.rival && h.id !== horse.id) ?? rival;
    if (lines.length && !heardOutcome) {
      return <SceneOver horse={horse} rival={met2} volume={masterVolume} scene={{ title: ran.title, lines, then: () => setHeardOutcome(true) }} />;
    }
    const over = crowned;
    return (
      <div className="cs-first cs-prize clay-screen-bg">
        <OnBack run={() => { setHeardOutcome(false); onOutcomeSeen(); }} />
        <img src={portraitOf(horse.id)} alt="" />
        <h1>{over ? 'Şampiyon' : outcome.rank === 1 ? 'Kazandın' : `${outcome.rank}. oldun`}</h1>
        <p className="money">{outcome.prize ? `+${lira(outcome.prize)}` : 'Tabela dışı, ödül yok'}</p>
        <ul>
          {outcome.bonus && <li className={outcome.bonus.won ? 'good' : ''}>{outcome.bonus.text}: {outcome.bonus.won ? `+${lira(outcome.bonus.money)}` : 'olmadı'}</li>}
          <li>Kasada {lira(story.money)} var</li>
          {outcome.advanced && !over && <li className="good">{outcome.chapter}. bölüm bitti, sıradaki bölüm açıldı</li>}
          {over && <li className="good">Şampiyonluk Turu senin, çatı Nevzat Bey’den</li>}
          {outcome.kind === 'main' && !outcome.advanced && outcome.rank > ran.goal && <li>Bu bölüm için {ran.goal === 1 ? 'birinci olmalısın' : `ilk ${ran.goal} gerekiyor`}</li>}
          {outcome.skillPoint && <li className="good">1 gelişim puanı kazandın, ahırda kullan</li>}
          {outcome.rightEarned && <li className="right">Yeni at alma hakkı kazandın</li>}
        </ul>
        <button type="button" className="clay-btn-amber clay-press" onClick={() => { setHeardOutcome(false); onOutcomeSeen(); if (outcome.rightEarned) setMarket(true); }}>
          {outcome.rightEarned ? 'Atlara bak' : 'Devam'}
        </button>
      </div>
    );
  }

  if (market) {
    const forSale = HORSES.filter((h) => !story.horses.includes(h.id)).sort((a, b) => priceOf(a.id) - priceOf(b.id));
    return (
      <div className="cs clay-screen-bg">
        <OnBack run={() => { playUiSound('back', masterVolume, false); setMarket(false); setAsking(null); }} />
        {asking && <OnBack run={() => setAsking(null)} />}
        <header className="cs-top">
          <button type="button" className="clay-btn-cream clay-press" onClick={() => { playUiSound('back', masterVolume, false); setMarket(false); }} aria-label="Geri"><ArrowLeft size={22} /></button>
          <h1>Satılık atlar</h1>
          <b>{lira(story.money)}</b>
        </header>
        <main className="cs-market">
          <p>
            {rights > 0
              ? `${rights} at alma hakkın var. Parası yeten atı ahırına katabilirsin.`
              : `Her ${WINS_PER_RIGHT} galibiyet bir at alma hakkı verir. ${winsToNextRight(story)} galibiyet kaldı.`}
          </p>
          {forSale.map((h) => {
            const price = priceOf(h.id);
            const ok = rights > 0 && story.money >= price;
            return (
              <article key={h.id}>
                <img src={portraitOf(h.id)} alt="" />
                <div>
                  <h2>{h.name}</h2>
                  <p>{LEG_TYPES[h.style].label}, {h.preferredDistances.join(' - ')} m, {h.preferredSurfaces.map((x) => SURFACES[x]).join(' ve ')}</p>
                  <strong>{lira(price)}</strong>
                </div>
                {asking === h.id ? (
                  <button type="button" className="clay-btn-emerald clay-press" onClick={() => buy(h.id)}>Evet, al</button>
                ) : (
                  <button type="button" className={ok ? 'clay-btn-amber clay-press' : 'off'} disabled={!ok} onClick={() => { playUiSound('tab', masterVolume, false); setAsking(h.id); }}>
                    {ok ? 'Satın al' : rights < 1 ? 'Hak yok' : 'Para az'}
                  </button>
                )}
              </article>
            );
          })}
        </main>
      </div>
    );
  }

  return (
    <div className="cs clay-screen-bg">
      <header className="cs-top">
        <button type="button" className="clay-btn-cream clay-press" onClick={onBack} aria-label="Geri"><ArrowLeft size={22} /></button>
        <h1>Kariyer</h1>
        <b>{lira(story.money)}</b>
      </header>

      <main className="cs-main">
        <section className="cs-stage" aria-label={horse.name}>
          <Showcase3DCanvas mode="window" horse={horse} jockey={jockey} equippedGear={save.equippedGear} autoRotate />
          <div className="cs-plate">
            <div>
              <h2>{horse.name}</h2>
              <p>{LEG_TYPES[horse.style].label}, {record ? `${record.races} koşu, ${record.wins} galibiyet` : 'henüz koşmadı'}</p>
            </div>
            <button type="button" className="clay-btn-cream clay-press" onClick={onStable}>
              <Dumbbell size={18} /> Geliştir{save.skillPoints > 0 && <em>{save.skillPoints}</em>}
            </button>
          </div>
        </section>

        <nav className="cs-horses" aria-label="Atların">
          {story.horses.map((id) => {
            const h = findHorse(id)!;
            return (
              <button key={id} type="button" aria-pressed={id === horse.id} onClick={() => { playUiSound('tab', masterVolume, false); put(story, id); }}>
                <img src={portraitOf(id)} alt="" /><span>{h.name}</span>
              </button>
            );
          })}
          {!collected && (
            <button type="button" className={`add ${rights > 0 ? 'ready' : ''}`} onClick={() => { playUiSound('tab', masterVolume, false); setMarket(true); }}>
              <Plus size={24} />
              <span>{rights > 0 ? 'Yeni at alabilirsin' : `Yeni at için ${winsToNextRight(story)} galibiyet`}</span>
            </button>
          )}
        </nav>

        <section className="cs-chapter">
          <div className="cs-title">
            <small>{story.season > 1 ? `${story.season}. sezon, ` : ''}{no}. bölüm</small>
            <h2>{done ? 'Tur senin' : chapter.title}</h2>
            <p>{stage.raceName}, {city.city}</p>
          </div>
          <dl>
            <div><dt>Mesafe</dt><dd>{stage.distanceMeters} m {SURFACES[stage.surface]}</dd></div>
            <div><dt>Hedef</dt><dd>{chapter.goal === 1 ? 'Birincilik' : `İlk ${chapter.goal}`}</dd></div>
            <div><dt>Birinciye</dt><dd>{lira(chapter.purse)}</dd></div>
          </dl>
          <div className="cs-rival">
            <img src={portraitOf(rival.id)} alt="" />
            <p><b>Rakibin {rival.name}.</b> {LEG_TYPES[rival.style].plan}</p>
          </div>
          <ul className="cs-facts">
            <li>Yan hedef: {chapter.bonus.text}, {lira(chapter.bonus.money)}</li>
            <li>İtibar: {honourWord(story.honour)}</li>
            {story.duels[0] + story.duels[1] > 0 && <li>Rakiplerle: {story.duels[0]} önde, {story.duels[1]} geride</li>}
            {twist && <li className={twist === 'fresh' ? '' : 'bad'}>{TWIST_TEXT[twist]}</li>}
          </ul>
          <p className={`cs-fit ${note.ok ? 'ok' : 'warn'}`}>{horse.name}: {note.text}</p>
          <div className="cs-go">
            {done ? (
              <button type="button" className="clay-btn-amber clay-press" onClick={() => { playUiSound('confirm', masterVolume, false); put(nextSeason(story)); }}>Yeni sezona başla</button>
            ) : (
              <button type="button" className="clay-btn-amber clay-press" onClick={race}>Koşuya çık</button>
            )}
            <button type="button" className="clay-btn-sky clay-press" onClick={() => { playUiSound('confirm', masterVolume, false); onRace('prep', story); }}>
              Hazırlık koşusu<small>{prep.distanceMeters} m, {lira(prep.purse)}</small>
            </button>
          </div>
        </section>

        <ol className="cs-road" aria-label="Sezonun bölümleri">
          {CHAPTERS.map((c, i) => {
            const best = story.results[i + 1];
            const state = i + 1 < story.chapter ? 'past' : i + 1 === story.chapter ? 'now' : 'next';
            return (
              <li key={c.title} className={state}>
                <i>{state === 'past' ? <Check size={18} strokeWidth={3} /> : state === 'now' ? i + 1 : <Lock size={15} />}</i>
                <span>{state === 'next' ? `${i + 1}. bölüm` : c.title}</span>
                {best && <b>{best}. oldun</b>}
              </li>
            );
          })}
        </ol>
        <p className="cs-note">Kariyerdeki insanlar ve konuşmalar hayal ürünüdür.</p>
      </main>
    </div>
  );
};

const SceneOver: React.FC<{ horse: (typeof HORSES)[number]; rival: (typeof HORSES)[number]; scene: Scene; volume: number; money?: number }> = ({ horse, rival, scene, volume, money }) => (
  <div className="cs-first cs-dusk">
    <StoryScene title={scene.title} lines={scene.lines} horse={horse} rival={rival} masterVolume={volume} onDone={scene.then} onBack={scene.back} options={scene.options} onChoose={scene.choose} money={money} />
  </div>
);
