// ボットの意思決定（ソロ対戦の相手・バランス検証用）
import { RULES, BUILDINGS, MARKS, CARDS } from './data.js';
import * as E from './engine.js';

const has = (p, id) => p.cards.includes(id);

function leader(s, pid) {
  let best = -1, bt = -Infinity;
  for (const q of s.players) if (q.i !== pid) { const t = E.total(s, q.i); if (t > bt) { bt = t; best = q.i; } }
  return best;
}
function bestShareArea(s, pid) {
  const p = s.players[pid]; let best = null, bv = 0;
  for (const a in s.areas) {
    const own = E.ownedInArea(s, a, pid);
    const v = own * 3 + p.shares[a] * E.stockPrice(s, a) / 200;
    if (v > bv) { bv = v; best = a; }
  }
  return best || Object.keys(s.areas)[0];
}
function rng(s) { return ((s.seq * 2654435761) >>> 0) / 4294967296; }

// 移動先の評価（残り歩数で行ける全ルートを列挙）
function routeScore(s, pid, path) {
  const p = s.players[pid];
  const marks = { ...p.marks };
  let score = 0, salaryGot = false;
  for (let k = 0; k < path.length; k++) {
    const o = s.sq[path[k]];
    if (o.t === 'check' && !marks[o.mark]) { marks[o.mark] = true; score += 260; }
    if (o.t === 'bank') {
      if (MARKS.every(m => marks[m.id])) { score += E.salary(s, pid) + 400; salaryGot = true; for (const m of MARKS) delete marks[m.id]; }
      else score += 30;
      if (E.total(s, pid) >= s.target) score += 1e6;
    }
    if (k < path.length - 1 && o.t === 'lot' && o.b === 'gate' && o.owner >= 0 && o.owner !== pid) score -= o.fee;
  }
  const end = s.sq[path[path.length - 1]];
  if (end.t === 'shop' || end.t === 'lot') {
    if (end.owner < 0) score += (end.t === 'lot' ? 120 : 90) * (p.cash > (end.value || 200) ? 1 : 0.2);
    else if (end.owner === pid) score += 70;
    else score -= E.rentOf(s, end.i, pid) * 1.2;
  } else if (end.t === 'event') score += 60;
  else if (end.t === 'lucky') score += 80;
  else if (end.t === 'cardshop') score += p.cards.length < 3 ? 30 : 0;
  else if (end.t === 'stockshop') score += 25;
  // 次の目標（足りないスタンプ・銀行）への近さ
  const goal = MARKS.every(m => marks[m.id]) || salaryGot ? [s.bank] : s.sq.filter(o => o.t === 'check' && !marks[o.mark]).map(o => o.i);
  score -= distTo(s, end.i, goal) * 12;
  return score;
}
function distTo(s, from, goals) {
  if (!goals.length) return 0;
  const seen = new Map([[from, 0]]); const q = [from];
  while (q.length) {
    const x = q.shift(); if (goals.includes(x)) return seen.get(x);
    for (const y of s.adj[x]) if (!seen.has(y)) { seen.set(y, seen.get(x) + 1); q.push(y); }
  }
  return 99;
}
function paths(s, start, prev, left) {
  const out = [];
  const go = (pos, pv, n, acc) => {
    if (n === 0) { out.push(acc); return; }
    let opts = s.adj[pos].filter(j => j !== pv); if (!opts.length) opts = s.adj[pos];
    for (const j of opts) { if (out.length > 4000) return; go(j, pos, n - 1, [...acc, j]); }
  };
  go(start, prev, left, []);
  return out;
}
export function chooseDir(s, pid, P) {
  const p = s.players[pid];
  let best = P.opts[0], bs = -Infinity;
  for (const first of P.opts) {
    const ps = paths(s, first, p.pos, P.left - 1).map(x => [first, ...x]);
    let m = -Infinity; for (const path of ps) m = Math.max(m, routeScore(s, pid, path));
    if (m > bs) { bs = m; best = first; }
  }
  return best;
}

// 盤上で払う可能性がある最大の買い物料（つよいCPUはこれを現金で残す）
function maxRentRisk(s, pid) {
  let m = 0; for (const o of s.sq) if (o.owner >= 0 && o.owner !== pid) m = Math.max(m, E.rentOf(s, o.i, pid));
  return m;
}
export function botAction(s, pid) {
  const P = s.pend, p = s.players[pid];
  const cash = p.cash, sp = E.spendPower(s, pid);
  const hard = p.cpu === 'hard';
  const reserve = hard ? Math.round(maxRentRisk(s, pid) * 0.2) : 0;
  const insiderStyle = p.style === 'insider';
  switch (P.type) {
    case 'pre': {
      if (!P.afterAuction && cash < 60) {
        const mine = s.sq.filter(o => o.owner === pid).sort((a, b) => a.value - b.value);
        if (mine.length && rng(s) < 0.3) return { t: 'auction', i: mine[0].i };
      }
      // 改築（1ターン1回）: 2軒以上持つエリアの空き地はコンビニにして独占の買い物料を狙う
      if (!s.rebuilt && p.cpu !== 'easy') {
        const lot = s.sq.find(o => o.owner === pid && o.t === 'lot' && o.b && o.b !== 'conv' && E.ownedInArea(s, o.area, pid) >= 2 && E.rebuildCost(s, o.i, 'conv') + 400 + reserve <= cash);
        if (lot) return { t: 'rebuild', i: lot.i, b: 'conv' };
      }
      if (!s.usedCard) {
        const miss = MARKS.filter(m => !p.marks[m.id]);
        if (has(p, 'wild') && miss.length === 1) return { t: 'card', id: 'wild', m: miss[0].id };
        const L = leader(s, pid);
        if (has(p, 'close') && L >= 0) return { t: 'card', id: 'close', p: L };
        if (has(p, 'snail') && L >= 0) return { t: 'card', id: 'snail', p: L };
        if (has(p, 'crash') && L >= 0) return { t: 'card', id: 'crash', a: bestShareArea(s, L) };
        if (has(p, 'boom')) return { t: 'card', id: 'boom', a: bestShareArea(s, pid) };
        if (has(p, 'bonus') && s.sq.some(o => o.owner === pid)) return { t: 'card', id: 'bonus' };
        if (has(p, 'bankx') && (miss.length === 0 || E.total(s, pid) >= s.target)) return { t: 'card', id: 'bankx' };
        if (has(p, 'free') && maxRentRisk(s, pid) >= Math.max(200, cash * 0.3)) return { t: 'card', id: 'free' };
        if (has(p, 'auction2') && (cash < 300 || rng(s) < 0.15)) {
          const mine = s.sq.filter(o => o.owner === pid).sort((a, b) => b.value - a.value)[0];
          if (mine) return { t: 'card', id: 'auction2', i: mine.i };
        }
        if (has(p, 'boostinv') && s.sq.some(o => o.owner === pid && E.investRoom(s, o.i) > 100) && cash > 600 && rng(s) < 0.4) return { t: 'card', id: 'boostinv' };
        if (has(p, 'triple') && rng(s) < 0.5) return { t: 'card', id: 'triple' };
        if (has(p, 'plus3') && rng(s) < 0.4) return { t: 'card', id: 'plus3' };
        if (has(p, 'uturn') && rng(s) < 0.2) return { t: 'card', id: 'uturn' };
        if (has(p, 'double') && rng(s) < 0.5) return { t: 'card', id: 'double' };
        if (has(p, 'high') && rng(s) < 0.4) return { t: 'card', id: 'high' };
        if (has(p, 'coupon') && rng(s) < 0.4) return { t: 'card', id: 'coupon' };
        if (has(p, 'pick')) return { t: 'card', id: 'pick', v: 1 + Math.floor(rng(s) * 6) };
      }
      return { t: 'roll' };
    }
    case 'dir':
      // よわい: ときどき適当に道を選ぶ
      if (p.cpu === 'easy' && rng(s) < 0.5) return { t: 'dir', to: P.opts[Math.floor(rng(s) * P.opts.length)] };
      return { t: 'dir', to: chooseDir(s, pid, P) };
    case 'buy': return { t: (insiderStyle ? sp : cash) >= P.cost + (p.cpu === 'easy' ? 300 : 0) + Math.round(reserve / 2) ? 'yes' : 'no' };
    case 'build': {
      const o = s.sq[P.i];
      const own = E.ownedInArea(s, o.area, pid);
      const cc = E.convCost(o);
      if ((own >= 1 || s.allLots) && cash >= cc + 300) return { t: 'build', b: 'conv' };
      if (cash < 200) return { t: 'no' };
      const pool = ['shrine', 'shrine', 'heli', 'gate', 'live', 'izaka', 'realty'];
      return { t: 'build', b: pool[Math.floor(rng(s) * pool.length)] };
    }
    case 'invest': {
      if (cash < 150) return { t: 'no' };
      let best = P.opts[0], bv = -1;
      // 増資先はどのエリアでも選べる: 持ち株が多いエリア（株価も上がる）→ 所有数が多いエリア → 余地の大きい店
      for (const i of P.opts) { const o = s.sq[i]; const v = (insiderStyle || hard ? p.shares[o.area] * 2000 : 0) + E.ownedInArea(s, o.area, pid) * 1000 + E.investRoom(s, i); if (v > bv) { bv = v; best = i; } }
      const bo = s.sq[best];
      const insider = p.shares[bo.area] >= 10 || E.ownedInArea(s, bo.area, pid) >= 2;
      const lim = E.investLimit(s, pid, best);
      const amt = insiderStyle ? lim : Math.min(lim, cash - (insider || hard ? 50 : 150) - reserve);
      return amt > 0 ? { t: 'invest', i: best, amt } : { t: 'no' };
    }
    case 'fivex': {
      if (p.cpu === 'easy') return { t: 'no' };
      const o = s.sq[P.i];
      const own = E.ownedInArea(s, o.area, pid), n = E.areaSize(s, o.area);
      // 3倍買い券があれば、エリアの半分以上になる店なら安く買う
      if (P.cost3 && own + 1 >= Math.ceil(n / 2) && sp - P.cost3 > 200) return { t: 'yes3' };
      if (P.can5 === false) return { t: 'no' };
      // 独占が完成するなら株を売ってでも買う。過半数になるなら余裕があれば買う
      if (own + 1 === n) return { t: sp - P.cost > 100 ? 'yes' : 'no' };
      const good = own + 1 >= Math.ceil(n * 0.6);
      return { t: good && sp - P.cost > 400 ? 'yes' : 'no' };
    }
    case 'stock': {
      if (p.style === 'pump') {
        const lock = s.tradeLock || {};
        for (const a in p.shares) if (p.shares[a] >= 10 && lock[a] !== 'buy' && P.bought !== a && P.sell) return { t: 'sell', a, n: p.shares[a] };
        if (!P.bought) {
          const cand = Object.keys(s.areas).filter(a => lock[a] !== 'sell' && !(P.sold || []).includes(a)).sort((x, y) => E.stockPrice(s, y) - E.stockPrice(s, x));
          for (const a of cand) { const n = Math.min(RULES.stockMaxBuy, Math.floor((cash - 50) / (E.stockPrice(s, a) * 1.08))); if (n >= 10) return { t: 'buy', a, n }; }
        }
        return { t: 'done' };
      }
      if (insiderStyle && !P.bought) {
        // 増資余地の大きいエリアの株を限界まで買う
        let best = null, bv = 0;
        for (const a in s.areas) {
          if ((P.sold || []).includes(a) || (s.tradeLock || {})[a] === 'sell') continue;
          const room = s.areas[a].tiles.filter(i => s.sq[i].owner === pid && E.isShopLike(s.sq[i])).reduce((t, i) => t + E.investRoom(s, i), 0);
          if (room > bv) { bv = room; best = a; }
        }
        if (best) {
          const n = Math.min(RULES.stockMaxBuy, Math.floor((cash - 50) / (E.stockPrice(s, best) * 1.08)));
          if (n > 0) return { t: 'buy', a: best, n };
        }
        return { t: 'done' };
      }
      if (!P.bought) {
        const a = bestShareArea(s, pid);
        const pr = E.stockPrice(s, a);
        const own = E.ownedInArea(s, a, pid);
        // 2軒以上持つエリアは「株を買ってから増資」狙いで積極的に、それ以外は余裕があるときだけ
        const keep = (hard ? (own >= 2 ? 100 : 600) : (own >= 2 ? 300 : 900)) + reserve;
        const n = Math.min(RULES.stockMaxBuy, Math.floor((cash - keep) / (pr * 1.08)));
        if (n > 0 && own > 0) return { t: 'buy', a, n };
      }
      return { t: 'done' };
    }
    case 'cardshop': {
      if (p.cards.length < RULES.maxCards && cash > 900) {
        const want = ['double', 'wild', 'high', 'coupon', 'pick', 'boom', 'bonus', 'free', 'plus3', 'triple', 'boostinv'];
        const opts = E.shopCards(s).filter(id => want.includes(id) && E.cardPrice(s, id) < cash - 600);
        if (opts.length) return { t: 'cardBuy', id: opts[Math.floor(rng(s) * opts.length)] };
      }
      return { t: 'no' };
    }
    case 'event': {
      if (hard) {
        // 負けているときは振れ幅の大きい9X、勝っているときは小さい番台を選ぶ
        const L = leader(s, pid), behind = L >= 0 && E.total(s, L) > E.total(s, pid);
        let k = 0;
        P.opts.forEach((no, j) => { const g = Math.floor(no / 10), b = Math.floor(P.opts[k] / 10); if (behind ? g > b : g < b) k = j; });
        return { t: 'event', k };
      }
      return { t: 'event', k: Math.floor(rng(s) * 3) };
    }
    case 'liquidate': return { t: 'auto' };
    case 'forceSell': {
      let best = P.opts[0];
      for (const i of P.opts) if (s.sq[i].value < s.sq[best].value) best = i;
      return { t: 'pick', i: best };
    }
    case 'auction': {
      const o = s.sq[P.i];
      const own = E.ownedInArea(s, o.area, pid);
      const n = E.areaSize(s, o.area);
      if (own + 1 === n && sp > P.min * 1.2) return { t: 'bid', amt: Math.min(sp, Math.round(P.min * (1.5 + 0.5 * rng(s)))) };
      if (own >= 1 && cash > P.min * 1.3 + 300) return { t: 'bid', amt: Math.round(P.min * (1 + 0.15 * rng(s))) };
      if (cash > P.min * 3) return { t: 'bid', amt: P.min };
      return { t: 'bid', amt: 0 };
    }
    case 'warp': case 'warpPick': {
      const opts = P.opts || s.sq.map(o => o.i).filter(i => !(s.sq[i].t === 'lot' && s.sq[i].b === 'heli'));
      const full = MARKS.every(m => p.marks[m.id]);
      if (full && opts.includes(s.bank)) return { t: 'pick', i: s.bank };
      const ck = opts.find(i => s.sq[i].t === 'check' && !p.marks[s.sq[i].mark]);
      if (ck != null) return { t: 'pick', i: ck };
      if (P.type === 'warp') return { t: 'no' };
      const ev = opts.find(i => s.sq[i].t === 'event');
      return { t: 'pick', i: ev ?? opts[0] };
    }
    case 'liveUp': return { t: cash > 400 ? 'yes' : 'no' };
    case 'realty': {
      const opt = P.opts.filter(i => s.sq[i].t === 'shop' && s.sq[i].value <= cash - 200).sort((a, b) => s.sq[b].value - s.sq[a].value)[0];
      return opt != null ? { t: 'pick', i: opt } : { t: 'no' };
    }
    case 'rebuild': {
      const o = s.sq[P.i];
      if (o.b !== 'conv' && E.ownedInArea(s, o.area, pid) >= 2 && cash > 2000) return { t: 'build', b: 'conv' };
      return { t: 'no' };
    }
    case 'react': {
      // 払う側: 大きい支払いならお守り→値切り。受け取る側: のれんで2倍
      if (P.side === 'pay') {
        if (P.opts.includes('shield') && P.amt >= 150) return { t: 'react', id: 'shield' };
        if (P.opts.includes('halfpay') && P.amt >= 100) return { t: 'react', id: 'halfpay' };
        return { t: 'no' };
      }
      return P.amt >= 80 ? { t: 'react', id: P.opts[0] } : { t: 'no' };
    }
    case 'freeInvest': {
      let best = P.opts[0];
      for (const i of P.opts) if (E.investRoom(s, i) > E.investRoom(s, best)) best = i;
      return { t: 'pick', i: best };
    }
    case 'areaPick': return { t: 'pick', a: bestShareArea(s, pid) };
    case 'playerPick': return { t: 'pick', p: leader(s, pid) };
  }
  return { t: 'no' };
}

// 入力待ちの「担当者」一覧（競売は複数人）
export function pendingActors(s) {
  if (!s.pend || s.over) return [];
  if (s.pend.type === 'auction') return s.pend.actors.filter(j => !(j in s.pend.bids));
  return [s.pend.actor];
}
