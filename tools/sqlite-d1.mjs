// Node 標準の SQLite（node:sqlite）を、Cloudflare D1 と同じ書き方で使えるようにする包み。
// src/collect.js などの D1 用のコードを、そのまま PC のデータベースで動かすために使う
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

export function openD1(path) {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const cache = new Map();
  const prep = (sql) => {
    if (!cache.has(sql)) cache.set(sql, raw.prepare(sql));
    return cache.get(sql);
  };
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: prep(sql).all(...args), meta: {} }),
    first: async () => prep(sql).get(...args) ?? null,
    run: async () => { const r = prep(sql).run(...args); return { meta: { rows_written: Number(r.changes) } }; },
    runSync: () => prep(sql).run(...args),
  });
  return {
    raw,
    prepare: (sql) => stmt(sql),
    async batch(sts) {
      raw.exec('BEGIN');
      try {
        const out = sts.map((s) => ({ meta: { rows_written: Number(s.runSync().changes) } }));
        raw.exec('COMMIT');
        return out;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
    async exec(sql) { raw.exec(sql); },
    close: () => raw.close(),
  };
}

/** migrations/ の SQL を、まだ適用していないものだけ順に適用する */
export function migrate(db, dir) {
  db.raw.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY)');
  const done = new Set(db.raw.prepare('SELECT name FROM _migrations').all().map((r) => r.name));
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (done.has(f)) continue;
    db.raw.exec('BEGIN');
    try {
      db.raw.exec(readFileSync(new URL(f, dir), 'utf8'));
      db.raw.prepare('INSERT INTO _migrations (name) VALUES (?)').run(f);
      db.raw.exec('COMMIT');
    } catch (e) {
      db.raw.exec('ROLLBACK');
      throw new Error(`${f}: ${e.message}`);
    }
  }
}
