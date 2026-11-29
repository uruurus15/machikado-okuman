// node tests/test.js [games]
// ルールの不変条件チェック + ボット4人の自動対戦でバランス統計を出す
import * as E from '../src/engine.js';
import { botAction, pendingActors } from '../src/bot.js';
import { EVENTS } from '../src/events.js';
import { CARDS, MAPS, RULES } from '../src/data.js';

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('  NG:', m); } };

// --- 1. データの検査 ---
console.log('[data]');
ok(EVENTS.length === 100, 'イベントは100種');
for (let g = 0; g < 10; g++) {
  const grp = EVENTS.slice(g * 10, g * 10 + 10);
  const pos = grp.filter(e => e.s > 0).length, neg = grp.filter(e => e.s < 0).length;
  ok(pos === 7 && neg === 3, `No.${g}X はプラス7・マイナス3 (実際 ${pos}/${neg})`);
}
const harass = Object.entries(CARDS).filter(([, c]) => c.harass);
ok(harass.every(([, c]) => !c.shop), '妨害カードはショップで売らない');
ok(harass.length <= 3, '妨害カードは少数');
const harassEvents = EVENTS.filter(e => e.e.k === 'card' && CARDS[e.e.id].harass).length + EVENTS.filter(e => e.e.k === 'crashSelf').length;
ok(harassEvents >= 1 && harassEvents <= 4, `妨害カードが出るイベントは少数 (${harassEvents})`);
for (const M of MAPS) {
  const { sq, adj, areas } = E.buildMap(M.id);
  const lots = sq.filter(o => o.t === 'lot').length;
  ok(lots / sq.length >= 0.08 && lots / sq.length <= 0.12, `${M.name}: 空き地 ${lots}/${sq.length} ≒10%`);
  ok(adj.every(a => a.length >= 2), `${M.name}: 行き止まりなし`);
  ok(adj.filter(a => a.length >= 3).length >= 3, `${M.name}: 分岐が3つ以上`);
  ok(Object.values(areas).every(A => A.tiles.length >= 2 && A.tiles.length <= 6), `${M.name}: エリアは2〜6マス`);
  ok(['sun', 'moon', 'star', 'flower'].every(m => sq.some(o => o.mark === m)), `${M.name}: スタンプ4種`);
  // 連結
  const seen = new Set([0]); const q = [0];
  while (q.length) { const x = q.shift(); for (const y of adj[x]) if (!seen.has(y)) { seen.add(y); q.push(y); } }
  ok(seen.size === sq.length, `${M.name}: 全マス連結`);
}

// --- 1b. 株の往復売買で儲からない ---
console.log('[stock round trip]');
{
  const s = E.newGame({ mapId: 'hidamari', seed: 42, players: [{ name: 'A' }, { name: 'B' }] });
  const a = Object.keys(s.areas)[0];
  s.players[0].cash = 100000; s.players[0].shares[a] = 99;
  s.pend = { id: 900, type: 'stock', actor: 0, sell: true, bought: false };
  const c0 = s.players[0].cash, sh0 = s.players[0].shares[a];
  // 売ってから買い戻し
  ok(E.dispatch(s, 0, { t: 'sell', a, n: 99 }).ok, '売りは成功');
  const r = E.dispatch(s, 0, { t: 'buy', a, n: 99 });
  ok(!r.ok, '同じ訪問で売ったエリアは買い戻せない');
  // 買ってから売り
  const s2 = E.newGame({ mapId: 'hidamari', seed: 43, players: [{ name: 'A' }, { name: 'B' }] });
  s2.players[0].cash = 100000;
  s2.pend = { id: 901, type: 'stock', actor: 0, sell: true, bought: false };
  const c1 = s2.players[0].cash;
  ok(E.dispatch(s2, 0, { t: 'buy', a, n: 99 }).ok, '買いは成功');
  ok(!E.dispatch(s2, 0, { t: 'sell', a, n: 99 }).ok, '同じ訪問で買ったエリアはすぐ売れない');
  ok(s2.players[0].cash + s2.players[0].shares[a] * E.stockPrice(s2, a) >= c1 - 1, '買い直後の評価は減らない');
  // 銀行（通過）で買い、同じターンの株屋で売る
  s2.pend = { id: 902, type: 'stock', actor: 0, sell: true, bought: false, where: 'stockshop' };
  ok(!E.dispatch(s2, 0, { t: 'sell', a, n: 99 }).ok, '同じターンの別の訪問でも、買ったエリアはすぐ売れない');
  const b2 = Object.keys(s2.areas)[1];
  s2.players[0].shares[b2] = 50;
  ok(E.dispatch(s2, 0, { t: 'sell', a: b2, n: 50 }).ok, '別エリアは売れる');
  s2.pend = { id: 903, type: 'stock', actor: 0, sell: true, bought: false, where: 'bank' };
  ok(!E.dispatch(s2, 0, { t: 'buy', a: b2, n: 50 }).ok, '同じターンに売ったエリアは別の訪問でも買い戻せない');
}

// --- 1c. 総資産がマイナスになったらその場で終了して順位付け ---
console.log('[bankrupt]');
{
  const s = E.newGame({ mapId: 'hidamari', seed: 77, players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] });
  s.players[2].cash = 5000; s.players[1].cash = 3000;
  // A が他人の店で大きな買い物料を払って総資産がマイナスになる状況を作る
  const shop = s.sq.find(o => o.t === 'shop');
  shop.owner = 1; shop.value = 3000;
  s.players[0].cash = 10; s.players[0].pos = shop.i;
  s.pend = null; s.q = [{ k: 'land', i: shop.i }];
  s.cur = 0;
  // 内部の run を回すため、任意の dispatch で進める代わりに pre を経由
  s.pend = { id: 990, type: 'dir', actor: 0, opts: [shop.i], left: 0 };
  s.mv = { left: 0, total: 0 };
  const r = E.dispatch(s, 0, { t: 'dir', to: shop.i });
  ok(r.ok, '進行できる');
  ok(s.over && s.over.reason === 'bankrupt' && s.over.p === 0, `破産で終了する (${JSON.stringify(s.over && s.over.reason)})`);
  ok(!s.pend, '終了後は入力待ちがない');
  const tots = s.over.ranking.map(x => x.total);
  ok(tots.every((t, k) => k === 0 || tots[k - 1] >= t), '順位は総資産の降順');
  ok(E.dispatch(s, 1, { t: 'roll' }).ok === false, '終了後は操作できない');
}

// --- 2. 自動対戦 ---
function play(mapId, seed, nPlayers = 4, opts = {}) {
  const s = E.newGame({ mapId, seed, players: Array.from({ length: nPlayers }, (_, i) => ({ name: 'B' + i, bot: true })) });
  if (opts.insider) s.players.forEach(p => { p.style = 'insider'; });
  const st = { fivex: 0, auctions: 0, forced: 0, events: 0, cardsUsed: 0, maxRound: 0, buyNegative: 0 };
  let steps = 0;
  while (!s.over) {
    if (++steps > 60000) throw new Error('too many steps seed=' + seed);
    const acts = pendingActors(s);
    if (!acts.length) throw new Error('stuck: no actor ' + JSON.stringify(s.pend) + ' q=' + JSON.stringify(s.q));
    const pid = acts[0];
    const P = s.pend;
    const before = P.type;
    // 不変条件: 購入・増資・5倍買いで店の強制売却は起きない
    const a = botAction(s, pid);
    const r = E.dispatch(s, pid, a);
    if (!r.ok) {
      // ボットが不正手を出したら pass 系で回避
      const fb = { pre: { t: 'roll' }, stock: { t: 'done' }, auction: { t: 'bid', amt: 0 }, event: { t: 'event', k: 0 }, liquidate: { t: 'auto' } }[before] || { t: 'no' };
      const r2 = E.dispatch(s, pid, fb);
      if (!r2.ok) throw new Error(`bot error ${before} ${JSON.stringify(a)} -> ${r.err} / fb ${r2.err}`);
    }
    if (['buy', 'invest', 'fivex', 'build', 'rebuild', 'realty'].includes(before) && s.pend && s.pend.type === 'forceSell') st.buyNegative++;
    for (const f of s.fx) {
      if (f.t === 'fivex') st.fivex++;
      if (f.t === 'auction') { st.auctions++; if (f.forced) st.forced++; }
      if (f.t === 'event') st.events++;
      if (f.t === 'usecard') st.cardsUsed++;
    }
    for (const p of s.players) if (!Number.isFinite(p.cash) || !Number.isInteger(p.cash)) throw new Error('cash not int ' + p.cash);
    for (const o of s.sq) if (o.area && !Number.isFinite(o.value)) throw new Error('value NaN');
    if (s.pend && s.pend.type === 'pre') {
      for (const p of s.players) ok(p.cards.length <= RULES.maxCards, 'カード3枚以下');
      ok(s.players[s.cur].cash >= 0, '手番開始時の現金は0以上');
    }
    // JSON化できること（通信で送るため）
    if (steps % 500 === 0) JSON.parse(JSON.stringify(s));
  }
  st.maxRound = s.round;
  st.reason = s.over.reason;
  st.turns = s.turn;
  st.winnerTotal = E.total(s, s.over.ranking[0].i);
  return st;
}

for (const M of MAPS) {
  const N = +process.argv[2] || 40;
  const R = [];
  const t0 = Date.now();
  for (let k = 0; k < N; k++) R.push(play(M.id, 1000 + k));
  const avg = f => (R.reduce((a, r) => a + f(r), 0) / R.length);
  const med = f => { const v = R.map(f).sort((a, b) => a - b); return v[v.length >> 1]; };
  const tgt = R.filter(r => r.reason === 'target').length;
  console.log(`[${M.name}] ${N}試合 ${Date.now() - t0}ms`);
  console.log(`  ラウンド 平均${avg(r => r.maxRound).toFixed(1)} 中央${med(r => r.maxRound)} 最小${Math.min(...R.map(r => r.maxRound))} 最大${Math.max(...R.map(r => r.maxRound))}`);
  console.log(`  目標達成で終了 ${tgt}/${N}  破産で終了 ${N - tgt}/${N}`);
  console.log(`  5倍買い/試合 ${avg(r => r.fivex).toFixed(2)}  競売 ${avg(r => r.auctions).toFixed(2)} (強制 ${avg(r => r.forced).toFixed(2)})  イベント ${avg(r => r.events).toFixed(1)}  カード使用 ${avg(r => r.cardsUsed).toFixed(1)}`);
  ok(R.every(r => r.buyNegative === 0), '購入・増資が原因の強制競売は起きない');
}
// 株を売って払う前提の購入・増資（現金 < 費用 ≦ 使える額）でも店の強制競売は起きない
for (const M of MAPS) {
  const R = []; for (let k = 0; k < 12; k++) R.push(play(M.id, 3000 + k, 4, { insider: true }));
  ok(R.every(r => r.buyNegative === 0), `${M.name}: 株を売って払う購入でも強制競売にならない`);
  console.log(`[${M.name}/インサイダー型のみ] ラウンド平均 ${(R.reduce((a, r) => a + r.maxRound, 0) / R.length).toFixed(1)}`);
}
console.log(fails ? `\n${fails} 件NG` : '\nすべてOK');
process.exit(fails ? 1 : 0);
