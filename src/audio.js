// WebAudio で合成する効果音とBGM（音声ファイル不要）
let ctx = null, master = null, bgmGain = null, bgmTimer = null;
const S = { on: true, vol: 0.6, bgm: true };
try { Object.assign(S, JSON.parse(localStorage.getItem('okuman.audio') || '{}')); } catch {}
const save = () => { try { localStorage.setItem('okuman.audio', JSON.stringify(S)); } catch {} };

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = S.vol; master.connect(ctx.destination);
    bgmGain = ctx.createGain(); bgmGain.gain.value = 0.22; bgmGain.connect(master);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, t0, dur, type = 'sine', vol = 0.3, dest) {
  const c = ac(), o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(dest || master); o.start(t0); o.stop(t0 + dur + 0.05);
  return o;
}
function noise(t0, dur, vol = 0.2, hp = 1000) {
  const c = ac(), n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource(); s.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
  const g = c.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start(t0);
}
const N = n => 440 * Math.pow(2, (n - 69) / 12);

export const sfx = {
  click() { if (!S.on) return; const t = ac().currentTime; tone(880, t, 0.06, 'triangle', 0.15); },
  dice() { if (!S.on) return; const t = ac().currentTime; for (let i = 0; i < 7; i++) noise(t + i * 0.06, 0.05, 0.25, 2500 + i * 200); },
  diceStop() { if (!S.on) return; const t = ac().currentTime; tone(520, t, 0.12, 'square', 0.12); tone(780, t + 0.06, 0.15, 'square', 0.1); },
  step() { if (!S.on) return; const t = ac().currentTime; tone(660, t, 0.05, 'triangle', 0.12); },
  coin() { if (!S.on) return; const t = ac().currentTime; tone(N(88), t, 0.08, 'square', 0.12); tone(N(93), t + 0.07, 0.25, 'square', 0.12); },
  pay() { if (!S.on) return; const t = ac().currentTime; tone(N(64), t, 0.12, 'triangle', 0.25); tone(N(57), t + 0.1, 0.25, 'triangle', 0.25); },
  buy() { if (!S.on) return; const t = ac().currentTime; [72, 76, 79, 84].forEach((n, i) => tone(N(n), t + i * 0.07, 0.2, 'square', 0.1)); },
  levelup() { if (!S.on) return; const t = ac().currentTime; [72, 76, 79, 84, 79, 84, 88].forEach((n, i) => tone(N(n), t + i * 0.09, 0.3, 'square', 0.11)); },
  mark() { if (!S.on) return; const t = ac().currentTime; tone(N(84), t, 0.15, 'sine', 0.25); tone(N(91), t + 0.08, 0.3, 'sine', 0.2); },
  event() { if (!S.on) return; const t = ac().currentTime; [67, 71, 74, 79].forEach((n, i) => tone(N(n), t + i * 0.05, 0.18, 'sine', 0.18)); },
  bad() { if (!S.on) return; const t = ac().currentTime; [67, 63, 60].forEach((n, i) => tone(N(n), t + i * 0.12, 0.25, 'sawtooth', 0.08)); },
  stockUp() { if (!S.on) return; const t = ac().currentTime; tone(N(72), t, 0.1, 'sine', 0.2); tone(N(79), t + 0.08, 0.2, 'sine', 0.2); },
  stockDown() { if (!S.on) return; const t = ac().currentTime; tone(N(72), t, 0.1, 'sine', 0.2); tone(N(65), t + 0.08, 0.2, 'sine', 0.2); },
  turn() { if (!S.on) return; const t = ac().currentTime; tone(N(79), t, 0.12, 'sine', 0.2); tone(N(84), t + 0.1, 0.2, 'sine', 0.2); },
  win() { if (!S.on) return; const t = ac().currentTime; [60, 64, 67, 72, 67, 72, 76, 79, 84].forEach((n, i) => tone(N(n), t + i * 0.12, 0.4, 'square', 0.1)); },
  auction() { if (!S.on) return; const t = ac().currentTime; tone(N(76), t, 0.08, 'square', 0.15); tone(N(76), t + 0.15, 0.08, 'square', 0.15); tone(N(83), t + 0.3, 0.3, 'square', 0.15); },
};

// ---- BGM: マップごとの8小節の曲（ベース・和音アルペジオ・メロディ・軽いリズム） ----
const _ = null;
const CH = { // 和音（ルートからの半音）
  M: [0, 4, 7], m: [0, 3, 7], M7: [0, 4, 7, 10],
};
const SONGS = {
  hidamari: { bpm: 112, drums: true, lead: 'square',
    chords: [[48, 'M'], [45, 'm'], [41, 'M'], [43, 'M'], [48, 'M'], [40, 'm'], [41, 'M'], [43, 'M7']],
    mel: [[72, _, 76, _, 79, 77, 76, 74], [72, _, 69, _, 72, 74, 76, _], [77, _, 76, 74, 72, _, 69, _], [71, 72, 74, _, 79, _, _, _],
          [76, _, 79, _, 84, 83, 81, 79], [76, _, 71, _, 76, 77, 79, _], [81, _, 79, 77, 76, _, 74, 72], [74, _, 71, _, 72, _, _, _]] },
  bayside: { bpm: 124, drums: true, lead: 'triangle', swing: 0.12,
    chords: [[41, 'M'], [38, 'm'], [46, 'M'], [48, 'M'], [41, 'M'], [45, 'm'], [46, 'M'], [48, 'M7']],
    mel: [[77, _, 81, _, 84, _, 81, 79], [77, _, 74, _, 77, _, 79, 81], [82, _, 81, 79, 77, _, 74, _], [76, 77, 79, _, 72, _, _, _],
          [77, _, 81, _, 84, 86, 84, 81], [81, _, 76, _, 81, _, 79, 77], [74, _, 77, _, 82, 81, 79, 77], [79, _, 76, _, 77, _, _, _]] },
  onsen: { bpm: 92, drums: false, lead: 'triangle', pluck: true,
    chords: [[38, 'm'], [46, 'M'], [48, 'M'], [45, 'm'], [38, 'm'], [43, 'm'], [45, 'M'], [38, 'm']],
    mel: [[74, _, 77, _, 79, _, 81, _], [81, _, 79, 77, 74, _, _, _], [72, _, 74, _, 77, _, 79, _], [76, _, 74, 72, 69, _, _, _],
          [74, 77, 79, 81, 84, _, 81, _], [79, _, 77, _, 74, _, 72, _], [72, 74, 77, _, 76, _, 73, _], [74, _, _, _, _, _, _, _]] },
};
function kick(t) { const c = ac(), o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.connect(g); g.connect(bgmGain); o.start(t); o.stop(t + 0.2); }
function hiss(t, dur, vol, hp) {
  const c = ac(), n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = c.createBufferSource(); src.buffer = b; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
  const g = c.createGain(); g.gain.value = vol; src.connect(f); f.connect(g); g.connect(bgmGain); src.start(t);
}
let song = 'hidamari';
function bgmBar(i, t0) {
  const S0 = SONGS[song] || SONGS.hidamari, bar = i % 8;
  const e = 60 / S0.bpm / 2;               // 8分音符の長さ
  const [root, q] = S0.chords[bar], tones = CH[q];
  const at = k => t0 + k * e + (S0.swing && k % 2 ? S0.swing * e : 0);
  // ベース（ルートと5度）
  for (let k = 0; k < 8; k += 2) tone(N(root - 12 + (k === 4 ? 7 : 0)), at(k), e * 1.8, 'triangle', 0.28, bgmGain);
  // 和音のアルペジオ
  for (let k = 0; k < 8; k++) tone(N(root + 12 + tones[k % tones.length] + (k >= 4 ? 12 : 0)), at(k), e * (S0.pluck ? 2.5 : 1.2), 'sine', S0.pluck ? 0.07 : 0.06, bgmGain);
  // メロディ（伸ばす音は次の音まで）
  const mel = S0.mel[bar];
  for (let k = 0; k < 8; k++) {
    if (mel[k] == null) continue;
    let len = 1; while (k + len < 8 && mel[k + len] == null) len++;
    tone(N(mel[k]), at(k), e * len * (S0.pluck ? 1.4 : 0.95), S0.lead, S0.lead === 'square' ? 0.045 : 0.11, bgmGain);
    if (S0.pluck) tone(N(mel[k] + 12), at(k), e * 0.6, 'sine', 0.03, bgmGain);
  }
  // リズム
  if (S0.drums) {
    for (let k = 0; k < 8; k++) {
      if (k === 0 || k === 4 || (k === 5 && bar % 2)) kick(at(k));
      if (k === 2 || k === 6) hiss(at(k), 0.12, 0.12, 1800);
      hiss(at(k), 0.03, 0.04, 7000);
    }
  } else if (bar % 2 === 0) hiss(at(0), 0.4, 0.03, 4000); // 温泉: 風の音だけ
  return e * 8;
}
export function bgmStart(name) {
  if (name && name !== song) { song = name; bgmStop(); }
  if (!S.on || !S.bgm || bgmTimer) return;
  const c = ac(); let i = 0, t = c.currentTime + 0.1;
  const tick = () => { while (t < c.currentTime + 1.5) t += bgmBar(i++, t); };
  tick(); bgmTimer = setInterval(tick, 400);
}
export function bgmStop() { clearInterval(bgmTimer); bgmTimer = null; }
export const audio = {
  get on() { return S.on; }, get bgm() { return S.bgm; }, get vol() { return S.vol; },
  toggle() { S.on = !S.on; save(); if (!S.on) bgmStop(); else bgmStart(); return S.on; },
  setBgm(v) { S.bgm = v; save(); if (v) bgmStart(); else bgmStop(); },
  setVol(v) { S.vol = v; save(); if (master) master.gain.value = v; },
  unlock() { ac(); },
  // テスト用: BGMの出力レベルを測る
  level() { if (!ctx) return -1; if (!this._an) { this._an = ctx.createAnalyser(); bgmGain.connect(this._an); } const d = new Float32Array(this._an.fftSize); this._an.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length); },
};
