import { SERVER } from '../online/identity';
import { IS_APP } from './platform';

/**
 * Counting where players stop: a name from a short list and nothing else. No id of any kind goes with it, and the server
 * only keeps a total per day and name. See public/gizlilik.html.
 */

const DAY_MS = 86_400_000;
const FIRST_KEY = 'horsefun_first_day_v1';
const HTTP = SERVER.replace(/^ws/, 'http');
/** A developer's own page is not a player. The app serves its pages from localhost too. */
const OFF = typeof window === 'undefined' || (!IS_APP && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname));

const sent = new Set<string>();

/** Each name once per visit. */
export function count(name: string) {
  if (OFF || sent.has(name)) return;
  sent.add(name);
  void fetch(`${HTTP}/olcum`, { method: 'POST', body: name, keepalive: true }).catch(() => {});
}

/** A visit, and whether it is the return a day or a week after the first one. Only the phone knows that first day. */
export function countVisit(isNew: boolean) {
  const today = Math.floor(Date.now() / DAY_MS);
  count('open');
  try {
    let first = Number(localStorage.getItem(FIRST_KEY));
    if (!first) {
      // Players from before the counting have no first day, and are left out of the returns
      first = isNew ? today : -1;
      localStorage.setItem(FIRST_KEY, String(first));
      if (isNew) count('open_new');
    }
    const days = first > 0 ? today - first : 0;
    if ((days === 1 || days === 7) && localStorage.getItem(`${FIRST_KEY}_${days}`) === null) {
      localStorage.setItem(`${FIRST_KEY}_${days}`, '1');
      count(`back_d${days}`);
    }
  } catch {
    // No storage, no returns to count
  }
}
