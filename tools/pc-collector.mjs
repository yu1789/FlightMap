// このPCで動かす自動収集。
//   node tools/pc-collector.mjs          1 分ごとに動き続ける（毎分 30 秒に開始）
//   node tools/pc-collector.mjs --once   1 回だけ動かして終わる
//
// 収集予定表を PC のデータベース（data/collector.sqlite）に置き、料金 API から取得した運賃だけを
// サイト（/api/ingest）に送る。予定表の更新が Cloudflare D1 の書き込み枠を使わないぶん、多く集められる。
// 収集の進め方（何をいくつ取るか）はサイトと同じ src/collect.js を使う。
// .env に TRAVELPAYOUTS_TOKEN と INGEST_TOKEN が必要。PC が止まると、サイト側（Cron）が代わりに集める。
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collect, cleanup } from '../src/collect.js';
import { fetchLive } from '../src/api.js';
import { runAndRecord } from '../src/health.js';
import { migrate, openD1 } from './sqlite-d1.mjs';

const ROOT = new URL('../', import.meta.url);
try { process.loadEnvFile(new URL('.env', ROOT)); } catch (e) { /* 環境変数で渡す場合 */ }
const BASE = (process.env.SORAZU_URL || 'https://sorazu.sorazu.workers.dev').replace(/\/$/, '');
const INGEST_TOKEN = (process.env.INGEST_TOKEN || '').trim();
const SEND_CHUNK = 40;        // 1 回の送信に入れる件数（/api/ingest/fares の上限）
const SEND_PER_TICK = 30;     // 1 回の実行で送る回数の上限（たまった分は次の回に）

const log = (...a) => console.log(new Date().toISOString(), ...a);

// --log: 画面ではなく data/collector.log に書く（タスク スケジューラから動かすとき用）。5MB を超えたら .old に回す
if (process.argv.includes('--log')) {
  const file = fileURLToPath(new URL('data/collector.log', ROOT));
  mkdirSync(new URL('data/', ROOT), { recursive: true });
  const write = (...a) => {
    try { if (statSync(file).size > 5e6) renameSync(file, file + '.old'); } catch (e) { /* まだ無い */ }
    appendFileSync(file, a.map((x) => (typeof x === 'string' ? x : x instanceof Error ? x.stack : JSON.stringify(x))).join(' ') + '\n');
  };
  console.log = write;
  console.error = write;
}

/** wrangler.jsonc の vars（サイトと同じ設定）を読む。PC 用の上書きは PC_ で始まる環境変数 */
function loadVars() {
  const text = readFileSync(new URL('wrangler.jsonc', ROOT), 'utf8');
  let out = '', inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) { out += c; if (c === '\\') out += text[++i]; else if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; out += '\n'; continue; }
    out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1')).vars || {};
}

// データベースの置き場所（試験用に PC_DATA_DIR で変えられる）
const DATA = process.env.PC_DATA_DIR ? pathToFileURL(resolve(process.env.PC_DATA_DIR) + sep) : new URL('data/', ROOT);
mkdirSync(DATA, { recursive: true });
const db = openD1(new URL('collector.sqlite', DATA));
migrate(db, new URL('migrations/', ROOT));
db.raw.exec(`
  CREATE TABLE IF NOT EXISTS pending (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sync_state (k TEXT PRIMARY KEY, v INTEGER NOT NULL);
`);

const env = {
  ...loadVars(),
  // PC は 1 回の通信数・処理時間の制限が無いので、上限は API と D1 の書き込み枠で決まる
  COLLECT_MAX: process.env.PC_COLLECT_MAX || '300',
  COLLECT_PARALLEL: process.env.PC_COLLECT_PARALLEL || '8',
  TRAVELPAYOUTS_TOKEN: process.env.TRAVELPAYOUTS_TOKEN || '',
  DB: db,
};

const api = async (path, init = {}) => {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { Authorization: `Bearer ${INGEST_TOKEN}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(30e3),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`${path}: HTTP ${res.status} ${body.error || ''}`), { status: res.status });
  return body;
};

// ---------- サイトから、利用者の検索による優先度の変化などを受け取る ----------
const getState = (k) => (db.raw.prepare('SELECT v FROM sync_state WHERE k = ?').get(k) || { v: 0 }).v;
const setState = (k, v) => db.raw.prepare('INSERT OR REPLACE INTO sync_state (k, v) VALUES (?, ?)').run(k, v);

export async function syncSignals() {
  let q = getState('q'), rt = getState('rt');
  const since = getState('since');
  const R = db.raw;
  const upQueue = R.prepare(`INSERT INTO queue (origin, m, priority, next_at, empty, fetched_at, hits, searched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (origin, m) DO UPDATE SET priority = excluded.priority, hits = MAX(queue.hits, excluded.hits),
      searched_at = MAX(COALESCE(queue.searched_at, 0), COALESCE(excluded.searched_at, 0)),
      next_at = MAX(queue.next_at, excluded.next_at), fetched_at = NULLIF(MAX(COALESCE(queue.fetched_at, 0), COALESCE(excluded.fetched_at, 0)), 0)`);
  const upRt = R.prepare(`INSERT INTO rt_queue (origin, m, priority, next_at, empty, fetched_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (origin, m) DO UPDATE SET priority = excluded.priority, next_at = MAX(rt_queue.next_at, excluded.next_at),
      fetched_at = NULLIF(MAX(COALESCE(rt_queue.fetched_at, 0), COALESCE(excluded.fetched_at, 0)), 0)`);
  const upHot = R.prepare('UPDATE queue SET hits = MAX(hits, ?), searched_at = MAX(COALESCE(searched_at, 0), ?) WHERE origin = ? AND m = ?');
  const upRoute = R.prepare(`INSERT INTO route_queue (origin, destination, kind, month, hits, searched_at, fetched_at, next_at, empty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (origin, destination, kind, month) DO UPDATE SET hits = MAX(route_queue.hits, excluded.hits),
      searched_at = MAX(route_queue.searched_at, excluded.searched_at), next_at = MAX(route_queue.next_at, excluded.next_at)`);
  const upUse = R.prepare('INSERT OR REPLACE INTO api_use (minute, calls) VALUES (?, ?)');
  let pages = 0, n = { queue: 0, rt: 0, hot: 0, routes: 0 };
  for (;;) {
    const s = await api(`/api/ingest/signals?since=${since}&q=${q}&rt=${rt}`);
    R.exec('BEGIN');
    try {
      for (const r of s.queue) upQueue.run(r.origin, r.m, r.priority, r.next_at, r.empty, r.fetched_at, r.hits, r.searched_at);
      for (const r of s.rt) upRt.run(r.origin, r.m, r.priority, r.next_at, r.empty, r.fetched_at);
      if (pages === 0) {
        for (const r of s.hot) upHot.run(r.hits, r.searched_at, r.origin, r.m);
        for (const r of s.routes) upRoute.run(r.origin, r.destination, r.kind, r.month, r.hits, r.searched_at, r.fetched_at, r.next_at, r.empty);
        for (const r of s.apiUse) upUse.run(r.minute, r.calls);
      }
      if (s.queue.length) q = s.queue.at(-1).id;
      if (s.rt.length) rt = s.rt.at(-1).id;
      setState('q', q); setState('rt', rt);
      R.exec('COMMIT');
    } catch (e) {
      R.exec('ROLLBACK');
      throw e;
    }
    n.queue += s.queue.length; n.rt += s.rt.length; n.hot += pages ? 0 : s.hot.length; n.routes += pages ? 0 : s.routes.length;
    pages++;
    if (s.queue.length < s.page && s.rt.length < s.page) { setState('since', s.now - 120e3); break; }
  }
  return n;
}

// ---------- 取得した運賃を、ためてから送る ----------
// 保存されるのは「目的地・月ごとの最安」なので、それ以外は送らない（送る量と Worker の処理を減らす）
export function reduceFares(fares) {
  const best = new Map();
  for (const f of fares) {
    const key = `${f.destination_airport || f.destination}|${(f.departure_at || '').slice(0, 7)}`;
    if (!f.price || !f.departure_at) continue;
    if (!best.has(key) || +f.price < +best.get(key).price) best.set(key, f);
  }
  return [...best.values()];
}

let buffer = [];
const save = async (origin, kind, fares) => { buffer.push({ origin, kind, fares: reduceFares(fares) }); };

/** ためた運賃を送信待ちに入れ、送れる分を送る。D1 に書き込まれた行数を返す */
async function flush() {
  const now = Date.now();
  const ins = db.raw.prepare('INSERT INTO pending (body, created) VALUES (?, ?)');
  for (let i = 0; i < buffer.length; i += SEND_CHUNK) ins.run(JSON.stringify({ now, saves: buffer.slice(i, i + SEND_CHUNK) }), now);
  buffer = [];
  return sendPending();
}

async function sendPending() {
  let writes = 0;
  const rows = db.raw.prepare('SELECT id, body FROM pending ORDER BY id LIMIT ?').all(SEND_PER_TICK);
  for (const r of rows) {
    try {
      const res = await api('/api/ingest/fares', { method: 'POST', body: r.body });
      writes += res.writes || 0;
      db.raw.prepare('DELETE FROM pending WHERE id = ?').run(r.id);
    } catch (e) {
      // 中身の問題（400）は送り直しても同じなので捨てる。それ以外は次の回に送り直す
      if (e.status === 400) { log('送信できない運賃を破棄', e.message); db.raw.prepare('DELETE FROM pending WHERE id = ?').run(r.id); continue; }
      log('運賃の送信に失敗（次の回に再送）', e.message);
      break;
    }
  }
  return writes;
}

// ---------- 1 回分 ----------
export async function tick() {
  try {
    const n = await syncSignals();
    if (n.queue || n.rt || n.hot || n.routes) log('予定表を更新', JSON.stringify(n));
  } catch (e) {
    log('予定表の更新に失敗（手元の予定表で続ける）', e.message);
  }
  await cleanup(db).catch((e) => log('片付けに失敗', e.message));
  const r = await runAndRecord(env, () => collect(env, fetchLive, { source: 'pc', save, flush }));
  // 進み具合（/api/health に出す）
  const q = db.raw.prepare('SELECT COUNT(*) AS jobs, SUM(fetched_at IS NOT NULL) AS fetched, SUM(fetched_at > ?) AS h FROM queue').get(Date.now() - 3600e3);
  const pending = db.raw.prepare('SELECT COUNT(*) AS n FROM pending').get().n;
  const result = r.result && { ...r.result, queue: { jobs: q.jobs, fetched: q.fetched || 0, fetchedLastHour: q.h || 0 }, pending };
  try {
    await api('/api/ingest/run', { method: 'POST', body: JSON.stringify({ ts: r.ts, ms: r.ms, result, error: r.error }) });
  } catch (e) {
    log('実行記録の送信に失敗', e.message);
  }
  return { ...r, result };
}

// ---------- 起動 ----------
const isMain = !!process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  if (!env.TRAVELPAYOUTS_TOKEN || !INGEST_TOKEN) {
    console.error('.env に TRAVELPAYOUTS_TOKEN と INGEST_TOKEN を設定してください');
    process.exit(1);
  }
  log(`自動収集を開始します（送信先 ${BASE}）`);
  if (process.argv.includes('--once')) {
    await tick();
    process.exit(0);
  }
  for (;;) {
    // 毎分 30 秒に開始（サイトの Cron は 0 秒なので、重ならないように）
    const wait = (90e3 - (Date.now() % 60e3)) % 60e3 || 60e3;
    await new Promise((r) => setTimeout(r, wait));
    await tick().catch((e) => log('実行に失敗', e.stack || e.message));
  }
}
