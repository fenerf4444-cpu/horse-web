import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, Mic, MicOff, RectangleHorizontal, RectangleVertical, Share2 } from 'lucide-react';
import { ClipCaption, ClipShape, clipFormat } from '../engine/FinishClip';
import { OnBack } from '../utils/backStack';
import { ReplayCut } from '../engine/ReplayPlayer';
import { IS_APP, saveFile, shareFile } from '../utils/platform';
import './postRace.css';

export interface FilmMaker {
  make: (canvas: HTMLCanvasElement, caption: ClipCaption, onProgress: (done: number) => void, cut?: ReplayCut, voice?: boolean, shape?: ClipShape, onPacking?: (done: number) => void) => Promise<Blob | null>;
  cancel: () => void;
}

interface ShareClipProps {
  film: FilmMaker;
  caption: ClipCaption;
  /** The stretch to film; the last 400 metres without it. */
  cut?: ReplayCut;
  onClose: () => void;
}

const SHAPES: { id: ClipShape; name: string; for: string }[] = [
  { id: 'wide', name: 'Yatay', for: 'Önerilen: YouTube, X, Facebook, WhatsApp.' },
  { id: 'tall', name: 'Dikey', for: 'Reels, TikTok, Hikâye ve Shorts için.' },
];
const SHAPE_KEY = 'horsetjk.filmShape';
function wantedShape(): ClipShape {
  try {
    return localStorage.getItem(SHAPE_KEY) === 'tall' ? 'tall' : 'wide';
  } catch {
    return 'wide';
  }
}

const VOICE_KEY = 'horsetjk.filmVoice';
function wantsVoice(): boolean {
  try {
    return localStorage.getItem(VOICE_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Films a stretch of the race, plays the result back and hands it to the phone's share sheet. */
export const ShareClip: React.FC<ShareClipProps> = ({ film, caption, cut, onClose }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(0);
  const [packing, setPacking] = useState(false);
  const [clip, setClip] = useState<Blob | null>(null);
  const [problem, setProblem] = useState<string | null>(clipFormat() ? null : 'Bu telefonun tarayıcısı video kaydedemiyor. Chrome’u güncellersen çalışır.');
  const [note, setNote] = useState<string | null>(null);
  const [voice, setVoice] = useState(wantsVoice);
  const [shape, setShape] = useState(wantedShape);
  const latest = useRef({ film, caption, cut, onClose });
  latest.current = { film, caption, cut, onClose };

  useEffect(() => {
    if (!canvas.current || !clipFormat()) return;
    let gone = false;
    setClip(null);
    setDone(0);
    setPacking(false);
    setNote(null);
    const { film, caption, cut } = latest.current;
    // One turn later, so that a mount that is undone at once never starts a film
    const begin = window.setTimeout(() => {
      film
        .make(canvas.current!, caption, (d) => !gone && setDone(Math.round(d * 100)), cut, voice, shape, (d) => {
          if (gone) return;
          setPacking(true);
          setDone(Math.round(d * 100));
        })
        .then((blob) => {
          if (gone) return;
          if (blob) setClip(blob);
          else setProblem('Video hazırlanamadı. Yarışın kaydı bulunamadı.');
        })
        .catch(() => !gone && setProblem('Video hazırlanamadı. Tekrar dener misin?'));
    });
    return () => {
      gone = true;
      window.clearTimeout(begin);
      film.cancel();
    };
  }, [voice, shape]);

  const url = useMemo(() => (clip ? URL.createObjectURL(clip) : null), [clip]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  /** With or without the race caller; the film is made again at once. */
  const turnVoice = () => {
    const on = !voice;
    try {
      localStorage.setItem(VOICE_KEY, on ? 'on' : 'off');
    } catch {
      // It is asked for again next time
    }
    setVoice(on);
  };

  const turnShape = (to: ClipShape) => {
    try {
      localStorage.setItem(SHAPE_KEY, to);
    } catch {
      // It is asked for again next time
    }
    setShape(to);
  };

  const fileName = `horsefun-${cut ? 'yaris' : 'son-400'}.${clip?.type.includes('mp4') ? 'mp4' : 'webm'}`;
  const share = async () => {
    if (!clip) return;
    const how = await shareFile(clip, fileName, 'horsefun', `${caption.raceName}${cut ? '' : ', son 400 metre'}. horsefun: https://playhorsefun.pages.dev`);
    if (how === 'saved') setNote('Bu tarayıcı doğrudan paylaşamıyor, video indirildi.');
  };

  const save = () => {
    if (!clip) return;
    saveFile(clip, fileName);
    setNote('Video telefonuna indirildi.');
  };

  return (
    <div className="prz-film prz-clip" role="dialog" aria-label="Yarış videosu">
      <OnBack run={onClose} />
      <header>
        <button type="button" aria-label="Geri" onClick={onClose}><ArrowLeft /></button>
        <h2>
          {problem ? 'Video olmadı' : clip ? 'Videon hazır' : packing ? 'Videon kaydediliyor' : 'Video çekiliyor'}
          <small>{cut ? 'Seçtiğin bölüm' : 'Son 400 metre'}, {caption.raceName}</small>
        </h2>
      </header>
      <div className={`prz-film-stage ${shape}`}>
        {problem ? <p>{problem}</p> : url ? <video src={url} controls autoPlay loop playsInline /> : null}
        {!problem && <canvas ref={canvas} hidden={!!url} key={`${voice}${shape}`} />}
      </div>
      <footer>
        {clip ? (
          <div className="prz-keep">
            {note && <p role="status">{note}</p>}
            {!IS_APP && <button type="button" className="prz-gold" onClick={save}><Download /> Kaydet</button>}
            <button type="button" className={IS_APP ? 'prz-gold' : ''} onClick={() => void share()}><Share2 /> {IS_APP ? 'Kaydet veya paylaş' : 'Paylaş'}</button>
          </div>
        ) : problem ? (
          <button type="button" className="prz-gold" onClick={onClose}>Geri dön</button>
        ) : (
          <div className="prz-doing">
            <b>%{done}</b>
            <span>{packing ? 'Birazdan kaydedebilirsin.' : 'Bitince kaydet düğmesi burada çıkar.'} Bu ekranı açık tut.</span>
            <div className="prz-bar" role="progressbar" aria-label="Video" aria-valuenow={done} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${done}%` }} /></div>
          </div>
        )}
        {!problem && (
          <div className="prz-options">
            <div role="radiogroup" aria-label="Videonun şekli">
              {SHAPES.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={shape === s.id} onClick={() => shape !== s.id && turnShape(s.id)}>
                  {s.id === 'wide' ? <RectangleHorizontal /> : <RectangleVertical />}{s.name}
                </button>
              ))}
            </div>
            <button type="button" role="switch" aria-checked={voice} onClick={turnVoice}>{voice ? <Mic /> : <MicOff />}Spiker</button>
            <p>{SHAPES.find((s) => s.id === shape)!.for} Değiştirirsen video baştan çekilir.</p>
          </div>
        )}
      </footer>
    </div>
  );
};
