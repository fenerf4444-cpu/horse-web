import React, { useEffect, useState } from 'react';
import { BarChart3, Timer, Trophy } from 'lucide-react';
import { portraitOf } from '../components/horsePortraits';
import { horseName } from '../data/stable';
import { siteOrigin } from './courses';
import { claimName, goToGoogle, googleWays, guestName, leagueTable, leaveLeague, moveHere, myName, playAsGuest, spelledKey } from './identity';
import { LEAGUE_POINTS, LeagueRow, LeagueTable, NAME_MINIMUM, NameRefusal } from './league';
import { NAME_LENGTH } from './protocol';

export const OFFLINE = 'Sunucuya bağlanılamadı. İnternetini kontrol edip yeniden dene.';
const REFUSALS: Record<NameRefusal, string> = {
  short: `En az ${NAME_MINIMUM} harf ya da rakam yaz.`,
  rude: 'Bu ad kullanılamaz. Başka bir ad seç.',
  taken: 'Bu ad başkasının. Başka bir ad dene.',
  busy: 'Bu bağlantıdan çok fazla ad alındı. Bir saat sonra yeniden dene.',
};

/** Whether the server can sign people in with Google; false until it has said so. */
function useGoogle() {
  const [ways, setWays] = useState({ google: false, linked: false });
  useEffect(() => {
    let here = true;
    googleWays().then((w) => here && setWays(w), () => {});
    return () => void (here = false);
  }, []);
  return ways;
}

const GoogleButton: React.FC<{ label: string }> = ({ label }) => (
  <button type="button" className="ol-google" onClick={() => void goToGoogle()}>
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
    {label}
  </button>
);

/** How somebody wants to play: with Google, with a username of their own, or as a guest. */
export const NameCard: React.FC<{ onNamed: () => void; /** Signed in with Google just now; only the name is missing. */ signedIn?: boolean }> = ({ onNamed, signedIn = false }) => {
  const { google } = useGoogle();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [moving, setMoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState('');
  const attempt = async (run: () => Promise<string>) => {
    setBusy(true);
    const wrong = await run().catch(() => OFFLINE);
    setBusy(false);
    setTrouble(wrong);
    if (!wrong) onNamed();
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (moving) void attempt(async () => ((await moveHere(code)) ? '' : 'Bu kodla kayıtlı kullanıcı adı yok. Kodu kontrol et.'));
    else void attempt(async () => {
      const why = await claimName(name);
      return why ? REFUSALS[why] : '';
    });
  };
  return (
    <form className="ol-card" onSubmit={submit}>
      {google && !moving && !signedIn && (
        <>
          <h2>Kayıtlı oyna</h2>
          <p>Odaların, derecelerin ve kariyerin saklanır, telefon değiştirince geri gelir.</p>
          <GoogleButton label="Google ile giriş yap" />
          <p className="ol-or">ya da</p>
        </>
      )}
      <h2>{moving ? 'Adını bu telefona taşı' : 'Kullanıcı adını seç'}</h2>
      <p>{moving ? 'Eski telefonunda lig tablosunun altında yazan kodu gir.' : signedIn ? 'Google hesabın bağlandı. Yarışlarda görünecek adını seç, sonra değişmez.' : 'Bir kez seçilir, sonra değişmez. Puanların, derecelerin ve odaların bu ada yazılır.'}</p>
      <label className="ol-field">
        <span>{moving ? 'Taşıma kodu' : 'Kullanıcı adı'}</span>
        {moving
          ? <input value={code} maxLength={19} placeholder="16 harf ve rakam" autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          : <input value={name} maxLength={NAME_LENGTH} placeholder="Örneğin Rüzgâr" autoComplete="off" spellCheck={false} enterKeyHint="done" onChange={(e) => setName(e.target.value.replace(/[^\p{L}\p{N} ]/gu, ''))} />}
      </label>
      {trouble ? <p className="ol-wrong" role="alert">{trouble}</p> : !moving && <p className="ol-note">Bütün oyuncular görür. Gerçek adını ve soyadını yazma. Adı alınca <a href={`${siteOrigin()}/kurallar.html`} target="_blank" rel="noreferrer">oyun kurallarını</a> kabul etmiş olursun.</p>}
      <button type="submit" className="ol-go clay-btn-amber clay-press" disabled={busy}>{busy ? 'Bekle' : moving ? 'Adımı getir' : 'Bu adı al'}</button>
      <button type="button" className="ol-link" onClick={() => { setMoving(!moving); setTrouble(''); }}>{moving ? 'Yeni kullanıcı adı al' : 'Başka telefonda adım var'}</button>
      {!guestName() && !signedIn && <button type="button" className="ol-guest clay-btn-cream clay-press" onClick={() => { playAsGuest(); onNamed(); }}>Misafir olarak oyna<small>Yarışırsın, ama derecen ve odaların saklanmaz</small></button>}
    </form>
  );
};

/** The rider's own standing, on the way into a race. */
export const StandingCard: React.FC<{ onOpen: (page: 'league' | 'records' | 'rider') => void }> = ({ onOpen }) => {
  const [me, setMe] = useState<LeagueRow | null>(null);
  useEffect(() => {
    let here = true;
    leagueTable(false).then((t) => here && setMe(t.me), () => {});
    return () => void (here = false);
  }, []);
  return (
    <section className="ol-me">
      <div>
        <b>{myName()}</b>
        <span>{!me ? 'Bu ayın ligi' : me.races === 0 ? 'Bu ay henüz lig yarışın yok' : `Bu ay ${me.place}. sıra, ${me.points} puan`}</span>
      </div>
      <nav>
        <button type="button" className="clay-btn-amber clay-press" onClick={() => onOpen('rider')}><BarChart3 size={18} /> Kariyerim</button>
        <button type="button" className="clay-btn-cream clay-press" onClick={() => onOpen('records')}><Timer size={18} /> Rekorlar</button>
        <button type="button" className="clay-btn-cream clay-press" onClick={() => onOpen('league')}><Trophy size={18} /> Lig</button>
      </nav>
    </section>
  );
};

export const LeagueScreen: React.FC<{ onRider: (name: string) => void }> = ({ onRider }) => {
  const [all, setAll] = useState(false);
  const [table, setTable] = useState<LeagueTable | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let here = true;
    setTable(null);
    setFailed(false);
    leagueTable(all).then((t) => here && setTable(t), () => here && setFailed(true));
    return () => void (here = false);
  }, [all, tries]);
  const me = table?.me;

  return (
    <main className="ol-main">
      <div className="ol-tabs" role="group" aria-label="Dönem">
        <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>Bu ay</button>
        <button type="button" aria-pressed={all} onClick={() => setAll(true)}>Tüm zamanlar</button>
      </div>
      <section className="ol-card">
        {failed ? (
          <>
            <p className="ol-wrong" role="alert">{OFFLINE}</p>
            <button type="button" className="ol-go clay-btn-amber clay-press" onClick={() => setTries(tries + 1)}>Yeniden dene</button>
          </>
        ) : !table ? <p role="status">Tablo geliyor.</p> : (
          <>
            {table.top.length === 0 && <p>Henüz puan alan yok. İlk lig yarışını sen koş.</p>}
            <ol className="ol-table">
              {table.top.map((r) => <Row key={r.name} row={r} mine={r.name === me?.name} onRider={onRider} />)}
              {me && me.place > 0 && !table.top.some((r) => r.name === me.name) && <Row row={me} mine onRider={onRider} />}
            </ol>
            {me?.place === 0 && table.top.length > 0 && <p className="ol-note">Bu tabloda henüz yarışın yok.</p>}
          </>
        )}
      </section>
      <section className="ol-card">
        <h2>Puanlar</h2>
        <ul className="ol-points">
          {LEAGUE_POINTS.map((p, i) => <li key={p}><span>{i + 1}.</span><b>{p}</b></li>)}
        </ul>
        <p>Yarışta kullanıcı adı olan en az iki oyuncu koşarsa puan verilir. Bilgisayarın atları da sıralamaya girer. Yarışı bırakan puan alamaz. Eşit puanda galibiyeti çok olan öne geçer.</p>
      </section>
    </main>
  );
};

/** The way back to the name on another phone, and the way out. */
export const AccountCard: React.FC<{ onLeft: () => void }> = ({ onLeft }) => {
  const { google, linked } = useGoogle();
  const [leaving, setLeaving] = useState<'no' | 'sure' | 'busy' | 'failed'>('no');
  const leave = () => {
    setLeaving('busy');
    leaveLeague().then(onLeft, () => setLeaving('failed'));
  };
  return (
    <section className="ol-card">
      <h2>Hesabın: {myName()}</h2>
        {google && (linked
        ? <p>Google hesabına bağlı. Yeni telefonda Google ile girince adın ve derecelerin geri gelir.</p>
        : <><p>Google hesabına bağlarsan yeni telefonda kod yazman gerekmez.</p><GoogleButton label="Google hesabına bağla" /></>)}
      <p>Telefon değiştirirsen ya da oyunu silersen adını, derecelerini ve odalarını bu kodla geri alırsın. Kodu kimseye verme.</p>
      <p className="ol-key">{spelledKey()}</p>
        {leaving === 'no' ? (
        <button type="button" className="ol-link" onClick={() => setLeaving('sure')}>Adımı ve bütün kayıtlarımı sil</button>
        ) : (
        <>
          <p className="ol-wrong" role="alert">{leaving === 'failed' ? OFFLINE : 'Adın, puanların, rekorların, kariyerin, arkadaşların ve mesajların silinir, geri alınamaz.'}</p>
          <div className="ol-sure">
            <button type="button" className="clay-btn-cream clay-press" onClick={() => setLeaving('no')}>Vazgeç</button>
            <button type="button" className="clay-btn-coral clay-press" disabled={leaving === 'busy'} onClick={leave}>Sil</button>
          </div>
        </>
        )}
    </section>
  );
};

const Row: React.FC<{ row: LeagueRow; mine: boolean; onRider: (name: string) => void }> = ({ row, mine, onRider }) => (
  <li className={mine ? 'me' : ''}>
    <em>{row.place}</em>
    <img src={portraitOf(row.horse)} alt="" />
    <span>
      <button type="button" onClick={() => onRider(row.name)}>{row.name}</button>
      <small>{horseName(row.horse)}, {row.races} yarış, {row.wins} galibiyet</small>
    </span>
    <i>{row.points}</i>
  </li>
);
