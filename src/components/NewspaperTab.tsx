import React, { useEffect, useMemo, useState } from 'react';
import { Share2 } from 'lucide-react';
import { printFrontPage, writeFrontPage } from '../engine/raceNewspaper';
import { PhotoFinishEntry, RaceResultSummary } from '../types/game';

interface NewspaperTabProps {
  summary: RaceResultSummary;
  photoEntry: PhotoFinishEntry;
  onShare: (url: string, name: string) => void;
}

/** Front page of the joke paper, printed as a single picture. */
export const NewspaperTab: React.FC<NewspaperTabProps> = ({ summary, photoEntry, onShare }) => {
  const page = useMemo(() => writeFrontPage(summary, photoEntry), [summary, photoEntry]);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    void printFrontPage(page, summary, photoEntry).then((u) => !gone && setUrl(u));
    return () => {
      gone = true;
    };
  }, [page, summary, photoEntry]);
  const text = [page.headline, page.deck, page.story, ...page.podium.map((p) => `${p.place}. ${p.horse}: ${p.text}`), ...page.quotes.map((q) => `${q.who}: ${q.text}`), page.smallAd].join(' ');
  return (
    <div className="prz-paper">
      {url ? <img src={url} alt={text} /> : <p>Gazete baskıda</p>}
      <button type="button" className="prz-big sky" disabled={!url} onClick={() => url && onShare(url, 'horsefun-gazetesi.jpg')}>
        <Share2 /> Gazeteyi paylaş
      </button>
    </div>
  );
};
