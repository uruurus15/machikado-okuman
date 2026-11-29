// インサイダー型（株を買って増資）1人 vs 通常CPU3人
import * as E from '../src/engine.js';
import { botAction, pendingActors } from '../src/bot.js';
import { MAPS } from '../src/data.js';
const N = +(process.argv[2] || 40);
const STYLE = process.argv[3] || 'insider';
for (const M of MAPS) {
  let wins = 0, rounds = [], first = 0, visits = 0;
  for (let k = 0; k < N; k++) {
    const seat = k % 4;
    const s = E.newGame({ mapId: M.id, seed: 9000 + k, players: [0, 1, 2, 3].map(i => ({ name: 'B' + i, bot: true })) });
    s.players[seat].style = STYLE;
    while (!s.over) {
      const pid = pendingActors(s)[0];
      if (s.pend.type === 'stock' && pid === seat && s.pend.bought === false && !s.pend.sold) visits++;
      const r = E.dispatch(s, pid, botAction(s, pid));
      if (!r.ok) E.dispatch(s, pid, { pre: { t: 'roll' }, stock: { t: 'done' }, auction: { t: 'bid', amt: 0 }, event: { t: 'event', k: 0 }, liquidate: { t: 'auto' } }[s.pend.type] || { t: 'no' });
    }
    rounds.push(s.round);
    if (s.over.ranking[0].i === seat) wins++;
  }
  rounds.sort((a, b) => a - b);
  console.log(M.id, STYLE, '株の売買機会/試合', (visits / N).toFixed(1), '1位率', (wins / N * 100).toFixed(0) + '%', '(均等なら25%)', 'ラウンド中央', rounds[N >> 1], 'p10', rounds[Math.floor(N * .1)]);
}
