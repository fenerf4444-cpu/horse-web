/**
 * Lists every clip the race caller needs, for generate.py: `npx tsx tools/spiker/jobs.ts tr > jobs.json`.
 * A second argument names a text file with one horse name per line and lists only those names.
 */
import { readFileSync } from 'node:fs';
import { HORSES } from '../../src/data/roster';
import { AnnouncerLanguage, clipOfName, clipOfNumber, clipOfPhrase, HIGHEST_NUMBER, numberWords, PHRASES, PhraseId, spokenName, TONES } from '../../src/engine/announcer/phrases';

const lang = (process.argv[2] ?? 'tr') as AnnouncerLanguage;
const list = process.argv[3];
const jobs: { key: string; text: string; tone: string; kind: string }[] = [];

const names = (all: Iterable<string>) => {
  for (const name of new Set(all)) for (const tone of ['calm', 'hot'] as const) jobs.push({ key: clipOfName(name, tone), text: spokenName(name), tone, kind: 'name' });
};

if (list) names(readFileSync(list, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));
else {
  for (const id of Object.keys(PHRASES) as PhraseId[])
    PHRASES[id][lang].forEach((text: string, i: number) => {
      for (const tone of TONES(id)) jobs.push({ key: clipOfPhrase(id, i, tone), text, tone, kind: 'phrase' });
    });
  for (let n = 1; n <= HIGHEST_NUMBER; n++) for (const tone of ['calm', 'hot'] as const) jobs.push({ key: clipOfNumber(n, tone), text: numberWords(lang, n), tone, kind: 'number' });
  // Kurdish borrows the names from the Turkish caller: it is the same voice
  if (lang !== 'ku') names(HORSES.map((h) => h.name));
}
console.log(JSON.stringify(jobs, null, 1));
