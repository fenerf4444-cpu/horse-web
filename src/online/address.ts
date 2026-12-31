// What the address the game was opened with says. Apart from the online screen, which is only loaded when it is visited.
import { cleanCode, isCode } from './protocol';

const INVITED = 'horsetjk_invited';
const takeFromAddress = (name: string): string | null => {
  const url = new URL(location.href);
  const value = url.searchParams.get(name);
  if (value === null) return null;
  url.searchParams.delete(name);
  history.replaceState(history.state, '', url);
  return value;
};
/** What Google sent the rider back with. */
export const googleTicket = () => takeFromAddress('google');

/** Room code from an invitation link; the address is cleaned so a reload does not bring the invitation back. */
export function invitedTo(): string | null {
  try {
    // Whoever signs in with Google first leaves the page and comes back
    const code = cleanCode(takeFromAddress('oda') ?? (new URL(location.href).searchParams.has('google') ? sessionStorage.getItem(INVITED) : '') ?? '');
    if (!isCode(code)) return null;
    sessionStorage.setItem(INVITED, code);
    return code;
  } catch {
    return null;
  }
}
