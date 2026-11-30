// デモ価格（料金 API のトークンが無いときに、距離から作った架空の運賃を返す）
import { distA } from '../js/lib/util.js';

// ---------- 空港データ（デモ価格用。静的アセットの js/airports.js を読む） ----------
let AIRPORTS = null;
export async function loadAirports(env, url) {
  if (AIRPORTS) return AIRPORTS;
  const list = [];
  for (const file of ['/js/airports.js', '/js/airports-extra.js']) {
    const res = await env.ASSETS.fetch(new URL(file, url));
    if (!res.ok) continue;
    const body = (await res.text()).match(/`([\s\S]*)`/)[1];
    body.trim().split(/\r?\n/).filter(Boolean).forEach((line) => {
      const [code, city, , , lat, lon, region, metro] = line.trim().split('|');
      list.push({ code, city, lat: +lat, lon: +lon, region, metro: metro || code });
    });
  }
  AIRPORTS = list;
  return AIRPORTS;
}

const DEMO_CARRIERS = {
  EA: ['NH', 'JL', 'MM', 'ZG', 'KE', 'OZ', '7C', 'CX', 'CI', 'BR', 'MU', 'UO'],
  SEA: ['SQ', 'TG', 'VN', 'PR', 'MH', 'GA', 'TR', 'AK', 'VJ', '5J'],
  SA: ['AI', 'UL', '6E'],
  ME: ['EK', 'QR', 'EY', 'TK'],
  EU: ['LH', 'AF', 'BA', 'KL', 'AY', 'LX', 'SK', 'IB', 'FR', 'U2'],
  AF: ['ET', 'KQ', 'MS', 'AT'],
  NA: ['UA', 'AA', 'DL', 'AC', 'AS', 'B6'],
  LA: ['LA', 'AV', 'CM', 'AM'],
  OC: ['QF', 'NZ', 'JQ', 'FJ', 'HA'],
};
const SHORT_HAUL_LCC = new Set(['MM', '7C', 'UO', 'FR', 'U2', 'AK', 'VJ', '5J', '6E', 'B6', 'JQ']);

// 決定的な乱数（同じ路線・日付なら同じデモ価格）
function makeRng(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) h = Math.imul(h ^ seedStr.charCodeAt(i), 16777619);
  let a = h >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    uniform: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    choice: (arr) => arr[Math.floor(next() * arr.length)],
  };
}

const DAY = 86400000;
const iso = (d) => d.toISOString().slice(0, 10);
const pad = (n) => String(n).padStart(2, '0');

function pickDate(spec, rng, earliest) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(spec)) return new Date(spec + 'T00:00:00Z');
  if (/^\d{4}-\d{2}$/.test(spec)) {
    const [y, m] = spec.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const end = new Date(Date.UTC(y, m, 0));
    const start = first > earliest ? first : earliest;
    if (start > end) return end;
    return new Date(start.getTime() + rng.int(0, Math.round((end - start) / DAY)) * DAY);
  }
  return new Date(earliest.getTime() + rng.int(7, 200) * DAY);
}

export function demoPrices(q, airports) {
  const match = (code) => {
    code = (code || '').toUpperCase();
    return airports.filter((a) => a.code === code || a.metro === code);
  };
  const origins = match(q.origin);
  if (!origins.length) return { fares: [], demo: true };
  const dests = q.destination ? match(q.destination) : airports;
  const oneWay = q.one_way === 'true';
  const direct = q.direct === 'true';
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const fares = [];
  for (const o of origins) {
    for (const d of dests) {
      if (d.metro === o.metro) continue;
      const km = distA(o, d);
      if (km < 150) continue;
      const rng = makeRng(`${o.code}${d.code}${q.departure_at || ''}${q.return_at || ''}`);
      let pool = [...new Set([...(DEMO_CARRIERS[o.region] || []), ...(DEMO_CARRIERS[d.region] || [])])];
      if (km > 5000) {
        const long = pool.filter((c) => !SHORT_HAUL_LCC.has(c));
        if (long.length) pool = long;
      }
      const n = rng.int(2, 5);
      for (let i = 0; i < n; i++) {
        const transfers = km < 2500 ? 0 : rng.choice(km > 9000 ? [0, 1, 1, 2] : [0, 0, 1]);
        if (direct && transfers) continue;
        if (transfers === 0 && km > 14000) continue;
        const base = (4000 + km * 7.5) * rng.uniform(0.7, 1.6) * (transfers === 0 ? 1.15 : 1.0);
        const price = base * (oneWay ? 1 : 1.75);
        const dep = pickDate(q.departure_at || '', rng, new Date(today.getTime() + DAY));
        const hours = km / 800 + 0.6 + transfers * rng.uniform(1.5, 5);
        const fare = {
          origin: o.metro, destination: d.metro,
          origin_airport: o.code, destination_airport: d.code,
          price: Math.round(price / 100) * 100, airline: rng.choice(pool),
          flight_number: String(rng.int(1, 999)),
          departure_at: `${iso(dep)}T${pad(rng.int(6, 23))}:${rng.choice(['00', '15', '30', '45'])}:00`,
          transfers, duration: Math.floor(hours * 60), link: '',
        };
        if (!oneWay) {
          const retSpec = q.return_at || '';
          let ret = retSpec
            ? pickDate(retSpec, rng, new Date(dep.getTime() + 2 * DAY))
            : new Date(dep.getTime() + rng.int(2, 16) * DAY);
          if (ret < dep) ret = new Date(dep.getTime() + 3 * DAY);
          fare.return_at = `${iso(ret)}T${pad(rng.int(6, 23))}:00:00`;
          fare.return_transfers = transfers;
        }
        fares.push(fare);
      }
    }
  }
  fares.sort((a, b) => a.price - b.price);
  return { fares: fares.slice(0, 3000), demo: true, currency: 'JPY' };
}
