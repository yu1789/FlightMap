-- 利用者の検索で使った料金 API の回数（1 分ごと）。自動収集の量を利用状況に合わせて調整する（src/store.js planBudget）
CREATE TABLE IF NOT EXISTS api_use (
  minute INTEGER PRIMARY KEY,  -- UNIX 時刻(分)
  calls INTEGER NOT NULL       -- その 1 分間に利用者の検索で API を呼んだ回数
);
