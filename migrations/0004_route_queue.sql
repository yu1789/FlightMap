-- 目的地を指定して検索された路線を優先して収集する
CREATE TABLE IF NOT EXISTS route_queue (
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  kind TEXT NOT NULL,                   -- 'ow' 片道 / 'rt' 往復
  month TEXT NOT NULL,                  -- 出発月 YYYY-MM
  hits INTEGER NOT NULL DEFAULT 0,      -- 検索された回数
  searched_at INTEGER NOT NULL,         -- 最後に検索された時刻(ms)
  next_at INTEGER NOT NULL DEFAULT 0,   -- この時刻(ms)以降に取得
  empty INTEGER NOT NULL DEFAULT 0,     -- 連続でデータが無かった回数
  fetched_at INTEGER,
  PRIMARY KEY (origin, destination, kind, month)
);
CREATE INDEX IF NOT EXISTS route_queue_next ON route_queue (next_at);
