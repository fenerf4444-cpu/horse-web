import React, { useState } from 'react';
import { OnBack } from '../utils/backStack';
import { ArrowLeft, Trophy } from 'lucide-react';
import { isOwn } from '../data/ownHorse';
import { findHorse } from '../data/stable';
import { DRILLS, FARM_PARTS, FARM_POOR, FarmPart, INJURIES, INSURANCE_COVERS, INSURANCE_PREMIUM, PlanId, PLANS } from '../data/yard';
import { playUiSound } from '../engine/AudioEngine';
import {
  bankLimit, BANK_INTEREST, borrow, canDrill, careOf, checkCost, debtOf, drillCost, injuryRisk, loanStep, raceBill, raceShape, RACE_RISK, repay, resaleOf, restWeek, sellCup, sellHorse,
  SHARK_INTEREST, SHARK_PATIENCE, total, train, treat, treatCost, vetCheck, weekBill, insure, mishapChance, upkeep, upkeepCost,
} from '../engine/careerStable';
import { chapterOf, lira } from '../engine/careerStory';
import { CareerSaveData, StorySave } from '../types/game';
import { portraitOf } from './horsePortraits';
import './careerYard.css';

export type YardTab = 'care' | 'farm' | 'money' | 'cups';
const TABS: [YardTab, string][] = [['care', 'Bakım'], ['farm', 'Çiftlik'], ['money', 'Kasa'], ['cups', 'Kupalar']];
const pct = (n: number) => `%${Math.round(n * 100)}`;
export const shapeWord = (fit: number) => (fit >= 80 ? 'zirvede' : fit >= 60 ? 'iyi' : fit >= 40 ? 'orta' : 'düşük');
export const tiredWord = (tired: number) => (tired >= 70 ? 'bitkin' : tired >= 45 ? 'yorgun' : tired >= 25 ? 'biraz yorgun' : 'dinç');

interface CareerYardProps {
  save: CareerSaveData;
  story: StorySave;
  horseId: string;
  /** Every horse that lives here, the player's own among them. */
  horses: string[];
  masterVolume: number;
  tab: YardTab;
  onTab: (tab: YardTab) => void;
  onHorse: (id: string) => void;
  onStory: (next: StorySave, horseId?: string) => void;
  /** The last horse is not sold but traded for another one. */
  onTrade: (id: string) => void;
  onBack: () => void;
}

/** Behind the scenes of the career: the horse's health, the till and the cabinet with the cups. */
export const CareerYard: React.FC<CareerYardProps> = ({ save, story, horseId, horses, masterVolume, tab, onTab, onHorse, onStory, onTrade, onBack }) => {
  /** What is about to be sold; asked twice, because it cannot be bought back at that price. */
  const [asking, setAsking] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const horse = findHorse(horseId)!;
  const care = careOf(story, horseId);
  const wins = save.horseRecords[horseId]?.wins ?? 0;
  const debt = debtOf(story);
  const week = weekBill(story);
  const weekly = total(week);
  const race = total(raceBill(story, 'main'));

  const act = (next: StorySave | null | undefined, text: string, id?: string) => {
    if (!next) return;
    playUiSound('confirm', masterVolume, false);
    setAsking(null);
    const owed = debtOf(next) - debt;
    setSaid(owed > 0 && next.money < story.money ? `${text} Kasa yetmedi, ${lira(owed)} borç yazıldı.` : text);
    onStory(next, id);
  };
  const work = (i: number) => {
    const done = train(story, horseId, i);
    if (done) act(done.story, done.hurt ? `${horse.name} idmanda sakatlandı: ${INJURIES[done.hurt].name}.` : `${DRILLS[i].name} bitti. Bu haftanın idmanı tamam.`);
  };
  const tap = (run: () => void) => { playUiSound('tab', masterVolume, false); setSaid(''); setAsking(null); run(); };
  const back = () => { playUiSound('back', masterVolume, false); onBack(); };

  return (
    <div className="cs cy clay-screen-bg">
      <OnBack run={back} />
      {asking && <OnBack run={() => setAsking(null)} />}
      <header className="cs-top">
        <button type="button" className="clay-btn-cream clay-press" onClick={back} aria-label="Geri"><ArrowLeft size={22} /></button>
        <h1>Ahır işleri</h1>
        <b>{lira(story.money)}{debt > 0 && <small>{lira(debt)} borç</small>}</b>
      </header>

      <main className="cy-main">
        <nav className="cy-tabs" aria-label="Bölümler">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => tap(() => onTab(id))}>{label}{id === 'cups' && story.cups.length > 0 ? ` (${story.cups.length})` : ''}</button>
          ))}
        </nav>
        <p className="cy-said" role="status">{said}</p>

        {tab === 'care' && (
          <>
            {horses.length > 1 && (
              <nav className="cs-horses" aria-label="Atların">
                {horses.map((id) => (
                  <button key={id} type="button" aria-pressed={id === horseId} onClick={() => tap(() => onHorse(id))}>
                    <img src={portraitOf(id)} alt="" /><span>{findHorse(id)?.name}</span>
                  </button>
                ))}
              </nav>
            )}
            <section className="cy-card">
              <div className="cy-horse">
                <img src={portraitOf(horseId)} alt="" />
                <div>
                  <h2>{horse.name}</h2>
                  <Meter label="Kondisyon" value={care.fit} word={shapeWord(care.fit)} tone="fit" />
                  <Meter label="Yorgunluk" value={care.tired} word={tiredWord(care.tired)} tone={care.tired >= 45 ? 'bad' : 'tired'} />
                </div>
              </div>
              {care.injury ? (
                <div className="cy-hurt">
                  <h3>{INJURIES[care.injury.kind].name}</h3>
                  <p>{INJURIES[care.injury.kind].told}</p>
                  <p><b>{care.injury.weeks} hafta koşamaz.</b> {care.injury.treated ? 'Tedavisi yapıldı.' : `Tedavi edilirse ${Math.ceil(care.injury.weeks / 2)} haftaya iner.`}</p>
                  {!care.injury.treated && (
                    <button type="button" className="cy-do clay-btn-coral clay-press" onClick={() => act(treat(story, horseId), 'Veteriner hekim tedaviye başladı.')}>
                      Tedavi ettir<small>{lira(treatCost(story, care.injury.kind))}</small>
                    </button>
                  )}
                </div>
              ) : (
                <button type="button" className="cy-do clay-btn-sky clay-press" disabled={care.checked === story.week} onClick={() => act(vetCheck(story, horseId), 'Muayene temiz. Bu hafta sakatlık riski yarıya indi.')}>
                  {care.checked === story.week ? 'Bu hafta muayene edildi' : 'Veteriner hekime götür'}
                  <small>{lira(checkCost(story))}, yorgunluğu alır, bu haftanın riskini yarıya indirir</small>
                </button>
              )}
            </section>

            <section className="cy-card">
              <h2>İdman</h2>
              <p>{care.injury ? 'Sakat at çalıştırılmaz.' : canDrill(story, horseId) ? 'Her at haftada bir idman yapar.' : 'Bu haftanın idmanı yapıldı. Hafta, koşuyla ya da dinlenmeyle geçer.'}</p>
              <div className="cy-drills">
                {DRILLS.map((d, i) => (
                  <button key={d.name} type="button" disabled={!canDrill(story, horseId)} onClick={() => work(i)}>
                    <b>{d.name}</b><span>{d.note}</span>
                    <span>Kondisyon +{Math.round(d.fit * PLANS[story.plan].gain)}, yorgunluk {d.tired > 0 ? `+${d.tired}` : d.tired}, risk {pct(d.risk ? injuryRisk(story, horseId, d.risk) : 0)}</span>
                    <strong>{lira(drillCost(story, i))}</strong>
                  </button>
                ))}
              </div>
            </section>

            <section className="cy-card">
              <h2>{story.week}. hafta</h2>
              <p>Koşarsan sakatlık riski {pct(injuryRisk(story, horseId, RACE_RISK))}, nefesi %{raceShape(story, horseId).breath} ile başlar. Dinlenirsen atların toparlanır ama {lira(weekly)} gider işler.</p>
              <button type="button" className="cy-do clay-btn-cream clay-press" onClick={() => act(restWeek(story, horseId), 'Bir hafta dinlenerek geçti.')}>Haftayı dinlenerek geçir</button>
            </section>

            <section className="cy-card">
              <h2>Atı sat</h2>
              {isOwn(horseId) ? <p>Kendi yetiştirdiğin at satılmaz.</p> : (
                <>
                  <p>{horse.name} için verilen teklif {lira(resaleOf(story, horseId, wins))}. Galibiyet fiyatı artırır, sakatlık düşürür. {story.horses.length > 1 ? 'Satınca yeni at alma hakkı kazanırsın.' : 'Tek atın bu, yerine başka at almadan satamazsın.'}</p>
                  {story.horses.length < 2
                    ? <button type="button" className="cy-do clay-btn-cream clay-press" onClick={() => tap(() => onTrade(horseId))}>Takas için atlara bak</button>
                    : asking === horseId
                      ? <button type="button" className="cy-do clay-btn-coral clay-press" onClick={() => act(sellHorse(story, horseId, wins), `${horse.name} satıldı.`, story.horses.find((h) => h !== horseId))}>Evet, {lira(resaleOf(story, horseId, wins))} karşılığında sat</button>
                      : <button type="button" className="cy-do clay-btn-cream clay-press" onClick={() => tap(() => setAsking(horseId))}>Sat</button>}
                </>
              )}
            </section>
          </>
        )}

        {tab === 'farm' && (
          <>
            <section className="cy-card">
              <h2>Çiftliğin hali</h2>
              <p>Koşu kazanmak yetmez: bakımsız çiftlik atı yorar ve aksilik çağırır. Bu hafta aksilik ihtimali {pct(mishapChance(story))}.</p>
              {(Object.keys(FARM_PARTS) as FarmPart[]).map((part) => (
                <div key={part}>
                  <Meter label={FARM_PARTS[part].name} value={story.farm[part]} word={pct(story.farm[part] / 100)} tone={story.farm[part] < FARM_POOR ? 'bad' : story.farm[part] < 60 ? 'tired' : 'fit'} />
                  {story.farm[part] < FARM_POOR && <p className="cy-warn">{FARM_PARTS[part].poor}</p>}
                  <button type="button" className="cy-do clay-btn-cream clay-press" disabled={story.farm[part] >= 100} onClick={() => act(upkeep(story, part), `${FARM_PARTS[part].name}: iş tamam.`)}>
                    {FARM_PARTS[part].job}<small>{lira(upkeepCost(story, part))}</small>
                  </button>
                </div>
              ))}
            </section>
            <section className="cy-card">
              <h2>Sigorta</h2>
              <p>Haftada {lira(Math.round(chapterOf(story).purse * INSURANCE_PREMIUM))}. Yangın, fırtına, hırsızlık gibi zararların {pct(INSURANCE_COVERS)} kadarını geri öder. Hastalığı ve cezayı karşılamaz.</p>
              <button type="button" className={`cy-do clay-press ${story.farm.insured ? 'clay-btn-cream' : 'clay-btn-sky'}`} onClick={() => act(insure(story, !story.farm.insured), story.farm.insured ? 'Sigorta iptal edildi.' : 'Çiftlik sigortalandı.')}>
                {story.farm.insured ? 'Sigortayı iptal et' : 'Sigorta yaptır'}
              </button>
            </section>
          </>
        )}

        {tab === 'money' && (
          <>
            <section className="cy-card">
              <h2>Borç</h2>
              <p>{debt > 0 ? 'Faiz her hafta işler. Ödeme önce Rıza’ya gider.' : 'Borcun yok. Paran bir gidere yetmezse eksik kalan kendiliğinden borç yazılır.'}</p>
              {story.shark > 0 && <p className="cy-warn">Rıza {SHARK_PATIENCE - story.sharkWeeks} hafta sonra kapına gelecek. Paran yoksa en değerli kupanı alır.</p>}
              <div className="cy-loans">
                <div>
                  <h3>Banka</h3>
                  <strong>{lira(story.bank)}</strong>
                  <span>Haftada {pct(BANK_INTEREST)} faiz, sınır {lira(bankLimit(story))}</span>
                  <button type="button" className="clay-btn-sky clay-press" disabled={loanStep(story, 'bank') <= 0} onClick={() => act(borrow(story, 'bank'), 'Kredi kasaya girdi.')}>
                    {loanStep(story, 'bank') > 0 ? `${lira(loanStep(story, 'bank'))} al` : 'Sınır doldu'}
                  </button>
                </div>
                <div>
                  <h3>Rıza Kara</h3>
                  <strong>{lira(story.shark)}</strong>
                  <span>Haftada {pct(SHARK_INTEREST)} faiz, itibarın düşer</span>
                  <button type="button" className="clay-btn-coral clay-press" disabled={loanStep(story, 'shark') <= 0} onClick={() => act(borrow(story, 'shark'), 'Rıza gülümsedi. Bu iyiye işaret değil.')}>
                    {loanStep(story, 'shark') > 0 ? `${lira(loanStep(story, 'shark'))} al` : 'Vermiyor'}
                  </button>
                </div>
              </div>
              {debt > 0 && (
                <button type="button" className="cy-do clay-btn-emerald clay-press" disabled={story.money <= 0} onClick={() => act(repay(story), 'Borç ödendi.')}>
                  {story.money > 0 ? `${lira(Math.min(story.money, debt))} öde` : 'Kasada para yok'}
                </button>
              )}
              {debt > 0 && story.cups.length > 0 && <button type="button" className="cy-do clay-btn-cream clay-press" onClick={() => tap(() => onTab('cups'))}>Kupa satarak kapat</button>}
            </section>

            <section className="cy-card">
              <h2>Kariyer planı</h2>
              <div className="cy-plans" role="group" aria-label="Kariyer planı">
                {(Object.keys(PLANS) as PlanId[]).map((id) => (
                  <button key={id} type="button" aria-pressed={story.plan === id} onClick={() => act({ ...story, plan: id }, `Yeni plan: ${PLANS[id].name}.`)}>
                    <b>{PLANS[id].name}</b><span>{PLANS[id].who} öneriyor. {PLANS[id].note}.</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="cy-card">
              <h2>Bir haftanın gideri</h2>
              <Bill items={week} />
              <p>Bölüm koşusuna çıkmak bunun üstüne {lira(race)} tutar. Ödülden jokey %10, seyis %5 alır.</p>
              <p>{story.money >= weekly + race ? `Hiç ödül almasan bile kasan ${Math.floor(story.money / (weekly + race))} koşuya yeter.` : 'Kasan bir sonraki koşuya yetmiyor, eksik kalan borç yazılır.'}</p>
            </section>

            {story.ledger.length > 0 && (
              <section className="cy-card">
                <h2>Defter</h2>
                <ul className="cy-bill">
                  {story.ledger.map((l, i) => <li key={`${l.week}-${i}`}><span>{l.week}. hafta: {l.text}</span><b className={l.amount < 0 ? 'out' : 'in'}>{l.amount < 0 ? '−' : '+'}{lira(Math.abs(l.amount))}</b></li>)}
                </ul>
              </section>
            )}
          </>
        )}

        {tab === 'cups' && (
          <section className="cy-card">
            <h2>Kupa dolabı</h2>
            <p>{story.cups.length ? 'Satılan kupanın parası önce borca gider, kalanı kasaya girer. İtibarın biraz düşer.' : 'Dolap boş. Bir bölüm koşusunu kazan, kupası buraya gelsin.'}</p>
            <ul className="cy-cups">
              {story.cups.map((c) => (
                <li key={c.id}>
                  <Trophy size={30} aria-hidden="true" />
                  <div><b>{c.name}</b><span>{lira(c.value)}</span></div>
                  {asking === c.id
                    ? <button type="button" className="clay-btn-coral clay-press" onClick={() => act(sellCup(story, c.id), debt > 0 ? 'Kupa satıldı, parası borca gitti.' : 'Kupa satıldı.')}>Evet, sat</button>
                    : <button type="button" className="clay-btn-cream clay-press" onClick={() => tap(() => setAsking(c.id))}>Sat</button>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
};

const Meter: React.FC<{ label: string; value: number; word: string; tone: string }> = ({ label, value, word, tone }) => (
  <div className="cy-meter">
    <span>{label}: <b>{word}</b></span>
    <i role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}><em className={tone} style={{ width: `${Math.max(3, value)}%` }} /></i>
  </div>
);

export const Bill: React.FC<{ items: { label: string; amount: number }[] }> = ({ items }) => (
  <ul className="cy-bill">
    {items.map((b) => <li key={b.label}><span>{b.label}</span><b>{lira(b.amount)}</b></li>)}
    <li className="sum"><span>Toplam</span><b>{lira(items.reduce((n, b) => n + b.amount, 0))}</b></li>
  </ul>
);
