// WebAudio で合成する効果音とBGM（音声ファイル不要）
let ctx = null, master = null, bgmGain = null, bgmTimer = null;
const S = { on: true, vol: 0.6, bgm: true };
try { Object.assign(S, JSON.parse(localStorage.getItem('okuman.audio') || '{}')); } catch {}
const save = () => { try { localStorage.setItem('okuman.audio', JSON.stringify(S)); } catch {} };

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = S.vol; master.connect(ctx.destination);
    bgmGain = ctx.createGain(); bgmGain.gain.value = 0.18; bgmGain.connect(master);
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

// やさしいBGM（4小節ループ）
const BGM = [
  [60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67],
];
const MEL = [76, 74, 72, 74, 76, 76, 76, null, 74, 74, 74, null, 76, 79, 79, null];
function bgmBar(i, t0) {
  const ch = BGM[i % 4], beat = 0.5;
  for (let k = 0; k < 4; k++) tone(N(ch[0] - 12), t0 + k * beat, 0.45, 'triangle', 0.25, bgmGain);
  for (let k = 0; k < 8; k++) tone(N(ch[(k % 3) + 1]), t0 + k * beat / 2, 0.22, 'sine', 0.12, bgmGain);
  for (let k = 0; k < 4; k++) { const n = MEL[(i % 4) * 4 + k]; if (n) tone(N(n), t0 + k * beat, 0.4, 'square', 0.05, bgmGain); }
}
export function bgmStart() {
  if (!S.on || !S.bgm || bgmTimer) return;
  const c = ac(); let i = 0, t = c.currentTime + 0.1;
  const tick = () => { while (t < c.currentTime + 1.2) { bgmBar(i++, t); t += 2; } };
  tick(); bgmTimer = setInterval(tick, 400);
}
export function bgmStop() { clearInterval(bgmTimer); bgmTimer = null; }
export const audio = {
  get on() { return S.on; }, get bgm() { return S.bgm; }, get vol() { return S.vol; },
  toggle() { S.on = !S.on; save(); if (!S.on) bgmStop(); else bgmStart(); return S.on; },
  setBgm(v) { S.bgm = v; save(); if (v) bgmStart(); else bgmStop(); },
  setVol(v) { S.vol = v; save(); if (master) master.gain.value = v; },
  unlock() { ac(); },
};
