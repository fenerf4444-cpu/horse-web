import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Ban, BarChart3, Flag, SendHorizontal, UserPlus } from 'lucide-react';
import { siteOrigin } from './courses';
import type { HallView } from './HallClient';
import { hall } from './HallClient';
import { myName } from './identity';
import { CHAT_LENGTH, Line, LineRefusal } from './protocol';

const REFUSALS: Record<LineRefusal, string> = {
  empty: '',
  rude: 'Mesaj gitmedi. Küfür ve hakaret yazılamaz.',
  link: 'Mesaj gitmedi. Bağlantı, e-posta ve telefon numarası yazılamaz.',
  fast: 'Çok hızlı yazıyorsun ya da aynı şeyi tekrarladın. Biraz bekle.',
  silenced: 'Şikâyetler yüzünden bir gün boyunca yazamazsın.',
  guest: 'Yazmak için kullanıcı adı al. Misafirler yalnızca okur.',
};
const AGREED = 'horsetjk_chat_rules';
export const rulesLink = () => `${siteOrigin()}/kurallar.html`;

const time = (at: number) => {
  const d = new Date(at);
  const hour = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? hour : `${d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} ${hour}`;
};

interface ChatBoxProps {
  lines: Line[];
  social: HallView['social'];
  /** The latest refusal of the server; a new `n` is a new one. */
  unsaid: { why: LineRefusal; n: number } | null;
  /** One tap instead of typing. */
  quick: string[];
  empty: string;
  onSay: (text: string) => void;
  onReport: (id: number) => void;
  onRider?: (name: string) => void;
  onNeedName?: () => void;
}

/** The chat of a room or of everybody. Tapping somebody's line offers what can be done about it or its author. */
export const ChatBox: React.FC<ChatBoxProps> = ({ lines, social, unsaid, quick, empty, onSay, onReport, onRider, onNeedName }) => {
  const [text, setText] = useState('');
  const [asked, setAsked] = useState<number | null>(null);
  const [sent, setSent] = useState<{ text: string; n: number } | null>(null);
  const [reported, setReported] = useState<number[]>([]);
  const [agreed, setAgreed] = useState(() => {
    try {
      return localStorage.getItem(AGREED) !== null;
    } catch {
      return false;
    }
  });
  const list = useRef<HTMLOListElement>(null);
  const atEnd = useRef(true);
  const shown = lines.filter((l) => !social.blocked.includes(l.name));
  const last = shown[shown.length - 1]?.id;
  useLayoutEffect(() => {
    if (atEnd.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [last, agreed]);
  // The keyboard makes the list shorter; the end of the talk stays in view
  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const watch = new ResizeObserver(() => atEnd.current && (box.scrollTop = box.scrollHeight));
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  const why = unsaid && sent && unsaid.n > sent.n ? unsaid.why : null;
  // What was turned away can be put right
  useEffect(() => {
    if (why && sent) setText((now) => now || sent.text);
  }, [why, sent]);

  const say = (what: string) => {
    if (!what.trim()) return;
    atEnd.current = true;
    setSent({ text: quick.includes(what) ? '' : what, n: unsaid?.n ?? 0 });
    onSay(what);
    setText('');
  };
  const agree = () => {
    try {
      localStorage.setItem(AGREED, String(Date.now()));
    } catch {
      // Asked again next time.
    }
    setAgreed(true);
  };

  return (
    <section className="ol-chat">
      <ol ref={list} className="ol-lines" aria-live="polite" onScroll={(e) => { const b = e.currentTarget; atEnd.current = b.scrollHeight - b.scrollTop - b.clientHeight < 60; }}>
        {shown.length === 0 && <li className="note"><p>{empty}</p></li>}
        {shown.map((l, i) => {
          if (!l.name) return <li key={l.id} className="note"><p>{l.text}</p></li>;
          const mine = l.name === myName();
          const before = shown[i - 1];
          const goesOn = before?.name === l.name && l.at - before.at < 180_000;
          const friend = social.friends.some((f) => f.name === l.name);
          return (
            <li key={l.id} className={`${mine ? 'mine' : ''} ${goesOn ? 'on' : ''}`}>
              {!goesOn && <small><b>{mine ? 'Sen' : l.name}</b> {time(l.at)}</small>}
              {mine ? <p>{l.text}</p> : <button type="button" aria-expanded={asked === l.id} onClick={() => setAsked(asked === l.id ? null : l.id)}>{l.text}</button>}
              {asked === l.id && (
                <div className="ol-acts">
                  {onRider && <button type="button" onClick={() => onRider(l.name)}><BarChart3 size={17} /> Kariyeri</button>}
                  {myName() && !friend && !social.asked.includes(l.name) && <button type="button" onClick={() => { hall.ask({ t: 'befriend', name: l.name }); setAsked(null); }}><UserPlus size={17} /> Arkadaş ekle</button>}
                  <button type="button" disabled={reported.includes(l.id)} onClick={() => { onReport(l.id); setReported([...reported, l.id]); }}><Flag size={17} /> {reported.includes(l.id) ? 'Bildirildi' : 'Mesajı bildir'}</button>
                  <button type="button" onClick={() => { hall.ask({ t: 'block', name: l.name, on: true }); setAsked(null); }}><Ban size={17} /> Engelle</button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!myName() ? (
        <div className="ol-say"><p>Yazmak için kullanıcı adı gerekir.</p>{onNeedName && <button type="button" className="ol-agree clay-btn-amber clay-press" onClick={onNeedName}>Ad al</button>}</div>
      ) : !agreed ? (
        <div className="ol-say">
          <p>Küfür, hakaret, kişisel bilgi ve reklam yasak. Kötü mesajı ona dokunup bildirebilir, yazanı engelleyebilirsin. <a href={rulesLink()} target="_blank" rel="noreferrer">Bütün kurallar</a></p>
          <button type="button" className="ol-agree clay-btn-emerald clay-press" onClick={agree}>Kabul ediyorum</button>
        </div>
      ) : (
        <div className="ol-write">
          {why && REFUSALS[why] && <p role="alert">{REFUSALS[why]}</p>}
          <div className="ol-quick">{quick.map((q) => <button key={q} type="button" onClick={() => say(q)}>{q}</button>)}</div>
          <form onSubmit={(e) => { e.preventDefault(); say(text); }}>
            <input value={text} maxLength={CHAT_LENGTH} aria-label="Mesaj" placeholder="Mesaj yaz" enterKeyHint="send" autoComplete="off" onChange={(e) => setText(e.target.value)} />
            <button type="submit" className="clay-btn-amber clay-press" aria-label="Gönder" disabled={!text.trim()}><SendHorizontal size={22} /></button>
          </form>
        </div>
      )}
    </section>
  );
};
