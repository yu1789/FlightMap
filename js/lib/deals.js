// お得・エラー運賃の判定（サーバーに貯めた「普段の価格」= 観測価格の中央値と比べる）
export const DEAL_RATIO = 0.7;   // 普段の 7 割以下 → お得
export const ERROR_RATIO = 0.45; // 普段の 45% 以下 → エラー運賃の可能性
export const MIN_SAMPLES = 3;    // 普段の価格を信用する最低観測数

/** 運賃 f（price, typical, samples）がお得なら { kind: 'deal'|'err', off: 何%安いか, label } */
export function dealOf(f) {
  if (!f || !f.typical || f.samples < MIN_SAMPLES) return null;
  const r = f.price / f.typical;
  const off = Math.round((1 - r) * 100);
  if (r <= ERROR_RATIO) return { kind: 'err', off, label: 'エラー運賃?' };
  if (r <= DEAL_RATIO) return { kind: 'deal', off, label: 'お得' };
  return null;
}

export const dealBadge = (d) => (d ? `<span class="deal ${d.kind}" title="普段より${d.off}%安い">${d.label} −${d.off}%</span>` : '');
