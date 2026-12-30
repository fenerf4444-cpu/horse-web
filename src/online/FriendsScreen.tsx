import React, { useEffect, useState } from 'react';
import { BellRing, Check, Flag, UserPlus, X } from 'lucide-react';
import { portraitOf } from '../components/horsePortraits';
import { ago } from './courses';
import { hall, HallView } from './HallClient';
import { guestName, myName } from './identity';
import { Calls, callsOnPhone, turnCalls } from './phone';
import { NAME_LENGTH } from './protocol';
import type { Friend, Invitation } from './social';

/** What became of the last thing done to another rider; shows for a few seconds. */
export const HallWord: React.FC<{ done: HallView['done'] }> = ({ done }) => {
  const [n, setN] = useState(done?.n ?? 0);
  const news = done !== null && done.n > n;
  useEffect(() => {
    if (!news) return;
    const id = setTimeout(() => setN(done.n), 4000);
    return () => clearTimeout(id);
  }, [news, done?.n]);
  if (!news) return null;
  const { what, name } = done;
  const text = what === 'reported' ? 'Bildirimin alındı, teşekkürler.'
    : what === 'asked' ? `Arkadaşlık isteği gitti: ${name}`
    : what === 'invited' ? `Çağrıldı: ${name}`
    : what === 'away' ? `${name} şu an oyunda değil ve bildirimleri kapalı.`
    : what === 'nobody' ? 'Bu adda bir jokey yok.'
    : what === 'soon' ? 'Az önce çağırdın. Bir dakika bekle.'
    : 'Şu an yeni istek gönderemezsin. Biraz sonra yeniden dene.';
  return <p className="ol-word" role="status">{text}</p>;
};

/** Somebody wants to race: the way into their room is one tap. */
export const CallBanner: React.FC<{ calls: Invitation[]; onJoin: (code: string) => void }> = ({ calls, onJoin }) => {
  const call = calls[calls.length - 1];
  if (!call) return null;
  return (
    <section className="ol-call" role="alert">
      <BellRing size={26} />
      <p><b>{call.by}: Yarış yapalım!</b>{call.title || `Oda ${call.code}`}</p>
      <button type="button" className="clay-btn-emerald clay-press" onClick={() => { hall.answered(call); onJoin(call.code); }}>Katıl</button>
      <button type="button" className="x" aria-label="Kapat" onClick={() => hall.answered(call)}><X size={20} /></button>
    </section>
  );
};

/** Calls that arrive while the game is closed. Only shown where the app and the server can do it. */
export const CallsCard: React.FC<{ push: boolean }> = ({ push }) => {
  const [calls, setCalls] = useState<Calls>('none');
  useEffect(() => {
    callsOnPhone().then(setCalls, () => {});
  }, []);
  if (!push || calls === 'none' || !myName()) return null;
  return (
    <section className="ol-card">
      <h2>Yarış çağrıları</h2>
      <p>{calls === 'on' ? 'Açık. Odandakiler ya da arkadaşların çağırınca telefonuna bildirim gelir. Bir odadan bildirim istemiyorsan odayı listenden kaldır.' : calls === 'denied' ? 'Telefonun ayarlarında horsefun bildirimleri kapalı. Oradan açabilirsin.' : 'Oyun kapalıyken de odandakiler “yarış yapalım” deyince haberin olsun.'}</p>
      {calls !== 'denied' && <button type="button" className={`ol-go clay-press ${calls === 'on' ? 'clay-btn-cream' : 'clay-btn-sky'}`} onClick={() => turnCalls(calls !== 'on').then(setCalls, () => {})}><BellRing size={20} /> {calls === 'on' ? 'Bildirimleri kapat' : 'Bildirimleri aç'}</button>}
    </section>
  );
};

const Person: React.FC<{ who: Friend; onRider: (name: string) => void; children: React.ReactNode }> = ({ who, onRider, children }) => (
  <li>
    <span className={`face ${who.here ? 'here' : ''}`}><img src={portraitOf(who.horse)} alt="" /></span>
    <button type="button" className="who" onClick={() => onRider(who.name)}><b>{who.name}</b><small>{who.here ? 'Şu an oyunda' : who.seen ? `Son geliş ${ago(who.seen)}` : 'Henüz gelmedi'}</small></button>
    {children}
  </li>
);

export const FriendsScreen: React.FC<{ view: HallView; onRider: (name: string) => void; onCall: (name: string) => void; onNeedName: () => void }> = ({ view, onRider, onCall, onNeedName }) => {
  const [name, setName] = useState('');
  const { friends, asks, asked, blocked } = view.social;
  if (!myName()) {
    return (
      <main className="ol-main"><section className="ol-card">
        <h2>Arkadaş ekle</h2>
        <p>{guestName()} olarak oynuyorsun. Arkadaş eklemek için bir kullanıcı adı al.</p>
        <button type="button" className="ol-go clay-btn-amber clay-press" onClick={onNeedName}>Kullanıcı adı al</button>
      </section></main>
    );
  }
  return (
    <main className="ol-main">
      {!view.open && <p className="ol-wait" role="status">Arkadaş listene bağlanılıyor.</p>}
      {asks.length > 0 && (
        <section className="ol-card">
          <h2>Seni eklemek isteyenler</h2>
          <ul className="ol-people">
            {asks.map((p) => (
              <Person key={p.name} who={p} onRider={onRider}>
                <button type="button" className="do clay-btn-emerald clay-press" onClick={() => hall.ask({ t: 'befriend', name: p.name })}><Check size={18} /> Kabul</button>
                <button type="button" className="x" aria-label={`${p.name} isteğini sil`} onClick={() => hall.ask({ t: 'part', name: p.name })}><X size={20} /></button>
              </Person>
            ))}
          </ul>
        </section>
      )}
      <section className="ol-card">
        <h2>Arkadaşların</h2>
        {friends.length === 0 && <p>Henüz arkadaşın yok. Adını yazarak ekle ya da yarıştan sonra sonuç listesinde Ekle’ye dokun.</p>}
        <ul className="ol-people">
          {friends.map((p) => (
            <Person key={p.name} who={p} onRider={onRider}>
              <button type="button" className="do clay-btn-sky clay-press" onClick={() => onCall(p.name)}><BellRing size={17} /> Yarışa çağır</button>
            </Person>
          ))}
        </ul>
        <form className="ol-code" onSubmit={(e) => { e.preventDefault(); if (name.trim()) hall.ask({ t: 'befriend', name }); setName(''); }}>
          <label className="ol-field"><span>Kullanıcı adıyla ekle</span><input value={name} maxLength={NAME_LENGTH} placeholder="Arkadaşının adı" autoComplete="off" spellCheck={false} onChange={(e) => setName(e.target.value)} /></label>
          <button type="submit" className="clay-btn-sky clay-press" disabled={!name.trim() || !view.open}>Ekle</button>
        </form>
        {asked.length > 0 && <p className="ol-note">Yanıt bekleyen: {asked.join(', ')}</p>}
      </section>
      {blocked.length > 0 && (
        <section className="ol-card">
          <h2>Engellediklerin</h2>
          <ul className="ol-people">
            {blocked.map((b) => <li key={b}><span className="who"><b>{b}</b></span><button type="button" className="do clay-btn-cream clay-press" onClick={() => hall.ask({ t: 'block', name: b, on: false })}>Engeli kaldır</button></li>)}
          </ul>
        </section>
      )}
    </main>
  );
};

/** What can be done about another rider, below their career. */
export const RiderActs: React.FC<{ name: string; view: HallView }> = ({ name, view }) => {
  const [reported, setReported] = useState(false);
  if (!view.open) return null;
  const { friends, asked, blocked } = view.social;
  const friend = friends.some((f) => f.name === name);
  const out = blocked.includes(name);
  return (
    <section className="ol-card">
      {myName() && !out && !friend && <button type="button" className="ol-go clay-btn-sky clay-press" disabled={asked.includes(name)} onClick={() => hall.ask({ t: 'befriend', name })}><UserPlus size={20} /> {asked.includes(name) ? 'İstek gönderildi' : 'Arkadaş ekle'}</button>}
      <div className="ol-acts">
        {friend && <button type="button" onClick={() => hall.ask({ t: 'part', name })}><X size={17} /> Arkadaşlıktan çıkar</button>}
        <button type="button" onClick={() => hall.ask({ t: 'block', name, on: !out })}>{out ? 'Engeli kaldır' : 'Engelle'}</button>
        <button type="button" disabled={reported} onClick={() => { hall.ask({ t: 'accuse', name }); setReported(true); }}><Flag size={17} /> {reported ? 'Bildirildi' : 'Kişiyi bildir'}</button>
      </div>
    </section>
  );
};

/** For those who keep order: what has been reported, and a way to let somebody speak again. */
export const ReportsScreen: React.FC<{ view: HallView }> = ({ view }) => {
  useEffect(() => hall.ask({ t: 'reports' }), []);
  return (
    <main className="ol-main"><section className="ol-card">
      <h2>Şikâyetler</h2>
      <p>Senin bildirdiğin mesaj hemen silinir ve yazan bir gün susar. Üç farklı kayıtlı oyuncunun bildirdiği mesajda da aynısı olur.</p>
      {view.reports?.length === 0 && <p>Şikâyet yok.</p>}
      <ul className="ol-people">
        {view.reports?.map((r) => (
          <li key={r.what}>
            <span className="who"><b>{r.name}</b><small>{r.text ? `“${r.text}”` : 'Kişi bildirildi'}</small><small>{r.by} bildirim, {ago(r.at)}{r.silenced > 0 && ', şu an susturulmuş'}</small></span>
            <button type="button" className="do clay-btn-cream clay-press" onClick={() => hall.ask({ t: 'forgive', what: r.what })}>{r.silenced > 0 ? 'Cezayı kaldır' : 'Kapat'}</button>
          </li>
        ))}
      </ul>
    </section></main>
  );
};
