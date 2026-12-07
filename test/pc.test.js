// PC の自動収集と、サイト側の受付（/api/ingest）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleIngest, pcActive } from '../src/ingest.js';
import { collect } from '../src/collect.js';
import { migrate, openD1 } from '../tools/sqlite-d1.mjs';

const MIGRATIONS = new URL('../migrations/', import.meta.url);
const freshDb = () => { const db = openD1(':memory:'); migrate(db, MIGRATIONS); return db; };
const req = (path, { token = 'secret', method = 'GET', body } = {}) => {
  const url = new URL('https://x' + path);
  return [new Request(url, { method, body: body && JSON.stringify(body), headers: token ? { Authorization: `Bearer ${token}` } : {} }), url];
};
const call = ([request, url], env) => handleIngest(request, env, url);
const fare = (dest, price, day = '10') => ({ origin: 'TYO', origin_airport: 'HND', destination: dest, destination_airport: dest, price, departure_at: `2027-02-${day}T10:00:00+09:00`, airline: 'JL' });

test('受付は合言葉が無いと断る', async () => {
  const db = freshDb();
  const env = { DB: db, INGEST_TOKEN: 'secret' };
  assert.equal((await call(req('/api/ingest/signals', { token: '' }), env)).status, 401);
  assert.equal((await call(req('/api/ingest/signals', { token: 'wrong!' }), env)).status, 401);
  assert.equal((await call(req('/api/ingest/signals'), { DB: db })).status, 503); // 合言葉が未設定なら無効
  assert.equal((await call(req('/api/ingest/signals'), env)).status, 200);
});

test('運賃を受け取って D1 に保存し、書き込み行数を返す', async () => {
  const db = freshDb();
  const env = { DB: db, INGEST_TOKEN: 'secret' };
  const res = await call(req('/api/ingest/fares', { method: 'POST', body: {
    now: Date.UTC(2026, 11, 1), saves: [{ origin: 'TYO', kind: 'ow', fares: [fare('ICN', 20000), fare('TPE', 25000)] }, { origin: 'bad', kind: 'ow', fares: [] }],
  } }), env);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.saved, 1);
  assert.ok(body.writes >= 2, JSON.stringify(body));
  const row = db.raw.prepare("SELECT data FROM fares WHERE origin = 'TYO' AND kind = 'ow' AND month = '2027-02'").get();
  assert.equal(JSON.parse(row.data).ICN.p, 20000);
});

test('PC の実行記録が新しいあいだは、サイト側の収集を休む', async () => {
  const db = freshDb();
  const env = { DB: db, INGEST_TOKEN: 'secret' };
  const now = Date.now();
  assert.equal(await pcActive(db, now), false);
  await call(req('/api/ingest/run', { method: 'POST', body: { ts: now - 60e3, ms: 900, result: { done: 3 } } }), env);
  assert.equal(await pcActive(db, now), true);
  assert.equal(await pcActive(db, now + 5 * 60e3), false); // 途切れたら再開
  // Worker の記録が後にあっても、PC の記録が新しければ休んだまま
  db.raw.prepare('INSERT INTO runs (ts, ms, result) VALUES (?, ?, ?)').run(now - 30e3, 900, JSON.stringify({ source: 'worker' }));
  assert.equal(await pcActive(db, now), true);
  const r = JSON.parse(db.raw.prepare('SELECT result FROM runs').get().result);
  assert.equal(r.source, 'pc');
});

test('予定表の情報を渡す（新しい都市・検索された路線）', async () => {
  const db = freshDb();
  const env = { DB: db, INGEST_TOKEN: 'secret' };
  const all = await (await call(req('/api/ingest/signals?since=0&q=0&rt=0'), env)).json();
  assert.equal(all.queue.length, all.page);        // 初回はページごとに全部
  const last = all.queue.at(-1).id;
  const next = await (await call(req(`/api/ingest/signals?since=0&q=${last}&rt=0`), env)).json();
  assert.ok(next.queue.every((r) => r.id > last));
});

test('PC の SQLite でも同じ収集処理が動き、運賃は送信用にたまる', async () => {
  const db = freshDb();
  const saves = [];
  const fetchLive = async (q) => ({ fares: q.origin === 'TYO' ? [fare('ICN', 20000), fare('ICN', 18000), fare('TPE', 25000)] : [], remaining: 590, limit: 600 });
  const r = await collect(
    { DB: db, TRAVELPAYOUTS_TOKEN: 'x', COLLECT_MIN: '8', COLLECT_MAX: '300' },
    fetchLive,
    { source: 'pc', save: async (origin, kind, fares) => { saves.push({ origin, kind, fares }); }, flush: async () => 7 },
  );
  assert.equal(r.source, 'pc');
  assert.equal(r.writes, 7);                          // D1 に書いた行数は flush の戻り値
  assert.equal(r.routes + r.done + r.rt, 8);
  assert.ok(saves.length >= 1 && saves.every((s) => s.origin === 'TYO'));
  // 予定表は PC 側で進む（D1 には書かない）
  const fetched = db.raw.prepare('SELECT COUNT(*) AS n FROM queue WHERE fetched_at IS NOT NULL').get().n;
  assert.ok(fetched >= 6, String(fetched));
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM fares').get().n, 0);
});

test('予定表の情報に最新の実行記録を付ける（PC を起動し直したときの引き継ぎ用）', async () => {
  const db = freshDb();
  const env = { DB: db, INGEST_TOKEN: 'secret' };
  await call(req('/api/ingest/run', { method: 'POST', body: { ts: 1000, ms: 5, result: { budget: { target: 40, writesToday: 1234 } } } }), env);
  await call(req('/api/ingest/run', { method: 'POST', body: { ts: 2000, ms: 6, result: { budget: { target: 50, writesToday: 2345 } } } }), env);
  const s = await (await call(req('/api/ingest/signals?since=0&q=0&rt=0'), env)).json();
  assert.equal(s.lastRun.ts, 2000);
  assert.equal(JSON.parse(s.lastRun.result).budget.writesToday, 2345);
});

test('まだ集めていない都市・往復を予定表に加える', async () => {
  const { discover } = await import('../src/collect.js');
  const { monthAfter } = await import('../src/store.js');
  const db = freshDb();
  const R = db.raw;
  // ZZZ（予定表に無い都市）が目的地として出てきた運賃。TYO は片道の運賃あり
  R.prepare('INSERT INTO fares (origin, kind, month, data, updated_at) VALUES (?, ?, ?, ?, 0)')
    .run('TYO', 'ow', monthAfter(1), JSON.stringify({ ZZA: { d: 'ZZA', dc: 'ZZZ', t: '2099-01-01' } }));
  R.prepare('INSERT OR IGNORE INTO queue (origin, m, priority) VALUES (?, 1, 1)').run('QQQ');
  R.prepare('UPDATE queue SET empty = 0, fetched_at = 1 WHERE origin = ? AND m = 1').run('QQQ');
  const r = await discover(db);
  assert.equal(r.queue, 6);
  assert.equal(R.prepare("SELECT COUNT(*) n FROM queue WHERE origin = 'ZZZ'").get().n, 6);
  assert.equal(R.prepare("SELECT COUNT(*) n FROM rt_queue WHERE origin = 'QQQ'").get().n, 1);
  assert.deepEqual(await discover(db), { queue: 0, rt: 0 }); // 2 回目は何も増えない
});

test('枠が余ったときは、運賃が出ている都市から往復・先の月を予定表に足す', async () => {
  const { expand } = await import('../src/collect.js');
  const db = freshDb();
  const R = db.raw;
  R.exec('DELETE FROM rt_queue');
  R.prepare("UPDATE queue SET empty = 0, fetched_at = 1 WHERE origin = 'ZQN'").run(); // 運賃が出ている都市
  R.prepare("INSERT OR IGNORE INTO queue (origin, m, priority, empty, fetched_at) VALUES ('ZQN', 11, 2, 0, 1)").run();
  const r = await expand(db, 100);
  assert.ok(r.rt >= 6);
  assert.ok(R.prepare("SELECT 1 FROM queue WHERE origin = 'ZQN' AND m = 6").get());
  assert.equal(R.prepare("SELECT 1 FROM queue WHERE origin = 'ZQN' AND m = 12").get(), undefined); // 11 か月先まで
  // n で 1 回に足す数を抑える
  R.exec('DELETE FROM rt_queue');
  assert.equal((await expand(db, 3)).rt, 3);
});
