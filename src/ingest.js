// PC の自動収集（tools/pc-collector.mjs）とのやりとり。合言葉（Worker の秘密情報 INGEST_TOKEN）が必要
//   POST /api/ingest/fares    取得した運賃を D1 に保存する       { now, saves: [{ origin, kind, fares }] } → { writes }
//   POST /api/ingest/run      自動収集の実行記録を残す           { ts, ms, result, error }
//   GET  /api/ingest/signals  利用者の検索による優先度の変化など  ?since=&q=&rt=
import { countingDb } from './collect.js';
import { saveFares } from './store.js';

const PC_TIMEOUT = 3 * 60e3;  // PC からの記録がこれだけ途切れたら、Worker が代わりに収集する
const MAX_SAVES = 40;         // 1 回の送信で受け付ける件数（処理時間の上限に収まるように）
const PAGE = 5000;

const json = (status, payload) => new Response(JSON.stringify(payload), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

/**
 * PC からの実行記録が直近 PC_TIMEOUT 以内にあれば true（Worker の収集を休む）。
 * 最新の 1 件だけで判断すると、Worker が 1 回でも先に動いたとき以後ずっと両方が集めてしまうので、PC の記録を探す
 */
export async function pcActive(db, now = Date.now()) {
  const rows = await db.prepare('SELECT result FROM runs WHERE ts > ? ORDER BY ts DESC LIMIT 20')
    .bind(now - PC_TIMEOUT).all().catch(() => null);
  return !!rows && (rows.results || []).some((r) => {
    try { return JSON.parse(r.result || '{}').source === 'pc'; } catch (e) { return false; }
  });
}

function authorized(request, env) {
  const want = (env.INGEST_TOKEN || '').trim();
  const got = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!want || got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

export async function handleIngest(request, env, url) {
  if (!env.DB) return json(503, { error: 'DB がありません' });
  if (!(env.INGEST_TOKEN || '').trim()) return json(503, { error: 'INGEST_TOKEN が未設定です' });
  if (!authorized(request, env)) return json(401, { error: 'unauthorized' });
  const route = url.pathname.slice('/api/ingest/'.length);
  try {
    if (route === 'fares' && request.method === 'POST') return json(200, await ingestFares(env.DB, await request.json()));
    if (route === 'run' && request.method === 'POST') return json(200, await ingestRun(env.DB, await request.json()));
    if (route === 'signals' && request.method === 'GET') return json(200, await signals(env.DB, url.searchParams));
  } catch (e) {
    return json(400, { error: String(e.message || e) });
  }
  return json(404, { error: 'not found' });
}

/** 運賃を保存し、D1 に書き込んだ行数を返す */
export async function ingestFares(db, body) {
  const saves = Array.isArray(body && body.saves) ? body.saves : [];
  if (saves.length > MAX_SAVES) throw new Error(`一度に送れるのは ${MAX_SAVES} 件までです`);
  const now = +body.now || Date.now();
  const count = { writes: 0 };
  const cdb = countingDb(db, count);
  let saved = 0;
  for (const s of saves) {
    if (!/^[A-Z]{3}$/.test(s.origin || '') || !['ow', 'rt'].includes(s.kind) || !Array.isArray(s.fares)) continue;
    await saveFares(cdb, s.origin, s.kind, s.fares.slice(0, 2000), now);
    saved++;
  }
  return { saved, writes: count.writes };
}

/** PC の実行記録を runs に残す（/api/health と、Worker が収集を休むかの判断に使う） */
export async function ingestRun(db, r) {
  const ts = +r.ts;
  if (!ts) throw new Error('ts がありません');
  const result = { ...(r.result || {}), source: 'pc' };
  await db.prepare('INSERT OR REPLACE INTO runs (ts, ms, result, error) VALUES (?, ?, ?, ?)')
    .bind(ts, +r.ms || 0, JSON.stringify(result), r.error ? String(r.error).slice(0, 500) : null).run();
  return { ok: true };
}

/**
 * PC の予定表を最新にするための情報（読み取りだけ）
 *   queue / rt: rowid が q / rt より大きい行（新しく加わった都市。初回は 0 から全部をページごとに）
 *   hot: since 以降に出発地として検索された都市の検索回数
 *   routes: since 以降に検索された路線
 *   apiUse: 直近 10 分に利用者の検索で使った API 回数
 *   lastRun: 最新の実行記録（PC を起動し直したとき、今日使った書き込み枠などを引き継ぐ）
 */
export async function signals(db, p) {
  const since = +p.get('since') || 0;
  const q = +p.get('q') || 0, rt = +p.get('rt') || 0;
  const now = Date.now();
  const [queue, rtq, hot, routes, apiUse, lastRun] = await Promise.all([
    db.prepare('SELECT rowid AS id, origin, m, priority, next_at, empty, fetched_at, hits, searched_at FROM queue WHERE rowid > ? ORDER BY rowid LIMIT ?').bind(q, PAGE).all(),
    db.prepare('SELECT rowid AS id, origin, m, priority, next_at, empty, fetched_at FROM rt_queue WHERE rowid > ? ORDER BY rowid LIMIT ?').bind(rt, PAGE).all(),
    since ? db.prepare('SELECT origin, m, hits, searched_at FROM queue WHERE hits > 0 AND searched_at > ?').bind(since).all() : { results: [] },
    db.prepare('SELECT origin, destination, kind, month, hits, searched_at, fetched_at, next_at, empty FROM route_queue WHERE searched_at > ?').bind(since).all(),
    db.prepare('SELECT minute, calls FROM api_use WHERE minute >= ?').bind(Math.floor(now / 60e3) - 10).all().catch(() => ({ results: [] })),
    db.prepare('SELECT ts, ms, result, error FROM runs ORDER BY ts DESC LIMIT 1').first().catch(() => null),
  ]);
  return {
    now, page: PAGE,
    queue: queue.results || [], rt: rtq.results || [], hot: hot.results || [],
    routes: routes.results || [], apiUse: apiUse.results || [], lastRun,
  };
}
