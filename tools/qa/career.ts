/** `npx tsx tools/qa/career.ts` checks the money and health rules of the career and prints how a season goes for good and bad riders. */
import { CHAPTERS } from '../../src/data/story';
import {
  borrow, careOf, debtOf, injuryRisk, insure, mishapChance, strike, upkeep, leaveCareerRace, passWeek, RACE_RISK, raceShape, repay, resaleOf, restWeek, sellCup, sellHorse, settleRace, tradeHorse, train, treat, vetCheck,
} from '../../src/engine/careerStable';
import { buyHorse, nextSeason, priceOf, readStory, recordStoryRace, rightsLeft, startStory } from '../../src/engine/careerStory';
import { StorySave } from '../../src/types/game';
import { MISHAPS } from '../../src/data/yard';

let failed = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`, ok ? '' : detail); };
const never = () => 0.999;
const seeded = (seed: number) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const H = 'turbo';
const start = startStory(H);
const run = (s: StorySave, rank: number, rand = never, kind: 'main' | 'prep' = 'main') => recordStoryRace(s, { chapter: Math.min(12, s.chapter), kind }, H, rank, 1, undefined, rand);

const won = run(start, 1), last = run(start, 9);
check('a win earns money and a cup', won.story.money > start.money && won.story.cups.length === 1);
check('a bad race loses money', last.story.money < start.money && last.outcome.prize === 0, last.story.money);
check('the books balance', won.story.money === start.money + won.outcome.prize - won.outcome.bill.reduce((n, b) => n + b.amount, 0));
check('jockey and groom share the prize', won.outcome.bill.some((b) => b.label.includes('Jokey') && b.amount >= won.outcome.prize * 0.1) && won.outcome.bill.some((b) => b.label.includes('Seyis: %5')));

let broke = start;
for (let i = 0; i < 40; i++) broke = run(broke, 10).story;
check('a losing stable falls into debt but the debt has an end', debtOf(broke) > 0 && debtOf(broke) < 3 * CHAPTERS[0].purse && broke.money === 0, broke);
check('and can still race its way out', (repay({ ...broke, money: 2_000_000 })?.money ?? 0) > 0);
const lent = borrow(start, 'bank')!;
check('a loan is cash now and debt later', lent.money - start.money === lent.bank && passWeek(lent, H, never).story.bank > lent.bank);
const wait = (money: number) => { let s: StorySave = { ...borrow(won.story, 'shark')!, money }; for (let i = 0; i < 6; i++) s = passWeek(s, H, never).story; return s; };
check('Rıza takes a cup when he has waited long enough', wait(0).cups.length === 0, wait(0));
check('but leaves it when there is cash to pay him', wait(900_000).cups.length === 1 && wait(900_000).shark === 0, wait(900_000));
const owing = { ...won.story, money: 0, bank: 30_000 };
const paid = sellCup(owing, owing.cups[0].id)!;
check('a sold cup pays the debt first', paid.bank === 0 && paid.money === owing.cups[0].value - 30_000 && !paid.cups.length);

const worked = train(start, H, 1, never)!.story;
check('training costs money and builds shape, once a week', worked.money < start.money && careOf(worked, H).fit > 50 && train(worked, H, 0, never) === null);
const hurt = settleRace({ ...start, races: 3 }, H, 'main', 0, () => 0).story;
check('a horse can be hurt in a race', Boolean(careOf(hurt, H).injury));
const inj: StorySave = { ...start, care: { [H]: { fit: 50, tired: 0, injury: { kind: 'tendon', weeks: 6, treated: false } } } };
const cured = treat(inj, H)!;
check('treatment costs money and halves the time', cured.money + debtOf(cured) !== inj.money && careOf(cured, H).injury!.weeks === 3 && treat(cured, H) === null);
let box = cured;
for (let i = 0; i < 3; i++) box = restWeek(box, H, never);
check('and then the horse is well again', !careOf(box, H).injury && box.news.includes('iyileşti'));
check('an injured horse does not train', train(inj, H, 0) === null && vetCheck(inj, H) === null);
check('the vet lowers the risk', injuryRisk(vetCheck(start, H)!, H, RACE_RISK) < injuryRisk(start, H, RACE_RISK));
check('a rested horse starts as before', raceShape(start, H).breath === 100 && raceShape(start, H).form === 0);

const rich: StorySave = { ...start, money: 9_000_000, wins: 3 };
const two = buyHorse(rich, 'karayel')!;
const sold = sellHorse(two, H, 0)!;
check('a sold horse brings money and the right to buy again', sold.horses.join() === 'karayel' && sold.money > two.money && rightsLeft(sold) === 1);
check('no horse is worth more second hand', resaleOf(start, H, 999) < priceOf(H));
check('the last horse is only traded', sellHorse(start, H, 0) === null && tradeHorse(rich, H, 'karayel', 0)!.horses.join() === 'karayel');
check('giving up a race costs money', leaveCareerRace(start, H, 'main', never).money < start.money);
check('the winter heals', !careOf(nextSeason(inj), H).injury);

check('a save survives the round trip', JSON.stringify(readStory(JSON.parse(JSON.stringify(sold)))) === JSON.stringify(JSON.parse(JSON.stringify(sold))));
const old = { season: 1, chapter: 3, horses: [H], money: 500_000, wins: 1, races: 2, rightsUsed: 0, results: { 1: 1, 2: 3 }, heard: 2, honour: 60, choices: {}, duels: [1, 1] };
const read = readStory(old)!;
check('an older career opens with its money and its cup', read.money === 500_000 && read.cups.length === 1 && read.week === 1 && debtOf(read) === 0, read);
check('nonsense in a save is ignored', readStory({ ...old, bank: 'x', care: { turbo: { fit: 1e9, injury: { kind: 'zz', weeks: 3 } } }, cups: 5, plan: 'q', ledger: {}, sharkWeeks: NaN })?.plan === 'steady');

const bare: StorySave = { ...start, farm: { roof: 0, clean: 0, store: 0, insured: false } };
check('a neglected farm invites trouble and injuries', mishapChance(bare) > mishapChance(start) * 4 && injuryRisk(bare, H, RACE_RISK) > injuryRisk(start, H, RACE_RISK));
const fixed = upkeep(bare, 'roof')!;
check('upkeep costs money and mends', fixed.farm.roof === 40 && fixed.money < bare.money);
const fire = MISHAPS.find((m) => m.insured)!;
check('insurance gives most of a loss back', strike(insure(start, true), H, fire).money > strike(start, H, fire).money);
const yearOld = passWeek({ ...bare, week: 10 }, H, () => 0).story;
check('trouble is told', yearOld.news.length > 0 && JSON.stringify(readStory(JSON.parse(JSON.stringify(yearOld)))!.farm) === JSON.stringify(yearOld.farm));

/** Rider → chance of each place; the manager sees to the horse sensibly. */
const PLACES: Record<string, number[]> = { iyi: [0.35, 0.25, 0.2, 0.1, 0.1], orta: [0.12, 0.18, 0.2, 0.2, 0.3], kötü: [0.02, 0.05, 0.1, 0.18, 0.65] };
for (const [name, odds] of Object.entries(PLACES)) {
  for (const care of [true, false]) {
    let money = 0, debt = 0, injuries = 0, weeks = 0, chapter = 0;
    const N = 300;
    for (let n = 0; n < N; n++) {
      const rand = seeded(n * 7919 + 13);
      let s = startStory(H), races = 0;
      while (races < 24 && s.chapter <= 12) {
        const c = careOf(s, H);
        if (c.injury) { if (!c.injury.treated) s = treat(s, H)!; s = restWeek(s, H, rand); continue; }
        if (care) {
          for (const part of ['roof', 'clean', 'store'] as const) if (s.farm[part] < 45) s = upkeep(s, part) ?? s;
          s = train(s, H, c.tired > 25 ? 2 : 0, rand)?.story ?? s;
          if (careOf(s, H).injury) continue;
          if (careOf(s, H).tired > 45) { s = restWeek(s, H, rand); continue; }
        }
        let left = rand(), rank = odds.findIndex((o) => (left -= o) < 0) + 1;
        if (rank < 1) rank = 5;
        if (rank === 5) rank = 5 + Math.floor(rand() * 6);
        const r = run(s, rank, rand);
        s = r.story; races++;
        if (r.outcome.hurt) injuries++;
        if (debtOf(s)) s = repay(s) ?? s;
      }
      money += s.money; debt += debtOf(s); weeks += s.week; chapter += s.chapter;
      if (!Number.isFinite(s.money) || s.money < 0) check('money stays a number', false, s);
    }
    const k = (v: number) => `${Math.round(v / N / 1000)}k`;
    console.log(`${name.padEnd(5)} ${care ? 'bakımlı ' : 'bakımsız'} kasa ${k(money)}, borç ${k(debt)}, bölüm ${(chapter / N).toFixed(1)}, hafta ${(weeks / N).toFixed(0)}, yarışta sakatlık ${(injuries / N).toFixed(1)}`);
  }
}
process.exit(failed ? 1 : 0);
