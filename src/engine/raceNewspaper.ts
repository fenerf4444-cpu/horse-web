import { PhotoFinishEntry, RaceResultSummary } from '../types/game';
import { formatRaceTime, formatTurfMargin } from '../utils/timeFormat';
import { genitive } from './BanterDirector';
import { ClipCaption } from './FinishClip';

/** The made-up morning paper about the race just run. Only horses, hay and bystanders are ever quoted. */
export interface FrontPage {
  headline: string;
  deck: string;
  story: string;
  podium: PodiumNote[];
  quotes: { who: string; text: string }[];
  smallAd: string;
  weather: string;
  caption: string;
}

/** What the paper has to say about one of the first three home. */
export interface PodiumNote {
  place: number;
  horse: string;
  jockey: string;
  silk: string;
  isPlayer: boolean;
  /** Time of the winner, margin of the others. */
  mark: string;
  text: string;
}

type Mood = 'nose' | 'win' | 'podium' | 'mid' | 'last';

const HEADLINES: Record<Mood, string[]> = {
  nose: ['{at} burnuyla kazandı!', 'Bir burun, bir kupa: {at}', 'Fotoğrafçı terledi, {at} kazandı'],
  win: ['{at} geçti, tozu kaldı!', 'Rakipler {at} için yol verdi', '{at} finişte çay molası verdi', 'Kupa {at} ile eve gitti'],
  podium: ['{at} kürsüye nalıyla bastı', '{at}: “Altın bana ağır gelirdi”', 'Kürsüde bir gülümseme: {at}'],
  mid: ['{at} manzarayı çok beğendi', '{at} ortayı tuttu, bırakmadı', '{at} trafiğe takıldı'],
  last: ['{at} en uzun koşan at oldu', 'Tribün en son {at} için bekledi', '{at} acele etmedi, haklıydı'],
};
const DECKS: Record<Mood, string[]> = {
  nose: ['Hakemler gözlük değiştirdi, sonuç değişmedi.', 'Burun ölçüsü bundan sonra resmî evrakta.'],
  win: ['Arkadakiler hâlâ yolu soruyor.', 'Finiş direği “rüzgâr sandım” dedi.'],
  podium: ['Ahırda havuçlar çifte porsiyon.', 'Gözü birincilikte, ağzı elmada.'],
  mid: ['Planın bir parçasıymış, planı gören yok.', 'Yem saatine tam zamanında yetişti.'],
  last: ['“Bilet parasının hakkını verdim” dedi.', 'Finişte alkış en çok ona çıktı.'],
};
const HORSE_QUOTES: Record<Mood, string[]> = {
  nose: ['Burnumu uzattım, gerisi kendiliğinden geldi.', 'Sabah burnumu kaşımıştım, uğur getirdi.'],
  win: ['Ben koşmadım, ödül kovası beni çağırdı.', 'Elma dediler, durur muyum?', 'Arkama baktım, kimse yoktu. Sıkıldım biraz.'],
  podium: ['Bir dahaki sefere sabah havucunu iki tane isterim.', 'Birinci olan da tanıdık, ona ayıp olmasın dedim.'],
  mid: ['Ben turist gibi koştum, her yeri gördüm.', 'Öndekilerin kuyruğu çok güzelmiş.'],
  last: ['Hepsi önümdeydi, kontrol bendeydi.', 'Finiş direği benden kaçıyordu sanki.'],
};
const CROWD = [
  { who: 'Büfeci', text: 'Koşu bitti, tost hâlâ bitmedi.' },
  { who: 'Tribünden bir amca', text: 'Ben zaten sabah biliyordum. Hep sabah bilirim.' },
  { who: 'Çim bakıcısı', text: 'On iki at, kırk sekiz nal. Yine bana iş çıktı.' },
  { who: 'Start kapısı', text: 'Hepsi benden çıktı, kimse teşekkür etmedi.' },
  { who: 'Ahırdaki kedi', text: 'Gürültüden uyuyamadım, sonucu bilmiyorum.' },
  { who: 'Finiş direği', text: 'Ben yerimden kıpırdamadım, yine bana koştular.' },
  { who: 'Dürbünlü teyze', text: 'Ben at seyretmeye geldim, şapkamı seyrettiler.' },
];
const ADS = [
  'Satılık nal: üç adet. Dördüncüsü pistte, bulan getirsin.',
  'Aranıyor: Koşu sırasında kaybolan sabır. Bulana bir kova yem.',
  'Kiralık ahır: deniz görür, komşular kişner, kira iki balya saman.',
  'Kurs: “On derste kuyruk örme.” İlk ders ücretsiz, tarak sizden.',
  'Kayıp: Son düzlükte bir şapka uçtu. Şapka dördüncü geldi.',
  'Takas: Az kullanılmış kırbaç, çok kullanılmış fırça ile değişilir.',
];
const WEATHER: Partial<Record<RaceResultSummary['weather'], string>> = {
  light_rain: 'Hava: yağmurlu, yeleler fönsüz',
  heavy_rain: 'Hava: sırılsıklam, nallar yüzdü',
  thunderstorm: 'Hava: gök gürledi, atlar üstüne alınmadı',
  snow: 'Hava: kar yağdı, kardan at yapıldı',
  night_rain: 'Hava: karanlık ve ıslak, projektör şemsiye istedi',
  night: 'Hava: karanlık, projektör formda',
};

const pickers = (seed: number) => {
  let s = seed >>> 0 || 1;
  return <T,>(from: readonly T[]): T => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return from[Math.floor((s / 4294967296) * from.length)];
  };
};

const NOTES = {
  winEasy: [
    'Start kapısı açıldı, o çoktan finişi düşünüyordu. Arkadakiler kuyruğunu ezberledi.',
    'Son düzlükte vitesi büyüttü, bir daha da küçültmedi. Rahat ve hak edilmiş bir birincilik.',
    'Rakiplerine el salladı, sonra işine baktı. Günün en temiz koşusu.',
  ],
  winClose: [
    'Son adıma kadar pes etmedi, burnunu tam zamanında uzattı.',
    'Nefesini iyi sakladı, son metrelerde kasayı açtı. Kıl payı ama tertemiz.',
    'Yanındakiyle göz göze geldi ve gözünü ilk kaçıran o olmadı.',
  ],
  winSurprise: [
    'Sabah kimse adını anmıyordu, akşam herkes “ben demiştim” dedi. Günün sürprizi.',
    'Tahminlerin arkasında başladı, hepsinin önünde bitirdi.',
  ],
  secondClose: [
    'Bir adım daha olsa bu yazı değişirdi. Aradaki fark bir havuç boyu bile değil.',
    'Finişe kadar bırakmadı, direk biraz erken geldi. Alkışın yarısı onun.',
  ],
  secondFar: [
    'Kazananı uzaktan izledi ama arkasındakilere de yolu kapattı. Sağlam ikincilik.',
    'Temposunu bozmadı, kürsüde yerini ayırttı. Öndeki bugün başka havadaydı.',
  ],
  thirdClose: [
    'İkinciliğe elini uzattı, parmak ucuyla değdi. Bir dahaki sefere dikkat.',
    'Son düzlükte kapıyı çaldı, tam açılırken koşu bitti.',
  ],
  thirdFar: [
    'Kalabalığın içinden sıyrılıp kürsünün son basamağını kaptı.',
    'Gürültü yapmadan koştu, sessizce üçüncü oldu. Fotoğrafta en çok gülen o.',
  ],
  placeSurprise: [
    'Kimse beklemiyordu, o da haber vermedi. Kürsünün davetsiz ve en neşeli misafiri.',
    'Tahminlerde arka sıradaydı, finişte ön sırada. Hesap makineleri yeniden açıldı.',
  ],
  playerLate: [
    'Son 400 metrede {n} rakip geçti. Kamçı değil, sabır kazandı.',
    'Son düzlüğü bekledi, sonra {n} atı tek tek selamladı.',
  ],
};

/** Notes on the first three, drawn from how each of them really ran. */
export const SURFACE_NAMES: Record<RaceResultSummary['surface'], string> = { turf: 'çim', dirt: 'kum', synthetic: 'sentetik' };

/** What stands on the last picture of a shared film. */
export function clipCaption(summary: RaceResultSummary, photo: PhotoFinishEntry): ClipCaption {
  return {
    raceName: summary.raceName,
    place: `${summary.hippodromeName}, ${summary.distanceMeters} m ${SURFACE_NAMES[summary.surface]}`,
    podium: podiumNotes(summary, photo).map((n) => ({ name: n.horse, jockey: n.jockey, note: n.mark, silk: n.silk, isPlayer: n.isPlayer })),
  };
}

export function podiumNotes(summary: RaceResultSummary, photo: PhotoFinishEntry): PodiumNote[] {
  const pick = pickers(Math.round(photo.timestamp / 1000) + summary.distanceMeters);
  const [first, second] = summary.standings;
  const passed = summary.passedInLast400 ?? 0;
  return summary.standings.slice(0, 3).map((s, i) => {
    const surprise = s.algoRank !== undefined && s.algoRank >= 5 && s.algoRank - s.rank >= 4;
    const ahead = i === 0 ? (second?.gapSec ?? 1) : s.gapSec - summary.standings[i - 1].gapSec;
    const close = ahead < 0.12;
    const from =
      s.isPlayer && passed >= 2 ? NOTES.playerLate
      : i === 0 ? (surprise ? NOTES.winSurprise : close ? NOTES.winClose : NOTES.winEasy)
      : surprise ? NOTES.placeSurprise
      : i === 1 ? (close ? NOTES.secondClose : NOTES.secondFar)
      : close ? NOTES.thirdClose : NOTES.thirdFar;
    return {
      place: i + 1, horse: s.horseName, jockey: s.jockeyName, silk: s.silkColor, isPlayer: s.isPlayer,
      mark: s === first ? formatRaceTime(s.finishTimeSec) : formatTurfMargin(s.gapSec),
      text: pick(from).replaceAll('{n}', String(passed)),
    };
  });
}

export function writeFrontPage(summary: RaceResultSummary, photo: PhotoFinishEntry): FrontPage {
  const me = summary.standings.find((s) => s.isPlayer) ?? summary.standings[0];
  const winner = summary.standings[0];
  const rank = summary.playerRank;
  const field = summary.standings.length;
  const mood: Mood = rank === 1 ? (summary.photoFinishMarginSec < 0.12 ? 'nose' : 'win') : rank <= 3 ? 'podium' : rank === field ? 'last' : 'mid';
  const pick = pickers(Math.round(photo.timestamp / 1000) + rank * 977);
  const at = me.horseName;
  const say = (t: string) => t.replaceAll('{at}', at);
  const passed = summary.passedInLast400 ?? 0;
  const fouls = summary.drivingReport?.whipFouls ?? 0;
  const facts = [
    `${summary.hippodromeName} dün ${field} at, ${field * 4} nal ve sayısız çekirdek gördü.`,
    rank === 1
      ? `${at}, ${summary.distanceMeters} metreyi ilk sırada bitirip doğruca yem kovasına yöneldi.`
      : `${winner.horseName} birinci oldu, ${at} ise ${rank}. sırada finişe selam verdi.`,
    passed >= 2 ? `Son 400 metrede ${passed} rakip geçti; geçilenler rüzgâr sandı.` : null,
    fouls > 0 ? 'Kırbaç fazla konuşunca hakemler de konuştu.' : null,
    summary.maxSpeedKmh > 62 ? `En yüksek hız ${Math.round(summary.maxSpeedKmh)} km/sa. Radar fotoğrafı çerçeveletilecek.` : null,
    summary.contactCount > 2 ? 'Pistte omuzlar da tanıştı.' : null,
  ].filter((x): x is string => x !== null);
  const crowd = pick(CROWD);
  return {
    headline: say(pick(HEADLINES[mood])),
    deck: say(pick(DECKS[mood])),
    story: facts.slice(0, 4).join(' '),
    podium: podiumNotes(summary, photo),
    quotes: [{ who: at, text: pick(HORSE_QUOTES[mood]) }, crowd],
    smallAd: pick(ADS),
    weather: WEATHER[summary.weather] ?? 'Hava: tam gazete okumalık',
    caption: summary.isPhotoFinish || summary.photoFinishMarginSec < 0.2 ? `${genitive(winner.horseName)} finiş anı. Aradaki farkı kedi bile görmedi.` : `${genitive(winner.horseName)} finiş anı.`,
  };
}

const W = 1080;
const H = 2230;

function lines(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) {
      out.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...out, line] : out;
}

const loadImage = (url: string) =>
  new Promise<HTMLImageElement | null>((done) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = url;
  });

/** Prints the page as one picture, so what is on screen is also what gets shared. */
export async function printFrontPage(page: FrontPage, summary: RaceResultSummary, photo: PhotoFinishEntry): Promise<string> {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const serif = 'Georgia, "Noto Serif", "Times New Roman", serif';
  const ink = '#1d1a16';
  g.fillStyle = '#f4ecd9';
  g.fillRect(0, 0, W, H);
  // paper grain
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(90,66,30,${0.02 + Math.random() * 0.05})`;
    g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 3, 1);
  }
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `900 104px ${serif}`;
  g.fillText('horsefun Gazetesi', W / 2, 118, W - 80);
  const rule = (y: number, h: number) => g.fillRect(40, y, W - 80, h);
  rule(144, 6);
  rule(154, 2);
  g.font = `600 30px ${serif}`;
  g.textAlign = 'left';
  g.fillText(new Date(photo.timestamp).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }), 40, 192);
  g.textAlign = 'right';
  g.fillText('Fiyatı: bir havuç', W - 40, 192);
  g.textAlign = 'center';
  g.font = `italic 600 30px ${serif}`;
  g.fillText('Uydurma haber, gerçek keyif', W / 2, 192);
  rule(210, 2);

  let size = 108;
  let head: string[] = [];
  do {
    size -= 4;
    g.font = `900 ${size}px ${serif}`;
    head = lines(g, page.headline, W - 80);
  } while ((head.length > 2 || head.some((l) => g.measureText(l).width > W - 80)) && size > 60);
  let y = 210;
  for (const l of head) g.fillText(l, W / 2, (y += size * 1.04));
  g.font = `italic 600 42px ${serif}`;
  y += 58;
  g.fillText(page.deck, W / 2, y, W - 80);
  y += 28;

  const img = photo.snapshotDataUrl ? await loadImage(photo.snapshotDataUrl) : null;
  const ph = 1000 - y;
  if (img) {
    const scale = Math.max((W - 80) / img.width, ph / img.height);
    const sw = (W - 80) / scale;
    const sh = ph / scale;
    g.drawImage(img, (img.width - sw) / 2, (img.height - sh) * 0.55, sw, sh, 40, y, W - 80, ph);
    // press colours: a little less saturated, warm paper showing through
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = '#f2e2c2';
    g.fillRect(40, y, W - 80, ph);
    g.globalCompositeOperation = 'source-over';
  }
  g.strokeStyle = ink;
  g.lineWidth = 3;
  g.strokeRect(40, y, W - 80, ph);
  g.fillStyle = ink;
  g.textAlign = 'left';
  g.font = `italic 500 30px ${serif}`;
  g.fillText(page.caption, 40, 1040, W - 80);

  // The first three, one line of praise or pity each
  let top = 1070;
  g.fillRect(40, top, W - 80, 66);
  g.fillStyle = '#f4ecd9';
  g.textAlign = 'center';
  g.font = `900 44px ${serif}`;
  g.fillText('İlk üç için ne dedik?', W / 2, top + 48);
  top += 66;
  for (const n of page.podium) {
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.font = `900 104px ${serif}`;
    g.fillText(String(n.place), 84, top + 112);
    g.fillStyle = n.silk;
    g.fillRect(136, top + 26, 14, 112);
    g.strokeStyle = ink;
    g.lineWidth = 2;
    g.strokeRect(136, top + 26, 14, 112);
    g.fillStyle = ink;
    g.textAlign = 'right';
    g.font = `700 38px ${serif}`;
    g.fillText(n.mark, W - 40, top + 58);
    const room = W - 40 - 172 - g.measureText(n.mark).width - 24;
    g.textAlign = 'left';
    g.font = `900 48px ${serif}`;
    const name = Math.min(room, g.measureText(n.horse).width);
    g.fillText(n.horse, 172, top + 58, room);
    g.font = `italic 600 34px ${serif}`;
    if (room - name > 160) g.fillText(n.jockey, 172 + name + 18, top + 58, room - name - 18);
    g.font = `500 38px ${serif}`;
    lines(g, n.text, W - 40 - 172).slice(0, 2).forEach((l, i) => g.fillText(l, 172, top + 104 + i * 42));
    top += 158;
    rule(top, 2);
  }

  const col = (W - 80 - 48) / 2;
  let ly = top + 4;
  g.font = `500 42px ${serif}`;
  for (const l of lines(g, page.story, col).slice(0, 10)) g.fillText(l, 40, (ly += 50));
  const rx = 40 + col + 48;
  g.fillRect(rx - 24, top + 16, 2, 486);
  let ry = top + 4;
  for (const q of page.quotes) {
    g.font = `italic 700 42px ${serif}`;
    for (const l of lines(g, `“${q.text}”`, col).slice(0, 4)) g.fillText(l, rx, (ry += 49));
    g.font = `700 34px ${serif}`;
    g.fillText(q.who, rx, (ry += 44), col);
    ry += 26;
  }
  rule(H - 100, 2);
  g.font = `600 34px ${serif}`;
  g.fillText(page.smallAd, 40, H - 60, W - 80);
  g.fillText(`${page.weather}. ${summary.raceName}, ${summary.distanceMeters} m.`, 40, H - 18, W - 80);
  return cv.toDataURL('image/jpeg', 0.88);
}
