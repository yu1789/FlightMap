// Sorazu — Cloudflare Workers のサーバー
// - 静的ファイル（index.html, css/, js/）は Workers Static Assets が配信
// - /api/prices : Travelpayouts (Aviasales) Data API の最安値データを中継（15分キャッシュ）。D1 に貯めた運賃も合わせる
// - /api/status : 動作モード（実データ / デモ）
// - /api/health : 自動収集の状態（src/health.js）
// - Cron（1 分ごと）: API の空き枠で運賃を自動収集（src/store.js collect）
// トークンは `npx wrangler secret bulk .env` で設定。未設定ならデモ価格（src/demo.js）。

import { enrich, noteApiUse, noteSearch, saveFares } from './store.js';
import { cleanup, collect, rejected } from './collect.js';
import { fetchLive } from './api.js';
import { handleIngest, pcActive } from './ingest.js';
import { health, runAndRecord } from './health.js';
import { demoPrices, loadAirports } from './demo.js';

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

    // このPCの自動収集からの運賃・実行記録の受け取り（src/ingest.js）
    if (url.pathname.startsWith('/api/ingest/')) return handleIngest(request, env, url);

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
        // 400 は「その路線・日付のデータが無い」ことが多い（就航していない空港など）ので、エラーにせず貯めた運賃だけを返す
        if (!rejected(e)) return json(502, { error: `料金APIエラー: ${e.message || e}` });
        payload = { fares: [], demo: false, currency: 'JPY' };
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

  // Cron Trigger（wrangler.jsonc の triggers.crons）: API の空き枠で料金データを集める。
  // ふだんは PC の自動収集（tools/pc-collector.mjs）が集めるので、PC が動いていれば何もしない（片付けだけ）。
  // PC からの記録が途切れたら、代わりにここで集める
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      const now = Date.now();
      if (env.DB) await cleanup(env.DB, now).catch((e) => console.error('cleanup failed', e));
      if (env.DB && await pcActive(env.DB, now)) return;
      await runAndRecord(env, () => collect(env, fetchLive));
    })());
  },
};
