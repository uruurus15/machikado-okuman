// P2P通信（PeerJS + Metered TURN）。ホストが正、ゲストは操作を送るだけ。
const PREFIX = 'machiokuman-v1-';
const LS_NET = 'okuman.net';

export function netConfig() {
  const c = { ...(window.OKUMAN_CONFIG || {}) };
  try { const o = JSON.parse(localStorage.getItem(LS_NET) || '{}'); if (o.meteredApp || o.turnUser) Object.assign(c, o); } catch {}
  return c;
}
export function saveNetConfig(o) { try { localStorage.setItem(LS_NET, JSON.stringify(o)); } catch {} }

const STUN = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.relay.metered.ca:80' }];
// Metered の TURN サーバー一覧を得る。
//  1) アプリ名＋APIキー → REST で一時的な資格情報を取得
//  2) config.js の turnUser / turnPass（Metered ダッシュボードの固定資格情報）→ global.relay.metered.ca を使う
async function turnList(c = netConfig()) {
  if (c.meteredApp && c.meteredKey) {
    try {
      const r = await fetch(`https://${c.meteredApp}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(c.meteredKey)}`);
      if (!r.ok) return { err: 'HTTP ' + r.status };
      const list = await r.json();
      if (!Array.isArray(list) || !list.length) return { err: '空の応答' };
      return { list, via: 'api' };
    } catch { return { err: 'アプリ名が違うか、通信できません' }; }
  }
  if (c.turnUser && c.turnPass) {
    const host = c.turnHost || 'global.relay.metered.ca';
    const u = { username: c.turnUser, credential: c.turnPass };
    return { list: [
      { urls: `turn:${host}:80`, ...u }, { urls: `turn:${host}:80?transport=tcp`, ...u },
      { urls: `turn:${host}:443`, ...u }, { urls: `turns:${host}:443?transport=tcp`, ...u },
    ], via: 'static' };
  }
  return { err: '未設定' };
}
async function iceServers() {
  const t = await turnList();
  if (!t.list) { if (t.err !== '未設定') console.warn('TURN取得失敗', t.err); return STUN; }
  return [...t.list, ...STUN];
}
// デバッグ: localStorage 'okuman.relay' = '1' で TURN 経由だけに限定（TURNの動作確認用）
function peerConfig(ice) {
  const c = { iceServers: ice };
  try { if (localStorage.getItem('okuman.relay') === '1') c.iceTransportPolicy = 'relay'; } catch {}
  return c;
}
// TURN の設定が使えるか（資格情報が得られるか）
export async function testTurn() {
  const t = await turnList();
  return t.list ? { ok: true, n: t.list.length, via: t.via } : { ok: false, err: t.err };
}
// TURN 経由だけで通信路の候補（relay候補）が作れるかを実際に試す
export async function probeTurn() {
  const t = await turnList();
  if (!t.list) return { ok: false, err: t.err };
  const pc = new RTCPeerConnection({ iceServers: t.list, iceTransportPolicy: 'relay' });
  pc.createDataChannel('probe');
  const relays = [];
  pc.onicecandidate = e => { if (e.candidate && / typ relay/.test(e.candidate.candidate)) relays.push(e.candidate.candidate); };
  await pc.setLocalDescription(await pc.createOffer());
  await new Promise(r => setTimeout(r, 6000));
  pc.close();
  return relays.length ? { ok: true, n: relays.length } : { ok: false, err: 'TURNサーバーに接続できません（キー・ネットワークを確認）' };
}
export function hasTurn() { const c = netConfig(); return !!((c.meteredApp && c.meteredKey) || (c.turnUser && c.turnPass)); }

export function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = ''; for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}

export class Host {
  constructor(code, on) { this.code = code; this.on = on; this.conns = new Map(); }
  async open(tries = 8) {
    for (let k = 0; ; k++) {
      try { return await this.open1(); }
      catch (e) {
        // 再読み込み直後は前のIDがサーバーに残っていることがあるので待って再試行
        if (e && e.type === 'unavailable-id' && k < tries) { try { this.peer.destroy(); } catch {} await new Promise(r => setTimeout(r, 3000)); continue; }
        throw e;
      }
    }
  }
  async open1() {
    const ice = await iceServers();
    return new Promise((res, rej) => {
      this.peer = new Peer(PREFIX + this.code, { config: peerConfig(ice), debug: 1 });
      this.opened = false;
      this.peer.on('open', () => { this.opened = true; res(); });
      this.peer.on('error', e => { if (!this.opened) rej(e); else this.on.error?.(e); });
      this.peer.on('connection', conn => {
        conn.on('open', () => { this.conns.set(conn.peer, conn); });
        conn.on('data', d => this.on.data?.(conn, d));
        conn.on('close', () => { this.conns.delete(conn.peer); this.on.close?.(conn); });
        conn.on('error', () => { this.conns.delete(conn.peer); this.on.close?.(conn); });
      });
      this.peer.on('disconnected', () => { try { this.peer.reconnect(); } catch {} });
    });
  }
  send(conn, msg) { try { if (conn.open) conn.send(msg); } catch (e) { console.warn(e); } }
  broadcast(msg) { for (const c of this.conns.values()) this.send(c, msg); }
  close() { try { this.peer?.destroy(); } catch {} }
}

export class Guest {
  constructor(code, on) { this.code = code; this.on = on; }
  async open() {
    const ice = await iceServers();
    return new Promise((res, rej) => {
      this.peer = new Peer({ config: peerConfig(ice), debug: 1 });
      const fail = setTimeout(() => rej(new Error('timeout')), 15000);
      this.peer.on('open', () => {
        const conn = this.peer.connect(PREFIX + this.code, { reliable: true });
        this.conn = conn;
        conn.on('open', () => { clearTimeout(fail); res(); });
        conn.on('data', d => this.on.data?.(d));
        conn.on('close', () => this.on.close?.());
        conn.on('error', e => this.on.close?.(e));
      });
      this.peer.on('error', e => { clearTimeout(fail); rej(e); });
    });
  }
  send(msg) { try { if (this.conn?.open) this.conn.send(msg); } catch (e) { console.warn(e); } }
  close() { try { this.peer?.destroy(); } catch {} }
}
