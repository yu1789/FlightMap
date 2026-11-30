// Sorazu — Cloudflare Workers のサーバー
// - 静的ファイル（index.html, css/, js/）は Workers Static Assets が配信
// - /api/prices : Travelpayouts (Aviasales) Data API の最安値データを中継（15分キャッシュ）。D1 に貯めた運賃も合わせる
// - /api/status : 動作モード（実データ / デモ）
// - /api/health : 自動収集の状態（src/health.js）
// - Cron（1 分ごと）: API の空き枠で運賃を自動収集（src/store.js collect）
// トークンは `npx wrangler secret bulk .env` で設定。未設定ならデモ価格（src/demo.js）。

import { enrich, noteApiUse, noteSearch, saveFares } from './store.js';
import { collect } from './collect.js';
import { health, runAndRecord } from './health.js';
import { demoPrices, loadAirports } from './demo.js';

const API_URL = 'https://api.travelpayouts.com/aviasales/v3/prices_for_dates';
const CACHE_TTL = 15 * 60;

const json = (status, payload, cache = false) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache ? `public, max-age=${CACHE_TTL}` : 'no-store',
    },
  });

// ---------- 実データ ----------
async function fetchLive(q, unique, token) {
  const params = {
    origin: q.origin || '', destination: q.destination || '',
    departure_at: q.departure_at || '', return_at: q.return_at || '',
    one_way: q.one_way || 'true', direct: q.direct || 'false',
    currency: 'jpy', sorting: 'price', unique: unique ? 'true' : 'false',
    limit: '1000', page: '1',
  };
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const res = await fetch(`${API_URL}?${qs}`, { headers: { 'X-Access-Token': token } });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  const data = await res.json();
  if (data.success === false) throw new Error(data.error || 'API error');
  const fares = (data.data || []).map((f) => {
    const link = f.link || '';
    return { ...f, link: link.startsWith('/') ? 'https://www.aviasales.com' + link : link };
  });
  // 今の 1 分間に残っている API の回数（自動収集が利用者の分を食わないように使う）
  const rem = res.headers.get('X-Rate-Limit-Remaining');
  const lim = res.headers.get('X-Rate-Limit');
  return { fares, demo: false, currency: 'JPY', remaining: rem == null ? null : +rem, limit: lim == null ? null : +lim };
}

async function livePrices(q, token) {
  // 目的地なしのときは「目的地ごとの最安値 (unique)」も合わせる
  if (q.destination) {
    const { remaining, limit, ...r } = await fetchLive(q, false, token);
    return r;
  }
  const [a, b] = await Promise.all([fetchLive(q, true, token), fetchLive(q, false, token)]);
  const seen = new Set();
  const fares = [];
  for (const f of [...a.fares, ...b.fares]) {
    const k = [f.origin_airport, f.destination_airport, f.departure_at, f.return_at, f.airline, f.price].join('|');
    if (!seen.has(k)) { seen.add(k); fares.push(f); }
  }
  return { fares, demo: false, currency: 'JPY' };
}

// ---------- ルーティング ----------
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const token = (env.TRAVELPAYOUTS_TOKEN || '').trim();

    if (url.pathname === '/api/health') {
      const h = await health(env).catch((e) => ({ ok: false, problems: [`状態の取得に失敗: ${e.message || e}`] }));
      return json(h.ok ? 200 : 503, h);
    }

    if (url.pathname === '/api/status') {
      return json(200, { demo: !token, source: token ? 'travelpayouts' : 'demo' });
    }

    if (url.pathname === '/api/prices') {
      const q = Object.fromEntries(url.searchParams);
      if (!/^[A-Za-z]{3}$/.test(q.origin || '')) {
        return json(400, { error: 'origin は3文字のIATAコードで指定してください' });
      }
      // クエリを正規化してキャッシュキーにする
      // 出発地として検索された都市を記録（自動収集で優先する）。キャッシュに当たった検索も数える
      if (env.DB) ctx.waitUntil(noteSearch(env.DB, q).catch((e) => console.error('note failed', e)));

      const keyUrl = new URL('https://cache.sorazu/api/prices');
      Object.keys(q).sort().forEach((k) => keyUrl.searchParams.set(k, q[k]));
      const cacheKey = new Request(keyUrl.toString());
      const cache = caches.default;
      const hit = await cache.match(cacheKey);
      if (hit) return hit;

      if (env.LIMITER) {
        const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
        const { success } = await env.LIMITER.limit({ key: ip });
        if (!success) return json(429, { error: 'アクセスが集中しています。1分ほど待ってから再度お試しください' });
      }

      let payload;
      try {
        payload = token ? await livePrices(q, token) : demoPrices(q, await loadAirports(env, url));
      } catch (e) {
        return json(502, { error: `料金APIエラー: ${e.message || e}` });
      }
      if (token && env.DB) {
        // 利用者の検索で使った API の回数（自動収集の量の調整に使う）
        ctx.waitUntil(noteApiUse(env.DB, q.destination ? 1 : 2).catch(() => {}));
        const live = payload.fares;
        try {
          payload.fares = await enrich(env.DB, q, live);
        } catch (e) {
          console.error('enrich failed', e);
        }
        // 利用者の検索結果も蓄積する（応答は待たせない）
        ctx.waitUntil(saveFares(env.DB, q.origin, q.one_way === 'false' ? 'rt' : 'ow', live)
          .catch((e) => console.error('save failed', e)));
      }
      const res = json(200, payload, true);
      ctx.waitUntil(cache.put(cacheKey, res.clone()));
      return res;
    }

    return env.ASSETS.fetch(request);
  },

  // Cron Trigger（wrangler.jsonc の triggers.crons）: API の空き枠で料金データを集める
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runAndRecord(env, () => collect(env, fetchLive)));
  },
};
