// 他人の店に止まった回数と1回の買い物料、終盤の店の価値
import * as E from '../src/engine.js';
import { botAction, pendingActors } from '../src/bot.js';
import { MAPS } from '../src/data.js';
const N = +(process.argv[2] || 20);
for (const M of MAPS) {
  let lands = 0, rent = 0, big = 0, mono = 0, valRatio = 0, cnt = 0;
  for (let k = 0; k < N; k++) {
    const s = E.newGame({ mapId: M.id, seed: 500 + k, players: [0, 1, 2, 3].map(i => ({ name: 'B' + i, bot: true })) });
    s.players.forEach((p, i) => p.style = i % 2 ? 'insider' : 'normal');
    while (!s.over) {
      const pid = pendingActors(s)[0];
      const r = E.dispatch(s, pid, botAction(s, pid));
      if (!r.ok) E.dispatch(s, pid, { pre: { t: 'roll' }, stock: { t: 'done' }, auction: { t: 'bid', amt: 0 }, event: { t: 'event', k: 0 }, liquidate: { t: 'auto' } }[s.pend.type] || { t: 'no' });
      for (const f of s.fx) if (f.t === 'pay' && f.to >= 0 && /お買い物|通行料|ライブ|神社|居酒屋|ヘリ/.test(f.why + '') ) { lands++; rent += f.amt; if (f.amt >= 300) big++; }
    }
    for (const a in s.areas) { const t = s.areas[a].tiles; if (t.every(i => s.sq[i].owner >= 0 && s.sq[i].owner === s.sq[t[0]].owner)) mono++; }
    for (const o of s.sq) if (o.t === 'shop' && o.owner >= 0) { valRatio += o.value / o.base; cnt++; }
  }
  console.log(M.id, '他人の物件に止まる/試合', (lands / N).toFixed(1), '平均買い物料', Math.round(rent / lands), '300万以上', (big / N).toFixed(1), '/試合', '独占エリア(終了時)', (mono / N).toFixed(1), '店価格/元値', (valRatio / cnt).toFixed(2));
}
