// CPUの強さ: よわい1人 vs ふつう3人 / つよい1人 vs ふつう3人 の1位率
import * as E from '../src/engine.js';
import { botAction, pendingActors } from '../src/bot.js';
import { MAPS } from '../src/data.js';
const N = +(process.argv[2] || 40);
for (const lv of ['easy', 'hard']) for (const M of MAPS) {
  let wins = 0;
  for (let k = 0; k < N; k++) {
    const seat = k % 4;
    const s = E.newGame({ mapId: M.id, seed: 12000 + k, players: [0, 1, 2, 3].map(i => ({ name: 'B' + i, bot: true })) });
    s.players.forEach((p, i) => { p.cpu = 'normal'; p.style = i % 3 === 0 ? 'insider' : 'normal'; });
    s.players[seat].cpu = lv; s.players[seat].style = 'normal';
    while (!s.over) {
      const pid = pendingActors(s)[0];
      const r = E.dispatch(s, pid, botAction(s, pid));
      if (!r.ok) E.dispatch(s, pid, { pre: { t: 'roll' }, stock: { t: 'done' }, auction: { t: 'bid', amt: 0 }, event: { t: 'event', k: 0 }, liquidate: { t: 'auto' } }[s.pend.type] || { t: 'no' });
    }
    if (s.over.ranking[0].i === seat) wins++;
  }
  console.log(lv, M.id, '1位率', Math.round(wins / N * 100) + '%');
}
