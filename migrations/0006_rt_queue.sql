-- 往復運賃の自動収集の予定表（片道の queue と同じ形）
-- 主要空港とワンワールド拠点（queue の priority <= 0）を対象にする
CREATE TABLE IF NOT EXISTS rt_queue (
  origin TEXT NOT NULL,
  m INTEGER NOT NULL,                    -- 今月から何か月先か
  priority INTEGER NOT NULL DEFAULT 0,
  next_at INTEGER NOT NULL DEFAULT 0,
  empty INTEGER NOT NULL DEFAULT 0,
  fetched_at INTEGER,
  PRIMARY KEY (origin, m)
);
CREATE INDEX IF NOT EXISTS rt_queue_next ON rt_queue (next_at, priority);
INSERT OR IGNORE INTO rt_queue (origin, m, priority) SELECT origin, m, priority FROM queue WHERE priority <= 0;
