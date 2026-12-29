# 世界予想地図

世界地図、時代の階層、年表を連動させて、世界の今後を予想するページです。

## 開き方
- 手元で試す: このフォルダで `python3 -m http.server` を実行し、`http://localhost:8000/` を開く（`index.html` を直接開くとデータを読み込めません）。
- AIへの直接の依頼は、claude.ai のアーティファクトとして開いたときだけ使えます。それ以外では「ほかのAIで予想する」から、依頼文と答えをコピーして使います。
- 保存先は、claude.ai ではアカウントの非公開領域、それ以外ではそのブラウザです。

## 出来事を足す
`data/events.json` に1件加えるだけで、地図、年表、一覧に出ます。

| 項目 | 内容 |
|---|---|
| `id` / `title` / `desc` | 重複しないid、題名、説明 |
| `type` | `fact`（事実）か `forecast`（予想） |
| `field` | `econ` / `geo` / `tech` / `other` |
| `start` / `end` | 開始年、終了年（予想では起きそうな期間の幅） |
| `region` / `lat` / `lng` | 国・地域、緯度、経度 |
| `eraId` | `data/eras.json` の「中くらい」の時代id |
| `prob` | 予想のみ。`{"opt":楽観,"base":基本,"pes":悲観}` を0より大きく1より小さい数で |
| `scenario` | `all`、または `opt` / `base` / `pes` だけに出す |
| `basis` | 予想の根拠（必須） |
| `sources` | 出典の題名とURL（事実では必須） |
| `affects` | 影響を与える出来事のid |

足したら検査します: `node --test test/*.test.mjs`

## ファイル
- `data/` 出来事、時代、例のシナリオ、地図の下絵
- `js/model.js` 計算とAIの答えの検査（画面に依存しない）、`js/geo.js` 地図の座標
- `js/map.js` / `js/timeline.js` / `js/panels.js` 表示、`js/app.js` 連動と操作
- `js/ai.js` AIへの依頼、`js/store.js` 保存
- `tools/build-map.mjs` 地図の下絵を作り直す道具（Natural Earth、world-atlas 2.0.2）
