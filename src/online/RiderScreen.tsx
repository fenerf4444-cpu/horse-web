import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Award, Flag, Flame, Map as MapIcon, Medal, Share2, Timer, Trophy, Users } from 'lucide-react';
import { portraitOf } from '../components/horsePortraits';
import { ShareCard } from '../components/ShareCard';
import { horseName } from '../data/stable';
import type { CardContent } from '../engine/shareCard';
import { siteOrigin } from './courses';
import { RiderActs } from './FriendsScreen';
import { hall } from './HallClient';
import { career, myName } from './identity';
import { Career, paceMark, rankOf, xpOf } from './league';
import { AccountCard, OFFLINE } from './LeagueScreen';
import { beatsMaster } from './marks';
import { COURSES, FIELD_SIZE } from './protocol';

const mostRidden = (c: Career) => {
  const count = new Map<string, number>();
  for (const r of c.runs) count.set(r.horse, (count.get(r.horse) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
};
const recordsHeld = (c: Career) => c.records.filter((r) => r.name === c.name && beatsMaster(r.course, r.time)).length;

/** 0 to 100: how close the latest races came to the records of their courses. */
function formOf(c: Career): number | null {
  const marks = c.runs.slice(0, 10).flatMap((r) => {
    const record = c.records.find((x) => x.course === r.course);
    return r.time !== null && record ? [paceMark(r.time, record.time)] : [];
  });
  return marks.length ? Math.round(marks.reduce((a, b) => a + b, 0) / marks.length) : null;
}

const BADGES: { icon: typeof Flag; name: string; how: string; at: (c: Career) => [number, number] }[] = [
  { icon: Flag, name: 'İlk yarış', how: 'Bir online yarış koş', at: (c) => [c.races, 1] },
  { icon: Trophy, name: 'İlk zafer', how: 'Bir yarış kazan', at: (c) => [c.wins, 1] },
  { icon: Flame, name: 'Formda', how: 'Üst üste 5 kez ilk üçe gir', at: (c) => [c.longest, 5] },
  { icon: Timer, name: 'Rekortmen', how: 'Bir pistin rekorunu kır', at: (c) => [recordsHeld(c), 1] },
  { icon: MapIcon, name: 'Gezgin jokey', how: 'Bütün pistlerde derece yap', at: (c) => [c.bests.length, COURSES.length] },
  { icon: Medal, name: 'Usta el', how: '25 yarış kazan', at: (c) => [c.wins, 25] },
  { icon: Users, name: 'Kalabalıkta', how: '5 kişilik yarışta koş', at: (c) => [Math.max(0, ...c.runs.map((r) => r.riders)), 5] },
  { icon: Award, name: 'Yüzler kulübü', how: '100 yarış koş', at: (c) => [c.races, 100] },
];

function careerCard(c: Career): CardContent {
  const horse = mostRidden(c);
  const held = recordsHeld(c);
  return {
    who: c.name, under: horse ? `En çok bindiği at: ${horseName(horse)}` : 'horsefun jokeyi', ribbon: rankOf(xpOf(c)).title, big: c.wins > 0 ? `${c.wins} zafer` : `${c.races} yarış`,
    place: `Online kariyer: ${c.races} yarış, ${c.podiums} kez ilk üç`,
    facts: [['Pist rekoru', String(held)], ['En uzun ilk üç serisi', String(c.longest)], ['Lig puanı', String(c.points)]],
    course: { hippodrome: COURSES[c.runs[0]?.course ?? 0].hippodrome, surface: COURSES[c.runs[0]?.course ?? 0].surface },
    portrait: horse && portraitOf(horse), dare: 'Yarışalım mı?',
    text: `horsefun kariyerim: ${c.races} yarış, ${c.wins} galibiyet${held ? `, ${held} pist rekoru` : ''}. Yarışalım mı? ${siteOrigin()}`, file: 'horsefun-kariyer',
  };
}

/** The online career: one's own, or that of another rider next to one's own. */
export const RiderScreen: React.FC<{ name?: string; onRecords: () => void; onLeft: () => void }> = ({ name, onRecords, onLeft }) => {
  const own = !name || name === myName();
  const view = useSyncExternalStore(hall.subscribe, hall.snapshot);
  const [c, setCareer] = useState<Career | null | undefined>(undefined);
  const [me, setMe] = useState<Career | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [card, setCard] = useState<CardContent | null>(null);
  useEffect(() => {
    let here = true;
    setCareer(undefined);
    setMe(null);
    setFailed(false);
    career(own ? undefined : name).then((x) => here && setCareer(x), () => here && setFailed(true));
    if (!own && myName()) career().then((x) => here && setMe(x), () => {});
    return () => void (here = false);
  }, [name, own, tries]);

  if (failed || c === null) {
    return (
      <main className="ol-main"><section className="ol-card">
        <p className="ol-wrong" role="alert">{failed ? OFFLINE : 'Bu jokey artık kayıtlı değil.'}</p>
        {failed && <button type="button" className="ol-go clay-btn-amber clay-press" onClick={() => setTries(tries + 1)}>Yeniden dene</button>}
      </section></main>
    );
  }
  if (!c) return <main className="ol-main"><p className="ol-wait" role="status">Kariyer geliyor.</p></main>;

  const rank = rankOf(xpOf(c));
  const horse = mostRidden(c);
  const form = formOf(c);
  const versus = (of: (x: Career) => number) => me && <small>Sen {of(me)}</small>;
  const runs = c.runs.slice(0, 20).reverse();
  return (
    <main className="ol-main">
      <section className="ol-hero">
        {horse && <img src={portraitOf(horse)} alt="" />}
        <div>
          <h2>{c.name}</h2>
          <p>{rank.title}{horse && `, en çok ${horseName(horse)} ile`}</p>
        </div>
        <div className="ol-xp" role="progressbar" aria-label="Sonraki unvan" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(rank.done * 100)}><i style={{ width: `${rank.done * 100}%` }} /></div>
        <p className="next">{rank.next ? `${rank.next} olmaya ${rank.missing} tecrübe puanı kaldı` : 'En yüksek unvan'}</p>
      </section>

      <dl className="ol-stats">
        <div><dt>Yarış</dt><dd>{c.races}{versus((x) => x.races)}</dd></div>
        <div><dt>Galibiyet</dt><dd>{c.wins}{versus((x) => x.wins)}</dd></div>
        <div><dt>İlk üç</dt><dd>{c.podiums}{versus((x) => x.podiums)}</dd></div>
        <div><dt>Pist rekoru</dt><dd>{recordsHeld(c)}{versus(recordsHeld)}</dd></div>
      </dl>
      {own && c.races > 0 && <button type="button" className="ol-go ol-boast clay-btn-coral clay-press" onClick={() => setCard(careerCard(c))}><Share2 size={20} /> Kariyerimi paylaş</button>}

      <section className="ol-card">
        <h2>Performans</h2>
        {runs.length === 0 ? <p>{own ? 'İlk online yarışını koşunca burada dereceler görünecek.' : 'Henüz online yarışı yok.'}</p> : (
          <>
            <p>{form !== null && <><b>Tempo {form}/100.</b> Son yarışların pist rekorlarına yakınlığı. </>}{c.streak > 1 && `${c.streak} yarıştır ilk üçte.`}</p>
            <ol className="ol-form" aria-label="Son yarışlardaki sıralar">
              {runs.map((r) => (
                <li key={r.at} className={r.time === null ? 'out' : r.place <= 3 ? `p${r.place}` : ''} title={`${COURSES[r.course]?.name}, ${r.time === null ? 'bitirmedi' : `${r.place}.`}`}>
                  <i style={{ height: `${r.time === null ? 6 : (100 * (FIELD_SIZE + 1 - r.place)) / FIELD_SIZE}%` }} /><b>{r.time === null ? '-' : r.place}</b>
                </li>
              ))}
            </ol>
            <p className="ol-note">Soldan sağa son {runs.length} yarış. Çubuk ne kadar uzunsa sıran o kadar iyi.</p>
          </>
        )}
      </section>

      <section className="ol-card">
        <h2>Rozetler</h2>
        <ul className="ol-badges">
          {BADGES.map(({ icon: Icon, name: title, how, at }) => {
            const [have, need] = at(c);
            return <li key={title} className={have >= need ? 'won' : ''}><Icon size={24} /><b>{title}</b><small>{have >= need ? 'Kazanıldı' : need > 1 ? `${how} (${have}/${need})` : how}</small></li>;
          })}
        </ul>
      </section>

      <section className="ol-card">
        <h2>Pist defteri</h2>
        <p>Derece yapılan pist: <b>{c.bests.length} / {COURSES.length}</b></p>
        <button type="button" className="ol-link" onClick={onRecords}>Bütün pist rekorlarını gör</button>
      </section>
      {!own && <RiderActs name={c.name} view={view} />}
      {own && <AccountCard onLeft={onLeft} />}
      {card && <ShareCard card={card} onClose={() => setCard(null)} />}
    </main>
  );
};
