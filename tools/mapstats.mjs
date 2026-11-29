// マップごとの統計: node tools/mapstats.mjs [試合数] [mapId...] [key=値 で上書き 例: sazanami.target=6000]
import * as E from '../src/engine.js';
import { botAction, pendingActors } from '../src/bot.js';
import { MAPS } from '../src/data.js';
const args = process.argv.slice(2);
const N = +(args.find(a => /^\d+$/.test(a)) || 40);
const only = args.filter(a => /^[a-z]+$/.test(a));
for (const a of args.filter(a => a.includes('='))) { const [k, v] = a.split('='); const [id, f] = k.split('.'); const M = MAPS.find(m => m.id === id); if (M) M[f] = +v; }
for (const M of MAPS) {
  if (only.length && !only.includes(M.id)) continue;
  const R = [];
  for (let k = 0; k < N; k++) {
    const s = E.newGame({ mapId: M.id, seed: 7000 + k, players: [0, 1, 2, 3].map(i => ({ name: 'B' + i, bot: true })) });
    s.players.forEach((p, i) => { p.cpu = 'normal'; p.style = i % 3 === 0 ? 'insider' : 'normal'; });
    let lv = 0, rent = 0, big = 0;
    while (!s.over && s.round < 120) {
      const pid = pendingActors(s)[0];
      const r = E.dispatch(s, pid, botAction(s, pid));
      if (!r.ok) E.dispatch(s, pid, { pre: { t: 'roll' }, stock: { t: 'done' }, auction: { t: 'bid', amt: 0 }, event: { t: 'event', k: 0 }, liquidate: { t: 'auto' } }[s.pend.type] || { t: 'no' });
      for (const f of s.fx) { if (f.t === 'levelup') lv++; if (f.t === 'pay' && f.to >= 0) { rent++; if (f.amt >= 300) big++; } }
    }
    R.push({ round: s.round, br: s.over?.reason === 'bankrupt', lv, rent, big, cap: !s.over });
  }
  const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
  console.log(`${M.id.padEnd(10)} ${String(M.sq?.length || '').padStart(0)}目標${M.target} 初期${M.startCash} 給${M.salaryBase}+${M.salaryLevel} | R中央${med(R.map(r => r.round))} | 破産${Math.round(R.filter(r => r.br).length / N * 100)}% 打切${R.filter(r => r.cap).length} | 昇給/人 ${(R.reduce((t, r) => t + r.lv, 0) / N / 4).toFixed(1)} | 支払/試合 ${Math.round(R.reduce((t, r) => t + r.rent, 0) / N)} 300万+ ${(R.reduce((t, r) => t + r.big, 0) / N).toFixed(1)}`);
}
