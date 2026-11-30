// 自動収集の予定表（queue）を作る SQL を書き出す
//   node tools/build-queue.mjs > migrations/0002_queue.sql
// 空港データの都市コードごとに、今月〜5 か月先の 6 件を登録する（既にあれば何もしない）。
import { readFileSync } from 'node:fs';

const MONTHS = 6;
const read = (f) => (readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8').match(/`([\s\S]*)`/) || [, ''])[1]
  .trim().split('\n').filter(Boolean).map((l) => l.trim().split('|'));

const prio = new Map();
for (const [file, p] of [['airports.js', 0], ['airports-extra.js', 1]]) {
  for (const f of read(file)) {
    const metro = f[7] || f[0];
    if (!prio.has(metro) || p < prio.get(metro)) prio.set(metro, p);
  }
}

const rows = [];
for (const [code, p] of prio) for (let m = 0; m < MONTHS; m++) rows.push(`('${code}',${m},${p})`);
let sql = '-- 自動生成: node tools/build-queue.mjs\n';
for (let i = 0; i < rows.length; i += 500) {
  sql += `INSERT OR IGNORE INTO queue (origin, m, priority) VALUES\n${rows.slice(i, i + 500).join(',\n')};\n`;
}
process.stdout.write(sql);
console.error(`${prio.size} cities x ${MONTHS} months = ${rows.length} rows`);
