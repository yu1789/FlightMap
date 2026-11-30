-- ワンワールド加盟航空会社の拠点都市を自動収集で優先する（priority = -1）
-- AA: DFW CLT CHI MIA NYC LAX PHL PHX WAS / BA: LON / CX: HKG / AY: HEL / IB: MAD
-- JL: TYO OSA / MH: KUL / QF: SYD MEL BNE PER / QR: DOH / RJ: AMM / UL: CMB
-- AS: SEA ANC PDX SFO / HA: HNL / AT: CMN / FJ: NAN / WY: MCT
UPDATE queue SET priority = -1 WHERE origin IN (
  'DFW','CLT','CHI','MIA','NYC','LAX','PHL','PHX','WAS','LON','HKG','HEL','MAD',
  'TYO','OSA','KUL','SYD','MEL','BNE','PER','DOH','AMM','CMB','SEA','ANC','PDX','SFO',
  'HNL','CMN','NAN','MCT'
);
-- 優先分だけを素早く取り出すための索引
CREATE INDEX IF NOT EXISTS queue_prio ON queue (priority, next_at) WHERE priority < 0;
