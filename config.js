// 通信設定（Metered の TURN サーバー）。ここに書いた値は公開ページから誰でも読めます。
// 公開したくない場合は空のままにして、タイトル画面の「通信の設定」に入力してください
// （そのブラウザにだけ保存され、「URLをコピー」の招待URLで友だちにも渡せます）。
// どちらか一方を設定。両方空なら STUN のみ（同じネットワーク内などではつながります）。
window.OKUMAN_CONFIG = {
  // A) アプリ名＋APIキー（REST で一時的な資格情報を取得）
  meteredApp: '',   // 例: 'myapp'  → https://myapp.metered.live
  meteredKey: '',   // TURN Credential の API キー
  // B) Metered ダッシュボードの固定資格情報（Username / Credential。global.relay.metered.ca を使う）
  turnUser: '',
  turnPass: '',
};
