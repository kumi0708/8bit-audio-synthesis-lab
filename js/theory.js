// フーリエ級数による理論値の計算と、音名の変換

export const CPU = 1789773;

// デューティ比の設定（レジスタ $4000 の上位2ビット）
export const DUTIES = [
  { bits: '00', d: 1 / 8, pct: '12.5%', col: '#e8590c', note: '1〜4次がほぼ同じ強さで並ぶ細く鋭い音。8次・16次が消える。' },
  { bits: '01', d: 1 / 4, pct: '25%', col: '#1c6fd1', note: '2次が強く、4・8・12次が消える。明るく張りのある音。' },
  { bits: '10', d: 1 / 2, pct: '50%', col: '#2b9a3e', note: '偶数次がすべて消え、奇数次だけ。太く丸い音。' },
  { bits: '11', d: 3 / 4, pct: '75%', col: '#7b3fc4', note: '25% の上下反転。強さの並びは25%と同一で、聞き分けられない。' }
];

export const TRI_COL = '#0f8b8d';
export const NOISE_COL = '#c2185b';

// n次倍音の振幅（基本波=1 に正規化）
// パルス波: |sin(nπd)| / n 、三角波: 奇数次のみ 1/n²
export function harmonics(ch, d, count = 16) {
  const a = [];
  for (let n = 1; n <= count; n++) {
    if (ch === 'tri') a.push(n % 2 ? 1 / (n * n) : 0);
    else a.push(Math.abs(Math.sin(n * Math.PI * d)) / n / Math.sin(Math.PI * d));
  }
  return a;
}

// 1周期の波形（位相 p: 0〜1 → 値 -1〜1）
export function sample(ch, d, p) {
  if (ch === 'tri') {
    const step = Math.floor(p * 32);          // 実機と同じ32段の階段
    const v = step < 16 ? 15 - step : step - 16;
    return v / 7.5 - 1;
  }
  return p < d ? 1 : -1;
}

// 音名 → MIDI番号（"C4" → 60、"F#3" → 54）
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function midi(name) {
  const m = /^([A-G])(#?)(-?\d)$/.exec(name);
  if (!m) throw new Error('bad note ' + name);
  return 12 * (+m[3] + 1) + NAMES[m[1]] + (m[2] ? 1 : 0);
}
export const freq = m => 440 * Math.pow(2, (m - 69) / 12);

// 周波数 → 11ビットのタイマー値（パルスは16分周、三角は32分周）
export function timerFor(f, ch) {
  return Math.round(CPU / ((ch === 'tri' ? 32 : 16) * f) - 1);
}
export function freqOfTimer(t, ch) {
  return CPU / ((ch === 'tri' ? 32 : 16) * (t + 1));
}
