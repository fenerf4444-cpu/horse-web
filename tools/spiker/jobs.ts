/**
 * Lists the clips of the race caller that are not recorded yet, in equal parts for generate.py:
 *   npx tsx tools/spiker/jobs.ts PACKS SHARDS OUT     writes OUT/<shard>.<tr|en|ku>.json
 * PACKS is the folder with tr/, en/ and ku/. What has been recorded, and in which words, is written down in PACKS/said.json,
 * so a sentence whose words or tone have changed is recorded anew.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HORSES } from '../../src/data/roster';
import { allJobs, AnnouncerLanguage, Job, jobsOfHorse } from '../../src/engine/announcer/phrases';

const [, , packs, count, out] = process.argv;
const shards = Number(count);
const saidFile = join(packs, 'said.json');
const said: Record<string, string> = existsSync(saidFile) ? JSON.parse(readFileSync(saidFile, 'utf8')) : {};
mkdirSync(out, { recursive: true });
let total = 0;
for (const lang of ['tr', 'en', 'ku'] as AnnouncerLanguage[]) {
  const jobs: Job[] = [...allJobs(lang), ...HORSES.flatMap((h) => jobsOfHorse(lang, h.fullName ?? h.name))];
  const todo = jobs.filter((j) => said[`${lang}/${j.pack}/${j.key}`] !== `${j.tone}|${j.text}`);
  total += todo.length;
  for (let shard = 0; shard < shards; shard++) writeFileSync(join(out, `${shard}.${lang}.json`), JSON.stringify(todo.filter((_, i) => i % shards === shard), null, 1));
}
console.log(`${total} clips to record`);
