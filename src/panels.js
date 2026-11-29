// 右側の操作パネル（入力待ちの種類ごと）
import { RULES, BUILDINGS, CARDS, MARKS, LIVE_FEES, RENT_MULT, rentRate } from './data.js';
import { EVENT_GROUPS } from './events.js';
import * as E from './engine.js';
import { IMG, yen, shortYen } from './view.js';

const h = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; };
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DIRS = (s, from, to) => {
  const a = s.sq[from], b = s.sq[to];
  return b.x > a.x ? '→ 右' : b.x < a.x ? '← 左' : b.y > a.y ? '↓ 下' : '↑ 上';
};

export function waitingText(s) {
  const P = s.pend; if (!P) return '';
  const nm = P.actor >= 0 ? s.players[P.actor].name : '';
  const T = {
    pre: `${nm}の番です`, dir: `${nm}が進む道を選んでいます`, buy: `${nm}がお店を買うか考え中`,
    build: `${nm}が空き地に建てる物を考え中`, invest: `${nm}が増資を考え中`, fivex: `${nm}が5倍買いを考え中`,
    stock: `${nm}が株を売買中`, cardshop: `${nm}がカードショップで買い物中`, event: `${nm}がイベントを選んでいます`,
    liquidate: `${nm}が株を売ってお金を作っています`, forceSell: `${nm}が競売に出す店を選んでいます`,
    auction: '競売の入札待ち', warp: `${nm}がヘリの行き先を選んでいます`, warpPick: `${nm}が行き先を選んでいます`,
    liveUp: `${nm}がライブハウスを考え中`, realty: `${nm}が不動産屋で物件を探しています`, rebuild: `${nm}が改築を考え中`,
    freeInvest: `${nm}が増資する店を選んでいます`, areaPick: `${nm}がエリアを選んでいます`, react: `${nm}がカードを使うか考え中`,
  };
  return T[P.type] || '考え中…';
}

export function renderPanel(root, s, me, ctx) {
  root.innerHTML = '';
  ctx.clearPick();
  if (!s || s.over) return;
  const P = s.pend;
  if (!P) return;
  const mine = P.type === 'auction' ? P.actors.includes(me) && !(me in P.bids) : P.actor === me;
  if (!mine) {
    const who = P.actor >= 0 ? s.players[P.actor] : null;
    root.appendChild(h(`<div class="wait">
      ${who ? `<img class="wait-av" src="${IMG.av(who.avatar)}" style="--c:${who.color}">` : ''}
      <div class="wait-t">${esc(waitingText(s))}<span class="dots"><i></i><i></i><i></i></span></div>
      ${P.type === 'auction' ? auctionInfo(s, P) : ''}
    </div>`));
    if (P.type === 'auction') ctx.startCountdown(root);
    return;
  }
  const f = PANELS[P.type];
  if (f) f(root, s, me, P, ctx);
  else root.appendChild(h(`<div>未対応: ${P.type}</div>`));
}

// 他人がイベント・カードショップで選んでいる様子（操作はできない）
export function renderWatch(root, s, P) {
  const who = s.players[P.actor];
  const av = `<img class="watch-av" src="${IMG.av(who.avatar)}" style="--c:${who.color}">`;
  if (P.type === 'event') {
    root.appendChild(h(`<div>${head(`${av}${esc(who.name)}がイベントを選んでいます`)}
      <div class="evpick">${P.opts.map((no, k) => `<div class="evcard" data-wk="${k}"><img class="ev-img" src="${IMG.evg(Math.floor(no / 10))}" alt=""><span class="ev-no">No.${Math.floor(no / 10)}<i>X</i></span><span class="ev-g">${EVENT_GROUPS[Math.floor(no / 10)]}</span></div>`).join('')}</div>
      <div class="pbtns"><button class="btn" data-close>閉じる</button></div></div>`));
  } else {
    const p = who;
    root.appendChild(h(`<div>${head(`${av}${esc(who.name)}がカードショップで買い物中`, `所持 ${p.cards.length}/${RULES.maxCards}枚 ・ 現金 ${yen(p.cash)}`)}
      <div class="cgrid">${E.shopCards(s).map((id, k) => { const c = CARDS[id], pr = E.cardPrice(s, id); return `<div class="ccard ${s.shop?.sale === id ? 'sale' : ''} ${c.rare ? 'rare' : ''}" data-wk="${k}">
        ${s.shop?.sale === id ? '<span class="cc-tag">セール</span>' : c.rare ? '<span class="cc-tag r">めずらしい</span>' : ''}<img src="${IMG.card(id)}"><div class="cc-n">${c.name}</div><div class="cc-d">${c.desc}</div><div class="cc-p">${yen(pr)}</div></div>`; }).join('')}</div>
      <div class="pbtns"><button class="btn" data-close>閉じる</button></div></div>`));
  }
}

function head(title, sub = '') {
  return `<div class="ph"><div class="ph-t">${title}</div>${sub ? `<div class="ph-s">${sub}</div>` : ''}</div>`;
}
function btns(...b) { return `<div class="pbtns">${b.join('')}</div>`; }
const B = (act, label, cls = '') => `<button class="btn ${cls}" data-act='${JSON.stringify(act)}'>${label}</button>`;
function wire(root, ctx) {
  root.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => ctx.act(JSON.parse(b.dataset.act))));
}
function shopCard(s, i, extra = '') {
  const o = s.sq[i], A = s.areas[o.area];
  const icon = o.t === 'lot' ? (o.b ? IMG.b(o.b) : IMG.sp('lot')) : IMG.area(s.mapId, o.area, A.icon);
  const own = o.owner >= 0 ? s.players[o.owner] : null;
  return `<div class="shopcard" style="--ac:${A.color}">
    <img src="${icon}"><div><div class="sc-area">${esc(A.name)}</div><div class="sc-name">${esc(o.name)}</div>
    <div class="sc-meta">店価格 <b>${yen(o.value)}</b>${own ? ` ・ 持ち主 <b style="color:${own.color}">${esc(own.name)}</b>` : ''}</div>${extra}</div></div>`;
}
function areaOwners(s, a) {
  return s.areas[a].tiles.map(i => {
    const o = s.sq[i]; const c = o.owner >= 0 ? s.players[o.owner].color : '#ddd';
    return `<i class="dot" style="background:${c}" title="${esc(o.name)}"></i>`;
  }).join('');
}
function spendLine(s, me, cost) {
  const p = s.players[me];
  const sp = E.spendPower(s, me);
  let t = `現金 ${yen(p.cash)} ・ 使える額 ${yen(sp)}`;
  if (cost > p.cash && cost <= sp) t += `<br><span class="warn">足りない分は株を相場の90%で売って払います</span>`;
  return `<div class="pnote">${t}</div>`;
}
function auctionInfo(s, P) {
  const o = s.sq[P.i];
  return `<div class="pnote">${esc(s.players[P.seller].name)}の「${esc(o.name)}」${P.forced ? '（強制競売）' : ''}・最低 ${yen(P.min)}<br>残り <b class="cd" data-cd>${P.timer}</b> 秒</div>`;
}

// ---------------------------------------------------------------
const PANELS = {
  pre(root, s, me, P, ctx) {
    const p = s.players[me];
    const miss = MARKS.filter(m => !p.marks[m.id]);
    const goal = miss.length ? `あと ${miss.map(m => `<img class="mk" src="${IMG.mark(m.id)}" title="${m.name}">`).join('')} を集めて銀行へ` : '<b>スタンプ完成！</b> 銀行へ行くとサラリー';
    const reach = E.total(s, me) >= s.target ? '<div class="pnote good">目標金額に到達！銀行に着けば勝利です</div>' : '';
    const cards = p.cards.map((id, k) => `<button class="hand-card ${s.usedCard || CARDS[id].react ? 'off' : ''} ${CARDS[id].react ? 'react' : ''}" data-card="${id}" data-k="${k}" title="${esc(CARDS[id].desc)}">
      <img src="${IMG.card(id)}"><span>${esc(CARDS[id].name)}</span>${CARDS[id].react ? '<i class="hc-tag">その場で使う</i>' : ''}</button>`).join('');
    const props = s.sq.filter(o => o.owner === me).length;
    const lots = s.sq.filter(o => o.owner === me && o.t === 'lot' && o.b).map(o => o.i);
    // 前の自分の番のあとに起きたこと（ログから）
    const LT = s.logTurn || [];
    const myLast = s.turn - s.players.length;
    const since = s.log.map((t, k) => [t, LT[k]]).filter(([t, tn]) => tn != null && tn > myLast && tn < s.turn && !/のサイコロ/.test(t)).map(([t]) => t);
    const recap = since.length ? `<details class="recap"><summary>前の番からの出来事（${since.length}件）</summary><ul>${since.slice(-12).map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : '';
    root.appendChild(h(`<div>
      ${head('あなたの番です', goal)}
      ${reach}
      <button class="btn huge primary" id="btn-roll">サイコロを振る<small>Space</small></button>
      ${p.cards.length ? `<div class="hand">${cards}</div><div class="pnote small">${s.usedCard ? 'このターンはもうカードを使いました' : 'クリックで使用（1ターン1枚）'}</div>` : ''}
      <div id="card-sub"></div>
      ${(lots.length && !s.rebuilt) || props ? `<div class="pre-menu">
        ${lots.length && !s.rebuilt ? `<button class="pm-btn" id="btn-rebuild"><img src="${IMG.b('conv')}"><b>空き地を改築</b><small>1ターン1回</small></button>` : ''}
        ${props ? `<button class="pm-btn" id="btn-auc"><img src="${IMG.sp('bank')}"><b>物件を競売に出す</b><small>手数料なし</small></button>` : ''}
      </div>` : ''}
      ${recap}
    </div>`));
    root.querySelector('#btn-roll').addEventListener('click', () => ctx.act({ t: 'roll' }));
    const sub = root.querySelector('#card-sub');
    root.querySelectorAll('.hand-card').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.card;
      if (CARDS[id].react) { ctx.toast(`「${CARDS[id].name}」は${CARDS[id].react === 'auto' ? '条件がそろうと自動で働きます' : CARDS[id].react === 'buy' ? '他人の店に止まって5倍買いするときに使えます' : '物件での支払いのときに使うか聞かれます'}`); return; }
      if (s.usedCard) return;
      sub.innerHTML = '';
      if (id === 'auction2') { pickOwn(`「${CARDS[id].name}」で競売に出す物件（最低入札が店価格の2倍）`, i => ctx.act({ t: 'card', id, i }), true); return; }
      const need = cardNeeds(s, me, id);
      if (!need) { ctx.act({ t: 'card', id }); return; }
      sub.appendChild(h(`<div class="subpick"><div class="ph-s">「${esc(CARDS[id].name)}」${esc(need.q)}</div><div class="chips">${need.opts.map(o => `<button class="chip" data-v='${JSON.stringify(o.v)}' ${o.style ? `style="${o.style}"` : ''}>${o.label}</button>`).join('')}</div><button class="linkbtn" data-cancel>やめる</button></div>`));
      sub.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => ctx.act({ t: 'card', id, ...JSON.parse(c.dataset.v) })));
      sub.querySelector('[data-cancel]').addEventListener('click', () => { sub.innerHTML = ''; });
    }));
    const rb = root.querySelector('#btn-rebuild');
    if (rb) rb.addEventListener('click', () => {
      sub.innerHTML = '';
      const pickLot = i => {
        const o = s.sq[i], sp = E.spendPower(s, me);
        sub.innerHTML = '';
        sub.appendChild(h(`<div class="subpick"><div class="ph-s">「${esc(o.name)}」を何に改築する？</div>
          <div class="bgrid small">${Object.keys(BUILDINGS).filter(id => id !== o.b).map(id => { const c = E.rebuildCost(s, i, id); return `
            <button class="bcard" data-b="${id}" ${c > sp ? 'disabled' : ''} title="自分: ${esc(BUILDINGS[id].own)} / 他人: ${esc(BUILDINGS[id].other)}"><img src="${IMG.b(id)}"><div class="bc-n">${BUILDINGS[id].name}<span>${c ? yen(c) : '無料'}</span></div></button>`; }).join('')}</div>
          <button class="linkbtn" data-cancel>やめる</button></div>`));
        sub.querySelectorAll('[data-b]').forEach(b => b.addEventListener('click', () => ctx.act({ t: 'rebuild', i, b: b.dataset.b })));
        sub.querySelector('[data-cancel]').addEventListener('click', () => { sub.innerHTML = ''; ctx.clearPick(); });
      };
      if (lots.length === 1) { pickLot(lots[0]); return; }
      pickFrom('改築する建物を選んでください', lots, pickLot);
    });
    // 自分の物件を一覧（とボード）から選ぶ
    function pickFrom(title, opts, onPick) {
      sub.innerHTML = '';
      sub.appendChild(h(`<div class="subpick"><div class="sp-h">${title}<button class="linkbtn" data-cancel>やめる</button></div>
        <div class="ilist">${opts.map(i => { const o = s.sq[i], A = s.areas[o.area]; return `<button class="irow" data-i="${i}" style="--ac:${A.color}"><b>${esc(o.name)}</b><span>${esc(A.name)} ・ ${yen(o.value)}</span></button>`; }).join('')}</div>
        <div class="pnote small">ボードのマスをクリックしても選べます</div></div>`));
      sub.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => onPick(+b.dataset.i)));
      sub.querySelector('[data-cancel]').addEventListener('click', () => { sub.innerHTML = ''; ctx.clearPick(); });
      ctx.pickTiles(opts, onPick);
    }
    function pickOwn(title, go, double) {
      const opts = s.sq.filter(o => o.owner === me).map(o => o.i);
      pickFrom(title, opts, i => ctx.confirm(`「${s.sq[i].name}」を最低 ${yen(s.sq[i].value * (double ? 2 : 1))} で競売に出しますか？<br><small>手数料なし。入札がなければ銀行が店価格で買い取ります</small>`, () => go(i)));
    }
    const auc = root.querySelector('#btn-auc');
    if (auc) auc.addEventListener('click', () => pickOwn('競売に出す物件を選んでください', i => ctx.act({ t: 'auction', i })));
  },

  dir(root, s, me, P, ctx) {
    const p = s.players[me];
    root.appendChild(h(`<div>${head(`進む道を選んでください`, `残り <b class="big-n">${P.left}</b> 歩`)}
      <div class="pbtns col">${P.opts.map(j => `<button class="btn" data-dir="${j}">${DIRS(s, p.pos, j)}：${esc(s.sq[j].name || tileName(s, j))}</button>`).join('')}</div>
      <div class="pnote small">マウスを乗せると止まれるマスを表示</div></div>`));
    root.querySelectorAll('[data-dir]').forEach(b => {
      b.addEventListener('click', () => ctx.act({ t: 'dir', to: +b.dataset.dir }));
      b.addEventListener('mouseenter', () => ctx.previewDir(+b.dataset.dir));
      b.addEventListener('mouseleave', () => ctx.previewDir(null));
    });
    ctx.pickTiles(P.opts, j => ctx.act({ t: 'dir', to: j }), j => ctx.previewDir(j), true);
  },

  buy(root, s, me, P, ctx) {
    const o = s.sq[P.i];
    const n = E.areaSize(s, o.area), c = E.ownedInArea(s, o.area, me) + 1;
    const rentAfter = Math.round(o.value * rentRate(o.value) * RENT_MULT[n][c - 1] * (s.rentK || 1));
    root.appendChild(h(`<div>${head('空いているお店です')}
      ${shopCard(s, P.i, `<div class="sc-meta">買うと買い物料 <b>${yen(rentAfter)}</b>（エリア${c}/${n}軒）</div><div class="sc-own">${areaOwners(s, o.area)}</div>`)}
      ${spendLine(s, me, P.cost)}
      ${btns(B({ t: 'yes' }, `${yen(P.cost)}で買う`, 'primary'), B({ t: 'no' }, '買わない'))}</div>`));
    wire(root, ctx);
  },

  build(root, s, me, P, ctx) {
    const sp = E.spendPower(s, me);
    const o = s.sq[P.i];
    root.appendChild(h(`<div>${head('空き地に何を建てる？', `${esc(s.areas[o.area].name)} ・ 使える額 ${yen(sp)}`)}
      <div class="bgrid">${Object.entries(BUILDINGS).map(([id, b]) => { const c = E.buildCost(o, id); return `
        <button class="bcard" data-b="${id}" ${c > sp ? 'disabled' : ''}>
          <img src="${IMG.b(id)}"><div class="bc-n">${b.name}<span>${yen(c)}</span></div>
          <div class="bc-d"><b>自分:</b>${b.own}<br><b>他人:</b>${b.other}</div></button>`; }).join('')}</div>
      ${btns(B({ t: 'no' }, '何も建てない'))}</div>`));
    root.querySelectorAll('[data-b]').forEach(b => b.addEventListener('click', () => ctx.act({ t: 'build', b: b.dataset.b })));
    wire(root, ctx);
  },

  invest(root, s, me, P, ctx) {
    const p = s.players[me];
    // 止まった店を先頭に、あとは増資の余地が大きい順
    const order = P.opts.slice().sort((a, b) => (b === P.here) - (a === P.here) || E.investRoom(s, b) - E.investRoom(s, a));
    let sel = order[0];
    const box = h(`<div>${head('増資しますか？', '自分の店ならどれでもOK')}
      <div class="ilist">${order.map(i => { const o = s.sq[i]; return `<button class="irow" data-i="${i}" style="--ac:${s.areas[o.area].color}"><b>${esc(o.name)}${i === P.here ? ' <small class="here">止まった店</small>' : ''}</b><span>${yen(o.value)} / 上限 ${yen(E.maxValue(s, i))}</span></button>`; }).join('')}</div>
      <div class="islider"><input type="range" id="inv-r" min="0" step="10"><div class="inv-v"><b id="inv-v"></b></div></div>
      <div class="quick" id="inv-q"></div>
      <div class="pnote" id="inv-prev"></div>
      ${btns('<button class="btn primary" id="inv-go">増資する</button>', B({ t: 'no' }, 'しない'))}</div>`);
    root.appendChild(box);
    const r = box.querySelector('#inv-r');
    const lim = i => E.investLimit(s, me, i);
    const upd = () => {
      box.querySelectorAll('.irow').forEach(b => b.classList.toggle('on', +b.dataset.i === sel));
      const L = lim(sel); r.max = L; if (+r.value > L) r.value = L;
      const v = +r.value, o = s.sq[sel];
      box.querySelector('#inv-v').textContent = yen(v);
      const up = p.boostInv ? Math.min(E.investRoom(s, sel), Math.round(v * RULES.boostInv)) : v;
      const rent0 = E.rentOf(s, sel), pr0 = E.stockPrice(s, o.area);
      o.value += up; const rent1 = E.rentOf(s, sel), pr1 = E.stockPrice(s, o.area); o.value -= up;
      ctx.focusArea(o.area, sel);
      box.querySelector('#inv-prev').innerHTML = `${p.boostInv && v ? `<span class="good">増資ブースト: 店価格 +${yen(up)}</span><br>` : ''}買い物料 ${yen(rent0)} → <b>${yen(rent1)}</b><br>株価 ${pr0}万 → <b>${pr1}万</b>（持ち株 ${p.shares[o.area]}株）${v > p.cash ? '<br><span class="warn">現金が足りない分は株を90%で売ります</span>' : ''}`;
      box.querySelector('#inv-go').disabled = !(v > 0);
    };
    box.querySelector('#inv-q').innerHTML = [0.25, 0.5, 1].map(f => `<button class="chip" data-f="${f}">${f === 1 ? '最大' : f * 100 + '%'}</button>`).join('');
    box.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { r.value = Math.floor(lim(sel) * +b.dataset.f / 10) * 10 || lim(sel); upd(); }));
    box.querySelectorAll('.irow').forEach(b => b.addEventListener('click', () => { sel = +b.dataset.i; upd(); }));
    r.value = Math.min(lim(sel), Math.max(0, Math.floor((p.cash - 100) / 10) * 10));
    r.addEventListener('input', upd);
    box.querySelector('#inv-go').addEventListener('click', () => ctx.act({ t: 'invest', i: sel, amt: +r.value }));
    upd(); wire(root, ctx);
    ctx.pickTiles(P.opts, i => { sel = i; upd(); });
  },

  react(root, s, me, P, ctx) {
    const o = s.sq[P.i], payer = s.players[s.cur];
    const title = P.side === 'pay' ? `${esc(o.name)}で ${yen(P.amt)} の支払い` : `${esc(payer.name)}があなたの${esc(o.name)}で ${yen(P.amt)} 払います`;
    root.appendChild(h(`<div>${head(title, 'リアクションカードを使いますか？')}
      <div class="cgrid">${P.opts.map(id => `<button class="ccard react" data-r="${id}"><img src="${IMG.card(id)}"><div class="cc-n">${CARDS[id].name}</div><div class="cc-d">${CARDS[id].desc}</div>
        <div class="cc-p">${id === 'halfpay' ? `→ ${yen(Math.round(P.amt / 2))}` : id === 'shield' ? '→ 0円' : `→ ${yen(P.amt * 2)}`}</div></button>`).join('')}</div>
      ${btns(B({ t: 'no' }, '使わない'))}</div>`));
    root.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => ctx.act({ t: 'react', id: b.dataset.r })));
    wire(root, ctx);
  },

  fivex(root, s, me, P, ctx) {
    const o = s.sq[P.i];
    root.appendChild(h(`<div>${head(P.cost3 ? '5倍買い（3倍買い券が使えます）' : '5倍買いしますか？')}
      ${shopCard(s, P.i, `<div class="sc-own">${areaOwners(s, o.area)}</div>`)}
      <div class="pnote">5倍買い <b>${yen(P.cost)}</b>（持ち主に${yen(o.value * 3)}、残りは銀行へ）${P.cost3 ? `<br><img class="mini-card" src="${IMG.card('fivex3')}">3倍買い券なら <b class="good">${yen(P.cost3)}</b>（全額が持ち主へ）` : ''}</div>
      ${spendLine(s, me, P.cost3 || P.cost)}
      ${btns(P.cost3 ? B({ t: 'yes3' }, `3倍買い券で買う（${yen(P.cost3)}）`, 'danger') : '', P.can5 !== false ? B({ t: 'yes' }, '5倍買いする', P.cost3 ? '' : 'danger') : '', B({ t: 'no' }, 'しない', 'primary'))}</div>`));
    wire(root, ctx);
  },

  stock(root, s, me, P, ctx) {
    const p = s.players[me];
    const where = P.where === 'bank' ? '銀行' : '株屋';
    let mode = 'buy', sel = null;
    const box = h(`<div>${head(`${where}で株の売買`, '買いは1エリア99株まで')}
      <div class="seg" id="st-mode"><button data-m="buy" class="on">買う</button>${P.sell ? '<button data-m="sell">売る</button>' : ''}</div>
      <div class="stlist" id="st-list"></div>
      <div class="islider" id="st-sl" hidden><input type="range" id="st-r" min="1" step="1"><div class="inv-v"><b id="st-v"></b></div></div>
      <div class="pnote" id="st-prev"></div>
      ${btns('<button class="btn primary" id="st-go" disabled>決定</button>', B({ t: 'done' }, '終わる'))}
      ${P.pass ? `<label class="pnote small chk"><input type="checkbox" id="st-skip" ${ctx.prefs.skipPassStock ? 'checked' : ''}> 銀行を通過するときは聞かない（止まったときだけ）</label>` : ''}</div>`);
    root.appendChild(box);
    box.querySelector('#st-skip')?.addEventListener('change', e => ctx.setPref('skipPassStock', e.target.checked));
    const r = box.querySelector('#st-r');
    const maxN = a => {
      if (mode !== 'buy') return p.shares[a];
      let n = Math.min(RULES.stockMaxBuy, Math.floor(p.cash / E.stockPrice(s, a)));
      while (n > 0 && E.tradePrice(s, a, n, 'buy') * n > p.cash) n--;
      return n;
    };
    const list = () => {
      box.querySelector('#st-list').innerHTML = Object.keys(s.areas).map(a => {
        const A = s.areas[a], pr = E.stockPrice(s, a), n = maxN(a);
        const lock = (s.tradeLock || {})[a];
        const dis = mode === 'buy' ? (!!P.bought || n < 1 || (P.sold || []).includes(a) || lock === 'sell') : (p.shares[a] < 1 || P.bought === a || lock === 'buy');
        return `<button class="strow ${sel === a ? 'on' : ''}" data-a="${a}" ${dis ? 'disabled' : ''} style="--ac:${A.color}">
          <span class="sw"></span><span class="st-n">${esc(A.name)}</span><span class="st-p">${pr}万</span><span class="st-h">${p.shares[a]}株</span><span class="sc-own">${areaOwners(s, a)}</span></button>`;
      }).join('');
      box.querySelectorAll('.strow').forEach(b => {
        b.addEventListener('click', () => { sel = b.dataset.a; upd(); });
        b.addEventListener('mouseenter', () => ctx.focusArea(b.dataset.a));
        b.addEventListener('mouseleave', () => sel ? ctx.focusArea(sel) : ctx.focusArea(null));
      });
    };
    const upd = () => {
      list();
      const sl = box.querySelector('#st-sl');
      ctx.focusArea(sel);
      if (!sel) { sl.hidden = true; box.querySelector('#st-go').disabled = true; box.querySelector('#st-prev').innerHTML = P.bought && mode === 'buy' ? '今回はもう株を買いました' : 'エリアを選んでください'; return; }
      const n = maxN(sel); sl.hidden = false; r.max = Math.max(1, n); if (+r.value > n) r.value = n; if (+r.value < 1) r.value = Math.min(n, 10);
      const k = +r.value, pr = E.tradePrice(s, sel, k, mode);
      box.querySelector('#st-v').textContent = `${k}株`;
      box.querySelector('#st-prev').innerHTML = `${mode === 'buy' ? '支払い' : '受け取り'} <b>${yen(pr * k)}</b>（1株 ${pr}万）${k >= 10 ? `<br><span class="small">10株以上の大口なので、株価が${mode === 'buy' ? '7%上がった' : '7%下がった'}値段で取引されます</span>` : ''}`;
      box.querySelector('#st-go').disabled = !(k >= 1 && k <= n);
    };
    box.querySelectorAll('#st-mode button').forEach(b => b.addEventListener('click', () => {
      mode = b.dataset.m; sel = null; box.querySelectorAll('#st-mode button').forEach(x => x.classList.toggle('on', x === b)); upd();
    }));
    r.addEventListener('input', upd);
    box.querySelector('#st-go').addEventListener('click', () => ctx.act({ t: mode, a: sel, n: +r.value }));
    upd(); wire(root, ctx);
  },

  cardshop(root, s, me, P, ctx) {
    const p = s.players[me];
    const items = E.shopCards(s).map(id => [id, CARDS[id], E.cardPrice(s, id)]);
    const left = s.shop ? RULES.shopEvery - (s.round - s.shop.since) : 0;
    root.appendChild(h(`<div>${head('カードショップ', `所持 ${p.cards.length}/${RULES.maxCards}枚 ・ 現金 ${yen(p.cash)}${left > 0 ? ` ・ 入れ替えまであと${left}ラウンド` : ''}`)}
      <div class="cgrid">${items.map(([id, c, pr]) => `<button class="ccard ${s.shop?.sale === id ? 'sale' : ''} ${c.rare ? 'rare' : ''}" data-c="${id}" ${p.cards.length >= RULES.maxCards || p.cash < pr ? 'disabled' : ''}>
        ${s.shop?.sale === id ? '<span class="cc-tag">セール</span>' : c.rare ? '<span class="cc-tag r">めずらしい</span>' : ''}<img src="${IMG.card(id)}"><div class="cc-n">${c.name}</div><div class="cc-d">${c.desc}</div><div class="cc-p">${pr !== (c.price || c.rare) ? `<s>${yen(c.price || c.rare)}</s> ` : ''}${yen(pr)}</div></button>`).join('')}</div>
      ${btns(B({ t: 'no' }, '店を出る', 'primary'))}</div>`));
    root.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => ctx.act({ t: 'cardBuy', id: b.dataset.c })));
    wire(root, ctx);
  },

  event(root, s, me, P, ctx) {
    root.appendChild(h(`<div>${head('イベント！ 1枚選んでください', 'どの番台も良いこと7・悪いこと3')}
      <div class="evpick">${P.opts.map((no, k) => `<button class="evcard" data-k="${k}"><img class="ev-img" src="${IMG.evg(Math.floor(no / 10))}" alt=""><span class="ev-no">No.${Math.floor(no / 10)}<i>X</i></span><span class="ev-g">${EVENT_GROUPS[Math.floor(no / 10)]}</span></button>`).join('')}</div>
      <div class="pnote small">9X は振れ幅が大きい</div></div>`));
    root.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => { b.classList.add('chosen'); ctx.act({ t: 'event', k: +b.dataset.k }); }));
  },

  liquidate(root, s, me, P, ctx) {
    const p = s.players[me];
    const rows = Object.keys(p.shares).filter(a => p.shares[a] > 0).map(a => {
      const pr = E.liquidPrice(s, a), need = Math.min(p.shares[a], Math.ceil(P.need / Math.max(1, pr)));
      return `<div class="lqrow" style="--ac:${s.areas[a].color}"><span class="sw"></span><span>${esc(s.areas[a].name)}</span><span>${p.shares[a]}株 × ${pr}万</span>
        <button class="chip" data-a="${a}" data-n="${need}">${need}株売る</button><button class="chip" data-a="${a}" data-n="${p.shares[a]}">全部</button></div>`;
    }).join('');
    root.appendChild(h(`<div>${head('お金が足りません！', `あと <b class="warn">${yen(P.need)}</b> 必要です。株を相場の90%で売ります`)}
      <div class="lqlist">${rows}</div>
      ${btns(B({ t: 'auto' }, 'おまかせで売る', 'primary'))}</div>`));
    root.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => ctx.act({ t: 'sell', a: b.dataset.a, n: +b.dataset.n })));
    wire(root, ctx);
  },

  forceSell(root, s, me, P, ctx) {
    root.appendChild(h(`<div>${head('物件を競売に出す必要があります', `あと <b class="warn">${yen(P.need)}</b> 足りません。<br>落札額の10%は銀行へ。入札がなければ銀行が75%で買い取ります`)}
      <div class="ilist">${P.opts.map(i => { const o = s.sq[i]; return `<button class="irow" data-i="${i}" style="--ac:${s.areas[o.area].color}"><b>${esc(o.name)}</b><span>${yen(o.value)}</span></button>`; }).join('')}</div></div>`));
    root.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => ctx.act({ t: 'pick', i: +b.dataset.i })));
    ctx.pickTiles(P.opts, i => ctx.act({ t: 'pick', i }));
  },

  auction(root, s, me, P, ctx) {
    const o = s.sq[P.i];
    const sp = E.spendPower(s, me);
    const q = [1, 1.1, 1.25, 1.5].map(f => Math.round(P.min * f)).filter(v => v <= sp);
    root.appendChild(h(`<div>${head(P.forced ? '強制競売！' : '競売！', '入札は1回だけ・金額は秘密')}
      ${shopCard(s, P.i, `<div class="sc-own">${areaOwners(s, o.area)}</div>`)}
      ${auctionInfo(s, P)}
      <div class="pnote">あなたが出せる額 ${yen(sp)}</div>
      <div class="chips">${q.map(v => `<button class="chip" data-v="${v}">${yen(v)}</button>`).join('')}</div>
      <div class="bidrow"><input type="number" id="bid-in" min="${P.min}" max="${sp}" step="10" value="${q[0] || ''}" ${sp < P.min ? 'disabled' : ''}><span>万円</span></div>
      ${btns(`<button class="btn primary" id="bid-go" ${sp < P.min ? 'disabled' : ''}>入札する</button>`, B({ t: 'bid', amt: 0 }, '見送る'))}</div>`));
    const inp = root.querySelector('#bid-in');
    root.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => { inp.value = b.dataset.v; }));
    root.querySelector('#bid-go').addEventListener('click', () => ctx.act({ t: 'bid', amt: +inp.value }));
    wire(root, ctx);
    ctx.startCountdown(root);
  },

  warp(root, s, me, P, ctx) {
    root.appendChild(h(`<div>${head('ヘリポート：どこへ飛ぶ？', 'ボードのマスをクリック')}${btns(B({ t: 'no' }, '飛ばない'))}</div>`));
    wire(root, ctx);
    const opts = s.sq.filter(o => !(o.t === 'lot' && o.b === 'heli')).map(o => o.i);
    ctx.pickTiles(opts, i => ctx.act({ t: 'pick', i }));
  },
  warpPick(root, s, me, P, ctx) {
    root.appendChild(h(`<div>${head('移動先をボードで選んでください')}
      ${P.opts.length <= 6 ? `<div class="pbtns col">${P.opts.map(i => `<button class="btn" data-i="${i}">${esc(s.sq[i].name || tileName(s, i))}</button>`).join('')}</div>` : ''}</div>`));
    root.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => ctx.act({ t: 'pick', i: +b.dataset.i })));
    ctx.pickTiles(P.opts, i => ctx.act({ t: 'pick', i }));
  },
  liveUp(root, s, me, P, ctx) {
    const o = s.sq[P.i];
    root.appendChild(h(`<div>${head('ライブハウスをランクアップ？', `入場料 ${yen(LIVE_FEES[o.rank])} → <b>${yen(LIVE_FEES[o.rank + 1])}</b>`)}
      ${btns(B({ t: 'yes' }, '100万円でランクアップ', 'primary'), B({ t: 'no' }, 'しない'))}</div>`));
    wire(root, ctx);
  },
  realty(root, s, me, P, ctx) {
    root.appendChild(h(`<div>${head('不動産屋：空き物件を買えます', 'ボードの光っているマスをクリック')}${spendLine(s, me, 0)}${btns(B({ t: 'no' }, '買わない'))}</div>`));
    wire(root, ctx);
    ctx.pickTiles(P.opts, i => ctx.act({ t: 'pick', i }));
  },
  rebuild(root, s, me, P, ctx) {
    const o = s.sq[P.i];
    const sp = E.spendPower(s, me);
    root.appendChild(h(`<div>${head(`自分の${esc(o.name)}です`, '必要なら別の建物に改築できます')}
      ${btns(B({ t: 'no' }, 'そのまま（改築しない）', 'primary'))}
      <details class="rebuild"><summary>改築する…</summary>
      <div class="bgrid small">${Object.entries(BUILDINGS).filter(([id]) => id !== o.b).map(([id, b]) => { const c = E.rebuildCost(s, P.i, id); return `
        <button class="bcard" data-b="${id}" ${c > sp ? 'disabled' : ''}><img src="${IMG.b(id)}"><div class="bc-n">${b.name}<span>${yen(c)}</span></div></button>`; }).join('')}</div></details></div>`));
    root.querySelectorAll('[data-b]').forEach(b => b.addEventListener('click', () => ctx.act({ t: 'build', b: b.dataset.b })));
    wire(root, ctx);
  },
  freeInvest(root, s, me, P, ctx) {
    root.appendChild(h(`<div>${head(`無料で${yen(P.v)}増資！`, 'どのお店に？')}
      <div class="ilist">${P.opts.map(i => { const o = s.sq[i]; return `<button class="irow" data-i="${i}" style="--ac:${s.areas[o.area].color}"><b>${esc(o.name)}</b><span>${yen(o.value)} / 上限 ${yen(E.maxValue(s, i))}</span></button>`; }).join('')}</div></div>`));
    root.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => ctx.act({ t: 'pick', i: +b.dataset.i })));
    ctx.pickTiles(P.opts, i => ctx.act({ t: 'pick', i }));
  },
  areaPick(root, s, me, P, ctx) {
    const p = s.players[me];
    const t = P.why === 'shares' ? `株を${P.n}株もらうエリアは？` : P.why === 'up' ? `株価を${Math.round(P.r * 100)}%上げるエリアは？` : 'エリアを選んでください';
    root.appendChild(h(`<div>${head(t)}<div class="stlist">${Object.keys(s.areas).map(a => `<button class="strow" data-a="${a}" style="--ac:${s.areas[a].color}"><span class="sw"></span><span class="st-n">${esc(s.areas[a].name)}</span><span class="st-p">${E.stockPrice(s, a)}万</span><span class="st-h">${p.shares[a]}株</span><span class="sc-own">${areaOwners(s, a)}</span></button>`).join('')}</div></div>`));
    root.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => ctx.act({ t: 'pick', a: b.dataset.a })));
  },
};

function tileName(s, i) {
  const o = s.sq[i];
  return o.t === 'check' ? MARKS.find(m => m.id === o.mark).name + 'のチェックポイント' : { bank: '銀行', event: 'イベント', cardshop: 'カードショップ', stockshop: '株屋', lucky: 'ラッキー', warp: 'ワープ' }[o.t] || '';
}
export { tileName };

function cardNeeds(s, me, id) {
  const p = s.players[me];
  if (id === 'wild') {
    const miss = MARKS.filter(m => !p.marks[m.id]);
    if (!miss.length) return { q: 'スタンプはもうそろっています', opts: [] };
    return { q: 'どのスタンプを押す？', opts: miss.map(m => ({ v: { m: m.id }, label: `<img class="mk" src="${IMG.mark(m.id)}">${m.name}` })) };
  }
  if (id === 'pick') return { q: '何の目で進む？', opts: [1, 2, 3, 4, 5, 6].map(v => ({ v: { v }, label: String(v) })) };
  if (id === 'boom' || id === 'crash') return { q: 'どのエリア？', opts: Object.keys(s.areas).map(a => ({ v: { a }, label: s.areas[a].name, style: `border-color:${s.areas[a].color}` })) };
  if (id === 'close' || id === 'snail') return { q: 'だれに使う？', opts: s.players.filter(q => q.i !== me || id === 'snail').map(q => ({ v: { p: q.i }, label: q.i === me ? '自分（1〜2マスだけ進む）' : esc(q.name), style: `border-color:${q.color}` })) };
  return null;
}
