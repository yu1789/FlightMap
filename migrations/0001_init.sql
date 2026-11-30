-- 料金データの蓄積（src/store.js）
CREATE TABLE IF NOT EXISTS fares (
  origin TEXT NOT NULL,      -- 出発の都市/空港コード
  kind TEXT NOT NULL,        -- 'ow' 片道 / 'rt' 往復
  month TEXT NOT NULL,       -- 出発月 YYYY-MM
  data TEXT NOT NULL,        -- { 目的地空港: 最安の運賃 } の JSON
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (origin, kind, month)
);

CREATE TABLE IF NOT EXISTS stats (
  origin TEXT NOT NULL,
  kind TEXT NOT NULL,
  data TEXT NOT NULL,        -- { 目的地空港: { p: [観測価格], t: 最終観測(秒) } } の JSON
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (origin, kind)
);

-- 自動収集の予定表。m は「今月から何か月先か」
CREATE TABLE IF NOT EXISTS queue (
  origin TEXT NOT NULL,
  m INTEGER NOT NULL,
  priority INTEGER NOT NULL DEFAULT 1,   -- 0 = 主要空港を優先
  next_at INTEGER NOT NULL DEFAULT 0,    -- この時刻(ms)以降に取得
  empty INTEGER NOT NULL DEFAULT 0,      -- 連続でデータが無かった回数
  fetched_at INTEGER,
  PRIMARY KEY (origin, m)
);
CREATE INDEX IF NOT EXISTS queue_next ON queue (next_at, priority);
