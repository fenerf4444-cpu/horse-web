import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { portraitOf } from '../components/horsePortraits';
import { HORSES } from '../data/roster';
import { claimName, leagueTable, leaveLeague, moveHere, myName, spelledKey } from './identity';
import { LEAGUE_POINTS, LeagueRow, LeagueTable, NAME_MINIMUM, NameRefusal } from './league';
import { NAME_LENGTH } from './protocol';

const OFFLINE = 'Sunucuya bağlanılamadı. İnternetini kontrol edip yeniden dene.';
const REFUSALS: Record<NameRefusal, string> = {
  short: `En az ${NAME_MINIMUM} harf ya da rakam yaz.`,
  rude: 'Bu ad kullanılamaz. Başka bir ad seç.',
  taken: 'Bu ad başkasının. Başka bir ad dene.',
  busy: 'Bu bağlantıdan çok fazla ad alındı. Bir saat sonra yeniden dene.',
};

/** Asks for the username, once. */
export const NameCard: React.FC<{ onNamed: () => void }> = ({ onNamed }) => {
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
      <h2>{moving ? 'Adını bu telefona taşı' : 'Kullanıcı adını seç'}</h2>
      <p>{moving ? 'Eski telefonunda lig tablosunun altında yazan kodu gir.' : 'Bir kez seçilir, sonra değişmez. Puanların bu ada yazılır.'}</p>
      <label className="ol-field">
        <span>{moving ? 'Taşıma kodu' : 'Kullanıcı adı'}</span>
        {moving
          ? <input value={code} maxLength={19} placeholder="16 harf ve rakam" autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          : <input value={name} maxLength={NAME_LENGTH} placeholder="Örneğin Rüzgâr" autoComplete="off" spellCheck={false} enterKeyHint="done" onChange={(e) => setName(e.target.value.replace(/[^\p{L}\p{N} ]/gu, ''))} />}
      </label>
      {trouble ? <p className="ol-wrong" role="alert">{trouble}</p> : !moving && <p className="ol-note">Bütün oyuncular görür. Gerçek adını ve soyadını yazma.</p>}
      <button type="submit" className="ol-go clay-btn-amber clay-press" disabled={busy}>{busy ? 'Bekle' : moving ? 'Adımı getir' : 'Bu adı al'}</button>
      <button type="button" className="ol-link" onClick={() => { setMoving(!moving); setTrouble(''); }}>{moving ? 'Yeni kullanıcı adı al' : 'Başka telefonda adım var'}</button>
    </form>
  );
};

/** The rider's own standing, on the way into a race. */
export const StandingCard: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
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
      <button type="button" className="clay-btn-amber clay-press" onClick={onOpen}><Trophy size={18} /> Lig</button>
    </section>
  );
};

export const LeagueScreen: React.FC<{ onLeft: () => void }> = ({ onLeft }) => {
  const [all, setAll] = useState(false);
  const [table, setTable] = useState<LeagueTable | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [leaving, setLeaving] = useState<'no' | 'sure' | 'busy' | 'failed'>('no');
  useEffect(() => {
    let here = true;
    setTable(null);
    setFailed(false);
    leagueTable(all).then((t) => here && setTable(t), () => here && setFailed(true));
    return () => void (here = false);
  }, [all, tries]);
  const me = table?.me;
  const leave = () => {
    setLeaving('busy');
    leaveLeague().then(onLeft, () => setLeaving('failed'));
  };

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
              {table.top.map((r) => <Row key={r.name} row={r} mine={r.name === me?.name} />)}
              {me && me.place > 0 && !table.top.some((r) => r.name === me.name) && <Row row={me} mine />}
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
      <section className="ol-card">
        <h2>Kullanıcı adın: {myName()}</h2>
        <p>Telefon değiştirirsen ya da oyunu silersen adını ve puanlarını bu kodla geri alırsın. Kodu kimseye verme.</p>
        <p className="ol-key">{spelledKey()}</p>
        {leaving === 'no' ? (
          <button type="button" className="ol-link" onClick={() => setLeaving('sure')}>Adımı ve puanlarımı sil</button>
        ) : (
          <>
            <p className="ol-wrong" role="alert">{leaving === 'failed' ? OFFLINE : 'Adın ve bütün puanların silinir, geri alınamaz.'}</p>
            <div className="ol-sure">
              <button type="button" className="clay-btn-cream clay-press" onClick={() => setLeaving('no')}>Vazgeç</button>
              <button type="button" className="clay-btn-coral clay-press" disabled={leaving === 'busy'} onClick={leave}>Sil</button>
            </div>
          </>
        )}
      </section>
    </main>
  );
};

const Row: React.FC<{ row: LeagueRow; mine: boolean }> = ({ row, mine }) => (
  <li className={mine ? 'me' : ''}>
    <em>{row.place}</em>
    <img src={portraitOf(row.horse)} alt="" />
    <span>
      <b>{row.name}</b>
      <small>{HORSES.find((h) => h.id === row.horse)?.name}, {row.races} yarış, {row.wins} galibiyet</small>
    </span>
    <i>{row.points}</i>
  </li>
);
