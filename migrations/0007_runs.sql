-- 自動収集の実行記録（src/health.js、/api/health で使う）
CREATE TABLE IF NOT EXISTS runs (
  ts INTEGER PRIMARY KEY,   -- 開始時刻(ms)
  ms INTEGER NOT NULL,      -- 所要時間(ms、待ち時間を含む)
  result TEXT,              -- 取得数などの JSON
  error TEXT                -- エラー内容（あれば）
);
