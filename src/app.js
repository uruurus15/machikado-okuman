// まちかど億万長者 — 画面遷移・進行・通信
import { MAPS, MARKS, CARDS, BUILDINGS, RULES, VERSION } from './data.js';
import { EVENTS, EVENT_GROUPS } from './events.js';
import * as E from './engine.js';
import { botAction, pendingActors, chooseDir } from './bot.js';
import { BoardView, IMG, yen, shortYen, wait, mix } from './view.js';
import { renderPanel, renderWatch, tileName } from './panels.js';
import { sfx, audio, bgmStart } from './audio.js';
import { Host, Guest, makeCode, netConfig, saveNetConfig, hasTurn, testTurn, probeTurn } from './net.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem('okuman.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('okuman.' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('okuman.' + k); } catch {} },
};
const AVATARS = 8;
const COLORS = ['#ff5a5f', '#3a86ff', '#2ec27e', '#f4a100'];
const CPU_NAMES = ['ミケ', 'ポチ', 'うさこ', 'くまお', 'コン', 'ペン太', 'ハム', 'パン吉'];

// ---------------- 状態 ----------------
const app = {
  mode: null,        // 'solo' | 'host' | 'guest'
  me: 0,             // 自分のプレイヤー番号
  lobby: null,       // { mapId, speed, seats:[{kind,name,avatar,token,online}] }
  s: null,           // 最新の正しい状態（ホスト: エンジン本体 / ゲスト: 受信した写し）
  view: null,        // 描画中の状態
  queue: [], busy: false,
  host: null, guest: null, code: null,
  token: sessionStorage.getItem('okuman.tok') || Math.random().toString(36).slice(2) + Date.now().toString(36),
  speed: LS.get('speed', 'normal'),
  botTimer: null, aucTimer: null, offTimer: null,
  dispCash: [],
  lastPrice: {},
};
sessionStorage.setItem('okuman.tok', app.token);
const prof = LS.get('profile', { name: '', avatar: 0 });

// ---------------- 汎用UI ----------------
function show(id) { $$('.screen').forEach(e => e.classList.toggle('active', e.id === id)); }
function toast(t, ms = 2200) {
  const el = $('#toast'); el.innerHTML = t; el.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), ms);
}
function modal(html, opts = {}) {
  const m = $('#modal'), b = $('#modal-box');
  b.className = 'modal-box ' + (opts.cls || '');
  b.innerHTML = html; m.hidden = false;
  let closed = false;
  const close = () => { if (closed) return; closed = true; if (app.curModal === ctl) m.hidden = true; opts.onClose?.(); };
  const ctl = { close, sticky: !!opts.sticky };
  if (app.curModal && app.curModal !== ctl) { const prev = app.curModal; app.curModal = ctl; prev.superseded?.(); }
  app.curModal = ctl;
  if (!opts.sticky) m.onclick = e => { if (e.target === m) close(); };
  else m.onclick = null;
  b.querySelectorAll('[data-close]').forEach(x => x.addEventListener('click', close));
  ctl.superseded = () => { if (!closed) { closed = true; opts.onClose?.(); } };
  return { close, box: b };
}
function confirmBox(text, yes) {
  const m = modal(`<div class="cf"><p>${text}</p><div class="pbtns"><button class="btn primary" id="cf-y">はい</button><button class="btn" data-close>いいえ</button></div></div>`);
  $('#cf-y').onclick = () => { m.close(); yes(); };
}
const spd = () => app.speed === 'fast' ? 2.2 : 1;

// ---------------- タイトル ----------------
function initTitle() {
  $('#in-name').value = prof.name || '';
  const ap = $('#avatar-pick');
  ap.innerHTML = Array.from({ length: AVATARS }, (_, i) => `<button class="av ${i === prof.avatar ? 'on' : ''}" data-i="${i}"><img src="${IMG.av(i)}"></button>`).join('');
  ap.querySelectorAll('.av').forEach(b => b.addEventListener('click', () => {
    prof.avatar = +b.dataset.i; LS.set('profile', prof);
    ap.querySelectorAll('.av').forEach(x => x.classList.toggle('on', x === b)); sfx.click();
  }));
  $('#in-name').addEventListener('input', e => { prof.name = e.target.value.trim(); LS.set('profile', prof); });
  $('#btn-solo').onclick = () => { audio.unlock(); startSoloLobby(); };
  $('#btn-host').onclick = () => { audio.unlock(); startHost(); };
  $('#btn-join').onclick = () => { audio.unlock(); joinRoom($('#in-code').value); };
  $('#in-code').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btn-join').click(); });
  $('#btn-rules').onclick = showRules;
  $('#lnk-net').onclick = e => { e.preventDefault(); netSettings(); };
  const saved = LS.get('hostsave', null);
  if (saved && saved.s && !saved.s.over) {
    $('#btn-resume').hidden = false;
    $('#btn-resume').onclick = () => { audio.unlock(); resumeHost(saved); };
  }
  const q = new URLSearchParams(location.search).get('room');
  const tq = new URLSearchParams(location.search).get('turn');
  if (tq && !hasTurn()) {
    try { const [a, ...k] = atob(tq).split(':'); if (a && k.length) saveNetConfig({ meteredApp: a, meteredKey: k.join(':') }); } catch {}
  }
  const tu = new URLSearchParams(location.search).get('turnu');
  if (tu && !hasTurn()) {
    try { const [u, ...k] = atob(tu).split(':'); if (u && k.length) saveNetConfig({ turnUser: u, turnPass: k.join(':') }); } catch {}
  }
  if (q) {
    $('#in-code').value = q.toUpperCase();
    // 同じタブで再読み込みした場合は自動で入り直す
    if (sessionStorage.getItem('okuman.room') === q.toUpperCase() && !app.mode) setTimeout(() => joinRoom(q), 300);
  }
}
const myName = () => (prof.name || 'あなた').slice(0, 8);

function netSettings() {
  const c = netConfig();
  const m = modal(`<div class="cf"><h3>通信の設定（TURNサーバー）</h3>
    <p class="small">家が違う友だちとつながるために、Metered の TURN サーバーを使います。どちらか一方を入れてください。ここで入れた値はこのブラウザにだけ保存され、ロビーの「URLをコピー」で作る招待URLにも含まれます。</p>
    <p class="small"><b>A) アプリ名とAPIキー</b>（xxx.metered.live の xxx と TURN Credential の API キー）</p>
    <label class="frm">アプリ名 <input id="nc-app" value="${esc(c.meteredApp || '')}"></label>
    <label class="frm">APIキー <input id="nc-key" value="${esc(c.meteredKey || '')}"></label>
    <p class="small"><b>B) Username と Credential</b>（ダッシュボードの ICE サーバー設定にある固定の資格情報）</p>
    <label class="frm">Username <input id="nc-user" value="${esc(c.turnUser || '')}"></label>
    <label class="frm">Credential <input id="nc-pass" value="${esc(c.turnPass || '')}"></label>
    <p class="small" id="nc-st">状態: ${hasTurn() ? 'TURN 設定あり（確認中…）' : 'STUN のみ'}</p>
    <div class="pbtns"><button class="btn primary" id="nc-save">保存して確認</button><button class="btn" id="nc-probe">TURN接続テスト</button><button class="btn" data-close>閉じる</button></div>
    <p class="small">「TURN接続テスト」は、TURNサーバー経由だけで通信路を作れるかを実際に試します（約6秒）。成功すれば、家が違う友だちともつながります。</p></div>`);
  $('#nc-probe').onclick = async () => {
    const st = $('#nc-st'); st.textContent = 'TURN接続テスト中…（約6秒）';
    const r = await probeTurn();
    if ($('#nc-st')) $('#nc-st').innerHTML = r.ok ? `<b class="good">TURN接続テスト成功（中継候補 ${r.n}件）</b>` : `<b class="warn">TURN接続テスト失敗: ${esc(r.err)}</b>`;
  };
  const check = async () => {
    const r = await testTurn();
    const st = $('#nc-st'); if (!st) return;
    st.innerHTML = r.ok ? `<b class="good">TURN 資格情報を取得できました（${r.n}件）</b>` : (hasTurn() ? `<b class="warn">TURN を取得できません: ${esc(r.err)}</b>` : '状態: STUN のみ');
  };
  if (hasTurn()) check();
  $('#nc-save').onclick = () => { saveNetConfig({ meteredApp: $('#nc-app').value.trim(), meteredKey: $('#nc-key').value.trim(), turnUser: $('#nc-user').value.trim(), turnPass: $('#nc-pass').value.trim() }); $('#nc-st').textContent = '確認中…'; check(); };
}

// ---------------- ロビー ----------------
function defaultLobby() {
  return {
    mapId: LS.get('map', 'hidamari'), speed: app.speed, len: LS.get('len', 1), cpu: LS.get('cpu', 'normal'), mode: LS.get('mode', 'normal'), target: LS.get('target', 0),
    seats: [
      { kind: 'human', name: myName(), avatar: prof.avatar, token: app.token, online: true },
      ...[1, 2, 3].map(i => cpuSeat(i)),
    ],
  };
}
function cpuSeat(i) {
  const av = (prof.avatar + i * 3) % AVATARS;
  return { kind: 'cpu', name: CPU_NAMES[av], avatar: av };
}
function startSoloLobby() {
  app.mode = 'solo'; app.lobby = defaultLobby();
  $('#room-code').hidden = true; $('#net-status').textContent = '';
  renderLobby(); show('scr-lobby');
}
async function startHost(code = makeCode(), restore = null) {
  app.mode = 'host'; app.code = code;
  app.lobby = restore?.lobby || defaultLobby();
  if (!restore) app.lobby.seats = [app.lobby.seats[0], { kind: 'open' }, { kind: 'open' }, { kind: 'open' }];
  $('#room-code').hidden = false; $('#room-code-v').textContent = code;
  $('#net-status').textContent = '部屋を作っています…';
  renderLobby(); show('scr-lobby');
  try {
    app.host = new Host(code, { data: onHostData, close: onHostClose, error: e => console.warn(e) });
    await app.host.open();
    $('#net-status').innerHTML = `部屋ができました。コードか招待URLを友だちに送ってください。<br><span class="small" id="turn-st">${hasTurn() ? 'TURN 確認中…' : 'TURN 未設定（つながらない場合はタイトルの「通信の設定」を）'}</span>`;
    if (hasTurn()) testTurn().then(r => { const el = $('#turn-st'); if (el) el.innerHTML = r.ok ? '<b class="good">TURN OK</b>（家が違う友だちともつながりやすい）' : `<b class="warn">TURN NG: ${esc(r.err)}</b>`; });
  } catch (e) {
    $('#net-status').textContent = '部屋を作れませんでした: ' + (e.type || e.message || e);
  }
}
function renderLobby() {
  const L = app.lobby;
  if (!app._tutShown) { app._tutShown = true; setTimeout(() => showTutorial(false), 300); }
  const isHost = app.mode !== 'guest';
  $('#seats').innerHTML = L.seats.map((st, i) => {
    const col = COLORS[i];
    if (st.kind === 'open') return `<div class="seat open" style="--c:${col}"><div class="seat-av empty">?</div><div class="seat-n">参加待ち…</div>
      ${isHost ? `<button class="chip" data-cpu="${i}">CPUを入れる</button>` : ''}</div>`;
    if (st.kind === 'none') return `<div class="seat none" style="--c:${col}"><div class="seat-av empty">－</div><div class="seat-n">なし</div>${isHost ? `<button class="chip" data-cpu="${i}">CPUを入れる</button>` : ''}</div>`;
    const tag = st.kind === 'cpu' ? 'CPU' : (i === 0 ? 'ホスト' : (st.online ? '' : 'オフライン'));
    return `<div class="seat" style="--c:${col}"><div class="seat-av"><img src="${IMG.av(st.avatar)}"></div>
      <div class="seat-n">${esc(st.name)}${st.token === app.token ? '<small>（あなた）</small>' : ''}</div>${tag ? `<span class="tag">${tag}</span>` : ''}
      ${isHost && i > 0 ? `<button class="chip" data-rm="${i}">${st.kind === 'cpu' ? 'はずす' : 'キック'}</button>` : ''}</div>`;
  }).join('');
  $('#maps').innerHTML = MAPS.map(M => `<button class="mapcard ${L.mapId === M.id ? 'on' : ''}" data-m="${M.id}" ${isHost ? '' : 'disabled'}>
    <div class="mc-prev">${miniMap(M, L.mode === 'lots')}</div><div class="mc-n">${M.name}</div>
    <div class="mc-tags">${(M.tags || ['定番']).map(t => `<i>${t}</i>`).join('')}</div></button>`).join('');
  const SM = MAPS.find(m => m.id === L.mapId);
  $('#map-detail').innerHTML = `<b>${SM.name}</b>：${SM.sub}<br><small>${SM.grid.join('').replace(/[.]/g, '').length}マス ・ 目標 ${yen(SM.target)} ・ 初期資金 ${yen(SM.startCash)}</small>`;
  $('.mapcard.on')?.scrollIntoView({ block: 'nearest' });
  $$('#speed-seg button').forEach(b => b.classList.toggle('on', b.dataset.v === app.speed));
  const M0 = MAPS.find(m => m.id === L.mapId), len = L.len || 1;
  $$('#len-seg button').forEach(b => { b.classList.toggle('on', b.dataset.v === String(len)); b.disabled = !isHost; });
  $('#tgt-row').hidden = len !== 'custom';
  if (len === 'custom' && document.activeElement !== $('#in-target')) $('#in-target').value = L.target || M0.target;
  $('#in-target').disabled = !isHost; $$('#tgt-row [data-t]').forEach(b => { b.disabled = !isHost; });
  $$('#cpu-seg button').forEach(b => { b.classList.toggle('on', b.dataset.v === (L.cpu || 'normal')); b.disabled = !isHost; });
  $$('#mode-seg button').forEach(b => { b.classList.toggle('on', b.dataset.v === (L.mode || 'normal')); b.disabled = !isHost; });
  $('#mode-note').textContent = L.mode === 'lots' ? 'お店がなく、全マスが空き地から始まります' : '';
  $('#len-note').textContent = `目標 ${yen(lobbyTarget(L))}`;
  $$('[data-cpu]').forEach(b => b.onclick = () => { L.seats[+b.dataset.cpu] = cpuSeat(+b.dataset.cpu); lobbyChanged(); });
  $$('[data-rm]').forEach(b => b.onclick = () => {
    const i = +b.dataset.rm, st = L.seats[i];
    if (st.kind === 'human' && app.host) { for (const c of app.host.conns.values()) if (c._token === st.token) { app.host.send(c, { t: 'kicked' }); } }
    L.seats[i] = app.mode === 'host' ? { kind: 'open' } : { kind: 'none' };
    lobbyChanged();
  });
  $$('.mapcard').forEach(b => b.onclick = () => { L.mapId = b.dataset.m; LS.set('map', L.mapId); lobbyChanged(); });
  $('#btn-start').hidden = !isHost;
  $('#lobby-wait').hidden = isHost;
  const n = L.seats.filter(s => s.kind === 'human' || s.kind === 'cpu').length;
  $('#btn-start').disabled = n < 2;
}
function lobbyChanged() { renderLobby(); if (app.host) app.host.broadcast({ t: 'lobby', lobby: app.lobby }); }
function miniMap(M, lots = false) {
  const W = M.grid[0].length, H = M.grid.length;
  let r = '';
  M.grid.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '.') return;
    let col = '#fff';
    if (/[a-z]/.test(c)) col = lots ? mix(M.areas[c].color, '#ffffff', .5) : M.areas[c].color; else if (/[A-Z]/.test(c)) col = mix(M.areas[c.toLowerCase()].color, '#ffffff', .5);
    else if (c === '#') col = '#ffd166'; else if ('1234'.includes(c)) col = MARKS[+c - 1].color; else if (c === '?') col = '#c9b6ff'; else if (c === '@') col = '#7b5cff';
    r += `<rect x="${x * 10}" y="${y * 10}" width="9" height="9" rx="2" fill="${col}"/>`;
  }));
  return `<svg viewBox="-2 -2 ${W * 10 + 3} ${H * 10 + 3}">${r}</svg>`;
}
$('#btn-leave').onclick = () => { leaveToTitle(); };
$$('#speed-seg button').forEach(b => b.onclick = () => { app.speed = b.dataset.v; LS.set('speed', app.speed); renderLobby(); });
$('#btn-copy').onclick = () => {
  // ホストが TURN を設定していれば、招待URLに含めて友だちは開くだけで使えるようにする
  const c = netConfig();
  const turn = c.meteredApp && c.meteredKey ? '&turn=' + encodeURIComponent(btoa(c.meteredApp + ':' + c.meteredKey))
    : c.turnUser && c.turnPass ? '&turnu=' + encodeURIComponent(btoa(c.turnUser + ':' + c.turnPass)) : '';
  const url = `${location.origin}${location.pathname}?room=${app.code}${turn}`;
  navigator.clipboard?.writeText(url).then(() => toast('招待URLをコピーしました' + (turn ? '（通信設定つき）' : '')), () => toast(url, 5000));
};
$('#btn-start').onclick = () => startGame();
$$('#len-seg button').forEach(b => b.onclick = () => {
  const v = b.dataset.v; app.lobby.len = v === 'custom' ? 'custom' : +v;
  if (v === 'custom' && !app.lobby.target) app.lobby.target = MAPS.find(m => m.id === app.lobby.mapId).target;
  LS.set('len', app.lobby.len); lobbyChanged();
});
// 目標金額を自分で決める（1000万〜9億9000万円、100万円単位）
function setTarget(v) { v = Math.round(+v / 100) * 100; if (!(v >= 1000)) return; app.lobby.target = Math.min(99000, v); LS.set('target', app.lobby.target); lobbyChanged(); }
$('#in-target').onchange = e => setTarget(e.target.value);
$$('#tgt-row [data-t]').forEach(b => b.onclick = () => setTarget(b.dataset.t));
function lobbyTarget(L) {
  const M0 = MAPS.find(m => m.id === L.mapId);
  return L.len === 'custom' ? (L.target || M0.target) : Math.round(M0.target * (L.len || 1) / 100) * 100;
}
$$('#cpu-seg button').forEach(b => b.onclick = () => { app.lobby.cpu = b.dataset.v; LS.set('cpu', app.lobby.cpu); lobbyChanged(); });
$$('#mode-seg button').forEach(b => b.onclick = () => { app.lobby.mode = b.dataset.v; LS.set('mode', app.lobby.mode); lobbyChanged(); });

function leaveToTitle() {
  clearLater(app.botTimer); clearLater(app.aucTimer);
  app.host?.close(); app.guest?.close(); app.host = app.guest = null;
  app.s = app.view = null; app.queue = []; app.mode = null;
  history.replaceState(null, '', location.pathname);
  sessionStorage.removeItem('okuman.room');
  show('scr-title'); initTitle();
}

// ---------------- ゲーム開始 ----------------
function startGame() {
  const L = app.lobby;
  const seats = L.seats.map((st, i) => ({ ...st, seat: i })).filter(st => st.kind === 'human' || st.kind === 'cpu');
  const players = seats.map((st, k) => ({ name: st.name, avatar: st.avatar, color: COLORS[st.seat], bot: st.kind === 'cpu' }));
  const M0 = MAPS.find(m => m.id === L.mapId);
  const s = E.newGame({ mapId: L.mapId, players, seed: (Math.random() * 2 ** 32) >>> 0, target: lobbyTarget(L), allLots: L.mode === 'lots' });
  s.seatTokens = seats.map(st => st.kind === 'human' ? st.token : null);
  // CPUの性格: 半分くらいは「株を買ってから増資」型
  const lv = L.cpu || 'normal';
  s.players.forEach(p => { if (p.bot) { p.cpu = lv; p.style = lv === 'hard' ? 'normal' : lv === 'easy' ? 'normal' : (Math.random() < 0.3 ? 'insider' : 'normal'); } });
  app.s = s;
  app.me = s.seatTokens.indexOf(app.token);
  beginGameView(s);
  publish([]);
}
function beginGameView(s) {
  show('scr-game');
  app.view = JSON.parse(JSON.stringify(s));
  app.dispCash = s.players.map(p => p.cash);
  app.lastPrice = Object.fromEntries(Object.keys(s.areas).map(a => [a, E.stockPrice(s, a)]));
  board.build(app.view);
  const M = MAPS.find(m => m.id === s.mapId);
  document.documentElement.style.setProperty('--map-bg1', M.theme.bg1);
  document.documentElement.style.setProperty('--map-bg2', M.theme.bg2);
  $('#board-bg').style.backgroundImage = `url(assets/img/bg_${s.mapId}.webp)`;
  renderAll(app.view);
  bgmStart(s.mapId);
  $('#btn-emote').parentElement.hidden = app.mode === 'solo' || app.me < 0;
  $('#btn-auto').hidden = app.me < 0;
  syncQuickBtns();
}

// 状態を公開（ホスト/ソロ）：描画キューに積み、ゲストに送り、保存し、CPUを動かす
function publish(fx) {
  const snap = JSON.parse(JSON.stringify(app.s));
  snap.fx = fx;
  enqueue(snap);
  if (app.host) app.host.broadcast({ t: 'state', s: slim(snap) });
  if (app.mode === 'host') LS.set('hostsave', { code: app.code, lobby: app.lobby, s: app.s, token: app.token });
  if (app.mode === 'solo') LS.set('solosave', { lobby: app.lobby, s: app.s });
}
// ゲストに送る状態: ログを短くし、他人の入札額とイベントの中身の番号は伏せる
function slim(s) {
  const o = { ...s, log: s.log.slice(-40), logTurn: (s.logTurn || []).slice(-40) };
  if (s.pend?.type === 'auction') o.pend = { ...s.pend, bids: Object.fromEntries(Object.keys(s.pend.bids).map(k => [k, true])) };
  if (s.pend?.type === 'event') o.pend = { ...s.pend, opts: s.pend.opts.map(no => Math.floor(no / 10) * 10) };
  return o;
}

function act(a) {
  sfx.click();
  if (app.mode === 'guest') {
    app.guest.send({ t: 'act', a, pend: app.view?.pend?.id });
    lockPanel();
    return;
  }
  doAct(app.me, a);
}
function lockPanel() { setLocked(true); }
function setLocked(on) { for (const el of [$('#panel'), $('#bigpop-box')]) el.classList.toggle('locked', on); }
// 競売の入札・イベントの選択は画面中央の大きなポップアップで出す
const BIG = new Set(['event', 'auction', 'cardshop', 'buy', 'build', 'invest', 'fivex', 'stock', 'liquidate', 'forceSell', 'liveUp', 'freeInvest', 'areaPick', 'playerPick', 'react', 'rebuild']);
const WATCH = new Set(['event', 'cardshop']); // 他人が選んでいる様子もポップアップで見せる
const bigOpen = () => !$('#bigpop').hidden;
const activePanel = () => bigOpen() ? $('#bigpop-box') : $('#panel');
function doAct(pid, a) {
  const s = app.s;
  if (!s || s.over) return;
  const r = E.dispatch(s, pid, a);
  if (!r.ok) { if (pid === app.me) toast(r.err); return r; }
  publish(s.fx.slice());
  return r;
}

// ---------------- CPU・タイマー（ホスト/ソロ） ----------------
// 裏に回ったタブはタイマーが間引かれるので、Worker 上のタイマーで待つ（ホストが裏でもCPUが止まらない）
let tw = null; const twq = new Map(); let twId = 0;
try {
  tw = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data.id),e.data.ms)'], { type: 'text/javascript' })));
  tw.onmessage = e => { const f = twq.get(e.data); twq.delete(e.data); f && f(); };
} catch { tw = null; }
function later(fn, ms) {
  if (!tw) { const t = setTimeout(fn, ms); return { cancel() { clearTimeout(t); } }; }
  const id = ++twId; twq.set(id, fn); tw.postMessage({ id, ms });
  return { cancel() { twq.delete(id); } };
}
function clearLater(h) { if (h && h.cancel) h.cancel(); else clearTimeout(h); }
function isCpu(pid) { return app.s.players[pid].bot || (app.autoplay && pid === app.me); }
function isOffline(pid) {
  if (app.mode !== 'host') return false;
  const tok = app.s.seatTokens?.[pid];
  if (!tok || tok === app.token) return false;
  return ![...app.host.conns.values()].some(c => c._token === tok);
}
function scheduleBots() {
  clearLater(app.botTimer);
  const s = app.s;
  if (!s || s.over || app.mode === 'guest') return;
  const acts = pendingActors(s);
  const cpu = acts.find(isCpu);
  if (cpu != null) {
    const watchable = WATCH.has(s.pend.type);
    const d = ({ auction: 500, dir: 300, pre: 350, event: 1500, cardshop: 1400 }[s.pend.type] ?? 650) / spd();
    if (watchable) {
      // 迷ってから選ぶ（観戦ポップアップで指が動いて見える）
      const a0 = botAction(s, cpu), P0 = s.pend;
      const k = P0.type === 'event' ? a0.k : a0.t === 'cardBuy' ? E.shopCards(s).indexOf(a0.id) : -1;
      const first = Math.floor(Math.random() * (P0.type === 'event' ? 3 : E.shopCards(s).length));
      const peek = kk => { if (app.s?.pend?.id !== P0.id || kk < 0) return; const m = { t: 'peek', p: cpu, k: kk, id: P0.id }; app.host?.broadcast(m); showPeek(cpu, kk, P0.id); };
      later(() => peek(first), d * 0.3);
      later(() => peek(k), d * 0.65);
    }
    app.botTimer = later(() => {
      if (!app.s.pend) return;
      const a = botAction(app.s, cpu);
      const r = doAct(cpu, a);
      if (r && !r.ok) {
        const fb = { pre: { t: 'roll' }, stock: { t: 'done' }, auction: { t: 'bid', amt: 0 }, event: { t: 'event', k: 0 }, liquidate: { t: 'auto' } }[app.s.pend.type] || { t: 'no' };
        doAct(cpu, fb);
      }
    }, d);
    return;
  }
  // 切断中のプレイヤーの番は20秒待ってCPUが代行
  const off = acts.find(isOffline);
  if (off != null) {
    app.botTimer = later(() => {
      if (!app.s.pend || !pendingActors(app.s).includes(off) || !isOffline(off)) return;
      toast(`${esc(app.s.players[off].name)}が切断中のため、CPUが代わりに操作します`);
      const r = doAct(off, botAction(app.s, off));
      if (r && !r.ok) doAct(off, { t: 'no' });
    }, 20000);
  }
}
function scheduleAuctionTimer() {
  const s = app.s;
  if (!s?.pend || s.pend.type !== 'auction' || app.mode === 'guest') return;
  if (app.aucId === s.pend.id) return;
  app.aucId = s.pend.id;
  clearLater(app.aucTimer);
  const id = s.pend.id;
  app.aucDeadline = Date.now() + RULES.bidSeconds * 1000;
  app.aucTimer = later(() => {
    const P = app.s.pend;
    if (!P || P.id !== id || P.type !== 'auction') return;
    for (const j of P.actors) if (!(j in P.bids) && app.s.pend === P) E.dispatch(app.s, j, { t: 'bid', amt: 0 });
    publish(app.s.fx.slice());
  }, RULES.bidSeconds * 1000 + 300);
}

// ---------------- 通信（ホスト側） ----------------
function onHostData(conn, d) {
  if (d.t === 'hello') {
    conn._token = d.token;
    if (d.v !== VERSION) { app.host.send(conn, { t: 'version', v: VERSION }); return; }
    const L = app.lobby;
    if (app.s) {
      let pid = app.s.seatTokens.indexOf(d.token);
      if (pid < 0) {
        // ブラウザを開き直した人: 同じ名前の切断中の席に戻す
        const k = app.s.players.findIndex((p, i) => app.s.seatTokens[i] && p.name === (d.name || '').slice(0, 8) && isOffline(i));
        if (k >= 0) { app.s.seatTokens[k] = d.token; pid = k; }
      }
      app.host.send(conn, { t: 'welcome', me: pid, lobby: L, code: app.code });
      app.host.send(conn, { t: 'state', s: slim({ ...JSON.parse(JSON.stringify(app.s)), fx: [] }) });
      if (pid >= 0) toast(`${esc(app.s.players[pid].name)}が戻ってきました`);
      return;
    }
    let k = L.seats.findIndex(st => st.token === d.token);
    if (k < 0) k = L.seats.findIndex(st => st.kind === 'open');
    if (k < 0) { app.host.send(conn, { t: 'full' }); return; }
    L.seats[k] = { kind: 'human', name: (d.name || 'ゲスト').slice(0, 8), avatar: d.avatar | 0, token: d.token, online: true };
    app.host.send(conn, { t: 'welcome', me: -1, lobby: L, code: app.code });
    lobbyChanged(); sfx.turn();
    return;
  }
  if (d.t === 'act' && app.s) {
    const pid = app.s.seatTokens.indexOf(conn._token);
    if (pid < 0) return;
    if (d.pend && app.s.pend && d.pend !== app.s.pend.id) return; // 古い画面からの操作
    const r = E.dispatch(app.s, pid, d.a);
    if (!r.ok) { app.host.send(conn, { t: 'err', err: r.err }); app.host.send(conn, { t: 'state', s: slim({ ...JSON.parse(JSON.stringify(app.s)), fx: [] }) }); return; }
    publish(app.s.fx.slice());
    return;
  }
  if (d.t === 'emote') { app.host.broadcast(d); showEmote(d.p, d.k); return; }
  if (d.t === 'peek') { app.host.broadcast(d); showPeek(d.p, d.k, d.id); return; }
  if (d.t === 'chat' && app.s) { const pid = app.s.seatTokens.indexOf(conn._token); if (pid < 0) return; const m = { t: 'chat', p: pid, text: String(d.text || '').slice(0, 60) }; app.host.broadcast(m); addChat(pid, m.text); return; }
  if (d.t === 'profile' && !app.s) {
    const st = app.lobby.seats.find(x => x.token === conn._token);
    if (st) { st.name = (d.name || st.name).slice(0, 8); st.avatar = d.avatar | 0; lobbyChanged(); }
  }
}
function onHostClose(conn) {
  if (!app.s) {
    const L = app.lobby, k = L.seats.findIndex(st => st.token === conn._token);
    if (k > 0) { L.seats[k] = { kind: 'open' }; lobbyChanged(); }
  } else {
    const pid = app.s.seatTokens.indexOf(conn._token);
    if (pid >= 0) { toast(`${esc(app.s.players[pid].name)}の接続が切れました`); renderHud(app.view); scheduleBots(); }
  }
}
function resumeHost(saved) {
  if (saved.token) { app.token = saved.token; sessionStorage.setItem('okuman.tok', app.token); }
  startHost(saved.code, saved).then(() => {
    app.s = saved.s; app.me = app.s.seatTokens.indexOf(app.token);
    beginGameView(app.s); publish([]);
  });
}

// ---------------- 通信（ゲスト側） ----------------
async function joinRoom(code) {
  code = (code || '').trim().toUpperCase();
  if (code.length < 4) { toast('部屋コードを入れてください'); return; }
  app.mode = 'guest'; app.code = code;
  toast('接続中…', 15000);
  try {
    app.guest = new Guest(code, { data: onGuestData, close: onGuestClose });
    await app.guest.open();
    app.guest.send({ t: 'hello', v: VERSION, token: app.token, name: myName(), avatar: prof.avatar });
    history.replaceState(null, '', `?room=${code}`);
    sessionStorage.setItem('okuman.room', code);
  } catch (e) {
    toast('部屋に入れませんでした。コード違い・ホスト不在のほか、回線の相性の場合はタイトルの「通信の設定」でTURNを設定すると改善します' + (hasTurn() ? '' : '（現在TURN未設定）'), 7000);
    app.mode = null;
  }
}
function onGuestData(d) {
  if (d.t === 'welcome') {
    $('#toast').classList.remove('on');
    app.lobby = d.lobby; app.me = d.me;
    if (!app.s) { $('#room-code').hidden = false; $('#room-code-v').textContent = d.code; $('#net-status').textContent = 'ホストに接続しました'; renderLobby(); show('scr-lobby'); }
    return;
  }
  if (d.t === 'lobby') {
    app.lobby = d.lobby;
    if (app.s?.over) { app.s = app.view = null; app.queue = []; $('#modal').hidden = true; show('scr-lobby'); }
    if (!app.s) renderLobby();
    return;
  }
  if (d.t === 'version') {
    $('#toast').classList.remove('on');
    modal(`<div class="cf"><h3>バージョンが違います</h3><p>ホストと遊んでいるゲームのバージョンが違います（ホスト ${esc(d.v)} / あなた ${VERSION}）。<br>ページを再読み込みしてください。直らない場合は数分待ってから再読み込みしてください。</p><div class="pbtns"><button class="btn primary" onclick="location.reload()">再読み込み</button></div></div>`, { sticky: true });
    app.guest?.close(); app.guest = null; app.mode = null; return;
  }
  if (d.t === 'full') { toast('満員でした'); leaveToTitle(); return; }
  if (d.t === 'kicked') { toast('ホストに外されました'); leaveToTitle(); return; }
  if (d.t === 'err') { toast(d.err); setLocked(false); return; }
  if (d.t === 'emote') { showEmote(d.p, d.k); return; }
  if (d.t === 'peek') { if (d.p !== app.me) showPeek(d.p, d.k, d.id); return; }
  if (d.t === 'chat') { if (d.p !== app.me) addChat(d.p, d.text); return; }
  if (d.t === 'state') {
    const first = !app.s;
    app.s = d.s;
    app.me = (d.s.seatTokens || []).indexOf(app.token);
    if (first || !app.view || app.view.seed !== d.s.seed) { beginGameView(d.s); return; }
    enqueue(d.s);
  }
}
function onGuestClose() {
  if (app.mode !== 'guest') return;
  toast('ホストとの接続が切れました。再接続します…', 4000);
  setTimeout(async () => {
    try {
      app.guest?.close();
      app.guest = new Guest(app.code, { data: onGuestData, close: onGuestClose });
      await app.guest.open();
      app.guest.send({ t: 'hello', v: VERSION, token: app.token, name: myName(), avatar: prof.avatar });
      toast('再接続しました');
    } catch { onGuestClose(); }
  }, 2000);
}

// ---------------- 描画キュー ----------------
const board = new BoardView($('#board'), $('#board-wrap'));
new ResizeObserver(() => board.fit()).observe($('#board-wrap'));
board.enablePan();
// 拡大ボタン（スマホ）
$('#bigpop-peek').onclick = () => $('#bigpop').classList.add('peeking');
$('#bigpop-back').onclick = () => $('#bigpop').classList.remove('peeking');
$('#zoom-in').onclick = () => { board.setZoom(board.zoom * 1.3); };
$('#zoom-out').onclick = () => { board.setZoom(board.zoom / 1.3); };
$('#zoom-all').onclick = () => { if (board.zoom > 1.01) board.setZoom(1); else { board.userZoom = null; board.manual = false; board.applyView(); board.follow(board.disp[app.view?.cur ?? 0] ?? 0, true); } };
function enqueue(snap) { app.queue.push(snap); pump(); }
async function pump() {
  if (app.busy) return;
  app.busy = true;
  try {
    while (app.queue.length) {
      // 溜まりすぎたら演出を飛ばす
      const hidden = document.hidden;
      const skip = app.queue.length > 3 || hidden;
      const next = app.queue.shift();
      if (next.fx?.length) setLocked(true);
      if (!skip) await animate(next.fx || [], next);
      // ホストが裏タブでも、ゲストの演出と歩調を合わせるため演出ぶんの時間は待つ
      else if (hidden && app.mode === 'host' && app.queue.length <= 3) await new Promise(r => later(r, fxDuration(next.fx || []) / spd()));
      app.view = next;
      board.update(next);
      next.players.forEach((p, i) => board.steps(i, next.pend?.type === 'dir' && next.pend.actor === i ? next.pend.left : 0));
      board.disp = next.players.map(p => p.pos);
      board.placeAll(false);
      app.dispCash = next.players.map(p => p.cash);
      renderAll(next);
      if (next.over) showResults(next);
      autoAnswer(next);
    }
  } finally { app.busy = false; }
  if (app.mode !== 'guest') { scheduleBots(); scheduleAuctionTimer(); }
  else if (app.autoplay && app.view && !app.view.over && pendingActors(app.view).includes(app.me)) {
    clearLater(app.botTimer);
    app.botTimer = later(() => { if (pendingActors(app.view).includes(app.me)) act(botAction(app.view, app.me)); }, 400);
  }
}

function fxDuration(fx) {
  const T = { restock: 1900, dice: 1250, step: 200, warp: 450, land: 150, cash: 260, pay: 420, mark: 500, levelup: 1650, buy: 500, invest: 450, fivex: 1650, auction: 1150, sold: 1550, stockBuy: 300, stockSell: 300, event: 2000, card: 300, usecard: 1150, msg: 1050 };
  return fx.reduce((t, f) => t + (T[f.t] || 0), 0) + 600;
}
async function animate(fx, ns) {
  const prev = app.view;
  board.speed = spd();
  board.s = ns;
  let curChanged = prev && (prev.cur !== ns.cur || prev.turn !== ns.turn);
  for (const f of fx) {
    switch (f.t) {
      case 'dice': app.stepsLeft = f.dice.reduce((a, b) => a + b, 0) + (f.plus || 0); board.steps(f.p, app.stepsLeft); await rollDice(f.dice, f.plus); break;
      case 'step': { sfx.step(); app.stepsLeft = Math.max(0, (app.stepsLeft || 1) - 1); board.steps(f.p, app.stepsLeft); const fr = ns.sq[board.disp[f.p]], to = ns.sq[f.to]; await board.moveTo(f.p, f.to, fr && Math.abs(fr.x - to.x) + Math.abs(fr.y - to.y) > 1); break; }
      case 'warp': await board.moveTo(f.p, f.to, true); break;
      case 'land': board.flash(f.i); await wait(150 / spd()); break;
      case 'cash': moneyFx(f.p, f.amt, f.why); sfx.coin(); await wait(260 / spd()); break;
      case 'pay': moneyFx(f.from, -f.amt, f.why); if (f.to >= 0) moneyFx(f.to, f.amt, f.why); sfx.pay(); await wait(420 / spd()); break;
      case 'mark': sfx.mark(); stampFx(f.p, f.m); await wait(500 / spd()); break;
      case 'unmark': toast(`${esc(ns.players[f.p].name)}のスタンプが1つ消えた`); break;
      case 'levelup': sfx.levelup(); await banner(`<div class="bn-big">レベルアップ！</div><div>${esc(ns.players[f.p].name)} Lv.${f.level}　サラリー <b>${yen(f.amt)}</b></div>`, 1500, 'gold'); break;
      case 'buy': board.paintTile(ns, f.i); board.flash(f.i); sfx.buy(); floatAt(f.i, `${shortYen(f.amt)}で購入`, 'neutral'); moneyFx(f.p, -f.amt, '', true); await wait(500 / spd()); break;
      case 'invest': board.paintTile(ns, f.i); board.flash(f.i); board.grow(f.i); sparkle(f.i, 10); sfx.buy(); floatAt(f.i, `▲ +${shortYen(f.amt)} 増資`, 'good big'); if (!f.free) moneyFx(f.p, -(f.paid ?? f.amt), '', true); await wait(450 / spd()); break;
      case 'fivex': board.paintTile(ns, f.i); sfx.auction(); await banner(`<div class="bn-big">5倍買い！</div><div>${esc(ns.players[f.p].name)}が「${esc(ns.sq[f.i].name)}」を${yen(f.amt)}で買い取った</div>`, 1500, 'red'); break;
      case 'auction': sfx.auction(); await banner(`<div class="bn-big">${f.forced ? '強制競売' : '競売'}</div><div>「${esc(ns.sq[f.i].name)}」</div>`, 1000); break;
      case 'sold': board.paintTile(ns, f.i); board.flash(f.i); sfx.buy();
        await banner(f.to >= 0 ? `<div class="bn-big">落札！</div><div>${esc(ns.players[f.to].name)}が${yen(f.amt)}で落札${f.cut ? `（銀行手数料 ${yen(f.cut)}）` : ''}</div>` : `<div class="bn-big">入札なし</div><div>銀行が${yen(f.amt)}で買い取りました</div>`, 1400); break;
      case 'stock': stockFx(f); break;
      case 'stockBuy': case 'stockSell': toast(`${esc(ns.players[f.p].name)}: ${esc(ns.areas[f.a].name)}の株を${f.n}株${f.t === 'stockBuy' ? (f.amt ? '購入' : 'ゲット') : '売却'}${f.amt ? `（${yen(f.amt)}）` : ''}${f.forced ? '・90%' : ''}`); if (f.amt) moneyFx(f.p, f.t === 'stockBuy' ? -f.amt : f.amt, '', true); await wait(300 / spd()); break;
      case 'event': await showEvent(f, ns); break;
      case 'card': sfx.coin(); toast(`${esc(ns.players[f.p].name)}は「${esc(CARDS[f.id].name)}」を手に入れた`); if (f.amt) moneyFx(f.p, -f.amt, '', true); await wait(300 / spd()); break;
      case 'uncard': toast(`${esc(ns.players[f.p].name)}は「${esc(CARDS[f.id].name)}」をなくした`); break;
      case 'usecard': sfx.event(); await banner(`<img class="bn-card" src="${IMG.card(f.id)}"><div>${esc(ns.players[f.p].name)}が「${esc(CARDS[f.id].name)}」を使った</div>`, 1000); break;
      case 'msg': await banner(`<div>${esc(f.text)}</div>`, 900); break;
      case 'restock': sfx.coin(); await banner(`<div class="bn-big">カードショップ入荷！</div><div>品ぞろえが変わりました（${RULES.shopEvery}ラウンドごと）</div><div class="bn-cards">${f.cards.map(id => `<span class="${id === f.sale ? 'sale' : ''}"><img src="${IMG.card(id)}"><small>${esc(CARDS[id].name)}${id === f.sale ? '<b>セール</b>' : ''}</small></span>`).join('')}</div>`, 1900, 'gold'); break;
      case 'value': board.paintTile(ns, f.i); board.flash(f.i); break;
      case 'over': break;
    }
  }
  if (curChanged && ns.pend && ns.pend.type === 'pre' && !ns.over) {
    sfx.turn();
    const p = ns.players[ns.cur];
    board.setCur(ns.cur);
    await banner(`<img class="bn-av" src="${IMG.av(p.avatar)}"><div class="bn-big" style="color:${p.color}">${ns.cur === app.me ? 'あなた' : esc(p.name)}の番</div>`, ns.cur === app.me ? 900 : 650, 'turn');
  }
}

// ---- テスト用: 自分の番にパネルの操作部品をランダムにクリックする ----
function fuzzTick() {
  if (!app.fuzz || !app.view || app.view.over) return;
  const P = app.view.pend;
  if (!P || !pendingActors(app.view).includes(app.me)) return;
  const key = P.id + ':' + P.type;
  app.fz = app.fz?.key === key ? app.fz : { key, n: 0, t0: Date.now() };
  app.fz.n++;
  if (app.fz.n > 6) { act(botAction(app.view, app.me)); return; }
  const cf = $('#cf-y'); if (cf && !$('#modal').hidden) { cf.click(); return; }
  if (!$('#modal').hidden && app.curModal && !app.curModal.sticky) app.curModal.close();
  if (Math.random() < 0.1) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  const panel = activePanel();
  panel.querySelectorAll('input[type=range]').forEach(r => { r.value = Math.floor(Math.random() * (+r.max || 1)); r.dispatchEvent(new Event('input')); });
  panel.querySelectorAll('input[type=number]').forEach(r => { r.value = Math.round((+r.min || 0) + Math.random() * ((+r.max || 100) - (+r.min || 0))); });
  const cands = [...panel.querySelectorAll('button:not([disabled]), summary')].filter(b => !b.closest('.locked'));
  const tiles = pickHandler ? pickHandler.opts : [];
  if (tiles.length && Math.random() < 0.4) { pickHandler.onPick(tiles[Math.floor(Math.random() * tiles.length)]); return; }
  if (cands.length) cands[Math.floor(Math.random() * cands.length)].click();
}
setInterval(() => {
  if (app.fuzz && !app.busy) fuzzTick();
  else if (app.fuzz && app.busy && Math.random() < 0.3) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
}, 350);

// 設定による自動応答（銀行通過時の株画面を飛ばす等）
function autoAnswer(s) {
  const P = s.pend;
  if (!P || s.over || P.actor !== app.me || app.autoplay) return;
  if (P.type === 'stock' && P.pass && prefs.skipPassStock) { setTimeout(() => act({ t: 'done' }), 50); return; }
  const p = s.players[app.me];
  const later2 = (a, msg) => { if (app._autoAns === P.id) return; app._autoAns = P.id; if (msg) toast(msg); setTimeout(() => act(a), 600); };
  if (P.type === 'cardshop') {
    const cheapest = Math.min(...E.shopCards(s).map(id => E.cardPrice(s, id)));
    if (p.cards.length >= RULES.maxCards) return later2({ t: 'no' }, 'カードが3枚あるのでカードショップは通過');
    if (p.cash < cheapest) return later2({ t: 'no' }, 'お金が足りないのでカードショップは通過');
  }
  if (P.type === 'stock' && !P.bought) {
    const has = Object.values(p.shares).some(n => n > 0);
    const minPr = Math.min(...Object.keys(s.areas).map(a => E.stockPrice(s, a)));
    if (!has && p.cash < minPr) return later2({ t: 'done' }, '株を買えるお金がないので通過');
  }
}

// ---------------- 演出部品 ----------------
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function pips(n) { return `<div class="pips n${n}">${Array.from({ length: 9 }, (_, k) => `<i class="${PIPS[n].includes(k) ? 'on' : ''}"></i>`).join('')}</div>`; }
function confetti() {
  const layer = document.createElement('div'); layer.className = 'confetti';
  const cols = ['#ff5a5f', '#ffd166', '#3a86ff', '#2ec27e', '#ff9df5', '#ff7a45'];
  for (let i = 0; i < 90; i++) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + '%'; c.style.background = cols[i % cols.length];
    c.style.animationDelay = Math.random() * 1.2 + 's'; c.style.animationDuration = 2.4 + Math.random() * 1.6 + 's';
    c.style.transform = `rotate(${Math.random() * 360}deg)`;
    layer.appendChild(c);
  }
  document.body.appendChild(layer); setTimeout(() => layer.remove(), 5000);
}
async function rollDice(dice, plus = 0) {
  const layer = $('#dice');
  layer.innerHTML = dice.map(() => `<div class="die rolling"></div>`).join('');
  layer.classList.add('on');
  sfx.dice();
  const faces = layer.querySelectorAll('.die');
  const t0 = performance.now(), dur = 650 / spd();
  while (performance.now() - t0 < dur) {
    faces.forEach(f => f.innerHTML = pips(1 + Math.floor(Math.random() * 6)));
    await wait(60);
  }
  faces.forEach((f, k) => { f.innerHTML = pips(dice[k]); f.classList.remove('rolling'); f.classList.add('land'); });
  sfx.diceStop();
  if (dice.length > 1 || plus) layer.insertAdjacentHTML('beforeend', `<div class="die-sum">${plus ? `+${plus}=` : ''}${dice.reduce((a, b) => a + b, 0) + plus}</div>`);
  await wait(550 / spd());
  layer.classList.remove('on');
}
function banner(html, ms = 1000, cls = '') {
  const b = $('#banner');
  b.className = 'banner on ' + cls; b.innerHTML = html;
  return new Promise(r => { setTimeout(() => { b.classList.remove('on'); setTimeout(r, 150); }, ms / spd()); });
}
// キラキラ（店の成長・株価上昇）
function sparkle(i, n = 8) {
  const [x, y] = board.tileCenterPx(i);
  for (let k = 0; k < n; k++) {
    const d = document.createElement('div'); d.className = 'spark';
    const a = Math.PI * 2 * k / n + Math.random() * 0.5, r = 34 + Math.random() * 26;
    d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.setProperty('--dx', Math.cos(a) * r + 'px'); d.style.setProperty('--dy', Math.sin(a) * r - 10 + 'px');
    $('#fxlayer').appendChild(d); setTimeout(() => d.remove(), 900);
  }
}
function arrowAt(i, up) {
  const [x, y] = board.tileCenterPx(i);
  const d = document.createElement('div'); d.className = 'stock-arrow ' + (up ? 'up' : 'down'); d.textContent = up ? '▲' : '▼';
  d.style.left = x + 'px'; d.style.top = y + 'px';
  $('#fxlayer').appendChild(d); setTimeout(() => d.remove(), 1300);
  return d;
}
function floatAt(i, text, kind) {
  const [x, y] = board.tileCenterPx(i);
  const d = document.createElement('div');
  d.className = 'float ' + kind; d.textContent = text;
  d.style.left = x + 'px'; d.style.top = y + 'px';
  $('#fxlayer').appendChild(d);
  setTimeout(() => d.remove(), 1600);
}
function moneyFx(pid, amt, why, silentBoard) {
  if (pid == null || pid < 0 || !amt) return;
  app.dispCash[pid] = (app.dispCash[pid] ?? 0) + amt;
  const card = $(`.pcard[data-p="${pid}"]`);
  if (card) {
    card.querySelector('.pc-cash b').textContent = yen(app.dispCash[pid]);
    const d = document.createElement('div');
    d.className = 'pc-float ' + (amt > 0 ? 'good' : 'bad');
    d.textContent = (amt > 0 ? '+' : '') + yen(amt);
    card.appendChild(d); setTimeout(() => d.remove(), 1500);
  }
  if (!silentBoard && board.disp[pid] != null && Math.abs(amt) > 0) floatAt(board.disp[pid], (amt > 0 ? '+' : '') + shortYen(amt) + (why ? ` ${why}` : ''), amt > 0 ? 'good' : 'bad');
}
function stampFx(pid, m) {
  const card = $(`.pcard[data-p="${pid}"]`);
  const img = card?.querySelector(`.pc-marks img[data-m="${m}"]`);
  if (img) { img.classList.add('lit', 'pop'); setTimeout(() => img.classList.remove('pop'), 800); }
  floatAt(board.disp[pid], `${MARKS.find(x => x.id === m).name}のスタンプ！`, 'gold');
}
function stockFx(f) {
  const A = (app.s || app.view).areas[f.a];
  const up = f.after >= f.before;
  if (f.after === f.before) return;
  // エリアのマスに株価の矢印を順番に浮かべる。株価表の行も光らせる
  A.tiles.forEach((i, k) => setTimeout(() => { const d = arrowAt(i, up); if (up && k % 2 === 0) sparkle(i, 4); }, k * 70));
  const row = $(`#tab-stocks tr[data-a="${f.a}"]`); if (row) { row.classList.remove('flash-up', 'flash-down'); void row.offsetWidth; row.classList.add(up ? 'flash-up' : 'flash-down'); }
  (up ? sfx.stockUp : sfx.stockDown)();
  toast(`<span class="sw" style="background:${A.color}"></span>${esc(A.name)}の株価 ${f.before}万 → <b class="${up ? 'up' : 'down'}">${f.after}万</b>${f.why ? `（${esc(f.why)}）` : ''}`);
}
function showEvent(f, ns) {
  const ev = EVENTS[f.no];
  const good = ev.s > 0;
  (good ? sfx.event : sfx.bad)();
  return new Promise(res0 => {
    let done = false; const res = () => { if (!done) { done = true; res0(); } };
    const m = modal(`<div class="evshow ${good ? 'good' : 'bad'}">
      <div class="evs-no">No.${String(f.no).padStart(2, '0')} <small>${EVENT_GROUPS[Math.floor(f.no / 10)]}</small></div>
      <div class="evs-t">${esc(ev.title)}</div>${ev.e.k === 'card' ? `<img class="evs-card" src="${IMG.card(ev.e.id)}">` : `<img class="evs-card" src="${IMG.evg(Math.floor(f.no / 10))}">`}<div class="evs-d">${esc(ev.text)}</div>
      <div class="evs-who">${esc(ns.players[f.p].name)}のイベント</div>
      <button class="btn primary" data-close>OK</button></div>`, { cls: 'ev', onClose: res });
    setTimeout(() => { if (app.curModal && !$('#modal').hidden && m.box.querySelector('.evshow')) m.close(); res(); }, (f.p === app.me ? 3200 : 2000) / spd());
  });
}
const EMOTES = ['ナイス！', 'やったー', 'うそでしょ…', 'おねがい！', 'ありがとう', 'ごめん', 'はやく〜', 'GG'];
function showEmote(p, k) {
  if (!EMOTES[k]) return;
  bubble(p, EMOTES[k]);
}
function bubble(p, text, ms = 2600) {
  const card = $(`.pcard[data-p="${p}"]`); if (!card) return;
  card.querySelectorAll('.emote').forEach(e => e.remove());
  const d = document.createElement('div'); d.className = 'emote'; d.textContent = text;
  card.appendChild(d); setTimeout(() => d.remove(), ms);
}
// ---- チャット ----
app.chat = [];
function addChat(p, text) {
  const s = app.view; if (!s || !s.players[p]) return;
  app.chat.push({ p, text }); if (app.chat.length > 60) app.chat.shift();
  renderChat();
  bubble(p, text.length > 18 ? text.slice(0, 17) + '…' : text, 4000);
  if (!$('#tab-chat').classList.contains('on') && p !== app.me) $('[data-tab="chat"]').classList.add('unread');
  if (p !== app.me) sfx.click();
}
function renderChat() {
  const s = app.view; if (!s) return;
  const box = $('#chat-log');
  box.innerHTML = app.chat.length ? app.chat.map(m => { const pl = s.players[m.p]; return `<div class="cmsg ${m.p === app.me ? 'me' : ''}" style="--c:${pl.color}"><b>${esc(pl.name)}</b><span>${esc(m.text)}</span></div>`; }).join('') : '<div class="pnote small">まだメッセージはありません</div>';
  box.scrollTop = box.scrollHeight;
}
function sendChat(text) {
  text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!text || app.me < 0) return;
  const msg = { t: 'chat', p: app.me, text };
  if (app.mode === 'guest') app.guest.send(msg); else if (app.host) app.host.broadcast(msg);
  addChat(app.me, text);
}
$('#chat-form').onsubmit = e => { e.preventDefault(); sendChat($('#chat-in').value); $('#chat-in').value = ''; };
$$('#chat-quick [data-q]').forEach(b => b.onclick = () => sendChat(b.dataset.q));
// 待っている間に押しやすいスタンプ（オンラインのとき）
function emoteBar() {
  if (app.mode === 'solo' || app.me < 0) return '';
  return `<div class="emote-bar">${EMOTES.map((t, k) => `<button class="eb" data-em="${k}">${t}</button>`).join('')}</div>`;
}
function wireEmoteBar(root) { root.querySelectorAll('.eb').forEach(b => b.onclick = () => { sendEmote(+b.dataset.em); b.classList.add('sent'); setTimeout(() => b.classList.remove('sent'), 600); }); }

// ---------------- HUD / パネル ----------------
const BASE_TITLE = document.title;
function notifyTurn(s) {
  const mine = s.pend && !s.over && pendingActors(s).includes(app.me);
  if (mine && document.hidden) {
    document.title = s.pend.type === 'auction' ? '【入札してね】' + BASE_TITLE : '【あなたの番】' + BASE_TITLE;
    if (!app._pinged) { app._pinged = true; sfx.turn(); }
  } else if (!document.hidden) { document.title = BASE_TITLE; app._pinged = false; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { document.title = BASE_TITLE; app._pinged = false; } });
function renderAll(s) {
  notifyTurn(s);
  renderHud(s);
  // 競売の入札中は、他の人の入札で自分の入力欄を作り直さない
  const P = s.pend;
  const key = P ? `${P.id}:${P.type}:${P.type === 'auction' ? (P.actors.includes(app.me) && !(app.me in P.bids)) : P.actor}` : 'none';
  if (!(P && P.type === 'auction' && key === app._panelKey)) {
    const mine = !!(P && pendingActors(s).includes(app.me));
    const big = !!(P && !s.over && !app.autoplay && BIG.has(P.type) && mine);
    const watch = !!(P && !s.over && !mine && WATCH.has(P.type) && P.actor >= 0 && app._watchClosed !== P.id);
    $('#bigpop').hidden = !(big || watch);
    $('#bigpop').classList.remove('peeking');
    $('#bigpop').classList.toggle('auc', !!(P && P.type === 'auction'));
    $('#bigpop').classList.toggle('watch', watch);
    $('#bigpop-box').innerHTML = '';
    if (big) {
      renderPanel($('#bigpop-box'), s, app.me, panelCtx);
      $('#panel').innerHTML = `<div class="wait"><div class="wait-t">画面中央で選んでください</div><button class="btn" id="bp-reopen">選択画面を開く</button></div>`;
      $('#bp-reopen').onclick = () => $('#bigpop').classList.remove('peeking');
      wirePeek(P);
    } else {
      renderPanel($('#panel'), s, app.me, panelCtx);
      if (watch) {
        renderWatch($('#bigpop-box'), s, P);
        $('#bigpop-box').querySelector('[data-close]')?.addEventListener('click', () => { app._watchClosed = P.id; $('#bigpop').hidden = true; });
        if (app._peek && app._peek.id === P.id) showPeek(P.actor, app._peek.k);
      }
    }
  }
  app._panelKey = key;
  const wt = $('#panel .wait');
  if (wt && !wt.querySelector('.emote-bar') && !$('#panel .wait #bp-reopen')) { wt.insertAdjacentHTML('beforeend', emoteBar()); wireEmoteBar(wt); }
  const wb = $('#bigpop.watch #bigpop-box');
  if (wb && !$('#bigpop').hidden && !wb.querySelector('.emote-bar')) { wb.insertAdjacentHTML('beforeend', emoteBar()); wireEmoteBar(wb); }
  setLocked(false);
  renderTabs(s);
  board.setCur(s.cur);
  $('#round').innerHTML = `<b>${s.round}</b>ラウンド<br><small>目標 ${yen(s.target)}</small>`;
}
function renderHud(s) {
  $('#players').innerHTML = s.players.map((p, i) => {
    const tot = E.total(s, i);
    const pct = Math.max(0, Math.min(100, tot / s.target * 100));
    const badges = [];
    if (p.closedLeft > 0) badges.push('<span class="bd gray">休業</span>');
    if (p.skip) badges.push('<span class="bd gray">お休み</span>');
    if (p.snail) badges.push('<span class="bd purple">のろのろ</span>');
    if (p.boost) badges.push('<span class="bd gold">売上1.5倍</span>');
    if (p.coupon) badges.push('<span class="bd green">半額</span>');
    if (app.mode === 'host' && isOffline(i)) badges.push('<span class="bd red">切断</span>');
    if (p.bot) badges.push('<span class="bd">CPU</span>');
    if (i === app.me && app.autoplay) badges.push('<span class="bd gold">おまかせ中</span>');
    return `<div class="pcard ${i === s.cur ? 'cur' : ''} ${i === app.me ? 'me' : ''}" data-p="${i}" style="--c:${p.color}">
      <div class="pc-av"><img src="${IMG.av(p.avatar)}"><span class="pc-lv">Lv${p.level}</span></div>
      <div class="pc-main">
        <div class="pc-name">${esc(p.name)}${i === app.me ? '<small>あなた</small>' : ''} ${badges.join('')}</div>
        <div class="pc-cash">現金 <b>${yen(app.dispCash[i] ?? p.cash)}</b></div>
        <div class="pc-tot">総資産 <b>${yen(tot)}</b></div>
        <div class="pc-bar"><i style="width:${pct}%"></i></div>
        <div class="pc-row"><span class="pc-marks">${MARKS.map(m => `<img data-m="${m.id}" class="${p.marks[m.id] ? 'lit' : ''}" src="${IMG.mark(m.id)}" title="${m.name}">`).join('')}</span>
        <span class="pc-cards">${p.cards.map(id => `<img src="${IMG.card(id)}" title="${esc(CARDS[id].name)}">`).join('')}${'<i></i>'.repeat(3 - p.cards.length)}</span></div>
      </div></div>`;
  }).join('');
  $$('.pcard').forEach(c => c.addEventListener('click', () => playerInfo(+c.dataset.p)));
}
function renderTabs(s) {
  // 株価
  const me = app.me;
  $('#tab-stocks').innerHTML = `<table class="stt"><tr><th>エリア</th><th>株価</th>${s.players.map(p => `<th><img class="mini-av" src="${IMG.av(p.avatar)}" style="--c:${p.color}"></th>`).join('')}</tr>
    ${Object.keys(s.areas).map(a => {
      const A = s.areas[a], pr = E.stockPrice(s, a), lp = app.lastPrice[a] ?? pr;
      const d = pr - lp;
      return `<tr data-a="${a}"><td><span class="sw" style="background:${A.color}"></span>${esc(A.name)}<div class="sc-own">${A.tiles.map(i => `<i class="dot" style="background:${s.sq[i].owner >= 0 ? s.players[s.sq[i].owner].color : '#ddd'}"></i>`).join('')}</div></td>
        <td class="num">${pr}万${d ? `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>` : ''}${spark(s, a, A.color)}</td>
        ${s.players.map((p, i) => `<td class="num ${i === me ? 'mine' : ''}">${p.shares[a] || ''}</td>`).join('')}</tr>`;
    }).join('')}</table><div class="pnote small">株価 = エリアの店価格の合計に比例。10株以上の売買で±7%。配当は1株4%・最大20%</div>`;
  // ログ
  $('#tab-log').innerHTML = `<ul class="log">${s.log.slice(-60).reverse().map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
  // 順位
  const R = s.players.map(p => ({ p, t: E.total(s, p.i) })).sort((a, b) => b.t - a.t);
  $('#tab-rank').innerHTML = R.map((r, k) => `<div class="rk" style="--c:${r.p.color}"><b class="rk-n">${k + 1}</b><img src="${IMG.av(r.p.avatar)}"><div><div>${esc(r.p.name)}</div>
    <div class="small">現金 ${yen(r.p.cash)} ・ 株 ${yen(E.stockValue(s, r.p.i))} ・ 店 ${yen(E.shopValue(s, r.p.i))}</div></div><b class="rk-t">${yen(r.t)}</b></div>`).join('');
  // 株価の差分基準は手番が変わったときだけ更新
  if (app._lpTurn !== s.turn) { app._lpTurn = s.turn; app._lpPrev = app._lpNow || app.lastPrice; app._lpNow = Object.fromEntries(Object.keys(s.areas).map(a => [a, E.stockPrice(s, a)])); app.lastPrice = app._lpPrev; }
}
$$('.tabs button').forEach(b => b.onclick = () => {
  if (b.dataset.tab === 'chat') { b.classList.remove('unread'); setTimeout(() => { renderChat(); $('#chat-in').focus(); }, 0); }
  $$('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  $$('.tabpane').forEach(x => x.classList.toggle('on', x.id === 'tab-' + b.dataset.tab));
});

function spark(s, a, col) {
  const H = (s.phist || []).map(r => r[a]).filter(v => v != null).concat([E.stockPrice(s, a)]);
  if (H.length < 3) return '';
  const max = Math.max(...H), min = Math.min(...H), W = 56, Ht = 16;
  const pts = H.map((v, k) => `${(W * k / (H.length - 1)).toFixed(1)},${(Ht - 2 - (Ht - 4) * (v - min) / (max - min || 1)).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${Ht}"><polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round"/></svg>`;
}
function playerInfo(pid) {
  const s = app.view; const p = s.players[pid];
  const props = s.sq.filter(o => o.owner === pid);
  const m = modal(`<div class="pinfo"><div class="pi-head" style="--c:${p.color}"><img src="${IMG.av(p.avatar)}"><div><h3>${esc(p.name)} <small>Lv${p.level}</small></h3>
    <div>総資産 <b>${yen(E.total(s, pid))}</b>（現金 ${yen(p.cash)} ・ 株 ${yen(E.stockValue(s, pid))} ・ 店 ${yen(E.shopValue(s, pid))}）</div>
    <div class="small">次のサラリー ${yen(E.salary(s, pid))}</div></div></div>
    <h4>物件（${props.length}）</h4><div class="pi-props">${props.map(o => `<div class="pi-prop" style="--ac:${s.areas[o.area].color}"><b>${esc(o.name)}</b><span>${yen(o.value)} / 買い物料 ${yen(E.rentOf(s, o.i))}</span></div>`).join('') || '<div class="small">なし</div>'}</div>
    <h4>カード</h4><div>${p.cards.map(id => `<span class="chip">${esc(CARDS[id].name)}</span>`).join('') || '<span class="small">なし</span>'}</div>
    ${pid === app.me && app.mode !== 'solo' ? `<h4>スタンプを送る</h4><div class="chips">${EMOTES.map((e, k) => `<button class="chip" data-em="${k}">${e}</button>`).join('')}</div>` : ''}
    <div class="pbtns"><button class="btn" data-close>閉じる</button></div></div>`);
  m.box.querySelectorAll('[data-em]').forEach(b => b.onclick = () => { sendEmote(+b.dataset.em); m.close(); });
}
// 選択中のカード（イベント・カードショップ）を他の人に見せる
function sendPeek(k) {
  const P = app.view?.pend; if (!P) return;
  if (app._peekSent === P.id + ':' + k) return; app._peekSent = P.id + ':' + k;
  const msg = { t: 'peek', p: app.me, k, id: P.id };
  if (app.mode === 'guest') app.guest.send(msg); else if (app.host) app.host.broadcast(msg);
}
function wirePeek(P) {
  if (!WATCH.has(P.type)) return;
  $('#bigpop-box').querySelectorAll('.evcard, .ccard').forEach((b, k) => {
    b.addEventListener('mouseenter', () => sendPeek(k));
    b.addEventListener('focus', () => sendPeek(k));
  });
}
function showPeek(p, k, id) {
  if (id != null) app._peek = { id, k };
  const box = $('#bigpop-box');
  if ($('#bigpop').hidden || !$('#bigpop').classList.contains('watch')) return;
  box.querySelectorAll('[data-wk]').forEach(c => c.classList.toggle('peek', +c.dataset.wk === k));
}
function sendEmote(k) {
  const msg = { t: 'emote', p: app.me, k };
  if (app.mode === 'guest') app.guest.send(msg); else if (app.host) { app.host.broadcast(msg); }
  showEmote(app.me, k);
}

// パネルからボードを操作するための道具
let pickHandler = null;
const prefs = LS.get('prefs', { skipPassStock: false });
const panelCtx = {
  act, prefs,
  setPref(k, v) { prefs[k] = v; LS.set('prefs', prefs); },
  confirm: confirmBox,
  clearPick() { pickHandler = null; board.hilite([]); board.focus([]); board.svg.classList.remove('picking'); },
  toast,
  focusArea(a, sel = null) { board.focus(a && app.view?.areas[a] ? app.view.areas[a].tiles : [], sel); },
  pickTiles(opts, onPick, onHover, arrows) {
    pickHandler = { opts, onPick, onHover };
    board.svg.classList.add('picking');
    board.hilite(opts.map(i => ({ i, c: arrows ? 'arrow' : '' })), 'hl');
  },
  previewDir(j) {
    const s = app.view; const P = s.pend;
    if (!P || P.type !== 'dir') return;
    const base = P.opts.map(i => ({ i, c: 'arrow' }));
    if (j == null) { board.hilite(base, 'hl'); return; }
    const ends = reachable(s, j, s.players[P.actor].pos, P.left - 1);
    board.hilite([...base, ...[...ends].map(i => {
      const o = s.sq[i];
      let label = '', c = 'end';
      if ((o.t === 'shop' || o.t === 'lot') && o.owner >= 0 && o.owner !== P.actor) {
        const r = E.rentOf(s, i, P.actor);
        if (o.b === 'realty') label = '休業';
        else if (o.b === 'shrine') label = '資産10%';
        else if (r > 0) label = '-' + shortYen(r);
        c = 'end danger';
      } else if ((o.t === 'shop' || o.t === 'lot') && o.owner < 0) label = '空き';
      else if (o.t === 'bank') label = '銀行';
      return { i, c, label };
    })], 'hl');
  },
  startCountdown(root) {
    clearInterval(app.cdTimer);
    const end = app.mode === 'guest' ? Date.now() + RULES.bidSeconds * 1000 : (app.aucDeadline || Date.now() + RULES.bidSeconds * 1000);
    if (app.mode === 'guest' && app.view?.pend?.id !== app.cdFor) { app.cdFor = app.view?.pend?.id; app.cdEnd = end; }
    const deadline = app.mode === 'guest' ? app.cdEnd : end;
    const tick = () => { const el = root.querySelector('[data-cd]'); if (!el) { clearInterval(app.cdTimer); return; } el.textContent = Math.max(0, Math.ceil((deadline - Date.now()) / 1000)); };
    tick(); app.cdTimer = setInterval(tick, 250);
  },
};
function reachable(s, first, from, left) {
  const out = new Set();
  const go = (pos, pv, n) => { if (n === 0) { out.add(pos); return; } let o = s.adj[pos].filter(j => j !== pv); if (!o.length) o = s.adj[pos]; for (const j of o) go(j, pos, n - 1); };
  go(first, from, left);
  return out;
}
// ボードのクリック・ホバー
board.svg.addEventListener('click', e => {
  if (board.dragged) { board.dragged = false; return; } // ドラッグで動かしたときはクリック扱いしない
  const t = e.target.closest('.tile'); if (!t) return;
  const i = +t.dataset.i;
  if (pickHandler && pickHandler.opts.includes(i)) { const h = pickHandler; h.onPick(i); return; }
  tileInfo(i);
});
board.svg.addEventListener('mousemove', e => {
  const t = e.target.closest('.tile');
  const i = t ? +t.dataset.i : null;
  if (i === app._hov) return; app._hov = i;
  if (pickHandler?.onHover) pickHandler.onHover(i != null && pickHandler.opts.includes(i) ? i : null);
  showTip(i, e);
});
board.svg.addEventListener('mouseleave', () => { app._hov = null; $('#tip').hidden = true; if (pickHandler?.onHover) pickHandler.onHover(null); });

function tileText(s, i) {
  const o = s.sq[i];
  if (o.t === 'shop' || o.t === 'lot') {
    const A = s.areas[o.area];
    const own = o.owner >= 0 ? s.players[o.owner] : null;
    let t = `<div class="tip-h" style="--ac:${A.color}">${esc(o.name)}<small>${esc(A.name)}</small></div>`;
    if (o.t === 'lot' && !o.b) return t + `<div>空き地（コンビニ ${yen(E.convCost(o))}、ほか ${yen(200)}）</div>`;
    t += `<div>店価格 <b>${yen(o.value)}</b>${own ? ` ・ 持ち主 <b style="color:${own.color}">${esc(own.name)}</b>` : ''}</div>`;
    if (own) {
      if (E.isShopLike(o)) t += `<div>買い物料 <b>${yen(E.rentOf(s, i))}</b> ・ 増資上限 ${yen(E.maxValue(s, i))}</div><div>5倍買い ${yen(o.value * 5)}</div>`;
      else t += `<div>${esc(BUILDINGS[o.b].name)}：他人が止まると ${esc(BUILDINGS[o.b].other)}</div><div class="small">持ち主が止まると ${esc(BUILDINGS[o.b].own)}</div>`;
    }
    t += `<div class="small">エリア株価 ${E.stockPrice(s, o.area)}万 ・ ${A.tiles.length}軒中 ${own ? E.ownedInArea(s, o.area, o.owner) : 0}軒所有</div>`;
    return t;
  }
  const D = {
    bank: 'スタンプ4つで来るとサラリー。株の売買ができる。目標金額で着けば勝ち！',
    check: '通るとスタンプ。止まるとイベントも。',
    event: '止まるとイベント（3枚から1枚）。',
    warp: '同じ色の輪のワープへ1歩で移動。',
    cardshop: '止まるとカードを買える（品ぞろえは5ラウンドごとに入れ替え）。',
    stockshop: '止まると株の売買ができる。',
    lucky: '止まるとサラリーの10〜25%のボーナス。',
  };
  return `<div class="tip-h">${esc(tileName(s, i))}</div><div>${D[o.t] || ''}</div>`;
}
function showTip(i, e) {
  const tip = $('#tip');
  if (i == null || !app.view) { tip.hidden = true; return; }
  tip.innerHTML = tileText(app.view, i);
  tip.hidden = false;
  const r = $('#board-wrap').getBoundingClientRect();
  let x = e.clientX + 16, y = e.clientY + 16;
  if (x + 260 > innerWidth) x = e.clientX - 270;
  if (y + 140 > innerHeight) y = e.clientY - 150;
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
}
function tileInfo(i) {
  if (!app.view) return;
  modal(`<div class="cf">${tileText(app.view, i)}<div class="pbtns"><button class="btn" data-close>閉じる</button></div></div>`);
}

// ---------------- 結果 ----------------
// 総資産の推移グラフ（ラウンドごと）
function historyChart(s) {
  const H = s.hist || [];
  if (H.length < 2) return '';
  const W = 440, Ht = 170, L = 46, R = 10, T = 10, B = 22;
  const all = H.flat().concat([s.target, 0]);
  const max = Math.max(...all), min = Math.min(...all);
  const x = k => L + (W - L - R) * k / (H.length - 1);
  const y = v => T + (Ht - T - B) * (1 - (v - min) / (max - min || 1));
  const grid = [0, s.target / 2, s.target].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="ch-grid${v === s.target ? ' tgt' : ''}"/><text x="${L - 4}" y="${y(v) + 4}" class="ch-yl">${shortYen(Math.round(v))}</text>`).join('');
  const lines = s.players.map((p, i) => {
    const pts = H.map((row, k) => `${x(k).toFixed(1)},${y(row[i]).toFixed(1)}`).join(' ');
    const last = H[H.length - 1][i];
    return `<polyline points="${pts}" fill="none" stroke="${p.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${x(H.length - 1)}" cy="${y(last)}" r="5" fill="${p.color}" stroke="#fff" stroke-width="2"/>`;
  }).join('');
  return `<div class="chart"><div class="ch-t">総資産の推移 <small>点線は目標金額</small></div>
    <svg viewBox="0 0 ${W} ${Ht}" class="ch">${grid}${lines}<text x="${L}" y="${Ht - 4}" class="ch-xl">1R</text><text x="${W - R}" y="${Ht - 4}" class="ch-xl" text-anchor="end">${H.length - 1}R</text></svg></div>`;
}
// 表彰
function awards(s) {
  const st = s.stats; if (!st) return '';
  const best = (k) => { let b = -1, v = 0; st.forEach((x, i) => { if (x[k] > v) { v = x[k]; b = i; } }); return b >= 0 ? { i: b, v } : null; };
  const A = [
    ['rentGot', '大家さん賞', v => `買い物料を ${yen(v)} 受け取った`],
    ['invest', '投資家賞', v => `合計 ${yen(v)} 増資した`],
    ['maxRent', '痛恨の一撃賞', v => `一度に ${yen(v)} 払った`],
    ['rentPaid', '太っ腹賞', v => `買い物料を ${yen(v)} 払った`],
    ['fivex', '買収王', v => `5倍買い ${v}回`],
  ].map(([k, n, f]) => { const b = best(k); return b ? { n, p: s.players[b.i], t: f(b.v) } : null; }).filter(Boolean).slice(0, 4);
  return `<div class="awards">${A.map(a => `<div class="aw" style="--c:${a.p.color}"><img src="${IMG.av(a.p.avatar)}"><div><b>${a.n}</b><span>${esc(a.p.name)}：${a.t}</span></div></div>`).join('')}</div>`;
}
function showResults(s) {
  clearLater(app.botTimer);
  if (app.mode === 'host') LS.del('hostsave');
  if (app.mode === 'solo') LS.del('solosave');
  const why = s.over.reason === 'target' ? `${esc(s.players[s.over.p].name)}が目標金額を達成して銀行に到着！` : `${esc(s.players[s.over.p].name)}の総資産がマイナスになりました`;
  sfx.win();
  confetti();
  setTimeout(() => {
    modal(`<div class="result"><img class="trophy" src="assets/img/trophy.webp"><h2>ゲーム終了</h2><p>${why}</p>
      <div class="rlist">${s.over.ranking.map((r, k) => { const p = s.players[r.i]; return `<div class="rrow r${k + 1}" style="--c:${p.color}"><b class="rr-n">${k + 1}位</b><img src="${IMG.av(p.avatar)}"><span class="rr-name">${esc(p.name)}${k === 0 && s.over.reason === 'target' ? '<span class="goal-badge">目標達成</span>' : ''}${s.over.reason === 'bankrupt' && r.i === s.over.p ? '<span class="goal-badge bad">破産</span>' : ''}</span><b class="rr-t">${yen(r.total)}</b></div>`; }).join('')}</div>
      ${historyChart(s)}${awards(s)}
      <div class="small">${s.round}ラウンド ・ ${s.turn}ターン</div>
      <div class="pbtns">${app.mode !== 'guest' ? '<button class="btn primary" id="rs-again">もう一度（ロビーへ）</button>' : ''}<button class="btn" id="rs-title">タイトルへ</button></div></div>`, { sticky: true, cls: 'res wide' });
    $('#rs-title').onclick = () => { $('#modal').hidden = true; leaveToTitle(); };
    const ag = $('#rs-again');
    if (ag) ag.onclick = () => {
      $('#modal').hidden = true;
      app.s = app.view = null; app.queue = [];
      if (app.host) app.host.broadcast({ t: 'lobby', lobby: app.lobby });
      renderLobby(); show('scr-lobby');
    };
  }, 900 / spd());
}

// ---------------- 初回の案内 ----------------
const TUTORIAL = [
  { img: 'assets/img/c_double.webp', t: 'サイコロで進もう', d: '分かれ道では好きな方へ。マウスを乗せると止まれるマスが光ります。' },
  { img: 'assets/img/m_sun.webp', t: 'スタンプを集めて銀行へ', d: '4つのスタンプを集めて銀行に着くと、サラリーをもらってレベルアップ。' },
  { img: 'assets/img/a_hidamari_a.webp', t: 'お店を買って増資', d: '同じエリアの店を集めるほど買い物料が跳ね上がる。株を買ってから増資すると大もうけ！' },
  { img: 'assets/img/trophy.webp', t: '目標金額で銀行にゴール', d: '目標金額を持って銀行に着いたら勝ち。だれかの総資産がマイナスになったら、そこで順位が決まります。' },
];
function showTutorial(force) {
  if (!force && LS.get('tutorialDone', false)) return;
  let k = 0;
  const draw = () => {
    const T = TUTORIAL[k];
    const m = modal(`<div class="tut"><img src="${T.img}"><div class="tut-n">${k + 1} / ${TUTORIAL.length}</div><h3>${T.t}</h3><p>${T.d}</p>
      <div class="tut-dots">${TUTORIAL.map((_, j) => `<i class="${j === k ? 'on' : ''}"></i>`).join('')}</div>
      <div class="pbtns"><button class="btn" id="tut-skip">とばす</button><button class="btn primary" id="tut-next">${k < TUTORIAL.length - 1 ? 'つぎへ' : 'はじめる！'}</button></div></div>`);
    $('#tut-skip').onclick = () => { LS.set('tutorialDone', true); m.close(); };
    $('#tut-next').onclick = () => { if (++k >= TUTORIAL.length) { LS.set('tutorialDone', true); m.close(); } else draw(); };
  };
  draw();
}

// ---------------- ルール説明 ----------------
function showRules() {
  modal(`<div class="rules"><h2>あそびかた</h2>
  <ol>
  <li><b>移動</b>：サイコロの目だけ進む。分かれ道は好きな方へ（来た道は戻れない）。</li>
  <li><b>サラリー</b>：4つのスタンプを集めて銀行に着くともらえて、レベルアップ。</li>
  <li><b>お店</b>：空いている店に止まると買える。同じエリアを集めるほど買い物料と増資の上限が上がる。</li>
  <li><b>買い物料</b>：他人の店に止まると払う。そのエリアの株主には配当が出る。</li>
  <li><b>増資</b>：自分の店に止まると、好きな自分の店に増資できる。</li>
  <li><b>株</b>：株屋と銀行で売買（銀行は通過でもOK）。10株以上の売買で株価が±7%動く。</li>
  <li><b>5倍買い</b>：他人の店に止まったら、店価格の5倍で奪える。</li>
  <li><b>空き地</b>：7種類の建物を建てられる。手番の最初に1回だけ改築できる。</li>
  <li><b>イベント</b>：イベントマスか、スタンプのマスに止まると3枚から1枚選ぶ。</li>
  <li><b>カード</b>：最大3枚、1ターン1枚。ショップの品ぞろえは5ラウンドごとに変わる。</li>
  <li><b>お金が足りない</b>：株を90%で売り、まだ足りなければ店が競売に。</li>
  <li><b>自主競売</b>：手番の最初に自分の店を競売に出せる（手数料なし）。</li>
  <li><b>使えるお金</b>：買う・増資・5倍買いは「現金＋株の90%」まで。</li>
  <li><b>勝利</b>：目標金額で銀行に着いたら勝ち。だれかの総資産がマイナスになったら、そこで順位決定。</li>
  </ol>
  <p class="small">株価・配当・増資上限・5倍買いの配分などは「いただきストリート」のルールを参考にしています。店名・イベント・建物はオリジナルです。</p>
  <div class="pbtns"><button class="btn primary" data-close>OK</button></div></div>`, { cls: 'wide' });
}

// ---------------- メニュー ----------------
$('#btn-help').onclick = showRules;
function syncQuickBtns() {
  $('#btn-auto').classList.toggle('on', !!app.autoplay);
  $('#btn-speed').classList.toggle('on', app.speed === 'fast');
  $('#btn-speed').title = app.speed === 'fast' ? '演出: はやい（クリックでふつう）' : '演出: ふつう（クリックではやい）';
}
$('#btn-auto').onclick = () => {
  app.autoplay = !app.autoplay;
  toast(app.autoplay ? 'おまかせON：あなたの番はCPUが操作します（もう一度押すと戻ります）' : 'おまかせOFF：自分で操作します', 3000);
  syncQuickBtns();
  if (app.view && !app.busy) { app._panelKey = null; renderAll(app.view); } else if (app.view) renderHud(app.view);
  if (app.mode === 'guest') pump(); else scheduleBots();
};
$('#btn-speed').onclick = () => { app.speed = app.speed === 'fast' ? 'normal' : 'fast'; LS.set('speed', app.speed); syncQuickBtns(); toast(app.speed === 'fast' ? '演出: はやい' : '演出: ふつう'); };
$('#btn-emote').onclick = e => {
  e.stopPropagation();
  const pop = $('#emote-pop');
  pop.innerHTML = EMOTES.map((t, k) => `<button class="chip" data-em="${k}">${t}</button>`).join('');
  pop.hidden = !pop.hidden;
  pop.querySelectorAll('[data-em]').forEach(b => b.onclick = () => { sendEmote(+b.dataset.em); pop.hidden = true; });
};
document.addEventListener('click', e => { if (!e.target.closest('.emote-wrap')) $('#emote-pop').hidden = true; });
$('#btn-sound').onclick = () => { const on = audio.toggle(); $('#btn-sound').classList.toggle('off', !on); toast(on ? '音 ON' : '音 OFF'); };
$('#btn-menu').onclick = () => {
  const m = modal(`<div class="cf"><h3>メニュー</h3>
    <label class="frm">演出の速さ <span class="seg" id="mn-speed"><button data-v="normal">ふつう</button><button data-v="fast">はやい</button></span></label>
    <label class="frm">音量 <input type="range" id="mn-vol" min="0" max="1" step="0.05" value="${audio.vol}"></label>
    <label class="frm"><input type="checkbox" id="mn-bgm" ${audio.bgm ? 'checked' : ''}> BGM</label>
    <label class="frm">画面の明るさ <span class="seg" id="mn-theme"><button data-v="bright">あかるい</button><button data-v="soft">やさしい</button><button data-v="dark">ダーク</button></span></label>
    ${app.mode === 'host' && app.code ? `<p>部屋コード <b>${app.code}</b></p>` : ''}
    <div class="pbtns"><button class="btn" data-close>閉じる</button><button class="btn danger" id="mn-quit">タイトルへ戻る</button></div></div>`);
  const seg = $('#mn-speed');
  const upd = () => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === app.speed));
  seg.querySelectorAll('button').forEach(b => b.onclick = e => { e.preventDefault(); app.speed = b.dataset.v; LS.set('speed', app.speed); upd(); });
  upd();
  const tseg = $('#mn-theme');
  const tupd = () => tseg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === app.theme));
  tseg.querySelectorAll('button').forEach(b => b.onclick = e => { e.preventDefault(); setTheme(b.dataset.v); tupd(); });
  tupd();
  $('#mn-vol').oninput = e => audio.setVol(+e.target.value);
  $('#mn-bgm').onchange = e => audio.setBgm(e.target.checked);
  $('#mn-quit').onclick = () => confirmBox('タイトルに戻りますか？' + (app.mode === 'host' ? '<br>（ホストが抜けるとゲームが止まります。「前回の続きから」で再開できます）' : ''), () => { m.close(); leaveToTitle(); });
};
document.addEventListener('keydown', e => {
  if (e.target.matches?.('input, textarea')) return;
  if (e.key === 'Escape' && !$('#modal').hidden && app.curModal && !app.curModal.sticky) { app.curModal.close(); return; }
  const modalOpen = !$('#modal').hidden;
  const panel = activePanel(), locked = panel.classList.contains('locked');
  // Space: サイコロ（とポップアップのOK） / Enter: 決定ボタン
  if (e.code === 'Space' || e.key === 'Enter') {
    const b = modalOpen ? $('#modal-box .btn.primary:not([disabled])')
      : locked ? null
      : e.code === 'Space' ? panel.querySelector('#btn-roll')
      : (panel.querySelector('#btn-roll') || panel.querySelector('.btn.primary:not([disabled])'));
    if (b) { e.preventDefault(); b.click(); }
    return;
  }
  if (modalOpen || locked) return;
  // 1〜3: イベントのカード / 選択肢
  if (/^[1-9]$/.test(e.key)) {
    const cards = panel.querySelectorAll('.evcard, .bcard:not([disabled]), .ccard:not([disabled])');
    const b = cards[+e.key - 1]; if (b) { e.preventDefault(); b.click(); }
    return;
  }
  // 矢印キー: 分かれ道の方向
  const DIR = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  const P = app.view?.pend;
  if (DIR && P?.type === 'dir' && P.actor === app.me) {
    const me = app.view.players[app.me].pos, a = app.view.sq[me];
    const to = P.opts.find(j => { const o = app.view.sq[j]; return Math.sign(o.x - a.x) === DIR[0] && Math.sign(o.y - a.y) === DIR[1]; });
    if (to != null) { e.preventDefault(); act({ t: 'dir', to }); }
  }
});

// 画面の明るさ（標準は目にやさしい落ち着いた色）
function setTheme(v) {
  app.theme = ['bright', 'soft', 'dark'].includes(v) ? v : 'soft';
  LS.set('theme', app.theme);
  document.documentElement.classList.toggle('theme-bright', app.theme === 'bright');
  document.documentElement.classList.toggle('theme-dark', app.theme === 'dark');
}
setTheme(LS.get('theme', 'soft'));

// ソロの途中再開
(() => {
  initTitle();
  const ss = LS.get('solosave', null);
  if (ss && ss.s && !ss.s.over) {
    const b = $('#btn-resume');
    b.hidden = false; b.textContent = '前回の続きから（ひとり）';
    b.onclick = () => { audio.unlock(); app.mode = 'solo'; app.lobby = ss.lobby; app.s = ss.s; app.me = 0; app.token = ss.s.seatTokens[0]; sessionStorage.setItem('okuman.tok', app.token); beginGameView(app.s); publish([]); };
  }
})();
// デバッグ用
window.__ok = { app, E, board, botAction, audio, render: () => renderAll(app.view), results: () => showResults(app.view), setFuzz(v) { app.fuzz = v; }, setAuto(v) { app.autoplay = v; if (app.mode === 'guest') pump(); else scheduleBots(); } };
