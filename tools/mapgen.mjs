// 追加マップの生成: node tools/mapgen.mjs        → src/maps_extra.js を書き出す
//                   node tools/mapgen.mjs --plan → 名前を入れる前の骨組み（エリアごとのマス数）を表示
// マップの「形」は道の部品（直線・四角の輪・階段・ワープ・一方通行）で組み立て、
// 店・空き地・特殊マスの配置とエリア分けは自動で行う（同じ入力なら毎回同じ結果）。
import fs from 'fs';
import { SPECS } from './mapspec.mjs';
import { NAMES } from './mapnames.mjs';
for (const s of SPECS) if (NAMES[s.id]) s.areas = NAMES[s.id];

const K = (x, y) => x + ',' + y;
const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// ---- 道の部品 ----
export function makeKit() {
  const T = new Map(); const order = [];
  const add = (x, y) => { const k = K(x, y); if (!T.has(k)) { T.set(k, { x, y }); order.push(k); } return [x, y]; };
  const kit = {
    T, order,
    h(x0, x1, y) { const s = Math.sign(x1 - x0) || 1, out = []; for (let x = x0; x !== x1 + s; x += s) out.push(add(x, y)); return out; },
    v(x, y0, y1) { const s = Math.sign(y1 - y0) || 1, out = []; for (let y = y0; y !== y1 + s; y += s) out.push(add(x, y)); return out; },
    // 四角の輪（時計回りの順で返す）
    rect(x0, y0, x1, y1) {
      return [...kit.h(x0, x1, y0), ...kit.v(x1, y0 + 1, y1), ...kit.h(x1 - 1, x0, y1), ...kit.v(x0, y1 - 1, y0 + 1)];
    },
    // 階段（斜めの道）。|dx|=|dy| で、vfirst なら縦→横の順に進む
    stairs(x0, y0, x1, y1, vfirst = false) {
      const sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0);
      let x = x0, y = y0; const out = [add(x, y)];
      while (x !== x1 || y !== y1) {
        if (vfirst) { y += sy; out.push(add(x, y)); x += sx; out.push(add(x, y)); }
        else { x += sx; out.push(add(x, y)); y += sy; out.push(add(x, y)); }
      }
      return out;
    },
    add,
  };
  return kit;
}

const isRoad = (T, x, y) => T.has(K(x, y));

function build(spec) {
  const kit = makeKit();
  const flows = [];
  const warps = [];
  spec.build(kit, { oneway: path => flows.push(path), warp: (a, b) => warps.push([a, b]) });
  const T = kit.T;
  const keys = kit.order;
  const idx = new Map(keys.map((k, i) => [k, i]));
  const P = keys.map(k => T.get(k));
  // 無向グラフ（ワープも辺）
  const nb = P.map(p => D4.map(([dx, dy]) => idx.get(K(p.x + dx, p.y + dy))).filter(v => v !== undefined));
  const warpOf = new Map();
  for (const [a, b] of warps) { const i = idx.get(K(...a)), j = idx.get(K(...b)); warpOf.set(i, j); warpOf.set(j, i); nb[i].push(j); nb[j].push(i); }
  const deg = nb.map(a => a.length);
  // 一方通行の矢印（分かれ道とワープには付けない）
  const arrow = new Map();
  for (const path of flows) for (let k = 0; k + 1 < path.length; k++) {
    const i = idx.get(K(...path[k])), j = idx.get(K(...path[k + 1]));
    if (deg[i] >= 3 || warpOf.has(i)) continue;
    const dx = P[j].x - P[i].x, dy = P[j].y - P[i].y;
    arrow.set(i, dx > 0 ? '>' : dx < 0 ? '<' : dy > 0 ? 'v' : '^');
  }
  // 距離（無向）
  const dist = from => { const d = new Array(P.length).fill(1e9); d[from] = 0; const q = [from]; while (q.length) { const x = q.shift(); for (const y of nb[x]) if (d[y] > d[x] + 1) { d[y] = d[x] + 1; q.push(y); } } return d; };
  const bank = idx.get(K(...spec.bank));
  if (bank === undefined) throw new Error(spec.id + ': bank not on road');
  const type = new Array(P.length).fill(null);
  type[bank] = '#';
  for (const i of warpOf.keys()) type[i] = '@';
  const near = new Set(nb[bank]);
  const free = i => type[i] == null && !near.has(i);
  // 遠いマスから順に選ぶ（スタンプ・イベントなど）
  const pickFar = (n, avoid = []) => {
    const got = [];
    for (let k = 0; k < n; k++) {
      const ds = [bank, ...avoid, ...got].map(dist);
      let best = -1, bv = -1;
      for (let i = 0; i < P.length; i++) if (free(i) && !got.includes(i)) { const v = Math.min(...ds.map(d => d[i])); const v2 = v * 100 + (deg[i] === 2 ? 1 : 0); if (v2 > bv) { bv = v2; best = i; } }
      if (best >= 0) got.push(best);
    }
    return got;
  };
  const at = c => idx.get(K(...c));
  // 有向の移動（一方通行込み）での距離
  const V = { '>': [1, 0], '<': [-1, 0], 'v': [0, 1], '^': [0, -1] };
  const dadj = P.map((p, i) => nb[i].filter(j => {
    if (warpOf.get(i) === j) return true;
    const dx = Math.sign(P[j].x - p.x), dy = Math.sign(P[j].y - p.y);
    const ai = V[arrow.get(i)], aj = V[arrow.get(j)];
    if (ai && (ai[0] !== dx || ai[1] !== dy)) return false;
    if (aj && aj[0] === -dx && aj[1] === -dy) return false;
    return true;
  }));
  const ddist = from => { const d = new Array(P.length).fill(1e9); d[from] = 0; const q = [from]; while (q.length) { const x = q.shift(); for (const y of dadj[x]) if (d[y] > d[x] + 1) { d[y] = d[x] + 1; q.push(y); } } return d; };
  const DD = P.map((_, i) => ddist(i)), UD = P.map((_, i) => dist(i));
  // 「来た道は戻れない」込みの距離: 状態 = (いるマス, ひとつ前のマス)
  const states = []; const sid = new Map();
  const S = (i, pv) => { const k = i + ':' + pv; if (!sid.has(k)) { sid.set(k, states.length); states.push([i, pv]); } return sid.get(k); };
  P.forEach((_, i) => { S(i, -1); for (const j of P.keys()) if (dadj[j].includes(i)) S(i, j); });
  const nextStates = st => { const [i, pv] = states[st]; let o = dadj[i].filter(j => j !== pv); if (!o.length) o = dadj[i]; return o.map(j => S(j, i)); };
  const SN = states.map((_, st) => nextStates(st));
  // 各状態から各マスへの最短歩数と、そのとき着く状態
  const reach = states.map((_, st) => {
    const d = new Array(states.length).fill(1e9); d[st] = 0; const q = [st];
    while (q.length) { const x = q.shift(); for (const y of SN[x]) if (d[y] > d[x] + 1) { d[y] = d[x] + 1; q.push(y); } }
    const best = new Array(P.length).fill(null);
    d.forEach((v, s2) => { const t = states[s2][0]; if (v < 1e9 && (!best[t] || v < best[t][0])) best[t] = [v, s2]; });
    return best;
  });
  const tourOf = cs => {
    let best = 1e9;
    const perm = (rest, st, acc) => {
      if (acc >= best) return;
      if (!rest.length) { const r = reach[st][bank]; if (r) best = Math.min(best, acc + r[0]); return; }
      rest.forEach((c, k) => { const r = reach[st][c]; if (r) perm(rest.filter((_, j) => j !== k), r[1], acc + r[0]); });
    };
    perm(cs, S(bank, -1), 0);
    return best;
  };
  // スタンプ: 一周（銀行→4つ→銀行）が spec.tour の範囲に収まる中で、いちばん散らばる組み合わせ
  const pickChecks = () => {
    const [lo, hi] = spec.tour || [32, 44];
    const cand = [...P.keys()].filter(free);
    let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let best = null, bs = -1e9;
    for (let it = 0; it < 2500; it++) {
      const cs = []; while (cs.length < 4) { const c = cand[Math.floor(rnd() * cand.length)]; if (!cs.includes(c)) cs.push(c); }
      const tr = tourOf(cs);
      const pts = [bank, ...cs]; let spread = 1e9;
      for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) spread = Math.min(spread, UD[pts[a]][pts[b]]);
      const sc = (tr >= lo && tr <= hi ? 1000 : -Math.min(Math.abs(tr - lo), Math.abs(tr - hi)) * 50) + spread * 10 - Math.abs(tr - (lo + hi) / 2) * 0.1;
      if (sc > bs) { bs = sc; best = cs; }
    }
    // 道順に並べて 1→4 の番号に
    const order = []; let cur = bank; const rest = best.slice();
    while (rest.length) { rest.sort((a, b) => DD[cur][a] - DD[cur][b]); cur = rest.shift(); order.push(cur); }
    return order;
  };
  const checks = spec.checks ? spec.checks.map(at) : pickChecks();

  checks.forEach((i, k) => { type[i] = String(k + 1); });
  const nEv = spec.events ? spec.events.length : (P.length > 60 ? 3 : 2);
  const evs = spec.events ? spec.events.map(at) : pickFar(nEv, checks);
  evs.forEach(i => { type[i] = '?'; });
  const cards = spec.card ? spec.card.map(at) : pickFar(1, [...checks, ...evs]);
  cards.forEach(i => { type[i] = '$'; });
  const stocks = spec.stock ? spec.stock.map(at) : pickFar(P.length > 62 ? 2 : 1, [...checks, ...evs, ...cards]);
  stocks.forEach(i => { type[i] = '%'; });
  // 残りは店。道に沿って 3〜5 マスずつエリアに分ける
  const shopIdx = [...P.keys()].filter(i => type[i] == null);
  const seen = new Set(); const areas = [];
  // 銀行からの距離が近いエリアから並べる（近いほど高い店）
  const dB = dist(bank);
  const starts = shopIdx.slice().sort((a, b) => dB[a] - dB[b]);
  const shopNb = i => D4.map(([dx, dy]) => idx.get(K(P[i].x + dx, P[i].y + dy))).filter(j => j !== undefined && type[j] == null);
  for (const s0 of starts) {
    if (seen.has(s0)) continue;
    // 連結成分を道なりにたどる（端から）
    const comp = []; const st = [s0]; const cs = new Set([s0]);
    while (st.length) { const x = st.pop(); comp.push(x); for (const y of shopNb(x)) if (!cs.has(y)) { cs.add(y); st.push(y); } }
    let end = comp.find(i => shopNb(i).length <= 1) ?? comp[0];
    const ordered = []; const vis = new Set();
    const walk = x => { vis.add(x); ordered.push(x); for (const y of shopNb(x)) if (!vis.has(y)) walk(y); };
    walk(end);
    comp.forEach(i => seen.add(i));
    const n = ordered.length;
    const cut = n <= 6 ? [n] : (() => { const k = Math.ceil(n / 5); const out = []; let left = n; for (let j = k; j > 0; j--) { const t = Math.round(left / j); out.push(t); left -= t; } return out; })();
    let p = 0;
    for (const c of cut) { areas.push(ordered.slice(p, p + c)); p += c; }
  }
  // 1マスだけのエリアは、となり（特殊マスごし）のエリアに合流
  for (let k = areas.length - 1; k >= 0; k--) {
    if (areas[k].length >= 2) continue;
    const i = areas[k][0];
    let best = -1, bd = 1e9; const d = dist(i);
    areas.forEach((A, j) => { if (j === k || A.length >= 6) return; const m = Math.min(...A.map(x => d[x])); if (m < bd) { bd = m; best = j; } });
    if (best < 0) { type[i] = '?'; areas.splice(k, 1); continue; }
    areas[best].push(i); areas.splice(k, 1);
  }
  if (areas.length > 26) throw new Error(spec.id + ': too many areas ' + areas.length);
  // 空き地: 全マスの約11%。大きいエリアから1つずつ、真ん中あたりのマスを空き地に
  const nLots = Math.round(P.length * (spec.lotRate || 0.11));
  const byBig = areas.map((A, k) => k).sort((a, b) => areas[b].length - areas[a].length || a - b);
  const lot = new Set();
  for (let r = 0; lot.size < nLots && r < 3; r++) for (const k of byBig) { if (lot.size >= nLots) break; const A = areas[k].filter(i => !lot.has(i) && !near.has(i)); const sh = areas[k].filter(i => !lot.has(i)).length; if (A.length && sh > 1 + r) lot.add(A[Math.floor(A.length / 2)]); }
  return { tour: tourOf(checks), P, nb, type, areas, lot, arrow, warpOf, bank, W: Math.max(...P.map(p => p.x)) + 1, H: Math.max(...P.map(p => p.y)) + 1, junctions: deg.filter(d => d >= 3).length };
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
function render(spec, g) {
  const grid = Array.from({ length: g.H }, () => Array(g.W).fill('.'));
  const flow = Array.from({ length: g.H }, () => Array(g.W).fill('.'));
  g.P.forEach((p, i) => { if (g.type[i]) grid[p.y][p.x] = g.type[i]; });
  g.areas.forEach((A, k) => A.forEach(i => { const p = g.P[i]; grid[p.y][p.x] = g.lot.has(i) ? LETTERS[k].toUpperCase() : LETTERS[k]; }));
  for (const [i, a] of g.arrow) { const p = g.P[i]; flow[p.y][p.x] = a; }
  return { grid: grid.map(r => r.join('')), flow: g.arrow.size ? flow.map(r => r.join('')) : null };
}

// 色: 色相を散らす
function color(k, n) {
  const h = (k * 360 / n + 20 + (k % 2) * 180 / n) % 360;
  const s = 62 + (k % 3) * 8, l = 54 + (k % 2) * 6;
  const f = (nn) => { const kk = (nn + h / 30) % 12; const a = s / 100 * Math.min(l / 100, 1 - l / 100); return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(kk - 3, 9 - kk, 1)))); };
  return '#' + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, '0')).join('');
}

const plan = process.argv.includes('--plan');
const out = [];
for (const spec of SPECS) {
  const g = build(spec);
  const r = render(spec, g);
  const sizes = g.areas.map(A => A.length - A.filter(i => g.lot.has(i)).length);
  if (plan || !spec.areas) {
    console.log(`\n== ${spec.id} ${spec.name}  ${g.P.length}マス  一周${g.tour}歩  分岐${g.junctions}  空き地${g.lot.size}  エリア${g.areas.length}  店数 [${sizes.join(',')}]`);
    r.grid.forEach((row, y) => console.log('  ' + row + (r.flow ? '   ' + r.flow[y] : '')));
    if (plan) { if (spec.areas && spec.areas.length < sizes.length) console.log("  ★エリア名が足りない", spec.areas.length, "/", sizes.length); continue; }
    if (!spec.areas) continue;
  }
  if (spec.areas.length < g.areas.length) throw new Error(`${spec.id}: エリア名 ${spec.areas.length} 個 / 必要 ${g.areas.length} 個`);
  const [lo, hi] = spec.price;
  const areas = {};
  g.areas.forEach((A, k) => {
    const [name, icon, shopStr] = spec.areas[k];
    // 店名が足りなければエリア名から補い、多ければ先頭から使う
    const FILL = ['商店', '茶屋', '工房', '売店', '食堂', '雑貨店'];
    const names = shopStr.split(/\s+/).filter(Boolean);
    for (let j = 0; names.length < sizes[k]; j++) names.push(name.replace(/の(.+)$/, '$1') + FILL[j % FILL.length]);
    names.length = sizes[k];
    // 銀行に近いエリアほど高い
    const base = Math.round((hi - (hi - lo) * k / Math.max(1, g.areas.length - 1)) / 10) * 10;
    const J = [0, 20, -10, 30, 10, -20];
    areas[LETTERS[k]] = { name, color: color(k, g.areas.length), icon, shops: names.map((n, j) => [n, Math.max(50, base + J[j % J.length])]) };
  });
  const warps = [...g.warpOf].filter(([i, j]) => i < j).map(([i, j]) => [g.P[i].x, g.P[i].y, g.P[j].x, g.P[j].y]);
  // コンビニの建設費はマップの店の値段に合わせる（安いマップで強すぎないように）
  const all = Object.values(areas).flatMap(A => A.shops.map(s => s[1]));
  const convCost = Math.max(600, Math.min(1000, Math.round(all.reduce((a, b) => a + b, 0) / all.length * 4.5 / 10) * 10));
  out.push({ id: spec.id, name: spec.name, sub: spec.sub, tags: spec.tags, convCost, rentK: spec.rentK || 1, grid: r.grid, flow: r.flow, warps, startCash: spec.startCash, target: spec.target, salaryBase: spec.salary[0], salaryLevel: spec.salary[1], theme: spec.theme, areas });
}
if (!plan && out.length === SPECS.length) {
  const js = `// 自動生成（tools/mapgen.mjs と tools/mapspec.mjs から）。直接編集しないこと\nexport const EXTRA_MAPS = ${JSON.stringify(out, null, 1)};\n`;
  fs.writeFileSync(new URL('../src/maps_extra.js', import.meta.url), js);
  console.log('wrote src/maps_extra.js', out.length, 'maps');
}
