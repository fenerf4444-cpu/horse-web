import React, { useState } from 'react';
import { Share } from '@capacitor/share';
import { ArrowLeft, Share2 } from 'lucide-react';
import { HIPPODROMES } from '../data/roster';
import { dailyRace, dailyRecord, dayLabel, dayNumber, myGhost } from '../engine/dailyRace';
import { Ghost, packGhost } from '../engine/ghost';
import { online } from '../online/RoomClient';
import { count } from '../utils/metrics';
import { IS_APP } from '../utils/platform';
import { formatRaceTime } from '../utils/timeFormat';

const SITE = 'https://playhorsefun.pages.dev';

interface Props {
  /** A friend's run, when the game was opened from their link. */
  ghost: Ghost | null;
  onRace: (day: number, ghost: Ghost | null) => void;
  onBack: () => void;
}

/** The race of the day: what it is, today's ride and result, and the way to send it to a friend. */
export function DailyScreen({ ghost, onRace, onBack }: Props) {
  const today = dayNumber();
  const day = ghost?.day ?? today;
  const { course, field, mine } = dailyRace(day);
  const horse = field[mine];
  const hippo = HIPPODROMES.find((h) => h.id === course.hippodrome) ?? HIPPODROMES[0];
  const record = dailyRecord();
  const ridden = record?.day === day ? record : null;
  const counts = day === today && !ridden;
  const [note, setNote] = useState('');

  const share = async () => {
    const mineRun = ridden && myGhost(ridden, online.nickname);
    if (!mineRun?.trail.length) return;
    const url = `${SITE}/#g=${packGhost(mineRun)}`;
    const text = `Günün Koşusu (${dayLabel(day)}): ${mineRun.place}. oldum, ${formatRaceTime(mineRun.timeSec)}. Hayaletimi geçebilir misin?`;
    count('daily_share');
    try {
      if (IS_APP) {
        await Share.share({ title: 'horsefun', text, url });
      } else if (navigator.share) await navigator.share({ title: 'horsefun', text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setNote('Bağlantı kopyalandı.');
      }
    } catch (e) {
      // Closing the share sheet needs no message
      if (!IS_APP && (e as Error).name !== 'AbortError') setNote('Paylaşılamadı.');
    }
  };

  return (
    <div className="relative w-full min-h-full flex items-center justify-center p-4 bg-[#2f5ea6]">
      <div className="anim-modal-enter w-full max-w-sm clay-card p-5 flex flex-col gap-3 text-center">
        <button type="button" onClick={onBack} className="self-start min-h-[44px] px-3 clay-btn-cream clay-press text-sm font-extrabold flex items-center gap-1.5">
          <ArrowLeft className="w-4 h-4" /> Geri
        </button>
        <div>
          <h1 className="font-display-turf text-4xl font-black italic text-slate-900">Günün Koşusu</h1>
          <p className="text-sm font-bold text-sky-800">{dayLabel(day)} · {course.name}</p>
          <p className="text-xs font-semibold text-slate-600">{hippo.city} · {course.distance} m · Atın: {horse.name}</p>
        </div>

        {ghost && (
          <p className="clay-inset p-3 text-sm font-bold text-slate-800">
            {ghost.name || 'Arkadaşın'} bu koşuda {ghost.place}. oldu: {formatRaceTime(ghost.timeSec)}
          </p>
        )}
        {ridden?.result ? (
          <p className="text-base font-extrabold text-slate-900">
            Sen: {ridden.result.place}. · {formatRaceTime(ridden.result.timeSec)} · {ridden.streak} gün üst üste
          </p>
        ) : ridden ? (
          <p className="text-sm font-semibold text-slate-600">Bugünkü koşunu yarıda bıraktın. Yarın yenisi var.</p>
        ) : (
          day === today && <p className="text-sm font-semibold text-slate-600">Herkese aynı at, aynı pist. Tek hakkın var.</p>
        )}

        {(counts || ghost) && (
          <button type="button" onClick={() => onRace(day, ghost)} className="min-h-[54px] clay-cushion-amber font-display-turf text-2xl font-black tracking-wide">
            {ghost ? 'HAYALETE KARŞI KOŞ' : 'KOŞ'}
          </button>
        )}
        {ghost && !counts && <p className="text-xs font-semibold text-slate-500">Bu koşu deneme sayılır, sonucun kaydedilmez.</p>}
        {ridden?.result && (
          <button type="button" onClick={share} className="min-h-[50px] clay-btn-emerald clay-press font-extrabold text-sm flex items-center justify-center gap-2">
            <Share2 className="w-4 h-4" /> Hayaletini arkadaşına gönder
          </button>
        )}
        {note && <p className="text-xs font-bold text-emerald-700" role="status">{note}</p>}
      </div>
    </div>
  );
}
