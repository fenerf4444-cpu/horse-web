import React, { useEffect, useRef, useState } from 'react';
import { Clapperboard, Download, Share2, X } from 'lucide-react';
import { CardContent, drawCard, Shape, SHAPES, Theme, THEMES } from '../engine/shareCard';
import { OnBack } from '../utils/backStack';
import { IS_APP, saveFile, shareFile } from '../utils/platform';
import './postRace.css';

interface ShareCardProps {
  card: CardContent;
  onClose: () => void;
  /** Set where the race can also be filmed. */
  onVideo?: () => void;
}

/** A picture to boast with: the rider picks shape and colours and sees exactly what will be shared. */
export const ShareCard: React.FC<ShareCardProps> = ({ card, onClose, onVideo }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shape, setShape] = useState<Shape>('story');
  const [theme, setTheme] = useState<Theme>('dusk');
  const [withPhoto, setWithPhoto] = useState(true);
  const [note, setNote] = useState('');
  const [ready, setReady] = useState(false);
  const { photo } = card;
  const shown = withPhoto ? card : { ...card, photo: null };
  const key = JSON.stringify(shown);

  useEffect(() => {
    let gone = false;
    setReady(false);
    // Drawn aside, so that a slow picture never lands on a newer choice
    const sheet = document.createElement('canvas');
    void drawCard(sheet, JSON.parse(key) as CardContent, shape, theme).then(() => {
      if (gone || !canvas.current) return;
      canvas.current.width = sheet.width;
      canvas.current.height = sheet.height;
      canvas.current.getContext('2d')!.drawImage(sheet, 0, 0);
      setReady(true);
    });
    return () => void (gone = true);
  }, [key, shape, theme]);

  const file = () => new Promise<Blob | null>((done) => canvas.current!.toBlob(done, 'image/jpeg', 0.92));
  const share = async () => {
    const blob = await file();
    if (!blob) return setNote('Kart hazırlanamadı. Tekrar dener misin?');
    if ((await shareFile(blob, `${card.file}.jpg`, 'horsefun', card.text)) === 'saved') setNote('Bu tarayıcı doğrudan paylaşamıyor, kart indirildi.');
  };
  const save = async () => {
    const blob = await file();
    if (blob) saveFile(blob, `${card.file}.jpg`);
    setNote(blob ? 'Kart indirildi.' : 'Kart hazırlanamadı. Tekrar dener misin?');
  };

  return (
    <div className="prz-film prz-share" role="dialog" aria-label="Paylaşım kartı">
      <OnBack run={onClose} />
      <header>
        <h2>Paylaşım kartın</h2>
        <button type="button" aria-label="Kapat" onClick={onClose}><X /></button>
      </header>
      <div className="prz-film-stage">
        <canvas ref={canvas} role="img" aria-label={`${card.ribbon}. ${card.who}, ${card.big}. ${card.place}`} style={{ aspectRatio: `${SHAPES[shape].width} / ${SHAPES[shape].height}` }} />
      </div>
      <footer>
        <div className="prz-looks">
          <div role="group" aria-label="Boyut">
            {(Object.keys(SHAPES) as Shape[]).map((s) => <button key={s} type="button" aria-pressed={s === shape} onClick={() => setShape(s)}>{SHAPES[s].label}</button>)}
          </div>
          <div role="group" aria-label="Renk">
            {(Object.keys(THEMES) as Theme[]).map((t) => (
              <button key={t} type="button" className="dot" aria-label={THEMES[t].label} aria-pressed={t === theme} style={{ background: `linear-gradient(135deg, ${THEMES[t].from}, ${THEMES[t].to})` }} onClick={() => setTheme(t)} />
            ))}
          </div>
          {photo && <button type="button" className="one" aria-pressed={withPhoto} onClick={() => setWithPhoto(!withPhoto)}>Fotoğraf</button>}
        </div>
        {note && <p role="status">{note}</p>}
        <button type="button" className="prz-big" disabled={!ready} onClick={() => void share()}><Share2 /> Kartı paylaş</button>
        {(onVideo || !IS_APP) && (
          <div className="prz-pair">
            {onVideo && <button type="button" className="prz-big white" onClick={onVideo}><Clapperboard /> Video çek</button>}
            {!IS_APP && <button type="button" className="prz-big white" disabled={!ready} onClick={() => void save()}><Download /> Kaydet</button>}
          </div>
        )}
      </footer>
    </div>
  );
};
