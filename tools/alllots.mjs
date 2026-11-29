// 全部空き地モードのバランス: node tools/alllots.mjs [試合数]
import * as E from '../src/engine.js';
import { botAction, pendingActors } from '../src/bot.js';
import { MAPS } from '../src/data.js';
const N = +(process.argv[2] || 60);
for (const M of MAPS) {
  const rounds = [], builds = {}; let bankrupt = 0, rent = 0, big = 0;
  for (let k = 0; k < N; k++) {
    const s = E.newGame({ mapId: M.id, seed: 30000 + k, allLots: true, players: [0, 1, 2, 3].map(i => ({ name: 'B' + i, bot: true })) });
    s.players.forEach((p, i) => { p.cpu = 'normal'; p.style = i % 3 === 0 ? 'insider' : 'normal'; });
    while (!s.over) {
      const pid = pendingActors(s)[0];
      const r = E.dispatch(s, pid, botAction(s, pid));
      if (!r.ok) E.dispatch(s, pid, { pre: { t: 'roll' }, stock: { t: 'done' }, auction: { t: 'bid', amt: 0 }, event: { t: 'event', k: 0 }, liquidate: { t: 'auto' } }[s.pend.type] || { t: 'no' });
      for (const f of s.fx) if (f.t === 'pay' && f.to >= 0) { rent++; if (f.amt >= 300) big++; }
    }
    rounds.push(s.round);
    if (s.over.reason === 'bankrupt') bankrupt++;
    for (const o of s.sq) if (o.t === 'lot' && o.b) builds[o.b] = (builds[o.b] || 0) + 1;
  }
  rounds.sort((a, b) => a - b);
  const tot = Object.values(builds).reduce((a, b) => a + b, 0);
  console.log(`${M.id} 全部空き地 | ラウンド中央 ${rounds[N >> 1]} p10 ${rounds[Math.floor(N * .1)]} p90 ${rounds[Math.floor(N * .9)]} | 破産 ${bankrupt}/${N} | 支払い/試合 ${(rent / N).toFixed(1)} 300万以上 ${(big / N).toFixed(1)} | 建物(終了時) ${Object.entries(builds).map(([b, n]) => b + ' ' + Math.round(n / tot * 100) + '%').join(' ')}`);
}
