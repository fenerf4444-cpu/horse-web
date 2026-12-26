/**
 * Sends a signed bundle to Google Play: `node tools/release/play-upload.mjs <file.aab> <track>`.
 * PLAY_SERVICE_ACCOUNT_JSON holds the key of a service account that the Play Console owner has invited, see docs/play-store.md.
 */
import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const PACKAGE = 'com.horsetjk.game';
const [file, track] = process.argv.slice(2);
if (!file || !track) throw new Error('usage: play-upload.mjs <file.aab> <track>');
const account = JSON.parse(process.env.PLAY_SERVICE_ACCOUNT_JSON);

async function call(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  if (!res.ok) throw new Error(`Google Play answered ${res.status}: ${text}`);
  return JSON.parse(text);
}

const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const claim = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
  iss: account.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
})}`;
const assertion = `${claim}.${createSign('RSA-SHA256').update(claim).sign(account.private_key, 'base64url')}`;
const { access_token } = await call('https://oauth2.googleapis.com/token', {
  method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
});

const headers = { Authorization: `Bearer ${access_token}` };
const app = `androidpublisher/v3/applications/${PACKAGE}/edits`;
const api = `https://androidpublisher.googleapis.com/${app}`;
// Nothing reaches the store until the edit is committed.
const { id } = await call(api, { method: 'POST', headers });
const { versionCode } = await call(`https://androidpublisher.googleapis.com/upload/${app}/${id}/bundles?uploadType=media`, {
  method: 'POST', headers: { ...headers, 'Content-Type': 'application/octet-stream' }, body: await readFile(file),
});
const release = (status) =>
  call(`${api}/${id}/tracks/${track}`, {
    method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ track, releases: [{ status, versionCodes: [String(versionCode)] }] }),
  });
const commit = () => call(`${api}/${id}:commit`, { method: 'POST', headers });
await release('completed');
try {
  await commit();
  console.log(`Version ${versionCode} sent to the ${track} track.`);
} catch (e) {
  // Until the app has been published once, Google Play only takes drafts from outside the console.
  if (!/draft app/i.test(e.message)) throw e;
  await release('draft');
  await commit();
  console.log(`Version ${versionCode} is waiting as a draft on the ${track} track. Send it for review in the Play Console.`);
}
