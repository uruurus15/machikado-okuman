// P2P通信（PeerJS + Metered TURN）。ホストが正、ゲストは操作を送るだけ。
const PREFIX = 'machiokuman-v1-';
const LS_NET = 'okuman.net';

export function netConfig() {
  const c = { ...(window.OKUMAN_CONFIG || {}) };
  try { const o = JSON.parse(localStorage.getItem(LS_NET) || '{}'); if (o.meteredApp) Object.assign(c, o); } catch {}
  return c;
}
export function saveNetConfig(o) { try { localStorage.setItem(LS_NET, JSON.stringify(o)); } catch {} }

async function iceServers() {
  const c = netConfig();
  const stun = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.relay.metered.ca:80' }];
  if (!c.meteredApp || !c.meteredKey) return stun;
  try {
    const r = await fetch(`https://${c.meteredApp}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(c.meteredKey)}`);
    if (!r.ok) throw new Error(r.status);
    const list = await r.json();
    return [...list, ...stun];
  } catch (e) {
    console.warn('TURN取得失敗', e);
    return stun;
  }
}
// デバッグ: localStorage 'okuman.relay' = '1' で TURN 経由だけに限定（TURNの動作確認用）
function peerConfig(ice) {
  const c = { iceServers: ice };
  try { if (localStorage.getItem('okuman.relay') === '1') c.iceTransportPolicy = 'relay'; } catch {}
  return c;
}
// TURN 資格情報が取れるか実際に確かめる
export async function testTurn(c = netConfig()) {
  if (!c.meteredApp || !c.meteredKey) return { ok: false, err: '未設定' };
  try {
    const r = await fetch(`https://${c.meteredApp}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(c.meteredKey)}`);
    if (!r.ok) return { ok: false, err: 'HTTP ' + r.status };
    const list = await r.json();
    if (!Array.isArray(list) || !list.length) return { ok: false, err: '空の応答' };
    return { ok: true, n: list.length };
  } catch (e) { return { ok: false, err: 'アプリ名が違うか、通信できません' }; }
}
// TURN 経由だけで通信路の候補（relay候補）が作れるかを実際に試す
export async function probeTurn() {
  const c = netConfig();
  if (!c.meteredApp || !c.meteredKey) return { ok: false, err: '未設定' };
  let list;
  try {
    const r = await fetch(`https://${c.meteredApp}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(c.meteredKey)}`);
    if (!r.ok) return { ok: false, err: 'HTTP ' + r.status };
    list = await r.json();
  } catch { return { ok: false, err: 'アプリ名が違うか、通信できません' }; }
  const pc = new RTCPeerConnection({ iceServers: list, iceTransportPolicy: 'relay' });
  pc.createDataChannel('probe');
  const relays = [];
  pc.onicecandidate = e => { if (e.candidate && / typ relay/.test(e.candidate.candidate)) relays.push(e.candidate.candidate); };
  await pc.setLocalDescription(await pc.createOffer());
  await new Promise(r => setTimeout(r, 6000));
  pc.close();
  return relays.length ? { ok: true, n: relays.length } : { ok: false, err: 'TURNサーバーに接続できません（キー・ネットワークを確認）' };
}
export function hasTurn() { const c = netConfig(); return !!(c.meteredApp && c.meteredKey); }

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
