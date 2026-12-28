import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Copy, Crown, Play, Share2, Users } from 'lucide-react';
import { Share } from '@capacitor/share';
import { distanceNote } from '../components/HorsePicker';
import { portraitOf } from '../components/horsePortraits';
import { Dress, isOwn } from '../data/ownHorse';
import { HIPPODROMES, HORSES } from '../data/roster';
import { findHorse, horseName, stableHorses, trainingFor } from '../data/stable';
import { WEATHER_NAMES } from '../data/weather';
import { playUiSound } from '../engine/AudioEngine';
import { LEG_TYPES } from '../engine/pacing';
import { groundFit, tripFit } from '../engine/raceDay';
import { IS_APP } from '../utils/platform';
import { useBack } from '../utils/backStack';
import { cleanCode, COURSES, FIELD_SIZE, isCode, ROOM_CODE_LENGTH } from './protocol';
import { myName } from './identity';
import { LeagueScreen, NameCard, StandingCard } from './LeagueScreen';
import { lastRoom, newCode, online, Room, Trouble } from './RoomClient';
import './online.css';

const SURFACES = { turf: 'çim', dirt: 'kum', synthetic: 'sentetik' };
const TROUBLES: Record<Trouble, string> = {
  offline: 'Sunucuya bağlanılamadı. İnternetini kontrol edip yeniden dene.',
  server: 'Yarış sunucusuna şu an ulaşılamıyor. İnternetin çalışıyorsa sorun sende değil, birkaç dakika sonra yeniden dene.',
  closed: 'O yarış bitmiş, oda kapanmış. Yeni bir yarışa katılabilirsin.',
  full: 'Bu oda dolu. Bir yarışta en çok 10 kişi koşabilir.',
  version: 'Oyunun yeni sürümü çıkmış. Sayfayı yenile ya da uygulamayı güncelle.',
  unknown: 'Bu kodla açık bir oda yok. Kodu arkadaşından yeniden iste.',
  elsewhere: 'Bu kullanıcı adıyla başka bir ekrandan girildi. Burada devam etmek için yeniden katıl.',
};

const inviteLink = (code: string) => `${IS_APP ? 'https://playhorsefun.pages.dev' : location.origin}/?oda=${code}`;

/** Room code from an invitation link; the address is cleaned so a reload does not bring the invitation back. */
export function invitedTo(): string | null {
  const url = new URL(location.href);
  const code = cleanCode(url.searchParams.get('oda') ?? '');
  if (!url.searchParams.has('oda')) return null;
  url.searchParams.delete('oda');
  history.replaceState(history.state, '', url);
  return isCode(code) ? code : null;
}

interface OnlineScreenProps {
  horseId: string;
  /** How that horse is turned out. */
  dress: (horseId: string) => Dress;
  masterVolume: number;
  invitation: string | null;
  onHorse: (id: string) => void;
  onBack: () => void;
  onMyHorse: () => void;
}

export const OnlineScreen: React.FC<OnlineScreenProps> = ({ horseId, dress, masterVolume, invitation, onHorse, onBack, onMyHorse }) => {
  const view = useSyncExternalStore(online.subscribe, online.snapshot);
  const [named, setNamed] = useState(() => myName() !== '');
  const [table, setTable] = useState(false);
  const [code, setCode] = useState(invitation ?? '');
  const back = lastRoom();
  const inside = view.status === 'lobby' && view.room !== null;
  const waiting = view.status === 'connecting';
  const leave = () => {
    playUiSound('back', masterVolume, false);
    online.quit();
  };
  useBack(inside || waiting, leave);
  const ranking = table && !inside && !waiting;
  useBack(ranking, () => setTable(false));

  const enter = (door: Parameters<typeof online.join>[0]) => {
    playUiSound('confirm', masterVolume, false);
    online.join(door, myName(), horseId, dress(horseId));
  };

  return (
    <div className="ol clay-screen-bg">
      <header className="ol-top">
        <button type="button" className="clay-btn-cream clay-press" onClick={inside || waiting ? leave : ranking ? () => setTable(false) : onBack} aria-label={inside ? 'Odadan çık' : 'Geri'}>
          <ArrowLeft size={22} />
        </button>
        <h1>{inside ? (view.room!.open ? 'Açık yarış' : 'Arkadaş odası') : ranking ? 'Lig' : 'Online yarış'}</h1>
      </header>
      {inside ? (
        <Lobby room={view.room!} lost={view.lost} taken={view.taken} masterVolume={masterVolume} onHorse={onHorse} dress={dress} />
      ) : ranking ? (
        <LeagueScreen onLeft={() => { setTable(false); setNamed(false); }} />
      ) : (
        <main className="ol-main">
          {named && !waiting && <StandingCard onOpen={() => { playUiSound('tab', masterVolume, false); setTable(true); }} />}
          {named && !waiting && back && (
            <section className="ol-card">
              <h2>Kaldığın yerden devam et</h2>
              <p>{back.kind === 'friends' ? `${back.code} kodlu odadaydın.` : 'Bir açık yarıştaydın.'} Yarış sürüyorsa atının sırtına geri dönersin.</p>
              <button type="button" className="ol-go clay-btn-sky clay-press" onClick={() => enter(back)}>{back.kind === 'friends' ? 'Odaya dön' : 'Yarışa dön'}</button>
            </section>
          )}
          {view.trouble && <p className="ol-trouble" role="alert">{TROUBLES[view.trouble]}</p>}
          {waiting ? (
            <p className="ol-wait" role="status">Odaya giriliyor. Odada yarış sürüyorsa bitmesi beklenir.</p>
          ) : !named ? (
            <>
              {invitation && <p className="ol-wait">Bir odaya davetlisin. Önce kullanıcı adını al, sonra Katıl’a dokun.</p>}
              <NameCard onNamed={() => setNamed(true)} />
            </>
          ) : (
            <>
              <section className="ol-card">
                <h2>Herkese açık yarış</h2>
                <p>İki dakikada bir kalkar. Aynı sırada giren herkes aynı yarışta koşar, boş kalan atları bilgisayar sürer.</p>
                <button type="button" className="ol-go clay-btn-amber clay-press" onClick={() => enter({ kind: 'open' })}>
                  <Play size={20} fill="currentColor" /> Yarışa katıl
                </button>
              </section>
              <section className="ol-card ol-ride">
                <img src={portraitOf(horseId)} alt="" />
                <div>
                  <h2>{findHorse(horseId)?.name}</h2>
                  <p>{isOwn(horseId) ? 'Kendi atınla yarışıyorsun.' : 'Kendi atını yetiştirip online yarışta da koşturabilirsin.'}</p>
                </div>
                <button type="button" className="clay-btn-cream clay-press" onClick={onMyHorse}>Atımı süsle</button>
              </section>
              <section className="ol-card">
                <h2>Arkadaşlarla</h2>
                <p>Oda kur, kodu gönder. Herkes gelince yarışı sen başlatırsın.</p>
                <button type="button" className="ol-go clay-btn-emerald clay-press" onClick={() => enter({ kind: 'friends', code: newCode(), create: true })}>
                  <Users size={20} /> Oda kur
                </button>
                <form className="ol-code" onSubmit={(e) => { e.preventDefault(); if (isCode(code)) enter({ kind: 'friends', code, create: false }); }}>
                  <label className="ol-field">
                    <span>Kodun var mı?</span>
                    <input value={code} maxLength={ROOM_CODE_LENGTH} placeholder="5 harf ya da rakam" autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setCode(cleanCode(e.target.value))} />
                  </label>
                  <button type="submit" className="clay-btn-sky clay-press" disabled={!isCode(code)}>Katıl</button>
                </form>
              </section>
            </>
          )}
        </main>
      )}
    </div>
  );
};

function useNow(active: boolean) {
  const [now, setNow] = useState(() => online.serverNow());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(online.serverNow()), 250);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

const Lobby: React.FC<{ room: Room; lost: boolean; taken: number; masterVolume: number; onHorse: (id: string) => void; dress: (horseId: string) => Dress }> = ({ room, lost, taken, masterVolume, onHorse, dress }) => {
  const now = useNow(room.leavesAt !== null);
  const [copied, setCopied] = useState(false);
  const me = room.players.find((p) => p.seat === room.you);
  const owner = room.players.find((p) => p.seat === room.owner);
  const mine = room.owner === room.you;
  const course = COURSES[room.course];
  const hippodrome = HIPPODROMES.find((h) => h.id === course.hippodrome);
  const horse = findHorse(me?.horse) ?? HORSES[0];
  const note = distanceNote(horse.preferredDistances, course.distance);
  const ground = groundFit(horse, course.surface);
  /** The horses made for this course; the mood of the day and the surprises only show in the race. */
  const horses = stableHorses();
  const strong = [...horses].sort((a, b) => tripFit(b, course.distance) + groundFit(b, course.surface) - tripFit(a, course.distance) - groundFit(a, course.surface)).slice(0, 4).map((h) => h.id);
  const left = room.leavesAt === null ? 0 : Math.max(0, Math.ceil((room.leavesAt - now) / 1000));
  const spare = FIELD_SIZE - room.players.length;
  const tap = (cue: 'tab' | 'confirm') => playUiSound(cue, masterVolume, false);

  const invite = async () => {
    tap('tab');
    const url = inviteLink(room.code);
    const text = `horsefun’da birlikte yarışalım. Oda kodu: ${room.code}`;
    try {
      if (IS_APP) await Share.share({ text, url });
      else if (navigator.share) await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      // Closed without choosing anything.
    }
  };

  return (
    <>
      <main className="ol-main">
        {lost && <p className="ol-trouble" role="status">Bağlantı koptu, yeniden bağlanılıyor.</p>}
        {room.racing && <p className="ol-wait" role="status">Yarış sürüyor. Bitince buradan yenisi başlar.</p>}
        {room.open ? (
          room.leavesAt !== null && !room.racing && (
            <section className="ol-clock" aria-live="off">
              <b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>
              <span>sonra atlar kapılara gider. Herkes hazırsa beklemeden.</span>
            </section>
          )
        ) : (
          <section className="ol-invite">
            <div><span>Oda kodu</span><b>{room.code}</b></div>
            <button type="button" className="clay-btn-emerald clay-press" onClick={() => void invite()}>
              {copied ? <><Check size={18} /> Kopyalandı</> : 'share' in navigator || IS_APP ? <><Share2 size={18} /> Davet et</> : <><Copy size={18} /> Kopyala</>}
            </button>
          </section>
        )}

        <section className="ol-card ol-course">
          {mine && !room.open && !room.racing && (
            <button type="button" className="clay-btn-cream clay-press" aria-label="Önceki koşu" onClick={() => { tap('tab'); online.course((room.course + COURSES.length - 1) % COURSES.length); }}><ChevronLeft size={22} /></button>
          )}
          <div>
            <h2>{course.name}</h2>
            <p>{hippodrome?.name}, {course.distance} m {SURFACES[course.surface]}, {WEATHER_NAMES[course.weather].toLocaleLowerCase('tr')}</p>
          </div>
          {mine && !room.open && !room.racing && (
            <button type="button" className="clay-btn-cream clay-press" aria-label="Sonraki koşu" onClick={() => { tap('tab'); online.course((room.course + 1) % COURSES.length); }}><ChevronRight size={22} /></button>
          )}
        </section>

        <section className="ol-card">
          <h2>Jokeyler</h2>
          <ul className="ol-riders">
            {room.players.map((p) => (
              <li key={p.seat} className={p.seat === room.you ? 'me' : ''}>
                <img src={portraitOf(p.horse, p.dress)} alt="" />
                <span><b>{p.name}{p.seat === room.you && ' (sen)'}</b><small>{horseName(p.horse, p.dress)}</small></span>
                {!room.open && p.seat === room.owner && <em><Crown size={14} /> Oda sahibi</em>}
                {room.open && p.ready && <em className="ok"><Check size={14} /> Hazır</em>}
              </li>
            ))}
          </ul>
          {spare > 0 && <p className="ol-note">Kalan {spare} atı bilgisayar sürer.</p>}
        </section>

        <section className="ol-card">
          <h2>Atın: {horse.name}</h2>
          <p>{LEG_TYPES[horse.style].label}. <b className={note.ok ? 'ok' : 'warn'}>{note.text}.</b> {ground > 0 ? 'En sevdiği zemin.' : ground < 0 ? 'Bu zemini sevmez.' : 'Bu zeminde idare eder.'} {isOwn(horse.id) ? 'Kendi atın online yarışta da çalıştırıldığı güçle koşar.' : 'Bu atın geliştirmeleri online yarışta sayılmaz.'} Atların günü ve sürprizleri yarışta belli olur.</p>
          <div className="ol-horses">
            {horses.map((h) => {
              const rider = room.players.find((p) => p.horse === h.id && !isOwn(h.id) && p.seat !== room.you);
              return (
                <button
                  key={h.id} type="button" aria-pressed={h.id === horse.id} disabled={!!rider || room.racing}
                  onClick={() => { tap('tab'); online.pick(h.id, dress(h.id)); onHorse(h.id); }}
                >
                  <img src={portraitOf(h.id)} alt="" />
                  {strong.includes(h.id) && <em>Bu piste güçlü</em>}
                  <span>{h.name}<small>{rider ? rider.name : LEG_TYPES[h.style].label}</small></span>
                </button>
              );
            })}
          </div>
          {taken > 0 && <p className="ol-note" key={taken} role="status">O atı başka biri senden önce aldı.</p>}
        </section>
      </main>
      <footer className="ol-cta">
        {room.open ? (
          <button type="button" className={`ol-go clay-press ${me?.ready ? 'clay-btn-cream' : 'clay-btn-amber'}`} disabled={room.racing || lost} onClick={() => { tap('confirm'); online.ready(!me?.ready); }}>
            {me?.ready ? 'Hazırsın, diğerleri bekleniyor' : room.players.length === 1 ? 'Beklemeden başla' : 'Hazırım'}
          </button>
        ) : mine ? (
          <button type="button" className="ol-go clay-btn-amber clay-press" disabled={room.racing || lost} onClick={() => { tap('confirm'); online.start(); }}>
            <Play size={20} fill="currentColor" /> {room.players.length === 1 ? 'Tek başına başlat' : `${room.players.length} kişiyle başlat`}
          </button>
        ) : (
          <p>{room.racing ? 'Yarış bitince yenisini' : 'Yarışı'} {owner?.name ?? 'oda sahibi'} başlatacak.</p>
        )}
      </footer>
    </>
  );
};

/** The official order of the race that has just been run, filled in while the last horses come home. */
export const OnlineResult: React.FC<{ onReplay: () => void; onRoom: () => void; onMenu: () => void }> = ({ onReplay, onRoom, onMenu }) => {
  const { race, room, trouble, lost } = useSyncExternalStore(online.subscribe, online.snapshot);
  if (!race) return null;
  const { card, seat, home, order, points } = race;
  const rows = order ?? [...home].map(([index, time]) => ({ index, time })).sort((a, b) => a.time - b.time);
  const place = rows.findIndex((r) => card.field[r.index].seat === seat) + 1;
  const best = rows[0]?.time ?? 0;
  const riders = card.field.filter((f) => f.seat !== null).length;
  const mine = card.field.find((f) => f.seat === seat);
  const training = mine && order ? trainingFor(mine.horse, place) : 0;
  const won = points?.get(card.field.findIndex((f) => f.seat === seat));
  return (
    <div className="ol-result">
      <div className="anim-modal-enter clay-card" role="dialog" aria-label="Yarış sonucu">
        <h2>{place === 1 ? 'Kazandın' : place > 1 ? `${place}. oldun` : 'Yarış bitti'}</h2>
        <p>{COURSES[card.course].name}. {order ? (riders > 1 ? `${riders} oyuncu koştu.` : 'Bu yarışta tek oyuncu sendin.') : 'Diğer atlar geliyor, sıra henüz kesin değil.'}</p>
        {order && (won !== undefined
          ? <p className={`ol-won ${won > 0 ? 'some' : ''}`}>{won > 0 ? <><b>+{won}</b> lig puanı</> : 'İlk dörde giremedin, lig puanı yok.'}</p>
          : <p className="ol-won">Lig puanı için en az iki oyuncu gerekir.</p>)}
        {training > 0 && <p className="ol-won some"><b>+{training}</b> GP: {horseName(mine!.horse, mine!.dress)} güçlenmeye hazır</p>}
        {!order && (trouble || lost) && <p className="ol-won">{lost ? 'Bağlantı koptu, yeniden bağlanılıyor. Resmî sonuç gelecek.' : 'Bağlantı kurulamadı, resmî sonuç alınamadı.'}</p>}
        <ol>
          {rows.map((r, i) => {
            const f = card.field[r.index];
            const horse = horseName(f.horse, f.dress);
            return (
              <li key={r.index} className={f.seat === seat ? 'me' : f.seat !== null ? 'rider' : ''}>
                <em>{i + 1}</em>
                <span><b>{f.name ?? horse}</b><small>{f.name ? horse : 'bilgisayar'}</small></span>
                {(points?.get(r.index) ?? 0) > 0 && <strong>+{points!.get(r.index)}</strong>}
                <i>{r.time === null ? 'geride' : i === 0 ? r.time.toFixed(2) : `+${(r.time - best).toFixed(2)}`}</i>
              </li>
            );
          })}
        </ol>
        <button type="button" className="ol-go clay-btn-amber clay-press" onClick={onRoom}>{room && !room.open ? 'Odaya dön' : 'Yeni yarışa katıl'}</button>
        <div>
          <button type="button" className="clay-btn-sky clay-press" onClick={onReplay}>Tekrarı izle</button>
          <button type="button" className="clay-btn-cream clay-press" onClick={onMenu}>Ana menü</button>
        </div>
      </div>
    </div>
  );
};
