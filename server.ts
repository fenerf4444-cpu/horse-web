import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();

  // In-memory short TTL cache for TJK e-Bayi JSON endpoints
  const tjkCache = new Map<string, { expiresAt: number; payload: unknown }>();
  const CACHE_TTL_MS = 120_000;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const KEY_RE = /^[A-Za-z0-9_-]{1,32}$/;

  function toYmdCompact(dateStr: string): string | null {
    if (!DATE_RE.test(dateStr)) return null;
    const [, y, m, d] = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? [];
    const month = Number(m);
    const day = Number(d);
    if (!y || month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${y}${m}${d}`;
  }

  async function fetchTjkUpstream(pathFragment: string): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
    const now = Date.now();
    const cached = tjkCache.get(pathFragment);
    if (cached && cached.expiresAt > now) {
      return { ok: true, data: cached.payload };
    }

    // Strict allowlisted origin: never accept host/URL from query params
    const targetUrl = `https://ebayi.tjk.org/s/d/${pathFragment}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5500);

    try {
      const upstream = await fetch(targetUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'application/json, text/plain, */*',
          'User-Agent': 'Mozilla/5.0 (compatible; horsetjk/1.0)',
          Referer: 'https://www.tjk.org/',
        },
      });
      if (!upstream.ok) {
        return { ok: false, error: `TJK upstream HTTP ${upstream.status}` };
      }
      const data = await upstream.json();
      if (tjkCache.size > 180) {
        const firstKey = tjkCache.keys().next().value;
        if (firstKey) tjkCache.delete(firstKey);
      }
      tjkCache.set(pathFragment, { expiresAt: now + CACHE_TTL_MS, payload: data });
      return { ok: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'TJK fetch error';
      return { ok: false, error: message };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  app.get('/api/tjk/silk', async (req, res) => {
    const id = String(req.query.id ?? '').trim();
    if (!/^\d{1,8}$/.test(id)) return void res.status(400).end();
    try {
      const upstream = await fetch(`https://medya-cdn.tjk.org/formaftp/${id}.jpg`, { signal: AbortSignal.timeout(5500), headers: { Referer: 'https://www.tjk.org/' } });
      if (!upstream.ok || !(upstream.headers.get('content-type') ?? '').startsWith('image/jpeg')) return void res.status(404).end();
      res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=604800', 'Access-Control-Allow-Origin': '*' }).send(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      res.status(502).end();
    }
  });

  app.get('/api/tjk/hips', async (req, res) => {
    const dateStr = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const ymd = toYmdCompact(dateStr);
    if (!ymd) {
      res.status(400).json({ ok: false, error: 'Geçersiz tarih formatı (YYYY-MM-DD)' });
      return;
    }
    const result = await fetchTjkUpstream(`program/${ymd}/yarislar.json`);
    if (result.ok) {
      res.json({ ok: true, source: 'tjk_live', data: result.data });
    } else {
      res.json({ ok: false, source: 'unavailable', error: result.error });
    }
  });

  app.get('/api/tjk/race', async (req, res) => {
    const dateStr = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const key = typeof req.query.key === 'string' ? req.query.key.trim() : '';
    const ymd = toYmdCompact(dateStr);
    if (!ymd || !KEY_RE.test(key)) {
      res.status(400).json({ ok: false, error: 'Geçersiz tarih veya hipodrom anahtarı' });
      return;
    }
    const result = await fetchTjkUpstream(`program/${ymd}/full/${encodeURIComponent(key)}.json`);
    if (result.ok) {
      res.json({ ok: true, source: 'tjk_live', data: result.data });
    } else {
      res.json({ ok: false, source: 'unavailable', error: result.error });
    }
  });

  app.get('/api/tjk/agf', async (req, res) => {
    const dateStr = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const key = typeof req.query.key === 'string' ? req.query.key.trim() : '';
    const ymd = toYmdCompact(dateStr);
    if (!ymd || !KEY_RE.test(key)) {
      res.status(400).json({ ok: false, error: 'Geçersiz tarih veya hipodrom anahtarı' });
      return;
    }
    const result = await fetchTjkUpstream(`program/${ymd}/agf/${encodeURIComponent(key)}.json`);
    if (result.ok) {
      res.json({ ok: true, source: 'tjk_live', data: result.data });
    } else {
      res.json({ ok: false, source: 'unavailable', error: result.error });
    }
  });

  app.get('/api/tjk/results', async (req, res) => {
    const dateStr = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const key = typeof req.query.key === 'string' ? req.query.key.trim() : '';
    const ymd = toYmdCompact(dateStr);
    if (!ymd || !KEY_RE.test(key)) {
      res.status(400).json({ ok: false, error: 'Geçersiz tarih veya hipodrom anahtarı' });
      return;
    }
    const result = await fetchTjkUpstream(`sonuclar/${ymd}/full/${encodeURIComponent(key)}.json`);
    if (result.ok) {
      res.json({ ok: true, source: 'tjk_live', data: result.data });
    } else {
      res.json({ ok: false, source: 'unavailable', error: result.error });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`horsetjk server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
