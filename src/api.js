// 料金 API（Travelpayouts / Aviasales Data API）。Worker と PC の自動収集（tools/pc-collector.mjs）の両方から使う
export const API_URL = 'https://api.travelpayouts.com/aviasales/v3/prices_for_dates';

/** 料金を取得する。失敗したら status 付きの例外を投げる */
export async function fetchLive(q, unique, token) {
  const params = {
    origin: q.origin || '', destination: q.destination || '',
    departure_at: q.departure_at || '', return_at: q.return_at || '',
    one_way: q.one_way || 'true', direct: q.direct || 'false',
    currency: 'jpy', sorting: 'price', unique: unique ? 'true' : 'false',
    limit: '1000', page: '1',
  };
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const res = await fetch(`${API_URL}?${qs}`, { headers: { 'X-Access-Token': token } });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  const data = await res.json();
  if (data.success === false) throw new Error(data.error || 'API error');
  const fares = (data.data || []).map((f) => {
    const link = f.link || '';
    return { ...f, link: link.startsWith('/') ? 'https://www.aviasales.com' + link : link };
  });
  // 今の 1 分間に残っている API の回数（自動収集が利用者の分を食わないように使う）
  const rem = res.headers.get('X-Rate-Limit-Remaining');
  const lim = res.headers.get('X-Rate-Limit');
  return { fares, demo: false, currency: 'JPY', remaining: rem == null ? null : +rem, limit: lim == null ? null : +lim };
}
