import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteLinks } from '../js/lib/links.js';

const base = { rt: true, dmode: 'date', dep: '2027-02-10', ret: '2027-02-15', flex: 0, depMonth: '', retMonth: '', cabin: 'economy', adults: 1, direct: false };
const TODAY = '2026-12-01';

test('日付指定・往復', () => {
  const l = siteLinks('TYO', 'ICN', base, null, TODAY);
  assert.equal(l.sky, 'https://www.skyscanner.jp/transport/flights/tyo/icn/270210/270215/?adultsv2=1&cabinclass=economy&rtn=1');
  assert.equal(l.kayak, 'https://www.kayak.co.jp/flights/TYO-ICN/2027-02-10/2027-02-15?sort=bestflight_a');
  assert.equal(l.momondo, 'https://www.momondo.com/flight-search/TYO-ICN/2027-02-10/2027-02-15?sort=bestflight_a');
  assert.match(l.google, /q=Flights%20from%20TYO%20to%20ICN%20on%202027-02-10%20through%202027-02-15&/);
  const trip = new URL(l.trip).searchParams;
  assert.equal(trip.get('ddate'), '2027-02-10');
  assert.equal(trip.get('rdate'), '2027-02-15');
  assert.equal(trip.get('triptype'), 'rt');
});

test('前後の日程・片道・ビジネス・2名', () => {
  const l = siteLinks('TYO', 'PAR', { ...base, rt: false, flex: 3, cabin: 'business', adults: 2, direct: true }, null, TODAY);
  assert.equal(l.kayak, 'https://www.kayak.co.jp/flights/TYO-PAR/2027-02-10-flexible-3days/business/2adults?sort=bestflight_a');
  assert.equal(l.sky, 'https://www.skyscanner.jp/transport/flights/tyo/par/270210/?adultsv2=2&cabinclass=business&rtn=0');
  assert.match(l.google, /one%20way%20business%20class%20for%202%20adults/);
  const trip = new URL(l.trip).searchParams;
  assert.equal(trip.get('class'), 'c');
  assert.equal(trip.get('nonstoponly'), 'on');
  assert.equal(trip.get('rdate'), null);
});

test('月で探す（過ぎた日は翌日にずらす）', () => {
  const l = siteLinks('TYO', 'BKK', { ...base, dmode: 'month', depMonth: '2026-12', retMonth: '2027-01' }, null, '2026-12-20');
  assert.equal(l.sky, 'https://www.skyscanner.jp/transport/flights/tyo/bkk/2612/2701/?adultsv2=1&cabinclass=economy&rtn=1');
  assert.match(l.google, /in%20December%202026/);
  assert.equal(new URL(l.trip).searchParams.get('ddate'), '2026-12-21');
});

test('運賃を選んだときはその日付で検索する', () => {
  const l = siteLinks('TYO', 'ICN', { ...base, dmode: 'any' }, { dep: '2027-03-03', ret: '' }, TODAY);
  assert.equal(l.kayak, 'https://www.kayak.co.jp/flights/TYO-ICN/2027-03-03/2027-03-10?sort=bestflight_a');
});
