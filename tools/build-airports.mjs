// OurAirports（パブリックドメイン）から、定期便のある空港を js/airports-extra.js に書き出す
//   curl -LO https://davidmegginson.github.io/ourairports-data/airports.csv
//   node tools/build-airports.mjs airports.csv
// js/airports.js（日本語名付きの主要空港）にある空港は除外する。

import { readFileSync, writeFileSync } from 'node:fs';
import { JA_NAMES } from './ja-names.mjs';

const csvPath = process.argv[2];
if (!csvPath) { console.error('usage: node tools/build-airports.mjs airports.csv'); process.exit(1); }

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

// 日本の空港は日本語名を付ける（都市名|補足|都市コード）
const JP = {
  SHM: '南紀白浜||', TJH: '但馬|コウノトリ但馬|', SHB: '中標津||', OKD: '札幌|丘珠|SPK',
  AXJ: '天草||', IKI: '壱岐||', TSJ: '対馬||', MBE: '紋別|オホーツク紋別|', OIR: '奥尻||',
  RIS: '利尻||', KUM: '屋久島||', FUJ: '五島福江||', TNE: '種子島||', OKE: '沖永良部||',
  KKX: '喜界島||', TKN: '徳之島||', NKM: '名古屋|小牧|NGO', OKI: '隠岐||', NTQ: '能登||',
  IWK: '岩国||', IWJ: '石見|萩・石見|', SDS: '佐渡||', MSJ: '三沢||', ONJ: '大館能代||',
  SYO: '庄内||', HAC: '八丈島||', OIM: '伊豆大島||', MYE: '三宅島||', UEO: '久米島||',
  MMD: '南大東島||', AGJ: '粟国島||', KTD: '北大東島||', SHI: '下地島|みやこ下地島|',
  TRA: '多良間島||', RNJ: '与論島||', OGN: '与那国島||', KJP: '慶良間||', HHE: '八戸||',
};

const EA = 'JP KR KP CN HK MO TW MN', SEA = 'TH SG MY ID PH VN KH MM LA BN TL',
  SA = 'IN LK MV NP BD PK BT AF KZ UZ KG TJ TM',
  ME = 'AE QA BH KW OM SA YE IQ IR IL PS JO LB SY TR GE AM AZ',
  NA = 'US CA GL BM PM', OCX = 'GU MP AS UM', LAX = 'PR VI GP MQ GF BL MF',
  AFX = 'RE YT', OCF = 'NC PF WF', EUX = 'CY';
const has = (list, c) => list.split(' ').includes(c);
function regionOf(a) {
  const c = a.iso_country;
  if (a.iso_region === 'US-HI' || has(OCX, c) || has(OCF, c)) return 'OC';
  if (has(LAX, c)) return 'LA';
  if (has(AFX, c)) return 'AF';
  if (has(EA, c)) return 'EA';
  if (has(SEA, c)) return 'SEA';
  if (has(SA, c)) return 'SA';
  if (has(ME, c)) return 'ME';
  if (has(NA, c)) return 'NA';
  if (has(EUX, c)) return 'EU';
  if (c === 'RU') return +a.longitude_deg < 60 ? 'EU' : 'EA';
  return { EU: 'EU', AF: 'AF', OC: 'OC', SA: 'LA', NA: 'LA', AS: 'EA' }[a.continent] || null;
}

const countryJa = new Intl.DisplayNames(['ja'], { type: 'region' });
const clean = (s) => s.replace(/[|`\\\r\n]/g, ' ').trim();

const curated = readFileSync(new URL('../js/airports.js', import.meta.url), 'utf8');
const have = new Set(curated.match(/`([\s\S]*)`/)[1].trim().split('\n').map((l) => l.trim().split('|')[0]));

const rank = { large_airport: 3, medium_airport: 2, small_airport: 1 };
const best = new Map();
for (const a of parseCsv(readFileSync(csvPath, 'utf8'))) {
  const code = a.iata_code;
  if (a.scheduled_service !== 'yes' || !/^[A-Z]{3}$/.test(code) || !rank[a.type] || have.has(code)) continue;
  const prev = best.get(code);
  if (!prev || rank[a.type] > rank[prev.type]) best.set(code, a);
}

const lines = [];
for (const a of [...best.values()].sort((x, y) => x.iata_code.localeCompare(y.iata_code))) {
  const region = regionOf(a);
  if (!region) continue;
  const en = clean(a.municipality || a.name);
  let city = en, note = clean(a.name.replace(/\s*(International )?Airport$/i, '')), metro = '';
  if (a.iso_country === 'JP' && JP[a.iata_code]) [city, note, metro] = JP[a.iata_code].split('|');
  else if (JA_NAMES[a.iata_code]) {
    const [jc, jn, jm] = JA_NAMES[a.iata_code].split('|');
    city = jc; note = jn || note; metro = jm || metro;
  }
  let country = a.iso_country;
  try { country = countryJa.of(a.iso_country) || country; } catch {}
  country = { US: 'アメリカ', AE: 'UAE' }[a.iso_country] || country;
  if (a.iso_region === 'US-HI') country = 'アメリカ(ハワイ)';
  if (['SVO', 'DME', 'VKO', 'ZIA'].includes(a.iata_code)) metro = 'MOW';
  const lat = (+a.latitude_deg).toFixed(3), lon = (+a.longitude_deg).toFixed(3);
  lines.push([a.iata_code, city, en, country, lat, lon, region, metro, note].join('|'));
}

const out = `// 定期便のある空港（主要空港 js/airports.js 以外）
// 自動生成: node tools/build-airports.mjs airports.csv  — 手で編集しないでください
// 出典: OurAirports (https://ourairports.com/data/) — Public Domain
// 形式は js/airports.js と同じ
window.AIRPORT_DATA_EXTRA = \`
${lines.join('\n')}
\`;
`;
writeFileSync(new URL('../js/airports-extra.js', import.meta.url), out);
console.log(`wrote ${lines.length} airports`);
