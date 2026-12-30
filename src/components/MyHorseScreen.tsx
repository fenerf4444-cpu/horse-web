import React, { useMemo, useState } from 'react';
import { ArrowLeft, Check, Coins, Plus } from 'lucide-react';
import { COSMETIC_GEAR_CATALOG, COSMETIC_SLOT_LABELS } from '../data/cosmetics';
import { FORELOCKS, HorseLook, MANES, NATURAL, readLook, TIES } from '../data/look';
import { isOwn, OWN_COATS, OWN_GROUNDS, OWN_ID, OWN_STYLES, OWN_TRIPS, OwnHorse, readOwnHorse, tidyHorseName, TRAINED_MOST } from '../data/ownHorse';
import { COATS, ownProfile, TRAINING_POINTS } from '../data/stable';
import { playUiSound } from '../engine/AudioEngine';
import { LEG_TYPES } from '../engine/pacing';
import { outOf100 } from '../engine/raceRating';
import { applyUpgradesToStats } from '../engine/RaceSimulationEngine';
import { equipCosmeticGear, getHorseUpgrades, getUpgradeCost, purchaseCosmeticGear } from '../engine/SaveGameManager';
import type { CareerSaveData, CosmeticGearItem, CosmeticGearSlot, HorseProfile, HorseUpgradeState, JockeyProfile } from '../types/game';
import { useBack } from '../utils/backStack';
import { Showcase3DCanvas } from './Showcase3DCanvas';
import './horsePicker.css';
import './myHorse.css';

type Tab = 'papers' | 'mane' | 'forelock' | 'gear' | 'power';
const TABS: { id: Tab; label: string }[] = [
  { id: 'papers', label: 'Künye' },
  { id: 'mane', label: 'Yele' },
  { id: 'forelock', label: 'Kâkül' },
  { id: 'gear', label: 'Süs' },
  { id: 'power', label: 'Güç' },
];
/** The mane falls to the right, so the camera walks round to that side. */
const VIEWS: Partial<Record<Tab, { x: number; y: number; dist: number; yaw: number }>> = {
  mane: { x: 0.8, y: 1.62, dist: 2.7, yaw: 1.05 },
  forelock: { x: 1.28, y: 1.8, dist: 1.9, yaw: 0.5 },
};
const FRONT = { x: 0.95, y: 1.5, dist: 3, yaw: 0.72 };
const SLOTS: CosmeticGearSlot[] = ['charm', 'headgear', 'bridle', 'saddle_pad', 'leg_wraps'];
const SLOT_WORDS: Record<CosmeticGearSlot, string> = { charm: 'Takı', headgear: 'Gözlük', bridle: 'Başlık', saddle_pad: 'Eyer altı', leg_wraps: 'Bandaj' };
const TRIPS: Record<OwnHorse['trip'], string> = { short: 'Kısa', middle: 'Orta', long: 'Uzun' };
const GROUNDS: Record<OwnHorse['ground'], string> = { turf: 'Çim', dirt: 'Kum', synthetic: 'Sentetik' };
const SOCKS = ['Sol ön', 'Sağ ön', 'Sol arka', 'Sağ arka'];
const STATS: { key: keyof HorseUpgradeState; label: string; how: string }[] = [
  { key: 'speed', label: 'Hız', how: 'Düz yolda en yüksek sürat' },
  { key: 'stamina', label: 'Dayanım', how: 'Uzun yolda nefesi yeter' },
  { key: 'sprint', label: 'Sprint', how: 'Son düzlükteki atak' },
  { key: 'acceleration', label: 'Kalkış', how: 'Kapıdan ve sıkışıklıktan çıkış' },
  { key: 'cornering', label: 'Viraj', how: 'Virajda yol kaybetmez' },
  { key: 'wetTrack', label: 'Islak pist', how: 'Yağmurda ayağını iyi basar' },
];
const FOAL: OwnHorse = { name: '', coat: 'doru', blaze: true, socks: [false, false, true, true], style: 'stalker', trip: 'middle', ground: 'turf' };

interface MyHorseScreenProps {
  save: CareerSaveData;
  /** The horse the player has chosen for the races. */
  horse: HorseProfile;
  jockey: JockeyProfile;
  masterVolume: number;
  onSave: (next: CareerSaveData) => void;
  onTrain: (horseId: string, stat: keyof HorseUpgradeState) => void;
  onBack: () => void;
}

export const MyHorseScreen: React.FC<MyHorseScreenProps> = ({ save, horse, jockey, masterVolume, onSave, onTrain, onBack }) => {
  const own = save.ownHorse;
  const [tab, setTab] = useState<Tab>(own ? 'mane' : 'papers');
  /** The papers while they are being filled in; null when nothing about the horse itself is being changed. */
  const [draft, setDraft] = useState<OwnHorse | null>(null);
  const [slot, setSlot] = useState<CosmeticGearSlot>('charm');
  /** Tried on, not bought yet. */
  const [trying, setTrying] = useState<CosmeticGearItem | null>(null);
  const [refused, setRefused] = useState(false);
  useBack(draft !== null && own !== undefined, () => setDraft(null));

  const breeding = draft !== null && !own;
  const look = readLook(draft || isOwn(horse.id) ? save.looks?.[OWN_ID] : horse.look);
  const shown = useMemo(() => (draft ? ownProfile(draft, OWN_ID, look) : horse), [draft, horse, JSON.stringify(look)]);
  const gear = useMemo(() => (trying ? { ...save.equippedGear, [trying.slot]: trying.id } : save.equippedGear), [trying, save.equippedGear]);
  const upgrades = getHorseUpgrades(save, shown.id);
  const stats = applyUpgradesToStats(shown.stats, upgrades);
  const record = save.horseRecords[shown.id];
  const tap = (cue: 'tab' | 'confirm' | 'back' = 'tab') => playUiSound(cue, masterVolume, false);

  const wear = (next: Partial<HorseLook>) => {
    tap();
    onSave({ ...save, looks: { ...save.looks, [shown.id]: { ...look, ...next } } });
  };
  const change = (next: Partial<OwnHorse>) => {
    setRefused(false);
    setDraft({ ...(draft ?? own ?? FOAL), ...next });
  };
  const keepPapers = () => {
    const good = readOwnHorse(draft);
    if (!good) return setRefused(true);
    tap('confirm');
    const story = save.story && !save.story.horses.includes(OWN_ID) ? { ...save.story, horses: [...save.story.horses, OWN_ID] } : save.story;
    onSave({ ...save, ownHorse: good, selectedHorseId: OWN_ID, story, looks: { ...save.looks, [OWN_ID]: save.looks?.[OWN_ID] ?? NATURAL } });
    setDraft(null);
    if (!own) setTab('mane');
  };
  const pickGear = (item: CosmeticGearItem) => {
    tap();
    if (!save.unlockedGearIds.includes(item.id)) return setTrying(trying?.id === item.id ? null : item);
    setTrying(null);
    onSave(equipCosmeticGear(save, item.slot, save.equippedGear[item.slot] === item.id ? null : item.id));
  };
  const buy = () => {
    if (!trying) return;
    const got = purchaseCosmeticGear(save, trying);
    if (!got.success) return;
    tap('confirm');
    onSave(got.save);
    setTrying(null);
  };
  const go = (next: Tab) => {
    tap();
    setTrying(null);
    setTab(next);
  };

  const papers = draft ?? own;
  const short = trying ? trying.priceTokens - save.tokens : 0;

  return (
    <div className="mh">
      <Showcase3DCanvas mode="horse" horse={shown} jockey={jockey} equippedGear={gear} autoRotate focus={tab === 'gear' && ['charm', 'headgear', 'bridle'].includes(slot) ? FRONT : VIEWS[tab]} />
      <div className="hp mh-panel">
        <header className="hp-top">
          <button type="button" className="hp-back clay-btn-cream clay-press" onClick={() => (draft && own ? setDraft(null) : onBack())} aria-label="Geri"><ArrowLeft size={22} /></button>
          <div className="hp-race">
            <b>{shown.name || 'Kendi atın'}</b>
            <span>{record ? `${record.races} yarış, ${record.wins} galibiyet` : isOwn(shown.id) ? 'Henüz yarışmadı' : 'Yarışlara bu atla giriyorsun'}</span>
          </div>
          <div className="mh-purse"><span>{save.skillPoints} GP</span><span><Coins size={14} /> {save.tokens}</span></div>
        </header>
        <div className="hp-stage" />

        <section className="hp-info">
          {own && !isOwn(horse.id) && !draft && (
            <button type="button" className="mh-switch clay-btn-sky clay-press" onClick={() => { tap('confirm'); onSave({ ...save, selectedHorseId: OWN_ID }); }}>Kendi atına geç: {own.name}</button>
          )}
          {!breeding && (
            <nav className="mh-tabs" aria-label="Atının nesi değişsin">
              {TABS.map((t) => <button key={t.id} type="button" aria-pressed={t.id === tab} onClick={() => go(t.id)}>{t.label}</button>)}
            </nav>
          )}

          {tab === 'papers' && !papers && (
            <div className="mh-start">
              <h2>Kendi atını yetiştir</h2>
              <p>Adını ve donunu sen seç. Genç başlar, ilk üçe girdiği her yarıştan sonra güçlendirebilirsin. Onunla online yarışta da koşarsın.</p>
              <button type="button" className="mh-go clay-btn-amber clay-press" onClick={() => { tap('confirm'); setDraft(FOAL); }}><Plus size={20} /> At yetiştir</button>
            </div>
          )}
          {tab === 'papers' && papers && (
            <div className="mh-papers">
              <label className="mh-name">
                <span>Adı</span>
                <input value={papers.name} placeholder="Atının adı" autoComplete="off" spellCheck={false} aria-invalid={refused} onChange={(e) => change({ name: tidyHorseName(e.target.value) })} />
              </label>
              {refused && <p className="mh-refused" role="alert">Bu ad olmaz. En az iki harfli, herkesin görebileceği bir ad yaz.</p>}
              <Choice label="Donu" list={OWN_COATS} value={papers.coat} name={(c) => COATS[c].label} swatch={(c) => [COATS[c].coatHex, COATS[c].maneHex]} onPick={(coat) => { tap(); change({ coat }); }} />
              <div>
                <p className="mh-label">Beyazları</p>
                <div className="mh-chips">
                  <button type="button" aria-pressed={papers.blaze} onClick={() => { tap(); change({ blaze: !papers.blaze }); }}>Akıtma</button>
                  {SOCKS.map((s, i) => (
                    <button key={s} type="button" aria-pressed={papers.socks[i]} onClick={() => { tap(); change({ socks: papers.socks.map((on, j) => (i === j ? !on : on)) as OwnHorse['socks'] }); }}>{s} seki</button>
                  ))}
                </div>
              </div>
              <Choice label="Koşu biçimi" list={OWN_STYLES} value={papers.style} name={(s) => LEG_TYPES[s].label} onPick={(style) => { tap(); change({ style }); }} />
              <Choice label="Mesafesi" list={OWN_TRIPS} value={papers.trip} name={(t) => TRIPS[t]} onPick={(trip) => { tap(); change({ trip }); }} />
              <Choice label="Sevdiği pist" list={OWN_GROUNDS} value={papers.ground} name={(g) => GROUNDS[g]} onPick={(ground) => { tap(); change({ ground }); }} />
            </div>
          )}

          {tab === 'mane' && (
            <>
              <Choice list={MANES.map((m) => m.id)} value={look.mane} name={(id) => MANES.find((m) => m.id === id)!.label} onPick={(mane) => wear({ mane })} />
              <Ties look={look} onPick={(tie) => wear({ tie })} />
            </>
          )}
          {tab === 'forelock' && (
            <>
              <Choice list={FORELOCKS.map((f) => f.id)} value={look.forelock} name={(id) => FORELOCKS.find((f) => f.id === id)!.label} onPick={(forelock) => wear({ forelock })} />
              <Ties look={look} onPick={(tie) => wear({ tie })} />
            </>
          )}

          {tab === 'gear' && (
            <>
              <div className="mh-slots">
                {SLOTS.map((s) => <button key={s} type="button" aria-pressed={s === slot} aria-label={COSMETIC_SLOT_LABELS[s]} onClick={() => { tap(); setTrying(null); setSlot(s); }}>{SLOT_WORDS[s]}</button>)}
              </div>
              <ul className="mh-gear">
                {COSMETIC_GEAR_CATALOG.filter((g) => g.slot === slot).map((g) => {
                  const bought = save.unlockedGearIds.includes(g.id);
                  const on = save.equippedGear[g.slot] === g.id;
                  return (
                    <li key={g.id}>
                      <button type="button" aria-pressed={on || trying?.id === g.id} onClick={() => pickGear(g)}>
                        <i style={{ background: `linear-gradient(135deg, ${g.primaryColor} 50%, ${g.accentColor} 50%)` }} />
                        <span><b>{g.name}</b><small>{g.description}</small></span>
                        <em>{on ? <><Check size={15} /> Takılı</> : bought ? 'Tak' : <><Coins size={14} /> {g.priceTokens}</>}</em>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {tab === 'power' && (
            <>
              <p className="mh-how">
                {isOwn(shown.id)
                  ? `Atın birinci olunca ${TRAINING_POINTS[0]}, ikinci olunca ${TRAINING_POINTS[1]}, üçüncü olunca ${TRAINING_POINTS[2]} GP kazanır. Online yarışlar da sayılır.`
                  : 'Kariyer yarışlarında kazandığın GP ile atını güçlendir.'}
              </p>
              <ul className="mh-power">
                {STATS.map(({ key, label, how }) => {
                  const level = upgrades[key];
                  const cost = getUpgradeCost(level);
                  const full = level >= TRAINED_MOST;
                  return (
                    <li key={key}>
                      <div>
                        <span><b>{label}</b><small>{how}</small></span>
                        <i style={{ '--v': Math.max(0.04, outOf100(stats[key]) / 100) } as React.CSSProperties} />
                      </div>
                      <strong>{outOf100(stats[key])}</strong>
                      <button type="button" className={full ? '' : 'clay-btn-amber clay-press'} disabled={full || save.skillPoints < cost} aria-label={`${label} için ${cost} GP harca`} onClick={() => { tap('confirm'); onTrain(shown.id, key); }}>
                        {full ? 'Tam' : `${cost} GP`}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        <div className="hp-cta">
          {draft ? (
            <button type="button" className="clay-btn-amber clay-press" onClick={keepPapers}>{own ? 'Künyeyi kaydet' : 'Ahırıma kat'}</button>
          ) : trying ? (
            <button type="button" className="clay-btn-amber clay-press" disabled={short > 0} onClick={buy}>{short > 0 ? `${short} jeton daha gerek` : `${trying.priceTokens} jetona al ve tak`}</button>
          ) : (
            <button type="button" className="clay-btn-emerald clay-press" onClick={() => { tap('confirm'); onBack(); }}>Hazır</button>
          )}
        </div>
      </div>
    </div>
  );
};

function Choice<T extends string>({ label, list, value, name, swatch, onPick }: { label?: string; list: readonly T[]; value: T; name: (id: T) => string; swatch?: (id: T) => [string, string]; onPick: (id: T) => void }) {
  return (
    <div>
      {label && <p className="mh-label">{label}</p>}
      <div className="mh-chips">
        {list.map((id) => (
          <button key={id} type="button" aria-pressed={id === value} onClick={() => onPick(id)}>
            {swatch && <i style={{ background: `linear-gradient(135deg, ${swatch(id)[0]} 62%, ${swatch(id)[1]} 62%)` }} />}
            {name(id)}
          </button>
        ))}
      </div>
    </div>
  );
}

const Ties: React.FC<{ look: HorseLook; onPick: (tie: number) => void }> = ({ look, onPick }) => {
  const used = ['braids', 'running', 'net', 'buns'].includes(look.mane) || ['braid', 'topknot', 'bun'].includes(look.forelock);
  if (!used) return null;
  return (
    <div>
      <p className="mh-label">Bağ rengi</p>
      <div className="mh-ties">
        {TIES.map((t, i) => <button key={t.hex} type="button" aria-label={t.label} aria-pressed={i === look.tie} style={{ background: t.hex }} onClick={() => onPick(i)} />)}
      </div>
    </div>
  );
};
