// node tools/tune.mjs  — 目標額・サラリー等を変えてボット対戦のラウンド数を見る
import * as E from '../src/engine.js';
import { botAction, pendingActors } from '../src/bot.js';
import { MAPS, RULES } from '../src/data.js';
export function play(mapId, seed, n = 4) {
  const s = E.newGame({ mapId, seed, players: Array.from({ length: n }, (_, i) => ({ name: 'B' + i, bot: true })) });
  let lv = 0;
  while (!s.over) {
    const pid = pendingActors(s)[0];
    const r = E.dispatch(s, pid, botAction(s, pid));
    if (!r.ok) E.dispatch(s, pid, { pre: { t: 'roll' }, stock: { t: 'done' }, auction: { t: 'bid', amt: 0 }, event: { t: 'event', k: 0 }, liquidate: { t: 'auto' } }[s.pend.type] || { t: 'no' });
  }
  return { round: s.round, reason: s.over.reason, lv: Math.max(...s.players.map(p => p.level)), tot: s.over.ranking.map(r => r.total) };
}
const args = Object.fromEntries(process.argv.slice(2).map(a => a.split('=')));
for (const M of MAPS) {
  for (const k of ['target', 'salaryBase', 'salaryLevel', 'startCash']) if (args[k + '_' + M.id]) M[k] = +args[k + '_' + M.id];
  const N = +(args.n || 40), R = [];
  for (let k = 0; k < N; k++) R.push(play(M.id, 5000 + k));
  const rs = R.map(r => r.round).sort((a, b) => a - b);
  console.log(M.id, 'target', M.target, 'sal', M.salaryBase, M.salaryLevel, '| round med', rs[N >> 1], 'p10', rs[Math.floor(N * .1)], 'p90', rs[Math.floor(N * .9)],
    '| target-end', R.filter(r => r.reason === 'target').length + '/' + N, '| maxLv avg', (R.reduce((a, r) => a + r.lv, 0) / N).toFixed(1),
    '| 2nd/1st', (R.reduce((a, r) => a + r.tot[1] / r.tot[0], 0) / N).toFixed(2));
}
