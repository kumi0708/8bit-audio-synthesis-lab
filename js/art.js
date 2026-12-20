// ヒーロー画面のドット絵（320×120 の論理解像度で描き、CSSで拡大する）
// 光は左上から。テレビの画面には実際の出力波形を映す。

export const W = 320, H = 120;

const C = {
  sky: ['#2a5bb5', '#3570cc', '#4785dc', '#5e9ae6', '#7cb2ee', '#a3cdf5', '#c9e3fa'],
  cloud: '#ffffff', cloudSh: '#c3d9f2',
  mtFar: '#8a9bd6', mtFarSh: '#6f80c2', snow: '#eef4ff',
  hill: '#5cb85c', hillSh: '#3f9446', hillHi: '#86d16b',
  grass: '#8bd450', grassDk: '#5fae3a', dirt: '#a8693a', dirtDk: '#83502b', dirtHi: '#c4844f',
  tree: '#2f7d3a', treeHi: '#4fa64a', trunk: '#6b4226',
  castle: '#b9b4c9', castleSh: '#8d88a3', roof: '#7d1a26',
  wood: '#9b5b2e', woodHi: '#c47c43', woodSh: '#6b3b1c',
  bezel: '#26262c', glass: '#0b2214', knob: '#e6d6ad', knobSh: '#a8946a',
  body: '#ebe5d9', bodySh: '#c9bfae', stripe: '#8e1b2a', dark: '#2b2b33',
  cart: '#55555f', cartHi: '#777783', label: '#ffcf3a',
  chip: '#24242c', chipHi: '#44444f', pin: '#c9ccd6', eye: '#ffffff', cheek: '#ff8fa3',
  scope: '#8dffb0', scopeDim: '#2f7a4c', shadow: 'rgba(20,40,10,0.28)'
};

// 小さなスプライト（文字→色）
const NOTE = [
  '...##',
  '...#.#',
  '...#..#',
  '...#',
  '...#',
  '.###',
  '####',
  '.##.'
];

export function createHero(canvas, getScope, isPlaying) {
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x | 0, y | 0, w | 0, h | 0); };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 背景（動かない部分）は一度だけ別キャンバスに描く
  const bg = document.createElement('canvas');
  bg.width = W; bg.height = H;
  const b = bg.getContext('2d');
  const B = (x, y, w, h, c) => { b.fillStyle = c; b.fillRect(x, y, w, h); };

  // 空: 色の帯をディザ（市松模様）でつなぐ
  const band = 9;
  C.sky.forEach((col, i) => {
    B(0, i * band, W, band, col);
    const next = C.sky[i + 1];
    if (next) for (let x = 0; x < W; x++) if ((x & 1) === 0) B(x, i * band + band - 1, 1, 1, next);
  });
  B(0, C.sky.length * band, W, H, C.sky[C.sky.length - 1]);

  // 太陽（左上）
  for (let r = 14; r > 0; r -= 1) {
    b.fillStyle = r > 10 ? 'rgba(255,240,180,0.12)' : r > 7 ? '#fff3c4' : '#fffbe8';
    b.beginPath(); b.arc(168, 16, r, 0, Math.PI * 2); b.fill();
  }

  // 遠くの山（右側が影）
  const peaks = [[20, 44], [70, 34], [130, 46], [190, 30], [250, 40], [305, 33]];
  for (let x = 0; x < W; x++) {
    let top = H, sh = false;
    for (const [px, py] of peaks) {
      const y = py + Math.abs(x - px) * 0.8;
      if (y < top) { top = y; sh = x > px; }
    }
    top = Math.round(top);
    B(x, top, 1, H - top, sh ? C.mtFarSh : C.mtFar);
    for (const [px, py] of peaks) if (Math.abs(top - Math.round(py + Math.abs(x - px) * 0.8)) < 1 && top < py + 5) B(x, top, 1, 3, C.snow);
  }

  // お城（遠景）
  const cx = 116, cy = 52;
  B(cx, cy, 22, 16, C.castle); B(cx + 14, cy, 8, 16, C.castleSh);
  B(cx - 4, cy - 8, 7, 24, C.castle); B(cx + 19, cy - 8, 7, 24, C.castleSh);
  B(cx + 7, cy - 12, 8, 12, C.castle);
  for (const [x, y, w] of [[cx - 5, cy - 11, 9], [cx + 18, cy - 11, 9], [cx + 6, cy - 16, 10]]) {
    for (let i = 0; i < w / 2; i++) B(x + i, y + (w / 2 - i) | 0, w - i * 2, 1, C.roof);
  }
  B(cx + 9, cy + 9, 4, 7, '#3b2b3a');
  B(cx - 2, cy - 2, 2, 3, '#3b2b3a'); B(cx + 21, cy - 2, 2, 3, '#3b2b3a');
  B(cx + 10, cy - 7, 2, 3, '#3b2b3a');
  B(cx + 10, cy - 24, 1, 8, C.dark); B(cx + 11, cy - 24, 5, 3, '#ffcf3a');

  // 手前の丘
  for (let x = 0; x < W; x++) {
    const y = Math.round(74 + 5 * Math.sin(x / 26) + 3 * Math.sin(x / 9 + 1));
    B(x, y, 1, H - y, C.hill);
    B(x, y, 1, 1, C.hillHi);
    if (Math.sin(x / 26) < -0.2) B(x, y + 2, 1, H - y, C.hillSh);
  }

  // 木
  const tree = (x, y, s) => {
    B(x + s - 1, y + s * 2 - 2, 3, s, C.trunk);
    b.fillStyle = C.tree; b.beginPath(); b.arc(x + s, y + s, s, 0, Math.PI * 2); b.fill();
    b.fillStyle = C.treeHi; b.beginPath(); b.arc(x + s - s / 3, y + s - s / 3, s / 2, 0, Math.PI * 2); b.fill();
  };
  [[150, 64, 6], [168, 70, 4], [240, 66, 5], [262, 70, 6], [290, 68, 7], [306, 74, 4]].forEach(t => tree(...t));

  // 地面（草の縁と土のタイル）
  const gy = 98;
  B(0, gy, W, H - gy, C.dirt);
  for (let x = 0; x < W; x++) {
    B(x, gy, 1, 3, C.grass);
    if ((x * 7) % 5 === 0) B(x, gy + 3, 1, 1, C.grassDk);
    if ((x * 13) % 11 === 0) B(x, gy - 1, 1, 1, C.grass);
  }
  for (let y = gy + 5; y < H; y += 6) for (let x = (y % 12) ? 0 : 8; x < W; x += 16) {
    B(x, y, 5, 2, C.dirtDk); B(x, y - 1, 4, 1, C.dirtHi);
  }

  // 影（光は左上 → 右下へ落ちる）
  b.fillStyle = C.shadow;
  b.beginPath(); b.ellipse(50, 101, 40, 4, 0, 0, Math.PI * 2); b.fill();
  b.beginPath(); b.ellipse(150, 101, 30, 3, 0, 0, Math.PI * 2); b.fill();
  b.beginPath(); b.ellipse(142, 113, 15, 2, 0, 0, Math.PI * 2); b.fill();

  // ブラウン管テレビ
  const tx = 6, ty = 46;
  B(tx + 6, ty + 52, 4, 4, C.woodSh); B(tx + 62, ty + 52, 4, 4, C.woodSh);   // 脚
  B(tx, ty, 76, 52, C.wood);
  B(tx, ty, 76, 2, C.woodHi); B(tx, ty, 2, 52, C.woodHi);
  B(tx + 74, ty, 2, 52, C.woodSh); B(tx, ty + 50, 76, 2, C.woodSh);
  B(tx + 5, ty + 5, 54, 42, C.bezel);
  B(tx + 62, ty + 6, 10, 40, C.woodSh);
  for (let i = 0; i < 2; i++) {
    b.fillStyle = C.knob; b.beginPath(); b.arc(tx + 67, ty + 12 + i * 10, 3.2, 0, Math.PI * 2); b.fill();
    B(tx + 67, ty + 10 + i * 10, 1, 3, C.knobSh);
  }
  for (let y = ty + 30; y < ty + 44; y += 2) B(tx + 63, y, 8, 1, '#3a2312');      // スピーカー
  // アンテナ
  b.strokeStyle = C.dark; b.lineWidth = 1;
  b.beginPath(); b.moveTo(tx + 38, ty); b.lineTo(tx + 22, ty - 22); b.moveTo(tx + 38, ty); b.lineTo(tx + 56, ty - 24); b.stroke();
  B(tx + 21, ty - 24, 3, 3, C.pin); B(tx + 55, ty - 26, 3, 3, C.pin);
  B(tx + 33, ty - 3, 10, 3, C.dark);

  // 本体（カートリッジ式の家庭用ゲーム機。特定製品ではない汎用デザイン）
  const kx = 120, ky = 84;
  B(kx + 7, ky - 12, 30, 14, C.cart); B(kx + 7, ky - 12, 30, 1, C.cartHi);
  for (let i = 0; i < 4; i++) B(kx + 10 + i * 7, ky - 11, 1, 3, C.cartHi);
  B(kx + 12, ky - 7, 20, 6, C.label); B(kx + 14, ky - 5, 16, 1, '#c9971a');
  B(kx, ky, 56, 16, C.body);
  B(kx, ky, 56, 2, '#fbf8f1'); B(kx + 54, ky, 2, 16, C.bodySh); B(kx, ky + 14, 56, 2, C.bodySh);
  B(kx + 5, ky + 1, 34, 3, C.dark);
  B(kx, ky + 8, 56, 3, C.stripe);
  B(kx + 44, ky + 4, 6, 2, C.stripe); B(kx + 44, ky + 12, 3, 1, '#ff4b4b');
  // コントローラとケーブル
  b.strokeStyle = C.dark; b.beginPath(); b.moveTo(kx + 30, ky + 16); b.bezierCurveTo(kx + 32, ky + 20, kx + 24, ky + 18, kx + 21, ky + 22); b.stroke();
  const px = 128, py = 106;
  B(px, py, 26, 8, C.body); B(px, py + 7, 26, 1, C.bodySh); B(px, py, 26, 1, '#fbf8f1');
  B(px + 3, py + 3, 6, 2, C.dark); B(px + 5, py + 1, 2, 6, C.dark);
  B(px + 12, py + 3, 3, 1, C.dark);
  B(px + 18, py + 3, 3, 3, C.stripe); B(px + 22, py + 3, 3, 3, C.stripe);

  // 動く要素の状態
  const clouds = [[40, 14, 1], [120, 22, 0.7], [210, 10, 1.2], [300, 26, 0.8]];
  const notes = [];
  let t = 0, last = 0;

  const cloud = (x, y, s) => {
    const blob = (dx, dy, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); g.fill(); };
    blob(0, 2, 6, C.cloudSh); blob(9, 2, 7, C.cloudSh); blob(18, 2, 5, C.cloudSh);
    blob(0, 0, 6, C.cloud); blob(9, -3, 7, C.cloud); blob(18, 0, 5, C.cloud);
  };

  // テレビ画面: 入力があればオシロスコープ、なければカラーバー
  const screen = (on) => {
    const sx = tx + 8, sy = ty + 8, sw = 48, sh = 36;
    R(sx, sy, sw, sh, C.glass);
    const data = on ? getScope() : null;
    if (!data) {
      const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
      bars.forEach((c, i) => R(sx + i * 7, sy, 7, sh - 9, c));
      R(sx, sy + sh - 9, sw, 9, '#101018');
      R(sx + 4, sy + sh - 6, 10, 3, '#f0f0f0');
    } else {
      // 立ち上がりで同期をとり、48ピクセル幅に間引いて描く
      let start = 0;
      for (let i = 1; i < data.length / 2; i++) if (data[i - 1] < 0 && data[i] >= 0) { start = i; break; }
      const span = Math.min(data.length - start, 900);
      for (let x = 0; x < sw; x += 1) R(sx + x, sy + sh / 2, 1, 1, C.scopeDim);
      let prev = null;
      for (let x = 0; x < sw; x++) {
        const v = data[start + Math.floor(x / sw * span)] || 0;
        const y = Math.round(sy + sh / 2 - Math.max(-1, Math.min(1, v * 2.2)) * (sh / 2 - 3));
        if (prev !== null) {
          const y0 = Math.min(prev, y), y1 = Math.max(prev, y);
          R(sx + x, y0, 1, y1 - y0 + 1, C.scope);
        } else R(sx + x, y, 1, 1, C.scope);
        prev = y;
      }
    }
    for (let y = sy; y < sy + sh; y += 2) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(sx, y, sw, 1); }
    g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(sx + 2, sy + 2, 14, 2);
  };

  // マスコット「ピコ」: 音源チップに手足が生えたキャラクター
  const mascot = (x, y) => {
    R(x - 1, y + 15, 24, 2, C.shadow);
    for (let i = 0; i < 4; i++) { R(x - 3, y + 2 + i * 3, 3, 1, C.pin); R(x + 22, y + 2 + i * 3, 3, 1, C.pin); }
    R(x, y, 22, 14, C.chip); R(x, y, 22, 1, C.chipHi); R(x, y, 1, 14, C.chipHi);
    R(x + 9, y, 4, 2, '#111');                       // 切り欠き
    R(x + 4, y + 4, 4, 4, C.eye); R(x + 14, y + 4, 4, 4, C.eye);
    R(x + 6, y + 5, 2, 2, '#111'); R(x + 16, y + 5, 2, 2, '#111');
    R(x + 2, y + 9, 3, 2, C.cheek); R(x + 17, y + 9, 3, 2, C.cheek);
    R(x + 9, y + 10, 4, 1, '#ffcf3a');
    R(x + 4, y + 14, 3, 3, C.chip); R(x + 15, y + 14, 3, 3, C.chip);
  };

  const drawNote = (x, y, col) => {
    NOTE.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') R(x + i, y + j, 1, 1, col); });
  };

  function frame(ms) {
    requestAnimationFrame(frame);
    if (ms - last < 33) return;
    last = ms;
    const on = isPlaying();
    if (!reduce) t += 1;
    g.drawImage(bg, 0, 0);
    // 雲は遠景の山より手前・空の中
    clouds.forEach(c => cloud(((c[0] + t * 0.08 * c[2]) % (W + 40)) - 20, c[1], c[2]));
    g.drawImage(bg, 0, 34, W, H - 34, 0, 34, W, H - 34);
    screen(on);
    const bob = on && !reduce ? Math.round(Math.abs(Math.sin(t / 5)) * -3) : 0;
    mascot(92, 84 + bob);
    // 音符: 再生中はスピーカーから昇っていく
    if (on && !reduce && t % 14 === 0) notes.push({ x: tx + 64 + Math.random() * 8, y: ty + 28, c: Math.random() < 0.5 ? '#ffcf3a' : '#ffffff', a: 0 });
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      n.y -= 0.6; n.a++;
      n.x += Math.sin(n.a / 8) * 0.4;
      if (n.a > 70) { notes.splice(i, 1); continue; }
      drawNote(n.x, n.y, n.c);
    }
    if (!on && reduce) drawNote(tx + 66, ty + 18, '#ffcf3a');
  }
  requestAnimationFrame(frame);
}
