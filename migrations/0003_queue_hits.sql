-- 利用者が出発地として検索した都市を優先して収集する
ALTER TABLE queue ADD COLUMN hits INTEGER NOT NULL DEFAULT 0;  -- 出発地として検索された回数
ALTER TABLE queue ADD COLUMN searched_at INTEGER;              -- 最後に検索された時刻(ms)
-- 検索された行だけの索引（全行を読まずに優先分を取り出す）
CREATE INDEX IF NOT EXISTS queue_hot ON queue (hits DESC) WHERE hits > 0;
