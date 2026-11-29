# まちかど億万長者

友だちと最大4人で遊べる、お店と株のオンラインすごろく。ブラウザだけで動きます。

**遊ぶ:** https://uruurus15.github.io/machikado-okuman/

- 「部屋をつくる」→ 表示された部屋コード（またはURL）を友だちに送る → 友だちは「部屋に入る」
- 空いた席はCPUが入ります。ひとりでCPUと遊ぶこともできます
- 通信はP2P（WebRTC / PeerJS）。つながりにくい場合は TURN サーバー（Metered）を `config.js` か画面の「通信の設定」で設定してください

## ルールの概要

サイコロで進み、お店を買って買い物料を集め、株と増資で資産を増やします。
4つのチェックポイント（太陽・月・星・花）を回って銀行に着くとサラリー。
目標金額に達して銀行に着いた人の勝ち。だれかの総資産がマイナスになったらその時点で終了して順位を決めます。
詳しくはゲーム内の「あそびかた」と [RULES.md](RULES.md)。

## 開発

ビルド不要の素の JavaScript（ES Modules）。

```
python -m http.server 8765      # http://localhost:8765
node tests/test.js 40           # ルール検査 + CPU自動対戦
node tools/tune.mjs n=40        # 試合の長さの統計
```

- `src/engine.js` ゲームのルール（DOM非依存、ホストだけが実行）
- `src/data.js` マップ・建物・カード・数値 / `src/events.js` イベント100種
- `src/bot.js` CPU / `src/app.js` 画面と通信 / `src/view.js` ボード描画 / `src/panels.js` 操作パネル
- イラストはローカルの画像生成（Qwen-Image）で作成（`tools/gen_art.py` → `tools/process_art.py`）

株価の式・配当・増資上限などの仕組みは「いただきストリート」を参考にしています。マップ・店名・イベント・キャラクター・イラストはオリジナルです。
