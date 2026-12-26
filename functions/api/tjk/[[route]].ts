interface CfPagesContext {
  request: Request;
  params: {
    route?: string | string[];
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SILK_RE = /^\d{1,8}$/;
const KEY_RE = /^[A-Za-z0-9_-]{1,32}$/;

function toYmdCompact(dateStr: string): string | null {
  if (!DATE_RE.test(dateStr)) return null;
  const [, y, m, d] = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? [];
  const month = Number(m);
  const day = Number(d);
  if (!y || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${y}${m}${d}`;
}

function jsonResponse(body: unknown, status = 200, maxAgeSec = 0): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  };
  if (maxAgeSec > 0) {
    headers['Cache-Control'] = `public, max-age=${maxAgeSec}`;
  }
  return new Response(JSON.stringify(body), { status, headers });
}

async function fetchTjkUpstream(pathFragment: string): Promise<Response> {
  const targetUrl = `https://ebayi.tjk.org/s/d/${pathFragment}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5500);

  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json, text/plain, */*',
        'User-Agent': 'Mozilla/5.0 (compatible; horsefun/1.0)',
        Referer: 'https://www.tjk.org/',
      },
    });
    if (!upstream.ok) {
      return jsonResponse({ ok: false, source: 'unavailable', error: `TJK upstream HTTP ${upstream.status}` });
    }
    const data = await upstream.json();
    return jsonResponse({ ok: true, source: 'tjk_live', data }, 200, 120);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'TJK fetch error';
    return jsonResponse({ ok: false, source: 'unavailable', error: message });
  } finally {
    clearTimeout(timeoutId);
  }
}

/** The Jockey Club's drawing of an owner's colours, passed on from our own address so the game may read its pixels. */
async function fetchSilk(id: string): Promise<Response> {
  try {
    const upstream = await fetch(`https://medya-cdn.tjk.org/formaftp/${id}.jpg`, {
      signal: AbortSignal.timeout(5500),
      headers: { Accept: 'image/*', 'User-Agent': 'Mozilla/5.0 (compatible; horsefun/1.0)', Referer: 'https://www.tjk.org/' },
    });
    if (!upstream.ok || !(upstream.headers.get('Content-Type') ?? '').startsWith('image/jpeg')) return new Response(null, { status: 404 });
    return new Response(upstream.body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*' } });
  } catch {
    return new Response(null, { status: 502 });
  }
}

export async function onRequestGet(context: CfPagesContext): Promise<Response> {
  const url = new URL(context.request.url);
  const routeParam = context.params.route;
  const endpoint = Array.isArray(routeParam) ? routeParam[0] : routeParam;

  if (endpoint === 'silk') {
    const id = (url.searchParams.get('id') ?? '').trim();
    return SILK_RE.test(id) ? fetchSilk(id) : new Response(null, { status: 400 });
  }

  const dateStr = (url.searchParams.get('date') ?? '').trim();
  const ymd = toYmdCompact(dateStr);

  if (endpoint === 'hips') {
    if (!ymd) {
      return jsonResponse({ ok: false, error: 'Geçersiz tarih formatı (YYYY-MM-DD)' }, 400);
    }
    return fetchTjkUpstream(`program/${ymd}/yarislar.json`);
  }

  const key = (url.searchParams.get('key') ?? '').trim();
  if (!ymd || !KEY_RE.test(key)) {
    return jsonResponse({ ok: false, error: 'Geçersiz tarih veya hipodrom anahtarı' }, 400);
  }

  if (endpoint === 'race') {
    return fetchTjkUpstream(`program/${ymd}/full/${encodeURIComponent(key)}.json`);
  }
  if (endpoint === 'agf') {
    return fetchTjkUpstream(`program/${ymd}/agf/${encodeURIComponent(key)}.json`);
  }
  if (endpoint === 'results') {
    return fetchTjkUpstream(`sonuclar/${ymd}/full/${encodeURIComponent(key)}.json`);
  }

  return jsonResponse({ ok: false, error: 'Bilinmeyen TJK uç noktası' }, 404);
}
