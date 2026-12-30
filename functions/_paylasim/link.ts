/**
 * Short addresses for social media: playhorsefun.pages.dev/ig, /x, /kim and so on.
 * Each one shows its own picture and title where the link is posted, then opens the game.
 */

/** Turn on once horsefun can be installed by everybody on Google Play: Android phones then go to its store page. */
const ON_GOOGLE_PLAY = false;

const SITE = 'https://playhorsefun.pages.dev';
const STORE = 'https://play.google.com/store/apps/details?id=com.horsefun.game';

interface Card {
  /** Where the link is posted, or which series it belongs to; Play Console lists installs under these names. */
  source: string;
  campaign: string;
  title: string;
  text: string;
  image: string;
}

export const CARDS = {
  ig: { source: 'instagram', campaign: 'profil', title: 'horsefun: 3D At Yarışı', text: 'Atını seç, rakibine laf at, son düzlükte bas. Ücretsiz, tarayıcıda açılır.', image: 'laf' },
  x: { source: 'x', campaign: 'profil', title: 'horsefun: 3D At Yarışı', text: 'Atını seç, rakibine laf at, son düzlükte bas. Ücretsiz, tarayıcıda açılır.', image: 'laf' },
  laf: { source: 'sosyal', campaign: 'laf-atan-atlar', title: 'Bu atlar yarışırken birbirine laf atıyor', text: '“Kaç beygir gücündesin?” “Bir. Ama tam bir!” Dizgin sende.', image: 'laf' },
  kim: { source: 'sosyal', campaign: 'kim-kazandi', title: 'Kim kazandı: 2 mi, 3 mü?', text: 'Aralarında 0,009 saniye var. Sıradaki fotofinişte sen ol.', image: 'kim' },
  pist: { source: 'sosyal', campaign: 'pistler', title: 'Balonların altında at yarışı', text: 'Kapadokya, Erzurum karı, Bodrum koyu. 17 pistte ücretsiz 3D at yarışı.', image: 'pist' },
  kosu: { source: 'sosyal', campaign: 'aksam-kosusu', title: '21.00 Koşusu: kapıda yerini al', text: 'Bu akşam aynı pistte koşuyoruz. Online Yarış’ı aç, sıraya gir.', image: 'kosu' },
} satisfies Record<string, Card>;

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function openLink(name: keyof typeof CARDS, request: Request, onGooglePlay = ON_GOOGLE_PLAY): Response {
  const card = CARDS[name];
  const toStore = onGooglePlay && /Android/i.test(request.headers.get('User-Agent') ?? '');
  const utm = `utm_source=${card.source}&utm_medium=social&utm_campaign=${card.campaign}`;
  const target = toStore ? `${STORE}&referrer=${encodeURIComponent(utm)}` : `${SITE}/`;
  const [title, text, href] = [card.title, card.text, target].map(escape);
  const image = `${SITE}/brand/link-${card.image}.jpg`;
  const html = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${text}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="horsefun">
<meta property="og:url" content="${SITE}/${name}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${text}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="robots" content="noindex">
<noscript><meta http-equiv="refresh" content="0;url=${href}"></noscript>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#081733;font:700 18px system-ui,sans-serif}a{color:#ffc21a}</style>
</head>
<body><a href="${href}">horsefun açılıyor</a><script>location.replace(${JSON.stringify(target)})</script></body>
</html>`;
  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', Vary: 'User-Agent', 'X-Content-Type-Options': 'nosniff' },
  });
}
