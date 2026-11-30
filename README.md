# Sorazu — 地図で探す航空券

世界地図の上で出発地・目的地を選び、路線ごとの最安値を地図上の価格ラベルで比べられるサイトです。
最安値の候補から、そのまま Google フライト / スカイスキャナー / KAYAK / Trip.com / momondo / Aviasales / 航空会社の公式サイトの検索結果へ移動できます。

## できること

| 機能 | 内容 |
| --- | --- |
| 地図から選択 | 空港をクリックで追加・解除。空港のない場所をクリックすると半径 100〜2000 km の空港をまとめて追加 |
| 柔軟な目的地 | 複数選択、地域ごと（ヨーロッパ全域など）、「どこでも」、未選択（＝全世界の最安値） |
| 日程 | 日付指定（前後 0〜3 日）／月で探す／日付未定。月・未定のときは滞在日数で絞り込み |
| 最安値マップ | 目的地ごとの最安値を地図に表示（緑＝安い、橙＝中くらい、赤＝高い）。クリックで便の詳細と予約リンク |
| 絞り込み | アライアンス（スター／ワンワールド／スカイチーム／LCC／その他）、航空会社、直行便のみ、最大飛行時間 |

## 動かし方

Cloudflare Workers で動きます（静的ファイル + 料金 API の中継 + D1 データベース + 1 分ごとの自動収集）。Node.js 20 以上が必要です。

```powershell
npm install
npx wrangler d1 migrations apply sorazu --local   # 初回のみ（手元のデータベースを作る）
npm run dev                                       # → http://localhost:8787
npm test                                          # テスト
```

### 実際の料金データを使う

1. [Travelpayouts](https://www.travelpayouts.com/) に無料登録し、API トークンを取得
2. `.env` に `TRAVELPAYOUTS_TOKEN=トークン` と書く（`npm run dev` はこれを読む）

トークンが無いときは**デモ価格**（距離から作った架空の値、`src/demo.js`）で動きます。画面上部に「デモ価格」と表示されます。

> 料金は Aviasales のユーザーが過去 48 時間ほどに検索した結果のキャッシュです。ふだんあまり検索されない路線や日付は出てこないことがあります。最新の料金と空席は予約サイトで確認してください。

## 公開（Cloudflare Workers）

```powershell
npx wrangler login                                 # 初回のみ（ブラウザで認証）
npx wrangler secret bulk .env                      # トークンを登録（省略するとデモ価格）
npx wrangler d1 migrations apply sorazu --remote   # 新しいマイグレーションがあるとき
npm run deploy                                     # → https://sorazu.<アカウント>.workers.dev
```

- 料金 API の結果は 15 分キャッシュし、1 IP あたり 60 回/分の回数制限があります（`wrangler.jsonc`）
- 公開するのは `index.html`・`css/`・`js/`・`favicon.svg` だけです（`.assetsignore` で指定）
- Travelpayouts の利用規約（アフィリエイトの表示など）も確認してください

### 料金データの自動収集とお得・エラー運賃

Aviasales のデータは「直近 48 時間に誰かが検索した路線」しか返らないため、取得した運賃を Cloudflare D1 に貯めています（`src/store.js`）。

- **自動収集**（`src/collect.js`）: 1 分ごとの Cron で、検索された路線 → 検索された出発都市 → ワンワールドの拠点 → 古い順に「行き先別の最安値」を取得します。1 回の取得数は、料金 API の空き（利用者の検索の分は残す）・D1 の 1 日の書き込み枠・時間のうち一番厳しいものに合わせて毎回自動で決まります。データが出ない空港は再挑戦の間隔を 6 時間→12 時間→…→最大 30 日と空けます
- **検索時**: API に今は無い路線も、過去に観測した最安値を「◯日前の観測」として表示します（片道のみ）
- **お得・エラー運賃**: 路線ごとの観測価格の中央値を「普段の価格」とし、7 割以下を「お得」、45% 以下を「エラー運賃?」として表示・ピックアップします（観測 3 回以上の路線のみ）

初回のみ、データベースのテーブルを作成します。

```powershell
npx wrangler d1 migrations apply sorazu --remote
```

### このPCでの自動収集（tools/pc-collector.mjs）

ふだんの自動収集はこのPCで動かします。収集予定表を PC の**メモリ上**のデータベースに置き、料金 API から取った運賃だけをサイトの `/api/ingest` に送るので、予定表の更新が D1 の書き込み枠を使わず、そのぶん多く集められます。何をいくつ取るかはサイトと同じ `src/collect.js` で決めます。**PC のディスクには何も書きません**。

- `.env` に `TRAVELPAYOUTS_TOKEN` と `INGEST_TOKEN`（サイトとの合言葉。Worker の秘密情報にも同じ値を登録）が必要です
- `npm run collector` で起動（1 分ごと、毎分 30 秒に実行）。`--once` で 1 回だけ
- ログオン時に自動で起動するには `powershell -ExecutionPolicy Bypass -File tools\install-pc-collector.ps1`（外すときは `-Uninstall`）。状態は `/api/health` で確認します
- 起動のたびに、サイトから予定表と最新の実行記録（今日使った書き込み枠など）を受け取ります。その後は、利用者の検索で優先度が変わった都市・路線を毎回受け取ります（`/api/ingest/signals`）
- 送れなかった運賃はメモリにためておき、次の回に送り直します
- **PC が止まると**、PC からの記録が 3 分途切れた時点でサイト側の Cron が代わりに集めます。PC が戻れば自動で PC に戻ります。起動し直すと予定表はサイトに残っている時点に戻るので、一部を取り直しますが、変化の無い運賃は D1 に書かないので料金 API の回数を少し使うだけです

### 動作状況の確認

- `https://sorazu.sorazu.workers.dev/api/health` で自動収集の状態（最後の実行、直近 1 時間の実行回数・エラー、取得の進み具合）を確認できます。異常があれば HTTP 503 と理由を返します
- GitHub Actions（`.github/workflows/health.yml`）が 1 時間ごとにこれを確認し、異常ならワークフローが失敗して GitHub からメールが届きます
- 自動収集の各回が取得数をどう決めたかは `lastRun.result.budget`（`why` が理由）で確認できます
- Cloudflare の無料プランは 1 回の処理の CPU 時間が約 10ms で、超えると処理が止められて記録が残りません。その場合は次の回で取得数が自動で半分になります

空港データを更新したら `node tools/build-queue.mjs > migrations/0003_queue.sql` のように新しい番号で予定表を作り直して適用します。

## ファイル構成

```
index.html            画面
css/style.css         見た目
js/app.js             画面の動き（地図・検索条件・結果の一覧・日付の選択・URL）
js/lib/               画面に依存しない処理（テスト対象）
  util.js             日付・書式・距離・大圏航路
  data.js             空港・航空会社データの読み込みと検索
  links.js            予約サイトの検索 URL
  deals.js            お得・エラー運賃の判定
js/airports.js        主要空港データ（約 450 空港、日本語名付き。行を追加すれば増やせます）
js/airports-extra.js  定期便のあるその他の空港（約 3,500。tools/build-airports.mjs で OurAirports から自動生成）
js/airlines.js        航空会社名・アライアンス・公式サイトの対応表
src/worker.js         サーバー（API の中継・キャッシュ・回数制限）
src/store.js          運賃の保存と読み出し・普段の価格（D1）
src/collect.js        自動収集と、1 回の取得数の決め方
src/health.js         自動収集の記録と状態確認（/api/health）
src/demo.js           デモ価格
src/api.js            料金 API の呼び出し（サイトと PC の自動収集で共通）
src/ingest.js         PC の自動収集からの受け取り（/api/ingest）
tools/pc-collector.mjs  PC の自動収集
tools/sqlite-d1.mjs   PC の SQLite を D1 と同じ書き方で使うための包み
test/                 テスト（npm test）
migrations/           D1 のテーブル定義と収集予定表
wrangler.jsonc        Cloudflare Workers の設定
```
