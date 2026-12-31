import { isOwn, OWN_ID } from '../data/ownHorse';
import { HORSES } from '../data/roster';
import { priceOf } from './horsePrice';
import { CHAPTERS } from '../data/story';
import { DRILLS, FARM_PARTS, FARM_POOR, FarmPart, INJURIES, InjuryKind, INSURANCE_COVERS, INSURANCE_PREMIUM, Mishap, MISHAPS, PLANS, WEEK_EVENTS } from '../data/yard';
import { FarmState, HorseCare, StableLedgerEntry, StorySave } from '../types/game';

/**
 * The money and the horses' health behind the career story. Every race, and every week of rest, moves the calendar on by one
 * week. Bills grow with the purse of the chapter, so money matters as much in the last race as in the first.
 */

/** Shares of the first prize of the chapter. */
const GROOM_WAGE = 0.02;
const FEED = 0.015;
const VET_ROUND = 0.01;
const ENTRY = 0.05;
const RIDE = 0.03;
/** A preparation race is cheaper to enter. */
const PREP_COST = 0.4;
/** Shares of the prize that go to the people who earned it. */
export const JOCKEY_CUT = 0.1;
export const GROOM_CUT = 0.05;
const CHECK = 0.02;
const CUP_VALUE = 0.25;
const RESALE = 0.6;

export const BANK_INTEREST = 0.03;
export const SHARK_INTEREST = 0.08;
/** Weeks before Rıza comes for his money. */
export const SHARK_PATIENCE = 6;
/** Km/h between a horse in average shape and one at its best. */
const FIT_KMH = 0.6;

type Rand = () => number;
export interface BillItem { label: string; amount: number }

const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const round = (n: number) => Math.max(1000, Math.round(n / 1000) * 1000);
const purseOf = (s: StorySave) => CHAPTERS[Math.min(CHAPTERS.length, s.chapter) - 1].purse;
const planOf = (s: StorySave) => PLANS[s.plan];
export const NEW_FARM: FarmState = { roof: 65, clean: 75, store: 70, insured: false };
const PARTS = Object.keys(FARM_PARTS) as FarmPart[];
/** How badly a part is neglected: 0 while it is fine, 1 when nothing is left of it. */
const neglect = (farm: FarmState, part: FarmPart) => Math.max(0, FARM_POOR - farm[part]) / FARM_POOR;

export const REST: HorseCare = { fit: 50, tired: 0 };
export const careOf = (s: StorySave, id: string): HorseCare => s.care[id] ?? REST;
const withCare = (s: StorySave, id: string, care: Partial<HorseCare>): StorySave => ({ ...s, care: { ...s.care, [id]: { ...careOf(s, id), ...care } } });
export const note = (s: StorySave, text: string, amount: number): StorySave => ({ ...s, ledger: [{ week: s.week, text, amount } as StableLedgerEntry, ...s.ledger].slice(0, 12) });

/** A horse the player bred is always at home in the stable, next to the ones that were bought. */
export const careerHorses = (s: StorySave, ownsOne: boolean): string[] => (ownsOne && !s.horses.includes(OWN_ID) ? [...s.horses, OWN_ID] : s.horses);
/** The chosen horse if it lives in this stable, otherwise the first one that does. */
export const careerHorseId = (s: StorySave, selected: string, ownsOne: boolean): string => (careerHorses(s, ownsOne).includes(selected) ? selected : s.horses[0]);

// ---- Debt

export const debtOf = (s: StorySave) => s.bank + s.shark;
/** What the bank lends in all: more to a stable with a good name. */
export const bankLimit = (s: StorySave) => round(purseOf(s) * (0.5 + s.honour / 200));
const sharkLimit = (s: StorySave) => purseOf(s);
export const canBorrow = (s: StorySave, from: 'bank' | 'shark') => Math.max(0, (from === 'bank' ? bankLimit(s) : sharkLimit(s)) - s[from]);
/** The size of one loan, as offered on the button. */
export const loanStep = (s: StorySave, from: 'bank' | 'shark') => Math.min(canBorrow(s, from), round(purseOf(s) * 0.25));

export function borrow(s: StorySave, from: 'bank' | 'shark'): StorySave | null {
  const sum = loanStep(s, from);
  if (sum <= 0) return null;
  const next = { ...s, money: s.money + sum, [from]: s[from] + sum };
  if (from === 'bank') return note(next, 'Bankadan kredi', sum);
  return note({ ...next, honour: clamp(s.honour - 6), sharkWeeks: s.shark > 0 ? s.sharkWeeks : 0 }, 'Rıza’dan borç', sum);
}

/** Pays back as much as there is in hand, the dearest loan first. */
export function repay(s: StorySave, most = s.money): StorySave | null {
  const sum = Math.min(most, s.money, debtOf(s));
  if (sum <= 0) return null;
  const shark = Math.min(s.shark, sum);
  const next = { ...s, money: s.money - sum, shark: s.shark - shark, bank: s.bank - (sum - shark) };
  return note({ ...next, sharkWeeks: next.shark > 0 ? s.sharkWeeks : 0 }, 'Borç ödendi', -sum);
}

/** A bill is always paid: what is missing goes on the slate, first at the bank, then at Rıza's. */
function charge(s: StorySave, amount: number): StorySave {
  let short = Math.max(0, amount - s.money);
  const next = { ...s, money: Math.max(0, s.money - amount) };
  const bank = Math.min(short, canBorrow(s, 'bank'));
  short -= bank;
  const shark = Math.min(short, canBorrow(s, 'shark'));
  short -= shark;
  if (shark > 0 && s.shark === 0) next.sharkWeeks = 0;
  // Nobody lends any more: the people of the stable go without, and talk about it
  return { ...next, bank: s.bank + bank, shark: s.shark + shark, honour: clamp(s.honour - (short > 0 ? 5 : 0)) };
}

// ---- The week

export function weekBill(s: StorySave): BillItem[] {
  const purse = purseOf(s);
  const extra = planOf(s).cost;
  return [
    { label: 'Seyis maaşı', amount: round(purse * GROOM_WAGE * extra) },
    { label: s.horses.length > 1 ? `Yem ve saman, ${s.horses.length} at` : 'Yem ve saman', amount: round(purse * FEED * extra) * s.horses.length },
    { label: 'Veteriner hekim vizitesi', amount: round(purse * VET_ROUND * extra) },
    ...(s.farm.insured ? [{ label: 'Çiftlik sigortası', amount: round(purse * INSURANCE_PREMIUM) }] : []),
  ];
}
export const total = (bill: BillItem[]) => bill.reduce((n, b) => n + b.amount, 0);

export function raceBill(s: StorySave, kind: 'main' | 'prep', prize = 0): BillItem[] {
  const purse = purseOf(s) * (kind === 'prep' ? PREP_COST : 1);
  return [
    { label: 'Koşu kaydı ve nakliye', amount: round(purse * ENTRY) },
    { label: prize ? 'Jokey: biniş ve %10 prim' : 'Jokey: biniş ücreti', amount: round(purse * RIDE) + Math.round(prize * JOCKEY_CUT) },
    ...(prize ? [{ label: 'Seyis: %5 prim', amount: Math.round(prize * GROOM_CUT) }] : []),
  ];
}

/** Seven days go by: wages, interest, healing, and now and then something nobody can explain. */
export function passWeek(s: StorySave, horseId: string, rand: Rand = Math.random): { story: StorySave; bill: BillItem[] } {
  const bill = weekBill(s);
  const interest = Math.round(s.bank * BANK_INTEREST);
  const usury = Math.min(Math.round(s.shark * SHARK_INTEREST), canBorrow(s, 'shark'));
  let next = charge(s, total(bill));
  next = { ...next, bank: next.bank + interest, shark: next.shark + usury, news: '' };
  next = note(next, 'Haftalık giderler', -total(bill));
  if (interest + usury > 0) next = note(next, 'Borca işleyen faiz', -(interest + usury));

  const care: Record<string, HorseCare> = {};
  for (const id of new Set([...next.horses, ...Object.keys(next.care)])) {
    const c = careOf(next, id);
    const weeks = (c.injury?.weeks ?? 0) - 1;
    care[id] = { ...c, fit: Math.max(Math.min(c.fit, 30), c.fit - 5), tired: clamp(c.tired - 20), injury: c.injury && weeks > 0 ? { ...c.injury, weeks } : undefined };
    if (c.injury && weeks <= 0) next.news = `${horseId === id ? '{at}' : HORSES.find((h) => h.id === id)?.name ?? 'Atın'} iyileşti, yeniden koşabilir.`;
  }
  next = { ...next, week: s.week + 1, care };

  // The farm wears out, and a neglected one takes it out on the horse
  const farm = { ...next.farm };
  for (const part of PARTS) farm[part] = clamp(farm[part] - FARM_PARTS[part].wear);
  next = { ...next, farm };
  const mine = careOf(next, horseId);
  next = withCare(next, horseId, { tired: clamp(mine.tired + Math.round(neglect(farm, 'roof') * 14)), fit: clamp(mine.fit - Math.round(neglect(farm, 'store') * 10)) });

  if (next.shark > 0) {
    next.sharkWeeks = s.sharkWeeks + 1;
    if (next.sharkWeeks >= SHARK_PATIENCE) {
      const cash = Math.min(next.money, next.shark);
      if (cash > 0) next = note({ ...next, money: next.money - cash, shark: next.shark - cash, news: 'Rıza geldi, alacağını kasadan saydı.' }, 'Rıza alacağını aldı', -cash);
      const cup = [...next.cups].sort((a, b) => b.value - a.value)[0];
      next.sharkWeeks = next.shark > 0 ? SHARK_PATIENCE - 3 : 0;
      if (next.shark <= 0) return { story: next, bill };
      if (cup) {
        const off = Math.min(cup.value, next.shark);
        next = note({ ...next, cups: next.cups.filter((c) => c.id !== cup.id), shark: next.shark - off, news: `Rıza geldi, borcuna karşılık ${cup.name} ödülünü aldı.` }, 'Rıza kupayı aldı', off);
      } else {
        next = { ...next, honour: clamp(next.honour - 8), news: 'Rıza kapıya dayandı. Bütün hipodrom duydu, itibarın düştü.' };
      }
      return { story: next, bill };
    }
  }
  // Bad luck: rare on a farm that is kept well, far from rare on one that is not. The first weeks are spared.
  if (s.week > 2 && rand() < mishapChance(next)) return { story: strike(next, horseId, pickMishap(next.farm, rand)), bill };
  if (!next.news && rand() < 0.35) {
    const e = WEEK_EVENTS[Math.floor(rand() * WEEK_EVENTS.length)];
    const c = careOf(next, horseId);
    next = withCare(next, horseId, { fit: clamp(c.fit + (e.fit ?? 0)), tired: clamp(c.tired + (e.tired ?? 0)) });
    next = { ...next, honour: clamp(next.honour + (e.honour ?? 0)), news: e.text };
    if (e.money) {
      const sum = round(purseOf(next) * Math.abs(e.money));
      next = e.money > 0 ? { ...next, money: next.money + sum } : charge(next, sum);
      next = note(next, 'Haftanın olayı', e.money > 0 ? sum : -sum);
    }
  }
  return { story: next, bill };
}

/** Chance, 0 to 1, that something goes wrong this week. */
export const mishapChance = (s: StorySave) => Math.min(0.5, 0.06 + PARTS.reduce((n, part) => n + neglect(s.farm, part), 0) * 0.18);

/** A neglected part draws the trouble that belongs to it. */
function pickMishap(farm: FarmState, rand: Rand): Mishap {
  const weight = (m: Mishap) => 1 + neglect(farm, m.part) * 6;
  let left = rand() * MISHAPS.reduce((n, m) => n + weight(m), 0);
  return MISHAPS.find((m) => (left -= weight(m)) < 0) ?? MISHAPS[0];
}

export function strike(s: StorySave, horseId: string, m: Mishap): StorySave {
  const c = careOf(s, horseId);
  const farm = { ...s.farm };
  for (const part of PARTS) farm[part] = clamp(farm[part] - (m.damage?.[part] ?? 0));
  let next: StorySave = withCare({ ...s, farm, honour: clamp(s.honour + (m.honour ?? 0)), news: m.text }, horseId, { fit: clamp(c.fit + (m.fit ?? 0)), tired: clamp(c.tired + (m.tired ?? 0)) });
  if (m.injury && !c.injury) next = withCare(next, horseId, { injury: { kind: m.injury, weeks: INJURIES[m.injury].weeks, treated: false } });
  if (m.money) {
    const loss = round(purseOf(s) * m.money);
    next = note(charge(next, loss), 'Aksilik', -loss);
    if (m.insured && s.farm.insured) {
      const back = round(loss * INSURANCE_COVERS);
      next = note({ ...next, money: next.money + back, news: `${m.text} Sigorta zararın çoğunu karşıladı.` }, 'Sigorta ödemesi', back);
    }
  }
  return next;
}

export const upkeepCost = (s: StorySave, part: FarmPart) => round(purseOf(s) * FARM_PARTS[part].cost);
/** One job on one part of the farm; without the money it goes on the slate. */
export function upkeep(s: StorySave, part: FarmPart): StorySave | null {
  if (s.farm[part] >= 100) return null;
  const cost = upkeepCost(s, part);
  return note(charge({ ...s, farm: { ...s.farm, [part]: clamp(s.farm[part] + FARM_PARTS[part].gain) } }, cost), FARM_PARTS[part].name, -cost);
}
export const insure = (s: StorySave, insured: boolean): StorySave => ({ ...s, farm: { ...s.farm, insured } });

/** A week without a race: twice the rest. */
export function restWeek(s: StorySave, horseId: string, rand: Rand = Math.random): StorySave {
  return passWeek(withCare(s, horseId, { tired: clamp(careOf(s, horseId).tired - 20) }), horseId, rand).story;
}

// ---- Health

/** Chance, 0 to 1, that the horse is hurt by what it is about to do. */
export function injuryRisk(s: StorySave, id: string, base: number): number {
  const c = careOf(s, id);
  return Math.min(0.6, (base + (c.tired / 100) * 0.2) * planOf(s).risk * (c.checked === s.week ? 0.5 : 1) * (1 + neglect(s.farm, 'clean') * 0.6));
}
export const RACE_RISK = 0.03;

function maybeHurt(s: StorySave, id: string, risk: number, rand: Rand): { story: StorySave; hurt?: InjuryKind } {
  if (careOf(s, id).injury || rand() >= risk) return { story: s };
  let left = rand();
  const kinds = Object.keys(INJURIES) as InjuryKind[];
  const hurt = kinds.find((k) => (left -= INJURIES[k].share) < 0) ?? kinds[0];
  return { story: withCare(s, id, { injury: { kind: hurt, weeks: INJURIES[hurt].weeks, treated: false } }), hurt };
}

export const checkCost = (s: StorySave) => round(purseOf(s) * CHECK);
export const treatCost = (s: StorySave, kind: InjuryKind) => round(purseOf(s) * INJURIES[kind].cost);

/** The vet looks the horse over: it recovers sooner and is less likely to get hurt this week. */
export function vetCheck(s: StorySave, id: string): StorySave | null {
  const c = careOf(s, id);
  if (c.injury || c.checked === s.week) return null;
  const cost = checkCost(s);
  return note(charge(withCare(s, id, { tired: clamp(c.tired - 15), checked: s.week }), cost), 'Veteriner muayenesi', -cost);
}

/** Half the time in the box. Without the money for it, it goes on the slate. */
export function treat(s: StorySave, id: string): StorySave | null {
  const { injury } = careOf(s, id);
  if (!injury || injury.treated) return null;
  const cost = treatCost(s, injury.kind);
  return note(charge(withCare(s, id, { injury: { ...injury, treated: true, weeks: Math.ceil(injury.weeks / 2) } }), cost), `Tedavi: ${INJURIES[injury.kind].name}`, -cost);
}

export const drillCost = (s: StorySave, drill: number) => round(purseOf(s) * DRILLS[drill].cost);
export const canDrill = (s: StorySave, id: string) => !careOf(s, id).injury && careOf(s, id).drilled !== s.week;

/** One piece of work a week for each horse. */
export function train(s: StorySave, id: string, drill: number, rand: Rand = Math.random): { story: StorySave; hurt?: InjuryKind } | null {
  if (!canDrill(s, id)) return null;
  const d = DRILLS[drill];
  const c = careOf(s, id);
  const cost = drillCost(s, drill);
  const worked = withCare(s, id, { fit: clamp(c.fit + Math.round(d.fit * planOf(s).gain)), tired: clamp(c.tired + d.tired), drilled: s.week });
  return maybeHurt(note(charge(worked, cost), `İdman: ${d.name}`, -cost), id, d.risk ? injuryRisk(s, id, d.risk) : 0, rand);
}

/** What the race is started with: breath in the tank, and km/h of form. */
export function raceShape(s: StorySave, id: string): { breath: number; form: number } {
  const c = careOf(s, id);
  return { breath: Math.round(100 - Math.max(0, c.tired - 25) * 0.25), form: ((c.fit - 50) / 50) * FIT_KMH };
}

// ---- Buying and selling

/** What a dealer gives: less than the horse cost, more for a winner, a third less while it is hurt. */
export function resaleOf(s: StorySave, id: string, wins: number): number {
  const value = priceOf(id) * RESALE * (1 + Math.min(0.45, wins * 0.03));
  return round(value * (careOf(s, id).injury ? 0.65 : 1));
}
const without = (s: StorySave, id: string): StorySave => {
  const { [id]: _gone, ...care } = s.care;
  return { ...s, care, horses: s.horses.filter((h) => h !== id) };
};
const nameOf = (id: string) => HORSES.find((h) => h.id === id)?.name ?? 'At';

/** The last horse cannot be sold, only traded; a sale gives back the right to buy another. */
export function sellHorse(s: StorySave, id: string, wins: number): StorySave | null {
  if (s.horses.length < 2 || !s.horses.includes(id) || isOwn(id)) return null;
  const price = resaleOf(s, id, wins);
  return note({ ...without(s, id), money: s.money + price, rightsUsed: s.rightsUsed - 1 }, `${nameOf(id)} satıldı`, price);
}

export const tradePrice = (s: StorySave, oldId: string, newId: string, wins: number) => priceOf(newId) - resaleOf(s, oldId, wins);
export function tradeHorse(s: StorySave, oldId: string, newId: string, wins: number): StorySave | null {
  const cost = tradePrice(s, oldId, newId, wins);
  if (!s.horses.includes(oldId) || isOwn(oldId) || s.horses.includes(newId) || s.money < cost) return null;
  const left = without(s, oldId);
  return note({ ...left, horses: [...left.horses, newId], money: s.money - cost }, `${nameOf(oldId)} gitti, ${nameOf(newId)} geldi`, -cost);
}

export const cupValue = (purse: number) => round(purse * CUP_VALUE);
/** The money of a sold cup goes to the debt first, the rest to the till. */
export function sellCup(s: StorySave, cupId: string): StorySave | null {
  const cup = s.cups.find((c) => c.id === cupId);
  if (!cup) return null;
  const sold = note({ ...s, cups: s.cups.filter((c) => c !== cup), money: s.money + cup.value, honour: clamp(s.honour - 4) }, `${cup.name} satıldı`, cup.value);
  return repay(sold, cup.value) ?? sold;
}

// ---- After a race

/** Pays everybody, tires the horse, may hurt it, and turns the page of the calendar. */
export function settleRace(s: StorySave, horseId: string, kind: 'main' | 'prep', prize: number, rand: Rand = Math.random) {
  const race = raceBill(s, kind, prize);
  const c = careOf(s, horseId);
  const risk = s.races === 0 ? 0 : injuryRisk(s, horseId, RACE_RISK);
  let next = note(charge(s, total(race)), 'Koşu giderleri ve primler', -total(race));
  next = withCare(next, horseId, { tired: clamp(c.tired + (kind === 'main' ? 30 : 24)), fit: clamp(c.fit + 4) });
  const week = passWeek(next, horseId, rand);
  const after = maybeHurt(week.story, horseId, risk, rand);
  return { story: after.story, bill: [...race, ...week.bill], hurt: after.hurt };
}

/** Riding home in the middle of a race costs what a race costs. */
export function leaveCareerRace(s: StorySave, horseId: string, kind: 'main' | 'prep', rand: Rand = Math.random): StorySave {
  const { story } = settleRace(s, horseId, kind, 0, rand);
  return { ...story, honour: clamp(story.honour - 3), news: 'Koşuyu yarıda bıraktın. Kayıt, jokey ve haftalık giderler yine de ödendi.' };
}

/** The winter: everybody rests and heals, and there is time to put the farm in order. */
export const winter = (s: StorySave): StorySave => ({ ...s, care: {}, news: '', farm: { ...s.farm, roof: Math.max(s.farm.roof, 65), clean: Math.max(s.farm.clean, 75), store: Math.max(s.farm.store, 70) } });

/** The parts of a stored story this file looks after. */
export function readYard(raw: Partial<StorySave>, derived: () => StorySave['cups']): Pick<StorySave, 'week' | 'bank' | 'shark' | 'sharkWeeks' | 'care' | 'cups' | 'plan' | 'farm' | 'ledger' | 'news'> {
  const num = (v: unknown, min = 0, max = 1e12) => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v), min, max) : min);
  const care: Record<string, HorseCare> = {};
  if (raw.care && typeof raw.care === 'object') {
    for (const [id, c] of Object.entries(raw.care)) {
      if (!c || typeof c !== 'object') continue;
      const i = c.injury;
      care[id] = {
        fit: num(c.fit, 0, 100), tired: num(c.tired, 0, 100),
        drilled: c.drilled === undefined ? undefined : num(c.drilled), checked: c.checked === undefined ? undefined : num(c.checked),
        injury: i && i.kind in INJURIES && num(i.weeks) > 0 ? { kind: i.kind, weeks: num(i.weeks, 1, 12), treated: i.treated === true } : undefined,
      };
    }
  }
  return {
    week: num(raw.week, 1), bank: num(raw.bank), shark: num(raw.shark), sharkWeeks: num(raw.sharkWeeks), care,
    cups: Array.isArray(raw.cups) ? raw.cups.filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && Number.isFinite(c.value)) : derived(),
    plan: raw.plan && raw.plan in PLANS ? raw.plan : 'steady',
    farm: raw.farm && typeof raw.farm === 'object'
      ? { roof: num(raw.farm.roof, 0, 100), clean: num(raw.farm.clean, 0, 100), store: num(raw.farm.store, 0, 100), insured: raw.farm.insured === true }
      : { ...NEW_FARM },
    ledger: Array.isArray(raw.ledger) ? raw.ledger.filter((l) => l && typeof l.text === 'string' && Number.isFinite(l.amount)).slice(0, 12) : [],
    news: typeof raw.news === 'string' ? raw.news : '',
  };
}
