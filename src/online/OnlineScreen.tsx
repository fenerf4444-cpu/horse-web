import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Copy, Crown, Pencil, Play, Share2, Timer, Users, X } from 'lucide-react';
import { Share } from '@capacitor/share';
import { distanceNote } from '../components/HorsePicker';
import { portraitOf } from '../components/horsePortraits';
import { ShareCard } from '../components/ShareCard';
import { Dress, isOwn } from '../data/ownHorse';
import { HIPPODROMES, HORSES } from '../data/roster';
import { findHorse, horseName, stableHorses, trainingFor } from '../data/stable';
import { WEATHER_NAMES } from '../data/weather';
import { playUiSound } from '../engine/AudioEngine';
import { LEG_TYPES } from '../engine/pacing';
import { groundFit, tripFit } from '../engine/raceDay';
import { CardContent, clock } from '../engine/shareCard';
import { IS_APP } from '../utils/platform';
import { useBack } from '../utils/backStack';
import { cleanCode, COURSES, FIELD_SIZE, isCode, News, ROOM_CODE_LENGTH, TITLE_LENGTH } from './protocol';
import { featCard, inviteLink, SURFACES } from './courses';
import { backFromGoogle, calledOnline, guestName, hideRoom, myName, myRooms } from './identity';
import type { MyRoom } from './league';
import { LeagueScreen, NameCard, StandingCard } from './LeagueScreen';
import { RecordsScreen } from './RecordsScreen';
import { RiderScreen } from './RiderScreen';
import { lastRoom, newCode, online, Room, RoomView, Trouble } from './RoomClient';
import './online.css';

const TROUBLES: Record<Trouble, string> = {
  offline: 'Sunucuya bağlanılamadı. İnternetini kontrol edip yeniden dene.',
  server: 'Yarış sunucusuna şu an ulaşılamıyor. İnternetin çalışıyorsa sorun sende değil, birkaç dakika sonra yeniden dene.',
  closed: 'O yarış bitmiş, oda kapanmış. Yeni bir yarışa katılabilirsin.',
  full: 'Bu oda dolu. Bir yarışta en çok 10 kişi koşabilir.',
  version: 'Oyunun yeni sürümü çıkmış. Sayfayı yenile ya da uygulamayı güncelle.',
  unknown: 'Bu kodla açık bir oda yok. Kodu arkadaşından yeniden iste.',
  elsewhere: 'Bu kullanıcı adıyla başka bir ekrandan girildi. Burada devam etmek için yeniden katıl.',
};

const INVITED = 'horsetjk_invited';
const takeFromAddress = (name: string): string | null => {
  const url = new URL(location.href);
  const value = url.searchParams.get(name);
  if (value === null) return null;
  url.searchParams.delete(name);
  history.replaceState(history.state, '', url);
  return value;
};
/** What Google sent the rider back with. */
export const googleTicket = () => takeFromAddress('google');

/** Room code from an invitation link; the address is cleaned so a reload does not bring the invitation back. */
export function invitedTo(): string | null {
  try {
    // Whoever signs in with Google first leaves the page and comes back
    const code = cleanCode(takeFromAddress('oda') ?? (new URL(location.href).searchParams.has('google') ? sessionStorage.getItem(INVITED) : '') ?? '');
    if (!isCode(code)) return null;
    sessionStorage.setItem(INVITED, code);
    return code;
  } catch {
    return null;
  }
}

interface OnlineScreenProps {
  horseId: string;
  /** How that horse is turned out. */
  dress: (horseId: string) => Dress;
  masterVolume: number;
  invitation: string | null;
  /** Just back from signing in with Google. */
  ticket: string | null;
  onTicketUsed: () => void;
  onHorse: (id: string) => void;
  onBack: () => void;
  onMyHorse: () => void;
}

export const OnlineScreen: React.FC<OnlineScreenProps> = ({ horseId, dress, masterVolume, invitation, ticket, onTicketUsed, onHorse, onBack, onMyHorse }) => {
  const view = useSyncExternalStore(online.subscribe, online.snapshot);
  const [named, setNamed] = useState(() => calledOnline() !== '');
  const [page, setPage] = useState<Page>({ at: 'home' });
  const [signedIn, setSignedIn] = useState(false);
  const [signIn, setSignIn] = useState('');
  const [code, setCode] = useState(invitation ?? '');
  const back = lastRoom();
  const inside = view.status === 'lobby' && view.room !== null;
  const waiting = view.status === 'connecting';
  const leave = () => {
    playUiSound('back', masterVolume, false);
    online.quit();
  };
  useBack(inside || waiting, leave);
  const elsewhere = page.at !== 'home' && !inside && !waiting;
  const pageBack = () => setPage(page.at === 'rider' && page.from ? { at: page.from } : { at: 'home' });
  useBack(elsewhere, pageBack);
  const toRider = (from: 'league' | 'records') => (name: string) => setPage({ at: 'rider', name, from });

  useEffect(() => {
    if (!ticket) return;
    onTicketUsed();
    setSignIn('Google ile giriş tamamlanıyor.');
    backFromGoogle(ticket).then((got) => {
      if ('why' in got) return setSignIn(got.why === 'other' ? `Bu Google hesabı ${got.name} adına bağlı. O adla oynamak için önce buradaki adını silmelisin.` : 'Google ile giriş olmadı. Yeniden dene.');
      setSignedIn(got.name === null);
      setNamed(got.name !== null);
      setSignIn(got.name ? `Hoş geldin ${got.name}. Google hesabın bağlı.` : '');
    }, () => setSignIn('Google ile giriş olmadı. İnternetini kontrol edip yeniden dene.'));
  }, [ticket]);

  const enter = (door: Parameters<typeof online.join>[0]) => {
    playUiSound('confirm', masterVolume, false);
    online.join(door, calledOnline(), horseId, dress(horseId));
  };

  return (
    <div className="ol clay-screen-bg">
      <header className="ol-top">
        <button type="button" className="clay-btn-cream clay-press" onClick={inside || waiting ? leave : elsewhere ? pageBack : onBack} aria-label={inside ? 'Odadan çık' : 'Geri'}>
          <ArrowLeft size={22} />
        </button>
        <h1>{inside ? (view.room!.open ? 'Açık yarış' : view.book?.title || 'Arkadaş odası') : elsewhere ? TITLES[page.at] : 'Online yarış'}</h1>
      </header>
      {inside ? (
        <Lobby room={view.room!} lost={view.lost} taken={view.taken} book={view.book} masterVolume={masterVolume} onHorse={onHorse} dress={dress} />
      ) : elsewhere && page.at === 'league' ? (
        <LeagueScreen onRider={toRider('league')} />
      ) : elsewhere && page.at === 'records' ? (
        <RecordsScreen onRider={toRider('records')} />
      ) : elsewhere && page.at === 'rider' ? (
        <RiderScreen name={page.name} onRecords={() => setPage({ at: 'records' })} onLeft={() => { setPage({ at: 'home' }); setNamed(calledOnline() !== ''); }} />
      ) : (
        <main className="ol-main">
          {signIn && <p className="ol-wait" role="status">{signIn}</p>}
          {named && !waiting && myName() && <StandingCard onOpen={(at) => { playUiSound('tab', masterVolume, false); setPage({ at }); }} />}
          {named && !waiting && !myName() && (
            <section className="ol-me">
              <div><b>{guestName()}</b><span>Misafirsin, derecelerin ve odaların saklanmıyor</span></div>
              <nav>
                <button type="button" className="clay-btn-amber clay-press" onClick={() => setNamed(false)}>Kayıtlı oyna</button>
                <button type="button" className="clay-btn-cream clay-press" onClick={() => setPage({ at: 'records' })}><Timer size={18} /> Rekorlar</button>
              </nav>
            </section>
          )}
          {named && !waiting && invitation && !(back?.kind === 'friends' && back.code === invitation) && (
            <section className="ol-card">
              <h2>Arkadaşın seni bekliyor</h2>
              <p>{invitation} kodlu odaya davetlisin.</p>
              <button type="button" className="ol-go clay-btn-emerald clay-press" onClick={() => enter({ kind: 'friends', code: invitation, create: false })}><Users size={20} /> Odaya katıl</button>
            </section>
          )}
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
              {invitation && <p className="ol-wait">Bir odaya davetlisin. Nasıl oynayacağını seç, sonra Katıl’a dokun.</p>}
              <NameCard signedIn={signedIn} onNamed={() => { setSignedIn(false); setNamed(true); }} />
            </>
          ) : (
            <>
              {myName() && <MyRooms onEnter={(code) => enter({ kind: 'friends', code, create: false })} />}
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
                <p>Oda kur, kodu gönder. {myName() ? 'Oda, üyeleri ve rekorları kaybolmaz, istediğiniz gün aynı kodla buluşursunuz.' : 'Herkes gelince yarışı sen başlatırsın.'}</p>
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

type Page = { at: 'home' | 'league' | 'records' } | { at: 'rider'; name?: string; from?: 'league' | 'records' };
const TITLES = { league: 'Lig', records: 'Pist rekorları', rider: 'Jokey kariyeri', home: '' };

const ago = (at: number) => {
  const days = Math.floor((Date.now() - at) / 86_400_000);
  return days < 1 ? 'bugün' : days === 1 ? 'dün' : days < 30 ? `${days} gün önce` : `${Math.floor(days / 30)} ay önce`;
};

/** The friends' rooms this rider belongs to. They stay until the rider takes them off the list. */
const MyRooms: React.FC<{ onEnter: (code: string) => void }> = ({ onEnter }) => {
  const [rooms, setRooms] = useState<MyRoom[]>([]);
  const [asking, setAsking] = useState('');
  useEffect(() => {
    let here = true;
    myRooms().then((r) => here && Array.isArray(r) && setRooms(r), () => {});
    return () => void (here = false);
  }, []);
  if (rooms.length === 0) return null;
  const drop = (code: string) => {
    if (asking !== code) return setAsking(code);
    hideRoom(code).then(() => setRooms((all) => all.filter((r) => r.code !== code)), () => setAsking(''));
  };
  return (
    <section className="ol-card">
      <h2>Odaların</h2>
      <ul className="ol-rooms">
        {rooms.map((r) => (
          <li key={r.code}>
            <button type="button" className="in" onClick={() => onEnter(r.code)}>
              <span><b>{r.title || `Oda ${r.code}`}</b><small>{r.title && `${r.code}, `}{r.members} üye, son yarış ya da giriş {ago(r.at)}</small></span>
              <ChevronRight size={22} />
            </button>
            <button type="button" className={asking === r.code ? 'out sure' : 'out'} aria-label={`${r.title || r.code} odasını listeden kaldır`} onClick={() => drop(r.code)}>{asking === r.code ? 'Kaldır' : <X size={18} />}</button>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** The name of the room; its founder can change it. */
const RoomTitle: React.FC<{ book: NonNullable<RoomView['book']> }> = ({ book }) => {
  const [text, setText] = useState<string | null>(null);
  if (!book.yours) return null;
  if (text === null) {
    return <button type="button" className="ol-link" onClick={() => setText(book.title)}><Pencil size={15} /> {book.title ? 'Odanın adını değiştir' : 'Odaya ad ver'}</button>;
  }
  return (
    <form className="ol-code ol-title" onSubmit={(e) => { e.preventDefault(); online.title(text); setText(null); }}>
      <label className="ol-field"><span>Odanın adı</span><input autoFocus value={text} maxLength={TITLE_LENGTH} placeholder="Örneğin Bizim Ahır" autoComplete="off" onChange={(e) => setText(e.target.value)} /></label>
      <button type="submit" className="clay-btn-sky clay-press">Kaydet</button>
    </form>
  );
};

/** Everybody who belongs to the room, with what they have done in it, whether they are here now or not. */
const RoomBook: React.FC<{ book: NonNullable<RoomView['book']>; course: number; here: string[] }> = ({ book, course, here }) => {
  const [by, setBy] = useState<'points' | 'time'>('points');
  const timed = book.members.filter((m) => m.bests[course] !== undefined).sort((a, b) => a.bests[course] - b.bests[course]);
  const rows = by === 'points' ? book.members : timed;
  return (
    <section className="ol-card">
      <h2>Oda sıralaması</h2>
      <div className="ol-tabs" role="group" aria-label="Sıralama">
        <button type="button" aria-pressed={by === 'points'} onClick={() => setBy('points')}>Puan</button>
        <button type="button" aria-pressed={by === 'time'} onClick={() => setBy('time')}>Bu pistin dereceleri</button>
      </div>
      {rows.length === 0 && <p>Bu odada {COURSES[course].name} henüz koşulmadı. İlk rekor senin olabilir.</p>}
      <ol className="ol-table">
        {rows.map((m, i) => (
          <li key={m.name} className={m.name === myName() ? 'me' : ''}>
            <em>{i + 1}</em>
            <img src={portraitOf(m.horse)} alt="" />
            <span><b>{m.name}</b><small>{here.includes(m.name) ? 'Şu an odada' : `Son geliş ${ago(m.seen)}`}{by === 'points' && `, ${m.races} yarış, ${m.wins} galibiyet`}</small></span>
            <i>{by === 'points' ? m.points : clock(m.bests[course])}</i>
          </li>
        ))}
      </ol>
      <p className="ol-note">Üyeler ve dereceler oda boşalınca da kalır. Puan için en az iki kayıtlı oyuncu gerekir.</p>
    </section>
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

const Lobby: React.FC<{ room: Room; lost: boolean; taken: number; book: RoomView['book']; masterVolume: number; onHorse: (id: string) => void; dress: (horseId: string) => Dress }> = ({ room, lost, taken, book, masterVolume, onHorse, dress }) => {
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
  const record = book?.members.filter((m) => m.bests[room.course] !== undefined).sort((a, b) => a.bests[room.course] - b.bests[room.course])[0];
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
        {!room.open && book && <RoomTitle book={book} />}

        <section className="ol-card ol-course">
          {mine && !room.open && !room.racing && (
            <button type="button" className="clay-btn-cream clay-press" aria-label="Önceki koşu" onClick={() => { tap('tab'); online.course((room.course + COURSES.length - 1) % COURSES.length); }}><ChevronLeft size={22} /></button>
          )}
          <div>
            <h2>{course.name}</h2>
            <p>{hippodrome?.name}, {course.distance} m {SURFACES[course.surface]}, {WEATHER_NAMES[course.weather].toLocaleLowerCase('tr')}</p>
            {record && <p className="ol-record"><Timer size={16} /> Oda rekoru <b>{clock(record.bests[room.course])}</b> {record.name}</p>}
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
        {!room.open && book && book.members.length > 0 && <RoomBook book={book} course={room.course} here={room.players.map((p) => p.name)} />}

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

const newsLine = ({ kind, before }: News, name: string, own: boolean) => {
  const what = kind === 'course' ? 'Pist rekoru' : kind === 'room' ? 'Oda rekoru' : 'Kendi en iyi derecen';
  const old = before ? kind === 'best' ? `, eskisi ${clock(before.time)}` : `, eskisi ${before.name} ${clock(before.time)}` : '';
  return kind === 'best' ? `${what}${old}` : own ? `${what} artık senin${old}` : `${what}: ${name}${old}`;
};

/** The official order of the race that has just been run, filled in while the last horses come home. */
export const OnlineResult: React.FC<{ onReplay: () => void; onRoom: () => void; onMenu: () => void; /** The picture from the finish. */ photo?: string | null; onVideo?: () => void }> = ({ onReplay, onRoom, onMenu, photo, onVideo }) => {
  const [card, setCard] = useState<CardContent | null>(null);
  const { race, room, trouble, lost } = useSyncExternalStore(online.subscribe, online.snapshot);
  if (!race) return null;
  const { card: ran, seat, home, order, points, news } = race;
  const rows = order ?? [...home].map(([index, time]) => ({ index, time })).sort((a, b) => a.time - b.time);
  const place = rows.findIndex((r) => ran.field[r.index].seat === seat) + 1;
  const best = rows[0]?.time ?? 0;
  const riders = ran.field.filter((f) => f.seat !== null).length;
  const mine = ran.field.find((f) => f.seat === seat);
  const training = mine && order ? trainingFor(mine.horse, place) : 0;
  const time = rows.find((r) => ran.field[r.index].seat === seat)?.time ?? null;
  // The greatest feat is the one to tell
  const feat = (['course', 'room', 'best'] as const).map((k) => news?.find((n) => n.kind === k && ran.field[n.index].seat === seat)).find(Boolean);
  // A course record says it all; the room and the personal best go without saying
  const told = news?.filter((n) => (n.kind === 'best' ? feat?.kind === 'best' && n === feat : n.kind === 'course' || !news.some((o) => o.kind === 'course' && o.index === n.index))) ?? [];
  const boast = () => mine && time !== null && setCard(featCard({
    course: ran.course, who: mine.name ?? '', horse: mine.horse, dress: mine.dress, time, place, field: ran.field.length, kind: feat?.kind, before: feat?.before, code: room && !room.open ? room.code : undefined, photo,
  }));
  const won = points?.get(ran.field.findIndex((f) => f.seat === seat));
  if (card) return <ShareCard card={card} onVideo={onVideo && (() => { setCard(null); onVideo(); })} onClose={() => setCard(null)} />;
  return (
    <div className="ol-result">
      <div className="anim-modal-enter clay-card" role="dialog" aria-label="Yarış sonucu">
        <h2>{place === 1 ? 'Kazandın' : place > 1 ? `${place}. oldun` : 'Yarış bitti'}</h2>
        <p>{COURSES[ran.course].name}. {order ? (riders > 1 ? `${riders} oyuncu koştu.` : 'Bu yarışta tek oyuncu sendin.') : 'Diğer atlar geliyor, sıra henüz kesin değil.'}</p>
        {order && (won !== undefined
          ? <p className={`ol-won ${won > 0 ? 'some' : ''}`}>{won > 0 ? <><b>+{won}</b> lig puanı</> : 'İlk dörde giremedin, lig puanı yok.'}</p>
          : <p className="ol-won">Lig puanı için en az iki oyuncu gerekir.</p>)}
        {told.map((n) => <p key={`${n.kind}${n.index}`} className="ol-news"><Timer size={20} /> {newsLine(n, ran.field[n.index].name ?? '', ran.field[n.index].seat === seat)}</p>)}
        {order && !myName() && <p className="ol-won">Misafir derecesi saklanmaz. Kayıtlı oynarsan rekorlara adın yazılır.</p>}
        {training > 0 && <p className="ol-won some"><b>+{training}</b> GP: {horseName(mine!.horse, mine!.dress)} güçlenmeye hazır</p>}
        {!order && (trouble || lost) && <p className="ol-won">{lost ? 'Bağlantı koptu, yeniden bağlanılıyor. Resmî sonuç gelecek.' : 'Bağlantı kurulamadı, resmî sonuç alınamadı.'}</p>}
        <ol>
          {rows.map((r, i) => {
            const f = ran.field[r.index];
            const horse = horseName(f.horse, f.dress);
            return (
              <li key={r.index} className={f.seat === seat ? 'me' : f.seat !== null ? 'rider' : ''}>
                <em>{i + 1}</em>
                <span><b>{f.name ?? horse}</b><small>{f.name ? horse : 'bilgisayar'}</small></span>
                {(points?.get(r.index) ?? 0) > 0 && <strong>+{points!.get(r.index)}</strong>}
                <i>{r.time === null ? 'geride' : i === 0 ? clock(r.time) : `+${(r.time - best).toFixed(2)}`}</i>
              </li>
            );
          })}
        </ol>
        {order && time !== null && <button type="button" className="ol-go ol-boast clay-btn-coral clay-press" onClick={boast}><Share2 size={20} /> Derecemi paylaş</button>}
        <button type="button" className="ol-go clay-btn-amber clay-press" onClick={onRoom}>{room && !room.open ? 'Odaya dön' : 'Yeni yarışa katıl'}</button>
        <div>
          <button type="button" className="clay-btn-sky clay-press" onClick={onReplay}>Tekrarı izle</button>
          <button type="button" className="clay-btn-cream clay-press" onClick={onMenu}>Ana menü</button>
        </div>
      </div>
    </div>
  );
};
