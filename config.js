// 通信設定。Metered (https://www.metered.ca/) の TURN サーバー資格情報を取得するためのアプリ名と APIキー。
// ここに書いた値は公開ページから誰でも読めます。Metered のダッシュボードで
// 「許可するドメイン」と「月間の使用量上限」を設定しておくのがおすすめです。
// 空のままでも STUN のみで動きます（同じネットワークや多くの家庭回線ではつながります）。
window.OKUMAN_CONFIG = {
  meteredApp: '',   // 例: 'myapp'  → https://myapp.metered.live
  meteredKey: '',   // TURN Credential の API キー
};
