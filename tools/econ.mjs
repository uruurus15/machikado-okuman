// 1試合あたりのお金の出入りの内訳（CPU4人）
import * as E from '../src/engine.js';
import { botAction, pendingActors } from '../src/bot.js';
import { MAPS } from '../src/data.js';
const N = +(process.argv[2] || 30);
for (const M of MAPS) {
  const agg = {}; let rounds = 0, stockGain = 0;
  for (let k = 0; k < N; k++) {
    const s = E.newGame({ mapId: M.id, seed: 7000 + k, players: [0, 1, 2, 3].map(i => ({ name: 'B' + i, bot: true })) });
    while (!s.over) {
      const pid = pendingActors(s)[0];
      const r = E.dispatch(s, pid, botAction(s, pid));
      if (!r.ok) E.dispatch(s, pid, { pre: { t: 'roll' }, stock: { t: 'done' }, auction: { t: 'bid', amt: 0 }, event: { t: 'event', k: 0 }, liquidate: { t: 'auto' } }[s.pend.type] || { t: 'no' });
      for (const f of s.fx) {
        let key = null, v = 0;
        if (f.t === 'cash') { key = /配当/.test(f.why) ? '配当' : f.why === 'サラリー' ? 'サラリー' : f.why === 'ラッキー' ? 'ラッキー' : 'イベント等+'; v = f.amt; }
        if (f.t === 'pay') { key = f.to >= 0 ? (/通行料|お買い物|でお買い物/.test(f.why) || true ? '買い物料(移転)' : '') : 'イベント等-'; v = f.amt; }
        if (f.t === 'invest') { key = '増資'; v = f.amt; }
        if (f.t === 'buy') { key = '購入'; v = f.amt; }
        if (f.t === 'stockBuy') { key = '株購入'; v = f.amt; }
        if (key) agg[key] = (agg[key] || 0) + v;
      }
    }
    rounds += s.round;
    // 最終の株評価 - 取得額 ≒ 株価上昇益
    stockGain += s.players.reduce((a, p) => a + E.stockValue(s, p.i), 0);
  }
  console.log(M.id, 'rounds', (rounds / N).toFixed(1));
  for (const [k, v] of Object.entries(agg).sort((a, b) => b[1] - a[1])) console.log('  ', k.padEnd(10), Math.round(v / N / 4), '/人');
  console.log('   最終株評価', Math.round(stockGain / N / 4), '/人');
}
