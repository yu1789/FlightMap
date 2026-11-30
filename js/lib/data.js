// 空港・航空会社のデータ（js/airports.js, js/airports-extra.js, js/airlines.js が window に置いたもの）
export const REGIONS = {
  EA: '東アジア', SEA: '東南アジア', SA: '南アジア', ME: '中東', EU: 'ヨーロッパ',
  AF: 'アフリカ', NA: '北米', LA: '中南米', OC: 'オセアニア・太平洋',
};

/** 1 行 = 「コード|都市|都市(英)|国|緯度|経度|地域|都市コード|補足」 */
export const parseAirports = (text, minor) => (text || '').trim().split('\n').filter(Boolean).map((line) => {
  const [code, city, cityEn, country, lat, lon, region, metro, note] = line.trim().split('|');
  return { code, city, cityEn, country, lat: +lat, lon: +lon, region, metro: metro || code, note: note || '', minor };
});

const g = globalThis;
// 主要空港（AIRPORT_DATA）と、定期便のあるその他の空港（AIRPORT_DATA_EXTRA。minor 扱い）
export const AIRPORTS = [...parseAirports(g.AIRPORT_DATA, false), ...parseAirports(g.AIRPORT_DATA_EXTRA, true)];
export const byCode = new Map(AIRPORTS.map((a) => [a.code, a]));
const groupBy = (key) => {
  const m = new Map();
  AIRPORTS.forEach((a) => {
    if (!m.has(a[key])) m.set(a[key], []);
    m.get(a[key]).push(a);
  });
  return m;
};
export const byCountry = groupBy('country');
export const byMetro = groupBy('metro');

// 料金APIが返す都市コードのうち、空港コードと異なるもの
const CITY_ALIAS = {
  CHI: 'ORD', WAS: 'IAD', HOU: 'IAH', ROM: 'FCO', STO: 'ARN', SAO: 'GRU', RIO: 'GIG', BUE: 'EZE',
  YTO: 'YYZ', YMQ: 'YUL', DTT: 'DTW', JKT: 'CGK', SPK: 'CTS', CTU: 'TFU', REK: 'KEF', BUH: 'OTP',
  YEA: 'YEG', MOW: '', ULN: 'UBN',
};
/** API の空港コード・都市コードから、このサイトの空港を探す（無ければ null） */
export const resolveAirport = (airport, city) =>
  byCode.get(airport) || (byMetro.get(city) || [])[0] || byCode.get(CITY_ALIAS[city]) || byCode.get(city) || null;

/** 「東京（羽田）」のような表示名 */
export const apLabel = (a) => `${a.city}${a.note ? `（${a.note}）` : ''}`;

// ---------- 航空会社 ----------
const AL = g.AIRLINES || {};
export const ALLI = g.ALLIANCES || {};
export const AIRLINE_SITES = g.AIRLINE_SITES || {};
export const AIRLINE_DEEPLINKS = g.AIRLINE_DEEPLINKS || {};
export const airlineName = (c) => (AL[c] ? AL[c][0] : c || '不明');
export const allianceOf = (c) => (AL[c] ? AL[c][1] : 'other');
