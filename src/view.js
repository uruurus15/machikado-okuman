// ボード（SVG）描画と演出
import { MAPS, MARKS, BUILDINGS, CARDS } from './data.js';
import * as E from './engine.js';
import { sfx } from './audio.js';

const NS = 'http://www.w3.org/2000/svg';
export const TS = 112, TW = 104;  // マス間隔とマス幅
const $ = (sel, el = document) => el.querySelector(sel);
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};
export const IMG = {
  av: i => `assets/img/av${i}.webp`,
  b: b => `assets/img/b_${b}.webp`,
  sp: t => `assets/img/s_${t}.webp`,
  mark: m => `assets/img/m_${m}.webp`,
  area: (map, a, icon) => icon ? (icon.startsWith('k_') ? `assets/img/${icon}.webp` : `assets/img/a_${icon}.webp`) : `assets/img/a_${map}_${a}.webp`,
  card: id => `assets/img/c_${id}.webp`,
  evg: g => `assets/img/ev${g}.webp`,
};
export const yen = E.yen;
export const shortYen = n => {
  const a = Math.abs(n);
  if (a >= 10000) return (n < 0 ? '-' : '') + (a / 10000).toFixed(a >= 100000 ? 0 : 1).replace(/\.0$/, '') + '億';
  return n.toLocaleString('ja-JP') + '万';
};

const SPECIAL_LABEL = { bank: '銀行', event: 'イベント', cardshop: 'カード', stockshop: '株屋', lucky: 'ラッキー', warp: 'ワープ' };
const SPECIAL_COLOR = { bank: '#ffd166', event: '#c9b6ff', cardshop: '#9be7c4', stockshop: '#a7d8ff', lucky: '#b8f28a', warp: '#7fd6f5' };
const WARP_COLORS = ['#7b5cff', '#ff5ca8', '#18b5a4', '#ff9f1c'];

export class BoardView {
  constructor(svg, wrap) {
    this.svg = svg; this.wrap = wrap;
    this.disp = []; this.tiles = []; this.pawns = [];
    this.speed = 1;
  }
  build(s) {
    const svg = this.svg; svg.innerHTML = '';
    this.mapId = s.mapId;
    const M = MAPS.find(m => m.id === s.mapId);
    const W = M.grid[0].length, H = M.grid.length;
    const pad = 24;
    this.vbW = W * TS + pad * 2 - (TS - TW); this.vbH = H * TS + pad * 2 - (TS - TW);
    svg.setAttribute('viewBox', `${-pad} ${-pad} ${this.vbW} ${this.vbH}`);
    this.fit();
    const defs = el('defs', {}, svg);
    defs.innerHTML = `
      <filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#5a3b1a" flood-opacity=".28"/></filter>
      <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <clipPath id="tileclip"><rect width="${TW}" height="${TW}" rx="16"/></clipPath>`;
    // 道（マス同士をつなぐ）
    const roads = el('g', { class: 'roads' }, svg);
    const links = s.links || s.adj;
    const arrows = [];
    s.sq.forEach((o, i) => links[i].forEach(j => {
      if (j < i || o.warp === j) return;
      const a = s.sq[j];
      el('line', { x1: o.x * TS + TW / 2, y1: o.y * TS + TW / 2, x2: a.x * TS + TW / 2, y2: a.y * TS + TW / 2, class: 'road' }, roads);
      // 一方通行: 片方向にしか進めない道に矢印
      const ij = s.adj[i].includes(j), ji = s.adj[j].includes(i);
      if (ij !== ji) { const [f, t] = ij ? [o, a] : [a, o]; arrows.push([f, t]); }
    }));

    // ワープの組を同じ色の輪で示す
    this.warpColor = {};
    let wk = 0;
    s.sq.forEach((o, i) => { if (o.warp != null && o.warp > i) { const c = WARP_COLORS[wk++ % WARP_COLORS.length]; this.warpColor[i] = c; this.warpColor[o.warp] = c; } });
    this.gTiles = el('g', { class: 'tiles' }, svg);
    // 一方通行の矢印はマスの上に重ねる（マスのすき間は狭いので）
    const gArw = el('g', { class: 'oneways' }, svg);
    for (const [f, t] of arrows) {
      const cx = (f.x + t.x) / 2 * TS + TW / 2, cy = (f.y + t.y) / 2 * TS + TW / 2;
      const ang = Math.atan2(t.y - f.y, t.x - f.x) * 180 / Math.PI;
      el('path', { d: 'M -10 -13 L 12 0 L -10 13 Z', class: 'oneway', transform: `translate(${cx},${cy}) rotate(${ang})` }, gArw);
    }
    this.gHi = el('g', { class: 'hilites' }, svg);
    this.gPawns = el('g', { class: 'pawns' }, svg);
    this.tiles = s.sq.map((o, i) => this.makeTile(s, i));
    this.pawns = s.players.map((p, i) => {
      const g = el('g', { class: 'pawn', 'data-p': i }, this.gPawns);
      el('ellipse', { cx: 0, cy: 30, rx: 26, ry: 9, fill: 'rgba(60,30,0,.25)' }, g);
      el('circle', { cx: 0, cy: 22, r: 20, fill: p.color, opacity: .55 }, g);
      const im = el('image', { href: IMG.av(p.avatar), x: -34, y: -50, width: 68, height: 76, preserveAspectRatio: 'xMidYMax meet' }, g);
      im.addEventListener('error', () => { im.remove(); el('circle', { cx: 0, cy: 0, r: 24, fill: p.color, stroke: '#fff', 'stroke-width': 5 }, g); });
      el('text', { x: 0, y: -52, class: 'pawn-name', fill: p.color }, g).textContent = p.name;
      const st = el('g', { class: 'steps', transform: 'translate(30,-40)' }, g);
      el('circle', { r: 17, fill: '#ff7a45', stroke: '#fff', 'stroke-width': 4 }, st);
      el('text', { y: 7, class: 'steps-n' }, st);
      return g;
    });
    this.disp = s.players.map(p => p.pos);
    this.update(s);
    this.placeAll(false);
  }
  makeTile(s, i) {
    const o = s.sq[i];
    const g = el('g', { class: 'tile t-' + o.t, transform: `translate(${o.x * TS},${o.y * TS})`, 'data-i': i }, this.gTiles);
    g.innerHTML = '';
    this.paintTile(s, i, g);
    return g;
  }
  paintTile(s, i, g = this.tiles[i]) {
    const o = s.sq[i];
    g.innerHTML = '';
    if (o.t === 'shop' || o.t === 'lot') {
      const A = s.areas[o.area];
      const owner = o.owner >= 0 ? s.players[o.owner] : null;
      el('rect', { width: TW, height: TW, rx: 16, fill: owner ? mix(owner.color, '#ffffff', 0.78) : '#fffaf2', filter: 'url(#sh)', class: 'tile-bg' }, g);
      el('rect', { width: TW, height: 22, rx: 0, fill: A.color, 'clip-path': 'url(#tileclip)' }, g);
      const icon = o.t === 'lot' ? (o.b ? IMG.b(o.b) : IMG.sp('lot')) : IMG.area(s.mapId, o.area, s.areas[o.area].icon);
      el('image', { href: icon, x: 20, y: 21, width: 64, height: 54, preserveAspectRatio: 'xMidYMid meet' }, g);
      const nm = el('text', { x: TW / 2, y: 17, class: 'tile-name' }, g);
      nm.textContent = o.name;
      if (o.name.length > 6) { nm.setAttribute('textLength', TW - 10); nm.setAttribute('lengthAdjust', 'spacingAndGlyphs'); }
      if (o.owner >= 0) {
        const rent = E.rentOf(s, i);
        const special = o.t === 'lot' && o.b && o.b !== 'conv';
        el('rect', { x: 4, y: 73, width: TW - 8, height: 28, rx: 10, fill: owner.color }, g);
        const t = el('text', { x: TW / 2, y: 95, class: 'tile-rent' }, g);
        t.textContent = special ? bLabel(s, o) : shortYen(rent);
        el('rect', { width: TW, height: TW, rx: 16, fill: 'none', stroke: owner.color, 'stroke-width': 6 }, g);
        // 増資で大きくなった店に★（元値の1.5倍/3倍/6倍）
        const base = o.t === 'lot' ? (o.b === 'conv' ? 1000 : 0) : o.base;
        if (base && E.isShopLike(o)) {
          const k = o.value / base, n = k >= 6 ? 3 : k >= 3 ? 2 : k >= 1.5 ? 1 : 0;
          if (n) { const t = el('text', { x: 6, y: 40, class: 'tile-star' }, g); t.textContent = '★'.repeat(n); }
        }
        if (A.tiles.every(j => s.sq[j].owner === o.owner)) {
          const c = el('g', { transform: 'translate(78,-10)', class: 'crown' }, g);
          el('path', { d: 'M2 20 L0 4 L8 11 L14 0 L20 11 L28 4 L26 20 Z', fill: '#ffd23f', stroke: '#b7791f', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, c);
          el('circle', { cx: 14, cy: 14, r: 3, fill: owner.color }, c);
        }
        if (owner.closedLeft > 0) {
          el('rect', { width: TW, height: TW, rx: 16, fill: 'rgba(60,60,70,.45)' }, g);
          const c = el('text', { x: TW / 2, y: 60, class: 'tile-closed' }, g); c.textContent = '休業';
        }
      } else {
        const t = el('text', { x: TW / 2, y: 96, class: 'tile-price' }, g);
        t.textContent = o.t === 'lot' ? '空き地' : shortYen(o.value);
      }
    } else {
      const col = o.t === 'check' ? MARKS.find(m => m.id === o.mark).color : SPECIAL_COLOR[o.t];
      el('rect', { width: TW, height: TW, rx: 16, fill: mix(col, '#ffffff', 0.35), filter: 'url(#sh)', class: 'tile-bg' }, g);
      el('rect', { x: 5, y: 5, width: TW - 10, height: TW - 10, rx: 12, fill: 'none', stroke: '#fff', 'stroke-width': 3, opacity: .8 }, g);
      if (o.t === 'warp') el('rect', { x: 3, y: 3, width: TW - 6, height: TW - 6, rx: 14, fill: 'none', stroke: this.warpColor?.[i] || '#7b5cff', 'stroke-width': 7 }, g);
      const icon = o.t === 'check' ? IMG.mark(o.mark) : IMG.sp(o.t);
      el('image', { href: icon, x: 12, y: 4, width: 80, height: 72, preserveAspectRatio: 'xMidYMid meet' }, g);
      const t = el('text', { x: TW / 2, y: 97, class: 'tile-label' }, g);
      t.textContent = o.t === 'check' ? MARKS.find(m => m.id === o.mark).name : SPECIAL_LABEL[o.t];
    }
  }
  fit() {
    if (!this.vbW) return;
    const r = this.wrap.getBoundingClientRect();
    const k = Math.min(r.width / this.vbW, r.height / this.vbH);
    this.svg.classList.toggle('compact', TS * k < 78);
  }
  update(s) {
    this.s = s;
    s.sq.forEach((o, i) => this.paintTile(s, i));
  }
  pos(i, pid, s = this.s) {
    const o = s.sq[i];
    const here = this.disp.map((d, k) => d === i ? k : -1).filter(k => k >= 0);
    const k = here.indexOf(pid), n = here.length;
    const off = n <= 1 ? [0, 0] : [[-22, -6], [22, -6], [-22, 18], [22, 18]][k] || [0, 0];
    return [o.x * TS + TW / 2 + off[0], o.y * TS + TW / 2 + 8 + off[1]];
  }
  placeAll(anim = true) {
    this.pawns.forEach((g, pid) => {
      const [x, y] = this.pos(this.disp[pid], pid);
      g.style.transition = anim ? `transform ${180 / this.speed}ms ease-out` : 'none';
      g.style.transform = `translate(${x}px,${y}px)`;
    });
    // 手番のコマを最前面に
    if (this.s) this.gPawns.appendChild(this.pawns[this.s.cur]);
  }
  steps(pid, n) {
    const g = this.pawns[pid]?.querySelector('.steps'); if (!g) return;
    g.classList.toggle('on', n > 0);
    if (n > 0) g.querySelector('text').textContent = n;
  }
  setCur(cur) {
    this.pawns.forEach((g, i) => g.classList.toggle('cur', i === cur));
    if (this.pawns[cur]) this.gPawns.appendChild(this.pawns[cur]);
  }
  async moveTo(pid, i, warp = false) {
    const g = this.pawns[pid];
    if (warp) {
      g.style.transition = `opacity ${200 / this.speed}ms`; g.style.opacity = 0;
      await wait(220 / this.speed);
      this.disp[pid] = i; this.placeAll(false);
      g.style.transition = `opacity ${200 / this.speed}ms`; g.style.opacity = 1;
      await wait(220 / this.speed);
      return;
    }
    this.disp[pid] = i;
    this.placeAll(true);
    g.classList.remove('hop'); void g.getBBox(); g.classList.add('hop');
    await wait(200 / this.speed);
  }
  // エリアの強調（株・増資で選んでいるエリア）。list が空なら解除
  focus(list = [], sel = null) {
    if (!this.gTiles) return;
    this.gTiles.classList.toggle('focusing', list.length > 0);
    this.tiles.forEach((g, i) => { g.classList.toggle('focus', list.includes(i)); g.classList.toggle('fsel', i === sel); });
  }
  // マスのハイライト（方向選択など）
  hilite(list, cls = 'hl') {
    this.gHi.innerHTML = '';
    for (const { i, c, label } of list) {
      const o = this.s.sq[i];
      const r = el('rect', { x: o.x * TS - 4, y: o.y * TS - 4, width: TW + 8, height: TW + 8, rx: 20, class: cls + (c ? ' ' + c : '') }, this.gHi);
      if (label) { const t = el('text', { x: o.x * TS + TW / 2, y: o.y * TS - 8, class: 'hl-label' + (c && c.includes('danger') ? ' danger' : '') }, this.gHi); t.textContent = label; }
    }
  }
  flash(i) {
    const g = this.tiles[i]; if (!g) return;
    g.classList.remove('flash'); void g.getBBox(); g.classList.add('flash');
  }
  tileCenterPx(i) {
    const o = this.s.sq[i];
    const pt = this.svg.createSVGPoint(); pt.x = o.x * TS + TW / 2; pt.y = o.y * TS + TW / 2;
    const m = this.svg.getScreenCTM(); const r = pt.matrixTransform(m);
    const wr = this.wrap.getBoundingClientRect();
    return [r.x - wr.left, r.y - wr.top];
  }
}

function bLabel(s, o) {
  switch (o.b) {
    case 'gate': return `通行${shortYen(o.fee)}`;
    case 'live': return `入場${shortYen([100, 500, 1000, 2000][o.rank])}`;
    case 'heli': return 'ヘリ';
    case 'shrine': return '賽銭10%';
    case 'izaka': return `Lv×50万`;
    case 'realty': return '休業';
  }
  return '';
}
export const wait = ms => new Promise(r => setTimeout(r, ms));
export function mix(a, b, t) {
  const p = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
  const A = p(a), B = p(b);
  return '#' + A.map((v, k) => Math.round(v * (1 - t) + B[k] * t).toString(16).padStart(2, '0')).join('');
}
