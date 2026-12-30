/**
 * Notifications on Android phones through Firebase Cloud Messaging. Off until the key of a Firebase service account has
 * been stored as FCM_SERVICE_ACCOUNT, see README.md.
 */
export interface Push {
  FCM_SERVICE_ACCOUNT?: string;
  /** Only for tests: a stand-in for Google. */
  FCM_URL?: string;
}
interface Account {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

const accountOf = (env: Push): Account | null => {
  try {
    const a = JSON.parse(env.FCM_SERVICE_ACCOUNT ?? 'null') as Account | null;
    return a?.project_id && a.client_email && a.private_key ? a : null;
  } catch {
    return null;
  }
};
export const pushReady = (env: Push) => accountOf(env) !== null;

const url64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const text64 = (value: object) => url64(new TextEncoder().encode(JSON.stringify(value)));

let pass: { for: string; token: string; until: number } | null = null;

/** Google hands out a pass for an hour against a note signed with the account's key. */
async function passOf(a: Account): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (pass && pass.for === a.client_email && pass.until > now + 120) return pass.token;
  const to = a.token_uri ?? 'https://oauth2.googleapis.com/token';
  const note = `${text64({ alg: 'RS256', typ: 'JWT' })}.${text64({ iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: to, iat: now, exp: now + 3600 })}`;
  const der = Uint8Array.from(atob(a.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signed = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(note)));
  const answer = await fetch(to, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${note}.${url64(signed)}` }) });
  if (!answer.ok) throw new Error(`pass ${answer.status}`);
  const got = (await answer.json()) as { access_token: string; expires_in: number };
  pass = { for: a.client_email, token: got.access_token, until: now + got.expires_in };
  return pass.token;
}

/** Tells one phone. False when the phone no longer has the game, so that its token can be forgotten. */
export async function tellPhone(env: Push, token: string, title: string, body: string, code: string): Promise<boolean> {
  const a = accountOf(env);
  if (!a) return true;
  try {
    const answer = await fetch(`${env.FCM_URL ?? 'https://fcm.googleapis.com'}/v1/projects/${a.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await passOf(a)}`, 'Content-Type': 'application/json' },
      // A call to race is of no use to anybody an hour later; the next one from the same room takes its place
      body: JSON.stringify({ message: { token, notification: { title, body }, data: { oda: code }, android: { priority: 'HIGH', ttl: '1200s', collapse_key: code, notification: { channel_id: 'yaris', tag: code } } } }),
    });
    if (answer.ok) return true;
    const why = await answer.text();
    if (answer.status === 401) pass = null;
    if (answer.status !== 404 && !/UNREGISTERED|SENDER_ID_MISMATCH/.test(why)) console.error('push', answer.status, why.slice(0, 300));
    return !(answer.status === 404 || /UNREGISTERED|SENDER_ID_MISMATCH/.test(why));
  } catch (error) {
    console.error('push', error);
    return true;
  }
}
