# Sorazu — 地図で探す航空券

世界地図の上で出発地・目的地を選び、路線ごとの最安値を地図上の価格ラベルで比べられるサイトです。
最安値の候補から、そのままGoogle フライト / スカイスキャナー / KAYAK / Aviasales の検索結果へ移動できます。

## できること

| 機能 | 内容 |
| --- | --- |
| 地図から選択 | 空港をクリックで追加・解除。空港のない場所をクリックすると半径 100〜2000 km の空港をまとめて追加 |
| 柔軟な目的地 | 複数選択、地域ごと（ヨーロッパ全域など）、「どこでも」、未選択（＝全世界の最安値） |
| 日程 | 日付指定（前後 0〜3 日）／月で探す／日付未定。月・未定のときは滞在日数で絞り込み |
| 最安値マップ | 目的地ごとの最安値を地図に表示（緑＝安い、橙＝中くらい、赤＝高い）。クリックで便の詳細と予約リンク |
| 絞り込み | アライアンス（スター／ワンワールド／スカイチーム／LCC／その他）、航空会社、直行便のみ、最大飛行時間 |

## 起動

Python 3.10 以上が必要です。追加のライブラリは要りません。

```powershell
python server.py
# → http://localhost:8000
```

### 実際の料金データを使う

1. [Travelpayouts](https://www.travelpayouts.com/) に無料登録し、API トークンを取得
2. `.env.example` を `.env` にコピーし、`TRAVELPAYOUTS_TOKEN=` にトークンを書く
3. サーバーを再起動

トークンが無いときは**デモ価格**（距離から作った架空の値）で動きます。画面上部に「デモ価格」と表示されます。

> 料金は Aviasales のユーザーが過去 48 時間ほどに検索した結果のキャッシュです。ふだんあまり検索されない路線や日付は出てこないことがあります。最新の料金と空席は予約サイトで確認してください。

## 24 時間運用（Windows PC）

### 自動起動
`start-server.bat` は、サーバーが止まると 5 秒後に自動で再起動し、ログを `server.log` に書きます。

タスク スケジューラに登録する例（PowerShell を管理者で実行）:

```powershell
$action  = New-ScheduledTaskAction -Execute "$PWD\start-server.bat" -WorkingDirectory "$PWD"
$trigger = New-ScheduledTaskTrigger -AtStartup
$set     = New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit 0
Register-ScheduledTask -TaskName "Sorazu" -Action $action -Trigger $trigger -Settings $set -User "$env:USERNAME" -RunLevel Limited
```

あわせて、Windows の電源設定で「スリープしない」にしておいてください。

### 環境変数

| 変数 | 既定値 | 説明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | `0.0.0.0` にすると LAN 内の他の端末からも開ける（ファイアウォールでポートの許可が必要） |
| `PORT` | `8000` | 待ち受けポート |
| `RATE_LIMIT` | `60` | 1 つの IP から 1 分間に受け付ける料金検索の回数 |
| `BEHIND_CLOUDFLARE` | なし | Cloudflare Tunnel 経由のときに `1` にすると、回数制限に実際の接続元 IP を使う |

### インターネットに公開する場合
ルーターのポート開放より、**Cloudflare Tunnel**（`cloudflared`）の利用をおすすめします。自宅の IP を公開せずに HTTPS で公開できます。

```powershell
cloudflared tunnel --url http://localhost:8000   # 試しに一時的な URL で公開
```

Travelpayouts の利用規約（アフィリエイトの表示など）も確認してください。

## Cloudflare Workers で公開する

PC を常時起動しなくても、Cloudflare Workers（無料枠あり）で公開できます。`server.py` と同じ処理を `src/worker.js` に移植してあります。

```powershell
npm install
npx wrangler login                          # 初回のみ（ブラウザで認証）
npx wrangler secret put TRAVELPAYOUTS_TOKEN # 実データを使う場合（省略するとデモ価格）
npm run deploy                              # → https://sorazu.<アカウント>.workers.dev
```

- ローカル確認: `npm run dev`（http://localhost:8787）。トークンは `.dev.vars` に `TRAVELPAYOUTS_TOKEN=...` と書く
- 料金 API の結果は 15 分キャッシュし、1 IP あたり 60 回/分の回数制限があります（`wrangler.jsonc`）
- 公開するのは `index.html`・`css/`・`js/` だけです（`.assetsignore` で指定）

### 料金データの自動収集とお得・エラー運賃

Aviasales のデータは「直近 48 時間に誰かが検索した路線」しか返らないため、取得した運賃を Cloudflare D1 に貯めています（`src/store.js`）。

- **自動収集**: 1 分ごとの Cron で、まだデータが無い・古い出発都市から順に「行き先別の最安値」を取得します。API の残り回数（1 分 600 回）が `COLLECT_RESERVE` を切ると止めて、利用者の検索に枠を残します。データが出ない空港は再挑戦の間隔を 6 時間→12 時間→…→最大 30 日と空けます
- **検索時**: API に今は無い路線も、過去に観測した最安値を「◯日前の観測」として表示します（片道のみ）
- **お得・エラー運賃**: 路線ごとの観測価格の中央値を「普段の価格」とし、7 割以下を「お得」、45% 以下を「エラー運賃?」として表示・ピックアップします（観測 3 回以上の路線のみ）

初回のみ、データベースのテーブルを作成します。

```powershell
npx wrangler d1 migrations apply sorazu --remote
```

### 動作状況の確認

- `https://sorazu.sorazu.workers.dev/api/health` で自動収集の状態（最後の実行、直近 1 時間の実行回数・エラー、取得の進み具合）を確認できます。異常があれば HTTP 503 と理由を返します
- GitHub Actions（`.github/workflows/health.yml`）が 1 時間ごとにこれを確認し、異常ならワークフローが失敗して GitHub からメールが届きます
- Cloudflare の無料プランは 1 回の処理の CPU 時間が約 10ms で、超えると処理が止められて記録が残りません。「◯分間動いていません」と出る場合は `COLLECT_PER_RUN` を減らすか、有料プランにしてください

空港データを更新したら `node tools/build-queue.mjs > migrations/0003_queue.sql` のように新しい番号で予定表を作り直して適用します。

## ファイル構成

```
index.html        画面
css/style.css     見た目
js/app.js         地図・検索・絞り込みのロジック
js/airports.js    主要空港データ（約 450 空港、日本語名付き。行を追加すれば増やせます）
js/airports-extra.js  定期便のあるその他の空港（約 3,500。tools/build-airports.mjs で OurAirports から自動生成）
js/airlines.js    航空会社名とアライアンスの対応表
server.py         静的配信 + 料金 API の中継（キャッシュ 15 分）
start-server.bat  常時稼働用の起動スクリプト
src/worker.js     Cloudflare Workers 版サーバー
src/store.js      料金データの蓄積・自動収集・普段の価格（D1）
migrations/       D1 のテーブル定義と収集予定表
wrangler.jsonc    Cloudflare Workers の設定
```
