// Sorazu — Cloudflare Workers 版サーバー（server.py の移植）
// - 静的ファイル（index.html, css/, js/）は Workers Static Assets が配信
// - /api/prices : Travelpayouts (Aviasales) Data API の最安値データを中継（15分キャッシュ）
// - /api/status : 動作モード（実データ / デモ）
// トークンは `npx wrangler secret put TRAVELPAYOUTS_TOKEN` で設定。未設定ならデモ価格。

import { collect, enrich, noteApiUse, noteSearch, saveFares } from './store.js';
import { health, runAndRecord } from './health.js';

const API_URL ='https://api.travelpayouts.com/aviasales/v3/prices_for_dates';
const CACHE_TTL = 15 * 60;

const json = (status, payload, cache = false) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache ? `public, max-age=${CACHE_TTL}` : 'no-store',
    },
  });

// ---------- 空港データ（デモ価格用。静的アセットの js/airports.js を読む） ----------
let AIRPORTS = null;
async function loadAirports(env, url) {
  if (AIRPORTS) return AIRPORTS;
  const list = [];
  for (const file of ['/js/airports.js', '/js/airports-extra.js']) {
    const res = await env.ASSETS.fetch(new URL(file, url));
    if (!res.ok) continue;
    const body = (await res.text()).match(/`([\s\S]*)`/)[1];
    body.trim().split(/\r?\n/).filter(Boolean).forEach((line) => {
      const [code, city, , , lat, lon, region, metro] = line.trim().split('|');
      list.push({ code, city, lat: +lat, lon: +lon, region, metro: metro || code });
    });
  }
  AIRPORTS = list;
  return AIRPORTS;
}

function distKm(a, b) {
  const r = Math.PI / 180;
  const p1 = a.lat * r, p2 = b.lat * r, dp = p2 - p1, dl = (b.lon - a.lon) * r;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const DEMO_CARRIERS = {
  EA: ['NH', 'JL', 'MM', 'ZG', 'KE', 'OZ', '7C', 'CX', 'CI', 'BR', 'MU', 'UO'],
  SEA: ['SQ', 'TG', 'VN', 'PR', 'MH', 'GA', 'TR', 'AK', 'VJ', '5J'],
  SA: ['AI', 'UL', '6E'],
  ME: ['EK', 'QR', 'EY', 'TK'],
  EU: ['LH', 'AF', 'BA', 'KL', 'AY', 'LX', 'SK', 'IB', 'FR', 'U2'],
  AF: ['ET', 'KQ', 'MS', 'AT'],
  NA: ['UA', 'AA', 'DL', 'AC', 'AS', 'B6'],
  LA: ['LA', 'AV', 'CM', 'AM'],
  OC: ['QF', 'NZ', 'JQ', 'FJ', 'HA'],
};
const SHORT_HAUL_LCC = new Set(['MM', '7C', 'UO', 'FR', 'U2', 'AK', 'VJ', '5J', '6E', 'B6', 'JQ']);

// 決定的な乱数（同じ路線・日付なら同じデモ価格）
function makeRng(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) h = Math.imul(h ^ seedStr.charCodeAt(i), 16777619);
  let a = h >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    uniform: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    choice: (arr) => arr[Math.floor(next() * arr.length)],
  };
}

const DAY = 86400000;
const iso = (d) => d.toISOString().slice(0, 10);
const pad = (n) => String(n).padStart(2, '0');

function pickDate(spec, rng, earliest) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(spec)) return new Date(spec + 'T00:00:00Z');
  if (/^\d{4}-\d{2}$/.test(spec)) {
    const [y, m] = spec.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const end = new Date(Date.UTC(y, m, 0));
    const start = first > earliest ? first : earliest;
    if (start > end) return end;
    return new Date(start.getTime() + rng.int(0, Math.round((end - start) / DAY)) * DAY);
  }
  return new Date(earliest.getTime() + rng.int(7, 200) * DAY);
}

function demoPrices(q, airports) {
  const match = (code) => {
    code = (code || '').toUpperCase();
    return airports.filter((a) => a.code === code || a.metro === code);
  };
  const origins = match(q.origin);
  if (!origins.length) return { fares: [], demo: true };
  const dests = q.destination ? match(q.destination) : airports;
  const oneWay = q.one_way === 'true';
  const direct = q.direct === 'true';
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const fares = [];
  for (const o of origins) {
    for (const d of dests) {
      if (d.metro === o.metro) continue;
      const km = distKm(o, d);
      if (km < 150) continue;
      const rng = makeRng(`${o.code}${d.code}${q.departure_at || ''}${q.return_at || ''}`);
      let pool = [...new Set([...(DEMO_CARRIERS[o.region] || []), ...(DEMO_CARRIERS[d.region] || [])])];
      if (km > 5000) {
        const long = pool.filter((c) => !SHORT_HAUL_LCC.has(c));
        if (long.length) pool = long;
      }
      const n = rng.int(2, 5);
      for (let i = 0; i < n; i++) {
        const transfers = km < 2500 ? 0 : rng.choice(km > 9000 ? [0, 1, 1, 2] : [0, 0, 1]);
        if (direct && transfers) continue;
        if (transfers === 0 && km > 14000) continue;
        const base = (4000 + km * 7.5) * rng.uniform(0.7, 1.6) * (transfers === 0 ? 1.15 : 1.0);
        const price = base * (oneWay ? 1 : 1.75);
        const dep = pickDate(q.departure_at || '', rng, new Date(today.getTime() + DAY));
        const hours = km / 800 + 0.6 + transfers * rng.uniform(1.5, 5);
        const fare = {
          origin: o.metro, destination: d.metro,
          origin_airport: o.code, destination_airport: d.code,
          price: Math.round(price / 100) * 100, airline: rng.choice(pool),
          flight_number: String(rng.int(1, 999)),
          departure_at: `${iso(dep)}T${pad(rng.int(6, 23))}:${rng.choice(['00', '15', '30', '45'])}:00`,
          transfers, duration: Math.floor(hours * 60), link: '',
        };
        if (!oneWay) {
          const retSpec = q.return_at || '';
          let ret = retSpec
            ? pickDate(retSpec, rng, new Date(dep.getTime() + 2 * DAY))
            : new Date(dep.getTime() + rng.int(2, 16) * DAY);
          if (ret < dep) ret = new Date(dep.getTime() + 3 * DAY);
          fare.return_at = `${iso(ret)}T${pad(rng.int(6, 23))}:00:00`;
          fare.return_transfers = transfers;
        }
        fares.push(fare);
      }
    }
  }
  fares.sort((a, b) => a.price - b.price);
  return { fares: fares.slice(0, 3000), demo: true, currency: 'JPY' };
}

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
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
