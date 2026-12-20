// README 用の図（SVG）を生成する。依存ライブラリなし。
// 使い方: node scripts/gen-figures.mjs
import { writeFileSync, mkdirSync } from 'node:fs';

const OUT = new URL('../docs/images/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const C = { bg: '#f4efe6', ink: '#1d1416', sub: '#6b5a5c', line: '#d9cfc0', maroon: '#7d1a26', deep: '#5a111b',
  gold: '#ffcf3a', win: '#14121a', d: ['#e8590c', '#1c6fd1', '#2b9a3e', '#7b3fc4'], tri: '#0f8b8d', noise: '#c2185b' };
const FONT = `font-family="Helvetica, Arial, 'Hiragino Sans', sans-serif"`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" ${FONT}>
<rect width="${w}" height="${h}" rx="12" fill="${C.bg}"/>
${body}
</svg>
`;
const text = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 14}" fill="${o.fill || C.ink}" text-anchor="${o.anchor || 'start'}"${o.bold ? ' font-weight="700"' : ''}>${s}</text>`;
const save = (name, s) => { writeFileSync(new URL(name, OUT), s); console.log('wrote', name); };

const DUTY = [
  { bits: '00', d: 1 / 8, pct: '12.5%', seq: [0, 1, 0, 0, 0, 0, 0, 0] },
  { bits: '01', d: 1 / 4, pct: '25%', seq: [0, 1, 1, 0, 0, 0, 0, 0] },
  { bits: '10', d: 1 / 2, pct: '50%', seq: [0, 1, 1, 1, 1, 0, 0, 0] },
  { bits: '11', d: 3 / 4, pct: '75%', seq: [1, 0, 0, 1, 1, 1, 1, 1] }
];
const harm = (d, n) => Math.abs(Math.sin(n * Math.PI * d)) / n / Math.sin(Math.PI * d);

// ---------- 1. デューティ比ごとの波形とスペクトル ----------
{
  const W = 960, rowH = 150, H = 70 + rowH * 4;
  let b = text(24, 38, 'Duty cycle → harmonic spectrum  (|sin(nπd)| / n, fundamental = 1)', { size: 20, bold: true });
  DUTY.forEach((x, r) => {
    const y0 = 60 + r * rowH, col = C.d[r];
    b += `<rect x="16" y="${y0}" width="${W - 32}" height="${rowH - 12}" rx="8" fill="#fff"/>`;
    b += text(36, y0 + 34, x.bits, { size: 26, bold: true, fill: col });
    b += text(36, y0 + 58, x.pct, { size: 16, fill: C.sub });
    // 波形（2周期）
    const wx = 110, ww = 300, top = y0 + 22, bot = y0 + rowH - 40;
    let p = '';
    for (let i = 0; i <= 400; i++) {
      const ph = (i / 400 * 2) % 1, v = ph < x.d ? 1 : 0;
      p += (i ? 'L' : 'M') + (wx + i / 400 * ww).toFixed(1) + ' ' + (v ? top : bot);
    }
    b += `<path d="${p}" fill="none" stroke="${col}" stroke-width="3"/>`;
    b += text(wx, bot + 22, '2 periods', { size: 12, fill: C.sub });
    // スペクトル
    const sx = 450, sw = W - sx - 40, bw = sw / 16;
    for (let n = 1; n <= 16; n++) {
      const v = harm(x.d, n), cx = sx + (n - 0.5) * bw;
      if (v < 1e-9) b += text(cx, bot - 2, '×', { size: 16, fill: C.maroon, anchor: 'middle', bold: true });
      else b += `<rect x="${(cx - bw * 0.32).toFixed(1)}" y="${(bot - v * (bot - top)).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${(v * (bot - top)).toFixed(1)}" fill="${col}"/>`;
      b += text(cx, bot + 18, n, { size: 12, fill: C.sub, anchor: 'middle' });
    }
    const miss = { 0: 'n = 8, 16 vanish', 1: 'n = 4, 8, 12, 16 vanish', 2: 'all even n vanish', 3: 'same magnitudes as 25% (inverted)' }[r];
    b += text(W - 40, y0 + 22, miss, { size: 13, fill: C.sub, anchor: 'end' });
  });
  save('duty-spectra.svg', svg(W, H, b));
}

// ---------- 2. 全体の構成図 ----------
{
  const W = 980, H = 420;
  const box = (x, y, w, h, title, sub, fill = '#fff', tc = C.ink) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${fill}" stroke="${C.ink}" stroke-width="2"/>` +
    text(x + w / 2, y + 26, title, { size: 15, bold: true, anchor: 'middle', fill: tc }) +
    sub.split('\n').map((s, i) => text(x + w / 2, y + 46 + i * 17, s, { size: 12, anchor: 'middle', fill: tc === C.ink ? C.sub : '#e9e4f2' })).join('');
  const arrow = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C.ink}" stroke-width="2" marker-end="url(#ah)"/>`;
  let b = `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z" fill="${C.ink}"/></marker></defs>`;
  b += text(24, 36, 'Signal flow', { size: 20, bold: true });
  // メインスレッド
  b += `<rect x="16" y="52" width="300" height="352" rx="10" fill="none" stroke="${C.sub}" stroke-dasharray="6 5"/>`;
  b += text(30, 74, 'Main thread (main.js)', { size: 13, fill: C.sub, bold: true });
  b += box(36, 90, 260, 70, 'UI / Lab controls', 'register bits, duty, pitch\n→ postMessage({writes})');
  b += box(36, 176, 260, 74, 'song.js', 'notes + lengths only\n(no waveform data)');
  b += box(36, 266, 260, 120, 'Visualisation', 'theory: |sin(nπd)|/n (SVG)\nAnalyserNode FFT (16384)\noscilloscopes, register monitor\npixel-art hero (canvas 320×120)');
  // ワークレット
  b += `<rect x="340" y="52" width="440" height="352" rx="10" fill="${C.win}"/>`;
  b += text(354, 74, 'AudioWorklet thread (apu-worklet.js)', { size: 13, fill: C.gold, bold: true });
  b += box(360, 90, 400, 52, 'Sound driver  (60 Hz)', 'reads song, writes $4000–$400F every frame', C.deep, '#fff');
  b += box(360, 156, 400, 40, '', '', '#2a2733', '#fff');
  b += text(560, 181, 'APU registers $4000–$4017', { size: 14, bold: true, fill: '#fff', anchor: 'middle' });
  const chs = [['Pulse 1', C.d[2]], ['Pulse 2', C.d[0]], ['Triangle', C.tri], ['Noise', C.noise]];
  chs.forEach(([n, c], i) => {
    const x = 360 + i * 102;
    b += `<rect x="${x}" y="210" width="94" height="72" rx="6" fill="${c}"/>`;
    b += text(x + 47, 238, n, { size: 13, bold: true, fill: '#fff', anchor: 'middle' });
    b += text(x + 47, 258, i < 2 ? 'timer÷2, 8-step' : i === 2 ? '32-step' : '15-bit LFSR', { size: 11, fill: '#fff', anchor: 'middle' });
    b += text(x + 47, 273, i < 2 ? 'env + length' : i === 2 ? 'linear ctr' : 'env + length', { size: 11, fill: '#fff', anchor: 'middle' });
  });
  b += text(560, 300, 'stepped at 1.789773 MHz, averaged per output sample', { size: 12, fill: '#c9bfd6', anchor: 'middle' });
  b += box(360, 312, 400, 74, 'Non-linear mixer + filters', 'pulse = 95.88 / (8128/(p1+p2) + 100)\ntnd = 159.79 / (1/(t/8227 + n/12241) + 100)  → HPF 37Hz, LPF 14kHz', C.deep, '#fff');
  // 出力
  b += box(806, 150, 158, 80, 'GainNode', '→ AnalyserNode\n→ speakers');
  b += box(806, 260, 158, 70, 'port.postMessage', 'scopes, regs,\nlength counters ~30/s');
  b += arrow(296, 125, 358, 116);
  b += arrow(296, 212, 358, 120);
  b += arrow(560, 142, 560, 154);
  b += arrow(560, 196, 560, 208);
  b += arrow(760, 350, 804, 200);
  b += arrow(806, 300, 298, 330);
  b += arrow(884, 230, 884, 258);
  save('architecture.svg', svg(W, H, b));
}

// ---------- 3. レジスタ $4000 のビット配置 ----------
{
  const W = 900, H = 250;
  const bits = [['D', 7, C.d[0]], ['D', 6, C.d[0]], ['L', 5, '#56595e'], ['C', 4, '#56595e'], ['V', 3, C.d[1]], ['V', 2, C.d[1]], ['V', 1, C.d[1]], ['V', 0, C.d[1]]];
  let b = text(24, 38, 'Pulse control register $4000 / $4004   (DDLC VVVV)', { size: 20, bold: true });
  bits.forEach(([k, n, c], i) => {
    const x = 40 + i * 62;
    b += `<rect x="${x}" y="60" width="56" height="70" rx="6" fill="${c}"/>`;
    b += text(x + 28, 82, 'bit ' + n, { size: 12, fill: '#fff', anchor: 'middle' });
    b += text(x + 28, 116, k, { size: 30, fill: '#fff', anchor: 'middle', bold: true });
  });
  const rows = [
    [C.d[0], 'D  duty: 00=12.5%  01=25%  10=50%  11=75% (25% inverted)'],
    ['#56595e', 'L  length-counter halt / envelope loop'],
    ['#56595e', 'C  1 = constant volume, 0 = envelope decay'],
    [C.d[1], 'V  volume (C=1) or envelope period (C=0), 0–15']
  ];
  rows.forEach(([c, s], i) => {
    b += `<rect x="560" y="${66 + i * 32}" width="14" height="14" fill="${c}"/>`;
    b += text(582, 78 + i * 32, s, { size: 13 });
  });
  b += text(40, 170, 'Example: $BF = 1011 1111 → 50% duty, halt, constant volume 15', { size: 15 });
  b += text(40, 200, '$4002 = timer low 8 bits,  $4003 = length index (5 bits) + timer high 3 bits  →  f = 1789773 / (16 × (t + 1))', { size: 15 });
  b += text(40, 228, 'Writing $4003 restarts the 8-step sequencer and the envelope (that is why drivers avoid rewriting it).', { size: 13, fill: C.sub });
  save('register-4000.svg', svg(W, H, b));
}

// ---------- 4. 8段シーケンサ ----------
{
  const W = 760, H = 300;
  let b = text(24, 38, 'Pulse sequencer: 8 steps, timer clocked every 2 CPU cycles', { size: 18, bold: true });
  DUTY.forEach((x, r) => {
    const y = 60 + r * 56;
    b += text(30, y + 30, x.bits + '  ' + x.pct, { size: 15, bold: true, fill: C.d[r] });
    x.seq.forEach((v, i) => {
      b += `<rect x="${150 + i * 40}" y="${y + 6}" width="36" height="36" rx="4" fill="${v ? C.d[r] : '#fff'}" stroke="${C.line}"/>`;
      b += text(150 + i * 40 + 18, y + 30, v, { size: 15, anchor: 'middle', fill: v ? '#fff' : C.sub });
    });
    let p = '';
    x.seq.forEach((v, i) => { p += (i ? 'L' : 'M') + (490 + i * 30) + ' ' + (v ? y + 10 : y + 40) + 'L' + (490 + (i + 1) * 30) + ' ' + (v ? y + 10 : y + 40); });
    b += `<path d="${p}" fill="none" stroke="${C.d[r]}" stroke-width="3"/>`;
  });
  b += text(150, 288, 'one output period = 8 steps × 2 × (t+1) CPU cycles = 16(t+1)', { size: 13, fill: C.sub });
  save('pulse-sequencer.svg', svg(W, H, b));
}

// ---------- 5. ノイズの LFSR ----------
{
  const W = 900, H = 300;
  let b = text(24, 38, 'Noise: 15-bit linear-feedback shift register', { size: 20, bold: true });
  const bx = i => 60 + (14 - i) * 52;
  for (let i = 14; i >= 0; i--) {
    const tap = i === 0 || i === 1 || i === 6;
    b += `<rect x="${bx(i)}" y="90" width="46" height="46" rx="4" fill="${tap ? (i === 6 ? C.noise : i === 1 ? C.d[1] : C.gold) : '#fff'}" stroke="${C.ink}" stroke-width="1.5"/>`;
    b += text(bx(i) + 23, 119, i, { size: 14, anchor: 'middle', fill: tap && i !== 0 ? '#fff' : C.ink });
  }
  // XOR
  b += `<circle cx="${bx(0) + 23}" cy="190" r="16" fill="#fff" stroke="${C.ink}" stroke-width="2"/>` + text(bx(0) + 23, 196, '⊕', { size: 20, anchor: 'middle' });
  b += `<path d="M${bx(0) + 23} 136V174" stroke="${C.ink}" stroke-width="2"/>`;
  b += `<path d="M${bx(1) + 23} 136V190H${bx(0) + 7}" fill="none" stroke="${C.d[1]}" stroke-width="2"/>`;
  b += `<path d="M${bx(6) + 23} 136V222H${bx(0) + 23}V206" fill="none" stroke="${C.noise}" stroke-width="2" stroke-dasharray="6 4"/>`;
  b += `<path d="M${bx(0) + 39} 190H${bx(0) + 70}V70H${bx(14) + 23}V88" fill="none" stroke="${C.ink}" stroke-width="2"/>`;
  b += text(bx(14), 64, 'feedback → bit 14 (shift right every timer tick)', { size: 13, fill: C.sub });
  b += text(40, 252, 'mode 0: bit0 ⊕ bit1 → 32767-step sequence (hiss)', { size: 14, fill: C.d[1] });
  b += text(40, 272, 'mode 1: bit0 ⊕ bit6 → 93-step sequence (metallic buzz)', { size: 14, fill: C.noise });
  b += text(40, 292, 'output = envelope volume when bit0 = 0, otherwise 0', { size: 14, fill: C.sub });
  save('lfsr.svg', svg(W, H, b));
}

// ---------- 6. フレームカウンタ ----------
{
  const W = 900, H = 200;
  let b = text(24, 38, 'Frame counter (4-step mode, NTSC): envelope 240 Hz, length 120 Hz, driver 60 Hz', { size: 17, bold: true });
  const x0 = 50, x1 = 850, T = 29830, X = c => x0 + c / T * (x1 - x0);
  b += `<line x1="${x0}" y1="110" x2="${x1}" y2="110" stroke="${C.ink}" stroke-width="2"/>`;
  [[7457, 'Q'], [14913, 'Q+H'], [22371, 'Q'], [29829, 'Q+H']].forEach(([c, k]) => {
    const half = k.includes('H');
    b += `<rect x="${X(c) - 34}" y="${half ? 64 : 78}" width="68" height="${half ? 34 : 22}" rx="5" fill="${half ? C.maroon : C.d[1]}"/>`;
    b += text(X(c), half ? 86 : 93, k === 'Q' ? 'quarter' : 'quarter+half', { size: 11, fill: '#fff', anchor: 'middle' });
    b += `<line x1="${X(c)}" y1="104" x2="${X(c)}" y2="116" stroke="${C.ink}" stroke-width="2"/>`;
    b += text(X(c), 136, c, { size: 12, anchor: 'middle', fill: C.sub });
  });
  b += text(x0, 136, '0', { size: 12, fill: C.sub });
  b += text(x0, 172, 'quarter frame: envelopes + triangle linear counter      half frame: length counters (+ sweep, not implemented)', { size: 13, fill: C.sub });
  b += text(x0, 190, 'In this project the sound driver also runs once per 29830-cycle frame (~60 Hz), like a game\'s NMI handler.', { size: 13, fill: C.sub });
  save('frame-counter.svg', svg(W, H, b));
}

// ---------- 7. 非線形ミキサ ----------
{
  const W = 760, H = 330;
  const L = 70, R = 720, T = 60, B = 280;
  let b = text(24, 38, 'Non-linear pulse mixer vs. linear sum', { size: 18, bold: true });
  const f = p => p > 0 ? 95.88 / (8128 / p + 100) : 0;
  const ymax = f(30) * 1.05;
  const X = p => L + p / 30 * (R - L), Y = v => B - v / ymax * (B - T);
  for (let p = 0; p <= 30; p += 5) b += `<line x1="${X(p)}" x2="${X(p)}" y1="${T}" y2="${B}" stroke="${C.line}"/>` + text(X(p), B + 18, p, { size: 12, anchor: 'middle', fill: C.sub });
  let pc = '', pl = '';
  for (let p = 0; p <= 30; p += 0.25) {
    pc += (p ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(f(p)).toFixed(1);
    pl += (p ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(f(15) / 15 * p).toFixed(1);
  }
  b += `<path d="${pl}" fill="none" stroke="${C.sub}" stroke-width="2" stroke-dasharray="6 5"/>`;
  b += `<path d="${pc}" fill="none" stroke="${C.maroon}" stroke-width="3"/>`;
  b += text(X(22), Y(f(22)) + 26, '95.88 / (8128/(p1+p2) + 100)', { size: 13, fill: C.maroon });
  b += text(X(21), Y(f(15) / 15 * 21) - 10, 'linear', { size: 13, fill: C.sub });
  b += text((L + R) / 2, B + 40, 'p1 + p2  (each pulse 0–15)', { size: 13, anchor: 'middle', fill: C.sub });
  b += text(L, T - 10, 'output', { size: 13, fill: C.sub });
  save('mixer.svg', svg(W, H, b));
}
