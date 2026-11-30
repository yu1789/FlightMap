// 料金データの蓄積（Cloudflare D1）
//
// Aviasales の Data API は「直近 48 時間に誰かが検索した結果」しか返さないため、
// 取得した運賃を D1 に貯めておき、
//   1. API に今はデータが無い路線でも、過去に観測した最安値を表示する
//   2. 路線ごとの「普段の価格」（観測価格の中央値）と比べて、お得・エラー運賃を見つける
// のに使う。
//
// テーブル（migrations/ を参照）
//   fares(origin, kind, month, data)  data = { 目的地空港: 最安の運賃(圧縮形式) }
//   stats(origin, kind, data)         data = { 目的地空港: { p: [観測価格...], t: 最終観測(秒) } }
//   queue(origin, m, priority, next_at, empty, fetched_at)  自動収集の予定表（m = 何か月先か）
// kind は 'ow'（片道）か 'rt'（往復）。

const HIST_MAX = 30;            // 路線ごとに残す観測価格の数
const OBS_GAP = 6 * 3600;       // 同じ価格をもう一度観測として数えるまでの間隔（秒）
const FRESH = 48 * 3600 * 1000; // これより古い最安値は、より高い新しい運賃で置き換える
const REFRESH = 12 * 3600 * 1000; // 同じ価格を再び見たとき、観測時刻を更新するまでの間隔（書き込みを減らす）

const ym = (s) => (s || '').slice(0, 7);
export const monthAfter = (offset, now = new Date()) => {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  return d.toISOString().slice(0, 7);
};

const pack = (f, now) => ({
  o: f.origin_airport, oc: f.origin, d: f.destination_airport, dc: f.destination,
  p: +f.price, a: f.airline || '', n: f.flight_number || '', t: f.departure_at || '',
  r: f.return_at || '', x: +f.transfers || 0, rx: +f.return_transfers || 0,
  u: +f.duration || 0, l: f.link || '', s: now,
});
const unpack = (e) => ({
  origin_airport: e.o, origin: e.oc, destination_airport: e.d, destination: e.dc,
  price: e.p, airline: e.a, flight_number: e.n, departure_at: e.t,
  ...(e.r ? { return_at: e.r, return_transfers: e.rx } : {}),
  transfers: e.x, duration: e.u, link: e.l, collected: true, found_at: new Date(e.s).toISOString(),
});

const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

/** 取得した運賃を貯める（origin は検索に使った都市/空港コード） */
export async function saveFares(db, origin, kind, fares, now = Date.now()) {
  if (!db || !fares.length) return;
  origin = origin.toUpperCase();
  const byMonth = new Map();
  for (const f of fares) {
    const key = f.destination_airport || f.destination;
    if (!key || !f.price || !f.departure_at) continue;
    const m = ym(f.departure_at);
    if (!byMonth.has(m)) byMonth.set(m, []);
    byMonth.get(m).push(f);
  }
  if (!byMonth.size) return;

  const months = [...byMonth.keys()];
  const [rows, statRow] = await Promise.all([
    db.prepare(`SELECT month, data FROM fares WHERE origin = ? AND kind = ? AND month IN (${months.map(() => '?').join(',')})`)
      .bind(origin, kind, ...months).all(),
    db.prepare('SELECT data FROM stats WHERE origin = ? AND kind = ?').bind(origin, kind).first(),
  ]);
  const stored = new Map((rows.results || []).map((r) => [r.month, JSON.parse(r.data)]));
  const stats = statRow ? JSON.parse(statRow.data) : {};
  const sec = Math.floor(now / 1000);
  const today = new Date(now).toISOString().slice(0, 10);

  const writes = [];
  for (const [m, list] of byMonth) {
    const data = stored.get(m) || {};
    // D1 の書き込み行数を節約するため、中身が変わった月だけ書き込む
    let changed = !stored.has(m);
    for (const f of list) {
      const key = f.destination_airport || f.destination;
      const cur = data[key];
      const curValid = cur && cur.t.slice(0, 10) >= today && now - cur.s < FRESH;
      // より安い・前のが古い・同じ価格でも観測から 12 時間たった、のどれかなら置き換える
      if (!curValid || +f.price < cur.p || (+f.price === cur.p && now - cur.s >= REFRESH)) {
        data[key] = pack(f, now);
        changed = true;
      }
    }
    // 出発日を過ぎた運賃は捨てる
    for (const k of Object.keys(data)) if (data[k].t.slice(0, 10) < today) { delete data[k]; changed = true; }
    if (!changed) continue;
    writes.push(db.prepare(
      `INSERT INTO fares (origin, kind, month, data, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (origin, kind, month) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
    ).bind(origin, kind, m, JSON.stringify(data), now));
  }

  // 観測価格の履歴（目的地ごとに、その回の最安値を 1 件ずつ）
  const cheapest = new Map();
  for (const f of fares) {
    const key = f.destination_airport || f.destination;
    if (key && f.price && (!cheapest.has(key) || +f.price < cheapest.get(key))) cheapest.set(key, +f.price);
  }
  let statsChanged = false;
  for (const [key, price] of cheapest) {
    const s = stats[key] || (stats[key] = { p: [], t: 0 });
    if (s.p[s.p.length - 1] === price && sec - s.t < OBS_GAP) continue;
    s.p.push(price);
    if (s.p.length > HIST_MAX) s.p.splice(0, s.p.length - HIST_MAX);
    s.t = sec;
    statsChanged = true;
  }
  if (statsChanged) writes.push(db.prepare(
    `INSERT INTO stats (origin, kind, data, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (origin, kind) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  ).bind(origin, kind, JSON.stringify(stats), now));
  if (writes.length) await db.batch(writes);
}

/**
 * 検索結果に、貯めた運賃（今は API に無いもの）と「普段の価格」を足す。
 * 片道の検索だけ、貯めた運賃を追加する（往復は帰りの日付条件が合わせにくいため、普段の価格のみ）。
 */
export async function enrich(db, q, fares) {
  if (!db) return fares;
  const origin = q.origin.toUpperCase();
  const kind = q.one_way === 'false' ? 'rt' : 'ow';
  const dep = q.departure_at || '';
  const today = new Date().toISOString().slice(0, 10);

  const statRow = await db.prepare('SELECT data FROM stats WHERE origin = ? AND kind = ?').bind(origin, kind).first();
  const stats = statRow ? JSON.parse(statRow.data) : {};

  let out = fares;
  if (kind === 'ow') {
    const months = dep ? [ym(dep)] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => monthAfter(i));
    const rows = await db.prepare(
      `SELECT data FROM fares WHERE origin = ? AND kind = 'ow' AND month IN (${months.map(() => '?').join(',')})`,
    ).bind(origin, ...months).all();
    const liveDest = new Set(fares.map((f) => f.destination_airport));
    const dest = (q.destination || '').toUpperCase();
    const extra = [];
    for (const r of rows.results || []) {
      for (const e of Object.values(JSON.parse(r.data))) {
        const day = e.t.slice(0, 10);
        if (day < today || liveDest.has(e.d)) continue;
        if (dest && e.d !== dest && e.dc !== dest) continue;
        if (q.direct === 'true' && e.x > 0) continue;
        if (/^\d{4}-\d{2}-\d{2}$/.test(dep) && day !== dep) continue;
        extra.push(unpack(e));
      }
    }
    out = fares.concat(extra);
  }

  for (const f of out) {
    const s = stats[f.destination_airport] || stats[f.destination];
    if (s && s.p.length) { f.typical = median(s.p); f.samples = s.p.length; }
  }
  return out;
}

/**
 * 出発地として検索された都市を記録する（自動収集で優先される）。
 * 予定表に無いコード（単独の空港コードなど）は、今月〜5 か月先の 6 件を追加する。
 */
export async function noteSearch(db, q, now = Date.now()) {
  const origin = (q.origin || '').toUpperCase();
  if (!db || !/^[A-Z]{3}$/.test(origin)) return;
  const ins = db.prepare('INSERT OR IGNORE INTO queue (origin, m, priority) VALUES (?, ?, 0)');
  const stmts = [
    ...[0, 1, 2, 3, 4, 5].map((m) => ins.bind(origin, m)),
    db.prepare('UPDATE queue SET hits = hits + 1, searched_at = ? WHERE origin = ?').bind(now, origin),
  ];
  // 往復で検索された都市は、往復の自動収集にも加える
  if (q.one_way === 'false') {
    const rtIns = db.prepare('INSERT OR IGNORE INTO rt_queue (origin, m, priority) VALUES (?, ?, 0)');
    stmts.push(...[0, 1, 2, 3, 4, 5].map((m) => rtIns.bind(origin, m)));
  }
  // 目的地を指定した検索は、その路線を最優先の収集対象にする
  const dest = (q.destination || '').toUpperCase();
  if (/^[A-Z]{3}$/.test(dest) && dest !== origin) {
    const kind = q.one_way === 'false' ? 'rt' : 'ow';
    const dep = q.departure_at || '';
    const months = dep ? [ym(dep)] : [0, 1, 2].map((i) => monthAfter(i));
    for (const m of months) {
      if (m < monthAfter(0)) continue;
      stmts.push(db.prepare(
        // 検索の時点で API から取得済みなので、次の自動取得は 6 時間後
        `INSERT INTO route_queue (origin, destination, kind, month, hits, searched_at, fetched_at, next_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)
         ON CONFLICT (origin, destination, kind, month) DO UPDATE SET hits = hits + 1, searched_at = excluded.searched_at,
           fetched_at = excluded.fetched_at, next_at = MAX(route_queue.next_at, excluded.next_at)`,
      ).bind(origin, dest, kind, m, now, now, now + 6 * 3600e3));
    }
  }
  await db.batch(stmts);
}

// ================= 自動収集 =================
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
export async function planBudget(env, now = Date.now()) {
  const min = num(env.COLLECT_MIN, 4);
  const max = num(env.COLLECT_MAX, 45);
  const baseReserve = num(env.COLLECT_RESERVE, 60);
  const dailyWrites = num(env.D1_DAILY_WRITES, 100000);
  const writeShare = num(env.COLLECT_WRITE_SHARE, 0.7);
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
  const prev = (r && r.budget) || {};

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

/** 利用者の検索で料金 API を呼んだ回数を記録する（1 分ごとに集計） */
export async function noteApiUse(db, calls, now = Date.now()) {
  await db.prepare('INSERT INTO api_use (minute, calls) VALUES (?, ?) ON CONFLICT(minute) DO UPDATE SET calls = calls + excluded.calls')
    .bind(Math.floor(now / 60e3), calls).run();
}

/** D1 の書き込み行数を数えるための包み（meta.rows_written を合計する） */
function countingDb(db, c) {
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
    for (let i = 0; i < pending.length && group.length < PARALLEL; i++) {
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

/** データの有無で次回の取得時刻を決める（無いときは間隔を倍々に伸ばす） */
const backoff = (found, empty, okHours, baseH, maxH) =>
  found ? okHours * 3600e3 : Math.min(baseH * 3600e3 * 2 ** (empty - 1), maxH * 3600e3);

/**
 * 自動収集（Cron から 1 分ごと）。
 *   0. 目的地を指定して検索された路線（検索回数の多い順）
 *   1. 片道: 出発地として検索された都市 → ワンワールド拠点 → 取得予定の古い順
 *   2. 往復: 取得数の RT_SHARE ぶん
 */
export async function collect(env, fetchLive) {
  const token = (env.TRAVELPAYOUTS_TOKEN || '').trim();
  if (!env.DB || !token) return { done: 0, reason: 'no db/token' };
  const now = Date.now();
  const budget = await planBudget(env, now);
  const count = { writes: 0 };
  const db = countingDb(env.DB, count);

  // API の上限と、この回に見えた残り回数の最小値を記録する（/api/health で確認できる）
  const rate = { limit: null, lowest: null };
  const ctl = { deadline: now + DEADLINE_MS, reserve: budget.reserve, remaining: null };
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
        await db.prepare(`UPDATE route_queue SET next_at = ? ${where}`).bind(now + 10 * 60e3, ...id).run();
        throw e;
      }
      const found = res.fares.length > 0;
      if (found) await saveFares(db, job.origin, job.kind, res.fares, now);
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
        await db.prepare('UPDATE queue SET next_at = ? WHERE origin = ? AND m = ?').bind(now + 10 * 60e3, job.origin, job.m).run();
        throw e;
      }
      const found = res.fares.length > 0;
      if (found) await saveFares(db, job.origin, 'ow', res.fares, now);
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
        await db.prepare('UPDATE rt_queue SET next_at = ? WHERE origin = ? AND m = ?').bind(now + 10 * 60e3, job.origin, job.m).run();
        throw e;
      }
      const found = res.fares.length > 0;
      if (found) await saveFares(db, job.origin, 'rt', res.fares, now);
      const empty = found ? 0 : job.empty + 1;
      await db.prepare('UPDATE rt_queue SET next_at = ?, empty = ?, fetched_at = ? WHERE origin = ? AND m = ?')
        .bind(now + backoff(found, empty, job.priority < 0 ? 12 : 24, 6, 24 * 30), empty, now, job.origin, job.m).run();
    }, ctl);
  }

  // 1 日 1 回、古いデータを消す
  const d = new Date(now);
  if (d.getUTCHours() === 18 && d.getUTCMinutes() === 0) {
    await db.prepare('DELETE FROM fares WHERE month < ?').bind(monthAfter(-12, d)).run();
    // 過ぎた月と、30 日間検索されていない路線は収集をやめる
    await db.prepare('DELETE FROM route_queue WHERE month < ? OR searched_at < ?')
      .bind(monthAfter(0, d), now - 30 * DAY).run();
    await db.prepare('DELETE FROM api_use WHERE minute < ?').bind(Math.floor((now - DAY) / 60e3)).run().catch(() => {});
  }

  // 次回の見積もりに使う値（今日の書き込み行数の累計と、1 件あたりの書き込み行数の移動平均）
  const jobsDone = routes.done + ow.done + rt.done;
  budget.writesToday += count.writes + 2; // +2 は runs への記録
  if (jobsDone > 0) budget.perJob = Math.max(1, Math.round((budget.perJob * 3 + count.writes / jobsDone) / 4));
  const stopped = routes.stopped || ow.stopped || rt.stopped;
  return { routes: routes.done, done: ow.done, rt: rt.done, writes: count.writes, rate, budget, ...(stopped ? { stopped } : {}) };
}
