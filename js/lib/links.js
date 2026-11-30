// 予約サイト（比較サイト）の検索結果ページへのリンク
import { addDays, monthEn, today } from './util.js';

/**
 * oc → dc の検索 URL を各サイトについて作る。
 * p: 検索条件（rt, dmode, dep, ret, flex, depMonth, retMonth, cabin, adults, direct）
 * fare: 運賃を選んでいればその日付で検索する（{ dep, ret }）
 */
export function siteLinks(oc, dc, p, fare, now = today()) {
  const rt = p.rt;
  let kind, dep, ret, flex = 0, month = '', retMonth = '';
  if (fare) {
    kind = 'exact'; dep = fare.dep; ret = fare.ret || addDays(fare.dep, 7);
  } else if (p.dmode === 'date') {
    kind = p.flex ? 'flex' : 'exact'; dep = p.dep; ret = p.ret || addDays(p.dep, 7); flex = p.flex;
  } else if (p.dmode === 'month') {
    kind = 'month'; month = p.depMonth; retMonth = p.retMonth || p.depMonth;
    dep = month + '-15';
    if (dep < now) dep = addDays(now, 1);
    ret = retMonth === month ? addDays(dep, 7) : retMonth + '-15';
  } else {
    kind = 'any'; dep = addDays(now, 30); ret = addDays(dep, 7);
  }

  // Google フライト（自然文クエリ）
  let q = `Flights from ${oc} to ${dc}`;
  if (kind === 'month') q += ` in ${monthEn(month)}`;
  else if (kind !== 'any') q += ` on ${dep}` + (rt ? ` through ${ret}` : '');
  if (!rt) q += ' one way';
  if (p.cabin !== 'economy') q += ` ${{ premium: 'premium economy', business: 'business', first: 'first' }[p.cabin]} class`;
  if (p.adults > 1) q += ` for ${p.adults} adults`;
  const google = `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}&hl=ja&curr=JPY`;

  // スカイスキャナー（yymmdd / 月指定は yymm / 日付未定は省略）
  const yymmdd = (s) => s.slice(2).replace(/-/g, '');
  const yymm = (s) => s.slice(2, 7).replace('-', '');
  let sp = `${oc.toLowerCase()}/${dc.toLowerCase()}/`;
  if (kind === 'month') sp += `${yymm(month)}/` + (rt ? `${yymm(retMonth)}/` : '');
  else if (kind !== 'any') sp += `${yymmdd(dep)}/` + (rt ? `${yymmdd(ret)}/` : '');
  const sc = { economy: 'economy', premium: 'premiumeconomy', business: 'business', first: 'first' }[p.cabin];
  const sky = `https://www.skyscanner.jp/transport/flights/${sp}?adultsv2=${p.adults}&cabinclass=${sc}&rtn=${rt ? 1 : 0}`;

  // KAYAK（前後 n 日は -flexible-ndays）
  const kf = kind === 'exact' ? 0 : kind === 'flex' ? flex : 3;
  const kd = (s) => (kf ? `${s}-flexible-${kf}day${kf > 1 ? 's' : ''}` : s);
  let kp = `${oc}-${dc}/${kd(dep)}` + (rt ? `/${kd(ret)}` : '');
  if (p.cabin !== 'economy') kp += '/' + p.cabin;
  if (p.adults > 1) kp += `/${p.adults}adults`;
  const kayak = `https://www.kayak.co.jp/flights/${kp}?sort=bestflight_a`;

  // momondo（KAYAK と同じ形式）
  const momondo = `https://www.momondo.com/flight-search/${kp}?sort=bestflight_a`;

  // Trip.com（日付は YYYY-MM-DD。月指定・未定のときは代表日）
  const tc = { economy: 'y', premium: 's', business: 'c', first: 'f' }[p.cabin];
  const tq = new URLSearchParams({
    dcity: oc.toLowerCase(), acity: dc.toLowerCase(), ddate: dep,
    triptype: rt ? 'rt' : 'ow', class: tc, quantity: String(p.adults),
    searchboxarg: 't', nonstoponly: p.direct ? 'on' : 'off', locale: 'ja-JP', curr: 'JPY',
  });
  if (rt) tq.set('rdate', ret);
  const trip = `https://jp.trip.com/flights/showfarefirst?${tq}`;

  return { google, sky, kayak, momondo, trip };
}
