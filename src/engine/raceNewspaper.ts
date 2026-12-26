import { PhotoFinishEntry, RaceResultSummary } from '../types/game';
import { genitive } from './BanterDirector';

/** The made-up morning paper about the race just run. Only horses, hay and bystanders are ever quoted. */
export interface FrontPage {
  headline: string;
  deck: string;
  story: string;
  quotes: { who: string; text: string }[];
  smallAd: string;
  weather: string;
  caption: string;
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
  night: 'Hava: karanlık, projektör formda',
};

const pickers = (seed: number) => {
  let s = seed >>> 0 || 1;
  return <T,>(from: readonly T[]): T => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return from[Math.floor((s / 4294967296) * from.length)];
  };
};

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
    quotes: [{ who: at, text: pick(HORSE_QUOTES[mood]) }, crowd],
    smallAd: pick(ADS),
    weather: WEATHER[summary.weather] ?? 'Hava: tam gazete okumalık',
    caption: summary.isPhotoFinish || summary.photoFinishMarginSec < 0.2 ? `${genitive(winner.horseName)} finiş anı. Aradaki farkı kedi bile görmedi.` : `${genitive(winner.horseName)} finiş anı.`,
  };
}

const W = 1080;
const H = 1700;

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

  const col = (W - 80 - 48) / 2;
  let ly = 1064;
  g.font = `500 42px ${serif}`;
  for (const l of lines(g, page.story, col).slice(0, 10)) g.fillText(l, 40, (ly += 50));
  const rx = 40 + col + 48;
  g.fillRect(rx - 24, 1074, 2, 500);
  let ry = 1064;
  for (const q of page.quotes) {
    g.font = `italic 700 42px ${serif}`;
    for (const l of lines(g, `“${q.text}”`, col).slice(0, 4)) g.fillText(l, rx, (ry += 49));
    g.font = `700 34px ${serif}`;
    g.fillText(q.who, rx, (ry += 44), col);
    ry += 26;
  }
  rule(1600, 2);
  g.font = `600 34px ${serif}`;
  g.fillText(page.smallAd, 40, 1640, W - 80);
  g.fillText(`${page.weather}. ${summary.raceName}, ${summary.distanceMeters} m.`, 40, 1682, W - 80);
  return cv.toDataURL('image/jpeg', 0.88);
}
