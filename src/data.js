// まちかど億万長者 — ルール定数・マップ・建物・カード
// お金の単位は「万円」の整数で持つ（表示時に 億/万 に整形）。

// 通信の互換性チェック用（ルールやデータを変えたら上げる）
export const VERSION = '2026.11.30d';

export const RULES = {
  diceMax: 6,
  maxCards: 3,
  stockPriceK: 0.04296,      // 株価 = エリア内の店価格合計 × 0.04296 × 変動率（いたストSP準拠）
  stockBigTrade: 10,         // 10株以上の売買で変動率 ±7%
  stockRateStep: 1.07,
  stockMaxBuy: 99,           // 1回の購入は1エリア・99株まで
  dividendPerShare: 0.04,    // 配当 1株4%・最大5株分(20%)、株主間で持ち株比率で分配
  dividendMaxShares: 5,
  liquidSellRate: 0.9,       // 現金マイナス時の株売却 / 購入可能額の評価 = 相場の90%
  fiveX: 5, fiveXToOwner: 3, // 5倍買い: 持ち主へ3倍、2倍は銀行へ
  forcedCut: 0.10,           // 強制競売: 落札額の10%を銀行が回収
  forcedNoBid: 0.75,         // 強制競売で入札なし → 銀行が店価格の75%で買取
  investMaxOnce: 999,
  salaryShopRate: 0.10,      // サラリー = 基本給 + 昇給額×レベル + 店価格合計の10%
  lotCost: 200,
  bidSeconds: 20,
  loanAmt: 500,              // 緊急融資カード
  shopEvery: 5,              // カードショップの品ぞろえは5ラウンドごとに入れ替え
  shopSize: 4,               // 並ぶのは4種類（うち1つがセール）
  shopSale: 0.3,             // セールは3割引
  boostInv: 1.5,             // 増資ブースト: 払った額の1.5倍だけ店価格が上がる
  allLotsConv: 2.5,          // 全部空き地モード: コンビニの建設費 = 元の店価格 × 2.5
};

// エリアの店数ごとの 買い物料倍率 / 増資限度倍率 (所有数 1..n)
// 2〜6軒（2軒は独自）
export const RENT_MULT = {
  2: [1, 2.5],
  3: [1, 2, 3.75],
  4: [1, 1.25, 2.5, 5],
  5: [1, 1.25, 2, 3.25, 6],
  6: [1, 1.25, 2, 2.75, 4.25, 6.75],
};
export const CAP_MULT = {
  2: [0.5, 2.5],
  3: [0.5, 2, 5],
  4: [0.5, 1, 3, 9],
  5: [0.5, 1, 3, 9, 11],
  6: [0.5, 1, 3, 9, 11, 13],
};

// 基本の買い物料率（店価格が高いほど率が上がる）
export function rentRate(value) {
  return Math.min(0.6, 0.25 + value / 1500);
}

// ---- 空き地に建てられる建物（いたストの空き地施設を参考にした独自版） ----
export const BUILDINGS = {
  conv:   { name: 'コンビニ',     cost: 1000, shop: true, own: '普通の店として増資できる', other: '店価格に応じた買い物料' },
  gate:   { name: '料金ゲート',   cost: 200, own: '好きな自分の店に増資', other: '通行料（通るたび+10万円）' },
  live:   { name: 'ライブハウス', cost: 200, own: '100万円でランクアップ', other: '入場料 100〜2000万円' },
  heli:   { name: 'ヘリポート',   cost: 200, own: '好きなマスへ移動', other: '持ち主のサラリーの10%' },
  shrine: { name: '開運神社',     cost: 200, own: '総資産の5%をもらう', other: '総資産の10%をお賽銭' },
  izaka:  { name: '居酒屋',       cost: 200, own: '全員をここに呼び出す', other: '持ち主のレベル×50万円' },
  realty: { name: '不動産屋',     cost: 200, own: '空き物件を買える', other: '自分の店が1ターン休業' },
};
export const LIVE_FEES = [100, 500, 1000, 2000];

// ---- チェックポイント（4種のスタンプ） ----
export const MARKS = [
  { id: 'sun',    name: '太陽', color: '#ff9f1c' },
  { id: 'moon',   name: '月',   color: '#6c8cff' },
  { id: 'star',   name: '星',   color: '#ffd23f' },
  { id: 'flower', name: '花',   color: '#ff6fae' },
];

// ---- カード ----
// shop:true はカードショップの定番。rare:価格 はたまにショップに並ぶ珍品。harass:true は他人への妨害（イベント限定・少数）
export const CARDS = {
  double: { name: 'ダブルダイス', price: 250, shop: true,  desc: 'サイコロを2個振って進む（2〜12）' },
  slow:   { name: 'ちどりあしダイス', price: 120, shop: true, desc: '1〜3の目しか出ないサイコロ' },
  high:   { name: 'ぐんぐんダイス', price: 160, shop: true,  desc: '4〜6の目しか出ないサイコロ' },
  wild:   { name: 'ワイルドスタンプ', price: 400, shop: true, desc: '足りないスタンプを1つ好きに押す' },
  coupon: { name: 'お買い物クーポン', price: 180, shop: true, desc: '次の自分の番まで、払う買い物料が半額' },
  bankx:  { name: '銀行直行便', price: 600, shop: true,    desc: '銀行へワープ（到着扱い）' },
  free:   { name: 'フリーパス', price: 300, shop: true,    desc: 'このターン、他人の物件で何も払わない' },
  plus3:  { name: 'ダッシュシューズ', price: 150, shop: true, desc: 'このターンのサイコロの目に+3' },
  uturn:  { name: 'Uターン標識', price: 100, shop: true,   desc: 'このターンは来た道も戻れる' },
  boostinv: { name: '増資ブースト', price: 300, shop: true, desc: 'このターンの増資は、払った額の1.5倍店価格が上がる' },
  triple: { name: 'トリプルダイス', price: 0, shop: false, rare: 400, desc: 'サイコロを3個振って進む（3〜18）' },
  // イベント限定（手番以外にも使う・自動で働く）。react: pay=払う側 own=受け取る側 buy=5倍買いのとき auto=自動
  auction2: { name: '倍額オークション券', price: 0, shop: false, desc: '自分の物件を、店価格の2倍から競売に出す（手番の最初に使う）' },
  fivex3:  { name: '3倍買い券', price: 0, shop: false, react: 'buy', desc: '他人の店に止まったとき、5倍買いを3倍の値段で買える' },
  halfpay: { name: '値切りチケット', price: 0, shop: false, react: 'pay', desc: '他人の物件で払うとき、その支払いを半額にする' },
  shield:  { name: '厄よけのお守り', price: 0, shop: false, react: 'pay', desc: '他人の物件で払うとき、その支払いを0にする' },
  rentup:  { name: '大繁盛ののれん', price: 0, shop: false, react: 'own', desc: '自分の物件で誰かが払うとき、その支払いを2倍にする' },
  counter: { name: 'はね返しミラー', price: 0, shop: false, react: 'auto', desc: '休業令・のろのろ呪文をかけられたら、自動でかけた人にはね返す' },
  loan:    { name: '緊急融資カード', price: 0, shop: false, react: 'auto', desc: '現金がマイナスになったら、自動で銀行から500万円' },
  pick:   { name: 'えらべるダイス', price: 0, shop: false, rare: 300, desc: '1〜6の好きな目で進む' },
  boom:   { name: '好景気チケット', price: 0, shop: false, rare: 350, desc: '好きなエリアの株価を10%上げる' },
  bonus:  { name: '売上倍増デー', price: 0, shop: false, rare: 300, desc: '次の自分の番まで、自分の店の買い物料が1.5倍' },
  // 妨害（イベント限定）
  close:  { name: '臨時休業令', price: 0, shop: false, harass: true, desc: '相手1人の店を、その人の次の番の終わりまで休業させる' },
  crash:  { name: '株価暴落うわさ', price: 0, shop: false, harass: true, desc: '好きなエリアの株価を10%下げる' },
  snail:  { name: 'のろのろ呪文', price: 0, shop: false, harass: true, desc: '自分か相手1人の次のサイコロを1〜2にする' },
};

// ---- マップ ----
// 1文字1マス。小文字 = そのエリアの店、大文字 = そのエリアの空き地、
// '#' 銀行, '1'-'4' チェックポイント(太陽/月/星/花), '?' イベント（チェックポイントもイベントを兼ねる）, '$' カードショップ,
// '%' 株屋, '!' ラッキー, '.' なし
const M1 = [
  'aaaa1bbbb',
  'h...?...c',
  'h...%...C',
  'H...i...c',
  '4$ii#jj?2',
  'g...J...d',
  'G...$...d',
  'g...?...D',
  'ffff3eEee',
];

const M2 = [
  'aaaAa1bbbbb',
  'h....$....c',
  'h....i....C',
  'H..ii#jj..c',
  '4kki...jll2',
  'g..Ii?jj..d',
  'g....%....D',
  'g....?....d',
  'fffFf3eeEee',
];

const M3 = [
  'aaaa1bbBb',
  'h...?...c',
  'h...$...C',
  'H...k...c',
  'h...k...c',
  '%iii#jjJ?',
  'f.......e',
  '4.......2',
  'f.......e',
  'F.......e',
  'ggGg3dddd',
];

import { EXTRA_MAPS } from './maps_extra.js';

export const MAPS = [
  {
    id: 'hidamari',
    name: 'ひだまり商店街',
    sub: '田の字に通りが交わる、こぢんまりした商店街',
    grid: M1,
    startCash: 1500,
    target: 7000,
    salaryBase: 400,
    salaryLevel: 200,
    theme: { bg1: '#ffe9c7', bg2: '#ffd3a0', road: '#f6e6cf', accent: '#ff8a3d' },
    areas: {
      a: { name: 'パン工房通り', color: '#f4a259', shops: [['小麦堂', 80], ['クロワッサン亭', 100], ['ベーグル舎', 90], ['こむぎ食堂', 110]] },
      b: { name: 'お花畑横丁', color: '#f28ab2', shops: [['花の店ミモザ', 90], ['ブーケ工房', 120], ['種屋さん', 100], ['鉢植え屋', 110]] },
      c: { name: '本の小径', color: '#8e7dbe', shops: [['ふるほん堂', 120], ['絵本の森', 150]] },
      d: { name: '学び舎通り', color: '#5fa8d3', shops: [['えんぴつ文具', 140], ['図書室', 180]] },
      e: { name: 'おもちゃ大路', color: '#e85d75', shops: [['ブリキ玩具', 170], ['けん玉道場', 190], ['からくり屋', 210]] },
      f: { name: 'からふる八百屋町', color: '#7bc96f', shops: [['八百屋まるいち', 150], ['ジュース屋台', 170], ['くだもの天国', 190], ['朝どれ市場', 210]] },
      g: { name: 'ほっこり喫茶街', color: '#c08552', shops: [['純喫茶こはく', 230], ['パフェ研究所', 270]] },
      h: { name: 'きらめき雑貨坂', color: '#3bb3a8', shops: [['ガラス細工', 250], ['宝石箱', 310]] },
      i: { name: '銀行前ひろば', color: '#f2c14e', shops: [['クレープ屋台', 240], ['ひろば食堂', 270], ['花時計ギフト', 260]] },
      j: { name: '時計台通り', color: '#a05195', shops: [['時計台カフェ', 280], ['からくり時計店', 320]] },
    },
  },
  {
    id: 'bayside',
    name: 'みなと町ベイサイド',
    sub: '港をぐるりと囲む大通りと、中央マーケットを結ぶ4本の連絡橋',
    grid: M2,
    startCash: 2000,
    target: 7000,
    salaryBase: 600,
    salaryLevel: 300,
    theme: { bg1: '#cdeffd', bg2: '#8fd3f4', road: '#e9f4f8', accent: '#1e88c8' },
    areas: {
      a: { name: '朝市の魚河岸', color: '#4ea8de', shops: [['まぐろ屋', 90], ['かに専門店', 110], ['えび天堂', 100], ['うに丼屋', 120]] },
      b: { name: '灯台下通り', color: '#f7b267', shops: [['灯台みやげ', 120], ['貝がら細工', 100], ['潮風ベーカリー', 140], ['船乗り食堂', 130], ['マリン雑貨', 110]] },
      c: { name: '赤レンガ倉庫', color: '#c44536', shops: [['レンガ工房', 160], ['倉庫ビストロ', 200]] },
      d: { name: '浜辺のカフェ通り', color: '#ff8fa3', shops: [['サンセット珈琲', 170], ['ジェラート', 150]] },
      e: { name: '造船所ストリート', color: '#6d6875', shops: [['船大工', 230], ['ペンキ屋', 190], ['いかり鉄工', 210], ['ロープ商会', 180]] },
      f: { name: '観覧車ヒル', color: '#9b5de5', shops: [['観覧車チケット', 200], ['メリーゴーランド', 240], ['射的屋', 220], ['わたあめ屋', 190]] },
      g: { name: 'ホテル街', color: '#00a6a6', shops: [['ホテル潮騒', 260], ['スパ・オーシャン', 290], ['レストラン港', 280]] },
      h: { name: '灯台の丘', color: '#2a9d8f', shops: [['ガラスの灯台', 230], ['夜景テラス', 270]] },
      k: { name: '西の桟橋', color: '#f4845f', shops: [['たこ焼き桟橋', 250], ['釣り具屋', 230]] },
      l: { name: 'ヨットハーバー', color: '#277da1', shops: [['ヨットクラブ', 270], ['マリーナ食堂', 250]] },
      i: { name: '中央マーケット', color: '#e9c46a', shops: [['市場の入口', 310], ['青果ホール', 300], ['中央食堂', 340], ['スパイス商会', 360], ['輸入雑貨', 320]] },
      j: { name: '豪華客船ターミナル', color: '#ef476f', shops: [['免税店', 360], ['クルーズ予約所', 400], ['船上シアター', 420], ['キャプテンズ', 380], ['ゲームセンター港', 340]] },
    },
  },
  {
    id: 'onsen',
    name: 'ゆけむり温泉郷',
    sub: '上は細かな路地、下は雪原をぐるりと回る大通りの温泉町',
    grid: M3,
    startCash: 1800,
    target: 6500,
    salaryBase: 600,
    salaryLevel: 300,
    theme: { bg1: '#e8f1fb', bg2: '#c4d8ee', road: '#f4f8fc', accent: '#d9534f' },
    areas: {
      a: { name: '湯けむり通り', color: '#f08a5d', shops: [['足湯茶屋', 90], ['温泉まんじゅう', 100], ['湯の花屋', 110], ['湯もみ処', 120]] },
      b: { name: '雪見横丁', color: '#7fb7e6', shops: [['甘酒処', 100], ['雪だるま工房', 120], ['手袋屋', 110]] },
      h: { name: '老舗旅館街', color: '#b5838d', shops: [['旅館ゆきみ', 220], ['旅館つばき', 250], ['離れの宿', 280]] },
      c: { name: '民芸みやげ通り', color: '#e5a823', shops: [['こけし屋', 140], ['漬物処', 150], ['木彫り民芸', 170]] },
      i: { name: '朝市広場', color: '#6a994e', shops: [['山菜市', 160], ['川魚焼き', 180], ['地酒蔵', 210]] },
      k: { name: '温泉たまご坂', color: '#ffb703', shops: [['温泉たまご', 260], ['湯けむり茶房', 290]] },
      j: { name: '湯畑の中心', color: '#e63946', shops: [['大浴場', 300], ['露天風呂', 340]] },
      f: { name: 'スキー場前', color: '#4361ee', shops: [['レンタルスキー', 190], ['ゲレンデ食堂', 230]] },
      e: { name: '湯の町遊技場', color: '#f72585', shops: [['射的場', 150], ['卓球場', 130], ['輪投げ屋', 140]] },
      g: { name: '竹林の小径', color: '#2a9d8f', shops: [['竹細工', 170], ['茶室', 200], ['竹の子料理', 190]] },
      d: { name: '雪山ロープウェイ', color: '#5e548e', shops: [['ロープウェイ駅', 260], ['山頂カフェ', 300], ['展望台', 280], ['星空ロッジ', 320]] },
    },
  },
];
// 追加マップ（形のバリエーション。tools/mapgen.mjs で生成）
MAPS.push(...EXTRA_MAPS);


export const SPECIAL_NAMES = {
  bank: '銀行', check: 'チェックポイント', event: 'イベント', cardshop: 'カードショップ',
  stockshop: '株屋', lucky: 'ラッキー', warp: 'ワープ',
};
