// 画面に依存しない小さな関数（日付・書式・距離）。ブラウザと Worker、テストから使う

// ---------- 文字列 ----------
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- 距離・航路 ----------
const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;

/** 2 点間の大圏距離（km） */
export function distKm(lat1, lon1, lat2, lon2) {
  const p1 = toRad(lat1), p2 = toRad(lat2);
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(toRad(lon2 - lon1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
/** 空港どうしの距離（{lat, lon} を持つもの） */
export const distA = (a, b) => distKm(a.lat, a.lon, b.lat, b.lon);
/** 直行便のおおよその所要時間（時間） */
export const estHours = (km) => km / 800 + 0.5;

/** 大圏航路の点列（日付変更線をまたいでも途切れないよう経度を連続にする） */
export function gcPoints(a, b, n = 64) {
  const f1 = toRad(a.lat), l1 = toRad(a.lon), f2 = toRad(b.lat), l2 = toRad(b.lon);
  const d = 2 * Math.asin(Math.sqrt(Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin((l2 - l1) / 2) ** 2));
  if (d === 0) return [[a.lat, a.lon]];
  const pts = [];
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const A = Math.sin((1 - t) * d) / Math.sin(d), B = Math.sin(t * d) / Math.sin(d);
    const x = A * Math.cos(f1) * Math.cos(l1) + B * Math.cos(f2) * Math.cos(l2);
    const y = A * Math.cos(f1) * Math.sin(l1) + B * Math.cos(f2) * Math.sin(l2);
    const z = A * Math.sin(f1) + B * Math.sin(f2);
    const lat = toDeg(Math.atan2(z, Math.sqrt(x * x + y * y)));
    let lon = toDeg(Math.atan2(y, x));
    if (prev !== null) {
      while (lon - prev > 180) lon -= 360;
      while (lon - prev < -180) lon += 360;
    }
    prev = lon;
    pts.push([lat, lon]);
  }
  return pts;
}

// ---------- 日付（'YYYY-MM-DD' の文字列で扱う。端末の時刻帯） ----------
const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
export const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d); };
/** a − b の日数 */
export const dayDiff = (a, b) => Math.round((parseDate(a) - parseDate(b)) / 864e5);
/** 'YYYY-MM-DD' → 'YYYY-MM' */
export const ym = (s) => s.slice(0, 7);
/** 'YYYY-MM' の k か月後 */
export const monthAdd = (m, k) => { const d = parseDate(m + '-01'); d.setMonth(d.getMonth() + k); return isoDate(d).slice(0, 7); };
export const today = () => isoDate(new Date());

// ---------- 表示用の書式 ----------
export const WD = ['日', '月', '火', '水', '木', '金', '土'];
export const fmtDate = (s) => { if (!s) return ''; const d = parseDate(s); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
export const fmtYen = (n) => '¥' + Math.round(n).toLocaleString('ja-JP');
export const fmtKm = (n) => Math.round(n).toLocaleString('ja-JP') + ' km';
/** 時間 → 「3時間20分」（10 分単位） */
export function fmtDur(h) {
  const m = Math.round((h * 60) / 10) * 10;
  return `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + '分' : ''}`;
}
const MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 'YYYY-MM' → 'February 2027' */
export const monthEn = (s) => `${MONTH_EN[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}`;
/** 観測からの経過時間 → 「3時間前」 */
export function agoText(iso, now = Date.now()) {
  const h = (now - Date.parse(iso)) / 3600e3;
  if (!(h >= 0)) return '';
  return h < 1 ? '1時間以内' : h < 48 ? `${Math.round(h)}時間前` : `${Math.round(h / 24)}日前`;
}
