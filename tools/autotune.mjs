// 追加マップのサラリー倍率と目標額を探す: node tools/autotune.mjs [試合数]
import * as E from '../src/engine.js';
import { botAction, pendingActors } from '../src/bot.js';
import { MAPS } from '../src/data.js';
import { EXTRA_MAPS } from '../src/maps_extra.js';
const N = +(process.argv[2] || 30);
function run(M) {
  const R = [];
  for (let k = 0; k < N; k++) {
    const s = E.newGame({ mapId: M.id, seed: 9000 + k, players: [0, 1, 2, 3].map(i => ({ name: 'B' + i, bot: true })) });
    s.players.forEach((p, i) => { p.cpu = 'normal'; p.style = i % 3 === 0 ? 'insider' : 'normal'; });
    while (!s.over && s.round < 100) {
      const pid = pendingActors(s)[0];
      const r = E.dispatch(s, pid, botAction(s, pid));
      if (!r.ok) E.dispatch(s, pid, { pre: { t: 'roll' }, stock: { t: 'done' }, auction: { t: 'bid', amt: 0 }, event: { t: 'event', k: 0 }, liquidate: { t: 'auto' } }[s.pend.type] || { t: 'no' });
    }
    R.push({ round: s.round, br: s.over?.reason === 'bankrupt' });
  }
  const rs = R.map(r => r.round).sort((a, b) => a - b);
  return { med: rs[N >> 1], br: R.filter(r => r.br).length / N };
}
const ids = process.argv.slice(3);
for (const X of EXTRA_MAPS) {
  if (ids.length && !ids.includes(X.id)) continue;
  const M = MAPS.find(m => m.id === X.id);
  const b0 = M.salaryBase, l0 = M.salaryLevel, t0 = M.target, k0 = M.rentK || 1;
  let best = null;
  for (const rk of [1, 0.85, 0.7]) for (const f of [0.7, 0.85, 1, 1.25]) for (const g of [0.9, 1, 1.15]) {
    M.salaryBase = Math.round(b0 * f / 10) * 10; M.salaryLevel = Math.round(l0 * f / 10) * 10; M.target = Math.round(t0 * g / 100) * 100; M.rentK = rk;
    const r = run(M);
    // 30〜34ラウンド・破産15%以下を目標に、買い物料はなるべく下げない
    const sc = Math.max(0, Math.abs(r.med - 32) - 2) * 3 + Math.max(0, r.br - 0.15) * 100 + (1 - rk) * 20;
    if (!best || sc < best.sc) best = { sc, rk, sb: M.salaryBase, sl: M.salaryLevel, t: M.target, ...r };
  }
  M.salaryBase = b0; M.salaryLevel = l0; M.target = t0; M.rentK = k0;
  console.log(X.id.padEnd(11), `salary: [${best.sb}, ${best.sl}], target: ${best.t}, rentK: ${best.rk} | R中央 ${best.med} 破産 ${Math.round(best.br * 100)}%`);
}
