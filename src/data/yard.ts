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
