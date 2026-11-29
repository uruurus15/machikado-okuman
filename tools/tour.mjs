// スタンプ一周の最短歩数（銀行→4スタンプ→銀行）: node tools/tour.mjs
import * as E from '../src/engine.js';
import { MAPS } from '../src/data.js';
export function tour(mapId) {
  const { sq, adj } = E.buildMap(mapId);
  const bfs = f => { const d = sq.map(() => 1e9); d[f] = 0; const q = [f]; while (q.length) { const x = q.shift(); for (const y of adj[x]) if (d[y] > d[x] + 1) { d[y] = d[x] + 1; q.push(y); } } return d; };
  const bank = sq.findIndex(o => o.t === 'bank'), cs = sq.filter(o => o.t === 'check').map(o => o.i);
  const D = new Map([bank, ...cs].map(i => [i, bfs(i)]));
  let best = 1e9;
  const perm = (rest, cur, acc) => { if (!rest.length) { best = Math.min(best, acc + D.get(cur)[bank]); return; } rest.forEach((c, k) => perm(rest.filter((_, j) => j !== k), c, acc + D.get(cur)[c])); };
  perm(cs, bank, 0);
  return { tiles: sq.length, tour: best };
}
if (process.argv[1].endsWith('tour.mjs')) for (const M of MAPS) { const t = tour(M.id); console.log(M.id.padEnd(11), t.tiles, '周', t.tour, (t.tour / 3.5).toFixed(1) + '手'); }
