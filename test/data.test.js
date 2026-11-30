import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBrowserData } from './helpers.js';
import { dealOf } from '../js/lib/deals.js';

loadBrowserData();
const data = await import('../js/lib/data.js');

test('空港データを読み込める', () => {
  assert.ok(data.AIRPORTS.length > 3500, data.AIRPORTS.length);
  const hnd = data.byCode.get('HND');
  assert.equal(hnd.metro, 'TYO');
  assert.equal(hnd.minor, false);
  assert.deepEqual(data.byMetro.get('TYO').map((a) => a.code).sort(), ['HND', 'NRT']);
  assert.ok(data.byCountry.get('日本').length > 50);
  assert.equal(data.apLabel(hnd), `${hnd.city}${hnd.note ? `（${hnd.note}）` : ''}`);
  // コードの重複が無い
  assert.equal(new Set(data.AIRPORTS.map((a) => a.code)).size, data.AIRPORTS.length);
});

test('API の空港・都市コードからこのサイトの空港を探す', () => {
  assert.equal(data.resolveAirport('NRT', 'TYO').code, 'NRT');
  assert.equal(data.resolveAirport('', 'TYO').metro, 'TYO');      // 都市コードだけ
  assert.equal(data.resolveAirport('', 'CHI').code, 'ORD');       // 別名の都市コード
  assert.equal(data.resolveAirport('', ''), null);
});

test('航空会社', () => {
  assert.equal(data.airlineName('JL'), 'JAL');
  assert.equal(data.allianceOf('JL'), 'oneworld');
  assert.equal(data.airlineName(''), '不明');
  assert.equal(data.allianceOf('ZZ'), 'other');
  // 公式サイトへのリンクは関数で、https の URL を返す
  for (const [code, fn] of Object.entries(data.AIRLINE_DEEPLINKS)) {
    const url = fn({ o: 'HND', d: 'ICN', dep: '2027-02-10', ret: '2027-02-15', adults: 1 });
    assert.match(url, /^https:\/\//, code);
  }
});

test('お得・エラー運賃の判定', () => {
  assert.equal(dealOf({ price: 10000, typical: 20000, samples: 2 }), null);   // 観測が少ない
  assert.equal(dealOf({ price: 15000, typical: 20000, samples: 5 }), null);   // 25% 安いだけ
  assert.deepEqual(dealOf({ price: 14000, typical: 20000, samples: 5 }), { kind: 'deal', off: 30, label: 'お得' });
  assert.deepEqual(dealOf({ price: 9000, typical: 20000, samples: 5 }), { kind: 'err', off: 55, label: 'エラー運賃?' });
  assert.equal(dealOf(null), null);
});
