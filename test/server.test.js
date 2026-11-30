// サーバー側（src/）のテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planBudget } from '../src/collect.js';
import { saveFares } from '../src/store.js';
import { demoPrices } from '../src/demo.js';
import { fakeDb } from './helpers.js';

// ---------- 自動収集の取得数 ----------
const ENV = { COLLECT_MIN: '1', COLLECT_MAX: '45', COLLECT_RESERVE: '60', D1_DAILY_WRITES: '100000', COLLECT_WRITE_SHARE: '0.7' };
const NOW = Date.UTC(2026, 10, 30, 13, 0);
const lastRun = (result, { ago = 60e3, ms = 5000, error = null } = {}) =>
  ({ ts: NOW - ago, ms, error, result: JSON.stringify({ routes: 0, done: 20, rt: 5, rate: { limit: 600 }, ...result }) });
const plan = (last, { use = { peak: 0, recent: 0 }, env = {} } = {}) =>
  planBudget({ ...ENV, ...env, DB: fakeDb((sql) => (sql.includes('api_use') ? use : last)) }, NOW);
const budget = (o) => ({ budget: { target: 25, writesToday: 1000, perJob: 7, ...o } });

test('初回は最小から始める', async () => {
  assert.equal((await plan(null)).target, 1);
});

test('うまくいけば増やす。D1 の書き込み枠を今日の残り時間で割った分まで', async () => {
  const b = await plan(lastRun(budget()));
  // (100000*0.7 − 1000) / 660 分 / 7 行 ≒ 14
  assert.equal(b.target, 14);
  assert.equal(b.why, 'grow+d1');
  const paid = await plan(lastRun(budget()), { env: { COLLECT_MAX: '500', D1_DAILY_WRITES: '1600000' } });
  assert.equal(paid.target, 38); // 25 × 1.5
});

test('API の上限（利用者の分を残す）を超えない', async () => {
  const b = await plan(lastRun({ done: 400, rt: 100, ...budget({ target: 500 }) }), { env: { COLLECT_MAX: '1000', D1_DAILY_WRITES: '99999999' } });
  assert.equal(b.target, 540); // 600 − 60
  const busy = await plan(lastRun(budget()), { use: { peak: 80, recent: 120 }, env: { COLLECT_MAX: '1000', D1_DAILY_WRITES: '99999999' } });
  assert.equal(busy.reserve, 300); // 60 + 80×3
});

test('エラー・記録の抜けがあれば半分に、D1 の枠を使い切ったら止める', async () => {
  assert.equal((await plan(lastRun({ stopped: 'error', ...budget({ target: 10 }) }))).target, 5);
  assert.equal((await plan(lastRun(budget({ target: 10 }), { ago: 300e3 }))).why, 'gap');
  assert.equal((await plan(lastRun(budget({ writesToday: 70000 })))).target, 0);
  // 日付が変わったら書き込み数はリセット
  assert.equal((await plan(lastRun(budget({ target: 4, writesToday: 70000 }), { ago: 14 * 3600e3 }))).writesToday, 0);
});

// ---------- 運賃の保存（変化が無ければ書き込まない） ----------
test('saveFares は変化があったときだけ書き込む', async () => {
  const tables = { fares: new Map(), stats: new Map() };
  const db = fakeDb((sql, a, method) => {
    if (sql.includes('FROM fares')) {
      const [o, k, ...ms] = a;
      return { results: ms.filter((m) => tables.fares.has(`${o}|${k}|${m}`)).map((m) => ({ month: m, data: tables.fares.get(`${o}|${k}|${m}`) })) };
    }
    if (sql.includes('FROM stats') && method === 'first') { const v = tables.stats.get(`${a[0]}|${a[1]}`); return v ? { data: v } : null; }
    return null;
  });
  const realBatch = db.batch;
  db.batch = async (sts) => {
    for (const st of sts) {
      if (st.sql.includes('INTO fares')) tables.fares.set(`${st.args[0]}|${st.args[1]}|${st.args[2]}`, st.args[3]);
      else tables.stats.set(`${st.args[0]}|${st.args[1]}`, st.args[2]);
    }
    return realBatch(sts);
  };
  const f = (dest, price) => ({ origin: 'TYO', origin_airport: 'HND', destination: dest, destination_airport: dest, price, departure_at: '2027-02-10T10:00:00+09:00', airline: 'JL' });
  const t0 = Date.UTC(2026, 11, 1);
  const count = async (fares, now) => { const n = db.writes.length; await saveFares(db, 'TYO', 'ow', fares, now); return db.writes.length - n; };
  assert.equal(await count([f('ICN', 20000), f('TPE', 25000)], t0), 2);
  assert.equal(await count([f('ICN', 20000), f('TPE', 25000)], t0 + 60e3), 0);          // 同じ → 書かない
  assert.equal(await count([f('ICN', 20000), f('TPE', 25000)], t0 + 13 * 3600e3), 2);   // 12 時間たてば観測時刻を更新
  assert.equal(await count([f('ICN', 18000)], t0 + 14 * 3600e3), 2);                    // 安くなった
  assert.equal(await count([f('ICN', 21000)], t0 + 14.5 * 3600e3), 1);                  // 高い → 履歴だけ
  assert.equal(JSON.parse(tables.fares.get('TYO|ow|2027-02')).ICN.p, 18000);
  assert.deepEqual(JSON.parse(tables.stats.get('TYO|ow')).ICN.p, [20000, 20000, 18000, 21000]);
});

// ---------- デモ価格 ----------
test('デモ価格は同じ条件なら同じ結果', () => {
  const airports = [
    { code: 'HND', city: '東京', lat: 35.55, lon: 139.78, region: 'EA', metro: 'TYO' },
    { code: 'ICN', city: 'ソウル', lat: 37.46, lon: 126.44, region: 'EA', metro: 'SEL' },
    { code: 'CDG', city: 'パリ', lat: 49.01, lon: 2.55, region: 'EU', metro: 'PAR' },
  ];
  const q = { origin: 'TYO', one_way: 'false', departure_at: '2027-02' };
  const a = demoPrices(q, airports), b = demoPrices(q, airports);
  assert.equal(a.demo, true);
  assert.ok(a.fares.length > 0);
  assert.deepEqual(a.fares.map((x) => [x.destination, x.price, x.departure_at]), b.fares.map((x) => [x.destination, x.price, x.departure_at]));
  assert.ok(a.fares.every((x) => x.destination !== 'TYO' && x.departure_at.startsWith('2027-02') && x.return_at));
});

// ---------- 自動収集: API が受け付けないコード（400）で全体を止めない ----------
test('400 を返す出発地は「データ無し」扱いにし、収集はエラーにしない', async () => {
  const { collect } = await import('../src/collect.js');
  const jobs = [{ origin: 'BLD', m: 0, empty: 0, priority: 1 }, { origin: 'HND', m: 1, empty: 0, priority: 0 }, { origin: 'KIX', m: 1, empty: 0, priority: 0 }];
  const db = fakeDb((sql, args, method) => {
    if (method === 'first') return null;
    if (sql.includes('FROM queue WHERE next_at')) return { results: jobs };
    return { results: [] };
  });
  const fetchLive = async (q) => {
    if (q.origin === 'BLD') throw Object.assign(new Error('HTTP 400'), { status: 400 });
    return { fares: [], remaining: 590, limit: 600 };
  };
  const r = await collect({ DB: db, TRAVELPAYOUTS_TOKEN: 'x', COLLECT_MIN: '4' }, fetchLive);
  assert.equal(r.stopped, undefined);
  assert.equal(r.done, 3);
  const bld = db.writes.find((w) => w.sql.startsWith('UPDATE queue SET next_at = ?, empty') && w.args.includes('BLD'));
  assert.ok(bld, 'BLD の次回予定が更新される');
  assert.equal(bld.args[1], 1);                    // データ無しの回数
  assert.ok(bld.args[0] - Date.now() > 5 * 3600e3); // 10 分後ではなく、6 時間以上先

  // 429 などの一時的な失敗はこれまでどおりエラーとして止める
  const r2 = await collect({ DB: db, TRAVELPAYOUTS_TOKEN: 'x', COLLECT_MIN: '4' },
    async () => { throw Object.assign(new Error('HTTP 429'), { status: 429 }); });
  assert.equal(r2.stopped, 'error');
});

// ---------- 貯めた運賃を検索結果に足す ----------
import { enrich } from '../src/store.js';
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const stored = (kind) => {
  const e = (d, t, r) => ({ o: 'NRT', oc: 'TYO', d, dc: d, p: 10000, a: 'JL', n: '1', t: `${t}T10:00:00+09:00`, r: r ? `${r}T10:00:00+09:00` : '', x: 0, rx: 0, u: 60, l: '', s: Date.now() });
  const data = kind === 'rt'
    ? { ICN: e('ICN', day(40), day(45)), TPE: e('TPE', day(41), day(80)) }
    : { ICN: e('ICN', day(40)), TPE: e('TPE', day(41)) };
  return fakeDb((sql, args) => (sql.includes('FROM fares') ? (args[1] === kind ? { results: [{ data: JSON.stringify(data) }] } : { results: [] }) : null));
};

test('片道: 貯めた運賃を足す（API にある目的地は足さない）', async () => {
  const out = await enrich(stored('ow'), { origin: 'TYO', one_way: 'true' }, [{ destination_airport: 'ICN', destination: 'SEL', price: 9000 }]);
  assert.deepEqual(out.map((f) => f.destination_airport), ['ICN', 'TPE']);
  assert.equal(out[1].collected, true);
});

test('往復: 貯めた往復の運賃も、帰りの日付の条件に合えば足す', async () => {
  const all = await enrich(stored('rt'), { origin: 'TYO', one_way: 'false' }, []);
  assert.deepEqual(all.map((f) => f.destination_airport).sort(), ['ICN', 'TPE']);
  assert.ok(all.every((f) => f.return_at));
  const byDay = await enrich(stored('rt'), { origin: 'TYO', one_way: 'false', departure_at: day(40), return_at: day(45) }, []);
  assert.deepEqual(byDay.map((f) => f.destination_airport), ['ICN']);
  const dest = await enrich(stored('rt'), { origin: 'TYO', one_way: 'false', destination: 'TPE' }, []);
  assert.deepEqual(dest.map((f) => f.destination_airport), ['TPE']);
});
