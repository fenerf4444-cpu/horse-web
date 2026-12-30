import React, { useEffect, useState } from 'react';
import { ChevronDown, Share2 } from 'lucide-react';
import { portraitOf } from '../components/horsePortraits';
import { ShareCard } from '../components/ShareCard';
import { horseName } from '../data/stable';
import { CardContent, clock } from '../engine/shareCard';
import { courseBoard, myName, records } from './identity';
import { CourseBoard, CourseTime, Records } from './league';
import { OFFLINE } from './LeagueScreen';
import { courseLine, featCard, hippodromeName } from './courses';
import { COURSES } from './protocol';

/** Who holds the record of each course, and how far off one is oneself. A course opens to show its twenty best. */
export const RecordsScreen: React.FC<{ onRider: (name: string) => void }> = ({ onRider }) => {
  const [all, setAll] = useState<Records | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [card, setCard] = useState<CardContent | null>(null);
  useEffect(() => {
    let here = true;
    setFailed(false);
    records().then((r) => here && setAll(r), () => here && setFailed(true));
    return () => void (here = false);
  }, [tries]);

  if (failed) {
    return (
      <main className="ol-main"><section className="ol-card">
        <p className="ol-wrong" role="alert">{OFFLINE}</p>
        <button type="button" className="ol-go clay-btn-amber clay-press" onClick={() => setTries(tries + 1)}>Yeniden dene</button>
      </section></main>
    );
  }
  if (!all) return <main className="ol-main"><p className="ol-wait" role="status">Rekorlar geliyor.</p></main>;
  const held = all.records.filter((r) => r.name === myName()).length;
  return (
    <main className="ol-main">
      <p className="ol-wait">{held > 0 ? `${held} pistin rekoru sende.` : all.mine.length > 0 ? `${all.mine.length} pistte derecen var. Bir rekor seni bekliyor.` : 'Online yarışta koştuğun her derece buraya sayılır.'}</p>
      <ul className="ol-courses">
        {COURSES.map((c, i) => {
          const record = all.records.find((r) => r.course === i);
          const mine = all.mine.find((r) => r.course === i);
          const own = record && mine && record.name === myName();
          return (
            <li key={c.name} className={own ? 'own' : ''}>
              <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                <span><b>{c.name}</b><small>{hippodromeName(i)}, {c.distance} m</small></span>
                <span className="time">{record ? <><b>{clock(record.time)}</b><small>{record.name}</small></> : <small>Rekor boşta</small>}</span>
                <ChevronDown size={20} />
              </button>
              {mine && (
                <p>
                  {own ? 'Rekor senin.' : <>Senin en iyin <b>{clock(mine.time)}</b>, rekora {(mine.time - record!.time).toFixed(2)} sn.</>}
                  <button type="button" onClick={() => setCard(featCard({ course: i, who: mine.name, horse: mine.horse, time: mine.time, kind: own ? 'course' : 'best' }))}><Share2 size={16} /> Paylaş</button>
                </p>
              )}
              {open === i && <Board course={i} onRider={onRider} />}
            </li>
          );
        })}
      </ul>
      {card && <ShareCard card={card} onClose={() => setCard(null)} />}
    </main>
  );
};

const Board: React.FC<{ course: number; onRider: (name: string) => void }> = ({ course, onRider }) => {
  const [board, setBoard] = useState<CourseBoard | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let here = true;
    courseBoard(course).then((b) => here && setBoard(b), () => here && setFailed(true));
    return () => void (here = false);
  }, [course]);
  if (failed) return <p role="alert">{OFFLINE}</p>;
  if (!board) return <p role="status">Dereceler geliyor.</p>;
  if (board.top.length === 0) return <p>{courseLine(course)}. Henüz kimse derece yapmadı.</p>;
  return (
    <>
      <Times rows={board.top} onRider={onRider} />
      {board.me && board.me.place > board.top.length && <p>Sen {board.me.place}. sıradasın.</p>}
    </>
  );
};

/** A list of times, the quickest first. */
export const Times: React.FC<{ rows: Pick<CourseTime, 'name' | 'horse' | 'time'>[]; onRider?: (name: string) => void }> = ({ rows, onRider }) => (
  <ol className="ol-table">
    {rows.map((r, i) => (
      <li key={r.name} className={r.name === myName() ? 'me' : ''}>
        <em>{i + 1}</em>
        <img src={portraitOf(r.horse)} alt="" />
        <span>{onRider ? <button type="button" onClick={() => onRider(r.name)}>{r.name}</button> : <b>{r.name}</b>}<small>{horseName(r.horse)}</small></span>
        <i>{clock(r.time)}<small>{i > 0 && `+${(r.time - rows[0].time).toFixed(2)}`}</small></i>
      </li>
    ))}
  </ol>
);
