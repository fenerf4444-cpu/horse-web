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
  const text = [page.headline, page.deck, page.story, ...page.quotes.map((q) => `${q.who}: ${q.text}`), page.smallAd].join(' ');
  return (
    <div className="h-full flex flex-col landscape:flex-row items-center landscape:items-start justify-center gap-2 sm:gap-5">
      <div className="min-h-0 flex-1 landscape:flex-none landscape:h-full w-full landscape:w-auto flex items-start justify-center overflow-y-auto">
        {url ? (
          <img src={url} alt={text} className="w-full max-w-[560px] landscape:w-[min(600px,62vw)] landscape:max-w-none rounded-sm shadow-lg" />
        ) : (
          <p className="text-sm font-bold text-slate-600">Gazete baskıda</p>
        )}
      </div>
      <button
        type="button"
        disabled={!url}
        onClick={() => url && onShare(url, 'horsetjk-gazetesi.jpg')}
        className="shrink-0 min-h-[46px] px-5 clay-btn-amber clay-press font-extrabold text-sm flex items-center gap-2 whitespace-nowrap"
      >
        <Share2 className="w-4 h-4" /> Gazeteyi paylaş
      </button>
    </div>
  );
};
