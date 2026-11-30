// 画面が読み込むファイルが、すべて公開対象（.assetsignore で除外されていない）になっているか
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

// .assetsignore は「* で全部除外し、! で公開するものを戻す」書き方。gitignore と同じく後ろの行が優先
const rules = read('.assetsignore').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const toRe = (pat) => new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$');
function published(path) {
  let ok = true;
  for (const r of rules) {
    const neg = r.startsWith('!');
    const pat = neg ? r.slice(1) : r;
    if (pat.endsWith('/')) continue; // ディレクトリの行はファイルには直接当てはまらない
    // 「/」を含まないパターンは、どの階層のファイル名にも当てはまる
    const target = pat.includes('/') ? path : path.split('/').pop();
    if (toRe(pat).test(target)) ok = neg;
  }
  return ok;
}

// 画面が読むファイル: index.html の <script src> / <link href> と、そこから import されるもの
function referenced() {
  const html = read('index.html');
  const files = new Set([...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((u) => !/^(https?:|#|data:)/.test(u)));
  const queue = [...files].filter((f) => f.endsWith('.js'));
  while (queue.length) {
    const f = queue.pop();
    const dir = f.split('/').slice(0, -1).join('/');
    for (const m of read(f).matchAll(/^\s*import[^'"]*['"](\.[^'"]+)['"]/gm)) {
      const parts = [...dir.split('/'), ...m[1].split('/')].filter((x) => x && x !== '.');
      const out = [];
      for (const p of parts) (p === '..' ? out.pop() : out.push(p));
      const path = out.join('/');
      if (!files.has(path)) { files.add(path); queue.push(path); }
    }
  }
  return [...files];
}

test('画面が読み込むファイルはすべて公開される', () => {
  const files = referenced();
  assert.ok(files.includes('js/app.js') && files.includes('js/lib/util.js'), files.join(', '));
  for (const f of files) {
    assert.ok(statSync(new URL(f, root)).isFile(), `${f} が無い`);
    assert.ok(published(f), `${f} が .assetsignore で除外されている`);
  }
});

test('サーバー側のファイルや秘密情報は公開されない', () => {
  for (const f of ['.env', 'src/worker.js', 'wrangler.jsonc', 'package.json', 'migrations/0001_init.sql', 'test/util.test.js']) {
    assert.equal(published(f), false, f);
  }
  // js/ 以下に置いたファイルは公開される（置き忘れの確認）
  for (const f of readdirSync(new URL('js/lib/', root))) assert.ok(published(`js/lib/${f}`), f);
});
