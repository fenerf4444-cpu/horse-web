import type { HudSnapshot } from '../components/RaceCanvas3D';
import type { RideEvent } from '../engine/riding';

/** One hint or headline in several wordings that take turns, so nothing on the screen repeats itself like a sign. */
const turns = new Map<string, number>();
export function wording(key: string, options: readonly string[]): string {
  const n = turns.get(key) ?? Math.floor(Math.random() * options.length);
  turns.set(key, n + 1);
  return options[n % options.length];
}

type Tone = '' | 'bad' | 'ask';
/** What the rider should know about position and mood. `{on}` and `{arka}` are the horses in front and behind, `{fark}` the metres to the one meant. */
const NOTES = {
  burnout: ['Nefes nefese: dizgini çek', 'Nefes tükendi: Topla', 'Ciğeri boş, biraz dinlendir'],
  balking: ['Küstü: biraz bekle', 'Sana darıldı, elini çek', 'İnat etti, zorlamayı bırak'],
  swinging: ['Savruluyorsun: yavaşla, içe kır', 'Viraj seni dışa atıyor: yavaşla', 'Çok hızlı döndün, içe yat'],
  blocked: ['Önün kapalı', '{on} yolu kapattı, boşluk ara', 'Duvar var önünde: yana çık', 'Sıkıştın, açılan tarafı kolla'],
  behindPlan: ['Plandan geridesin, öne yaklaş', 'Yerin daha önde, biraz yaklaş', 'Atın öne gitmek istiyor'],
  aheadPlan: ['Plandan öndesin, arkaya otur', 'Atın beklemeyi sever, biraz geri', 'Erken öne çıktın, saklan'],
  fighting: ['Kapışma! Ritimle sür, geç onu', 'Göğüs göğüse! Ritmi kaçırma', 'Bırakma, burnunu uzat!', 'Yan yanasınız, kim dayanırsa'],
  siperFull: ['Siper doldu: İt ve yana çık, fırla', 'Yeterince dinlendin: yana açıl ve İt', 'Yay gerildi: yana çık, sapan gibi fırla', '{on} seni unuttu: şimdi yana ve ileri', 'Nefes cepte: siperden çıkma vakti'],
  siper: ['Rüzgâr siperi: nefes tasarrufu', '{on} rüzgârı kesiyor, sen dinleniyorsun', 'Siperdesin, nefes harcamıyorsun', 'Sırtın arkası rahat, burada kal', 'Rüzgârı öndeki yiyor, biriktir', 'Bedava yolculuk: {on} çekiyor'],
  siperFade: ['Siperden kopuyorsun, biraz yaklaş', 'Biraz daha arkasına sokul', 'Siper zayıfladı: {on} arkasına gir'],
  siperNear: ['{on} {fark} m önde: arkasına gir, rüzgârdan kaç', 'Siper {fark} m ileride, sokul', 'Rüzgârı tek başına yiyorsun, {on} arkası boş'],
  pressed: ['{arka} dibinde, bir tık ver', 'Arkandan {arka} geliyor', '{arka} sipere girmiş, seni kullanıyor', 'Ensende {arka} var'],
  reeling: ['{on} yaklaşıyor: fark {fark} m', '{on} yoruluyor, aynı tempo', 'Fark eriyor: {fark} m'],
  wide: ['Dıştan dönüyorsun: yolun uzuyor', 'Virajda dışarıdasın, içe kay', 'Fazla metre koşuyorsun, içeri gir'],
  rail: ['İç kulvar: nefes tasarrufu', 'Rayın dibi en kısa yol', 'İçtesin, metre kazanıyorsun'],
  alone: ['Önün boş, tempoyu sen kur', 'Yalnız öndesin: nefesini böl', 'Kimse yok önünde, acele etme'],
} satisfies Record<string, string[]>;
export type NoteKey = keyof typeof NOTES;

/** The one thing the rider should know, most urgent first. A plan that is not kept takes turns with what else is going on. */
export function noteFor(hud: HudSnapshot, withPlan = true): { key: NoteKey; tone: Tone } | null {
  const r = hud.ride;
  const n = hud.near;
  if (r?.burnout) return { key: 'burnout', tone: 'bad' };
  if (r?.balking) return { key: 'balking', tone: 'bad' };
  if (r?.swinging) return { key: 'swinging', tone: 'bad' };
  if (hud.blockedAhead) return { key: 'blocked', tone: 'bad' };
  if (withPlan && r && r.tactic > 0.35) return { key: 'behindPlan', tone: 'ask' };
  if (withPlan && r && r.tactic < -0.35) return { key: 'aheadPlan', tone: 'ask' };
  if (r?.fighting) return { key: 'fighting', tone: 'ask' };
  if (r?.sheltered && !hud.plan?.advice.why.startsWith('breath')) return { key: 'siperFull', tone: 'ask' };
  if (r && r.cover > 0.3) return { key: 'siper', tone: '' };
  if (r && r.cover > 0.12) return { key: 'siperFade', tone: '' };
  if (n?.bend && hud.lane > 3.4) return { key: 'wide', tone: 'ask' };
  if (n && n.closing > 0.8 && n.ahead > 3 && n.ahead < 18) return { key: 'reeling', tone: '' };
  if (n && hud.remainingMeters > 450 && n.ahead > 3.5 && n.ahead < 9 && n.aligned) return { key: 'siperNear', tone: '' };
  if (n && n.behind < 2.6) return { key: 'pressed', tone: '' };
  if (hud.onRail) return { key: 'rail', tone: '' };
  if (n && hud.rank === 1 && n.behind > 6 && hud.remainingMeters > 450) return { key: 'alone', tone: '' };
  return null;
}

export function noteText(key: NoteKey, hud: HudSnapshot): string {
  const n = hud.near;
  const fits = NOTES[key].filter((t) => (n?.front || !t.includes('{on}')) && (n?.chaser || !t.includes('{arka}')));
  return wording(key, fits.length ? fits : NOTES[key])
    .replace('{on}', n?.front ?? '')
    .replace('{arka}', n?.chaser ?? '')
    .replace('{fark}', String(Math.max(1, Math.round(n?.ahead ?? 0))));
}

/** Headline for what the horse just did. */
export const RIDE_TEXT: Partial<Record<RideEvent, { text: readonly string[]; tone: string }>> = {
  balk: { text: ['At huysuzlandı!', 'Atın sana küstü!', 'Kulakları yatırdı, kızdı!'], tone: 'bad' },
  burnout: { text: ['Nefesi bitti! Dizgini çek', 'Nefes sıfır! Topla', 'Tükendi! Bırak solusun'], tone: 'bad' },
  recovered: { text: ['Nefesi açıldı, devam!', 'Kendine geldi!', 'Toparladı, yürü!'], tone: 'good' },
  foul: { text: ['Kamçı sınırı aşıldı! Ödülden kesinti'], tone: 'bad' },
  barged: { text: ['Yer açtın! Biraz hız gitti', 'Omuzla girdin, yer senin', 'Aralandılar! Bedeli biraz hız'], tone: 'good' },
  crowded: { text: ['Seni itiyorlar, diren!', 'Sıkıştırıyorlar, yerini tut!', 'Omuz geldi, bırakma!'], tone: 'bad' },
  threaded: { text: ['Aradan süzüldün!', 'İğne deliğinden geçtin!', 'O boşluktan geçilir miydi? Geçtin!', 'Aralarından aktın!'], tone: 'good' },
  launch_perfect: { text: ['Tam zamanında atak!', 'Kusursuz an! Yürü!', 'Saniyesi saniyesine!'], tone: 'good' },
  launch_good: { text: ['İyi atak', 'Güzel kalktın', 'Yerinde hamle'], tone: 'ok' },
  launch_early: { text: ['Erken kalktın!', 'Biraz aceleci oldu!', 'Finiş daha uzak!'], tone: 'bad' },
  launch_late: { text: ['Geç kalktın', 'An kaçtı, yine de bas', 'Biraz daha erken olmalıydı'], tone: 'bad' },
  deep_breath: { text: ['Derin nefes! At açıldı', 'Üçte üç! Ciğerler doldu', 'Göğsü açıldı, uçuyor!', 'Tam üç nefes! Harika'], tone: 'good' },
  luck_wind: { text: ['Şans yanında: at ikinci nefesini buldu!', 'Talih güldü! Nefesi tazelendi', 'At keyiflendi, soluk tazeledi!'], tone: 'good' },
  luck_slip: { text: ['Talihsizlik! Ayağı kaydı', 'Tökezledi! Toparla', 'Şanssız adım! Biraz hız gitti'], tone: 'bad' },
  sling: { text: ['Siperden fırladın!', 'Sapan gibi çıktın!', 'Rüzgârı deldin!', 'Saklandın, dinlendin, fırladın!'], tone: 'good' },
};
