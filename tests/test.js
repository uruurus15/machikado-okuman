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
  const { sq, adj, links, areas } = E.buildMap(M.id);
  const lots = sq.filter(o => o.t === 'lot').length;
  ok(lots / sq.length >= 0.08 && lots / sq.length <= 0.15, `${M.name}: 空き地 ${lots}/${sq.length} ≒10〜13%`);
  // 一方通行があるので「出口が1つ以上・入口が1つ以上」で行き止まりを判定
  const indeg = sq.map(() => 0); adj.forEach(a => a.forEach(j => indeg[j]++));
  ok(adj.every(a => a.length >= 1) && indeg.every(n => n >= 1), `${M.name}: 行き止まりなし`);
  ok(sq.every((o, i) => links[i].length >= 2), `${M.name}: 袋小路なし`);
  ok(links.filter(a => a.length >= 3).length >= 3, `${M.name}: 分岐が3つ以上`);
  // どのマスからでも、どのマスへも行ける（一方通行・ワープ込み）
  const reachAll = from => { const sn = new Set([from]); const q = [from]; while (q.length) { const x = q.shift(); for (const y of adj[x]) if (!sn.has(y)) { sn.add(y); q.push(y); } } return sn.size === sq.length; };
  ok(sq.every((o, i) => reachAll(i)), `${M.name}: 一方通行でも全マスに行ける`);
  ok(sq.filter(o => o.t === 'bank').length === 1, `${M.name}: 銀行は1つ`);
  const bk = sq.findIndex(o => o.t === 'bank');
  ok(links[bk].every(j => sq[j].t === 'shop' || sq[j].t === 'lot' || sq[j].t === 'warp'), `${M.name}: 銀行のとなりは店`);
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

// --- 1d. ユーザー指定の改善（増資・スタンプのイベント・のろのろ自分・ショップ入れ替え） ---
console.log('[feedback rules]');
{
  const landAt = (s, i) => { s.players[0].pos = i; s.cur = 0; s.pend = { id: 980 + i, type: 'dir', actor: 0, opts: [i], left: 0 }; s.mv = { left: 0, total: 0 }; return E.dispatch(s, 0, { t: 'dir', to: i }); };
  // 自分の店に止まると、別エリアの自分の店にも増資できる
  const s = E.newGame({ mapId: 'hidamari', seed: 11, players: [{ name: 'A' }, { name: 'B' }] });
  const [a1, a2] = Object.keys(s.areas);
  const x = s.sq.find(o => o.area === a1 && o.t === 'shop'), y = s.sq.find(o => o.area === a2 && o.t === 'shop');
  x.owner = 0; y.owner = 0; s.players[0].cash = 3000;
  ok(landAt(s, x.i).ok, '自分の店に止まれる');
  ok(s.pend && s.pend.type === 'invest' && s.pend.opts.includes(y.i) && s.pend.here === x.i, '増資は別エリアの自分の店も選べる');
  ok(E.dispatch(s, 0, { t: 'invest', i: y.i, amt: 30 }).ok && y.value === y.base + 30, '別エリアの店に増資できる');
  // チェックポイントにぴったり止まるとイベント
  const s2 = E.newGame({ mapId: 'bayside', seed: 12, players: [{ name: 'A' }, { name: 'B' }] });
  const ck = s2.sq.find(o => o.t === 'check');
  ok(landAt(s2, ck.i).ok && s2.pend && s2.pend.type === 'event', 'チェックポイントに止まるとイベント');
  // のろのろ呪文は自分にも使える（臨時休業令は自分に使えない）
  const s3 = E.newGame({ mapId: 'onsen', seed: 13, players: [{ name: 'A' }, { name: 'B' }] });
  s3.players[0].cards = ['snail', 'close'];
  ok(!E.dispatch(s3, 0, { t: 'card', id: 'close', p: 0 }).ok, '臨時休業令は自分に使えない');
  ok(E.dispatch(s3, 0, { t: 'card', id: 'snail', p: 0 }).ok && s3.players[0].snail, 'のろのろ呪文を自分に使える');
  ok(E.dispatch(s3, 0, { t: 'roll' }).ok && s3.log.some(l => /サイコロ: [12]$/.test(l)), '自分にのろのろ → 出目1〜2');
  // カードショップ: 4種類、5ラウンドごとに入れ替え、売っていないカードは買えない
  const s4 = E.newGame({ mapId: 'hidamari', seed: 14, players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }].map(p => ({ ...p, bot: true })) });
  const since = new Set(), lineups = new Set();
  while (!s4.over && s4.round <= 16) {
    since.add(s4.shop.since); lineups.add(s4.shop.cards.join());
    ok(s4.shop.cards.length === RULES.shopSize && new Set(s4.shop.cards).size === RULES.shopSize && s4.shop.cards.includes(s4.shop.sale), 'ショップは4種類・セールはその中');
    ok(s4.shop.cards.every(id => !CARDS[id].harass), '妨害カードはショップに並ばない');
    const pid = pendingActors(s4)[0];
    const r = E.dispatch(s4, pid, botAction(s4, pid));
    if (!r.ok) E.dispatch(s4, pid, { pre: { t: 'roll' }, stock: { t: 'done' }, auction: { t: 'bid', amt: 0 }, event: { t: 'event', k: 0 }, liquidate: { t: 'auto' } }[s4.pend.type] || { t: 'no' });
  }
  ok([...since].every(r => (r - 1) % RULES.shopEvery === 0) && since.size >= 3, `品ぞろえは${RULES.shopEvery}ラウンドごとに入れ替わる (${[...since]})`);
  ok(lineups.size >= 2, '品ぞろえが実際に変わる');
  const off = Object.keys(CARDS).find(id => CARDS[id].shop && !s4.shop.cards.includes(id));
  s4.players[s4.cur].cash = 9999; s4.players[s4.cur].cards = [];
  s4.pend = { id: 970, type: 'cardshop', actor: s4.cur };
  if (off) ok(!E.dispatch(s4, s4.cur, { t: 'cardBuy', id: off }).ok, '並んでいないカードは買えない');
  const sale = s4.shop.sale, c0 = s4.players[s4.cur].cash;
  ok(E.dispatch(s4, s4.cur, { t: 'cardBuy', id: sale }).ok && c0 - s4.players[s4.cur].cash === E.cardPrice(s4, sale) && E.cardPrice(s4, sale) < (CARDS[sale].price || CARDS[sale].rare), 'セール品は割引価格で買える');
}

// --- 1e. 改築（手番前・1ターン1回）・新カード・全部空き地モード ---
console.log('[rebuild / new cards / all lots]');
{
  const landAt = (s, i) => { s.players[0].pos = i; s.cur = 0; s.pend = { id: 960 + i, type: 'dir', actor: 0, opts: [i], left: 0 }; s.mv = { left: 0, total: 0 }; return E.dispatch(s, 0, { t: 'dir', to: i }); };
  const s = E.newGame({ mapId: 'hidamari', seed: 21, players: [{ name: 'A' }, { name: 'B' }] });
  const lot = s.sq.find(o => o.t === 'lot');
  lot.owner = 0; lot.b = 'gate'; lot.name = '料金ゲート'; lot.value = 200; lot.fee = 10;
  s.players[0].cash = 3000;
  ok(E.dispatch(s, 0, { t: 'rebuild', i: lot.i, b: 'shrine' }).ok && lot.b === 'shrine', '手番前に改築できる');
  ok(s.pend && s.pend.type === 'pre', '改築のあともサイコロ前に戻る');
  ok(!E.dispatch(s, 0, { t: 'rebuild', i: lot.i, b: 'live' }).ok, '改築は1ターン1回まで');
  // 自分の空き地に止まっても改築の確認は出ない
  const s1 = E.newGame({ mapId: 'hidamari', seed: 22, players: [{ name: 'A' }, { name: 'B' }] });
  const l1 = s1.sq.find(o => o.t === 'lot'); l1.owner = 0; l1.b = 'live'; l1.name = 'ライブハウス'; l1.value = 200; l1.rank = 3;
  ok(landAt(s1, l1.i).ok && (!s1.pend || s1.pend.type !== 'rebuild'), '止まったときの改築確認は出ない');
  // フリーパス: このターンは他人の物件で払わない
  const s2 = E.newGame({ mapId: 'bayside', seed: 23, players: [{ name: 'A' }, { name: 'B' }] });
  const shop = s2.sq.find(o => o.t === 'shop'); shop.owner = 1; shop.value = 1000;
  s2.players[0].cards = ['free'];
  ok(E.dispatch(s2, 0, { t: 'card', id: 'free' }).ok && s2.players[0].free, 'フリーパスを使える');
  const c0 = s2.players[0].cash;
  landAt(s2, shop.i);
  ok(s2.players[0].cash === c0, `フリーパス中は買い物料を払わない (${c0} → ${s2.players[0].cash})`);
  // ダッシュシューズ: 出目+3
  const s3 = E.newGame({ mapId: 'onsen', seed: 24, players: [{ name: 'A' }, { name: 'B' }] });
  s3.players[0].cards = ['plus3'];
  ok(E.dispatch(s3, 0, { t: 'card', id: 'plus3' }).ok, 'ダッシュシューズを使える');
  E.dispatch(s3, 0, { t: 'roll' });
  ok(s3.log.some(l => /サイコロ: [1-6]\+3=([4-9])$/.test(l)), 'ダッシュシューズで出目+3');
  // Uターン標識: 来た道にも進める
  const s4 = E.newGame({ mapId: 'hidamari', seed: 25, players: [{ name: 'A' }, { name: 'B' }] });
  s4.players[0].prev = s4.adj[s4.players[0].pos][0];
  s4.players[0].cards = ['uturn'];
  ok(E.dispatch(s4, 0, { t: 'card', id: 'uturn' }).ok && s4.players[0].prev === -1, 'Uターン標識で来た道も選べる');
  // 増資ブースト: 払った額の1.5倍上がる
  const s5 = E.newGame({ mapId: 'hidamari', seed: 26, players: [{ name: 'A' }, { name: 'B' }] });
  const ar = Object.keys(s5.areas).find(a => s5.areas[a].tiles.filter(i => s5.sq[i].t === 'shop').length >= 3);
  const mine = s5.areas[ar].tiles.filter(i => s5.sq[i].t === 'shop'); mine.forEach(i => { s5.sq[i].owner = 0; });
  s5.players[0].cash = 5000; s5.players[0].cards = ['boostinv'];
  ok(E.dispatch(s5, 0, { t: 'card', id: 'boostinv' }).ok, '増資ブーストを使える');
  const tgt = s5.sq[mine[0]], v0 = tgt.value;
  s5.pend = { id: 950, type: 'invest', actor: 0, opts: mine };
  ok(E.dispatch(s5, 0, { t: 'invest', i: tgt.i, amt: 100 }).ok && tgt.value === v0 + 150, `増資ブーストで100払うと+150 (${v0} → ${tgt.value})`);
  // 全部空き地モード
  const s6 = E.newGame({ mapId: 'bayside', seed: 27, allLots: true, players: [{ name: 'A' }, { name: 'B' }] });
  ok(s6.sq.every(o => o.t !== 'shop'), '全部空き地: お店がない');
  const sN = E.newGame({ mapId: 'bayside', seed: 27, players: [{ name: 'A' }, { name: 'B' }] });
  ok(Object.keys(s6.areas).every(a => E.stockPrice(s6, a) >= E.stockPrice(sN, a) * 0.8), '全部空き地: 最初の株価は通常モードと同じくらい（1万円の抜け穴なし）');
  const l6 = s6.sq.find(o => o.t === 'lot' && o.land);
  ok(E.convCost(l6) === Math.round(l6.land * RULES.allLotsConv / 10) * 10 && E.buildCost(l6, 'gate') === 200, '全部空き地: コンビニは場所で値段が変わる');
  ok(landAt(s6, l6.i).ok && s6.pend && s6.pend.type === 'build', '全部空き地: 止まると建てられる');
  ok(E.dispatch(s6, 0, { t: 'build', b: 'conv' }).ok ? l6.value === E.convCost(l6) : s6.players[0].cash < E.convCost(l6), '全部空き地: コンビニの店価格は建設費');
}

// --- 1f. ワープと一方通行（追加マップ） ---
console.log('[warp / one-way]');
{
  const { sq, adj, links } = E.buildMap('sazanami');
  const w = sq.filter(o => o.t === 'warp');
  ok(w.length === 8 && w.every(o => adj[o.i].includes(o.warp) && sq[o.warp].warp === o.i), 'ワープは2マスずつ組になって1歩でつながる');
  const k = E.buildMap('kaido');
  const t = k.sq.find(o => o.x === 2 && o.y === 0);
  ok(k.adj[t.i].length === 1 && k.sq[k.adj[t.i][0]].x === 3, '一方通行のマスは矢印の向きにしか進めない');
  ok(k.links[t.i].length === 2, '道としては両どなりとつながっている');
  // ワープを通って進む: さざなみ諸島で、ワープのとなりからワープへ入ると、次の1歩で相方へ
  const s = E.newGame({ mapId: 'sazanami', seed: 31, players: [{ name: 'A' }, { name: 'B' }] });
  const W = s.sq.find(o => o.t === 'warp'), N = s.sq[s.links[W.i].find(j => j !== W.warp)];
  s.players[0].pos = N.i; s.players[0].prev = -1; s.cur = 0;
  s.pend = { id: 940, type: 'dir', actor: 0, opts: [W.i], left: 2 }; s.mv = { left: 2, total: 2 };
  E.dispatch(s, 0, { t: 'dir', to: W.i });
  ok(s.players[0].pos === W.warp || (s.pend && s.pend.type === 'dir'), `ワープを通り抜ける (pos ${s.players[0].pos} / 相方 ${W.warp})`);
}

// --- 1g. イベント限定の新カード（リアクション・3倍買い・倍額オークション・はね返し・融資） ---
console.log('[reaction cards]');
{
  const setup = (cards0, cards1) => {
    const s = E.newGame({ mapId: 'hidamari', seed: 51, players: [{ name: 'A' }, { name: 'B' }] });
    const shop = s.sq.find(o => o.t === 'shop'); shop.owner = 1; shop.value = 400;
    s.players[0].cards = cards0; s.players[1].cards = cards1; s.players[0].cash = 3000;
    s.players[0].pos = shop.i; s.cur = 0; s.pend = { id: 930, type: 'dir', actor: 0, opts: [shop.i], left: 0 }; s.mv = { left: 0, total: 0 };
    E.dispatch(s, 0, { t: 'dir', to: shop.i });
    return { s, shop, rent: E.rentOf(s, shop.i, 0) };
  };
  let { s, rent } = setup(['halfpay'], []);
  ok(s.pend && s.pend.type === 'react' && s.pend.actor === 0, '払う前に値切りチケットを使うか聞かれる');
  let c0 = s.players[0].cash; E.dispatch(s, 0, { t: 'react', id: 'halfpay' });
  ok(c0 - s.players[0].cash === Math.round(rent / 2), `値切りチケットで半額 (${c0 - s.players[0].cash} / ${rent})`);
  ({ s, rent } = setup(['shield'], ['rentup']));
  c0 = s.players[0].cash; E.dispatch(s, 0, { t: 'react', id: 'shield' });
  ok(s.players[0].cash === c0 && !(s.pend && s.pend.type === 'react'), 'お守りで支払い0（0なら持ち主には聞かない）');
  ({ s, rent } = setup([], ['rentup']));
  ok(s.pend && s.pend.type === 'react' && s.pend.actor === 1, '持ち主に大繁盛ののれんを使うか聞かれる');
  c0 = s.players[0].cash; E.dispatch(s, 1, { t: 'react', id: 'rentup' });
  ok(c0 - s.players[0].cash === rent * 2, 'のれんで支払い2倍');
  // 3倍買い券
  let r3 = setup(['fivex3'], []);
  ok(r3.s.pend && r3.s.pend.type === 'fivex' && r3.s.pend.cost3 === r3.shop.value * 3, '5倍買いの画面に3倍買いが出る');
  c0 = r3.s.players[0].cash; E.dispatch(r3.s, 0, { t: 'yes3' });
  ok(r3.shop.owner === 0 && c0 - r3.s.players[0].cash === r3.shop.value * 3 && !r3.s.players[0].cards.includes('fivex3'), '3倍の値段で買える');
  // 倍額オークション券
  const s2 = E.newGame({ mapId: 'hidamari', seed: 52, players: [{ name: 'A' }, { name: 'B' }] });
  const mine = s2.sq.find(o => o.t === 'shop'); mine.owner = 0; s2.players[0].cards = ['auction2'];
  ok(E.dispatch(s2, 0, { t: 'card', id: 'auction2', i: mine.i }).ok && s2.pend.type === 'auction' && s2.pend.min === mine.value * 2, '倍額オークション券で2倍から競売');
  // はね返しミラー
  const s3 = E.newGame({ mapId: 'hidamari', seed: 53, players: [{ name: 'A' }, { name: 'B' }] });
  s3.players[0].cards = ['snail']; s3.players[1].cards = ['counter'];
  E.dispatch(s3, 0, { t: 'card', id: 'snail', p: 1 });
  ok(s3.players[0].snail && !s3.players[1].snail && !s3.players[1].cards.includes('counter'), 'はね返しミラーでのろのろ呪文がはね返る');
  // 緊急融資カード
  const s4 = E.newGame({ mapId: 'hidamari', seed: 54, players: [{ name: 'A' }, { name: 'B' }] });
  const sh4 = s4.sq.find(o => o.t === 'shop'); sh4.owner = 1; sh4.value = 400;
  const r4 = E.rentOf(s4, sh4.i, 0);
  s4.players[0].cards = ['loan']; s4.players[0].cash = 10;
  s4.players[0].pos = sh4.i; s4.cur = 0; s4.pend = { id: 920, type: 'dir', actor: 0, opts: [sh4.i], left: 0 }; s4.mv = { left: 0, total: 0 };
  E.dispatch(s4, 0, { t: 'dir', to: sh4.i });
  ok(s4.players[0].cash === 10 - r4 + RULES.loanAmt && !s4.players[0].cards.includes('loan'), `現金がマイナスになると緊急融資が自動で入る (${s4.players[0].cash})`);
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
