import type { League } from './league';

/**
 * Signing in with Google, so that a username comes back on a new phone without its code. Works in the browser and in the
 * Android app alike: the game opens /google, Google sends the rider to /google/back, and from there it goes back into the
 * game with a ticket. Switched on by storing GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, see README.md.
 * Google is only asked for the number of the account (scope `openid`), not for a name or an address.
 */
export interface Google {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Only for tests: a stand-in for Google. */
  GOOGLE_TOKEN_URL?: string;
}
interface Env extends Google {
  LEAGUE: DurableObjectNamespace<League>;
}

const APP = 'app';
const APP_LINK = 'horsefun://google';

export const googleReady = (env: Google) => !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET;
const allowed = (to: string, origins: RegExp[]) => to === APP || (/^https?:/.test(to) && origins.some((o) => o.test(to)));
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });

/** `proof` is the hash of a secret the phone keeps: whoever else gets hold of the ticket cannot use it. */
export function googleStart(url: URL, env: Env, origins: RegExp[]): Response {
  const proof = url.searchParams.get('proof') ?? '';
  const to = url.searchParams.get('to') ?? '';
  if (!googleReady(env) || !/^[0-9a-f]{32}$/.test(proof) || !allowed(to, origins)) return new Response('Not available', { status: 404 });
  const ask = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  ask.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: `${url.origin}/google/back`, response_type: 'code', scope: 'openid', prompt: 'select_account', state: `${proof} ${to}`,
  }).toString();
  return redirect(ask.href);
}

export async function googleReturn(url: URL, env: Env, origins: RegExp[]): Promise<Response> {
  const [proof, to] = (url.searchParams.get('state') ?? '').split(' ');
  if (!googleReady(env) || !/^[0-9a-f]{32}$/.test(proof) || !allowed(to ?? '', origins)) return new Response('Not available', { status: 404 });
  const code = url.searchParams.get('code');
  const account = code && (await accountOf(code, `${url.origin}/google/back`, env));
  const ticket = account ? await env.LEAGUE.getByName('league').ticket(proof, account) : 'no';
  if (to !== APP) return redirect(`${to}/?google=${ticket}`);
  // Browsers only open an app from a tap
  return new Response(
    `<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>horsefun</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:20px;padding:24px;text-align:center;font:700 19px/1.4 system-ui;color:#14213d;background:#dfeafa}a{padding:18px 28px;border-radius:18px;background:#ffc52e;color:inherit;text-decoration:none;font-size:22px}</style>
<p>${account ? 'Google ile giriş tamam.' : 'Google ile giriş olmadı.'}</p><a href="${APP_LINK}?google=${ticket}">Oyuna dön</a></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } }
  );
}

/** The number Google knows the rider by. The token comes straight from Google over TLS, so its signature need not be checked. */
async function accountOf(code: string, redirectUri: string, env: Google): Promise<string | null> {
  try {
    const answer = await fetch(env.GOOGLE_TOKEN_URL ?? 'https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
    });
    if (!answer.ok) return null;
    const { id_token } = (await answer.json()) as { id_token: string };
    const claims = JSON.parse(atob(id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { iss: string; aud: string; sub: string; exp: number };
    const good = /^(https:\/\/)?accounts\.google\.com$/.test(claims.iss) && claims.aud === env.GOOGLE_CLIENT_ID && claims.exp * 1000 > Date.now();
    return good && claims.sub ? claims.sub : null;
  } catch (error) {
    console.error('google', error);
    return null;
  }
}
