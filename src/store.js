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

// 日付の条件（YYYY-MM-DD はその日、YYYY-MM はその月、空なら何でも）に合うか
const dateMatch = (day, spec) => !spec || (spec.length === 10 ? day === spec : day.startsWith(spec));

/**
 * 検索結果に、貯めた運賃（今は API に無いもの）と「普段の価格」を足す。
 * 片道・往復とも、出発日（と往復なら帰りの日）の条件に合う貯めた運賃を追加する。
 */
export async function enrich(db, q, fares) {
  if (!db) return fares;
  const origin = q.origin.toUpperCase();
  const kind = q.one_way === 'false' ? 'rt' : 'ow';
  const dep = q.departure_at || '';
  const ret = kind === 'rt' ? q.return_at || '' : '';
  const today = new Date().toISOString().slice(0, 10);

  const statRow = await db.prepare('SELECT data FROM stats WHERE origin = ? AND kind = ?').bind(origin, kind).first();
  const stats = statRow ? JSON.parse(statRow.data) : {};

  const months = dep ? [ym(dep)] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => monthAfter(i));
  const rows = await db.prepare(
    `SELECT data FROM fares WHERE origin = ? AND kind = ? AND month IN (${months.map(() => '?').join(',')})`,
  ).bind(origin, kind, ...months).all();
  const liveDest = new Set(fares.map((f) => f.destination_airport));
  const dest = (q.destination || '').toUpperCase();
  const extra = [];
  for (const r of rows.results || []) {
    for (const e of Object.values(JSON.parse(r.data))) {
      const day = e.t.slice(0, 10);
      if (day < today || liveDest.has(e.d)) continue;
      if (dest && e.d !== dest && e.dc !== dest) continue;
      if (q.direct === 'true' && (e.x > 0 || e.rx > 0)) continue;
      if (!dateMatch(day, dep)) continue;
      if (kind === 'rt' && (!e.r || !dateMatch(e.r.slice(0, 10), ret))) continue;
      extra.push(unpack(e));
    }
  }
  const out = fares.concat(extra);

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

/** 利用者の検索で料金 API を呼んだ回数を記録する（1 分ごとに集計） */
export async function noteApiUse(db, calls, now = Date.now()) {
  await db.prepare('INSERT INTO api_use (minute, calls) VALUES (?, ?) ON CONFLICT(minute) DO UPDATE SET calls = calls + excluded.calls')
    .bind(Math.floor(now / 60e3), calls).run();
}
