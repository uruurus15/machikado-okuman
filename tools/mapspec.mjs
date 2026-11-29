// 追加マップの設計図（形・テーマ・エリア名と店名）。tools/mapgen.mjs が src/maps_extra.js に変換する。
// 形はいただきストリートのマップの「種類」（8の字・一本道・島とワープ・分岐だらけ・銀行から三方向 など）を参考にした独自の配置。
const ring = (k, x0, y0, x1, y1) => k.rect(x0, y0, x1, y1);
const close = r => [...r, r[0]];

export const SPECS = [
  {
    id: 'megane', name: 'めがね橋の城下町', sub: '銀行で交わる8の字。左右の輪にそれぞれ近道', tags: ['8の字'],
    build(k) { ring(k, 0, 0, 6, 6); k.h(1, 5, 3); ring(k, 6, 6, 12, 12); k.v(9, 7, 11); },
    bank: [6, 6], startCash: 1600, target: 6900, salary: [840, 410], rentK: 1, price: [90, 330],
    theme: { bg1: '#f6ead8', bg2: '#e3c9a6', road: '#f3e6d3', accent: '#b5523b' },
    areas: null,
  },
  {
    id: 'tsuzura', name: 'つづら折り峠の宿場', sub: 'くねくね続く一本道。帰りは一方通行の坂', tags: ['一本道', '一方通行'],
    build(k, f) {
      k.h(0, 8, 0); k.v(8, 1, 1); k.h(8, 2, 2); k.v(2, 3, 3); k.h(2, 8, 4); k.v(8, 5, 5); k.h(8, 2, 6); k.v(2, 7, 7); k.h(2, 8, 8); k.v(8, 9, 9); k.h(8, 0, 10);
      const back = k.v(0, 9, 1); f.oneway([[0, 10], ...back, [0, 0]]);
      k.add(5, 1); k.add(5, 5); k.add(5, 9);
    },
    bank: [4, 0], startCash: 1500, target: 5500, salary: [750, 370], rentK: 0.85, price: [80, 300],
    theme: { bg1: '#e4efd9', bg2: '#bcd5a6', road: '#f1f0e0', accent: '#5b7f3a' },
    areas: null,
  },
  {
    id: 'sazanami', name: 'さざなみ諸島', sub: '銀行の島と4つの離れ小島をワープで結ぶ', tags: ['島', 'ワープ'],
    build(k, f) {
      ring(k, 0, 0, 3, 3); ring(k, 11, 0, 14, 3); ring(k, 0, 11, 3, 14); ring(k, 11, 11, 14, 14); ring(k, 5, 5, 9, 9);
      for (const c of [[4, 1], [10, 2], [4, 12], [10, 13], [7, 4], [10, 7], [7, 10], [4, 7]]) k.add(...c);
      f.warp([4, 1], [7, 4]); f.warp([10, 2], [10, 7]); f.warp([10, 13], [7, 10]); f.warp([4, 12], [4, 7]);
    },
    bank: [5, 5], startCash: 1800, target: 6900, salary: [920, 460], rentK: 0.7, price: [60, 240],
    theme: { bg1: '#d3f1f4', bg2: '#8fd8e0', road: '#f2fbfb', accent: '#1d8aa1' },
    areas: null,
  },
  {
    id: 'kaido', name: '大街道の宿場町', sub: '外回りは時計回りの一方通行。中の十字路は自由', tags: ['一方通行', '十字'],
    build(k, f) { const r = ring(k, 0, 0, 12, 8); k.h(1, 11, 4); k.v(6, 1, 3); k.v(6, 5, 7); f.oneway(close(r)); },
    bank: [6, 4], startCash: 1600, target: 6800, salary: [700, 350], rentK: 0.85, price: [80, 320],
    theme: { bg1: '#f3e7cf', bg2: '#d9bf8c', road: '#f6efde', accent: '#8a5a2b' },
    areas: null,
  },
  {
    id: 'goban', name: '碁盤の目の古都', sub: '縦横4本ずつの通りが交わる、分かれ道だらけの町', tags: ['分岐だらけ'],
    build(k) { for (const y of [0, 3, 6, 9]) k.h(0, 9, y); for (const x of [0, 3, 6, 9]) k.v(x, 0, 9); },
    bank: [6, 3], startCash: 1800, target: 6400, salary: [770, 380], rentK: 0.85, price: [90, 340],
    theme: { bg1: '#efe4ef', bg2: '#cdb3cf', road: '#f7f0f6', accent: '#7b3f78' },
    areas: null,
  },
  {
    id: 'mitsuba', name: 'みつば高原牧場', sub: '銀行から三方向に輪が広がる三つ葉の形', tags: ['三つ葉'],
    build(k) { ring(k, 3, 0, 7, 5); k.h(0, 10, 5); k.v(0, 5, 10); k.v(10, 5, 10); k.v(5, 6, 10); k.h(0, 10, 10); },
    bank: [5, 5], startCash: 1500, target: 6000, salary: [630, 310], rentK: 0.85, price: [80, 280],
    theme: { bg1: '#e6f5da', bg2: '#b9e09c', road: '#f4f9ec', accent: '#4f9a2d' },
    areas: null,
  },
  {
    id: 'kazaguruma', name: 'かざぐるま公園', sub: '外回りと内回りが逆向きに回る一方通行', tags: ['一方通行', '回る'],
    build(k, f) {
      const o = ring(k, 0, 0, 10, 10), c = ring(k, 3, 3, 7, 7);
      k.v(5, 1, 2); k.v(5, 8, 9); k.h(1, 2, 5); k.h(8, 9, 5);
      f.oneway(close(o).reverse()); f.oneway(close(c));
    },
    bank: [5, 3], startCash: 1700, target: 6000, salary: [840, 420], rentK: 1, price: [90, 330],
    theme: { bg1: '#fff0dc', bg2: '#ffd09a', road: '#fff8ec', accent: '#e0722a' },
    areas: null,
  },
  {
    id: 'unga', name: '運河の水上マーケット', sub: '長い2本の大通りを3本の橋がつなぐはしご形', tags: ['はしご'],
    build(k) { ring(k, 0, 0, 12, 6); k.v(3, 1, 5); k.v(6, 1, 5); k.v(9, 1, 5); },
    bank: [6, 3], startCash: 1600, target: 6100, salary: [770, 390], rentK: 1, price: [90, 320],
    theme: { bg1: '#dcecf7', bg2: '#a9cdea', road: '#eef6fb', accent: '#2b6ea8' },
    areas: null,
  },
  {
    id: 'uzumaki', name: 'うずまき遊園地', sub: '一方通行のうずまきを進み、中心のワープで外へ', tags: ['うずまき', '一方通行', 'ワープ'],
    build(k, f) {
      const p = [...k.h(0, 8, 0), ...k.v(8, 1, 8), ...k.h(7, 0, 8), ...k.v(0, 7, 2), ...k.h(1, 6, 2), ...k.v(6, 3, 6), ...k.h(5, 2, 6), ...k.v(2, 5, 4), ...k.h(3, 4, 4)];
      for (const c of [[4, 1], [7, 4], [4, 7], [1, 4]]) k.add(...c);
      f.oneway(p); f.warp([0, 0], [4, 4]);
    },
    bank: [4, 0], startCash: 1600, target: 5500, salary: [500, 250], rentK: 1, price: [90, 310],
    theme: { bg1: '#fde3f0', bg2: '#f6b2d3', road: '#fff2f8', accent: '#d2417f' },
    areas: null,
  },
  {
    id: 'yotsuto', name: '四つ塔の城塞都市', sub: '城壁の四隅に小さな塔の輪。中央の大通りに銀行', tags: ['四隅の輪'],
    build(k) { ring(k, 2, 2, 10, 10); ring(k, 0, 0, 2, 2); ring(k, 10, 0, 12, 2); ring(k, 0, 10, 2, 12); ring(k, 10, 10, 12, 12); k.h(3, 9, 6); },
    bank: [6, 6], startCash: 1800, target: 5800, salary: [760, 380], rentK: 1, price: [100, 360],
    theme: { bg1: '#e9e6e1', bg2: '#c4bdb2', road: '#f4f2ee', accent: '#5d5a7a' },
    areas: null,
  },
  {
    id: 'futago', name: 'ふたご町のつり橋', sub: '2つの町を行き・帰りの一方通行の橋が結ぶ', tags: ['2つの町', '一方通行'],
    build(k, f) {
      ring(k, 0, 0, 5, 5); k.v(2, 1, 4); ring(k, 9, 0, 14, 5); k.v(12, 1, 4);
      k.h(6, 8, 1); k.h(6, 8, 4);
      f.oneway([[5, 1], [6, 1], [7, 1], [8, 1], [9, 1]]); f.oneway([[9, 4], [8, 4], [7, 4], [6, 4], [5, 4]]);
    },
    bank: [2, 0], startCash: 1500, target: 5500, salary: [990, 480], rentK: 0.75, price: [80, 300],
    theme: { bg1: '#e3eefc', bg2: '#b7cdf1', road: '#f1f6fd', accent: '#3d63b8' },
    areas: null,
  },
  {
    id: 'oasis', name: '十字路のオアシス', sub: '銀行の輪から4本の道が伸び、先に小さな輪', tags: ['十字', '小さな輪'],
    build(k) {
      ring(k, 5, 5, 9, 9);
      k.v(7, 3, 4); ring(k, 6, 0, 8, 2); k.v(7, 10, 11); ring(k, 6, 12, 8, 14);
      k.h(3, 4, 7); ring(k, 0, 6, 2, 8); k.h(10, 11, 7); ring(k, 12, 6, 14, 8);
    },
    bank: [7, 5], startCash: 1600, target: 5200, salary: [770, 390], rentK: 0.7, price: [60, 240],
    theme: { bg1: '#fbefd2', bg2: '#f1d08a', road: '#fdf6e4', accent: '#c4842a' },
    areas: null,
  },
  {
    id: 'gizagiza', name: 'ギザギザ海岸の漁師町', sub: '階段のようなギザギザの道でぐるりと一周', tags: ['ギザギザ'],
    build(k) {
      k.stairs(0, 5, 5, 0); k.h(5, 7, 0); k.stairs(7, 0, 12, 5, true); k.v(12, 5, 7);
      k.stairs(12, 7, 7, 12); k.h(7, 5, 12); k.stairs(5, 12, 0, 7, true); k.v(0, 7, 5);
      k.h(1, 11, 6);
    },
    bank: [6, 6], startCash: 1600, target: 5800, salary: [630, 320], rentK: 1, price: [90, 320],
    theme: { bg1: '#d8eef6', bg2: '#9fcfe3', road: '#eef7fb', accent: '#23759a' },
    areas: null,
  },
  {
    id: 'sankaku', name: '三角州の港町', sub: '両はしの三角の町を、銀行のある一本の大通りがつなぐ', tags: ['三角', 'ほぼ一本道'],
    build(k) {
      k.v(0, 0, 8); k.h(0, 2, 0); k.stairs(2, 0, 5, 3, true); k.h(0, 2, 8); k.stairs(2, 8, 5, 5, true); k.h(1, 4, 4);
      k.h(5, 11, 4);
      k.v(16, 0, 8); k.h(16, 14, 0); k.stairs(14, 0, 11, 3, true); k.h(16, 14, 8); k.stairs(14, 8, 11, 5, true); k.h(12, 15, 4);
    },
    bank: [8, 4], startCash: 1500, target: 6300, salary: [990, 480], rentK: 1, price: [80, 300],
    theme: { bg1: '#e0f3ec', bg2: '#a9dcc8', road: '#f0f9f5', accent: '#2a8a69' },
    areas: null,
  },
  {
    id: 'mitsuwa', name: 'うずしお三重の輪', sub: '外は時計回り、中は反時計回り。中心に銀行', tags: ['一方通行', '同心円'],
    build(k, f) {
      const o = ring(k, 0, 0, 8, 8), m = ring(k, 2, 2, 6, 6);
      k.add(4, 1); k.add(4, 7); k.add(3, 4); k.add(4, 4); k.add(5, 4);
      f.oneway(close(o)); f.oneway(close(m).reverse());
    },
    bank: [4, 4], startCash: 1500, target: 5300, salary: [630, 310], rentK: 1, price: [80, 300],
    theme: { bg1: '#dff0fa', bg2: '#a7d3ef', road: '#eff8fd', accent: '#2e6fa8' },
    areas: null,
  },
];
