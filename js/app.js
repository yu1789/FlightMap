(() => {
  'use strict';

  // ================= データ =================
  const REGIONS = {
    EA: '東アジア', SEA: '東南アジア', SA: '南アジア', ME: '中東', EU: 'ヨーロッパ',
    AF: 'アフリカ', NA: '北米', LA: '中南米', OC: 'オセアニア・太平洋',
  };
  // 主要空港（AIRPORT_DATA）と、定期便のあるその他の空港（AIRPORT_DATA_EXTRA。minor 扱い）
  const parseAirports = (text, minor) => (text || '').trim().split('\n').filter(Boolean).map((line) => {
    const [code, city, cityEn, country, lat, lon, region, metro, note] = line.trim().split('|');
    return { code, city, cityEn, country, lat: +lat, lon: +lon, region, metro: metro || code, note: note || '', minor };
  });
  const AIRPORTS = [...parseAirports(window.AIRPORT_DATA, false), ...parseAirports(window.AIRPORT_DATA_EXTRA, true)];
  const MINOR_ZOOM = 5; // これ以上ズームすると小さな空港も表示
  const byCode = new Map(AIRPORTS.map((a) => [a.code, a]));
  const byCountry = new Map();
  AIRPORTS.forEach((a) => {
    if (!byCountry.has(a.country)) byCountry.set(a.country, []);
    byCountry.get(a.country).push(a);
  });
  const byMetro = new Map();
  AIRPORTS.forEach((a) => {
    if (!byMetro.has(a.metro)) byMetro.set(a.metro, []);
    byMetro.get(a.metro).push(a);
  });
  // 料金APIが返す都市コードのうち、空港コードと異なるもの
  const CITY_ALIAS = {
    CHI: 'ORD', WAS: 'IAD', HOU: 'IAH', ROM: 'FCO', STO: 'ARN', SAO: 'GRU', RIO: 'GIG', BUE: 'EZE',
    YTO: 'YYZ', YMQ: 'YUL', DTT: 'DTW', JKT: 'CGK', SPK: 'CTS', CTU: 'TFU', REK: 'KEF', BUH: 'OTP',
    YEA: 'YEG', MOW: '', ULN: 'UBN',
  };
  const resolveAirport = (airport, city) =>
    byCode.get(airport) || (byMetro.get(city) || [])[0] || byCode.get(CITY_ALIAS[city]) || byCode.get(city) || null;

  const AL = window.AIRLINES || {};
  const ALLI = window.ALLIANCES || {};
  const airlineName = (c) => (AL[c] ? AL[c][0] : c || '不明');
  const allianceOf = (c) => (AL[c] ? AL[c][1] : 'other');

  // ================= ユーティリティ =================
  const $ = (id) => document.getElementById(id);
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function distKm(lat1, lon1, lat2, lon2) {
    const p1 = toRad(lat1), p2 = toRad(lat2);
    const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(toRad(lon2 - lon1) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }
  const distA = (a, b) => distKm(a.lat, a.lon, b.lat, b.lon);
  const estHours = (km) => km / 800 + 0.5;

  // 大圏航路の点列（日付変更線をまたいでも途切れないよう経度を連続にする）
  function gcPoints(a, b, n = 64) {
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

  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
  const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return isoDate(d); };
  const dayDiff = (a, b) => Math.round((parseDate(a) - parseDate(b)) / 864e5);
  const ym = (s) => s.slice(0, 7);
  const MAX_ORIGINS = 10; // 1 回の検索で料金を調べる出発都市の数
  const NEAR_DAYS = 7;
  // 料金の上限スライダーの目盛り（安い価格帯ほど細かく）
  const PRICE_STEPS = [5000, 10000, 15000, 20000, 30000, 40000, 50000, 70000, 100000, 150000, 200000, 300000];
  const ROUTE_FILL = 16; // まとめて取得で料金が出なかった路線を、その場で個別に取得する最大数 // 日付指定で、ぴったりの運賃が無い路線は前後この日数の運賃を「近い日付」として出す
  const today = () => isoDate(new Date());
  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  const fmtDate = (s) => { if (!s) return ''; const d = parseDate(s); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
  const fmtYen = (n) => '¥' + Math.round(n).toLocaleString('ja-JP');
  const fmtKm = (n) => Math.round(n).toLocaleString('ja-JP') + ' km';
  function fmtDur(h) {
    const m = Math.round((h * 60) / 10) * 10;
    return `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + '分' : ''}`;
  }
  const MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthEn = (s) => `${MONTH_EN[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}`;
  const apLabel = (a) => `${a.city}${a.note ? `（${a.note}）` : ''}`;

  // ================= 状態 =================
  const state = {
    mode: 'dest',
    origin: new Set(['HND', 'NRT']),
    dest: new Set(),
    anywhere: false,
    routeLoaded: new Set(),   // 路線を選んだときに追加取得済みの条件
    expanded: { origin: false, dest: false },
    fares: [],
    searched: false,
    priceKey: null,
    demo: false,
    loading: false,
    error: '',
    unmapped: 0,
    alliances: new Set(),
    airlines: new Set(),
  };

  // ================= 地図 =================
  const map = L.map('map', { minZoom: 2, preferCanvas: true, zoomSnap: 0.5, worldCopyJump: false }).setView([28, 150], 2.5);
  // 一般公開で利用者が増えたら、OSM の利用規約に沿って MapTiler などの商用タイルへ切り替えてください
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  const arcLayer = L.layerGroup().addTo(map);
  const labelLayer = L.layerGroup().addTo(map);
  const markers = new Map();
  // 世界地図を左右にスクロールしても空港が表示されるよう、3つの経度オフセットに配置
  AIRPORTS.forEach((a) => {
    const list = [-360, 0, 360].map((off) => {
      const m = L.circleMarker([a.lat, a.lon + off], { bubblingMouseEvents: false })
        .bindTooltip(`<b>${a.code}</b> ${esc(apLabel(a))}<br><span style="color:#6b7280">${esc(a.country)}</span>`, { direction: 'top', offset: [0, -6] })
        .on('click', () => toggleAirport(a.code));
      if (!a.minor) m.addTo(map);
      return m;
    });
    markers.set(a.code, list);
  });

  const markerState = new Map(); // 空港ごとの前回の表示状態（変わったものだけ描き直す）
  function styleMarkers() {
    const zoomed = map.getZoom() >= MINOR_ZOOM;
    AIRPORTS.forEach((a) => {
      const o = state.origin.has(a.code), d = state.dest.has(a.code);
      const sel = o || d;
      const visible = !a.minor || sel || zoomed;
      const key = `${o}${d}${visible}`;
      if (markerState.get(a.code) === key) return;
      markerState.set(a.code, key);
      const style = {
        radius: sel ? 7 : a.minor ? 3 : 4,
        color: '#fff',
        weight: sel ? 2 : 1,
        fillColor: o && d ? '#9c36b5' : o ? '#e8590c' : d ? '#1c7ed6' : a.minor ? '#868e96' : '#495057',
        fillOpacity: sel ? 1 : a.minor ? 0.5 : 0.6,
      };
      markers.get(a.code).forEach((m) => {
        if (visible && !map.hasLayer(m)) m.addTo(map);
        else if (!visible && map.hasLayer(m)) m.remove();
        m.setStyle(style);
        if (sel && visible) m.bringToFront();
      });
    });
  }
  map.on('zoomend', styleMarkers);

  function toggleAirport(code) {
    const set = state[state.mode];
    if (set.has(code)) set.delete(code);
    else {
      set.add(code);
      if (state.mode === 'dest') state.anywhere = false;
    }
    update();
  }

  // 空白部分のクリック → 周辺空港をまとめて追加
  map.on('click', (e) => {
    const latlng = e.latlng;
    let km = 300;
    const circle = L.circle(latlng, { radius: km * 1000, color: '#7048e8', weight: 1, fillOpacity: 0.08, interactive: false }).addTo(map);
    const el = document.createElement('div');
    el.className = 'area-pop';
    el.innerHTML = `
      <div class="title">この周辺の空港</div>
      <label>半径 <select>${[100, 200, 300, 500, 800, 1200, 2000].map((v) => `<option value="${v}" ${v === km ? 'selected' : ''}>${v}</option>`).join('')}</select> km</label>
      <div class="list"></div>
      <div class="btns"><button class="bo" data-to="origin">出発地に追加</button><button class="bd" data-to="dest">目的地に追加</button></div>`;
    const list = el.querySelector('.list');
    const within = () => AIRPORTS.filter((a) => distKm(latlng.lat, latlng.lng, a.lat, a.lon) <= km);
    const refresh = () => {
      const l = within();
      circle.setRadius(km * 1000);
      list.textContent = l.length ? `${l.length}件: ` + l.map((a) => `${a.code} ${a.city}`).join('、') : '範囲内に空港がありません';
      el.querySelectorAll('button').forEach((b) => { b.disabled = !l.length; });
    };
    el.querySelector('select').addEventListener('change', (ev) => { km = +ev.target.value; refresh(); });
    el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      within().forEach((a) => state[b.dataset.to].add(a.code));
      if (b.dataset.to === 'dest') state.anywhere = false;
      map.closePopup();
      update();
    }));
    refresh();
    L.popup({ minWidth: 230 }).setLatLng(latlng).setContent(el).openOn(map).on('remove', () => circle.remove());
  });

  // ================= 選択グループ =================
  // 同じ都市（TYO など）の空港をまとめる。複数選択時は都市コードで検索する
  function groupsOf(set) {
    const m = new Map();
    set.forEach((c) => {
      const a = byCode.get(c);
      if (!a) return;
      if (!m.has(a.metro)) m.set(a.metro, { key: a.metro, list: [] });
      m.get(a.metro).list.push(a);
    });
    m.forEach((g) => {
      g.rep = g.list[0];
      g.code = g.list.length > 1 ? g.key : g.rep.code;
    });
    return m;
  }
  const minDist = (l1, l2) => Math.min(...l1.flatMap((a) => l2.map((b) => distA(a, b))));

  // ================= フォーム =================
  const radio = (name) => document.querySelector(`input[name=${name}]:checked`).value;
  function params() {
    const stay = $('stay').value;
    return {
      rt: radio('trip') === 'rt',
      dmode: radio('dmode'),
      dep: $('dep').value,
      ret: $('ret').value,
      flex: +$('flex').value,
      depMonth: $('depMonth').value,
      retMonth: $('retMonth').value,
      stay: stay ? stay.split('-').map(Number) : null,
      adults: +$('adults').value,
      cabin: $('cabin').value,
      direct: $('direct').checked,
      maxh: +$('maxh').value,
      minPrice: +$('minPrice').value || 0,
      maxPrice: +$('maxPrice').value || 0,
    };
  }

  function validate(p) {
    if (p.dmode === 'date') {
      if (!p.dep) return '出発日を入力してください';
      if (p.rt && !p.ret) return '帰りの日を入力してください';
      if (p.rt && p.ret < p.dep) return '帰りの日は出発日より後にしてください';
    }
    if (p.dmode === 'month') {
      if (!p.depMonth) return '出発月を入力してください';
      if (p.rt && p.retMonth && p.retMonth < p.depMonth) return '帰国月は出発月以降にしてください';
    }
    return '';
  }

  // 最安値の検索条件（変わったら「再検索してください」と出す）
  function queryKey(p) {
    const dates = p.dmode === 'date' ? [p.dep, p.rt ? p.ret : '', p.flex] : p.dmode === 'month' ? [p.depMonth, p.rt ? p.retMonth : ''] : [];
    return JSON.stringify({
      o: [...groupsOf(state.origin).values()].map((g) => g.code).sort(),
      d: state.anywhere ? '*' : [...groupsOf(state.dest).values()].map((g) => g.code).sort(),
      rt: p.rt, m: p.dmode, dates, direct: p.direct,
    });
  }

  function updateTripUI(p) {
    document.querySelectorAll('[data-show]').forEach((el) => {
      const tokens = el.dataset.show.split(' ');
      const modes = tokens.filter((t) => t !== 'rt');
      const needRt = tokens.includes('rt') || el.hasAttribute('data-show-rt');
      el.hidden = !(modes.includes(p.dmode) && (!needRt || p.rt));
    });
    document.querySelectorAll('#trip .seg-btn').forEach((l) => l.classList.toggle('active', l.querySelector('input').checked));
    $('maxhOut').textContent = p.maxh >= 21 ? '制限なし' : `${p.maxh}時間以内`;
    if (p.maxPrice) {
      const i = PRICE_STEPS.findIndex((v) => v >= p.maxPrice);
      $('maxPriceRange').value = i < 0 ? PRICE_STEPS.length : i;
    } else $('maxPriceRange').value = PRICE_STEPS.length;
    $('maxPriceOut').textContent = p.maxPrice ? `${fmtYen(p.maxPrice)} 以下` : '上限なし';
    renderDatePickers(p);
    const err = validate(p);
    $('dateErr').hidden = !err;
    $('dateErr').textContent = err;
  }

  // ================= 予約サイトへのリンク =================
  function siteLinks(oc, dc, p, fare) {
    const rt = p.rt;
    let kind, dep, ret, flex = 0, month = '', retMonth = '';
    if (fare) {
      kind = 'exact'; dep = fare.dep; ret = fare.ret || addDays(fare.dep, 7);
    } else if (p.dmode === 'date') {
      kind = p.flex ? 'flex' : 'exact'; dep = p.dep; ret = p.ret || addDays(p.dep, 7); flex = p.flex;
    } else if (p.dmode === 'month') {
      kind = 'month'; month = p.depMonth; retMonth = p.retMonth || p.depMonth;
      dep = month + '-15';
      if (dep < today()) dep = addDays(today(), 1);
      ret = retMonth === month ? addDays(dep, 7) : retMonth + '-15';
    } else {
      kind = 'any'; dep = addDays(today(), 30); ret = addDays(dep, 7);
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

  function linksHtml(oc, dc, p, fare) {
    const l = siteLinks(oc, dc, p, fare);
    const avia = fare && /^https:\/\//.test(fare.link) ? `<a class="a" href="${esc(fare.link)}" target="_blank" rel="noopener">Aviasales</a>` : '';
    // 航空会社の公式サイト（直接予約の料金はここで確認）
    let direct = '';
    if (fare && fare.airline) {
      const name = airlineName(fare.airline);
      const deep = (window.AIRLINE_DEEPLINKS || {})[fare.airline];
      const url = deep && fare.dep
        ? deep({ o: fare.o.code, d: fare.d.code, dep: fare.dep, ret: fare.ret, adults: p.adults })
        : (window.AIRLINE_SITES || {})[fare.airline];
      if (url) direct = `<a class="al" href="${esc(url)}" target="_blank" rel="noopener" title="${deep ? 'この便の検索結果を航空会社のサイトで開く' : '航空会社のサイト（トップページ）'}">${esc(name)} 公式${deep ? '' : '（トップ）'}</a>`;
    }
    return `<div class="actions">${avia}${direct}
      <a class="g" href="${esc(l.google)}" target="_blank" rel="noopener">Google フライト</a>
      <a class="s" href="${esc(l.sky)}" target="_blank" rel="noopener">スカイスキャナー</a>
      <a class="k" href="${esc(l.kayak)}" target="_blank" rel="noopener">KAYAK</a>
      <a class="t" href="${esc(l.trip)}" target="_blank" rel="noopener">Trip.com</a>
      <a class="m" href="${esc(l.momondo)}" target="_blank" rel="noopener">momondo</a></div>`;
  }

  // ================= 最安値の取得 =================
  function buildJobs(p) {
    // 出発地は主要空港のある都市から順に MAX_ORIGINS 都市まで（国ごと選んだときに検索が増えすぎないように）
    const allOg = [...groupsOf(state.origin).values()]
      .sort((a, b) => a.list.every((x) => x.minor) - b.list.every((x) => x.minor) || b.list.length - a.list.length);
    const og = allOg.slice(0, MAX_ORIGINS);
    state.originCut = allOg.length - og.length;
    const dg = state.anywhere ? [] : [...groupsOf(state.dest).values()];
    let deps, ret = '';
    if (p.dmode === 'date') {
      if (p.flex === 0) {
        deps = [p.dep];
        ret = p.rt ? p.ret : '';
      } else {
        deps = [...new Set([ym(addDays(p.dep, -p.flex)), ym(addDays(p.dep, p.flex))])];
        if (p.rt) {
          const rm = [...new Set([ym(addDays(p.ret, -p.flex)), ym(addDays(p.ret, p.flex))])];
          if (rm.length === 1) ret = rm[0];
        }
      }
    } else if (p.dmode === 'month') {
      deps = [p.depMonth];
      ret = p.rt ? p.retMonth : '';
    } else {
      deps = [''];
    }
    let dests = dg;
    // 組み合わせが多すぎるときは「出発地のみ」で取得して、手元で目的地を絞り込む
    if (!dests.length || og.length * dests.length * deps.length > 24) dests = [null];
    // まとめて取得した場合は、料金が出なかった路線をあとで個別に取りに行く
    state.plan = { og, dg, deps, ret, p, bulk: dests[0] === null && dg.length > 0 };
    const jobs = [];
    og.forEach((o) => dests.forEach((d) => {
      if (d && d.key === o.key) return; // 同じ都市どうしは検索しない（API が 400 を返す）
      deps.forEach((dep) => jobs.push({
        origin: o.code, destination: d ? d.code : '', departure_at: dep, return_at: ret,
        one_way: String(!p.rt), direct: String(p.direct),
      }));
      // 日付ぴったりの運賃は少ないので、その月の運賃も取って「近い日付」の候補にする
      if (p.dmode === 'date' && p.dep) {
        const months = [...new Set([ym(addDays(p.dep, -NEAR_DAYS)), ym(addDays(p.dep, NEAR_DAYS))])];
        months.forEach((m) => jobs.push({
          origin: o.code, destination: d ? d.code : '', departure_at: m, return_at: '',
          one_way: String(!p.rt), direct: String(p.direct), near: true,
        }));
      }
    }));
    return jobs;
  }

  function fillJobs(results) {
    const plan = state.plan;
    if (!plan || !plan.bulk) return [];
    const have = new Set();
    results.forEach((r) => (r.fares || []).forEach((raw) => {
      const o = resolveAirport(raw.origin_airport, raw.origin), d = resolveAirport(raw.destination_airport, raw.destination);
      if (o && d) have.add(`${o.metro}|${d.metro}`);
    }));
    const missing = [];
    plan.og.forEach((o) => plan.dg.forEach((d) => {
      if (o.key !== d.key && !have.has(`${o.key}|${d.key}`)) missing.push({ o, d, minor: d.list.every((a) => a.minor) });
    }));
    missing.sort((a, b) => a.minor - b.minor || b.d.list.length - a.d.list.length);
    const jobs = [];
    for (const { o, d } of missing) {
      for (const dep of plan.deps) {
        if (jobs.length >= ROUTE_FILL) return jobs;
        jobs.push({ origin: o.code, destination: d.code, departure_at: dep, return_at: plan.ret,
          one_way: String(!plan.p.rt), direct: String(plan.p.direct) });
      }
    }
    return jobs;
  }

  async function runPool(items, n, fn) {
    const out = [];
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) out.push(await fn(items[i++]));
    }));
    return out;
  }

  async function fetchJob(job) {
    const { near, ...q } = job;
    const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== ''));
    try {
      const res = await fetch('/api/prices?' + qs);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return { error: json.error || `HTTP ${res.status}`, near };
      return { ...json, near };
    } catch (e) {
      return { error: '料金サーバーに接続できません' };
    }
  }

  function normalizeFare(f) {
    const o = resolveAirport(f.origin_airport, f.origin);
    const d = resolveAirport(f.destination_airport, f.destination);
    if (!o || !d) return null;
    if (o.metro === d.metro) return false;
    const dt = f.departure_at || '';
    return {
      o, d,
      price: +f.price,
      airline: f.airline || '',
      flight: f.flight_number || '',
      dep: dt.slice(0, 10),
      depTime: dt.slice(11, 16),
      ret: (f.return_at || '').slice(0, 10),
      transfers: +f.transfers || 0,
      rtransfers: +f.return_transfers || 0,
      duration: +f.duration || 0,
      link: f.link || '',
      typical: +f.typical || 0,      // この路線の普段の価格（サーバーに貯めた観測価格の中央値）
      samples: +f.samples || 0,
      collected: !!f.collected,      // 今は API に無く、過去に集めたデータから出したもの
      foundAt: f.found_at || '',
    };
  }

  // ================= お得・エラー運賃 =================
  const DEAL_RATIO = 0.7;   // 普段の 7 割以下 → お得
  const ERROR_RATIO = 0.45; // 普段の 45% 以下 → エラー運賃の可能性
  const MIN_SAMPLES = 3;    // 普段の価格を信用する最低観測数
  function dealOf(f) {
    if (!f || !f.typical || f.samples < MIN_SAMPLES) return null;
    const r = f.price / f.typical;
    const off = Math.round((1 - r) * 100);
    if (r <= ERROR_RATIO) return { kind: 'err', off, label: 'エラー運賃?' };
    if (r <= DEAL_RATIO) return { kind: 'deal', off, label: 'お得' };
    return null;
  }
  const dealBadge = (d) => (d ? `<span class="deal ${d.kind}" title="普段より${d.off}%安い">${d.label} −${d.off}%</span>` : '');
  function agoText(iso) {
    const h = (Date.now() - Date.parse(iso)) / 3600e3;
    if (!(h >= 0)) return '';
    return h < 1 ? '1時間以内' : h < 48 ? `${Math.round(h)}時間前` : `${Math.round(h / 24)}日前`;
  }

  async function searchPrices() {
    const p = params();
    const err = validate(p);
    if (location.protocol === 'file:') {
      state.error = '最安値の表示にはローカルサーバーが必要です。フォルダで「python server.py」を実行し、http://localhost:8000 を開いてください。';
      return renderStatus(p);
    }
    if (!state.origin.size) { state.error = '出発地を選んでください'; return renderStatus(p); }
    if (err) { state.error = err; return renderStatus(p); }

    state.focus = null;
    state.focusDay = null;
    state.routeLoaded = new Set();
    const jobs = buildJobs(p);
    if (!jobs.length) { state.error = '出発地と目的地が同じ都市です'; return renderStatus(p); }
    state.loading = true;
    state.jobCount = jobs.length;
    state.error = '';
    renderStatus(p);
    $('searchBtn').disabled = true;
    try {
      const results = await runPool(jobs, 4, fetchJob);
      // 目的地をまとめて取得したときに料金が出なかった路線は、その場で路線ごとに取得する
      const fill = fillJobs(results);
      if (fill.length) {
        state.jobCount = fill.length;
        state.filling = true;
        renderStatus(p);
        results.push(...await runPool(fill, 4, fetchJob));
      }
      const errors = results.filter((r) => r.error);
      if (errors.length === results.length) {
        state.error = errors[0].error;
        return;
      }
      const seen = new Set();
      let unmapped = 0;
      const fares = [];
      results.forEach((r) => (r.fares || []).forEach((raw) => {
        const f = normalizeFare(raw);
        if (f === null) { unmapped++; return; }
        if (!f) return;
        const k = [f.o.code, f.d.code, f.dep, f.ret, f.airline, f.price].join('|');
        if (seen.has(k)) return;
        seen.add(k);
        fares.push(f);
      }));
      state.fares = fares;
      state.unmapped = unmapped;
      state.demo = results.some((r) => r.demo);
      state.searched = true;
      state.priceKey = queryKey(p);
      if (errors.length) state.error = `一部の検索に失敗しました（${errors.length}/${results.length}件）: ${errors[0].error}`;
      // 選択されていない航空会社のチェックは外す
      const present = new Set(fares.map((f) => f.airline));
      state.airlines.forEach((c) => { if (!present.has(c)) state.airlines.delete(c); });
    } finally {
      state.loading = false;
      state.filling = false;
      $('searchBtn').disabled = false;
      update();
      fitToLabels();
      showResults();
    }
  }

  // ================= 運賃の絞り込み =================
  function baseFilter(p) {
    const oMetros = new Set([...state.origin].map((c) => byCode.get(c).metro));
    const destActive = !state.anywhere && state.dest.size > 0;
    const dMetros = new Set([...state.dest].map((c) => byCode.get(c).metro));
    return (f) => {
      if (!oMetros.has(f.o.metro)) return false;
      if (destActive && !dMetros.has(f.d.metro)) return false;
      if (p.rt !== !!f.ret) return false;
      if (p.direct && (f.transfers > 0 || (p.rt && f.rtransfers > 0))) return false;
      if (p.maxh < 21 && estHours(distA(f.o, f.d)) > p.maxh) return false;
      if (p.minPrice && f.price < p.minPrice) return false;
      if (p.maxPrice && f.price > p.maxPrice) return false;
      f.near = false;
      if (p.dmode === 'date') {
        const dd = p.dep ? Math.abs(dayDiff(f.dep, p.dep)) : 0;
        const rd = p.rt && p.ret ? Math.abs(dayDiff(f.ret, p.ret)) : 0;
        if (dd > NEAR_DAYS || rd > NEAR_DAYS) return false;
        f.near = dd > p.flex || rd > p.flex;
      } else {
        if (p.dmode === 'month') {
          if (p.depMonth && !f.dep.startsWith(p.depMonth)) return false;
          if (p.rt && p.retMonth && !f.ret.startsWith(p.retMonth)) return false;
        }
        if (p.rt && p.stay) {
          const days = dayDiff(f.ret, f.dep);
          if (days < p.stay[0] || days > p.stay[1]) return false;
        }
      }
      return true;
    };
  }
  const airlineFilter = (f) =>
    (!state.alliances.size && !state.airlines.size) || state.airlines.has(f.airline) || state.alliances.has(allianceOf(f.airline));

  // ================= 路線候補 =================
  function buildPairs(p, fares) {
    const og = groupsOf(state.origin);
    const dg = state.anywhere ? new Map() : groupsOf(state.dest);
    const pairs = new Map();
    og.forEach((o) => dg.forEach((d) => {
      if (o.key === d.key) return;
      const dist = minDist(o.list, d.list);
      if (dist < 80) return;
      pairs.set(`${o.key}|${d.key}`, { key: `${o.key}|${d.key}`, o: o.rep, d: d.rep, oCode: o.code, dCode: d.code, dist, fare: null, n: 0, all: [] });
    }));
    const freeDest = state.anywhere || dg.size === 0;
    fares.forEach((f) => {
      const key = `${f.o.metro}|${f.d.metro}`;
      let pr = pairs.get(key);
      if (!pr) {
        if (!freeDest) return;
        const g = og.get(f.o.metro);
        pr = { key, o: f.o, d: f.d, oCode: g ? g.code : f.o.metro, dCode: f.d.metro, dist: distA(f.o, f.d), fare: null, n: 0, all: [] };
        pairs.set(key, pr);
      }
      pr.n++;
      pr.all.push(f);
      if (!pr.fare || (pr.fare.near && !f.near) || (pr.fare.near === f.near && f.price < pr.fare.price)) pr.fare = f;
    });
    return [...pairs.values()]
      .filter((pr) => p.maxh >= 21 || estHours(pr.dist) <= p.maxh)
      .sort((a, b) => (a.fare && b.fare ? a.fare.price - b.fare.price : a.fare ? -1 : b.fare ? 1 : a.dist - b.dist));
  }

  // ================= 描画 =================
  function renderChips() {
    [['origin', 'origins', 'o'], ['dest', 'dests', 'd']].forEach(([kind, id, cls]) => {
      const el = $(id);
      const codes = [...state[kind]];
      if (kind === 'dest' && state.anywhere) {
        el.innerHTML = '<span class="chip d"><b>どこでも</b><button data-anywhere-off title="解除">×</button></span>';
        return;
      }
      if (!codes.length) {
        el.innerHTML = `<span class="empty">${kind === 'origin' ? '地図か検索から出発地を追加' : '未選択（未選択のまま検索すると全世界の最安値を表示）'}</span>`;
        return;
      }
      const LIMIT = 14;
      const shown = state.expanded[kind] ? codes : codes.slice(0, LIMIT);
      el.innerHTML = shown.map((c) => {
        const a = byCode.get(c);
        return `<span class="chip ${cls}" title="${esc(a.country)}"><b>${a.code}</b>${esc(apLabel(a))}<button data-remove="${kind}:${c}" title="削除">×</button></span>`;
      }).join('') + (codes.length > LIMIT && !state.expanded[kind] ? `<button class="chip more" data-expand="${kind}">他 ${codes.length - LIMIT} 件</button>` : '');
    });
  }

  function renderRegions() {
    const html = Object.entries(REGIONS).map(([k, name]) => {
      const list = AIRPORTS.filter((a) => a.region === k);
      const all = !state.anywhere && list.every((a) => state.dest.has(a.code));
      return `<button class="region ${all ? 'active' : ''}" data-region="${k}">${name}全域</button>`;
    }).join('');
    $('regions').innerHTML = `<button class="region anywhere ${state.anywhere ? 'active' : ''}" data-anywhere>どこでも</button>` + html;
  }

  function renderFilters(p, baseFares) {
    const counts = {};
    baseFares.forEach((f) => { const a = allianceOf(f.airline); counts[a] = (counts[a] || 0) + 1; });
    $('alliances').innerHTML = Object.entries(ALLI).map(([k, v]) =>
      `<button class="fchip ${state.alliances.has(k) ? 'active' : ''}" data-alliance="${k}"><span class="sw" style="background:${v.color}"></span>${v.name}${state.searched ? `<span class="n">${counts[k] || 0}</span>` : ''}</button>`).join('');

    const ac = new Map();
    baseFares.forEach((f) => ac.set(f.airline, (ac.get(f.airline) || 0) + 1));
    state.airlines.forEach((c) => { if (!ac.has(c)) ac.set(c, 0); });
    const list = [...ac.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);
    $('airlines').innerHTML = list.length
      ? list.map(([c, n]) => {
        const al = ALLI[allianceOf(c)] || ALLI.other;
        return `<button class="fchip ${state.airlines.has(c) ? 'active' : ''}" data-airline="${esc(c)}" title="${esc(al.name)}"><span class="sw" style="background:${al.color}"></span>${esc(airlineName(c))}<span class="n">${n}</span></button>`;
      }).join('')
      : `<span class="empty">${state.searched ? '該当する運賃がありません' : '—'}</span>`;
  }

  function renderStatus(p) {
    const el = $('priceStatus');
    el.className = 'status';
    let msg = '';
    if (state.loading) msg = state.filling
      ? `料金が見つからなかった路線を個別に取得中…（${state.jobCount}件）`
      : `最安値を検索中…（${state.jobCount}件のリクエスト）`;
    else if (state.error) { msg = state.error; el.classList.add('err'); }
    else if (state.searched && state.priceKey !== queryKey(p)) {
      msg = '検索条件が変わりました。もう一度「最安値を地図に表示」を押すと料金が更新されます。';
      el.classList.add('stale');
    } else if (state.searched) {
      msg = `${state.fares.length.toLocaleString()}件の運賃を取得しました。`
        + (state.unmapped ? `（このサイトの空港リストに無い目的地 ${state.unmapped}件は省略）` : '')
        + (state.originCut ? ` 出発地は主要な${MAX_ORIGINS}都市で検索しました（残り${state.originCut}都市は省略）。` : '')
        + (state.demo ? ' ※デモ価格です。実際の料金ではありません。' : '');
    }
    el.hidden = !msg;
    el.textContent = msg;
    $('demoBadge').hidden = !(state.searched && state.demo);
    document.querySelector('.legend-price').hidden = !state.searched;
  }

  let view = { pairs: [], arcs: [], labels: new Map(), rows: [] };

  function tierOf(price, sorted) {
    if (sorted.length < 3) return 0;
    const idx = sorted.findIndex((x) => x >= price);
    return Math.min(2, Math.floor((idx / sorted.length) * 3));
  }

  function farePopupHtml(pr, p) {
    const f = pr.fare;
    const al = ALLI[allianceOf(f.airline)] || ALLI.other;
    const tr = (n) => (n ? `乗継 ${n} 回` : '直行');
    const deal = dealOf(f);
    const src = state.demo ? 'デモ価格' : 'Aviasales 調べ';
    return `<div class="fare-pop">
      <div><b>${esc(pr.o.city)}</b> ${esc(f.o.code)} → <b>${esc(pr.d.city)}</b> ${esc(f.d.code)}</div>
      <div class="big">${fmtYen(f.price)} <small style="font-size:12px;font-weight:400">${p.rt ? '往復' : '片道'}・1名</small> ${dealBadge(deal)}</div>
      ${f.near ? `<div class="deal-note">指定日の運賃が見つからないため、近い日付（${fmtDate(f.dep)}${f.ret ? '〜' + fmtDate(f.ret) : ''}）の最安値です</div>` : ''}
      <div class="src">${src}${f.collected ? `・${esc(agoText(f.foundAt))}に観測した価格（変わっている可能性があります）` : ''}</div>
      ${deal ? `<div class="deal-note ${deal.kind}">普段の価格 約${fmtYen(f.typical)}（${f.samples}回の観測の中央値）より ${deal.off}% 安い${deal.kind === 'err' ? '。<b>エラー運賃の可能性</b>があります。予約できても航空会社に取り消されることがあるので、ホテル等は確定後に手配してください。' : ''}</div>`
        : f.typical && f.samples >= MIN_SAMPLES ? `<div class="deal-note">普段の価格 約${fmtYen(f.typical)}（${f.samples}回の観測）</div>` : ''}
      <div class="rows">
        <div>✈ ${esc(airlineName(f.airline))} ${esc(f.airline)}${esc(f.flight)} <span class="tag">${esc(al.name)}</span></div>
        <div>行き ${fmtDate(f.dep)} ${esc(f.depTime)}・${tr(f.transfers)}</div>
        ${f.ret ? `<div>帰り ${fmtDate(f.ret)}・${tr(f.rtransfers)}（${dayDiff(f.ret, f.dep)}日間）</div>` : ''}
        ${f.duration ? `<div>所要 約${fmtDur(f.duration / 60)}${p.rt ? '（往復合計）' : ''}</div>` : ''}
        <div style="color:#6b7280">この路線の運賃 ${pr.n} 件中の最安値</div>
      </div>
      ${linksHtml(pr.oCode, pr.dCode, p, f)}
      <div class="src">ほかのサイトの価格は各リンク先で確認できます（このサイトでは取得できません）</div>
    </div>`;
  }

  function renderResults(p, pairs) {
    arcLayer.clearLayers();
    labelLayer.clearLayers();
    // 路線を選んだときはその路線だけ、「お得ピックアップ」タブではお得な路線だけ
    let list = pairs;
    const focus = state.focus ? pairs.find((pr) => pr.key === state.focus && pr.fare) : null;
    if (state.focus && !focus) state.focus = null;
    const dealPairs = pairs.filter((pr) => dealOf(pr.fare)).sort((a, b) => dealOf(b.fare).off - dealOf(a.fare).off);
    if (focus) list = [focus];
    else if (state.tab === 'deals') list = dealPairs;
    const shown = list.slice(0, 300);
    const prices = shown.filter((x) => x.fare).map((x) => x.fare.price).sort((a, b) => a - b);
    const arcs = [];
    const labels = new Map();
    const stale = state.searched && state.priceKey !== queryKey(p);

    shown.forEach((pr, i) => {
      const pts = gcPoints(pr.o, pr.d);
      pr.end = pts[pts.length - 1];
      pr.tier = pr.fare ? tierOf(pr.fare.price, prices) : -1;
      const color = pr.fare ? ['#2f9e44', '#f08c00', '#e03131'][pr.tier] : '#7048e8';
      pr.baseOpacity = pr.fare ? 0.75 : state.searched ? 0.15 : 0.5;
      arcs.push(L.polyline(pts, { color, weight: 1.6, opacity: pr.baseOpacity, dashArray: pr.fare ? null : '4 5', interactive: false }).addTo(arcLayer));
      // 同じ目的地に複数の出発地があるときは一番安いものだけラベルにする
      if (pr.fare && !labels.has(pr.d.metro)) {
        const dl = dealOf(pr.fare);
        const m = L.marker(pr.end, {
          icon: L.divIcon({ className: 'pl-wrap', html: `<div class="plabel p${pr.tier}${dl ? ' ' + dl.kind : ''}">${dl ? (dl.kind === 'err' ? '⚠ ' : '★ ') : ''}${fmtYen(pr.fare.price)}</div>`, iconSize: [0, 0] }),
          zIndexOffset: 1000 - i, opacity: stale ? 0.55 : 1,
        }).addTo(labelLayer);
        m.bindTooltip(`${esc(pr.d.city)}（${esc(pr.dCode)}） <b>${fmtYen(pr.fare.price)}</b>`, { direction: 'bottom', offset: [0, 4] });
        m.on('click', () => selectPair(pr));
        m.on('mouseover', () => highlight(i, true));
        m.on('mouseout', () => highlight(i, false));
        labels.set(pr.d.metro, { marker: m, idx: i });
      }
    });

    // サイドバーの一覧
    const resEl = $('results');
    const og = groupsOf(state.origin);
    let html = '';
    if (state.anywhere) {
      og.forEach((g) => {
        const sky = siteLinks(g.code, 'everywhere', p, null).sky;
        html += `<div class="result anywhere"><div class="route">${esc(g.rep.city)} <small>${g.code}</small><span class="arrow">→</span> どこでも</div>
          <div class="meta">スカイスキャナーの「どこでも」検索で、行き先ごとの料金を一覧できます</div>
          <div class="actions"><a class="s" href="${esc(sky)}" target="_blank" rel="noopener">スカイスキャナーで「どこでも」</a></div></div>`;
      });
    }
    if (state.searched && !focus) {
      html += `<div class="tabs"><button class="tab ${state.tab !== 'deals' ? 'active' : ''}" data-tab="all">すべての路線 <span class="n">${pairs.filter((x) => x.fare).length}</span></button>`
        + `<button class="tab ${state.tab === 'deals' ? 'active' : ''}" data-tab="deals">お得ピックアップ <span class="n">${dealPairs.length}</span></button></div>`;
      if (state.tab === 'deals' && !dealPairs.length) {
        html += `<div class="empty-state">普段の価格より${Math.round((1 - DEAL_RATIO) * 100)}%以上安い運賃は、いまの条件では見つかりませんでした。普段の価格は観測が${MIN_SAMPLES}回以上ある路線だけで判定しています。</div>`;
      }
    }
    if (focus) {
      if (state.focusDay && !focus.all.some((f) => f.dep === state.focusDay)) state.focusDay = null;
      const fs = focus.all.filter((f) => !state.focusDay || f.dep === state.focusDay)
        .sort((a, b) => a.price - b.price).slice(0, 200);
      html += `<div class="focus-head"><button class="link" data-unfocus>← すべての路線に戻る</button>
        <div class="route">${esc(focus.o.city)} <small>${esc(focus.oCode)}</small><span class="arrow">→</span>${esc(focus.d.city)} <small>${esc(focus.dCode)}</small></div>
        <div class="meta">この路線の運賃 ${focus.all.length} 件${state.routeLoading ? '・この路線の運賃を追加取得中…' : ''}</div></div>`;
      html += calendarHtml(focus.all);
      if (state.focusDay) html += `<div class="meta day-filter">${fmtDate(state.focusDay)} 出発の運賃 ${fs.length} 件 <button class="link" data-day="${state.focusDay}">× 日付の絞り込みを外す</button></div>`;
      fs.forEach((f, j) => {
        html += `<div class="result frow" data-f="${j}">
          <div class="route">${dealBadge(dealOf(f))}<span class="price">${fmtYen(f.price)}<small> ${p.rt ? '往復' : '片道'}</small></span></div>
          <div class="fare-line"><span class="tag">${esc(airlineName(f.airline))}</span><span class="tag">${f.transfers ? `乗継${f.transfers}回` : '直行'}</span>${f.near ? '<span class="tag near">近い日付</span>' : ''}${f.collected ? `<span class="tag">${esc(agoText(f.foundAt))}の観測</span>` : ''}${fmtDate(f.dep)} ${esc(f.depTime)}${f.ret ? ` → ${fmtDate(f.ret)}` : ''}</div>
          ${linksHtml(focus.oCode, focus.dCode, p, f)}
        </div>`;
      });
      focus.fareList = fs;
    }
    // お得ピックアップ（普段の価格より大きく安いもの）
    const picks = (focus || state.tab === 'deals' ? [] : shown).map((pr, i) => ({ pr, i, d: dealOf(pr.fare) })).filter((x) => x.d)
      .sort((a, b) => b.d.off - a.d.off).slice(0, 6);
    if (picks.length) {
      html += `<div class="picks"><div class="picks-h">お得ピックアップ <small>普段の価格より${Math.round((1 - DEAL_RATIO) * 100)}%以上安い運賃</small></div>`
        + picks.map(({ pr, i, d }) => `<div class="pick" data-pick="${i}">${dealBadge(d)}
          <span class="pr">${esc(pr.o.city)} → ${esc(pr.d.city)}</span>
          <span class="pp">${fmtYen(pr.fare.price)}<small> 普段 ${fmtYen(pr.fare.typical)}</small></span></div>`).join('')
        + '</div>';
    }
    if (!og.size) html += '<div class="empty-state">出発地を選んでください</div>';
    else if (!shown.length && !state.anywhere) {
      html += state.searched
        ? '<div class="empty-state">条件に合う運賃が見つかりませんでした。日付を「日付未定」にする、絞り込みを外すなどで広げてみてください。</div>'
        : '<div class="empty-state">目的地を選ぶか、目的地を選ばずに「最安値を地図に表示」を押すと、世界中の最安値が地図に出ます。</div>';
    }
    (focus ? [] : shown).forEach((pr, i) => {
      const f = pr.fare;
      const priceHtml = f
        ? `<span class="price">${dealBadge(dealOf(f))}${fmtYen(f.price)}<small> ${p.rt ? '往復' : '片道'}${state.demo ? '' : '・Aviasales'}</small></span>`
        : `<span class="price none">${state.searched ? '料金データなし' : ''}</span>`;
      const fareLine = f
        ? `<div class="fare-line"><span class="tag">${esc(airlineName(f.airline))}</span><span class="tag">${f.transfers ? `乗継${f.transfers}回` : '直行'}</span>${f.near ? '<span class="tag near" title="指定日の運賃が無いため、近い日付の最安値を表示">近い日付</span>' : ''}${f.collected ? `<span class="tag" title="今は API に無く、過去に集めたデータから表示しています">${esc(agoText(f.foundAt))}の観測</span>` : ''}${fmtDate(f.dep)}${f.ret ? ` → ${fmtDate(f.ret)}` : ''}</div>`
        : '';
      html += `<div class="result" data-i="${i}">
        <div class="route">${esc(pr.o.city)} <small>${esc(pr.oCode)}</small><span class="arrow">→</span>${esc(pr.d.city)} <small>${esc(pr.dCode)}</small>${priceHtml}</div>
        <div class="meta">${esc(pr.d.country)} · ${fmtKm(pr.dist)} · 直行なら約${fmtDur(estHours(pr.dist))}</div>
        ${fareLine}
        ${linksHtml(pr.oCode, pr.dCode, p, f)}
      </div>`;
    });
    if (pairs.length > shown.length) html += `<div class="more-note">上位 ${shown.length} 件を表示（全 ${pairs.length} 件）</div>`;
    resEl.innerHTML = html;
    $('count').textContent = shown.length ? `${pairs.length} 路線` : '';

    view = { pairs: shown, arcs, labels, rows: [...resEl.querySelectorAll('.result[data-i]')] };
    declutter();
  }

  // 価格ラベルの重なり回避：安い順に置き、重なるものは小さな点にする（ズームすると現れる）
  function declutter() {
    const items = [];
    view.labels.forEach(({ marker, idx }) => items.push({ marker, price: view.pairs[idx].fare.price }));
    items.sort((a, b) => a.price - b.price);
    const kept = [];
    items.forEach(({ marker }) => {
      const el = marker.getElement();
      if (!el) return;
      const pt = map.latLngToContainerPoint(marker.getLatLng());
      const w = 40;
      const box = { x1: pt.x - w, x2: pt.x + w, y1: pt.y - 30, y2: pt.y - 4 };
      const hit = kept.some((k) => !(box.x2 < k.x1 || box.x1 > k.x2 || box.y2 < k.y1 || box.y1 > k.y2));
      el.firstChild.classList.toggle('mini', hit);
      if (!hit) kept.push(box);
    });
  }
  map.on('zoomend moveend', declutter);

  function highlight(i, on) {
    const pr = view.pairs[i];
    if (!pr) return;
    const arc = view.arcs[i];
    arc.setStyle({ weight: on ? 4 : 1.6, opacity: on ? 1 : pr.baseOpacity });
    if (on) arc.bringToFront();
    const lab = view.labels.get(pr.d.metro);
    if (lab && lab.idx === i) {
      const el = lab.marker.getElement();
      if (el) el.firstChild.classList.toggle('hl', on);
    }
    if (view.rows[i]) view.rows[i].classList.toggle('hl', on);
  }

  function openFare(i) {
    const pr = view.pairs[i];
    if (!pr || !pr.fare) return;
    L.popup({ minWidth: 240, offset: [0, -18] }).setLatLng(pr.end).setContent(farePopupHtml(pr, params())).openOn(map);
  }

  // ================= 価格カレンダー =================
  // 出発日ごとの最安値を月のカレンダーで表示（安い 1/3 を緑、中を橙、高いものを赤）
  function calendarHtml(fares) {
    const byDay = new Map();
    fares.forEach((f) => { if (f.dep && (!byDay.has(f.dep) || f.price < byDay.get(f.dep))) byDay.set(f.dep, f.price); });
    if (!byDay.size) return '';
    const sorted = [...byDay.values()].sort((a, b) => a - b);
    const months = [...new Set([...byDay.keys()].map(ym))].sort().slice(0, 3);
    // セルに収まるよう 1 万円以上は「1.2万」、未満は「8,717」
    const short = (n) => (n >= 10000 ? `${(n / 10000).toFixed(n >= 100000 ? 0 : 1).replace('.0', '')}万` : Math.round(n).toLocaleString('ja-JP'));
    let html = '<div class="cal-wrap"><div class="cal-note">出発日ごとの最安値（日付を押すとその日の運賃だけを表示）</div>';
    months.forEach((m) => {
      const [y, mo] = m.split('-').map(Number);
      const first = new Date(y, mo - 1, 1).getDay();
      const days = new Date(y, mo, 0).getDate();
      html += `<div class="cal"><div class="cal-h">${y}年${mo}月</div><div class="cal-g">`
        + ['日', '月', '火', '水', '木', '金', '土'].map((w) => `<div class="cal-w">${w}</div>`).join('')
        + '<div></div>'.repeat(first);
      for (let d = 1; d <= days; d++) {
        const key = `${m}-${String(d).padStart(2, '0')}`;
        const price = byDay.get(key);
        if (price == null) { html += `<div class="cal-d none"><span>${d}</span></div>`; continue; }
        const tier = Math.min(2, Math.floor((sorted.indexOf(price) / sorted.length) * 3));
        html += `<div class="cal-d t${tier} ${state.focusDay === key ? 'sel' : ''}" data-day="${key}" title="${fmtDate(key)} ${fmtYen(price)}"><span>${d}</span><b>${short(price)}</b></div>`;
      }
      html += '</div></div>';
    });
    return html + '</div>';
  }

  // 路線を選んだとき、カレンダーを埋めるためにその路線の運賃を月ごとに追加取得する
  const fareKey = (f) => [f.o.code, f.d.code, f.dep, f.ret, f.airline, f.price].join('|');
  async function loadRouteMonths(pr) {
    const p = params();
    let months;
    if (p.dmode === 'month') months = [p.depMonth];
    else if (p.dmode === 'date') months = [...new Set([ym(addDays(p.dep, -NEAR_DAYS)), ym(p.dep), ym(addDays(p.dep, NEAR_DAYS))])];
    else months = [...new Set(pr.all.map((f) => ym(f.dep)).filter(Boolean))].sort().slice(0, 3);
    if (!months.length) months = [ym(today()), ym(addDays(today(), 31))];
    const jobs = months.map((m) => ({ origin: pr.oCode, destination: pr.dCode, departure_at: m, return_at: '',
      one_way: String(!p.rt), direct: String(p.direct) }))
      .filter((j) => !state.routeLoaded.has(JSON.stringify(j)));
    if (!jobs.length) return;
    jobs.forEach((j) => state.routeLoaded.add(JSON.stringify(j)));
    state.routeLoading = true;
    update();
    try {
      const results = await runPool(jobs, 3, fetchJob);
      const seen = new Set(state.fares.map(fareKey));
      results.forEach((r) => (r.fares || []).forEach((raw) => {
        const f = normalizeFare(raw);
        if (!f || seen.has(fareKey(f))) return;
        seen.add(fareKey(f));
        state.fares.push(f);
      }));
    } finally {
      state.routeLoading = false;
      update();
    }
  }

  // 運賃のバルーンを閉じたら、路線の絞り込みも解除して一覧を元に戻す。
  // 別の運賃のバルーンに切り替えたとき（閉じた直後に開く）は解除しない
  let openPopup = null;
  map.on('popupopen', (e) => { openPopup = e.popup; });
  map.on('popupclose', (e) => {
    if (openPopup !== e.popup) return;
    openPopup = null;
    setTimeout(() => {
      if (openPopup || !state.focus) return;
      state.focus = null;
      state.focusDay = null;
      update();
    }, 0);
  });

  // 路線（一覧の行・地図の目的地）を選ぶと、一覧をその路線の運賃だけに絞り込む
  function selectPair(pr) {
    if (!pr || !pr.fare) return;
    state.focus = pr.key;
    state.focusDay = null;
    update();
    loadRouteMonths(pr);
    map.fitBounds(L.latLngBounds([[pr.o.lat, pr.o.lon], pr.end || [pr.d.lat, pr.d.lon]]), { padding: [50, 50], maxZoom: 6 });
    // スマートフォンでは地図が低くバルーンが収まらないので、一覧（同じ内容）だけを表示する
    if (!isNarrow()) setTimeout(() => openFare(0), 300);
    $('results').scrollTop = 0;
    showResults();
  }

  // ================= スマートフォン =================
  // 画面が狭いときは地図が上、条件と結果が下に縦に並ぶので、結果へ自動でスクロールし、
  // 「結果を見る / 条件に戻る」ボタンで行き来できるようにする
  const isNarrow = () => matchMedia('(max-width: 800px)').matches;
  const resultsBlock = document.querySelector('.results-block');
  function showResults() {
    if (isNarrow()) resultsBlock.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  let resultsVisible = false;
  new IntersectionObserver((es) => {
    resultsVisible = es[0].isIntersecting;
    $('jumpBtn').textContent = resultsVisible ? '↑ 条件に戻る' : '↓ 検索結果を見る';
  }).observe(resultsBlock);
  $('jumpBtn').addEventListener('click', () => {
    if (resultsVisible) document.querySelector('.panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    else resultsBlock.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  function fitToLabels() {
    const pts = [];
    view.labels.forEach(({ marker }) => pts.push(marker.getLatLng()));
    groupsOf(state.origin).forEach((g) => pts.push(L.latLng(g.rep.lat, g.rep.lon)));
    if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 6 });
  }

  function update() {
    const p = params();
    updateTripUI(p);
    renderChips();
    renderRegions();
    styleMarkers();
    const base = state.fares.filter(baseFilter(p));
    renderFilters(p, base);
    const fares = base.filter(airlineFilter);
    renderResults(p, buildPairs(p, fares));
    renderStatus(p);
    writeUrl(p);
    $('jumpBtn').hidden = !state.searched;
    document.querySelectorAll('.seg-btn[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.mode));
  }

  // ================= イベント =================
  document.querySelectorAll('.seg-btn[data-mode]').forEach((b) => b.addEventListener('click', () => {
    state.mode = b.dataset.mode;
    update();
    $('q').placeholder = state.mode === 'origin' ? '出発地を検索（例: 大阪, ICN）' : '目的地を検索（例: パリ, LAX）';
  }));

  document.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.remove) {
      const [kind, code] = t.dataset.remove.split(':');
      state[kind].delete(code);
    } else if (t.dataset.clear) {
      state[t.dataset.clear].clear();
      if (t.dataset.clear === 'dest') state.anywhere = false;
      state.expanded[t.dataset.clear] = false;
    } else if (t.dataset.expand) {
      state.expanded[t.dataset.expand] = true;
    } else if (t.hasAttribute('data-anywhere')) {
      state.anywhere = !state.anywhere;
      if (state.anywhere) state.dest.clear();
    } else if (t.hasAttribute('data-anywhere-off')) {
      state.anywhere = false;
    } else if (t.dataset.region) {
      const list = AIRPORTS.filter((a) => a.region === t.dataset.region);
      const all = !state.anywhere && list.every((a) => state.dest.has(a.code));
      state.anywhere = false;
      list.forEach((a) => (all ? state.dest.delete(a.code) : state.dest.add(a.code)));
    } else if (t.dataset.alliance) {
      const k = t.dataset.alliance;
      state.alliances.has(k) ? state.alliances.delete(k) : state.alliances.add(k);
    } else if (t.dataset.airline) {
      const k = t.dataset.airline;
      state.airlines.has(k) ? state.airlines.delete(k) : state.airlines.add(k);
    } else if (t.id === 'clearFilters') {
      state.alliances.clear();
      state.airlines.clear();
      $('direct').checked = false;
      $('maxh').value = 21;
      $('minPrice').value = '';
      $('maxPrice').value = '';
      $('maxPriceRange').value = PRICE_STEPS.length;
    } else if (t.dataset.tab) {
      state.tab = t.dataset.tab;
      state.focus = null;
    } else if (t.hasAttribute('data-unfocus')) {
      state.focus = null;
      update();
      fitToLabels();
      return;
    } else return;
    update();
  });

  $('results').addEventListener('mouseover', (e) => {
    const r = e.target.closest('.result[data-i]');
    if (r) highlight(+r.dataset.i, true);
  });
  $('results').addEventListener('mouseout', (e) => {
    const r = e.target.closest('.result[data-i]');
    if (r && !r.contains(e.relatedTarget)) highlight(+r.dataset.i, false);
  });
  $('results').addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    const day = e.target.closest('[data-day]');
    if (day) {
      state.focusDay = state.focusDay === day.dataset.day ? null : day.dataset.day;
      update();
      return;
    }
    const fr = e.target.closest('.frow[data-f]');
    if (fr && isNarrow()) return; // 一覧に同じ内容があるのでバルーンは出さない
    if (fr) {
      const pr = view.pairs[0];
      const f = pr && pr.fareList && pr.fareList[+fr.dataset.f];
      if (f) L.popup({ minWidth: 240, offset: [0, -18] }).setLatLng(pr.end).setContent(farePopupHtml({ ...pr, fare: f }, params())).openOn(map);
      return;
    }
    const r = e.target.closest('.result[data-i], .pick[data-pick]');
    if (!r) return;
    const i = +(r.dataset.i ?? r.dataset.pick);
    selectPair(view.pairs[i]);
  });

  document.querySelectorAll('#trip input, #trip select, #direct, #maxh, #minPrice, #maxPrice').forEach((el) => el.addEventListener('input', update));
  // 料金の上限スライダー（右端は「上限なし」）。値は #maxPrice に入れる
  $('maxPriceRange').max = PRICE_STEPS.length;
  $('maxPriceRange').addEventListener('input', () => {
    const i = +$('maxPriceRange').value;
    $('maxPrice').value = i >= PRICE_STEPS.length ? '' : PRICE_STEPS[i];
    update();
  });
  $('searchBtn').addEventListener('click', searchPrices);

  // ---- 空港検索（サジェスト） ----
  const qEl = $('q'), sug = $('suggest');
  let sugItems = [], sugIdx = 0;
  function renderSuggest() {
    const v = qEl.value.trim().toLowerCase();
    if (!v) { sug.hidden = true; return; }
    // 同じ都市の複数空港（東京 = 羽田・成田 など）をまとめた候補
    const metros = [...byMetro.entries()].filter(([k, list]) => list.length > 1
      && (k.toLowerCase() === v || list[0].city.includes(v) || list[0].cityEn.toLowerCase().includes(v)))
      .sort((a, b) => a[1].every((x) => x.minor) - b[1].every((x) => x.minor))
      .slice(0, 2)
      .map(([k, list]) => ({ kind: 'metro', code: k, list,
        label: `${list[0].city}（すべての空港: ${list.map((a) => a.note || a.code).join('・')}）`, sub: list[0].country }));
    // 国ごとの一括指定
    const countries = [...byCountry.entries()].filter(([c]) => c.includes(v) || c.toLowerCase() === v)
      .sort((a, b) => (b[0] === v) - (a[0] === v) || b[1].length - a[1].length)
      .slice(0, 2)
      .map(([c, list]) => ({ kind: 'country', code: '国', list, label: `${c}（すべての空港・${list.length}）`, sub: '国内すべて' }));
    const airports = AIRPORTS.filter((a) =>
      a.code.toLowerCase().startsWith(v) || a.metro.toLowerCase() === v || a.city.includes(v) || a.note.includes(v)
      || a.cityEn.toLowerCase().includes(v) || a.country.includes(v))
      .sort((a, b) => (b.code.toLowerCase() === v) - (a.code.toLowerCase() === v) || a.minor - b.minor)
      .map((a) => ({ kind: 'airport', code: a.code, list: [a], label: apLabel(a), sub: a.country }));
    sugItems = [...metros, ...countries, ...airports].slice(0, 10);
    sugIdx = 0;
    sug.innerHTML = sugItems.length
      ? sugItems.map((it, i) => `<li data-i="${i}" class="${i === 0 ? 'active' : ''} ${it.kind}"><span class="code">${esc(it.code)}</span>${esc(it.label)}<span class="sub">${esc(it.sub)}</span></li>`).join('')
      : '<li style="cursor:default;color:#6b7280">見つかりません</li>';
    sug.hidden = false;
  }
  function pickSuggest(i) {
    const it = sugItems[i];
    if (!it) return;
    it.list.forEach((a) => state[state.mode].add(a.code));
    if (state.mode === 'dest') state.anywhere = false;
    qEl.value = '';
    sug.hidden = true;
    if (it.kind === 'country') {
      const majors = it.list.filter((a) => !a.minor);
      map.flyToBounds(L.latLngBounds((majors.length ? majors : it.list).map((a) => [a.lat, a.lon])), { padding: [40, 40], maxZoom: 6, duration: 0.8 });
    } else {
      map.flyTo([it.list[0].lat, it.list[0].lon], Math.max(map.getZoom(), 4), { duration: 0.8 });
    }
    update();
  }
  qEl.addEventListener('input', renderSuggest);
  qEl.addEventListener('keydown', (e) => {
    if (sug.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sugIdx = (sugIdx + (e.key === 'ArrowDown' ? 1 : -1) + sugItems.length) % Math.max(1, sugItems.length);
      sug.querySelectorAll('li').forEach((li, i) => li.classList.toggle('active', i === sugIdx));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pickSuggest(sugIdx);
    } else if (e.key === 'Escape') {
      sug.hidden = true;
    }
  });
  sug.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li[data-i]');
    if (li) { e.preventDefault(); pickSuggest(+li.dataset.i); }
  });
  qEl.addEventListener('blur', () => setTimeout(() => { sug.hidden = true; }, 100));

  // ================= 検索条件を URL に残す（ブックマーク・共有用） =================
  // 例: ?o=HND,NRT&d=ICN&t=ow&m=month&dm=2027-02&s=1  （s=1 なら開いたときに検索する）
  function writeUrl(p) {
    const q = new URLSearchParams();
    if (state.origin.size) q.set('o', [...state.origin].join(','));
    if (state.anywhere) q.set('d', '*');
    else if (state.dest.size) q.set('d', [...state.dest].join(','));
    q.set('t', p.rt ? 'rt' : 'ow');
    q.set('m', p.dmode);
    if (p.dmode === 'date') {
      q.set('dep', p.dep);
      if (p.rt) q.set('ret', p.ret);
      if (p.flex) q.set('flex', p.flex);
    } else if (p.dmode === 'month') {
      q.set('dm', p.depMonth);
      if (p.rt && p.retMonth) q.set('rm', p.retMonth);
    }
    if (p.rt && $('stay').value) q.set('stay', $('stay').value);
    if (p.adults !== 1) q.set('ad', p.adults);
    if (p.cabin !== 'economy') q.set('cb', p.cabin);
    if (p.direct) q.set('dir', '1');
    if (p.maxh < 21) q.set('mh', p.maxh);
    if (p.minPrice) q.set('pmin', p.minPrice);
    if (p.maxPrice) q.set('pmax', p.maxPrice);
    if (state.tab === 'deals') q.set('tab', 'deals');
    if (state.searched && state.priceKey === queryKey(p)) q.set('s', '1');
    const url = `${location.pathname}?${q}`;
    if (url !== location.pathname + location.search) history.replaceState(null, '', url);
  }
  function readUrl() {
    const q = new URLSearchParams(location.search);
    if (![...q.keys()].length) return false;
    const codes = (v) => (v || '').split(',').map((c) => c.trim().toUpperCase()).filter((c) => byCode.has(c));
    const setVal = (id, v) => { if (v != null && v !== '') $(id).value = v; };
    const setRadio = (name, v) => { const el = document.querySelector(`input[name=${name}][value="${v}"]`); if (el) el.checked = true; };
    if (q.has('o')) state.origin = new Set(codes(q.get('o')));
    if (q.get('d') === '*') { state.anywhere = true; state.dest = new Set(); } else if (q.has('d')) state.dest = new Set(codes(q.get('d')));
    if (q.has('t')) setRadio('trip', q.get('t'));
    if (q.has('m')) setRadio('dmode', q.get('m'));
    setVal('dep', q.get('dep')); setVal('ret', q.get('ret')); setVal('flex', q.get('flex'));
    setVal('depMonth', q.get('dm')); setVal('retMonth', q.get('rm')); setVal('stay', q.get('stay'));
    setVal('adults', q.get('ad')); setVal('cabin', q.get('cb')); setVal('maxh', q.get('mh'));
    setVal('minPrice', q.get('pmin')); setVal('maxPrice', q.get('pmax'));
    if (q.get('dir') === '1') $('direct').checked = true;
    if (q.get('tab') === 'deals') state.tab = 'deals';
    return q.get('s') === '1';
  }
  $('shareBtn').addEventListener('click', async () => {
    const url = location.href;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: document.title, url });
      else { await navigator.clipboard.writeText(url); $('shareBtn').textContent = '✓ URL をコピーしました'; }
    } catch (e) {
      $('shareBtn').textContent = '共有できませんでした';
    }
    setTimeout(() => { $('shareBtn').textContent = '🔗 共有'; }, 2000);
  });

  // ================= 日付の選び方 =================
  // 日付指定: 「今週末」「1か月後」などのボタンと、泊数ボタン。出発日を変えても泊数を保つ
  // 月で探す: 12 か月分のボタン（Firefox / Safari のパソコン版は月の入力欄が使えないため）
  const monthAdd = (m, k) => { const d = parseDate(m + '-01'); d.setMonth(d.getMonth() + k); return isoDate(d).slice(0, 7); };
  const fchip = (label, active, attrs) => `<button type="button" class="fchip${active ? ' active' : ''}" ${attrs}>${label}</button>`;
  const NIGHTS = [1, 2, 3, 4, 5, 7, 10, 14];
  const nightsOf = () => ($('dep').value && $('ret').value ? dayDiff($('ret').value, $('dep').value) : null);
  function quickDeps() {
    const t = today();
    const d = parseDate(t);
    const sat = addDays(t, ((6 - d.getDay() + 7) % 7) || 7); // 次の土曜（今日が土曜なら来週）
    return [
      ['今週末', sat, 1], ['来週末', addDays(sat, 7), 1],
      ['2週間後', addDays(t, 14)], ['1か月後', addDays(t, 30)], ['2か月後', addDays(t, 61)], ['3か月後', addDays(t, 91)],
    ];
  }
  function monthLabel(m, prev) {
    const [y, mo] = m.split('-').map(Number);
    return !prev || prev.slice(0, 4) !== m.slice(0, 4) ? `${y}年${mo}月` : `${mo}月`;
  }
  function renderDatePickers(p) {
    if (p.dmode === 'date') {
      const n = nightsOf();
      $('nights').textContent = p.rt && n != null && n >= 0 ? `${n}泊${n + 1}日` : '';
      $('depQuick').innerHTML = quickDeps().map(([label, dep, nights]) =>
        fchip(`${label} <span class="n">${fmtDate(dep)}</span>`, p.dep === dep && (!nights || !p.rt || n === nights),
          `data-dep="${dep}"${nights ? ` data-n="${nights}"` : ''}`)).join('');
      $('stayQuick').innerHTML = NIGHTS.map((k) => fchip(`${k}泊`, n === k, `data-n="${k}"`)).join('');
      if (p.dep) $('ret').min = p.dep;
    }
    if (p.dmode === 'month') {
      const first = ym(today());
      const deps = Array.from({ length: 12 }, (_, i) => monthAdd(first, i));
      $('depMonths').innerHTML = deps.map((m, i) => fchip(monthLabel(m, deps[i - 1]), p.depMonth === m, `data-m="${m}"`)).join('');
      const base = p.depMonth || first;
      const rets = Array.from({ length: 7 }, (_, i) => monthAdd(base, i));
      $('retMonths').innerHTML = fchip('指定なし', !p.retMonth, 'data-m=""') +
        rets.map((m, i) => fchip(i === 0 ? '同じ月' : monthLabel(m, rets[i - 1]), p.retMonth === m, `data-m="${m}"`)).join('');
    }
  }
  let lastDep = null;
  $('dep').addEventListener('input', () => {
    const d = $('dep').value;
    if (!d) return;
    // 出発日を動かしたら、帰りの日も同じだけ動かして泊数を保つ
    if (lastDep && $('ret').value) {
      const n = dayDiff($('ret').value, lastDep);
      if (n >= 0) $('ret').value = addDays(d, n);
    }
    lastDep = d;
    update();
  });
  $('ret').addEventListener('input', () => { lastDep = $('dep').value; });
  $('depQuick').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-dep]');
    if (!b) return;
    const n = b.dataset.n ? +b.dataset.n : nightsOf();
    $('dep').value = b.dataset.dep;
    $('ret').value = addDays(b.dataset.dep, n != null && n >= 0 ? n : 7);
    lastDep = b.dataset.dep;
    update();
  });
  $('stayQuick').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-n]');
    if (!b || !$('dep').value) return;
    $('ret').value = addDays($('dep').value, +b.dataset.n);
    update();
  });
  $('depMonths').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-m]');
    if (!b) return;
    $('depMonth').value = b.dataset.m;
    if ($('retMonth').value && $('retMonth').value < b.dataset.m) $('retMonth').value = '';
    update();
  });
  $('retMonths').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-m]');
    if (!b) return;
    $('retMonth').value = b.dataset.m;
    update();
  });

  // ================= 初期化 =================
  const dep0 = addDays(today(), 30);
  $('dep').value = dep0;
  $('dep').min = today();
  $('ret').value = addDays(dep0, 7);
  $('ret').min = today();
  $('depMonth').value = ym(dep0);
  $('depMonth').min = ym(today());
  $('retMonth').min = ym(today());
  const autoSearch = readUrl();
  lastDep = $('dep').value;
  update();
  if (autoSearch) searchPrices();

  if (location.protocol !== 'file:') {
    fetch('/api/status').then((r) => r.json()).then((s) => {
      $('searchBtn').title = s.demo ? 'デモ価格で表示します（TRAVELPAYOUTS_TOKEN 未設定）' : 'Travelpayouts の実データで表示します';
    }).catch(() => {});
  }
})();
