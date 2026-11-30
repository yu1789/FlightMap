// 航空会社とアライアンス。加盟状況は変わることがあるので、必要に応じて更新してください。
// alliance: star / oneworld / skyteam / lcc / （なしは other 扱い）
window.ALLIANCES = {
  star: { name: 'スターアライアンス', color: '#495057' },
  oneworld: { name: 'ワンワールド', color: '#5c2d91' },
  skyteam: { name: 'スカイチーム', color: '#0b5394' },
  lcc: { name: 'LCC', color: '#e8590c' },
  other: { name: 'その他', color: '#868e96' },
};

window.AIRLINES = {
  // Star Alliance
  NH: ['ANA', 'star'], UA: ['ユナイテッド航空', 'star'], LH: ['ルフトハンザ', 'star'],
  SQ: ['シンガポール航空', 'star'], TG: ['タイ国際航空', 'star'], OZ: ['アシアナ航空', 'star'],
  BR: ['エバー航空', 'star'], CA: ['中国国際航空', 'star'], AC: ['エア・カナダ', 'star'],
  NZ: ['ニュージーランド航空', 'star'], TK: ['ターキッシュ エアラインズ', 'star'], LX: ['スイス', 'star'],
  OS: ['オーストリア航空', 'star'], SN: ['ブリュッセル航空', 'star'], LO: ['LOTポーランド航空', 'star'],
  TP: ['TAPポルトガル航空', 'star'], AI: ['エア・インディア', 'star'], ET: ['エチオピア航空', 'star'],
  MS: ['エジプト航空', 'star'], SA: ['南アフリカ航空', 'star'], AV: ['アビアンカ航空', 'star'],
  CM: ['コパ航空', 'star'], OU: ['クロアチア航空', 'star'], A3: ['エーゲ航空', 'star'], ZH: ['深圳航空', 'star'],
  // oneworld
  JL: ['JAL', 'oneworld'], AA: ['アメリカン航空', 'oneworld'], BA: ['ブリティッシュ・エアウェイズ', 'oneworld'],
  CX: ['キャセイパシフィック', 'oneworld'], QF: ['カンタス航空', 'oneworld'], QR: ['カタール航空', 'oneworld'],
  AY: ['フィンエアー', 'oneworld'], IB: ['イベリア航空', 'oneworld'], MH: ['マレーシア航空', 'oneworld'],
  AS: ['アラスカ航空', 'oneworld'], HA: ['ハワイアン航空', 'oneworld'], RJ: ['ロイヤル・ヨルダン航空', 'oneworld'],
  UL: ['スリランカ航空', 'oneworld'], AT: ['ロイヤル・エア・モロッコ', 'oneworld'], WY: ['オマーン航空', 'oneworld'],
  FJ: ['フィジー航空', 'oneworld'],
  // SkyTeam
  DL: ['デルタ航空', 'skyteam'], AF: ['エールフランス', 'skyteam'], KL: ['KLMオランダ航空', 'skyteam'],
  KE: ['大韓航空', 'skyteam'], CI: ['チャイナエアライン', 'skyteam'], MU: ['中国東方航空', 'skyteam'],
  VN: ['ベトナム航空', 'skyteam'], GA: ['ガルーダ・インドネシア', 'skyteam'], SK: ['スカンジナビア航空', 'skyteam'],
  VS: ['ヴァージン・アトランティック', 'skyteam'], AM: ['アエロメヒコ', 'skyteam'], AR: ['アルゼンチン航空', 'skyteam'],
  KQ: ['ケニア航空', 'skyteam'], SV: ['サウディア', 'skyteam'], ME: ['ミドル・イースト航空', 'skyteam'],
  MF: ['厦門航空', 'skyteam'], UX: ['エア・ヨーロッパ', 'skyteam'], RO: ['タロム航空', 'skyteam'],
  // LCC
  MM: ['ピーチ', 'lcc'], GK: ['ジェットスター・ジャパン', 'lcc'], ZG: ['ZIPAIR', 'lcc'], IJ: ['スプリング・ジャパン', 'lcc'],
  BC: ['スカイマーク', 'lcc'], '7G': ['スターフライヤー', 'lcc'], '7C': ['チェジュ航空', 'lcc'], LJ: ['ジンエアー', 'lcc'],
  TW: ['ティーウェイ航空', 'lcc'], BX: ['エアプサン', 'lcc'], RS: ['エアソウル', 'lcc'], UO: ['香港エクスプレス', 'lcc'],
  IT: ['タイガーエア台湾', 'lcc'], '9C': ['春秋航空', 'lcc'], TR: ['スクート', 'lcc'], AK: ['エアアジア', 'lcc'],
  D7: ['エアアジアX', 'lcc'], FD: ['タイ・エアアジア', 'lcc'], XJ: ['タイ・エアアジアX', 'lcc'], VJ: ['ベトジェット', 'lcc'],
  '5J': ['セブパシフィック', 'lcc'], JQ: ['ジェットスター航空', 'lcc'], '3K': ['ジェットスター・アジア', 'lcc'],
  '6E': ['インディゴ', 'lcc'], FR: ['ライアンエアー', 'lcc'], U2: ['イージージェット', 'lcc'], W6: ['ウィズエアー', 'lcc'],
  VY: ['ブエリング航空', 'lcc'], DY: ['ノルウェー・エアシャトル', 'lcc'], NK: ['スピリット航空', 'lcc'],
  F9: ['フロンティア航空', 'lcc'], WN: ['サウスウエスト航空', 'lcc'], FZ: ['フライドバイ', 'lcc'],
  // アライアンス非加盟
  EK: ['エミレーツ航空', 'other'], EY: ['エティハド航空', 'other'], PR: ['フィリピン航空', 'other'],
  B6: ['ジェットブルー', 'other'], WS: ['ウエストジェット', 'other'], LA: ['LATAM航空', 'other'],
  HX: ['香港航空', 'other'], CZ: ['中国南方航空', 'other'], HU: ['海南航空', 'other'], AZ: ['ITAエアウェイズ', 'other'],
  EI: ['エアリンガス', 'other'], JX: ['スターラックス航空', 'other'], NQ: ['エアージャパン', 'other'],
};

// 航空会社の公式サイト（直接予約）。載っていない航空会社は Google 検索へのリンクになる
window.AIRLINE_SITES = {
  // 日本
  NH: 'https://www.ana.co.jp/', JL: 'https://www.jal.co.jp/', MM: 'https://www.flypeach.com/',
  BC: 'https://www.skymark.co.jp/', GK: 'https://www.jetstar.com/jp/ja/', ZG: 'https://www.zipair.net/',
  IJ: 'https://www.springjapan.com/', HD: 'https://www.airdo.jp/', '6J': 'https://www.solaseedair.jp/',
  '7G': 'https://www.starflyer.jp/', FW: 'https://www.fujidream.co.jp/',
  // 東アジア
  KE: 'https://www.koreanair.com/', OZ: 'https://flyasiana.com/', '7C': 'https://www.jejuair.net/',
  TW: 'https://www.twayair.com/', LJ: 'https://www.jinair.com/', BX: 'https://www.airbusan.com/',
  CX: 'https://www.cathaypacific.com/', UO: 'https://www.hkexpress.com/', BR: 'https://www.evaair.com/',
  CI: 'https://www.china-airlines.com/', JX: 'https://www.starlux-airlines.com/', IT: 'https://www.tigerairtw.com/',
  CA: 'https://www.airchina.com.cn/', MU: 'https://www.ceair.com/', CZ: 'https://www.csair.com/',
  '9C': 'https://www.ch.com/',
  // 東南・南アジア
  SQ: 'https://www.singaporeair.com/', TR: 'https://www.flyscoot.com/', TG: 'https://www.thaiairways.com/',
  MH: 'https://www.malaysiaairlines.com/', AK: 'https://www.airasia.com/', D7: 'https://www.airasia.com/',
  FD: 'https://www.airasia.com/', Z2: 'https://www.airasia.com/', QZ: 'https://www.airasia.com/', VN: 'https://www.vietnamairlines.com/', VJ: 'https://www.vietjetair.com/',
  PR: 'https://www.philippineairlines.com/', '5J': 'https://www.cebupacificair.com/',
  GA: 'https://www.garuda-indonesia.com/', AI: 'https://www.airindia.com/', '6E': 'https://www.goindigo.in/',
  UL: 'https://www.srilankan.com/',
  // 中東
  EK: 'https://www.emirates.com/', QR: 'https://www.qatarairways.com/', EY: 'https://www.etihad.com/',
  TK: 'https://www.turkishairlines.com/',
  // ヨーロッパ
  LH: 'https://www.lufthansa.com/', LX: 'https://www.swiss.com/', OS: 'https://www.austrian.com/',
  AF: 'https://www.airfrance.com/', KL: 'https://www.klm.com/', BA: 'https://www.britishairways.com/',
  AY: 'https://www.finnair.com/', IB: 'https://www.iberia.com/', SK: 'https://www.flysas.com/',
  TP: 'https://www.flytap.com/', LO: 'https://www.lot.com/', EI: 'https://www.aerlingus.com/',
  VS: 'https://www.virginatlantic.com/', FR: 'https://www.ryanair.com/', U2: 'https://www.easyjet.com/',
  W6: 'https://wizzair.com/', VY: 'https://www.vueling.com/',
  // 北米
  UA: 'https://www.united.com/', AA: 'https://www.aa.com/', DL: 'https://www.delta.com/',
  AS: 'https://www.alaskaair.com/', HA: 'https://www.hawaiianairlines.com/', B6: 'https://www.jetblue.com/',
  WN: 'https://www.southwest.com/', AC: 'https://www.aircanada.com/', WS: 'https://www.westjet.com/',
  // オセアニア
  QF: 'https://www.qantas.com/', JQ: 'https://www.jetstar.com/', NZ: 'https://www.airnewzealand.com/',
  FJ: 'https://www.fijiairways.com/', VA: 'https://www.virginaustralia.com/',
  // アフリカ・中南米
  ET: 'https://www.ethiopianairlines.com/', KQ: 'https://www.kenya-airways.com/', MS: 'https://www.egyptair.com/',
  LA: 'https://www.latamairlines.com/', AV: 'https://www.avianca.com/', CM: 'https://www.copaair.com/',
  AM: 'https://aeromexico.com/',
};

// 検索条件を入れた結果画面を直接開ける航空会社（実際に開いて確認できたものだけ）
// 引数: { o: 出発空港, d: 到着空港, dep: 'YYYY-MM-DD', ret: 'YYYY-MM-DD' | '', adults }
window.AIRLINE_DEEPLINKS = {
  FR: ({ o, d, dep, ret, adults }) => `https://www.ryanair.com/gb/en/trip/flights/select?adults=${adults}&teens=0&children=0&infants=0&dateOut=${dep}`
    + (ret ? `&dateIn=${ret}&isReturn=true` : '&isReturn=false') + `&originIata=${o}&destinationIata=${d}`,
  AS: ({ o, d, dep, ret, adults }) => `https://www.alaskaair.com/search/results?A=${adults}&C=0&L=0&O=${o}&D=${d}&OD=${dep}`
    + (ret ? `&DD=${ret}&RT=true` : '&RT=false'),
  UA: ({ o, d, dep, ret, adults }) => `https://www.united.com/en/us/fsr/choose-flights?f=${o}&t=${d}&d=${dep}`
    + (ret ? `&r=${ret}&tt=0` : '&tt=1') + `&sc=7&px=${adults}&taxng=1&newHP=True&clm=7&st=bestmatches`,
  B6: ({ o, d, dep, ret, adults }) => `https://www.jetblue.com/booking/flights?from=${o}&to=${d}&depart=${dep}`
    + (ret ? `&return=${ret}` : '') + `&isMultiCity=false&noOfRoute=1&lang=en&adults=${adults}&children=0&infants=0&sharedMarket=false&roundTripFaresFlag=false&usePoints=false`,
  W6: ({ o, d, dep, ret, adults }) => `https://wizzair.com/en-gb/booking/select-flight/${o}/${d}/${dep}/${ret || 'null'}/${adults}/0/0/null`,
};
// AirAsia グループ（AK, D7, FD など）は同じサイト。日付は DD/MM/YYYY
const airasia = ({ o, d, dep, ret, adults }) => {
  const dmy = (s) => encodeURIComponent(s.split('-').reverse().join('/'));
  return `https://www.airasia.com/flights/search/?origin=${o}&destination=${d}&departDate=${dmy(dep)}`
    + (ret ? `&returnDate=${dmy(ret)}&tripType=R` : '&tripType=O') + `&adult=${adults}&child=0&infant=0&locale=en-gb&currency=JPY&cabinClass=economy`;
};
['AK', 'D7', 'FD', 'Z2', 'QZ'].forEach((c) => { window.AIRLINE_DEEPLINKS[c] = airasia; });
