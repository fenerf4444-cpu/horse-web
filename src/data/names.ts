/**
 * Horses and people appear under short nicknames, from the roster and from the live programme alike.
 * Horses: "Karayel" is Karay, "Bold Pilot" is BolPil. People: "Halis Karataş" is H. Kar.
 * Only the race caller says a horse's name in full.
 * To change how names look, change these two functions; the data behind them stays as it came.
 */
const RUDE = /s[iı]k|g[öo]t|am[cı]|p[iı]ç|yar[ra]|oros|kah|fuc|cun|dic|nig|fag|ass|tit|cum|sex/i;

/** The programme writes in capitals and leaves the dot off foreign names: LIVERMORE is Livermore, YILDIZ is Yıldız. */
function cased(word: string): string {
  const foreign = /[WQX]|TH|SH|CK|EE|OO/.test(word) || (/[EÖÜ]/.test(word) && !/İ/.test(word));
  const rest = word.slice(1);
  return word.charAt(0).toLocaleUpperCase('tr-TR') + (foreign ? rest.replace(/I/g, 'i') : rest).toLocaleLowerCase('tr-TR');
}
const words = (name: string) =>
  name
    .replace(/\(.*?\)/g, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map(cased);

export function shortHorse(name: string): string {
  const all = words(name);
  if (all.length === 0) return name.trim();
  // A leading article or initial says nothing about the horse
  const telling = all.filter((w) => w.length > 2);
  const parts = telling.length ? telling : all;
  const initials = all.map((w) => w[0]).join('');
  if (parts.length > 1) {
    const joined = parts[0].slice(0, 3) + parts[parts.length - 1].slice(0, 3);
    return RUDE.test(joined) ? initials : joined;
  }
  const [word] = parts;
  const short = word.slice(0, word.length > 6 ? 5 : Math.max(3, word.length - 1));
  return RUDE.test(short) ? word : short;
}

/** The whole name as it is spoken. */
export const fullHorse = (name: string) => words(name).join(' ') || name.trim();

export function shortPerson(name: string): string {
  const all = words(name).filter((w) => !/^(jr|sr)$/i.test(w));
  if (all.length < 2) return all.length ? all[0].slice(0, 4) : name.trim();
  const surname = all[all.length - 1].slice(0, 3);
  return `${all[0][0]}. ${RUDE.test(surname) ? surname[0] + '.' : surname}`;
}
