// 主要空港データ
// 形式: IATA|都市(日本語)|City(英語)|国|緯度|経度|地域|都市コード(任意)|補足(任意)
// 地域: EA 東アジア / SEA 東南アジア / SA 南アジア / ME 中東 / EU ヨーロッパ
//       AF アフリカ / NA 北米 / LA 中南米・カリブ / OC オセアニア・太平洋
window.AIRPORT_DATA = `
HND|東京|Tokyo|日本|35.549|139.780|EA|TYO|羽田
NRT|東京|Tokyo|日本|35.772|140.393|EA|TYO|成田
KIX|大阪|Osaka|日本|34.434|135.244|EA|OSA|関西
ITM|大阪|Osaka|日本|34.785|135.438|EA|OSA|伊丹
NGO|名古屋|Nagoya|日本|34.858|136.805|EA||中部
CTS|札幌|Sapporo|日本|42.775|141.692|EA|SPK|新千歳
FUK|福岡|Fukuoka|日本|33.586|130.451|EA||
OKA|那覇|Okinawa|日本|26.196|127.646|EA||
SDJ|仙台|Sendai|日本|38.139|140.917|EA||
HIJ|広島|Hiroshima|日本|34.436|132.919|EA||
KOJ|鹿児島|Kagoshima|日本|31.803|130.719|EA||
HKD|函館|Hakodate|日本|41.770|140.822|EA||
AKJ|旭川|Asahikawa|日本|43.671|142.447|EA||
KUH|釧路|Kushiro|日本|43.041|144.193|EA||
OBO|帯広|Obihiro|日本|42.733|143.217|EA||
MMB|女満別|Memanbetsu|日本|43.881|144.164|EA||網走
WKJ|稚内|Wakkanai|日本|45.404|141.801|EA||
AOJ|青森|Aomori|日本|40.734|140.691|EA||
AXT|秋田|Akita|日本|39.616|140.219|EA||
HNA|花巻|Hanamaki|日本|39.429|141.135|EA||いわて花巻
GAJ|山形|Yamagata|日本|38.412|140.371|EA||
FKS|福島|Fukushima|日本|37.227|140.431|EA||
IBR|茨城|Ibaraki|日本|36.181|140.415|EA||
KIJ|新潟|Niigata|日本|37.956|139.121|EA||
TOY|富山|Toyama|日本|36.648|137.188|EA||
KMQ|小松|Komatsu|日本|36.395|136.407|EA||金沢
MMJ|松本|Matsumoto|日本|36.167|137.923|EA||信州まつもと
FSZ|静岡|Shizuoka|日本|34.796|138.189|EA||富士山静岡
UKB|神戸|Kobe|日本|34.633|135.224|EA||
OKJ|岡山|Okayama|日本|34.757|133.855|EA||
TTJ|鳥取|Tottori|日本|35.530|134.167|EA||
YGJ|米子|Yonago|日本|35.492|133.236|EA||
IZO|出雲|Izumo|日本|35.413|132.890|EA||
UBJ|山口宇部|Ube|日本|33.930|131.279|EA||
TAK|高松|Takamatsu|日本|34.214|134.016|EA||
TKS|徳島|Tokushima|日本|34.133|134.607|EA||
MYJ|松山|Matsuyama|日本|33.827|132.700|EA||
KCZ|高知|Kochi|日本|33.546|133.669|EA||
KKJ|北九州|Kitakyushu|日本|33.846|131.035|EA||
HSG|佐賀|Saga|日本|33.150|130.302|EA||
NGS|長崎|Nagasaki|日本|32.917|129.914|EA||
KMJ|熊本|Kumamoto|日本|32.837|130.855|EA||
OIT|大分|Oita|日本|33.479|131.737|EA||
KMI|宮崎|Miyazaki|日本|31.877|131.449|EA||
ASJ|奄美大島|Amami|日本|28.431|129.713|EA||
MMY|宮古島|Miyako|日本|24.783|125.295|EA||
ISG|石垣島|Ishigaki|日本|24.397|124.245|EA||
ICN|ソウル|Seoul|韓国|37.460|126.441|EA|SEL|仁川
GMP|ソウル|Seoul|韓国|37.558|126.791|EA|SEL|金浦
PUS|釜山|Busan|韓国|35.180|128.938|EA||
CJU|済州|Jeju|韓国|33.511|126.493|EA||
TAE|大邱|Daegu|韓国|35.894|128.659|EA||
CJJ|清州|Cheongju|韓国|36.717|127.499|EA||
PEK|北京|Beijing|中国|40.080|116.585|EA|BJS|首都
PKX|北京|Beijing|中国|39.509|116.411|EA|BJS|大興
PVG|上海|Shanghai|中国|31.143|121.805|EA|SHA|浦東
SHA|上海|Shanghai|中国|31.198|121.336|EA|SHA|虹橋
CAN|広州|Guangzhou|中国|23.392|113.299|EA||
SZX|深圳|Shenzhen|中国|22.639|113.811|EA||
TFU|成都|Chengdu|中国|30.319|104.441|EA|CTU|天府
CTU|成都|Chengdu|中国|30.578|103.947|EA|CTU|双流
XIY|西安|Xi'an|中国|34.447|108.752|EA||
CKG|重慶|Chongqing|中国|29.719|106.642|EA||
DLC|大連|Dalian|中国|38.966|121.539|EA||
HGH|杭州|Hangzhou|中国|30.229|120.434|EA||
NKG|南京|Nanjing|中国|31.742|118.862|EA||
NGB|寧波|Ningbo|中国|29.827|121.462|EA||
TAO|青島|Qingdao|中国|36.362|120.088|EA||膠東
TSN|天津|Tianjin|中国|39.124|117.346|EA||
SHE|瀋陽|Shenyang|中国|41.640|123.483|EA||
CGQ|長春|Changchun|中国|43.996|125.685|EA||
HRB|ハルビン|Harbin|中国|45.623|126.250|EA||
CGO|鄭州|Zhengzhou|中国|34.520|113.841|EA||
WUH|武漢|Wuhan|中国|30.784|114.208|EA||
CSX|長沙|Changsha|中国|28.189|113.220|EA||
XMN|厦門|Xiamen|中国|24.544|118.128|EA||
FOC|福州|Fuzhou|中国|25.935|119.663|EA||
KWL|桂林|Guilin|中国|25.218|110.039|EA||
KMG|昆明|Kunming|中国|25.102|102.929|EA||
HAK|海口|Haikou|中国|19.935|110.459|EA||
SYX|三亜|Sanya|中国|18.303|109.412|EA||
URC|ウルムチ|Urumqi|中国|43.907|87.474|EA||
LXA|ラサ|Lhasa|中国|29.298|90.912|EA||
HKG|香港|Hong Kong|香港|22.308|113.918|EA||
MFM|マカオ|Macau|マカオ|22.150|113.592|EA||
TPE|台北|Taipei|台湾|25.078|121.233|EA|TPE|桃園
TSA|台北|Taipei|台湾|25.069|121.552|EA|TPE|松山
KHH|高雄|Kaohsiung|台湾|22.577|120.350|EA||
RMQ|台中|Taichung|台湾|24.265|120.621|EA||
UBN|ウランバートル|Ulaanbaatar|モンゴル|47.646|106.819|EA||
BKK|バンコク|Bangkok|タイ|13.690|100.750|SEA|BKK|スワンナプーム
DMK|バンコク|Bangkok|タイ|13.913|100.607|SEA|BKK|ドンムアン
HKT|プーケット|Phuket|タイ|8.113|98.317|SEA||
CNX|チェンマイ|Chiang Mai|タイ|18.767|98.963|SEA||
SIN|シンガポール|Singapore|シンガポール|1.364|103.991|SEA||
KUL|クアラルンプール|Kuala Lumpur|マレーシア|2.746|101.710|SEA||
PEN|ペナン|Penang|マレーシア|5.297|100.277|SEA||
BKI|コタキナバル|Kota Kinabalu|マレーシア|5.937|116.051|SEA||
CGK|ジャカルタ|Jakarta|インドネシア|-6.126|106.656|SEA||
DPS|バリ島|Bali|インドネシア|-8.748|115.167|SEA||デンパサール
MNL|マニラ|Manila|フィリピン|14.509|121.020|SEA||
CEB|セブ|Cebu|フィリピン|10.307|123.979|SEA||
SGN|ホーチミン|Ho Chi Minh City|ベトナム|10.819|106.652|SEA||
HAN|ハノイ|Hanoi|ベトナム|21.221|105.807|SEA||
DAD|ダナン|Da Nang|ベトナム|16.044|108.199|SEA||
PNH|プノンペン|Phnom Penh|カンボジア|11.547|104.844|SEA||
RGN|ヤンゴン|Yangon|ミャンマー|16.907|96.133|SEA||
VTE|ビエンチャン|Vientiane|ラオス|17.988|102.563|SEA||
USM|サムイ島|Koh Samui|タイ|9.548|100.062|SEA||
KBV|クラビ|Krabi|タイ|8.099|98.986|SEA||
CEI|チェンライ|Chiang Rai|タイ|19.952|99.883|SEA||
LGK|ランカウイ|Langkawi|マレーシア|6.330|99.729|SEA||
KCH|クチン|Kuching|マレーシア|1.485|110.347|SEA||
JHB|ジョホールバル|Johor Bahru|マレーシア|1.641|103.670|SEA||
BWN|バンダルスリブガワン|Bandar Seri Begawan|ブルネイ|4.944|114.928|SEA||
SUB|スラバヤ|Surabaya|インドネシア|-7.380|112.787|SEA||
YIA|ジョグジャカルタ|Yogyakarta|インドネシア|-7.906|110.054|SEA|JOG|
LOP|ロンボク島|Lombok|インドネシア|-8.757|116.277|SEA||
UPG|マカッサル|Makassar|インドネシア|-5.062|119.554|SEA||
CRK|クラーク|Clark|フィリピン|15.186|120.560|SEA||
KLO|カリボ|Kalibo|フィリピン|11.679|122.376|SEA||ボラカイ島
PPS|プエルトプリンセサ|Puerto Princesa|フィリピン|9.742|118.759|SEA||パラワン島
DVO|ダバオ|Davao|フィリピン|7.126|125.646|SEA||
CXR|ニャチャン|Nha Trang|ベトナム|11.998|109.219|SEA||カムラン
PQC|フーコック島|Phu Quoc|ベトナム|10.170|103.993|SEA||
HPH|ハイフォン|Hai Phong|ベトナム|20.819|106.725|SEA||
SAI|シェムリアップ|Siem Reap|カンボジア|13.371|104.224|SEA|REP|アンコール遺跡
LPQ|ルアンパバーン|Luang Prabang|ラオス|19.898|102.161|SEA||
MDL|マンダレー|Mandalay|ミャンマー|21.702|95.978|SEA||
DIL|ディリ|Dili|東ティモール|-8.547|125.524|SEA||
DEL|デリー|Delhi|インド|28.556|77.100|SA||
BOM|ムンバイ|Mumbai|インド|19.089|72.868|SA||
BLR|ベンガルール|Bengaluru|インド|13.199|77.706|SA||
MAA|チェンナイ|Chennai|インド|12.990|80.169|SA||
CCU|コルカタ|Kolkata|インド|22.655|88.447|SA||
CMB|コロンボ|Colombo|スリランカ|7.181|79.884|SA||
MLE|マレ|Malé|モルディブ|4.192|73.529|SA||
KTM|カトマンズ|Kathmandu|ネパール|27.697|85.359|SA||
DAC|ダッカ|Dhaka|バングラデシュ|23.843|90.398|SA||
KHI|カラチ|Karachi|パキスタン|24.906|67.161|SA||
HYD|ハイデラバード|Hyderabad|インド|17.240|78.429|SA||
AMD|アーメダバード|Ahmedabad|インド|23.077|72.635|SA||
JAI|ジャイプール|Jaipur|インド|26.824|75.812|SA||
GOI|ゴア|Goa|インド|15.380|73.831|SA||
COK|コーチ|Kochi|インド|10.152|76.402|SA||
LHE|ラホール|Lahore|パキスタン|31.522|74.404|SA||
ISB|イスラマバード|Islamabad|パキスタン|33.549|72.826|SA||
PBH|パロ|Paro|ブータン|27.403|89.425|SA||
DXB|ドバイ|Dubai|UAE|25.253|55.364|ME||
AUH|アブダビ|Abu Dhabi|UAE|24.433|54.651|ME||
DOH|ドーハ|Doha|カタール|25.273|51.608|ME||
IST|イスタンブール|Istanbul|トルコ|41.275|28.752|ME|IST|新空港
SAW|イスタンブール|Istanbul|トルコ|40.898|29.309|ME|IST|サビハ・ギョクチェン
RUH|リヤド|Riyadh|サウジアラビア|24.958|46.699|ME||
JED|ジッダ|Jeddah|サウジアラビア|21.680|39.157|ME||
TLV|テルアビブ|Tel Aviv|イスラエル|32.011|34.887|ME||
AMM|アンマン|Amman|ヨルダン|31.722|35.993|ME||
MCT|マスカット|Muscat|オマーン|23.593|58.284|ME||
BAH|バーレーン|Bahrain|バーレーン|26.271|50.634|ME||
KWI|クウェート|Kuwait|クウェート|29.227|47.969|ME||
SHJ|シャルジャ|Sharjah|UAE|25.329|55.517|ME||
DMM|ダンマーム|Dammam|サウジアラビア|26.471|49.798|ME||
MED|メディナ|Medina|サウジアラビア|24.553|39.705|ME||
BEY|ベイルート|Beirut|レバノン|33.821|35.488|ME||
IKA|テヘラン|Tehran|イラン|35.416|51.152|ME||
ESB|アンカラ|Ankara|トルコ|40.128|32.995|ME||
AYT|アンタルヤ|Antalya|トルコ|36.899|30.801|ME||
ADB|イズミル|Izmir|トルコ|38.292|27.157|ME||
TBS|トビリシ|Tbilisi|ジョージア|41.669|44.955|ME||
EVN|エレバン|Yerevan|アルメニア|40.147|44.396|ME||
GYD|バクー|Baku|アゼルバイジャン|40.468|50.047|ME||
LHR|ロンドン|London|イギリス|51.470|-0.454|EU|LON|ヒースロー
LGW|ロンドン|London|イギリス|51.148|-0.190|EU|LON|ガトウィック
STN|ロンドン|London|イギリス|51.885|0.235|EU|LON|スタンステッド
MAN|マンチェスター|Manchester|イギリス|53.354|-2.275|EU||
EDI|エディンバラ|Edinburgh|イギリス|55.950|-3.373|EU||
DUB|ダブリン|Dublin|アイルランド|53.421|-6.270|EU||
CDG|パリ|Paris|フランス|49.010|2.548|EU|PAR|シャルル・ド・ゴール
ORY|パリ|Paris|フランス|48.723|2.379|EU|PAR|オルリー
NCE|ニース|Nice|フランス|43.658|7.216|EU||
FRA|フランクフルト|Frankfurt|ドイツ|50.038|8.562|EU||
MUC|ミュンヘン|Munich|ドイツ|48.354|11.786|EU||
BER|ベルリン|Berlin|ドイツ|52.366|13.503|EU||
AMS|アムステルダム|Amsterdam|オランダ|52.310|4.768|EU||
BRU|ブリュッセル|Brussels|ベルギー|50.901|4.484|EU||
ZRH|チューリッヒ|Zurich|スイス|47.458|8.555|EU||
GVA|ジュネーブ|Geneva|スイス|46.238|6.109|EU||
VIE|ウィーン|Vienna|オーストリア|48.110|16.570|EU||
PRG|プラハ|Prague|チェコ|50.101|14.260|EU||
BUD|ブダペスト|Budapest|ハンガリー|47.437|19.256|EU||
WAW|ワルシャワ|Warsaw|ポーランド|52.166|20.967|EU||
OTP|ブカレスト|Bucharest|ルーマニア|44.571|26.085|EU||
FCO|ローマ|Rome|イタリア|41.800|12.239|EU|ROM|フィウミチーノ
MXP|ミラノ|Milan|イタリア|45.630|8.723|EU|MIL|マルペンサ
LIN|ミラノ|Milan|イタリア|45.445|9.277|EU|MIL|リナーテ
VCE|ベネチア|Venice|イタリア|45.505|12.352|EU||
NAP|ナポリ|Naples|イタリア|40.886|14.291|EU||
MAD|マドリード|Madrid|スペイン|40.472|-3.561|EU||
BCN|バルセロナ|Barcelona|スペイン|41.297|2.078|EU||
PMI|マヨルカ島|Palma de Mallorca|スペイン|39.552|2.739|EU||
LIS|リスボン|Lisbon|ポルトガル|38.774|-9.134|EU||
OPO|ポルト|Porto|ポルトガル|41.248|-8.681|EU||
ATH|アテネ|Athens|ギリシャ|37.936|23.947|EU||
DBV|ドブロブニク|Dubrovnik|クロアチア|42.561|18.268|EU||
CPH|コペンハーゲン|Copenhagen|デンマーク|55.618|12.656|EU||
ARN|ストックホルム|Stockholm|スウェーデン|59.652|17.919|EU||
OSL|オスロ|Oslo|ノルウェー|60.194|11.100|EU||
HEL|ヘルシンキ|Helsinki|フィンランド|60.317|24.963|EU||
KEF|レイキャビク|Reykjavik|アイスランド|63.985|-22.606|EU||ケプラヴィーク
LTN|ロンドン|London|イギリス|51.875|-0.368|EU|LON|ルートン
LCY|ロンドン|London|イギリス|51.505|0.055|EU|LON|シティ
BHX|バーミンガム|Birmingham|イギリス|52.454|-1.748|EU||
BRS|ブリストル|Bristol|イギリス|51.383|-2.719|EU||
GLA|グラスゴー|Glasgow|イギリス|55.872|-4.433|EU||
LYS|リヨン|Lyon|フランス|45.726|5.081|EU||
MRS|マルセイユ|Marseille|フランス|43.439|5.221|EU||
TLS|トゥールーズ|Toulouse|フランス|43.629|1.364|EU||
BOD|ボルドー|Bordeaux|フランス|44.828|-0.715|EU||
LUX|ルクセンブルク|Luxembourg|ルクセンブルク|49.626|6.212|EU||
HAM|ハンブルク|Hamburg|ドイツ|53.630|9.988|EU||
DUS|デュッセルドルフ|Dusseldorf|ドイツ|51.289|6.767|EU||
CGN|ケルン|Cologne|ドイツ|50.866|7.143|EU||
STR|シュトゥットガルト|Stuttgart|ドイツ|48.690|9.222|EU||
NUE|ニュルンベルク|Nuremberg|ドイツ|49.499|11.078|EU||
BSL|バーゼル|Basel|スイス|47.590|7.529|EU||
SZG|ザルツブルク|Salzburg|オーストリア|47.793|13.004|EU||
CIA|ローマ|Rome|イタリア|41.799|12.595|EU|ROM|チャンピーノ
BGY|ミラノ|Milan|イタリア|45.674|9.704|EU|MIL|ベルガモ
FLR|フィレンツェ|Florence|イタリア|43.810|11.205|EU||
PSA|ピサ|Pisa|イタリア|43.684|10.393|EU||
BLQ|ボローニャ|Bologna|イタリア|44.535|11.289|EU||
CTA|カターニア|Catania|イタリア|37.467|15.066|EU||シチリア島
PMO|パレルモ|Palermo|イタリア|38.176|13.091|EU||シチリア島
MLA|マルタ|Malta|マルタ|35.857|14.478|EU||
AGP|マラガ|Malaga|スペイン|36.675|-4.499|EU||
SVQ|セビリア|Seville|スペイン|37.418|-5.893|EU||
VLC|バレンシア|Valencia|スペイン|39.489|-0.482|EU||
BIO|ビルバオ|Bilbao|スペイン|43.301|-2.911|EU||
IBZ|イビサ島|Ibiza|スペイン|38.873|1.373|EU||
TFS|テネリフェ島|Tenerife|スペイン|28.044|-16.573|EU|TCI|カナリア諸島
LPA|グランカナリア島|Gran Canaria|スペイン|27.932|-15.387|EU||カナリア諸島
FAO|ファーロ|Faro|ポルトガル|37.014|-7.966|EU||
FNC|マデイラ島|Madeira|ポルトガル|32.698|-16.775|EU||
SKG|テッサロニキ|Thessaloniki|ギリシャ|40.520|22.971|EU||
JTR|サントリーニ島|Santorini|ギリシャ|36.399|25.479|EU||
JMK|ミコノス島|Mykonos|ギリシャ|37.435|25.348|EU||
HER|イラクリオン|Heraklion|ギリシャ|35.339|25.180|EU||クレタ島
RHO|ロードス島|Rhodes|ギリシャ|36.405|28.086|EU||
CFU|コルフ島|Corfu|ギリシャ|39.602|19.912|EU||
LCA|ラルナカ|Larnaca|キプロス|34.875|33.625|EU||
SPU|スプリト|Split|クロアチア|43.539|16.298|EU||
ZAG|ザグレブ|Zagreb|クロアチア|45.743|16.069|EU||
LJU|リュブリャナ|Ljubljana|スロベニア|46.224|14.458|EU||
BEG|ベオグラード|Belgrade|セルビア|44.818|20.309|EU||
SJJ|サラエボ|Sarajevo|ボスニア・ヘルツェゴビナ|43.825|18.331|EU||
TIA|ティラナ|Tirana|アルバニア|41.415|19.721|EU||
SKP|スコピエ|Skopje|北マケドニア|41.962|21.621|EU||
SOF|ソフィア|Sofia|ブルガリア|42.695|23.406|EU||
KIV|キシナウ|Chisinau|モルドバ|46.928|28.931|EU||
KRK|クラクフ|Krakow|ポーランド|50.078|19.785|EU||
GDN|グダニスク|Gdansk|ポーランド|54.378|18.466|EU||
VNO|ビリニュス|Vilnius|リトアニア|54.634|25.286|EU||
RIX|リガ|Riga|ラトビア|56.924|23.971|EU||
TLL|タリン|Tallinn|エストニア|59.413|24.833|EU||
GOT|ヨーテボリ|Gothenburg|スウェーデン|57.663|12.280|EU||
BGO|ベルゲン|Bergen|ノルウェー|60.293|5.218|EU||
TOS|トロムソ|Tromso|ノルウェー|69.683|18.919|EU||
RVN|ロヴァニエミ|Rovaniemi|フィンランド|66.565|25.830|EU||
CAI|カイロ|Cairo|エジプト|30.122|31.406|AF||
CMN|カサブランカ|Casablanca|モロッコ|33.367|-7.590|AF||
RAK|マラケシュ|Marrakesh|モロッコ|31.607|-8.036|AF||
TUN|チュニス|Tunis|チュニジア|36.851|10.227|AF||
JNB|ヨハネスブルグ|Johannesburg|南アフリカ|-26.134|28.242|AF||
CPT|ケープタウン|Cape Town|南アフリカ|-33.965|18.602|AF||
NBO|ナイロビ|Nairobi|ケニア|-1.319|36.928|AF||
ADD|アディスアベバ|Addis Ababa|エチオピア|8.978|38.799|AF||
ZNZ|ザンジバル|Zanzibar|タンザニア|-6.222|39.225|AF||
LOS|ラゴス|Lagos|ナイジェリア|6.577|3.321|AF||
ACC|アクラ|Accra|ガーナ|5.605|-0.167|AF||
DSS|ダカール|Dakar|セネガル|14.670|-17.073|AF||
MRU|モーリシャス|Mauritius|モーリシャス|-20.430|57.683|AF||
SEZ|セーシェル|Seychelles|セーシェル|-4.674|55.522|AF||
SSH|シャルム・エル・シェイク|Sharm El Sheikh|エジプト|27.977|34.395|AF||
HRG|ハルガダ|Hurghada|エジプト|27.178|33.799|AF||
LXR|ルクソール|Luxor|エジプト|25.671|32.706|AF||
ALG|アルジェ|Algiers|アルジェリア|36.691|3.215|AF||
AGA|アガディール|Agadir|モロッコ|30.325|-9.413|AF||
SID|サル島|Sal|カーボベルデ|16.741|-22.949|AF||
ABJ|アビジャン|Abidjan|コートジボワール|5.261|-3.926|AF||
ABV|アブジャ|Abuja|ナイジェリア|9.007|7.263|AF||
MBA|モンバサ|Mombasa|ケニア|-4.035|39.594|AF||
EBB|エンテベ|Entebbe|ウガンダ|0.042|32.443|AF||カンパラ
KGL|キガリ|Kigali|ルワンダ|-1.969|30.139|AF||
JRO|キリマンジャロ|Kilimanjaro|タンザニア|-3.429|37.074|AF||
DAR|ダルエスサラーム|Dar es Salaam|タンザニア|-6.878|39.203|AF||
LUN|ルサカ|Lusaka|ザンビア|-15.331|28.453|AF||
HRE|ハラレ|Harare|ジンバブエ|-17.932|31.093|AF||
VFA|ビクトリアフォールズ|Victoria Falls|ジンバブエ|-18.096|25.839|AF||
WDH|ウィントフック|Windhoek|ナミビア|-22.480|17.471|AF||
DUR|ダーバン|Durban|南アフリカ|-29.614|31.120|AF||
TNR|アンタナナリボ|Antananarivo|マダガスカル|-18.797|47.479|AF||
RUN|レユニオン|Reunion|フランス領レユニオン|-20.887|55.510|AF||
JFK|ニューヨーク|New York|アメリカ|40.641|-73.778|NA|NYC|JFK
EWR|ニューヨーク|New York|アメリカ|40.690|-74.174|NA|NYC|ニューアーク
LGA|ニューヨーク|New York|アメリカ|40.777|-73.873|NA|NYC|ラガーディア
BOS|ボストン|Boston|アメリカ|42.366|-71.010|NA||
IAD|ワシントンD.C.|Washington|アメリカ|38.953|-77.456|NA|WAS|ダレス
DCA|ワシントンD.C.|Washington|アメリカ|38.852|-77.037|NA|WAS|レーガン
ORD|シカゴ|Chicago|アメリカ|41.974|-87.907|NA|CHI|オヘア
MDW|シカゴ|Chicago|アメリカ|41.786|-87.752|NA|CHI|ミッドウェー
ATL|アトランタ|Atlanta|アメリカ|33.640|-84.427|NA||
MIA|マイアミ|Miami|アメリカ|25.796|-80.287|NA||
MCO|オーランド|Orlando|アメリカ|28.431|-81.308|NA||
DFW|ダラス|Dallas|アメリカ|32.900|-97.040|NA||
IAH|ヒューストン|Houston|アメリカ|29.990|-95.337|NA|HOU|ジョージ・ブッシュ
HOU|ヒューストン|Houston|アメリカ|29.645|-95.279|NA|HOU|ホビー
DAL|ダラス|Dallas|アメリカ|32.847|-96.852|NA|DFW|ラブフィールド
DEN|デンバー|Denver|アメリカ|39.856|-104.674|NA||
MSP|ミネアポリス|Minneapolis|アメリカ|44.885|-93.222|NA||
DTW|デトロイト|Detroit|アメリカ|42.212|-83.353|NA||
PHX|フェニックス|Phoenix|アメリカ|33.437|-112.008|NA||
LAS|ラスベガス|Las Vegas|アメリカ|36.084|-115.154|NA||
LAX|ロサンゼルス|Los Angeles|アメリカ|33.942|-118.408|NA||
SAN|サンディエゴ|San Diego|アメリカ|32.734|-117.190|NA||
SFO|サンフランシスコ|San Francisco|アメリカ|37.621|-122.379|NA||
SEA|シアトル|Seattle|アメリカ|47.450|-122.309|NA||
PDX|ポートランド|Portland|アメリカ|45.589|-122.598|NA||
ANC|アンカレッジ|Anchorage|アメリカ|61.174|-149.996|NA||
FAI|フェアバンクス|Fairbanks|アメリカ|64.815|-147.856|NA||
BWI|ボルチモア|Baltimore|アメリカ|39.177|-76.668|NA||
PHL|フィラデルフィア|Philadelphia|アメリカ|39.874|-75.243|NA||
PIT|ピッツバーグ|Pittsburgh|アメリカ|40.492|-80.233|NA||
CLE|クリーブランド|Cleveland|アメリカ|41.412|-81.850|NA||
CLT|シャーロット|Charlotte|アメリカ|35.214|-80.943|NA||
RDU|ローリー|Raleigh|アメリカ|35.878|-78.787|NA||
BNA|ナッシュビル|Nashville|アメリカ|36.124|-86.678|NA||
FLL|フォートローダーデール|Fort Lauderdale|アメリカ|26.072|-80.153|NA||
TPA|タンパ|Tampa|アメリカ|27.976|-82.533|NA||
MSY|ニューオーリンズ|New Orleans|アメリカ|29.993|-90.258|NA||
STL|セントルイス|St. Louis|アメリカ|38.749|-90.370|NA||
MCI|カンザスシティ|Kansas City|アメリカ|39.298|-94.714|NA||
AUS|オースティン|Austin|アメリカ|30.197|-97.666|NA||
SAT|サンアントニオ|San Antonio|アメリカ|29.534|-98.470|NA||
SLC|ソルトレイクシティ|Salt Lake City|アメリカ|40.790|-111.979|NA||
SJC|サンノゼ|San Jose|アメリカ|37.363|-121.929|NA||シリコンバレー
SMF|サクラメント|Sacramento|アメリカ|38.695|-121.591|NA||
YVR|バンクーバー|Vancouver|カナダ|49.195|-123.180|NA||
YYJ|ビクトリア|Victoria|カナダ|48.647|-123.426|NA||
YYC|カルガリー|Calgary|カナダ|51.131|-114.010|NA||
YEG|エドモントン|Edmonton|カナダ|53.310|-113.580|NA|YEA|
YWG|ウィニペグ|Winnipeg|カナダ|49.910|-97.240|NA||
YYZ|トロント|Toronto|カナダ|43.678|-79.625|NA|YTO|ピアソン
YTZ|トロント|Toronto|カナダ|43.628|-79.396|NA|YTO|ビリー・ビショップ
YOW|オタワ|Ottawa|カナダ|45.323|-75.669|NA||
YUL|モントリオール|Montreal|カナダ|45.470|-73.741|NA||
YQB|ケベックシティ|Quebec City|カナダ|46.791|-71.393|NA||
YHZ|ハリファックス|Halifax|カナダ|44.881|-63.509|NA||
MEX|メキシコシティ|Mexico City|メキシコ|19.436|-99.072|LA||
CUN|カンクン|Cancun|メキシコ|21.037|-86.877|LA||
GDL|グアダラハラ|Guadalajara|メキシコ|20.522|-103.311|LA||
MTY|モンテレイ|Monterrey|メキシコ|25.778|-100.107|LA||
SJD|ロスカボス|Los Cabos|メキシコ|23.152|-109.721|LA||
PVR|プエルトバジャルタ|Puerto Vallarta|メキシコ|20.680|-105.254|LA||
HAV|ハバナ|Havana|キューバ|22.989|-82.409|LA||
NAS|ナッソー|Nassau|バハマ|25.039|-77.466|LA||
MBJ|モンテゴベイ|Montego Bay|ジャマイカ|18.504|-77.913|LA||
PUJ|プンタカナ|Punta Cana|ドミニカ共和国|18.567|-68.363|LA||
SDQ|サントドミンゴ|Santo Domingo|ドミニカ共和国|18.430|-69.669|LA||
SJU|サンフアン|San Juan|プエルトリコ|18.439|-66.002|LA||
AUA|アルバ|Aruba|アルバ|12.501|-70.015|LA||
CUR|キュラソー|Curacao|キュラソー|12.189|-68.960|LA||
BGI|バルバドス|Barbados|バルバドス|13.075|-59.492|LA||
GUA|グアテマラシティ|Guatemala City|グアテマラ|14.583|-90.527|LA||
SAL|サンサルバドル|San Salvador|エルサルバドル|13.441|-89.056|LA||
SJO|サンホセ|San Jose|コスタリカ|9.994|-84.209|LA||
LIR|リベリア|Liberia|コスタリカ|10.593|-85.544|LA||
PTY|パナマシティ|Panama City|パナマ|9.071|-79.383|LA||
CCS|カラカス|Caracas|ベネズエラ|10.603|-66.991|LA||
BOG|ボゴタ|Bogota|コロンビア|4.702|-74.147|LA||
MDE|メデジン|Medellin|コロンビア|6.165|-75.423|LA||
CTG|カルタヘナ|Cartagena|コロンビア|10.442|-75.513|LA||
UIO|キト|Quito|エクアドル|-0.129|-78.358|LA||
GYE|グアヤキル|Guayaquil|エクアドル|-2.158|-79.884|LA||
GPS|ガラパゴス諸島|Galapagos|エクアドル|-0.454|-90.266|LA||バルトラ島
LIM|リマ|Lima|ペルー|-12.022|-77.114|LA||
CUZ|クスコ|Cusco|ペルー|-13.536|-71.939|LA||マチュピチュ
LPB|ラパス|La Paz|ボリビア|-16.513|-68.192|LA||
VVI|サンタクルス|Santa Cruz|ボリビア|-17.645|-63.135|LA||
SCL|サンティアゴ|Santiago|チリ|-33.393|-70.786|LA||
PUQ|プンタアレナス|Punta Arenas|チリ|-53.003|-70.855|LA||パタゴニア
IPC|イースター島|Easter Island|チリ|-27.165|-109.422|LA||
ASU|アスンシオン|Asuncion|パラグアイ|-25.240|-57.519|LA||
MVD|モンテビデオ|Montevideo|ウルグアイ|-34.838|-56.031|LA||
EZE|ブエノスアイレス|Buenos Aires|アルゼンチン|-34.822|-58.536|LA|BUE|エセイサ
AEP|ブエノスアイレス|Buenos Aires|アルゼンチン|-34.559|-58.416|LA|BUE|ホルヘ・ニューベリー
COR|コルドバ|Cordoba|アルゼンチン|-31.324|-64.208|LA||
IGR|プエルトイグアス|Puerto Iguazu|アルゼンチン|-25.737|-54.473|LA||イグアスの滝
FTE|エル・カラファテ|El Calafate|アルゼンチン|-50.280|-72.053|LA||パタゴニア
USH|ウシュアイア|Ushuaia|アルゼンチン|-54.843|-68.296|LA||
GRU|サンパウロ|Sao Paulo|ブラジル|-23.435|-46.473|LA|SAO|グアルーリョス
CGH|サンパウロ|Sao Paulo|ブラジル|-23.627|-46.656|LA|SAO|コンゴーニャス
VCP|サンパウロ|Sao Paulo|ブラジル|-23.007|-47.134|LA|SAO|カンピーナス
GIG|リオデジャネイロ|Rio de Janeiro|ブラジル|-22.810|-43.251|LA|RIO|ガレオン
SDU|リオデジャネイロ|Rio de Janeiro|ブラジル|-22.910|-43.163|LA|RIO|サントス・ドゥモン
BSB|ブラジリア|Brasilia|ブラジル|-15.870|-47.921|LA||
CNF|ベロオリゾンテ|Belo Horizonte|ブラジル|-19.624|-43.972|LA||
SSA|サルバドール|Salvador|ブラジル|-12.909|-38.322|LA||
REC|レシフェ|Recife|ブラジル|-8.126|-34.923|LA||
FOR|フォルタレザ|Fortaleza|ブラジル|-3.776|-38.532|LA||
MAO|マナウス|Manaus|ブラジル|-3.039|-60.050|LA||アマゾン
FLN|フロリアノポリス|Florianopolis|ブラジル|-27.670|-48.552|LA||
POA|ポルトアレグレ|Porto Alegre|ブラジル|-29.994|-51.171|LA||
IGU|フォス・ド・イグアス|Foz do Iguacu|ブラジル|-25.600|-54.485|LA||イグアスの滝
HNL|ホノルル|Honolulu|アメリカ(ハワイ)|21.319|-157.922|OC||
OGG|マウイ島|Maui|アメリカ(ハワイ)|20.899|-156.430|OC||カフルイ
KOA|コナ|Kona|アメリカ(ハワイ)|19.739|-156.046|OC||ハワイ島
ITO|ヒロ|Hilo|アメリカ(ハワイ)|19.721|-155.048|OC||ハワイ島
LIH|カウアイ島|Kauai|アメリカ(ハワイ)|21.976|-159.339|OC||リフエ
ROR|パラオ|Palau|パラオ|7.367|134.544|OC||コロール
MAJ|マジュロ|Majuro|マーシャル諸島|7.065|171.272|OC||
POM|ポートモレスビー|Port Moresby|パプアニューギニア|-9.443|147.220|OC||
VLI|ポートビラ|Port Vila|バヌアツ|-17.699|168.320|OC||
APW|アピア|Apia|サモア|-13.830|-172.008|OC||
TBU|ヌクアロファ|Nuku'alofa|トンガ|-21.241|-175.150|OC||
RAR|ラロトンガ|Rarotonga|クック諸島|-21.203|-159.806|OC||
BOB|ボラボラ島|Bora Bora|フランス領ポリネシア|-16.444|-151.751|OC||
GUM|グアム|Guam|グアム|13.484|144.796|OC||
SPN|サイパン|Saipan|北マリアナ諸島|15.119|145.729|OC||
SYD|シドニー|Sydney|オーストラリア|-33.946|151.177|OC||
MEL|メルボルン|Melbourne|オーストラリア|-37.669|144.841|OC||
BNE|ブリスベン|Brisbane|オーストラリア|-27.384|153.117|OC||
OOL|ゴールドコースト|Gold Coast|オーストラリア|-28.164|153.505|OC||
CNS|ケアンズ|Cairns|オーストラリア|-16.886|145.755|OC||
PER|パース|Perth|オーストラリア|-31.940|115.967|OC||
ADL|アデレード|Adelaide|オーストラリア|-34.945|138.531|OC||
CBR|キャンベラ|Canberra|オーストラリア|-35.307|149.195|OC||
HBA|ホバート|Hobart|オーストラリア|-42.836|147.510|OC||タスマニア
DRW|ダーウィン|Darwin|オーストラリア|-12.415|130.877|OC||
AYQ|エアーズロック|Ayers Rock|オーストラリア|-25.186|130.976|OC||ウルル
AKL|オークランド|Auckland|ニュージーランド|-37.008|174.792|OC||
WLG|ウェリントン|Wellington|ニュージーランド|-41.327|174.805|OC||
CHC|クライストチャーチ|Christchurch|ニュージーランド|-43.489|172.532|OC||
ZQN|クイーンズタウン|Queenstown|ニュージーランド|-45.021|168.739|OC||
NAN|ナンディ|Nadi|フィジー|-17.755|177.443|OC||
NOU|ヌメア|Noumea|ニューカレドニア|-22.015|166.213|OC||
PPT|タヒチ|Tahiti|フランス領ポリネシア|-17.554|-149.607|OC||パペーテ
`;
