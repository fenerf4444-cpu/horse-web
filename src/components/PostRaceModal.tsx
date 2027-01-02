import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity, Bookmark, BookmarkCheck, Check, ChevronRight, Clapperboard, Flag, Home, ListOrdered, Maximize2, Newspaper, Play, RotateCcw, Share2,
  Sparkles, Trophy, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { analyzeRacePerformance } from '../engine/AnalysisEngine';
import { playUiSound } from '../engine/AudioEngine';
import { ACHIEVEMENTS, HIPPODROMES } from '../data/roster';
import { CardContent, clock, SITE } from '../engine/shareCard';
import { clipCaption, podiumNotes, SURFACE_NAMES } from '../engine/raceNewspaper';
import { PhotoFinishEntry, RaceResultSummary } from '../types/game';
import { OnBack } from '../utils/backStack';
import { shareFile } from '../utils/platform';
import { formatRaceTime, formatTurfMargin } from '../utils/timeFormat';
import { NewspaperTab } from './NewspaperTab';
import { RidingSkillsCard } from './RidingSkillsCard';
import { FilmMaker, ShareClip } from './ShareClip';
import { posterShot } from '../engine/posterShot';
import { ShareCard } from './ShareCard';
import './postRace.css';

interface PostRaceModalProps {
  summary: RaceResultSummary;
  photoEntry: PhotoFinishEntry;
  hasNextStage: boolean;
  replaySaved?: boolean;
  /** Makes the video of the last 400 metres. */
  film: FilmMaker;
  onSaveReplay10s?: () => Promise<boolean> | boolean;
  onNextStage: () => void;
  onRetry: () => void;
  onWatchReplay: (scope?: 'finish' | 'full' | 'last500') => void;
  onUpgradeHorse: () => void;
  onMainMenu: () => void;
  onBackToTjkProgram?: () => void;
  /** Set after a career race: the story goes on from here. */
  onBackToStory?: () => void;
  canRetry?: boolean;
  /** Set when a video can be watched to earn the race's tokens a second time. */
  onDoublePrize?: (tokens: number) => Promise<boolean>;
}

const TABS = [
  { id: 'result', label: 'Sonuç', icon: Flag },
  { id: 'paper', label: 'Gazete', icon: Newspaper },
  { id: 'standings', label: 'Sıralama', icon: ListOrdered },
  { id: 'analysis', label: 'Analiz', icon: Activity },
] as const;
type TabId = (typeof TABS)[number]['id'];


const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'yaris';

/** One reading over the race as a line, with its scale written next to it. */
const Trace: React.FC<{ title: string; now: string; top: string; bottom: string; colour: string; values: number[]; min: number; max: number }> = ({
  title, now, top, bottom, colour, values, min, max,
}) => {
  const points = values
    .map((v, i) => `${((i / Math.max(1, values.length - 1)) * 300).toFixed(1)},${(57 - ((Math.max(min, Math.min(max, v)) - min) / (max - min || 1)) * 54).toFixed(1)}`)
    .join(' ');
  return (
    <figure className="prz-trace">
      <figcaption><b>{title}</b><span>{now}</span></figcaption>
      <div>
        <svg viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" x2="300" y1="3" y2="3" /><line x1="0" x2="300" y1="57" y2="57" />
          <polyline points={points} stroke={colour} />
        </svg>
        <span>{top}</span><span>{bottom}</span>
      </div>
    </figure>
  );
};

const Fact: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div><dt>{label}</dt><dd>{value}</dd></div>
);

export const PostRaceModal: React.FC<PostRaceModalProps> = ({
  summary, photoEntry, hasNextStage, replaySaved = false, film, onSaveReplay10s, onNextStage, onRetry, onWatchReplay, onUpgradeHorse, onMainMenu,
  onBackToTjkProgram, onBackToStory, canRetry = true, onDoublePrize,
}) => {
  const [tab, setTab] = useState<TabId>('result');
  const [official, setOfficial] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [doubled, setDoubled] = useState(false);
  const [filming, setFilming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [boasting, setBoasting] = useState(false);
  const covered = photoOpen || filming || boasting;

  const open = (next: TabId) => {
    if (next !== tab) playUiSound('tab', 0.4, false);
    setTab(next);
  };

  useEffect(() => {
    if (covered) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const at = TABS.findIndex((t) => t.id === tab);
      const step = e.code === 'KeyQ' || e.code === 'ArrowLeft' ? -1 : e.code === 'KeyE' || e.code === 'ArrowRight' ? 1 : 0;
      const next = step ? TABS[(at + step + TABS.length) % TABS.length] : TABS[Number(/^Digit(\d)$/.exec(e.code)?.[1] ?? 0) - 1];
      if (!next) return;
      e.preventDefault();
      playUiSound('tab', 0.4, false);
      setTab(next.id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab, covered]);

  const notes = useMemo(() => podiumNotes(summary, photoEntry), [summary, photoEntry]);
  const report = useMemo(() => analyzeRacePerformance(summary), [summary]);
  const caption = useMemo(() => clipCaption(summary, photoEntry), [summary, photoEntry]);

  const winner = summary.standings[0];
  const margin = formatTurfMargin(summary.photoFinishMarginSec);
  const drive = summary.drivingReport;
  const officialRows = summary.tjkMeta?.officialResults ?? [];
  const forecast = new Map(summary.standings.map((s) => [s.saddleNumber ?? s.gateNumber, s.algoRank]));
  const rank = summary.playerRank;
  const won = rank === 1;

  const share = async (dataUrl: string, name: string, text: string) => {
    const blob = await (await fetch(dataUrl)).blob();
    await shareFile(blob, name, summary.raceName, text);
  };
  const sharePhoto = () =>
    photoEntry.snapshotDataUrl && void share(photoEntry.snapshotDataUrl, `fotofinis-${slug(summary.raceName)}.jpg`, `${winner?.horseName ?? photoEntry.winnerName}, ${margin}`);

  const card = useMemo((): CardContent => {
    const me = summary.standings.find((s) => s.isPlayer) ?? summary.standings[0];
    const hippodrome = HIPPODROMES.find((h) => h.name === summary.hippodromeName);
    const ribbon = won ? 'Birinci' : summary.isNewRecord ? 'Yeni derecem' : rank <= 3 ? `${rank}. oldum` : 'Derecem';
    return {
      who: me.horseName, under: `Jokeyi: ${me.jockeyName}`, ribbon, big: clock(summary.totalTimeSec),
      place: `${summary.raceName}, ${summary.hippodromeName}, ${SURFACE_NAMES[summary.surface]}`,
      facts: [['Sıralama', `${rank}. / ${summary.standings.length}`], ['Mesafe', `${summary.distanceMeters} m`], ['En yüksek hız', `${Math.round(summary.maxSpeedKmh)} km/sa`]],
      course: hippodrome && { hippodrome: hippodrome.id, surface: summary.surface }, photo: photoEntry.snapshotDataUrl, hero: posterShot.get(), dare: 'Geçebilir misin?',
      text: `${summary.raceName}, ${summary.distanceMeters} m: ${clock(summary.totalTimeSec)}. Geçebilir misin? https://${SITE}`, file: `horsefun-${slug(summary.raceName)}`,
    };
  }, [summary, photoEntry, rank, won]);

  const main = onBackToStory
    ? { label: 'Hikâyeye dön', run: onBackToStory }
    : hasNextStage
      ? { label: 'Sonraki yarış', run: onNextStage }
      : onBackToTjkProgram
        ? { label: 'Programa dön', run: onBackToTjkProgram }
        : canRetry
          ? { label: 'Tekrar yarış', run: onRetry }
          : { label: 'Ana menü', run: onMainMenu };

  return (
    <div className={`prz ${rank <= 3 ? `p${rank}` : ''}`} role="dialog" aria-label="Yarış sonucu">
      <div className="prz-rail">
        <header className="prz-head">
          <div className="prz-rank"><b>{rank}.</b></div>
          <div>
            <h1>{won ? 'Kazandın!' : rank <= 3 ? 'Kürsüdesin!' : `${rank}. sırada bitirdin`}</h1>
            <p>{summary.raceName}</p>
            <p className="dim">{summary.hippodromeName}, {summary.distanceMeters} m {SURFACE_NAMES[summary.surface]}</p>
          </div>
        </header>
        <nav className="prz-tabs" aria-label="Sonuç bölümleri">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => open(id)}><Icon />{label}</button>
          ))}
        </nav>
      </div>

      <main key={tab} className="prz-body">
        {tab === 'result' && (
          <div className="prz-cols">
            <div>
              {photoEntry.snapshotDataUrl && (
                <button type="button" className="prz-photo" onClick={() => setPhotoOpen(true)} aria-label="Finiş fotoğrafını büyüt">
                  <img src={photoEntry.snapshotDataUrl} alt={`${winner?.horseName} finiş çizgisinde`} />
                  <span><b>Finiş fotoğrafı</b>{margin === 'Birinci' ? 'Çizgide baş başa' : `Birinciyle ikinci arası ${margin.toLocaleLowerCase('tr')}`}</span>
                  <Maximize2 />
                </button>
              )}
              <button type="button" className="prz-big video" onClick={() => setFilming(true)}>
                <Clapperboard /> <span>Son 400 metreyi paylaş<small>Logolu video, Instagram, Facebook, X</small></span>
              </button>
              <button type="button" className="prz-big sky" onClick={() => setBoasting(true)}><Share2 /> Derece posterini paylaş</button>
              <button type="button" className="prz-big white" onClick={() => onWatchReplay('last500')}><RotateCcw /> Son 500 metreyi tekrar izle</button>
              <div className="prz-pair">
                <button type="button" className="prz-big white" onClick={() => onWatchReplay('finish')}><Play /> Son virajdan</button>
                {onSaveReplay10s && (
                  <button
                    type="button"
                    className="prz-big white"
                    disabled={replaySaved || saving}
                    onClick={async () => {
                      setSaving(true);
                      try {
                        await onSaveReplay10s();
                      } finally {
                        setSaving(false);
                      }
                    }}
                  >
                    {replaySaved ? <BookmarkCheck /> : <Bookmark />} {replaySaved ? 'Saklandı' : saving ? 'Saklanıyor' : 'Tekrarı sakla'}
                  </button>
                )}
              </div>
            </div>
            <div>
              {!!summary.whyBeaten?.length && (
                <section className="prz-card prz-why">
                  <h2>Neden geçildin?</h2>
                  {summary.whyBeaten.map((w) => <p key={w}>{w}</p>)}
                </section>
              )}
              <section className="prz-card">
                <h2>İlk üç</h2>
                <ol className="prz-podium">
                  {notes.map((n) => (
                    <li key={n.place} className={n.isPlayer ? 'me' : ''}>
                      <em>{n.place}</em><i style={{ background: n.silk }} />
                      <div>
                        <p><strong>{n.horse}</strong><b>{n.mark}</b></p>
                        <p className="dim">{n.jockey}{n.isPlayer ? ', yani sen' : ''}</p>
                        <p>{n.text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
              {(summary.trophyWon || summary.trainingEarned || summary.dare || summary.isNewRecord || Boolean(summary.tokensEarned) || summary.unlockedAchievements.length > 0) && (
                <section className="prz-card prz-prizes">
                  <h2>Kazandıkların</h2>
                  {summary.trophyWon && <p><Trophy /> {summary.trophyWon}</p>}
                  {summary.isNewRecord && <p><Sparkles /> Yeni kişisel rekor</p>}
                  {Boolean(summary.trainingEarned) && <p><Sparkles /> Atın {summary.trainingEarned} GP kazandı, ahırda güçlendirebilirsin</p>}
                  {Boolean(summary.tokensEarned) && <p><Sparkles /> {(summary.tokensEarned ?? 0) * (doubled ? 2 : 1)} jeton{doubled && ', ikiye katlandı'}</p>}
                  {Boolean(summary.tokensEarned) && !doubled && onDoublePrize && (
                    <button type="button" className="prz-big sky" onClick={() => void onDoublePrize(summary.tokensEarned ?? 0).then((paid) => paid && setDoubled(true))}>
                      <Clapperboard /> Reklam izle, +{summary.tokensEarned} jeton
                    </button>
                  )}
                  {summary.unlockedAchievements.map((a) => <p key={a}><Check /> {ACHIEVEMENTS.find((x) => x.id === a)?.title ?? a}</p>)}
                  {summary.dare && <p className={summary.dare.won ? '' : 'off'}>{summary.dare.won ? <Check /> : <X />} {summary.dare.won ? 'Meydan okumayı kazandın' : 'Meydan okuma bu sefer olmadı'}: {summary.dare.text}</p>}
                </section>
              )}
              <dl className="prz-facts">
                <Fact label="Derecen" value={formatRaceTime(summary.totalTimeSec)} />
                <Fact label="Birinciye fark" value={won ? 'Yok' : formatTurfMargin(summary.gapToWinnerSec)} />
                <Fact label="En yüksek hız" value={`${Math.round(summary.maxSpeedKmh)} km/sa`} />
                <Fact label="Son 400 metrede" value={summary.passedInLast400 ? `${summary.passedInLast400} at geçtin` : 'Yerini korudun'} />
              </dl>
            </div>
          </div>
        )}

        {tab === 'paper' && <NewspaperTab summary={summary} photoEntry={photoEntry} onShare={(url, name) => void share(url, name, `horsefun Gazetesi: ${winner?.horseName ?? ''}`)} />}

        {tab === 'standings' && (
          <>
            {officialRows.length > 0 && (
              <div className="prz-switch" role="group" aria-label="Hangi sonuç">
                <button type="button" aria-pressed={!official} onClick={() => setOfficial(false)}>Senin yarışın</button>
                <button type="button" aria-pressed={official} onClick={() => setOfficial(true)}>Resmî sonuç</button>
              </div>
            )}
            <ol className="prz-list">
              {official && officialRows.length > 0
                ? officialRows.map((r) => (
                    <li key={`${r.rank}-${r.horseNo}`} className={summary.tjkMeta?.mountNo === r.horseNo ? 'me' : ''}>
                      <em>{r.rank}</em><i style={{ background: '#334155' }}>{r.horseNo}</i>
                      <div><strong>{r.horseName}</strong><span>{r.jockeyName}</span></div>
                      <div><b>{r.timeStr || r.marginStr || '-'}</b><span>{forecast.get(r.horseNo) ? `Tahmin ${forecast.get(r.horseNo)}.` : r.marginStr}</span></div>
                    </li>
                  ))
                : summary.standings.map((s) => (
                    <li key={s.id} className={s.isPlayer ? 'me' : ''}>
                      <em>{s.rank}</em><i style={{ background: s.silkColor }}>{s.saddleNumber ?? s.gateNumber ?? s.rank}</i>
                      <div><strong>{s.horseName}</strong><span>{s.jockeyName}</span></div>
                      <div><b>{s.rank === 1 ? formatRaceTime(s.finishTimeSec) : formatTurfMargin(s.gapSec)}</b><span>{s.algoRank ? `Tahmin ${s.algoRank}.` : s.rank === 1 ? '' : `+${s.gapSec.toFixed(2)} sn`}</span></div>
                    </li>
                  ))}
            </ol>
          </>
        )}

        {tab === 'analysis' && (
          <div className="prz-cols">
            <div>
              <section className="prz-card">
                <div className="prz-grade"><b>{report.tacticalGrade}</b><h2>{report.headline}</h2></div>
                <p>{report.spikerDialogue}</p>
                <p><strong>Antrenör:</strong> {summary.coachFeedback}</p>
              </section>
              <section className="prz-card">
                <h2>Yarış boyunca</h2>
                <Trace title="Hız" now={`Ortalama ${Math.round(summary.avgSpeedKmh)} km/sa`} top="70" bottom="0" colour="#c2570c" min={0} max={70} values={summary.telemetry.map((p) => p.speedKmh)} />
                <Trace title="Nefes" now={`Kalan %${Math.round(summary.remainingStamina)}`} top="%100" bottom="%0" colour="#0f8a5f" min={0} max={100} values={summary.telemetry.map((p) => p.stamina)} />
                <Trace title="Sıran" now={`Bitiş ${rank}.`} top="1." bottom={`${summary.standings.length}.`} colour="#1667c7" min={-summary.standings.length} max={-1} values={summary.telemetry.map((p) => -p.rank)} />
              </section>
            </div>
            <div>
              <section className="prz-card">
                <h2>Sürüşün</h2>
                <dl className="prz-facts in">
                  <Fact label="Doğru tempo" value={`%${drive?.idealTempoRate ?? summary.perfectRhythmRate}`} />
                  <Fact label="Atla uyum" value={`%${summary.avgHarmony}`} />
                  <Fact label="Kamçı verimi" value={drive ? `%${drive.whipEfficiency}` : `${summary.sprintsUsed} kez`} />
                  {drive && <Fact label="Sol ve sağ kamçı" value={`${drive.whipLeftCount} ve ${drive.whipRightCount}`} />}
                  {drive && <Fact label="Kulvar değişimi" value={drive.laneChanges} />}
                  {drive && <Fact label="Sıkışık kaldığın süre" value={`${drive.boxedSec.toFixed(1)} sn`} />}
                  <Fact label="Omuz teması" value={summary.contactCount} />
                </dl>
              </section>
              {drive?.skills && <RidingSkillsCard skills={drive.skills} />}
              {drive && (
                <section className="prz-card">
                  <h2>Jokey puanın</h2>
                  <p className="prz-rating"><b>{drive.ratingAfter}</b> / 1000 <span className={drive.ratingDelta < 0 ? 'down' : ''}>{drive.ratingDelta >= 0 ? '+' : ''}{drive.ratingDelta}</span></p>
                  <div className="prz-bar"><i style={{ width: `${drive.ratingAfter / 10}%` }} /></div>
                  <p>{drive.leagueTitle}</p>
                </section>
              )}
              <button type="button" className="prz-big sky" onClick={onUpgradeHorse}><Sparkles /> Atını geliştir</button>
            </div>
          </div>
        )}
      </main>

      <footer className="prz-foot">
        <button type="button" className="prz-big" onClick={main.run}>{main.label} <ChevronRight /></button>
        {canRetry && main.run !== onRetry && <button type="button" className="prz-small" onClick={onRetry}><RotateCcw />Tekrar</button>}
        {main.run !== onMainMenu && <button type="button" className="prz-small" onClick={onMainMenu}><Home />Menü</button>}
      </footer>

      {photoOpen && photoEntry.snapshotDataUrl && (
        <div className="prz-film" role="dialog" aria-label="Finiş fotoğrafı">
          <OnBack run={() => setPhotoOpen(false)} />
          <header>
            <h2>{winner?.horseName}, {margin.toLocaleLowerCase('tr')}</h2>
            <button type="button" aria-label="Kapat" onClick={() => setPhotoOpen(false)}><X /></button>
          </header>
          <div className={`prz-film-stage pan ${zoomed ? 'zoomed' : ''}`}><img src={photoEntry.snapshotDataUrl} alt="Finiş fotoğrafı" /></div>
          <footer className="row">
            <button type="button" className="prz-big white" onClick={() => setZoomed(!zoomed)}>{zoomed ? <ZoomOut /> : <ZoomIn />} {zoomed ? 'Sığdır' : 'Yakınlaştır'}</button>
            <button type="button" className="prz-big" onClick={sharePhoto}><Share2 /> Paylaş</button>
          </footer>
        </div>
      )}
      {boasting && <ShareCard card={card} onVideo={() => { setBoasting(false); setFilming(true); }} onClose={() => setBoasting(false)} />}
      {filming && <ShareClip film={film} caption={caption} onClose={() => setFilming(false)} />}
    </div>
  );
};
