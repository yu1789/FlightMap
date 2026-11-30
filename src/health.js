// 自動収集の動作記録と、状態確認（/api/health）
//
// Cloudflare の無料プランは 1 回の処理の CPU 時間が約 10ms。超えると処理が途中で止められて
// 記録が残らないため、「最後の実行からの経過時間」と「直近 1 時間の実行回数」で異常を検知する。

const HOUR = 3600e3;

/** 自動収集を 1 回実行し、結果（所要時間・取得数・エラー）を runs に記録する */
export async function runAndRecord(env, task) {
  const start = Date.now();
  let result = null, error = null;
  try {
    result = await task();
  } catch (e) {
    error = String((e && e.stack) || e).slice(0, 500);
  }
  const ms = Date.now() - start;
  if (env.DB) {
    try {
      await env.DB.prepare('INSERT INTO runs (ts, ms, result, error) VALUES (?, ?, ?, ?)')
        .bind(start, ms, result ? JSON.stringify(result) : null, error).run();
      // 1 日 1 回、7 日より前の記録を消す
      const d = new Date(start);
      if (d.getUTCHours() === 19 && d.getUTCMinutes() === 0) {
        await env.DB.prepare('DELETE FROM runs WHERE ts < ?').bind(start - 7 * 24 * HOUR).run();
      }
    } catch (e) {
      console.error('record run failed', e);
    }
  }
  console.log('collect', ms + 'ms', error || JSON.stringify(result));
  return { ts: start, result, error, ms };
}

/** 状態確認。問題がなければ 200、あれば 503 と理由を返す */
export async function health(env) {
  const now = Date.now();
  const out = { ok: true, problems: [], checkedAt: new Date(now).toISOString() };
  if (!env.DB) return { ...out, ok: false, problems: ['データベース(DB)が設定されていません'] };
  if (!(env.TRAVELPAYOUTS_TOKEN || '').trim()) out.problems.push('料金 API のトークンが未設定です（デモ価格で動作中）');

  const last = await env.DB.prepare('SELECT ts, ms, result, error FROM runs ORDER BY ts DESC LIMIT 1').first();
  const hour = await env.DB.prepare(
    'SELECT COUNT(*) AS runs, SUM(error IS NOT NULL) AS errors, AVG(ms) AS avg_ms, MAX(ms) AS max_ms FROM runs WHERE ts > ?',
  ).bind(now - HOUR).first();
  const first = await env.DB.prepare('SELECT MIN(ts) AS ts FROM runs').first();
  const lastError = await env.DB.prepare('SELECT ts, error FROM runs WHERE error IS NOT NULL ORDER BY ts DESC LIMIT 1').first();
  const queue = await env.DB.prepare(
    'SELECT COUNT(*) AS jobs, SUM(fetched_at IS NOT NULL) AS fetched, SUM(fetched_at > ?) AS fetched_last_hour FROM queue',
  ).bind(now - HOUR).first();

  out.lastRun = last ? { at: new Date(last.ts).toISOString(), agoSec: Math.round((now - last.ts) / 1000), ms: last.ms, result: last.result && JSON.parse(last.result), error: last.error } : null;
  out.lastHour = { runs: hour.runs || 0, errors: hour.errors || 0, avgMs: Math.round(hour.avg_ms || 0), maxMs: hour.max_ms || 0 };
  out.lastError = lastError ? { at: new Date(lastError.ts).toISOString(), error: lastError.error } : null;
  out.queue = { jobs: queue.jobs, fetched: queue.fetched, fetchedLastHour: queue.fetched_last_hour || 0 };
  // PC が集めているときは予定表が PC 側にあるので、PC が送ってきた進み具合を出す
  if (out.lastRun && out.lastRun.result && out.lastRun.result.queue) out.queue = { ...out.lastRun.result.queue, source: 'pc' };

  // 1 分ごとに動くはずなので、5 分以上止まっている・1 時間で 30 回未満・エラーが 10 回以上なら異常
  if (!last) out.problems.push('自動収集の記録がまだありません');
  else if (now - last.ts > 5 * 60e3) out.problems.push(`自動収集が ${Math.round((now - last.ts) / 60e3)} 分間動いていません（CPU 時間の上限で止められている可能性）`);
  // 記録が 1 時間分たまるまでは回数を判定しない（デプロイ直後の誤報を防ぐ）
  if (last && first.ts < now - HOUR && out.lastHour.runs < 30) out.problems.push(`直近 1 時間の実行が ${out.lastHour.runs} 回しかありません（通常は約 60 回）`);
  if (out.lastHour.errors >= 10) out.problems.push(`直近 1 時間にエラーが ${out.lastHour.errors} 回あります`);
  out.ok = !out.problems.some((p) => !p.startsWith('料金 API のトークン'));
  return out;
}
