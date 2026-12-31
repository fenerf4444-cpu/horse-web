/**
 * Which horses of the coming live races has the caller not learnt yet?
 *   npx tsx tools/spiker/daily.ts list KNOWN SHARDS OUT   job lists OUT/<shard>.<tr|en>.json for generate.py
 *   npx tsx tools/spiker/daily.ts keep KNOWN              drops from KNOWN the horses nobody has needed for weeks
 * KNOWN is a checkout of the branch spiker-names: one pack per horse in tr/ and en/, and seen.json with the last day it was needed.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fullHorse } from '../../src/data/names';
import { HORSES } from '../../src/data/roster';
import { CallId, DAILY_CALLS, jobsOfHorse, packOfHorse } from '../../src/engine/announcer/phrases';
import { FALLBACK_HORSE_NAMES_ARAP, FALLBACK_HORSE_NAMES_ING, fetchDailyHippodromes, fetchHippodromeProgram, findKnownTurkishHippodromeId } from '../../src/engine/TjkDataService';

const KEEP_DAYS = 21;
const VOICES = ['tr', 'en'] as const;
/** Horses that run abroad are only presented by name. */
const PRESENTED: CallId[] = ['meet', 'wins', 'won'];
const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

// The service was written for the page and looks for its window
(globalThis as Record<string, unknown>).window ??= globalThis;

const [, , mode, known, ...rest] = process.argv;
const seenFile = join(known, 'seen.json');
const seen: Record<string, string> = existsSync(seenFile) ? JSON.parse(readFileSync(seenFile, 'utf8')) : {};
const always = [...FALLBACK_HORSE_NAMES_ING, ...FALLBACK_HORSE_NAMES_ARAP].map(fullHorse);

if (mode === 'keep') {
  const oldest = day(-KEEP_DAYS);
  const live = new Set(
    [...always, ...Object.keys(seen).filter((n) => seen[n] >= oldest)].map((n) => `${packOfHorse(n)}.pak`)
  );
  for (const v of VOICES) {
    if (!existsSync(join(known, v))) continue;
    for (const f of readdirSync(join(known, v))) if (!live.has(f)) rmSync(join(known, v, f));
  }
  writeFileSync(seenFile, JSON.stringify(Object.fromEntries(Object.entries(seen).filter(([, d]) => d >= oldest))));
} else {
  const shards = Number(rest[0]);
  const out = rest[1];
  const home: string[] = [];
  const abroad: string[] = [];
  for (const date of [day(0), day(1)]) {
    const { source, hippodromes } = await fetchDailyHippodromes(date);
    if (source !== 'tjk_live') continue;
    for (const h of hippodromes) {
      const program = await fetchHippodromeProgram(date, h);
      if (program.source !== 'tjk_live') continue;
      (findKnownTurkishHippodromeId(h.name || h.key) ? home : abroad).push(...program.races.flatMap((r) => r.runners.map((x) => x.horse.fullName ?? x.horse.name)));
    }
  }
  const packed = new Set(HORSES.map((h) => h.fullName ?? h.name));
  // Turkish races first: when the time runs out it is the others that go by their number
  const names = [...new Set([...home, ...always, ...abroad])].filter((n) => n && !packed.has(n));
  const foreign = new Set(abroad.filter((n) => !home.includes(n)));
  for (const n of names) seen[n] = day(1);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'seen.json'), JSON.stringify(seen));
  let total = 0;
  for (let shard = 0; shard < shards; shard++)
    for (const v of VOICES) {
      const jobs = names
        .filter((n, i) => i % shards === shard && !existsSync(join(known, v, `${packOfHorse(n)}.pak`)))
        // English is spoken by few: the presentation will do
        .flatMap((n) => jobsOfHorse(v, n, v === 'tr' && !foreign.has(n) ? DAILY_CALLS : PRESENTED).filter((j) => !j.key.includes('~')));
      total += jobs.length;
      writeFileSync(join(out, `${shard}.${v}.json`), JSON.stringify(jobs));
    }
  console.log(`${names.length} names (${new Set(home).size} from Turkish races), ${total} clips to speak`);
}
