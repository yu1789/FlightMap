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
    for (const f of list) {
      const key = f.destination_airport || f.destination;
      const cur = data[key];
      const curValid = cur && cur.t.slice(0, 10) >= today && now - cur.s < FRESH;
      if (!curValid || +f.price <= cur.p) data[key] = pack(f, now);
    }
    // 出発日を過ぎた運賃は捨てる
    for (const k of Object.keys(data)) if (data[k].t.slice(0, 10) < today) delete data[k];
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
  for (const [key, price] of cheapest) {
    const s = stats[key] || (stats[key] = { p: [], t: 0 });
    if (s.p[s.p.length - 1] === price && sec - s.t < OBS_GAP) continue;
    s.p.push(price);
    if (s.p.length > HIST_MAX) s.p.splice(0, s.p.length - HIST_MAX);
    s.t = sec;
  }
  writes.push(db.prepare(
    `INSERT INTO stats (origin, kind, data, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (origin, kind) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  ).bind(origin, kind, JSON.stringify(stats), now));
  await db.batch(writes);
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

/** 検索された路線を取得する（自動収集の最優先分）。取得した数と、API の残り回数を返す */
async function collectRoutes(env, fetchLive, token, limit, now) {
  const db = env.DB;
  const { results: jobs = [] } = await db.prepare(
    'SELECT origin, destination, kind, month, empty FROM route_queue WHERE next_at <= ? ORDER BY hits DESC, next_at LIMIT ?',
  ).bind(now, limit).all();
  let done = 0, remaining = null;
  for (const job of jobs) {
    let res;
    try {
      res = await fetchLive({ origin: job.origin, destination: job.destination, departure_at: job.month,
        one_way: job.kind === 'rt' ? 'false' : 'true' }, false, token);
    } catch (e) {
      await db.prepare('UPDATE route_queue SET next_at = ? WHERE origin = ? AND destination = ? AND kind = ? AND month = ?')
        .bind(now + 10 * 60e3, job.origin, job.destination, job.kind, job.month).run();
      return { done, remaining: 0 };
    }
    const found = res.fares.length > 0;
    if (found) await saveFares(db, job.origin, job.kind, res.fares, now);
    // データがあれば 6 時間後、無ければ 3 時間 → 6 時間 → … 最大 7 日後に再挑戦
    const empty = found ? 0 : job.empty + 1;
    const wait = found ? 6 * 3600e3 : Math.min(3 * 3600e3 * 2 ** (empty - 1), 7 * 24 * 3600e3);
    await db.prepare('UPDATE route_queue SET next_at = ?, empty = ?, fetched_at = ? WHERE origin = ? AND destination = ? AND kind = ? AND month = ?')
      .bind(now + wait, empty, now, job.origin, job.destination, job.kind, job.month).run();
    done++;
    remaining = res.remaining;
    if (remaining != null && remaining < (+env.COLLECT_RESERVE || 300)) break;
  }
  return { done, remaining };
}

/**
 * 自動収集（Cron から 1 分ごと）。予定表の古いものから順に、出発都市ごとの
 * 「目的地別の最安値」を取得して貯める。API の残り枠が reserve を切ったら止める。
 */
export async function collect(env, fetchLive) {
  const db = env.DB;
  const token = (env.TRAVELPAYOUTS_TOKEN || '').trim();
  if (!db || !token) return { done: 0, reason: 'no db/token' };
  let perRun = +env.COLLECT_PER_RUN || 4;
  const reserve = +env.COLLECT_RESERVE || 300;
  const now = Date.now();
  // API の上限と、この回に見えた残り回数の最小値を記録する（/api/health で確認できる）
  const rate = { limit: null, lowest: null };
  const baseFetch = fetchLive;
  const fetchTracked = async (...args) => {
    const r = await baseFetch(...args);
    if (r.limit != null) rate.limit = r.limit;
    if (r.remaining != null) rate.lowest = rate.lowest == null ? r.remaining : Math.min(rate.lowest, r.remaining);
    return r;
  };
  fetchLive = fetchTracked;
  const out = (routes, rt, done, stopped) => ({ routes, rt, done, rate, ...(stopped ? { stopped } : {}) });
  // 0. 目的地を指定して検索された路線（検索回数の多い順）を最優先
  const routes = await collectRoutes(env, fetchLive, token, perRun, now);
  perRun -= routes.done;
  if (perRun <= 0) return out(routes.done, 0, 0);
  if (routes.remaining != null && routes.remaining < reserve) return out(routes.done, 0, 0, 'reserve');
  // 往復の分を残して、片道を先に取得する（往復のせいで片道が止まらないように）
  const rtBudget = Math.min(+env.COLLECT_RT_PER_RUN || 1, perRun);
  const owBudget = perRun - rtBudget;
  perRun = owBudget;
  // 1. 利用者が出発地として検索した都市（検索回数の多い順）を優先
  const { results: hot = [] } = await db.prepare(
    'SELECT origin, m, empty, searched_at, priority FROM queue WHERE hits > 0 AND next_at <= ? ORDER BY hits DESC LIMIT ?',
  ).bind(now, perRun).all();
  // 2. ワンワールド加盟社の拠点都市（priority < 0、migrations/0005）
  // 3. 残りの枠で、取得予定の古い順
  let jobs = hot;
  const seen = new Set(hot.map((j) => `${j.origin}|${j.m}`));
  const add = (rows) => { for (const j of rows) if (jobs.length < perRun && !seen.has(`${j.origin}|${j.m}`)) { seen.add(`${j.origin}|${j.m}`); jobs.push(j); } };
  if (jobs.length < perRun) {
    const { results: ow = [] } = await db.prepare(
      'SELECT origin, m, empty, searched_at, priority FROM queue WHERE priority < 0 AND next_at <= ? ORDER BY priority, next_at LIMIT ?',
    ).bind(now, perRun).all();
    add(ow);
  }
  if (jobs.length < perRun) {
    const { results: rest = [] } = await db.prepare(
      'SELECT origin, m, empty, searched_at, priority FROM queue WHERE next_at <= ? ORDER BY next_at, priority LIMIT ?',
    ).bind(now, perRun * 2).all();
    add(rest);
  }

  let done = 0, stopped = null;
  for (const job of perRun > 0 ? jobs : []) {
    const month = monthAfter(job.m);
    let res;
    try {
      res = await fetchLive({ origin: job.origin, departure_at: month, one_way: 'true' }, true, token);
    } catch (e) {
      // 429 などは次回に回す
      await db.prepare('UPDATE queue SET next_at = ? WHERE origin = ? AND m = ?').bind(now + 10 * 60e3, job.origin, job.m).run();
      stopped = 'error';
      break;
    }
    const found = res.fares.length > 0;
    if (found) await saveFares(db, job.origin, 'ow', res.fares, now);
    // データがあれば 1 日後（直近 7 日に検索された都市は 6 時間後）、
    // 無ければ 6 時間 → 12 時間 → … 最大 30 日後に再挑戦
    const empty = found ? 0 : job.empty + 1;
    const popular = job.searched_at && now - job.searched_at < 7 * 24 * 3600e3;
    // 検索された都市は 6 時間、ワンワールド拠点は 12 時間、それ以外は 24 時間ごとに更新
    const wait = found ? (popular ? 6 : job.priority < 0 ? 12 : 24) * 3600e3 : Math.min(6 * 3600e3 * 2 ** (empty - 1), 30 * 24 * 3600e3);
    await db.prepare('UPDATE queue SET next_at = ?, empty = ?, fetched_at = ? WHERE origin = ? AND m = ?')
      .bind(now + wait, empty, now, job.origin, job.m).run();
    done++;
    if (res.remaining != null && res.remaining < reserve) { stopped = 'reserve'; break; }
  }

  // 2. 往復（毎回 COLLECT_RT_PER_RUN 件。往復の「普段の価格」を貯める）
  const rt = stopped ? { done: 0 } : await collectRoundTrips(env, fetchLive, token, rtBudget, now);

  // 1 日 1 回、1 年以上前の月のデータを消す
  const d = new Date(now);
  if (d.getUTCHours() === 18 && d.getUTCMinutes() === 0) {
    await db.prepare('DELETE FROM fares WHERE month < ?').bind(monthAfter(-12, d)).run();
    // 過ぎた月と、30 日間検索されていない路線は収集をやめる
    await db.prepare('DELETE FROM route_queue WHERE month < ? OR searched_at < ?')
      .bind(monthAfter(0, d), now - 30 * 24 * 3600e3).run();
  }
  return out(routes.done, rt.done, done, stopped);
}

/** 往復運賃の取得（出発都市・月ごとに、行き先別の最安の往復） */
async function collectRoundTrips(env, fetchLive, token, limit, now) {
  const db = env.DB;
  if (limit <= 0) return { done: 0, remaining: null };
  let jobs = [];
  try {
    ({ results: jobs = [] } = await db.prepare(
      'SELECT origin, m, empty, priority FROM rt_queue WHERE next_at <= ? ORDER BY next_at, priority LIMIT ?',
    ).bind(now, limit).all());
  } catch (e) {
    return { done: 0, remaining: null }; // rt_queue が未作成（migrations/0006 未適用）
  }
  let done = 0, remaining = null;
  for (const job of jobs) {
    let res;
    try {
      res = await fetchLive({ origin: job.origin, departure_at: monthAfter(job.m), one_way: 'false' }, true, token);
    } catch (e) {
      await db.prepare('UPDATE rt_queue SET next_at = ? WHERE origin = ? AND m = ?').bind(now + 10 * 60e3, job.origin, job.m).run();
      return { done, remaining: 0 };
    }
    const found = res.fares.length > 0;
    if (found) await saveFares(db, job.origin, 'rt', res.fares, now);
    const empty = found ? 0 : job.empty + 1;
    const wait = found ? (job.priority < 0 ? 12 : 24) * 3600e3 : Math.min(6 * 3600e3 * 2 ** (empty - 1), 30 * 24 * 3600e3);
    await db.prepare('UPDATE rt_queue SET next_at = ?, empty = ?, fetched_at = ? WHERE origin = ? AND m = ?')
      .bind(now + wait, empty, now, job.origin, job.m).run();
    done++;
    remaining = res.remaining;
  }
  return { done, remaining };
}
