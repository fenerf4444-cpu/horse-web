/** Work, injuries, plans and small wonders of the career stable. Costs are shares of the first prize of the chapter. */
export type InjuryKind = 'muscle' | 'hoof' | 'tendon';
export type PlanId = 'careful' | 'steady' | 'bold';

/** `weeks` is the time in the box without treatment; the vet halves it. These are weeks of the game, not veterinary advice. */
export const INJURIES: Record<InjuryKind, { name: string; weeks: number; cost: number; share: number; told: string }> = {
  muscle: { name: 'Kas zorlanması', weeks: 2, cost: 0.05, share: 0.55, told: 'Sağrısı sert, adımı kısa. Dinlenirse geçer, tedaviyle daha çabuk geçer.' },
  hoof: { name: 'Tırnak apsesi', weeks: 4, cost: 0.09, share: 0.3, told: 'Tırnağı sıcak, üstüne basmıyor. Boşaltıp pansuman yapmak gerek.' },
  tendon: { name: 'Tendon iltihabı', weeks: 6, cost: 0.15, share: 0.15, told: 'Tendonu şiş ve sıcak. Buz, bandaj ve sabır istiyor.' },
};

export const DRILLS: { name: string; note: string; fit: number; tired: number; cost: number; risk: number }[] = [
  { name: 'Hafif galop', note: 'Kum pistte sakin tur', fit: 8, tired: 8, cost: 0.01, risk: 0.01 },
  { name: 'Sprint idmanı', note: 'Kronometreyle son 600 metre', fit: 15, tired: 22, cost: 0.02, risk: 0.04 },
  { name: 'Havuz', note: 'Bacağa yük binmeden yüzme', fit: 3, tired: -15, cost: 0.03, risk: 0 },
];

export const PLANS: Record<PlanId, { name: string; who: string; note: string; cost: number; risk: number; gain: number }> = {
  careful: { name: 'Önce sağlık', who: 'Elif', note: 'Sakatlık riski %40 az, haftalık gider %25 fazla', cost: 1.25, risk: 0.6, gain: 1 },
  steady: { name: 'Dengeli', who: 'Cemal Usta', note: 'Ne eksik ne fazla', cost: 1, risk: 1, gain: 1 },
  bold: { name: 'Hep daha hızlı', who: 'Atın', note: 'İdman %40 verimli, sakatlık riski %40 fazla', cost: 1, risk: 1.4, gain: 1.4 },
};

/** Things that happen in this stable and in no other. `{at}` is the horse; no suffix may follow it. */
export const WEEK_EVENTS: { text: string; money?: number; fit?: number; tired?: number; honour?: number }[] = [
  { text: 'Dedenin kronometresi gece kendi kendine çalıştı. {at} sabaha kadar onunla yarıştı: kondisyon arttı, uykusu kaçtı.', fit: 8, tired: 8 },
  { text: 'Çatıdaki delikten ay ışığı girdi. {at} ışığın altında uyudu ve tüy gibi kalktı.', tired: -18 },
  { text: 'Baykuş samanlığa bir kese altın bıraktı. Kimin olduğunu sorduk, bakışlarını kaçırdı.', money: 0.05 },
  { text: '{at} rüyasında finali kazanmış. Uyanınca ödülü sordu, sonra bir tur fazla koştu.', fit: 6 },
  { text: 'Bulutlardan biri bahçeye indi, bütün samanı ıslattı. Yenisini aldık.', money: -0.02 },
  { text: 'Hipodromdaki heykel {at} geçerken başını eğdi. Gören üç kişi herkese anlattı.', honour: 5 },
  { text: 'Nal ters asılmış, şans yere dökülmüş. Elif süpürdü ama biraz eksik çıktı.', money: -0.015 },
  { text: '{at} gölgesiyle yarıştı ve berabere kaldı. İkisi de yorgun.', fit: 5, tired: 10 },
  { text: 'Rüzgâr ahıra uğrayıp özür diledi: geçen koşuda karşıdan esmiş. Gönül almak için bir zarf bıraktı.', money: 0.03 },
  { text: 'Havuçlar bir gecede bir metre büyümüş. {at} bunu doğal karşıladı.', fit: 4, tired: -8 },
];

export type FarmPart = 'roof' | 'clean' | 'store';

/** What has to be looked after on the farm. `wear` is lost every week, `gain` comes back with one job costing `cost`. */
export const FARM_PARTS: Record<FarmPart, { name: string; job: string; wear: number; gain: number; cost: number; poor: string }> = {
  roof: { name: 'Çatı ve bokslar', job: 'Onarım yaptır', wear: 6, gain: 40, cost: 0.035, poor: 'Çatı akıyor, at rahat uyuyamıyor: yorgunluk birikiyor.' },
  clean: { name: 'Temizlik ve su', job: 'Temizlik ve ilaçlama', wear: 9, gain: 45, cost: 0.02, poor: 'Boks kirli, su bulanık: sakatlık ve hastalık riski yüksek.' },
  store: { name: 'Ambar ve güvenlik', job: 'Kilit, çit ve bakım', wear: 8, gain: 45, cost: 0.025, poor: 'Ambar açıkta, yem bozuluyor: kondisyon düşüyor.' },
};
/** Under this a part of the farm starts to do harm. */
export const FARM_POOR = 35;
/** Share of the chapter's first prize, every week. */
export const INSURANCE_PREMIUM = 0.008;
/** How much of an insured loss comes back. */
export const INSURANCE_COVERS = 0.7;

/**
 * Bad luck. It can strike any farm, but far more often one that is left alone: `part` is what invites it.
 * `money` is a share of the chapter's first prize that is lost, `damage` is taken off the parts of the farm.
 */
export interface Mishap {
  part: FarmPart;
  text: string;
  money?: number;
  insured?: boolean;
  damage?: Partial<Record<FarmPart, number>>;
  fit?: number;
  tired?: number;
  honour?: number;
  injury?: InjuryKind;
}
export const MISHAPS: Mishap[] = [
  { part: 'roof', text: 'Gece fırtına çatının yarısını aldı. {at} sabaha kadar yağmur altında kaldı.', money: 0.04, insured: true, damage: { roof: 35 }, tired: 18 },
  { part: 'roof', text: 'Kopan bir tahta boksa düştü. {at} ürküp ayağını duvara vurdu.', damage: { roof: 15 }, injury: 'muscle' },
  { part: 'roof', text: 'Elektrik tesisatı kontak yaptı, samanlıkta yangın çıktı. Zor söndürdük.', money: 0.07, insured: true, damage: { roof: 30, store: 40 }, tired: 12 },
  { part: 'roof', text: 'Boksun sürgüsü kırıldı. {at} gece kaçtı, sabah köy kahvesinin önünde bulundu.', tired: 20, honour: -4 },
  { part: 'clean', text: 'Ahıra at nezlesi girdi. {at} öksürüyor, veteriner karantina dedi.', money: 0.03, fit: -22, tired: 15, damage: { clean: 20 } },
  { part: 'clean', text: 'Su yalağına bir şeyler karışmış. {at} geceyi karın ağrısıyla geçirdi.', money: 0.02, fit: -15, tired: 20 },
  { part: 'clean', text: 'Habersiz denetim geldi, ahırın halini beğenmedi. Ceza kesildi.', money: 0.05, honour: -6 },
  { part: 'clean', text: 'Boksta unutulan paslı çivi tırnağa battı.', damage: { clean: 5 }, injury: 'hoof' },
  { part: 'store', text: 'Gece hırsız girdi: iki eyer, bir çuval yulaf ve Elif’in termosu gitti.', money: 0.05, insured: true, damage: { store: 30 } },
  { part: 'store', text: 'Ambarı fareler bastı, yemin yarısı küflendi.', money: 0.03, fit: -12, damage: { store: 30, clean: 10 } },
  { part: 'store', text: 'Küflü balya karışmış. {at} iki gün yemine dokunmadı.', fit: -18, damage: { store: 10 } },
  { part: 'store', text: 'Nakliye kamyonu yolda kaldı, yedek parça ve çekici parası bizden çıktı.', money: 0.03, insured: true, tired: 10 },
];
