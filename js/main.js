// 画面の操作と描画。音は apu-worklet.js（APUエミュレータ）が作る。
import { DUTIES, TRI_COL, NOISE_COL, harmonics, sample, midi, freq, timerFor, freqOfTimer } from './theory.js';
import { SONG } from './song.js';
import { createHero } from './art.js';

const $ = id => document.getElementById(id);
const NS_COLORS = { pulse: null, tri: TRI_COL, noise: NOISE_COL };
const NOTES = ['C4', 'E4', 'G4', 'C5'].map(n => [n, midi(n)]);
const NH = 16;

// ---------- 状態（ブラウザに保存して次回も復元） ----------
const DEF = { ch: 'pulse', duty: 2, note: 0, l: 1, c: 1, vol: 12, np: 8, nm: 0 };
let st = { ...DEF };
try { st = { ...DEF, ...JSON.parse(localStorage.getItem('apu-lab') || '{}') }; } catch (e) {}
const save = () => { try { localStorage.setItem('apu-lab', JSON.stringify(st)); } catch (e) {} };

// ---------- 音声エンジン ----------
let ac = null, node = null, analyser = null, msg = null;
let labOn = false, songOn = false;
const mute = [false, false, false, false];
const dutyOv = [null, null];
let timeBuf = null, freqBuf = null;

async function ensureAudio() {
  if (ac) { await ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)();
  await ac.audioWorklet.addModule('js/apu-worklet.js');
  node = new AudioWorkletNode(ac, 'apu-processor', { outputChannelCount: [1] });
  analyser = ac.createAnalyser();
  analyser.fftSize = 16384;
  analyser.smoothingTimeConstant = 0.55;
  const gain = ac.createGain();
  gain.gain.value = 0.9;
  node.connect(gain).connect(analyser).connect(ac.destination);
  node.port.onmessage = e => { msg = e.data; };
  node.port.postMessage({ song: SONG });
  timeBuf = new Float32Array(analyser.fftSize);
  freqBuf = new Float32Array(analyser.frequencyBinCount);
  await ac.resume();
}
const send = m => node && node.port.postMessage(m);

// ---------- ラボ: レジスタの値を組み立てる ----------
const ctrlByte = () => {
  if (st.ch === 'tri') return 0xff;
  const d = st.ch === 'pulse' ? st.duty << 6 : 0;
  return d | (st.l << 5) | (st.c << 4) | st.vol;
};
const labTimer = () => timerFor(freq(NOTES[st.note][1]), st.ch);

function labWrites(retrigger) {
  const t = labTimer(), w = [];
  if (st.ch === 'pulse') {
    w.push([0x4015, 0x01], [0x4000, ctrlByte()]);
    // 長さカウンタは index 1（254 = 約2.1秒）。L=1 なら止まらない
    if (retrigger) w.push([0x4002, t & 0xff], [0x4003, 0x08 | (t >> 8)]);
  } else if (st.ch === 'tri') {
    w.push([0x4015, 0x04], [0x4008, 0xff], [0x400a, t & 0xff], [0x400b, 0x08 | (t >> 8)]);
  } else {
    w.push([0x4015, 0x08], [0x400c, ctrlByte()], [0x400e, (st.nm << 7) | st.np]);
    if (retrigger) w.push([0x400f, 0x08]);
  }
  send({ writes: w });
}

async function startLab() {
  try { await ensureAudio(); } catch (e) { $('play').textContent = 'この環境では音を出せません'; return; }
  if (songOn) stopSong();
  send({ reset: true });
  labOn = true;
  labWrites(true);
  syncPlay();
}
function stopLab() {
  send({ writes: [[0x4015, 0]] });
  labOn = false;
  syncPlay();
}

// ---------- 演奏 ----------
async function startSong() {
  try { await ensureAudio(); } catch (e) { $('songPlay').textContent = 'この環境では音を出せません'; return; }
  if (labOn) stopLab();
  send({ mute, dutyOverride: dutyOv, play: true });
  songOn = true;
  syncPlay();
}
function stopSong() {
  send({ play: false });
  songOn = false;
  syncPlay();
}
function syncPlay() {
  $('play').setAttribute('aria-pressed', labOn);
  $('play').textContent = labOn ? '■ 止める' : '▶ 鳴らす';
  $('songPlay').setAttribute('aria-pressed', songOn);
  $('songPlay').textContent = songOn ? '■ 止める' : '▶ 演奏する';
}

// ---------- ラボの UI ----------
$('dutySeg').innerHTML = DUTIES.map((x, i) =>
  `<button class="duty" id="duty-${i}" data-i="${i}"><span>${x.bits}</span><small>${x.pct}</small></button>`).join('');
$('noteSeg').innerHTML = NOTES.map((x, i) => `<button id="note-${i}" data-i="${i}">${x[0]}</button>`).join('');

function drawReg() {
  const ch = st.ch, b = ctrlByte().toString(2).padStart(8, '0');
  const kinds = ch === 'pulse' ? ['D', 'D', 'L', 'C', 'V', 'V', 'V', 'V']
    : ch === 'noise' ? ['X', 'X', 'L', 'C', 'V', 'V', 'V', 'V']
    : ['C', 'R', 'R', 'R', 'R', 'R', 'R', 'R'];
  const addr = { pulse: '$4000', tri: '$4008', noise: '$400C' }[ch];
  $('regTitle').textContent = `制御レジスタ ${addr}` + (ch === 'tri' ? '（三角波は固定値）' : '（ビットをクリック）');
  $('reg').innerHTML = kinds.map((k, i) => {
    const bit = 7 - i;
    const fixed = ch === 'tri' || k === 'X';
    return `<button class="bit ${k}" id="bit-${bit}" data-b="${bit}" ${fixed ? 'disabled' : ''} aria-label="ビット${bit} ${k} = ${b[i]}"><i>${k === 'X' ? '-' : k}${bit}</i><span>${b[i]}</span></button>`;
  }).join('');
  const hex = '$' + ctrlByte().toString(16).toUpperCase().padStart(2, '0');
  let note = `値 <span class="hex">${hex}</span> ／ `;
  if (ch === 'tri') note += '三角波は音量を持たず常に最大。C=1 で線形カウンタを止めずに鳴らし続ける。';
  else {
    note += st.c ? `C=1：音量 ${st.vol}/15 で一定` : `C=0：エンベロープで15→0へ減衰（V=${st.vol} が速さ）`;
    note += st.l ? '・L=1：長さカウンタ停止' + (st.c ? '' : '／減衰をくり返す') : '・L=0：長さカウンタで約2.1秒後に止まる';
  }
  $('regNote').innerHTML = note;
}

function drawWave(svg, ch, d, col, cycles, h) {
  const w = svg.clientWidth || 300;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const pad = 8, top = 12, bot = h - 12;
  const y = v => top + (1 - v) / 2 * (bot - top);
  let path = '';
  const N = 512;
  for (let i = 0; i <= N; i++) {
    const v = sample(ch, d, (i / N * cycles) % 1);
    path += (i ? 'L' : 'M') + (pad + i / N * (w - 2 * pad)).toFixed(1) + ' ' + y(v).toFixed(1);
  }
  let grid = '';
  for (let c = 0; c <= cycles; c++) {
    const x = pad + c / cycles * (w - 2 * pad);
    grid += `<line x1="${x}" x2="${x}" y1="${top - 6}" y2="${bot + 4}" stroke="#d9cfc0" stroke-dasharray="3 3"/>`;
  }
  svg.innerHTML = grid + `<line x1="${pad}" x2="${w - pad}" y1="${y(0)}" y2="${y(0)}" stroke="#d9cfc0"/>` +
    `<path d="${path}" fill="none" stroke="${col}" stroke-width="3"/>`;
}

let specGeo = null;   // 実測マーカーを重ねるための座標
function drawSpec(svg, a, col, h, big) {
  const w = svg.clientWidth || 300;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const left = big ? 30 : 4, right = 4, top = big ? 22 : 6, bot = h - 22;
  const bw = (w - left - right) / a.length;
  let out = '';
  if (big) for (const g of [0, 0.5, 1]) {
    const yy = bot - g * (bot - top);
    out += `<line x1="${left}" x2="${w - right}" y1="${yy}" y2="${yy}" stroke="#d9cfc0"/><text x="${left - 5}" y="${yy + 4}" text-anchor="end" font-size="13" fill="#6b5a5c">${g}</text>`;
  }
  a.forEach((v, i) => {
    const x = left + i * bw, cx = x + bw / 2, bh = v * (bot - top);
    if (v < 1e-6) out += `<text x="${cx}" y="${bot - 4}" text-anchor="middle" font-size="13" fill="#7d1a26" font-weight="700">×</text>`;
    else {
      out += `<rect x="${x + bw * 0.18}" y="${bot - bh}" width="${bw * 0.64}" height="${bh}" fill="${col}"/>`;
      if (big && bw > 28) out += `<text x="${cx}" y="${bot - bh - 5}" text-anchor="middle" font-size="13" fill="#1d1416">${v.toFixed(2)}</text>`;
    }
    const show = big ? (bw > 18 || i % 2 === 0) : (i === 0 || (i + 1) % 4 === 0);
    if (show) out += `<text x="${cx}" y="${h - 6}" text-anchor="middle" font-size="13" fill="#6b5a5c">${i + 1}</text>`;
  });
  if (big) { out += '<g id="meas"></g>'; specGeo = { left, bw, top, bot, w, h }; }
  svg.innerHTML = out;
}

function chColor() {
  return st.ch === 'pulse' ? DUTIES[st.duty].col : NS_COLORS[st.ch];
}

function drawLab() {
  const ch = st.ch, D = DUTIES[st.duty], col = chColor();
  if (ch === 'noise') {
    const svg = $('wave'), w = svg.clientWidth || 300;
    svg.setAttribute('viewBox', `0 0 ${w} 130`);
    // ノイズは LFSR の出力列をそのまま描く（理論波形の代わり）
    let sr = 1, path = '', x0 = 8;
    for (let i = 0; i < 160; i++) {
      const fb = (sr & 1) ^ ((sr >> (st.nm ? 6 : 1)) & 1);
      sr = (sr >> 1) | (fb << 14);
      const y = (sr & 1) ? 112 : 18;
      const x = x0 + i / 160 * (w - 16);
      path += (i ? 'H' + x.toFixed(1) + 'V' : 'M' + x.toFixed(1) + ' ') + y;
    }
    svg.innerHTML = `<path d="${path}" fill="none" stroke="${col}" stroke-width="2"/>`;
    $('specTitle').textContent = 'スペクトル（実測・対数軸 50Hz〜16kHz）';
    $('specKey').textContent = '再生すると表示';
    const s = $('spec'), sw = s.clientWidth || 300;
    s.setAttribute('viewBox', `0 0 ${sw} 210`);
    s.innerHTML = '<g id="meas"></g>';
    specGeo = { noise: true, w: sw, h: 210 };
    $('timer').textContent = `周期 ${st.np}（${st.nm ? '短周期 93段' : '長周期 32767段'}）`;
    $('verdict').textContent = 'ノイズ：決まった倍音の列はなく、広い帯域に散らばる。周期を変えると帯域の中心が動く。';
  } else {
    drawWave($('wave'), ch, D.d, col, 2, 130);
    $('specTitle').textContent = '倍音の強さ（基本波＝1）';
    $('specKey').textContent = '棒＝理論値 ◆＝実測';
    drawSpec($('spec'), harmonics(ch, D.d, NH), col, 210, true);
    const t = labTimer();
    $('timer').textContent = `${NOTES[st.note][0]}：タイマー値 ${t} → ${freqOfTimer(t, ch).toFixed(1)}Hz`;
    $('verdict').textContent = ch === 'tri'
      ? '三角波：奇数次だけが 1/n² で急に弱まる。倍音が少ないのでベース向き。'
      : `${D.pct}：${D.note}`;
  }
}

function syncButtons() {
  document.querySelectorAll('#chSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.ch === st.ch));
  document.querySelectorAll('#dutySeg button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.i === st.duty));
  document.querySelectorAll('#noteSeg button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.i === st.note));
  document.querySelectorAll('#noiseBox .seg button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.m === st.nm));
  $('pulseOnly').hidden = st.ch !== 'pulse';
  $('pitchBox').hidden = st.ch === 'noise';
  $('noiseBox').hidden = st.ch !== 'noise';
  $('nperiod').value = st.np;
  $('npv').textContent = st.np;
}

function set(patch, retrigger = true) {
  const chChanged = patch.ch && patch.ch !== st.ch;
  Object.assign(st, patch);
  save();
  syncButtons(); drawReg(); drawLab();
  if (labOn) { if (chChanged) send({ reset: true }); labWrites(retrigger || chChanged); }
}

$('chSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) set({ ch: b.dataset.ch }); });
// デューティ比だけの変更は $4000 のみ書く（位相をリセットせず音色だけが変わる）
$('dutySeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) set({ duty: +b.dataset.i }, false); });
$('noteSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) set({ note: +b.dataset.i }); });
$('nperiod').addEventListener('input', e => set({ np: +e.target.value }, false));
document.querySelectorAll('#noiseBox .seg button').forEach(b => b.addEventListener('click', () => set({ nm: +b.dataset.m }, false)));
$('reg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const bit = +b.dataset.b;
  if (bit >= 6) set({ duty: st.duty ^ (bit === 7 ? 2 : 1) }, false);
  else if (bit === 5) set({ l: st.l ^ 1 });
  else if (bit === 4) set({ c: st.c ^ 1 });
  else set({ vol: st.vol ^ (1 << bit) });
});
$('play').addEventListener('click', () => labOn ? stopLab() : startLab());

// ---------- 4つのデューティ比の比較 ----------
function drawGrid() {
  if (!$('grid4').children.length) {
    $('grid4').innerHTML = DUTIES.map((x, i) =>
      `<div class="mini" style="border-color:${x.col}"><h3>${x.bits} ・ ${x.pct}</h3>
      <svg id="mw${i}" height="64" aria-hidden="true"></svg><svg id="ms${i}" height="90" aria-hidden="true"></svg>
      <p>${x.note}</p><button id="try-${i}" data-i="${i}">この音色をラボで鳴らす</button></div>`).join('');
    $('grid4').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      set({ ch: 'pulse', duty: +b.dataset.i }, false);
      if (!labOn) startLab();
    });
  }
  DUTIES.forEach((x, i) => {
    drawWave($('mw' + i), 'pulse', x.d, x.col, 2, 64);
    drawSpec($('ms' + i), harmonics('pulse', x.d, NH), x.col, 90, false);
  });
}

// ---------- 演奏セクション ----------
const TRK_COL = [DUTIES[2].col, DUTIES[0].col, TRI_COL, NOISE_COL];
$('tracks').innerHTML = SONG.tracks.map((t, i) => `
  <div class="trk" id="trk-${i}" style="border-color:${TRK_COL[i]}">
    <h3>${t.name}</h3><div class="role">${t.role}</div>
    <canvas id="tsc-${i}" aria-label="${t.name}の波形"></canvas>
    <div class="row"><button id="mute-${i}" data-i="${i}" aria-pressed="false">ミュート</button></div>
    ${t.type === 'pulse' ? `<div class="dsel" data-ch="${t.ch}">${DUTIES.map((d, k) =>
      `<button id="dsel-${t.ch}-${k}" data-k="${k}" aria-pressed="${k === t.duty}" title="${d.pct}">${d.bits}</button>`).join('')}</div>` : ''}
  </div>`).join('');
$('tracks').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id.startsWith('mute-')) {
    const i = +b.dataset.i;
    mute[i] = !mute[i];
    b.setAttribute('aria-pressed', mute[i]);
    $('trk-' + i).classList.toggle('off', mute[i]);
    send({ mute });
  } else if (b.dataset.k) {
    const box = b.closest('.dsel'), ch = +box.dataset.ch, k = +b.dataset.k;
    dutyOv[ch] = k;
    box.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    send({ dutyOverride: dutyOv });
  }
});
$('songPlay').addEventListener('click', () => songOn ? stopSong() : startSong());

// レジスタモニタ（16バイト）
const REGS = [
  ['$4000', 'P1 音色・音量', 0], ['$4001', 'P1 スイープ', 0], ['$4002', 'P1 周期 下位', 0], ['$4003', 'P1 長さ・周期 上位', 0],
  ['$4004', 'P2 音色・音量', 1], ['$4005', 'P2 スイープ', 1], ['$4006', 'P2 周期 下位', 1], ['$4007', 'P2 長さ・周期 上位', 1],
  ['$4008', '三角 線形カウンタ', 2], ['$4009', '（未使用）', 2], ['$400A', '三角 周期 下位', 2], ['$400B', '三角 長さ・周期 上位', 2],
  ['$400C', 'ノイズ 音量', 3], ['$400D', '（未使用）', 3], ['$400E', 'ノイズ モード・周期', 3], ['$400F', 'ノイズ 長さ', 3]
];
$('regmon').innerHTML = REGS.map(([a, name, c], i) =>
  `<div class="rm" title="${name}" style="--c:${TRK_COL[c]}"><b>${a}</b><span class="hex" id="rv-${i}">00</span><span class="bits" id="rb-${i}">${'<i></i>'.repeat(8)}</span></div>`).join('');

// ---------- キャンバス描画のヘルパー ----------
function fit(cv) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  return [cv.getContext('2d'), w, h, dpr];
}

// 立ち上がりの位置を探して波形を止めて見せる（オシロスコープのトリガ）
function trigger(buf, mid, limit) {
  for (let i = 1; i < limit; i++) if (buf[i - 1] < mid && buf[i] >= mid) return i;
  return 0;
}

function drawScope(cv, buf, span, col, mid = 0, scale = 1) {
  const [g, w, h, dpr] = fit(cv);
  g.fillStyle = '#14121a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#2c2a36'; g.lineWidth = 1;
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, h * i / 4); g.lineTo(w, h * i / 4); g.stroke(); }
  if (!buf) return;
  const s = trigger(buf, mid, Math.max(2, buf.length - span));
  g.strokeStyle = col; g.lineWidth = 2 * dpr; g.beginPath();
  for (let x = 0; x < w; x++) {
    const v = buf[s + Math.floor(x / w * span)] ?? 0;
    const y = h / 2 - (v - mid) * scale * (h / 2 - 6 * dpr);
    x ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
}

// 実測の倍音（FFTのピーク）をラボのスペクトルに重ねる
function drawMeasured() {
  const g = document.getElementById('meas');
  if (!g || !specGeo) return;
  if (!labOn || !analyser) { g.innerHTML = ''; return; }
  analyser.getFloatFrequencyData(freqBuf);
  const binHz = ac.sampleRate / analyser.fftSize;
  if (specGeo.noise) {
    const { w, h } = specGeo, lo = Math.log(50), hi = Math.log(16000);
    let path = '';
    for (let x = 0; x <= w; x += 3) {
      const f = Math.exp(lo + (hi - lo) * x / w);
      const k = Math.round(f / binHz);
      let m = -140;
      for (let j = Math.max(0, k - 2); j <= k + 2; j++) m = Math.max(m, freqBuf[j]);
      const y = h - 24 - Math.max(0, Math.min(1, (m + 110) / 80)) * (h - 40);
      path += (x ? 'L' : 'M') + x + ' ' + y.toFixed(1);
    }
    const ticks = [100, 1000, 10000].map(f => {
      const x = (Math.log(f) - lo) / (hi - lo) * w;
      return `<line x1="${x}" x2="${x}" y1="10" y2="${h - 22}" stroke="#d9cfc0"/><text x="${x}" y="${h - 6}" text-anchor="middle" font-size="13" fill="#6b5a5c">${f >= 1000 ? f / 1000 + 'k' : f}Hz</text>`;
    }).join('');
    g.innerHTML = ticks + `<path d="${path}" fill="none" stroke="${NOISE_COL}" stroke-width="2"/>`;
    return;
  }
  const f0 = freqOfTimer(labTimer(), st.ch);
  const peak = f => {
    const k = Math.round(f / binHz);
    let m = -200;
    for (let j = Math.max(0, k - 3); j <= Math.min(freqBuf.length - 1, k + 3); j++) m = Math.max(m, freqBuf[j]);
    return Math.pow(10, m / 20);
  };
  const ref = peak(f0);
  if (ref < 1e-4) { g.innerHTML = ''; return; }
  const { left, bw, top, bot } = specGeo;
  let out = '';
  for (let n = 1; n <= NH; n++) {
    if (n * f0 > ac.sampleRate / 2) break;
    const v = Math.min(1.1, peak(n * f0) / ref);
    const cx = left + (n - 1) * bw + bw / 2, y = bot - v * (bot - top);
    const r = Math.max(4, Math.min(7, bw * 0.2));
    out += `<path d="M${cx} ${y - r}L${cx + r} ${y}L${cx} ${y + r}L${cx - r} ${y}Z" fill="#ffcf3a" stroke="#1d1416" stroke-width="1.5"/>`;
  }
  g.innerHTML = out;
}

function drawSongSpec() {
  const cv = $('songSpec');
  const [g, w, h, dpr] = fit(cv);
  g.fillStyle = '#14121a'; g.fillRect(0, 0, w, h);
  const N = 64, lo = Math.log(50), hi = Math.log(12000), gap = 2 * dpr, bw = w / N;
  const live = analyser && songOn;
  if (live) analyser.getFloatFrequencyData(freqBuf);
  const binHz = ac ? ac.sampleRate / analyser.fftSize : 1;
  for (let i = 0; i < N; i++) {
    let v = 0;
    if (live) {
      const f1 = Math.exp(lo + (hi - lo) * i / N), f2 = Math.exp(lo + (hi - lo) * (i + 1) / N);
      let m = -200;
      for (let k = Math.floor(f1 / binHz); k <= Math.ceil(f2 / binHz); k++) m = Math.max(m, freqBuf[k] ?? -200);
      v = Math.max(0, Math.min(1, (m + 100) / 75));
    }
    const bh = Math.round(v * (h - 26 * dpr));
    // ブロック状に積む（ドット感）
    const cell = 6 * dpr;
    for (let y = 0; y < bh; y += cell) {
      const t = y / (h - 26 * dpr);
      g.fillStyle = t > 0.75 ? '#ff5d73' : t > 0.45 ? '#ffcf3a' : '#4fd1a5';
      g.fillRect(i * bw + gap / 2, h - 20 * dpr - y - cell + gap, bw - gap, cell - gap);
    }
  }
  g.fillStyle = '#c9bfd6'; g.font = `${12 * dpr}px "DotGothic16", monospace`; g.textAlign = 'center';
  for (const f of [100, 1000, 10000]) g.fillText(f >= 1000 ? f / 1000 + 'kHz' : f + 'Hz', (Math.log(f) - lo) / (hi - lo) * w, h - 5 * dpr);
}

function updateSongUI() {
  const total = SONG.bars * SONG.unitsPerBar * SONG.speed;
  const fr = msg && songOn && msg.frame >= 0 ? msg.frame % total : 0;
  $('songProg').style.width = (fr / total * 100) + '%';
  $('songPos').textContent = `小節 ${Math.floor(fr / (SONG.unitsPerBar * SONG.speed)) + 1} / ${SONG.bars}`;
  SONG.tracks.forEach((t, i) => {
    const buf = msg && songOn ? msg.scopes[i] : null;
    // チャンネル出力は 0〜15。512サンプル（約11ms）を表示
    drawScope($('tsc-' + i), buf, t.type === 'tri' ? 900 : 512, TRK_COL[i], 7.5, 1 / 8);
  });
  if (msg) REGS.forEach((r, i) => {
    const v = msg.regs[i];
    $('rv-' + i).textContent = v.toString(16).toUpperCase().padStart(2, '0');
    const cells = $('rb-' + i).children;
    for (let k = 0; k < 8; k++) cells[k].className = (v >> (7 - k)) & 1 ? 'on' : '';
  });
}

// ---------- メインループ ----------
function heroScope() {
  if (!analyser) return null;
  analyser.getFloatTimeDomainData(timeBuf);
  return timeBuf;
}

let lastT = 0;
function loop(t) {
  requestAnimationFrame(loop);
  if (t - lastT < 33) return;
  lastT = t;
  // ラボのオシロスコープ
  let buf = null, span = 1024;
  if (labOn && analyser) {
    analyser.getFloatTimeDomainData(timeBuf);
    buf = timeBuf;
    if (st.ch !== 'noise') span = Math.round(2 * ac.sampleRate / freqOfTimer(labTimer(), st.ch));
  }
  drawScope($('labScope'), buf, span, chColor(), 0, 3);
  $('scopeNote').textContent = labOn ? 'AudioWorklet の出力（2周期）' : '停止中';
  drawMeasured();
  const len = msg && labOn ? msg.len[{ pulse: 0, tri: 2, noise: 3 }[st.ch]] : 0;
  $('lenFill').style.width = Math.min(100, len / 254 * 100) + '%';
  updateSongUI();
  drawSongSpec();
}

// ---------- 起動 ----------
createHero($('hero'), heroScope, () => labOn || songOn);
syncButtons(); drawReg(); drawLab(); drawGrid(); syncPlay();
const ro = new ResizeObserver(() => { drawLab(); drawGrid(); });
ro.observe($('lab'));
requestAnimationFrame(loop);
