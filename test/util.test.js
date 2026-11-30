import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, agoText, dayDiff, distKm, esc, fmtDate, fmtDur, fmtYen, gcPoints, monthAdd, monthEn, ym,
} from '../js/lib/util.js';

test('日付の計算（月・年またぎ、うるう年）', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(dayDiff('2027-01-06', '2026-12-30'), 7);
  assert.equal(monthAdd('2026-11', 2), '2027-01');
  assert.equal(monthAdd('2027-01', -1), '2026-12');
  assert.equal(ym('2027-02-10'), '2027-02');
});

test('表示用の書式', () => {
  assert.equal(fmtDate('2026-12-05'), '12/5(土)');
  assert.equal(fmtDate(''), '');
  assert.equal(fmtYen(12345.6), '¥12,346');
  assert.equal(fmtDur(3.34), '3時間20分');
  assert.equal(fmtDur(2), '2時間');
  assert.equal(monthEn('2027-02'), 'February 2027');
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});

test('経過時間', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  assert.equal(agoText('2026-12-01T11:30:00Z', now), '1時間以内');
  assert.equal(agoText('2026-12-01T07:00:00Z', now), '5時間前');
  assert.equal(agoText('2026-11-28T12:00:00Z', now), '3日前');
  assert.equal(agoText('不正な値', now), '');
});

test('距離（羽田〜成田 約 60km、東京〜ロンドン 約 9,500km）', () => {
  const hndNrt = distKm(35.5494, 139.7798, 35.7647, 140.3864);
  assert.ok(hndNrt > 55 && hndNrt < 70, hndNrt);
  const tyoLon = distKm(35.55, 139.78, 51.47, -0.45);
  assert.ok(tyoLon > 9400 && tyoLon < 9700, tyoLon);
});

test('大圏航路は日付変更線をまたいでも経度が連続する', () => {
  const pts = gcPoints({ lat: 35.55, lon: 139.78 }, { lat: 33.94, lon: -118.41 }); // 羽田 → ロサンゼルス
  assert.equal(pts.length, 65);
  for (let i = 1; i < pts.length; i++) assert.ok(Math.abs(pts[i][1] - pts[i - 1][1]) < 10, `jump at ${i}`);
  assert.ok(Math.abs(pts.at(-1)[1] - (-118.41 + 360)) < 0.01); // 東回りに 360 度足した経度で終わる
  assert.deepEqual(gcPoints({ lat: 1, lon: 2 }, { lat: 1, lon: 2 }), [[1, 2]]);
});
