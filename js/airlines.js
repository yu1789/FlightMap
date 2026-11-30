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
