// 自動収集（Cron から 1 分ごと。src/worker.js の scheduled）
import { monthAfter, saveFares } from './store.js';

// 料金 API の空き枠をできるだけ使い切るように、1 分ごとの取得数を毎回決め直す。
// 天井になるものは 4 つあり、いちばん低いものに合わせる:
//   1. 料金 API の回数（1 分 600 回）……利用者の検索に必要な分（reserve）だけは残す
//   2. D1 の 1 日あたりの書き込み行数（無料プラン 10 万行）……残りを今日の残り時間で均等に使う
//   3. 1 回の処理で外部に送れる通信の数（無料プラン 50）
//   4. 時間……次の回と重ならないよう 40 秒で打ち切る
// さらに前回の結果を見て、うまくいけば増やし、エラーや処理の打ち切りがあれば減らす。

const DAY = 24 * 3600e3;
const RT_SHARE = 0.25;     // 取得数のうち往復に回す割合
const DEADLINE_MS = 40e3;  // この時間を過ぎたら新しい取得を始めない
const SLOW_MS = 45e3;      // 前回がこれより長くかかったら減らす
const PARALLEL = 6;        // 同時に問い合わせる数

const num = (v, d) => (v == null || v === '' || isNaN(+v) ? d : +v);

/** 今回の取得数（target）と、利用者のために残す API 回数（reserve）を決める */
export async function planBudget(env, now = Date.now(), source = 'worker') {
  const min = num(env.COLLECT_MIN, 4);
  const max = num(env.COLLECT_MAX, 45);
  const baseReserve = num(env.COLLECT_RESERVE, 60);
  const dailyWrites = num(env.D1_DAILY_WRITES, 100000);
  const writeShare = num(env.COLLECT_WRITE_SHARE, 0.8);
  const db = env.DB;

  let last = null, userPeak = 0, userNow = 0;
  try {
    last = await db.prepare('SELECT ts, ms, result, error FROM runs ORDER BY ts DESC LIMIT 1').first();
  } catch (e) { /* runs が未作成 */ }
  try {
    const m = Math.floor(now / 60e3);
    const u = await db.prepare('SELECT MAX(calls) AS peak, SUM(CASE WHEN minute >= ? THEN calls ELSE 0 END) AS recent FROM api_use WHERE minute >= ?')
      .bind(m - 1, m - 10).first();
    userPeak = (u && u.peak) || 0;   // 直近 10 分で最も多かった 1 分間の回数
    userNow = (u && u.recent) || 0;  // 直近 2 分の合計
  } catch (e) { /* api_use が未作成（migrations/0008 未適用） */ }
  let r = null;
  try { r = last && last.result ? JSON.parse(last.result) : null; } catch (e) { /* 壊れた記録 */ }
  // 前回が別の収集元（PC ⇔ Worker）なら取得数と 1 件あたりの書き込み数は引き継がない（書き込み枠の累計は引き継ぐ）
  const sameSource = ((r && r.source) || 'worker') === source;
  const prev = (r && r.budget) || {};
  if (!sameSource) { delete prev.target; delete prev.perJob; }

  // --- 前回の結果から増減（うまくいけば 1.5 倍、問題があれば半分） ---
  const prevTarget = prev.target || min;
  let target, why;
  if (!last) { target = min; why = 'start'; }
  else if (last.error || (r && r.stopped === 'error')) { target = Math.floor(prevTarget / 2); why = 'error'; }
  else if (now - last.ts > 150e3) { target = Math.floor(prevTarget / 2); why = 'gap'; } // 前の回が記録を残せず止められた可能性
  else if (last.ms > SLOW_MS || (r && r.stopped === 'time')) { target = Math.floor(prevTarget * 0.75); why = 'slow'; }
  else if (r && r.stopped === 'reserve') { target = prevTarget; why = 'api'; }
  else if (r && r.routes + r.done + r.rt < prevTarget) { target = prevTarget; why = 'idle'; } // 取るものが無かった
  else { target = Math.ceil(prevTarget * 1.5); why = 'grow'; }

  // --- API: 利用者の検索の 3 倍を残す。前回の最低残数から、今回使ってよい回数を見積もる ---
  const reserve = Math.min(500, baseReserve + userPeak * 3);
  const limit = (r && r.rate && r.rate.limit) || 600;
  const apiRoom = limit - reserve - userNow;
  if (target > apiRoom) { target = apiRoom; why += '+api'; }

  // --- D1 の書き込み: 今日（UTC）の残りを、残りの分数で均等に割る ---
  const dayStart = Math.floor(now / DAY) * DAY;
  const sameDay = last && last.ts >= dayStart;
  const writesToday = sameDay ? prev.writesToday || 0 : 0;
  const perJob = prev.perJob || 10;  // 1 件あたりの書き込み行数（実測の移動平均）
  const minutesLeft = Math.max(1, (dayStart + DAY - now) / 60e3);
  const writeRoom = Math.floor((dailyWrites * writeShare - writesToday) / minutesLeft / perJob);
  if (target > writeRoom) { target = writeRoom; why += '+d1'; }

  target = Math.max(min, Math.min(max, target));
  if (writesToday >= dailyWrites * writeShare) target = 0; // 今日の書き込み枠を使い切った
  return { target, reserve, why, userPeak, writesToday, perJob };
}

/** D1 の書き込み行数を数えるための包み（meta.rows_written を合計する） */
export function countingDb(db, c) {
  const add = (r) => { c.writes += (r && r.meta && r.meta.rows_written) || 0; return r; };
  const wrap = (st) => ({
    st,
    bind: (...a) => wrap(st.bind(...a)),
    run: () => st.run().then(add),
    all: () => st.all().then(add),
    first: (...a) => st.first(...a),
    raw: (...a) => st.raw(...a),
  });
  return {
    prepare: (sql) => wrap(db.prepare(sql)),
    batch: (sts) => db.batch(sts.map((s) => s.st || s)).then((rs) => { rs.forEach(add); return rs; }),
    exec: (...a) => db.exec(...a),
  };
}

/**
 * jobs を PARALLEL 件ずつ同時に処理する。同じ出発都市の運賃は同じ行に書くので、
 * 1 つの組に同じ都市が入らないようにする（読み書きの競合を防ぐ）。
 * work(job) は API の残り回数を返す。失敗したら例外を投げる。
 */
async function runJobs(jobs, keyOf, work, ctl) {
  let done = 0, stopped = null;
  const pending = [...jobs];
  while (pending.length && !stopped) {
    if (Date.now() > ctl.deadline) { stopped = 'time'; break; }
    const group = [], keys = new Set();
    for (let i = 0; i < pending.length && group.length < (ctl.parallel || PARALLEL); i++) {
      const k = keyOf(pending[i]);
      if (keys.has(k)) continue;
      keys.add(k);
      group.push(pending.splice(i--, 1)[0]);
    }
    const rs = await Promise.allSettled(group.map(work));
    for (const x of rs) {
      if (x.status === 'fulfilled') done++;
      else { stopped = 'error'; console.error('collect job failed', x.reason); }
    }
    if (!stopped && ctl.remaining != null && ctl.remaining < ctl.reserve) stopped = 'reserve';
  }
  return { done, stopped };
}

/**
 * API が 400 を返した＝その都市・路線のコードを受け付けない（例: BLD）。一時的な失敗ではないので、
 * 「データ無し」と同じ扱いにして再挑戦の間隔を空け、収集全体のエラーにはしない
 * （エラーにすると毎回取得数が半分になり、収集が止まりかける）
 */
export const rejected = (e) => !!e && e.status === 400;

/** データの有無で次回の取得時刻を決める（無いときは間隔を倍々に伸ばす） */
const backoff = (found, empty, okHours, baseH, maxH) =>
  found ? okHours * 3600e3 : Math.min(baseH * 3600e3 * 2 ** (empty - 1), maxH * 3600e3);

/**
 * 自動収集（Cron から 1 分ごと）。
 *   0. 目的地を指定して検索された路線（検索回数の多い順）
 *   1. 片道: 出発地として検索された都市 → ワンワールド拠点 → 取得予定の古い順
 *   2. 往復: 取得数の RT_SHARE ぶん
 */
export async function collect(env, fetchLive, opts = {}) {
  const token = (env.TRAVELPAYOUTS_TOKEN || '').trim();
  if (!env.DB || !token) return { done: 0, reason: 'no db/token' };
  const source = opts.source || 'worker';
  const now = Date.now();
  const budget = await planBudget(env, now, source);
  const count = { writes: 0 };
  const db = countingDb(env.DB, count);
  // 取得した運賃の保存先。既定は D1。PC の自動収集では送信用にためておき、最後に flush で Worker へ送る
  const save = opts.save || ((origin, kind, fares) => saveFares(db, origin, kind, fares, now));

  // API の上限と、この回に見えた残り回数の最小値を記録する（/api/health で確認できる）
  const rate = { limit: null, lowest: null };
  const ctl = { deadline: now + DEADLINE_MS, reserve: budget.reserve, remaining: null, parallel: num(env.COLLECT_PARALLEL, PARALLEL) };
  const fetchTracked = async (...args) => {
    const res = await fetchLive(...args);
    if (res.limit != null) rate.limit = res.limit;
    if (res.remaining != null) {
      rate.lowest = rate.lowest == null ? res.remaining : Math.min(rate.lowest, res.remaining);
      ctl.remaining = rate.lowest;
    }
    return res;
  };

  let routes = { done: 0 }, ow = { done: 0 }, rt = { done: 0 };
  let left = budget.target;
  // 0. 検索された路線
  if (left > 0) {
    const { results: jobs = [] } = await db.prepare(
      'SELECT origin, destination, kind, month, empty FROM route_queue WHERE next_at <= ? ORDER BY hits DESC, next_at LIMIT ?',
    ).bind(now, left).all();
    routes = await runJobs(jobs, (j) => j.origin + j.kind, async (job) => {
      const where = 'WHERE origin = ? AND destination = ? AND kind = ? AND month = ?';
      const id = [job.origin, job.destination, job.kind, job.month];
      let res;
      try {
        res = await fetchTracked({ origin: job.origin, destination: job.destination, departure_at: job.month,
          one_way: job.kind === 'rt' ? 'false' : 'true' }, false, token);
      } catch (e) {
        if (!rejected(e)) {
          await db.prepare(`UPDATE route_queue SET next_at = ? ${where}`).bind(now + 10 * 60e3, ...id).run();
          throw e;
        }
        res = { fares: [] };
      }
      const found = res.fares.length > 0;
      if (found) await save(job.origin, job.kind, res.fares);
      // データがあれば 6 時間後、無ければ 3 時間 → 6 時間 → … 最大 7 日後に再挑戦
      const empty = found ? 0 : job.empty + 1;
      await db.prepare(`UPDATE route_queue SET next_at = ?, empty = ?, fetched_at = ? ${where}`)
        .bind(now + backoff(found, empty, 6, 3, 24 * 7), empty, now, ...id).run();
    }, ctl);
    left -= routes.done;
  }

  // 1. 片道（往復の分を残して先に取る。往復のせいで片道が止まらないように）
  const rtBudget = left > 1 ? Math.max(1, Math.round(left * RT_SHARE)) : 0;
  const owBudget = left - rtBudget;
  if (owBudget > 0 && !routes.stopped) {
    const cols = 'SELECT origin, m, empty, searched_at, priority FROM queue';
    const jobs = [];
    const seen = new Set();
    const add = (rows) => { for (const j of rows || []) if (jobs.length < owBudget && !seen.has(`${j.origin}|${j.m}`)) { seen.add(`${j.origin}|${j.m}`); jobs.push(j); } };
    // 利用者が出発地として検索した都市（検索回数の多い順） → ワンワールド拠点（migrations/0005） → 取得予定の古い順
    add((await db.prepare(`${cols} WHERE hits > 0 AND next_at <= ? ORDER BY hits DESC LIMIT ?`).bind(now, owBudget).all()).results);
    if (jobs.length < owBudget) add((await db.prepare(`${cols} WHERE priority < 0 AND next_at <= ? ORDER BY priority, next_at LIMIT ?`).bind(now, owBudget).all()).results);
    if (jobs.length < owBudget) add((await db.prepare(`${cols} WHERE next_at <= ? ORDER BY next_at, priority LIMIT ?`).bind(now, owBudget * 2).all()).results);
    ow = await runJobs(jobs, (j) => j.origin, async (job) => {
      let res;
      try {
        res = await fetchTracked({ origin: job.origin, departure_at: monthAfter(job.m), one_way: 'true' }, true, token);
      } catch (e) {
        // 429 などは 10 分後に回す
        if (!rejected(e)) {
          await db.prepare('UPDATE queue SET next_at = ? WHERE origin = ? AND m = ?').bind(now + 10 * 60e3, job.origin, job.m).run();
          throw e;
        }
        res = { fares: [] };
      }
      const found = res.fares.length > 0;
      if (found) await save(job.origin, 'ow', res.fares);
      // 検索された都市は 6 時間、ワンワールド拠点は 12 時間、それ以外は 24 時間ごとに更新。
      // データが無ければ 6 時間 → 12 時間 → … 最大 30 日後に再挑戦
      const empty = found ? 0 : job.empty + 1;
      const popular = job.searched_at && now - job.searched_at < 7 * DAY;
      await db.prepare('UPDATE queue SET next_at = ?, empty = ?, fetched_at = ? WHERE origin = ? AND m = ?')
        .bind(now + backoff(found, empty, popular ? 6 : job.priority < 0 ? 12 : 24, 6, 24 * 30), empty, now, job.origin, job.m).run();
    }, ctl);
  }

  // 2. 往復（往復の「普段の価格」を貯める。片道で余った分も回す）
  const rtLeft = left - ow.done;
  if (rtLeft > 0 && !routes.stopped && !ow.stopped) {
    let jobs = [];
    try {
      ({ results: jobs = [] } = await db.prepare(
        'SELECT origin, m, empty, priority FROM rt_queue WHERE next_at <= ? ORDER BY next_at, priority LIMIT ?',
      ).bind(now, rtLeft).all());
    } catch (e) { /* rt_queue が未作成（migrations/0006 未適用） */ }
    rt = await runJobs(jobs, (j) => j.origin, async (job) => {
      let res;
      try {
        res = await fetchTracked({ origin: job.origin, departure_at: monthAfter(job.m), one_way: 'false' }, true, token);
      } catch (e) {
        if (!rejected(e)) {
          await db.prepare('UPDATE rt_queue SET next_at = ? WHERE origin = ? AND m = ?').bind(now + 10 * 60e3, job.origin, job.m).run();
          throw e;
        }
        res = { fares: [] };
      }
      const found = res.fares.length > 0;
      if (found) await save(job.origin, 'rt', res.fares);
      const empty = found ? 0 : job.empty + 1;
      await db.prepare('UPDATE rt_queue SET next_at = ?, empty = ?, fetched_at = ? WHERE origin = ? AND m = ?')
        .bind(now + backoff(found, empty, job.priority < 0 ? 12 : 24, 6, 24 * 30), empty, now, job.origin, job.m).run();
    }, ctl);
  }

  // 3. 枠が余った（取るものが無かった）ら、まだ集めていない分を予定表に足す。次の回から集める。
  //    予定表を広く読むので、Worker（D1 の読み取り枠がある）は 1 時間に 1 回、PC（メモリ上）は毎回
  const used = routes.done + ow.done + rt.done;
  let expanded;
  if (!(routes.stopped || ow.stopped || rt.stopped) && budget.target > 0 && used < budget.target
    && (source === 'pc' || Math.floor(now / 60e3) % 60 === 0)) {
    expanded = await expand(db, Math.max(10, budget.target - used)).catch((e) => console.error('expand failed', e));
  }

  // D1 に書き込んだ行数。PC の自動収集では、Worker に送って保存された行数（flush の戻り値）
  const writes = opts.flush ? await opts.flush() : count.writes;

  // 次回の見積もりに使う値（今日の書き込み行数の累計と、1 件あたりの書き込み行数の移動平均）
  const jobsDone = routes.done + ow.done + rt.done;
  budget.writesToday += writes + 2; // +2 は runs への記録
  if (jobsDone > 0) budget.perJob = Math.max(1, Math.round((budget.perJob * 3 + writes / jobsDone) / 4));
  const stopped = routes.stopped || ow.stopped || rt.stopped;
  return { source, routes: routes.done, done: ow.done, rt: rt.done, writes, rate, budget,
    ...(stopped ? { stopped } : {}), ...(expanded && (expanded.rt || expanded.ow) ? { expanded } : {}) };
}

const MAX_M = 11; // 何か月先まで集めるか（今月 = 0）

/**
 * 収集の枠が余っているときに、予定表を広げる（主要空港以外も含め、運賃が出ている都市から順に）。
 *   1. 片道の運賃が出ている都市・月で、往復をまだ集めていないもの → 往復の予定表へ
 *   2. 片道の運賃が出ている都市で、その次の月をまだ集めていないもの → 片道の予定表へ（最大 MAX_M か月先まで 1 か月ずつ）
 * それぞれ最大 n 行。足した行数を返す
 */
export async function expand(db, n) {
  const changes = (r) => (r && r.meta && (r.meta.changes ?? r.meta.rows_written)) || 0;
  const rt = await db.prepare(
    `INSERT OR IGNORE INTO rt_queue (origin, m, priority)
     SELECT q.origin, q.m, 2 FROM queue AS q
     WHERE q.empty = 0 AND q.fetched_at IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM rt_queue AS r WHERE r.origin = q.origin AND r.m = q.m)
     ORDER BY q.priority, q.m LIMIT ?`,
  ).bind(n).run();
  const ow = await db.prepare(
    `INSERT OR IGNORE INTO queue (origin, m, priority)
     SELECT q.origin, q.m + 1, 2 FROM queue AS q
     WHERE q.m < ? AND q.empty = 0 AND q.fetched_at IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM queue AS x WHERE x.origin = q.origin AND x.m = q.m + 1)
     ORDER BY q.priority, q.m LIMIT ?`,
  ).bind(MAX_M, n).run();
  return { rt: changes(rt), ow: changes(ow) };
}

/** 1 日 1 回（UTC 18:00）、古いデータを消す */
export async function cleanup(db, now = Date.now()) {
  const d = new Date(now);
  if (d.getUTCHours() !== 18 || d.getUTCMinutes() !== 0) return;
  await db.prepare('DELETE FROM fares WHERE month < ?').bind(monthAfter(-12, d)).run();
  // 過ぎた月と、30 日間検索されていない路線は収集をやめる
  await db.prepare('DELETE FROM route_queue WHERE month < ? OR searched_at < ?')
    .bind(monthAfter(0, d), now - 30 * DAY).run();
  await db.prepare('DELETE FROM api_use WHERE minute < ?').bind(Math.floor((now - DAY) / 60e3)).run().catch(() => {});
  await discover(db, now).catch((e) => console.error('discover failed', e));
}

/**
 * まだ収集していない路線を予定表に加える（1 日 1 回、cleanup から）。
 *   1. 集めた運賃の目的地になっているのに、出発地としては集めていない都市 → 片道の予定表（今月〜5 か月先）
 *   2. 片道の運賃があるのに、往復を集めていない都市と月 → 往復の予定表
 * 追加した行数を返す。新しい行は PC の自動収集にも /api/ingest/signals で渡る
 */
export async function discover(db, now = Date.now()) {
  const ow = await db.prepare(
    `INSERT OR IGNORE INTO queue (origin, m, priority)
     SELECT d.c, m.value, 1 FROM (
       SELECT DISTINCT json_extract(j.value, '$.dc') AS c FROM fares, json_each(fares.data) AS j
       WHERE fares.kind = 'ow' AND fares.month >= ?
     ) AS d, json_each('[0,1,2,3,4,5]') AS m
     WHERE d.c GLOB '[A-Z][A-Z][A-Z]' AND d.c NOT IN (SELECT origin FROM queue)`,
  ).bind(monthAfter(0, new Date(now))).run();
  const rt = await db.prepare(
    `INSERT OR IGNORE INTO rt_queue (origin, m, priority)
     SELECT origin, m, 1 FROM queue WHERE empty = 0 AND fetched_at IS NOT NULL
       AND origin NOT IN (SELECT origin FROM rt_queue)`,
  ).run();
  const changes = (r) => (r && r.meta && (r.meta.changes ?? r.meta.rows_written)) || 0;
  return { queue: changes(ow), rt: changes(rt) };
}
