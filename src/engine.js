// まちかど億万長者 — ゲームエンジン（DOM非依存・ホストだけが実行）
// dispatch(state, playerIndex, action) で状態を進める。入力待ちは state.pend。
import { RULES, RENT_MULT, CAP_MULT, rentRate, BUILDINGS, LIVE_FEES, MARKS, CARDS, MAPS } from './data.js';
import { EVENTS } from './events.js';

// ---------------- 乱数 ----------------
function rnd(s) {
  let t = (s.rs = (s.rs + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (s, n) => Math.floor(rnd(s) * n);

// ---------------- マップ構築 ----------------
const CH = { '#': 'bank', '?': 'event', '$': 'cardshop', '%': 'stockshop', '!': 'lucky', '@': 'warp' };
const MARK_BY_DIGIT = { '1': 'sun', '2': 'moon', '3': 'star', '4': 'flower' };

export function buildMap(mapId, allLots = false) {
  const M = MAPS.find(m => m.id === mapId);
  if (!M) throw new Error('unknown map ' + mapId);
  const sq = [];
  const at = {};
  const areaTiles = {};
  M.grid.forEach((row, y) => {
    [...row].forEach((c, x) => {
      if (c === '.' || c === ' ') return;
      const o = { i: sq.length, x, y, t: null };
      if (CH[c]) o.t = CH[c];
      else if (MARK_BY_DIGIT[c]) { o.t = 'check'; o.mark = MARK_BY_DIGIT[c]; }
      else if (/[a-z]/.test(c)) { o.t = 'shop'; o.area = c; }
      else if (/[A-Z]/.test(c)) { o.t = 'lot'; o.area = c.toLowerCase(); }
      else throw new Error('bad map char ' + c);
      o.owner = -1;
      if (o.area) (areaTiles[o.area] = areaTiles[o.area] || []).push(o.i);
      at[x + ',' + y] = o.i;
      sq.push(o);
    });
  });
  // となりのマス（無向）。ワープは離れた2マスを1歩でつなぐ
  const links = sq.map(o => [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => at[(o.x + dx) + ',' + (o.y + dy)]).filter(v => v !== undefined));
  for (const [ax, ay, bx, by] of M.warps || []) {
    const a = at[ax + ',' + ay], b = at[bx + ',' + by];
    if (a === undefined || b === undefined) throw new Error('bad warp ' + mapId);
    links[a].push(b); links[b].push(a); sq[a].warp = b; sq[b].warp = a;
  }
  // 一方通行: 矢印のマスからは矢印の向きにしか出られず、矢印に逆らって入ることもできない
  const ARW = { '>': [1, 0], '<': [-1, 0], 'v': [0, 1], '^': [0, -1] };
  const arw = i => { const r = M.flow && M.flow[sq[i].y]; const c = r && r[sq[i].x]; return ARW[c] || null; };
  sq.forEach((o, i) => { const a = arw(i); if (a) o.flow = a; });
  const adj = links.map((ns, i) => ns.filter(j => {
    const dx = Math.sign(sq[j].x - sq[i].x), dy = Math.sign(sq[j].y - sq[i].y);
    if (sq[i].warp === j) return true;
    const ai = sq[i].flow, aj = sq[j].flow;
    if (ai && (ai[0] !== dx || ai[1] !== dy)) return false;
    if (aj && aj[0] === -dx && aj[1] === -dy) return false;
    return true;
  }));
  const areas = {};
  for (const [a, tiles] of Object.entries(areaTiles)) {
    const def = M.areas[a];
    if (!def) throw new Error('area def missing ' + a);
    const names = def.shops.filter(Boolean);
    let k = 0;
    for (const i of tiles) {
      const o = sq[i];
      if (o.t === 'shop' && allLots) {
        const [, v] = names[k++];
        o.t = 'lot'; o.land = v; o.name = '空き地'; o.base = 0; o.value = 0; o.b = null;
      } else if (o.t === 'shop') {
        const [nm, v] = names[k++];
        o.name = nm; o.base = v; o.value = v;
      } else { o.name = '空き地'; o.base = 0; o.value = 0; o.b = null; if (M.convCost) o.cc = M.convCost; }
    }
    if (k !== names.length) throw new Error(`area ${a}: ${names.length} names for ${k} shops`);
    if (allLots) { // 元からの空き地はエリアの平均価格
      const avg = Math.round(names.reduce((t, n) => t + n[1], 0) / names.length);
      for (const i of tiles) if (sq[i].t === 'lot' && !sq[i].land) sq[i].land = avg;
    }
    areas[a] = { name: def.name, color: def.color, icon: def.icon || null, tiles, rate: 1 };
  }
  return { M, sq, adj, links, areas };
}

// ---------------- 新規ゲーム ----------------
const COLORS = ['#ff5a5f', '#3a86ff', '#2ec27e', '#ffb703'];

export function newGame({ mapId = 'hidamari', players, seed = Date.now() >>> 0, target, allLots = false }) {
  const { M, sq, adj, links, areas } = buildMap(mapId, allLots);
  const bank = sq.findIndex(o => o.t === 'bank');
  const s = {
    v: 1, mapId, seed, rs: seed >>> 0, allLots, rentK: M.rentK || 1,
    target: target || M.target,
    sq, adj, links, areas, bank,
    players: players.map((p, i) => ({
      i, name: p.name || `プレイヤー${i + 1}`, color: p.color || COLORS[i], avatar: p.avatar ?? i,
      bot: !!p.bot, cash: M.startCash, pos: bank, prev: -1, level: 1,
      marks: {}, cards: [], shares: {}, skip: false, snail: false, coupon: false, boost: false,
      closedLeft: 0, pick: null,
    })),
    cur: 0, turn: 0, round: 1, usedCard: false,
    hist: [], stats: players.map(() => ({ rentPaid: 0, rentGot: 0, maxRent: 0, invest: 0, fivex: 0, salary: 0, events: 0 })),
    q: [], pend: null, fx: [], log: [], over: null, seq: 0,
  };
  for (const a in areas) for (const p of s.players) p.shares[a] = 0;
  restock(s);
  s.hist.push(s.players.map((p, i) => total(s, i)));
  s.phist = [Object.fromEntries(Object.keys(areas).map(a => [a, stockPrice(s, a)]))];
  s.q.push({ k: 'turnStart' });
  run(s);
  return s;
}

const mapOf = s => MAPS.find(m => m.id === s.mapId);

// ---------------- カードショップ（品ぞろえは RULES.shopEvery ラウンドごとに入れ替え） ----------------
function restock(s) {
  const pool = Object.keys(CARDS).filter(id => CARDS[id].shop || CARDS[id].rare);
  const prev = s.shop ? s.shop.cards : [];
  let cards;
  for (let tries = 0; tries < 20; tries++) {
    const bag = pool.slice(); cards = [];
    while (cards.length < RULES.shopSize) {
      // 珍しいカード（イベント限定品）は出にくい
      const w = bag.map(id => CARDS[id].rare ? 1 : 3), tot = w.reduce((a, b) => a + b, 0);
      let r = rnd(s) * tot, k = 0; while (r >= w[k]) r -= w[k++];
      cards.push(bag.splice(k, 1)[0]);
    }
    if (cards.some(id => !prev.includes(id))) break;
  }
  cards.sort((a, b) => pool.indexOf(a) - pool.indexOf(b));
  s.shop = { cards, sale: cards[ri(s, cards.length)], since: s.round };
}
export function shopCards(s) { return s.shop ? s.shop.cards : Object.keys(CARDS).filter(id => CARDS[id].shop); }
export function cardPrice(s, id) {
  const c = CARDS[id], base = c.price || c.rare || 0;
  return s.shop && s.shop.sale === id ? Math.round(base * (1 - RULES.shopSale) / 10) * 10 : base;
}

// ---------------- 建物の価格（全部空き地モードはコンビニの値段が場所で変わる） ----------------
export function convCost(o) { return o.land ? Math.round(o.land * RULES.allLotsConv / 10) * 10 : (o.cc || BUILDINGS.conv.cost); }
export function buildCost(o, b) { return b === 'conv' ? convCost(o) : BUILDINGS[b].cost; }
export function rebuildCost(s, i, b) { const o = s.sq[i]; return Math.max(0, buildCost(o, b) - o.value); }

// ---------------- 計算 ----------------
export function areaSize(s, a) { return s.areas[a].tiles.length; }
export function ownedInArea(s, a, pid) { return s.areas[a].tiles.filter(i => s.sq[i].owner === pid).length; }
export function isShopLike(o) { return o.t === 'shop' || (o.t === 'lot' && o.b === 'conv'); }

export function stockPrice(s, a) {
  const A = s.areas[a];
  let sum = 0;
  // 全部空き地モードの空き地は、元の店価格（o.land）を下限に数える（株価1万円の抜け穴を防ぐ）
  for (const i of A.tiles) { const o = s.sq[i]; sum += o.land ? Math.max(o.value, o.land) : o.value; }
  return Math.max(1, Math.round(sum * RULES.stockPriceK * A.rate));
}
// 売買の約定単価: 10株以上の大口は値動き後の価格（買いは上がった後、売りは下がった後）
export function tradePrice(s, a, n, side) {
  if (n < RULES.stockBigTrade) return stockPrice(s, a);
  const A = s.areas[a], r0 = A.rate;
  A.rate = side === 'buy' ? r0 * RULES.stockRateStep : r0 / RULES.stockRateStep;
  const p = stockPrice(s, a); A.rate = r0; return p;
}
export function liquidPrice(s, a) { return Math.floor(stockPrice(s, a) * RULES.liquidSellRate); }
export function stockValue(s, pid) {
  const p = s.players[pid]; let v = 0;
  for (const a in p.shares) v += p.shares[a] * stockPrice(s, a);
  return v;
}
export function stockLiquid(s, pid) {
  const p = s.players[pid]; let v = 0;
  for (const a in p.shares) v += p.shares[a] * liquidPrice(s, a);
  return v;
}
export function shopValue(s, pid) {
  let v = 0; for (const o of s.sq) if (o.owner === pid) v += o.value; return v;
}
export function total(s, pid) { const p = s.players[pid]; return p.cash + stockValue(s, pid) + shopValue(s, pid); }
// 店の購入・5倍買い・増資に使える額 = 現金 + 株の90%評価
export function spendPower(s, pid) { return Math.max(0, s.players[pid].cash + stockLiquid(s, pid)); }
export function salary(s, pid) {
  const M = mapOf(s), p = s.players[pid];
  return M.salaryBase + M.salaryLevel * p.level + Math.round(shopValue(s, pid) * RULES.salaryShopRate);
}
export function maxValue(s, i) {
  const o = s.sq[i];
  const base = o.t === 'lot' ? convCost(o) : o.base;
  const n = areaSize(s, o.area), c = Math.max(1, ownedInArea(s, o.area, o.owner));
  return Math.round(base * (1 + CAP_MULT[n][c - 1]));
}
export function investRoom(s, i) { return Math.max(0, maxValue(s, i) - s.sq[i].value); }
// 1回に払える増資額（増資ブースト中は上がる額が1.5倍なので、払える額は余地÷1.5まで）
export function investLimit(s, pid, i) {
  const room = s.players[pid].boostInv ? Math.floor(investRoom(s, i) / RULES.boostInv) : investRoom(s, i);
  return Math.max(0, Math.min(RULES.investMaxOnce, room, spendPower(s, pid)));
}
// 増資できる自分の店（どのエリアでも可）
export function investOpts(s, pid) { return s.sq.filter(o => o.owner === pid && isShopLike(o) && investRoom(s, o.i) > 0).map(o => o.i); }

export function rentOf(s, i, payer = -1) {
  const o = s.sq[i];
  if (o.owner < 0) return 0;
  const owner = s.players[o.owner];
  if (owner.closedLeft > 0) return 0;
  let r = 0;
  if (isShopLike(o)) {
    const n = areaSize(s, o.area), c = ownedInArea(s, o.area, o.owner);
    r = o.value * rentRate(o.value) * RENT_MULT[n][c - 1] * (s.rentK || 1);
  } else if (o.t === 'lot') {
    const P = payer >= 0 ? s.players[payer] : null;
    switch (o.b) {
      case 'gate': r = o.fee; break;
      case 'live': r = LIVE_FEES[o.rank]; break;
      case 'heli': r = salary(s, o.owner) * 0.1; break;
      case 'shrine': r = P ? Math.max(0, total(s, payer)) * 0.1 : 0; break;
      case 'izaka': r = owner.level * 50; break;
      case 'realty': r = 0; break;
    }
  }
  if (owner.boost) r *= 1.5;
  if (payer >= 0 && s.players[payer].coupon) r *= 0.5;
  if (payer >= 0 && s.players[payer].free) r = 0;
  return Math.round(r);
}

function rank(s) {
  return s.players.map(p => ({ i: p.i, total: total(s, p.i) })).sort((a, b) => b.total - a.total);
}

// ---------------- ログ・演出 ----------------
function log(s, text) {
  s.log.push(text); (s.logTurn = s.logTurn || []).push(s.turn);
  if (s.log.length > 120) { s.log.shift(); s.logTurn.shift(); }
}
function fx(s, o) { s.fx.push(o); }
const pn = (s, pid) => s.players[pid].name;
export function yen(n) {
  const neg = n < 0; n = Math.abs(Math.round(n));
  const oku = Math.floor(n / 10000), man = n % 10000;
  let t = oku ? `${oku}億${man ? man.toLocaleString('ja-JP') + '万' : ''}円` : `${man.toLocaleString('ja-JP')}万円`;
  if (n === 0) t = '0円';
  return (neg ? '-' : '') + t;
}

// ---------------- お金の移動 ----------------
function gain(s, pid, amt, why) {
  amt = Math.round(amt); if (!amt) return;
  s.players[pid].cash += amt; fx(s, { t: 'cash', p: pid, amt, why });
}
function pay(s, from, to, amt, why) {
  amt = Math.round(amt); if (amt <= 0) return;
  s.players[from].cash -= amt;
  if (to >= 0) s.players[to].cash += amt;
  fx(s, { t: 'pay', from, to, amt, why });
}
function dividends(s, area, rent, payer) {
  const A = s.areas[area];
  const holders = s.players.filter(p => p.shares[area] > 0);
  const tot = holders.reduce((t, p) => t + p.shares[area], 0);
  if (!tot) return;
  const pool = rent * RULES.dividendPerShare * Math.min(tot, RULES.dividendMaxShares);
  for (const p of holders) {
    const d = Math.round(pool * p.shares[area] / tot);
    if (d > 0) { p.cash += d; fx(s, { t: 'cash', p: p.i, amt: d, why: `${A.name}の配当` }); }
  }
}

// ---------------- タスク実行 ----------------
function run(s) {
  let guard = 0;
  while (!s.pend && !s.over && s.q.length) {
    if (++guard > 5000) throw new Error('engine loop');
    const t = s.q.shift();
    TASK[t.k](s, t);
  }
}
const front = (s, ...tasks) => s.q.unshift(...tasks);
function ask(s, pend) { s.pend = { id: ++s.seq, ...pend }; }

const TASK = {
  turnStart(s) {
    const p = s.players[s.cur];
    s.usedCard = false;
    p.coupon = false; p.boost = false; p.free = false; p.plus = 0; p.boostInv = false;
    s.rebuilt = false;
    // 来た道は戻れない（ワープ・呼び出し直後だけ自由）
    s.tradeLock = {}; // このターンに売買したエリアの向き（往復売買の防止）
    if (p.skip) {
      p.skip = false;
      log(s, `${p.name}はお休み。`); fx(s, { t: 'msg', text: `${p.name}はお休み` });
      s.q.push({ k: 'endTurn' }); return;
    }
    ask(s, { type: 'pre', actor: s.cur });
  },
  roll(s, t) {
    const p = s.players[s.cur];
    let dice;
    if (t.fixed) dice = [t.fixed];
    else if (t.mode === 'double') dice = [1 + ri(s, 6), 1 + ri(s, 6)];
    else if (t.mode === 'slow') dice = [1 + ri(s, 3)];
    else if (t.mode === 'high') dice = [4 + ri(s, 3)];
    else if (t.mode === 'triple') dice = [1 + ri(s, 6), 1 + ri(s, 6), 1 + ri(s, 6)];
    else if (p.snail) dice = [1 + ri(s, 2)];
    else dice = [1 + ri(s, RULES.diceMax)];
    p.snail = false;
    const plus = p.plus || 0; p.plus = 0;
    const n = dice.reduce((a, b) => a + b, 0) + plus;
    fx(s, { t: 'dice', p: s.cur, dice, plus });
    log(s, `${p.name}のサイコロ: ${dice.join('+')}${plus ? '+' + plus : ''}${dice.length > 1 || plus ? '=' + n : ''}`);
    s.mv = { left: n, total: n };
    front(s, { k: 'step' });
  },
  step(s) {
    const pid = s.cur, p = s.players[pid];
    if (s.mv.left <= 0) { front(s, { k: 'land', i: p.pos }); return; }
    let opts = s.adj[p.pos].filter(j => j !== p.prev);
    if (!opts.length) opts = s.adj[p.pos];
    if (opts.length > 1 && s.mv.choose == null) {
      ask(s, { type: 'dir', actor: pid, opts, left: s.mv.left });
      return;
    }
    const to = s.mv.choose != null ? s.mv.choose : opts[0];
    s.mv.choose = null;
    p.prev = p.pos; p.pos = to; s.mv.left--;
    fx(s, { t: 'step', p: pid, to });
    front(s, { k: 'enter', i: to, final: s.mv.left === 0 }, { k: 'step' });
  },
  enter(s, t) {
    const pid = s.cur, p = s.players[pid], o = s.sq[t.i];
    if (o.t === 'check') giveMark(s, pid, o.mark);
    else if (o.t === 'bank') front(s, { k: 'bankArrive', stop: t.final });
    else if (!t.final && o.t === 'lot' && o.b === 'gate') {
      if (o.owner >= 0 && o.owner !== pid) {
        const fee = rentOf(s, t.i, pid);
        if (fee > 0) { pay(s, pid, o.owner, fee, `${o.name}の通行料`); log(s, `${p.name}は通行料${yen(fee)}を払った`); }
        front(s, { k: 'debt', p: pid });
      }
      o.fee += 10;
    }
  },
  bankArrive(s, t) {
    const pid = s.cur, p = s.players[pid];
    if (MARKS.every(m => p.marks[m.id])) {
      const amt = salary(s, pid);
      p.marks = {}; p.level++;
      gain(s, pid, amt, 'サラリー'); stat(s, pid, 'salary', amt);
      fx(s, { t: 'levelup', p: pid, level: p.level, amt });
      log(s, `${p.name}はレベル${p.level}に！サラリー${yen(amt)}`);
    }
    if (total(s, pid) >= s.target) { finish(s, 'target', pid); return; }
    front(s, { k: 'askStock', sell: true, invest: !!t.stop, pass: !t.stop });
  },
  askStock(s, t) {
    ask(s, { type: 'stock', actor: s.cur, sell: t.sell, bought: false, investAfter: t.invest, pass: !!t.pass, where: s.sq[s.players[s.cur].pos].t });
  },
  land(s, t) {
    const pid = s.cur, p = s.players[pid], i = t.i, o = s.sq[i];
    fx(s, { t: 'land', p: pid, i });
    switch (o.t) {
      case 'bank': break; // enter で処理済み
      case 'check': // スタンプは enter で押した。止まったらイベントも
      case 'event': {
        const groups = []; while (groups.length < 3) { const g = ri(s, 10); if (!groups.includes(g)) groups.push(g); }
        groups.sort((a, b) => a - b);
        ask(s, { type: 'event', actor: pid, opts: groups.map(g => g * 10 + ri(s, 10)) });
        break;
      }
      case 'cardshop': ask(s, { type: 'cardshop', actor: pid }); break;
      case 'stockshop': ask(s, { type: 'stock', actor: pid, sell: true, bought: false, where: 'stockshop' }); break;
      case 'lucky': {
        const amt = Math.round(salary(s, pid) * (0.1 + 0.05 * ri(s, 4)));
        gain(s, pid, amt, 'ラッキー'); log(s, `${p.name}はラッキー！${yen(amt)}`);
        break;
      }
      case 'shop': case 'lot': landProperty(s, pid, i); break;
    }
    s.q.push({ k: 'endTurn' });
  },
  endTurn(s) {
    const p = s.players[s.cur];
    if (p.closedLeft > 0) p.closedLeft--;
    s.mv = null;
    s.turn++;
    s.cur = (s.cur + 1) % s.players.length;
    if (s.cur === 0) {
      s.round++;
      if ((s.round - 1) % RULES.shopEvery === 0) { restock(s); fx(s, { t: 'restock', cards: s.shop.cards, sale: s.shop.sale }); log(s, 'カードショップの品ぞろえが変わった'); } (s.hist = s.hist || []).push(s.players.map((p, i) => total(s, i)));
      (s.phist = s.phist || []).push(Object.fromEntries(Object.keys(s.areas).map(a => [a, stockPrice(s, a)])));
      if (s.phist.length > 60) s.phist.shift();
    }
    s.q.length = 0;
    s.q.push({ k: 'turnStart' });
  },
  debt(s, t) {
    const pid = t.p, p = s.players[pid];
    if (p.cash >= 0) return;
    const lk = p.cards.indexOf('loan');
    if (lk >= 0) {
      p.cards.splice(lk, 1); fx(s, { t: 'usecard', p: pid, id: 'loan' });
      gain(s, pid, RULES.loanAmt, '緊急融資'); log(s, `${p.name}の緊急融資カードが発動（${yen(RULES.loanAmt)}）`);
      if (p.cash >= 0) return;
    }
    if (total(s, pid) < 0) { finish(s, 'bankrupt', pid); return; }
    if (Object.values(p.shares).some(n => n > 0)) {
      ask(s, { type: 'liquidate', actor: pid, need: -p.cash });
      front(s, { k: 'debt', p: pid });
      return;
    }
    const mine = s.sq.filter(o => o.owner === pid).map(o => o.i);
    if (!mine.length) { finish(s, 'bankrupt', pid); return; }
    ask(s, { type: 'forceSell', actor: pid, need: -p.cash, opts: mine });
    front(s, { k: 'debt', p: pid });
  },
  // 他人の物件での支払い。払う側→受け取る側の順に、リアクションカードを使うか聞く
  payRent(s, t) {
    const pid = s.cur, p = s.players[pid], o = s.sq[t.i], owner = s.players[o.owner];
    if (t.stage === 0) {
      t.stage = 1;
      const cs = [...new Set(p.cards.filter(c => CARDS[c].react === 'pay'))];
      if (cs.length) { front(s, t); ask(s, { type: 'react', actor: pid, side: 'pay', i: t.i, amt: t.r, opts: cs }); return; }
    }
    if (t.stage === 1) {
      t.stage = 2;
      const cs = [...new Set(owner.cards.filter(c => CARDS[c].react === 'own'))];
      if (t.r > 0 && cs.length) { front(s, t); ask(s, { type: 'react', actor: o.owner, side: 'own', i: t.i, amt: t.r, opts: cs }); return; }
    }
    const r = t.r;
    if (r <= 0) { log(s, `${p.name}は${o.name}で払わずにすんだ`); return; }
    pay(s, pid, o.owner, r, `${o.name}${isShopLike(o) ? 'でお買い物' : ''}`);
    stat(s, pid, 'rentPaid', r); stat(s, o.owner, 'rentGot', r);
    if (s.stats && r > s.stats[pid].maxRent) s.stats[pid].maxRent = r;
    log(s, `${p.name}は${owner.name}の${o.name}で${yen(r)}払った`);
    if (isShopLike(o)) dividends(s, o.area, r, pid);
  },
  afterRent(s, t) {
    const pid = s.cur, o = s.sq[t.i], p = s.players[pid];
    if (o.owner < 0 || o.owner === pid || p.cash < 0) return;
    const cost = o.value * RULES.fiveX, cost3 = o.value * 3, sp = spendPower(s, pid);
    const can3 = isShopLike(o) && p.cards.includes('fivex3') && sp >= cost3;
    if (sp >= cost || can3) ask(s, { type: 'fivex', actor: pid, i: t.i, cost, cost3: can3 ? cost3 : 0, can5: sp >= cost });
  },
  auction(s, t) { startAuction(s, t.i, t.seller, t.forced, t.mul); },
  resume(s, t) { if (t.then) front(s, ...t.then); },
  reask(s) { ask(s, { type: 'pre', actor: s.cur, afterAuction: true }); },
};

function giveMark(s, pid, m) {
  const p = s.players[pid];
  if (p.marks[m]) return;
  p.marks[m] = true;
  fx(s, { t: 'mark', p: pid, m });
  log(s, `${p.name}は${MARKS.find(x => x.id === m).name}のスタンプをゲット`);
}

function stat(s, pid, k, v) { if (s.stats && s.stats[pid]) s.stats[pid][k] += v; }
function finish(s, reason, pid) {
  (s.hist = s.hist || []).push(s.players.map((p, i) => total(s, i)));
  const r = rank(s);
  if (reason === 'target') {
    const k = r.findIndex(x => x.i === pid);
    const [w] = r.splice(k, 1); r.unshift(w);
  }
  s.over = { reason, p: pid, ranking: r };
  s.pend = null; s.q.length = 0;
  fx(s, { t: 'over', reason, p: pid });
  log(s, reason === 'target' ? `${pn(s, pid)}が目標金額を達成して銀行に到着！` : `${pn(s, pid)}の総資産がマイナスに……ゲーム終了`);
}

function landProperty(s, pid, i) {
  const o = s.sq[i], p = s.players[pid];
  if (o.owner < 0) {
    if (o.t === 'shop') {
      if (spendPower(s, pid) >= o.value) ask(s, { type: 'buy', actor: pid, i, cost: o.value });
    } else {
      if (spendPower(s, pid) >= RULES.lotCost) ask(s, { type: 'build', actor: pid, i });
    }
    return;
  }
  if (o.owner === pid) {
    if (o.t === 'shop' || o.b === 'conv') {
      const opts = investOpts(s, pid);
      if (opts.length && spendPower(s, pid) > 0) ask(s, { type: 'invest', actor: pid, opts, here: i });
      return;
    }
    ownLotAbility(s, pid, i);
    return;
  }
  // 他人の物件
  const owner = s.players[o.owner];
  if (p.free) {
    fx(s, { t: 'msg', text: 'フリーパスで支払いなし！' });
    log(s, `${p.name}はフリーパスで${o.name}を素通り`);
  } else if (o.t === 'lot' && o.b === 'realty') {
    p.closedLeft = 2;
    fx(s, { t: 'msg', text: `${p.name}の店が休業に` });
    log(s, `${p.name}は不動産屋に止まり、自分の店が休業に`);
  } else {
    const r = rentOf(s, i, pid);
    if (o.b === 'gate') o.fee += 10;
    if (r > 0) { front(s, { k: 'payRent', i, r, stage: 0 }, { k: 'debt', p: pid }, { k: 'afterRent', i }); return; }
    if (owner.closedLeft > 0) fx(s, { t: 'msg', text: `${o.name}は休業中` });
  }
  front(s, { k: 'debt', p: pid }, { k: 'afterRent', i });
}

function ownLotAbility(s, pid, i) {
  const o = s.sq[i], p = s.players[pid];
  switch (o.b) {
    case 'shrine': {
      const amt = Math.round(Math.max(0, total(s, pid)) * 0.05);
      gain(s, pid, amt, '開運神社のご利益'); log(s, `${p.name}は神社のご利益で${yen(amt)}`);
      break;
    }
    case 'izaka': {
      for (const q of s.players) if (q.i !== pid) { q.pos = i; q.prev = -1; fx(s, { t: 'warp', p: q.i, to: i }); }
      log(s, `${p.name}は居酒屋に全員を呼び出した`);
      break;
    }
    case 'heli':
      ask(s, { type: 'warp', actor: pid, from: i });
      return;
    case 'gate': {
      const opts = investOpts(s, pid);
      if (opts.length && spendPower(s, pid) > 0) ask(s, { type: 'invest', actor: pid, opts });
      return;
    }
    case 'live':
      if (o.rank < 3 && spendPower(s, pid) >= 100) { ask(s, { type: 'liveUp', actor: pid, i }); return; }
      break;
    case 'realty': {
      const opts = s.sq.filter(x => x.owner < 0 && (x.t === 'shop' || x.t === 'lot')).map(x => x.i);
      if (opts.length) { ask(s, { type: 'realty', actor: pid, opts, rebuild: i }); return; }
      break;
    }
  }
}

function setBuilding(s, i, b) {
  const o = s.sq[i];
  o.b = b; o.name = BUILDINGS[b].name;
  o.value = buildCost(o, b); o.fee = 10; o.rank = 0;
}

// ---------------- 競売 ----------------
function startAuction(s, i, seller, forced, mul = 1) {
  const o = s.sq[i];
  const actors = s.players.map(p => p.i).filter(j => j !== seller);
  const min = forced ? Math.round(o.value * 0.8) : Math.round(o.value * mul);
  ask(s, { type: 'auction', actor: -1, actors, i, seller, forced, min, bids: {}, timer: RULES.bidSeconds });
  fx(s, { t: 'auction', i, seller, forced });
  log(s, `${pn(s, seller)}の${o.name}が${forced ? '強制' : ''}競売に（最低${yen(min)}）`);
}

function resolveAuction(s) {
  const A = s.pend; s.pend = null;
  const o = s.sq[A.i], seller = A.seller;
  let best = -1, amt = 0;
  // 席順で手番の次の人から優先（同額時）
  for (let k = 1; k <= s.players.length; k++) {
    const j = (seller + k) % s.players.length;
    const b = A.bids[j] || 0;
    if (b >= A.min && b > amt) { best = j; amt = b; }
  }
  const tasks = [];
  if (best >= 0) {
    const cut = A.forced ? Math.round(amt * RULES.forcedCut) : 0;
    s.players[best].cash -= amt;
    s.players[seller].cash += amt - cut;
    o.owner = best;
    fx(s, { t: 'sold', i: A.i, from: seller, to: best, amt, cut });
    log(s, `${pn(s, best)}が${o.name}を${yen(amt)}で落札${cut ? `（銀行手数料${yen(cut)}）` : ''}`);
    tasks.push({ k: 'debt', p: best });
  } else {
    const pay = A.forced ? Math.round(o.value * RULES.forcedNoBid) : o.value;
    s.players[seller].cash += pay;
    o.owner = -1;
    if (o.t === 'lot') { o.b = null; o.name = '空き地'; o.value = 0; }
    fx(s, { t: 'sold', i: A.i, from: seller, to: -1, amt: pay, cut: 0 });
    log(s, `入札なし。銀行が${o.name === '空き地' ? '空き地' : o.name}を${yen(pay)}で買い取った`);
  }
  front(s, ...tasks);
}

// ---------------- イベント効果 ----------------
function holdOrCash(s, pid, id) {
  const p = s.players[pid];
  if (p.cards.length < RULES.maxCards) { p.cards.push(id); fx(s, { t: 'card', p: pid, id }); log(s, `${p.name}は「${CARDS[id].name}」を手に入れた`); }
  else { gain(s, pid, 100, 'カードが持てないので換金'); log(s, `${p.name}はカードがいっぱいなので100万円に換金`); }
}
function ownedAreas(s, pid) { return Object.keys(s.areas).filter(a => ownedInArea(s, a, pid) > 0); }
function mostHeld(s, pid) {
  const p = s.players[pid]; let best = null;
  for (const a in p.shares) if (p.shares[a] > 0 && (!best || p.shares[a] * stockPrice(s, a) > p.shares[best] * stockPrice(s, best))) best = a;
  return best;
}
function rateMul(s, a, m, why) {
  const before = stockPrice(s, a);
  s.areas[a].rate *= m;
  fx(s, { t: 'stock', a, before, after: stockPrice(s, a), why });
}

function applyEvent(s, pid, no) {
  const ev = EVENTS[no], e = ev.e, p = s.players[pid], others = s.players.filter(q => q.i !== pid);
  fx(s, { t: 'event', p: pid, no });
  log(s, `イベントNo.${String(no).padStart(2, '0')}「${ev.title}」`);
  const debtAll = () => { for (const q of s.players) front(s, { k: 'debt', p: q.i }); };
  switch (e.k) {
    case 'cash': gain(s, pid, e.v, ev.title); break;
    case 'cashSal': gain(s, pid, salary(s, pid) * e.r, ev.title); break;
    case 'collect': for (const q of others) pay(s, q.i, pid, e.v, ev.title); debtAll(); break;
    case 'collectShops': {
      const n = s.sq.filter(o => o.owner === pid).length;
      if (n) { for (const q of others) pay(s, q.i, pid, e.v * n, ev.title); debtAll(); }
      break;
    }
    case 'party': gain(s, pid, e.me, ev.title); for (const q of others) gain(s, q.i, e.all, ev.title); break;
    case 'card': holdOrCash(s, pid, e.id); break;
    case 'again': front(s, { k: 'roll' }); s.q = s.q.filter(t => t.k !== 'endTurn'); s.q.push({ k: 'endTurn' }); break;
    case 'mark': {
      const miss = MARKS.filter(m => !p.marks[m.id]);
      if (miss.length) giveMark(s, pid, miss[ri(s, miss.length)].id);
      else gain(s, pid, 150, 'スタンプ満タンのおまけ');
      break;
    }
    case 'loseMark': {
      const has = MARKS.filter(m => p.marks[m.id]);
      if (has.length) { const m = has[ri(s, has.length)]; delete p.marks[m.id]; fx(s, { t: 'unmark', p: pid, m: m.id }); }
      break;
    }
    case 'warpBank': warpTo(s, pid, s.bank); break;
    case 'warpCheck': {
      const opts = s.sq.filter(o => o.t === 'check' && !p.marks[o.mark]).map(o => o.i);
      if (opts.length) ask(s, { type: 'warpPick', actor: pid, opts, land: true });
      break;
    }
    case 'warpChoose': ask(s, { type: 'warpPick', actor: pid, opts: s.sq.map(o => o.i).filter(i => i !== p.pos), land: true }); break;
    case 'warpRandom': {
      let to; do { to = ri(s, s.sq.length); } while (to === p.pos);
      p.pos = to; p.prev = -1; fx(s, { t: 'warp', p: pid, to });
      break; // 移動のみ（止まった効果はなし）
    }
    case 'freeInvest': {
      const opts = investOpts(s, pid);
      if (opts.length) ask(s, { type: 'freeInvest', actor: pid, opts, v: e.v });
      else gain(s, pid, Math.round(e.v / 2), '増資先がないので半額をもらった');
      break;
    }
    case 'shares': ask(s, { type: 'areaPick', actor: pid, why: 'shares', n: e.n }); break;
    case 'areaUp': ask(s, { type: 'areaPick', actor: pid, why: 'up', r: e.r }); break;
    case 'myAreaUp': {
      const as = ownedAreas(s, pid);
      if (as.length) for (const a of as) rateMul(s, a, 1 + e.r, ev.title);
      else gain(s, pid, 150, '店がないので代わりに');
      break;
    }
    case 'myAreaDown': { const a = mostHeld(s, pid); if (a) rateMul(s, a, 1 - e.r, ev.title); break; }
    case 'crashSelf': {
      const a = mostHeld(s, pid); if (a) rateMul(s, a, 1 - e.r, ev.title);
      holdOrCash(s, pid, 'crash');
      break;
    }
    case 'stockPct': gain(s, pid, stockValue(s, pid) * e.r, ev.title); break;
    case 'shopPct': gain(s, pid, shopValue(s, pid) * e.r, ev.title); break;
    case 'rentBoost': p.boost = true; fx(s, { t: 'msg', text: '買い物料1.5倍！' }); break;
    case 'levelUp': {
      const amt = salary(s, pid); p.marks = {}; p.level++;
      gain(s, pid, amt, 'サラリー'); fx(s, { t: 'levelup', p: pid, level: p.level, amt });
      break;
    }
    case 'pay': pay(s, pid, -1, e.v, ev.title); front(s, { k: 'debt', p: pid }); break;
    case 'payPct': pay(s, pid, -1, Math.max(0, p.cash) * e.r, ev.title); break;
    case 'paySal': pay(s, pid, -1, salary(s, pid) * e.r, ev.title); front(s, { k: 'debt', p: pid }); break;
    case 'payShopPct': pay(s, pid, -1, shopValue(s, pid) * e.r, ev.title); front(s, { k: 'debt', p: pid }); break;
    case 'payStockPct': pay(s, pid, -1, stockValue(s, pid) * e.r, ev.title); front(s, { k: 'debt', p: pid }); break;
    case 'payPerShop': { const n = s.sq.filter(o => o.owner === pid).length; pay(s, pid, -1, n * e.v, ev.title); front(s, { k: 'debt', p: pid }); break; }
    case 'payAll': for (const q of others) pay(s, pid, q.i, e.v, ev.title); front(s, { k: 'debt', p: pid }); break;
    case 'loseCard': if (p.cards.length) { const k = ri(s, p.cards.length); const [c] = p.cards.splice(k, 1); fx(s, { t: 'uncard', p: pid, id: c }); } break;
    case 'skip': p.skip = true; break;
    case 'snailSelf': p.snail = true; break;
    case 'closeMine': p.closedLeft = 2; fx(s, { t: 'msg', text: `${p.name}の店が休業` }); break;
    case 'shopDown': {
      const mine = s.sq.filter(o => o.owner === pid && isShopLike(o)).sort((a, b) => b.value - a.value);
      if (mine.length) { const o = mine[0]; const base = o.t === 'lot' ? convCost(o) : o.base; o.value = Math.max(base, Math.round(o.value * (1 - e.r))); fx(s, { t: 'value', i: o.i }); }
      break;
    }
    default: throw new Error('unknown event kind ' + e.k);
  }
}

function warpTo(s, pid, to, land = true) {
  const p = s.players[pid];
  p.pos = to; p.prev = -1;
  fx(s, { t: 'warp', p: pid, to });
  if (!land) return;
  // 到着扱い: マスの「入る」効果 + 止まった効果
  s.q = s.q.filter(t => t.k !== 'endTurn');
  front(s, { k: 'enter', i: to, final: true }, { k: 'land', i: to });
}

// ---------------- 公開API ----------------
export function legalActor(s, pid) {
  if (!s.pend || s.over) return false;
  if (s.pend.type === 'auction') return s.pend.actors.includes(pid) && !(pid in s.pend.bids);
  return s.pend.actor === pid;
}

// action = { t: ..., ... }。不正なら { ok:false, err }
export function dispatch(s, pid, a) {
  if (s.over) return { ok: false, err: 'ゲームは終了しています' };
  if (!legalActor(s, pid)) return { ok: false, err: 'あなたの番ではありません' };
  s.fx = [];
  const P = s.pend, p = s.players[pid];
  const err = handle(s, P, pid, p, a);
  if (err) return { ok: false, err };
  run(s);
  return { ok: true };
}

function done(s) { s.pend = null; }

function handle(s, P, pid, p, a) {
  switch (P.type) {
    case 'pre':
      if (a.t === 'roll') { done(s); front(s, { k: 'roll', mode: a.mode, fixed: a.fixed }); return; }
      if (a.t === 'card') return useCard(s, pid, a);
      if (a.t === 'rebuild') {
        const o = s.sq[a.i];
        if (!o || o.owner !== pid || o.t !== 'lot' || !o.b) return '自分の空き地の建物を選んでください';
        if (s.rebuilt) return '改築は1ターンに1回までです';
        if (!BUILDINGS[a.b] || a.b === o.b) return '別の建物を選んでください';
        const cost = rebuildCost(s, a.i, a.b);
        if (spendPower(s, pid) < cost) return 'お金が足りません';
        done(s); s.rebuilt = true;
        const before = stockPrice(s, o.area);
        p.cash -= cost; setBuilding(s, a.i, a.b);
        fx(s, { t: 'buy', p: pid, i: a.i, amt: cost });
        fx(s, { t: 'stock', a: o.area, before, after: stockPrice(s, o.area), why: '改築' });
        log(s, `${p.name}は${BUILDINGS[a.b].name}に改築（${yen(cost)}）`);
        front(s, { k: 'debt', p: pid }, { k: 'reask' });
        return;
      }
      if (a.t === 'auction') {
        const o = s.sq[a.i];
        if (!o || o.owner !== pid) return '自分の物件を選んでください';
        done(s);
        front(s, { k: 'auction', i: a.i, seller: pid, forced: false }, { k: 'resume', then: [{ k: 'reask' }] });
        return;
      }
      return '不明な操作';
    case 'dir':
      if (a.t !== 'dir' || !P.opts.includes(a.to)) return '進めない方向です';
      done(s); s.mv.choose = a.to; front(s, { k: 'step' }); return;
    case 'buy':
      done(s);
      if (a.t === 'yes') {
        if (spendPower(s, pid) < P.cost) return;
        p.cash -= P.cost; s.sq[P.i].owner = pid;
        fx(s, { t: 'buy', p: pid, i: P.i, amt: P.cost });
        log(s, `${p.name}は${s.sq[P.i].name}を${yen(P.cost)}で購入`);
        front(s, { k: 'debt', p: pid });
      }
      return;
    case 'build': {
      if (a.t === 'no') { done(s); return; }
      if (a.t !== 'build' || !BUILDINGS[a.b]) return '建物を選んでください';
      const cost = buildCost(s.sq[P.i], a.b);
      if (spendPower(s, pid) < cost) return 'お金が足りません';
      done(s);
      p.cash -= cost; s.sq[P.i].owner = pid; setBuilding(s, P.i, a.b);
      fx(s, { t: 'buy', p: pid, i: P.i, amt: cost });
      log(s, `${p.name}は空き地に${BUILDINGS[a.b].name}を建てた`);
      front(s, { k: 'debt', p: pid });
      return;
    }
    case 'invest': {
      if (a.t === 'no') { done(s); return; }
      if (a.t !== 'invest' || !P.opts.includes(a.i)) return '増資する店を選んでください';
      const amt = Math.floor(a.amt);
      const lim = investLimit(s, pid, a.i);
      if (!(amt > 0) || amt > lim) return `増資できるのは${yen(lim)}までです`;
      done(s);
      const o = s.sq[a.i], before = stockPrice(s, o.area);
      const up = p.boostInv ? Math.min(investRoom(s, a.i), Math.round(amt * RULES.boostInv)) : amt;
      p.cash -= amt; o.value += up; stat(s, pid, 'invest', amt);
      fx(s, { t: 'invest', p: pid, i: a.i, amt: up, paid: amt });
      fx(s, { t: 'stock', a: o.area, before, after: stockPrice(s, o.area), why: '増資' });
      log(s, `${p.name}は${o.name}に${yen(amt)}増資`);
      front(s, { k: 'debt', p: pid });
      return;
    }
    case 'fivex': {
      const three = a.t === 'yes3' && P.cost3 > 0 && p.cards.includes('fivex3');
      if (a.t === 'yes' && P.can5 === false) return '5倍買いするお金が足りません';
      done(s);
      if (a.t === 'yes' || three) {
        const cost = three ? P.cost3 : P.cost;
        if (spendPower(s, pid) < cost) return;
        const o = s.sq[P.i], prev = o.owner;
        p.cash -= cost;
        // 持ち主には店価格の3倍（3倍買い券なら払った全額）、残りは銀行へ
        s.players[prev].cash += o.value * RULES.fiveXToOwner;
        o.owner = pid;
        if (three) { p.cards.splice(p.cards.indexOf('fivex3'), 1); fx(s, { t: 'usecard', p: pid, id: 'fivex3' }); }
        fx(s, { t: 'fivex', p: pid, from: prev, i: P.i, amt: cost, three }); stat(s, pid, 'fivex', 1);
        log(s, `${p.name}が${o.name}を${three ? '3倍買い券で' : '5倍買い！'}（${yen(cost)}）`);
        front(s, { k: 'debt', p: pid });
      }
      return;
    }
    case 'react': {
      if (a.t === 'no') { done(s); return; }
      if (a.t !== 'react' || !P.opts.includes(a.id) || !p.cards.includes(a.id)) return 'カードを選んでください';
      done(s);
      const task = s.q.find(t => t.k === 'payRent');
      p.cards.splice(p.cards.indexOf(a.id), 1);
      fx(s, { t: 'usecard', p: pid, id: a.id });
      if (task) {
        const before = task.r;
        if (a.id === 'halfpay') task.r = Math.round(task.r / 2);
        if (a.id === 'shield') task.r = 0;
        if (a.id === 'rentup') task.r = task.r * 2;
        log(s, `${p.name}の「${CARDS[a.id].name}」で支払いが${yen(before)}→${yen(task.r)}に`);
      }
      return;
    }
    case 'stock': return stockAction(s, P, pid, p, a);
    case 'cardshop': {
      if (a.t === 'no') { done(s); return; }
      const c = CARDS[a.id];
      if (a.t !== 'cardBuy' || !c || !shopCards(s).includes(a.id)) return 'そのカードは売っていません';
      if (p.cards.length >= RULES.maxCards) return 'カードは3枚までです';
      const price = cardPrice(s, a.id);
      if (p.cash < price) return 'お金が足りません';
      p.cash -= price; p.cards.push(a.id);
      fx(s, { t: 'card', p: pid, id: a.id, amt: price });
      log(s, `${p.name}は「${c.name}」を買った`);
      s.pend = { ...P, id: ++s.seq };
      return;
    }
    case 'event': {
      if (a.t !== 'event' || !(a.k >= 0 && a.k < 3)) return 'イベントを選んでください';
      done(s); applyEvent(s, pid, P.opts[a.k]); return;
    }
    case 'liquidate': {
      if (a.t === 'auto') { done(s); autoLiquidate(s, pid); return; }
      if (a.t !== 'sell') return '売る株を選んでください';
      const n = Math.min(Math.floor(a.n), p.shares[a.a] || 0);
      if (!(n > 0)) return '株数が不正です';
      done(s);
      const pr = liquidPrice(s, a.a);
      p.shares[a.a] -= n; p.cash += pr * n;
      fx(s, { t: 'stockSell', p: pid, a: a.a, n, amt: pr * n, forced: true });
      log(s, `${p.name}は${s.areas[a.a].name}の株を${n}株、相場の90%で売却`);
      return;
    }
    case 'forceSell': {
      if (a.t !== 'pick' || !P.opts.includes(a.i)) return '競売に出す物件を選んでください';
      done(s);
      front(s, { k: 'auction', i: a.i, seller: pid, forced: true });
      return;
    }
    case 'auction': {
      if (a.t !== 'bid') return '入札額を入力してください';
      let amt = Math.max(0, Math.floor(a.amt || 0));
      if (amt > 0 && amt < P.min) return `最低入札額は${yen(P.min)}です`;
      if (amt > spendPower(s, pid)) return '出せる金額を超えています';
      P.bids[pid] = amt;
      if (P.actors.every(j => j in P.bids)) resolveAuction(s);
      return;
    }
    case 'warp':
      if (a.t === 'no') { done(s); return; }
      if (a.t !== 'pick' || !s.sq[a.i] || (s.sq[a.i].t === 'lot' && s.sq[a.i].b === 'heli')) return 'そこには飛べません';
      done(s); warpTo(s, pid, a.i); return;
    case 'warpPick':
      if (a.t !== 'pick' || !P.opts.includes(a.i)) return '移動先を選んでください';
      done(s); warpTo(s, pid, a.i, P.land); return;
    case 'liveUp':
      done(s);
      if (a.t === 'yes') {
        const o = s.sq[P.i]; p.cash -= 100; o.rank++; o.value += 100;
        fx(s, { t: 'invest', p: pid, i: P.i, amt: 100 });
        log(s, `${p.name}のライブハウスがランク${o.rank}に`);
        front(s, { k: 'debt', p: pid });
      }
      return;
    case 'realty': {
      if (a.t === 'no') { done(s); return; }
      if (a.t !== 'pick' || !P.opts.includes(a.i)) return '物件を選んでください';
      const o = s.sq[a.i];
      done(s);
      if (o.t === 'shop') {
        if (spendPower(s, pid) < o.value) { s.pend = P; return 'お金が足りません'; }
        p.cash -= o.value; o.owner = pid; fx(s, { t: 'buy', p: pid, i: a.i, amt: o.value });
        log(s, `${p.name}は不動産屋で${o.name}を購入`);
        front(s, { k: 'debt', p: pid });
      } else ask(s, { type: 'build', actor: pid, i: a.i });
      return;
    }
    case 'rebuild': {
      if (a.t === 'no') { done(s); return; }
      if (a.t !== 'build' || !BUILDINGS[a.b]) return '建物を選んでください';
      const o = s.sq[P.i];
      if (a.b === o.b) return 'すでにその建物です';
      const cost = rebuildCost(s, P.i, a.b);
      if (spendPower(s, pid) < cost) return 'お金が足りません';
      done(s);
      const before = stockPrice(s, o.area);
      p.cash -= cost; setBuilding(s, P.i, a.b);
      fx(s, { t: 'buy', p: pid, i: P.i, amt: cost });
      fx(s, { t: 'stock', a: o.area, before, after: stockPrice(s, o.area), why: '改築' });
      log(s, `${p.name}は${BUILDINGS[a.b].name}に改築（${yen(cost)}）`);
      front(s, { k: 'debt', p: pid });
      return;
    }
    case 'freeInvest': {
      if (a.t !== 'pick' || !P.opts.includes(a.i)) return '店を選んでください';
      done(s);
      const o = s.sq[a.i], before = stockPrice(s, o.area);
      const amt = Math.min(P.v, investRoom(s, a.i));
      o.value += amt;
      fx(s, { t: 'invest', p: pid, i: a.i, amt, free: true });
      fx(s, { t: 'stock', a: o.area, before, after: stockPrice(s, o.area), why: '無料増資' });
      log(s, `${o.name}が無料で${yen(amt)}増資された`);
      return;
    }
    case 'areaPick': {
      if (a.t !== 'pick' || !s.areas[a.a]) return 'エリアを選んでください';
      done(s);
      if (P.why === 'shares') { p.shares[a.a] += P.n; fx(s, { t: 'stockBuy', p: pid, a: a.a, n: P.n, amt: 0 }); log(s, `${p.name}は${s.areas[a.a].name}の株を${P.n}株もらった`); }
      else rateMul(s, a.a, P.why === 'down' ? 1 - P.r : 1 + P.r, P.why === 'down' ? '株価ダウン' : '株価アップ');
      return;
    }
    case 'playerPick': {
      if (a.t !== 'pick' || a.p === pid || !s.players[a.p]) return '相手を選んでください';
      done(s);
      const q = s.players[a.p];
      if (P.why === 'close') { q.closedLeft = Math.max(q.closedLeft, 1); fx(s, { t: 'msg', text: `${q.name}の店が休業！` }); log(s, `${p.name}は${q.name}の店を休業させた`); }
      if (P.why === 'snail') { q.snail = true; fx(s, { t: 'msg', text: `${q.name}に のろのろ呪文！` }); log(s, `${p.name}は${q.name}に のろのろ呪文`); }
      return;
    }
  }
  return '不明な状態';
}

function useCard(s, pid, a) {
  const p = s.players[pid];
  if (s.usedCard) return 'カードは1ターンに1枚までです';
  const k = p.cards.indexOf(a.id);
  if (k < 0) return 'そのカードを持っていません';
  const id = a.id;
  if (CARDS[id].react) return 'このカードは決まった場面で使います';
  if (id === 'auction2') {
    const o = s.sq[a.i];
    if (!o || o.owner !== pid) return '競売に出す自分の物件を選んでください';
    p.cards.splice(k, 1); s.usedCard = true;
    fx(s, { t: 'usecard', p: pid, id });
    log(s, `${p.name}は「${CARDS[id].name}」で${o.name}を競売に（最低${yen(o.value * 2)}）`);
    s.pend = null;
    front(s, { k: 'auction', i: a.i, seller: pid, forced: false, mul: 2 }, { k: 'resume', then: [{ k: 'reask' }] });
    return;
  }
  if (id === 'wild') {
    const miss = MARKS.filter(m => !p.marks[m.id]);
    if (!miss.length) return 'スタンプはそろっています';
    const m = a.m && miss.find(x => x.id === a.m) ? a.m : miss[0].id;
    p.cards.splice(k, 1); s.usedCard = true; fx(s, { t: 'usecard', p: pid, id });
    giveMark(s, pid, m);
    s.pend = { ...s.pend, id: ++s.seq };
    return;
  }
  p.cards.splice(k, 1); s.usedCard = true;
  fx(s, { t: 'usecard', p: pid, id });
  log(s, `${p.name}は「${CARDS[id].name}」を使った`);
  const reask = () => { s.pend = { ...s.pend, id: ++s.seq }; };
  switch (id) {
    case 'double': case 'slow': case 'high': case 'triple':
      s.pend = null; front(s, { k: 'roll', mode: id }); return;
    case 'pick': {
      const v = Math.max(1, Math.min(6, Math.floor(a.v || 0)));
      if (!(a.v >= 1 && a.v <= 6)) { p.cards.splice(k, 0, id); s.usedCard = false; return '1〜6の目を選んでください'; }
      s.pend = null; front(s, { k: 'roll', fixed: v }); return;
    }
    case 'bankx': s.pend = null; warpTo(s, pid, s.bank); return;
    case 'coupon': p.coupon = true; reask(); return;
    case 'free': p.free = true; reask(); return;
    case 'plus3': p.plus = 3; reask(); return;
    case 'uturn': p.prev = -1; reask(); return;
    case 'boostinv': p.boostInv = true; reask(); return;
    case 'bonus': p.boost = true; reask(); return;
    case 'boom': case 'crash':
      if (!s.areas[a.a]) { p.cards.splice(k, 0, id); s.usedCard = false; return 'エリアを選んでください'; }
      rateMul(s, a.a, id === 'boom' ? 1.1 : 0.9, CARDS[id].name); reask(); return;
    case 'close': case 'snail': {
      const q = s.players[a.p];
      if (!q || (a.p === pid && id === 'close')) { p.cards.splice(k, 0, id); s.usedCard = false; return '相手を選んでください'; }
      let tg = q;
      const mk = a.p !== pid ? q.cards.indexOf('counter') : -1;
      if (mk >= 0) { q.cards.splice(mk, 1); fx(s, { t: 'usecard', p: q.i, id: 'counter' }); log(s, `${q.name}のはね返しミラーで${p.name}にはね返った`); tg = p; }
      if (id === 'close') { tg.closedLeft = Math.max(tg.closedLeft, 1); fx(s, { t: 'msg', text: `${tg.name}の店が休業！` }); }
      else { tg.snail = true; fx(s, { t: 'msg', text: a.p === pid ? `${tg.name}は のろのろ呪文で慎重に進む` : `${tg.name}に のろのろ呪文！` }); }
      reask(); return;
    }
  }
}

function stockAction(s, P, pid, p, a) {
  if (a.t === 'no' || a.t === 'done') {
    s.pend = null;
    if (P.investAfter) {
      const opts = investOpts(s, pid);
      if (opts.length && spendPower(s, pid) > 0) ask(s, { type: 'invest', actor: pid, opts });
    }
    return;
  }
  const A = s.areas[a.a];
  if (!A) return 'エリアを選んでください';
  const n = Math.floor(a.n);
  if (!(n > 0)) return '株数を入力してください';
  if (a.t === 'buy') {
    if (P.bought) return '株を買えるのは1回につき1エリアまでです';
    if ((P.sold || []).includes(a.a) || (s.tradeLock || {})[a.a] === 'sell') return 'このターンに売ったエリアの株は買い戻せません';
    if (n > RULES.stockMaxBuy) return '1回に買えるのは99株までです';
    const before = stockPrice(s, a.a);
    const pr = tradePrice(s, a.a, n, 'buy');
    if (pr * n > p.cash) return '現金が足りません';
    p.cash -= pr * n; p.shares[a.a] += n;
    if (n >= RULES.stockBigTrade) A.rate *= RULES.stockRateStep;
    fx(s, { t: 'stockBuy', p: pid, a: a.a, n, amt: pr * n });
    if (n >= RULES.stockBigTrade) fx(s, { t: 'stock', a: a.a, before, after: stockPrice(s, a.a), why: '大口買い' });
    log(s, `${p.name}は${A.name}の株を${n}株購入（${yen(pr * n)}）`);
    (s.tradeLock = s.tradeLock || {})[a.a] = 'buy';
    s.pend = { ...P, id: ++s.seq, bought: a.a };
    return;
  }
  if (a.t === 'sell') {
    if (!P.sell) return 'ここでは株を売れません';
    if (P.bought === a.a || (s.tradeLock || {})[a.a] === 'buy') return 'このターンに買ったエリアの株はすぐには売れません';
    if (n > p.shares[a.a]) return '株が足りません';
    const before = stockPrice(s, a.a);
    const pr = tradePrice(s, a.a, n, 'sell');
    p.cash += pr * n; p.shares[a.a] -= n;
    if (n >= RULES.stockBigTrade) A.rate /= RULES.stockRateStep;
    fx(s, { t: 'stockSell', p: pid, a: a.a, n, amt: pr * n });
    if (n >= RULES.stockBigTrade) fx(s, { t: 'stock', a: a.a, before, after: stockPrice(s, a.a), why: '大口売り' });
    log(s, `${p.name}は${A.name}の株を${n}株売却（${yen(pr * n)}）`);
    (s.tradeLock = s.tradeLock || {})[a.a] = 'sell';
    s.pend = { ...P, id: ++s.seq, sold: [...(P.sold || []), a.a] };
    return;
  }
  return '不明な操作';
}

// 現金マイナス時の自動売却: 少ない枚数で済むよう高い株から
export function autoLiquidate(s, pid) {
  const p = s.players[pid];
  const areas = Object.keys(p.shares).filter(a => p.shares[a] > 0).sort((x, y) => liquidPrice(s, y) - liquidPrice(s, x));
  for (const a of areas) {
    if (p.cash >= 0) break;
    const pr = liquidPrice(s, a);
    const n = Math.min(p.shares[a], Math.max(1, Math.ceil(-p.cash / Math.max(1, pr))));
    p.shares[a] -= n; p.cash += pr * n;
    fx(s, { t: 'stockSell', p: pid, a, n, amt: pr * n, forced: true });
    log(s, `${p.name}は${s.areas[a].name}の株を${n}株、相場の90%で売却`);
  }
}

// 観戦・UI 用の便利関数
export function eventLabel(no) { return `No.${Math.floor(no / 10)}X`; }
export { EVENTS };
