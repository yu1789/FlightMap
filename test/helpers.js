// テスト用の補助
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/** ブラウザ用のデータファイル（window.AIRPORT_DATA などを置く）を Node で読み込む */
export function loadBrowserData() {
  globalThis.window = globalThis;
  for (const f of ['airports.js', 'airports-extra.js', 'airlines.js']) {
    vm.runInThisContext(readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8'), { filename: f });
  }
}

/**
 * D1 の代わりの簡易データベース。prepare(sql).bind(...).first()/all()/run() と batch() を持つ。
 * handler(sql, args, method) が返した値を、そのまま結果にする。書き込んだ文は writes に残る。
 */
export function fakeDb(handler = () => null) {
  const writes = [];
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    first: async () => handler(sql, args, 'first'),
    all: async () => handler(sql, args, 'all') || { results: [] },
    run: async () => { writes.push({ sql, args }); return handler(sql, args, 'run') || { meta: { rows_written: 1 } }; },
  });
  return {
    writes,
    prepare: (sql) => stmt(sql),
    batch: async (sts) => sts.map((s) => { writes.push({ sql: s.sql, args: s.args }); return { meta: { rows_written: 1 } }; }),
  };
}
