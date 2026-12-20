// ============================================================
// 2A03 APU（ファミコンの音源回路）の簡易エミュレータ
// AudioWorklet 上で CPU クロック（約1.79MHz）単位に回路を動かし、
// 出力サンプルごとにその間の値を平均して音にする。
// 実装: パルス波×2 / 三角波 / ノイズ / フレームカウンタ / 非線形ミキサ
// 未実装: DPCM、パルスのスイープ
// ============================================================

const CPU = 1789773;            // NTSC の CPU クロック[Hz]
const FRAME_CYCLES = 29830;     // フレームカウンタ1周（約60Hz）

// 長さカウンタのロード値（$4003 等の上位5ビットで選ぶ）
const LEN = [10, 254, 20, 2, 40, 4, 80, 6, 160, 8, 60, 10, 14, 12, 26, 14,
  12, 16, 24, 18, 48, 20, 96, 22, 192, 24, 72, 26, 16, 28, 32, 30];

// デューティ比ごとの8段シーケンス（12.5% / 25% / 50% / 25%反転=75%）
const DUTY = [
  [0, 1, 0, 0, 0, 0, 0, 0],
  [0, 1, 1, 0, 0, 0, 0, 0],
  [0, 1, 1, 1, 1, 0, 0, 0],
  [1, 0, 0, 1, 1, 1, 1, 1]
];

// 三角波は 15→0→15 の32段の階段
const TRI = [];
for (let i = 15; i >= 0; i--) TRI.push(i);
for (let i = 0; i <= 15; i++) TRI.push(i);

// ノイズのタイマー周期（CPUサイクル）
const NOISE_P = [4, 8, 16, 32, 64, 96, 128, 160, 202, 254, 380, 508, 762, 1016, 2034, 4068];

// ---------- エンベロープ（音量の自動減衰） ----------
class Envelope {
  constructor() { this.start = false; this.div = 0; this.decay = 0; this.loop = false; this.constant = false; this.v = 0; }
  clock() {
    if (this.start) { this.start = false; this.decay = 15; this.div = this.v; return; }
    if (this.div === 0) {
      this.div = this.v;
      if (this.decay > 0) this.decay--;
      else if (this.loop) this.decay = 15;
    } else this.div--;
  }
  out() { return this.constant ? this.v : this.decay; }
}

// ---------- パルス波 ----------
class Pulse {
  constructor() { this.env = new Envelope(); this.duty = 0; this.halt = false; this.period = 0; this.timer = 0; this.seq = 0; this.len = 0; this.enabled = false; }
  write(r, v) {
    if (r === 0) { this.duty = v >> 6; this.halt = this.env.loop = !!(v & 0x20); this.env.constant = !!(v & 0x10); this.env.v = v & 15; }
    else if (r === 2) this.period = (this.period & 0x700) | v;
    else if (r === 3) {
      this.period = (this.period & 0xff) | ((v & 7) << 8);
      if (this.enabled) this.len = LEN[v >> 3];
      this.seq = 0;            // 位相リセット（$4003 を書くと波形の頭に戻る）
      this.env.start = true;
    }
  }
  // APUサイクル（CPU 2サイクル）ごとに呼ぶ
  tick() {
    if (this.timer === 0) { this.timer = this.period; this.seq = (this.seq + 7) & 7; }
    else this.timer--;
  }
  half() { if (!this.halt && this.len > 0) this.len--; }
  out() {
    if (this.len === 0 || this.period < 8 || !DUTY[this.duty][this.seq]) return 0;
    return this.env.out();
  }
}

// ---------- 三角波 ----------
class Triangle {
  constructor() { this.control = false; this.reloadVal = 0; this.linear = 0; this.reloadFlag = false; this.period = 0; this.timer = 0; this.seq = 0; this.len = 0; this.enabled = false; }
  write(r, v) {
    if (r === 0) { this.control = !!(v & 0x80); this.reloadVal = v & 0x7f; }
    else if (r === 2) this.period = (this.period & 0x700) | v;
    else if (r === 3) {
      this.period = (this.period & 0xff) | ((v & 7) << 8);
      if (this.enabled) this.len = LEN[v >> 3];
      this.reloadFlag = true;
    }
  }
  // CPUサイクルごとに呼ぶ（パルスの倍速なので同じ周期値で1オクターブ低い）
  tick() {
    if (this.timer === 0) {
      this.timer = this.period;
      if (this.len > 0 && this.linear > 0 && this.period >= 2) this.seq = (this.seq + 1) & 31;
    } else this.timer--;
  }
  quarter() {
    if (this.reloadFlag) this.linear = this.reloadVal;
    else if (this.linear > 0) this.linear--;
    if (!this.control) this.reloadFlag = false;
  }
  half() { if (!this.control && this.len > 0) this.len--; }
  out() { return TRI[this.seq]; }  // 止まっても最後の段の値を出し続ける（実機と同じ）
}

// ---------- ノイズ（15ビット線形帰還シフトレジスタ） ----------
class Noise {
  constructor() { this.env = new Envelope(); this.halt = false; this.mode = false; this.period = NOISE_P[0]; this.timer = 0; this.sr = 1; this.len = 0; this.enabled = false; }
  write(r, v) {
    if (r === 0) { this.halt = this.env.loop = !!(v & 0x20); this.env.constant = !!(v & 0x10); this.env.v = v & 15; }
    else if (r === 2) { this.mode = !!(v & 0x80); this.period = NOISE_P[v & 15]; }
    else if (r === 3) { if (this.enabled) this.len = LEN[v >> 3]; this.env.start = true; }
  }
  tick() {
    if (this.timer === 0) {
      this.timer = this.period - 1;
      // 帰還: bit0 XOR (短周期モードなら bit6、通常は bit1)
      const fb = (this.sr & 1) ^ ((this.sr >> (this.mode ? 6 : 1)) & 1);
      this.sr = (this.sr >> 1) | (fb << 14);
    } else this.timer--;
  }
  half() { if (!this.halt && this.len > 0) this.len--; }
  out() { return (this.len === 0 || (this.sr & 1)) ? 0 : this.env.out(); }
}

// ---------- サウンドドライバ（ゲーム側のプログラムに相当） ----------
// 1/60秒ごとに楽譜データを読み、レジスタに値を書き込む。
// 楽譜は「音の高さ・長さ・音量・波形」の演奏情報だけで、波形データは持たない。
class Driver {
  constructor(apu) { this.apu = apu; this.song = null; this.on = false; this.dutyOverride = [null, null]; }
  load(song) {
    this.song = song;
    this.state = song.tracks.map(() => ({ idx: -1, left: 0, frame: 0, note: null, lastHi: -1 }));
    this.frameNo = 0;
  }
  start() { if (!this.song) return; this.load(this.song); this.on = true; this.apu.write(0x4015, 0x0f); }
  stop() {
    this.on = false;
    const a = this.apu;
    a.write(0x4000, 0x30); a.write(0x4004, 0x30); a.write(0x4008, 0x80); a.write(0x400b, 0x08); a.write(0x400c, 0x30);
  }
  frame() {
    if (!this.on) return;
    const sp = this.song.speed;
    this.song.tracks.forEach((t, i) => {
      const s = this.state[i];
      if (s.left <= 0) {
        s.idx = (s.idx + 1) % t.events.length;
        const [note, units] = t.events[s.idx];
        s.note = note; s.left = units * sp; s.frame = 0;
        this.noteOn(t, s, i);
      }
      this.update(t, s, i);
      s.left--; s.frame++;
    });
    this.frameNo++;
  }
  noteOn(t, s, i) {
    const a = this.apu;
    if (s.note === null) return;
    if (t.type === 'pulse' || t.type === 'tri') {
      const f = 440 * Math.pow(2, (s.note - 69) / 12);
      const p = Math.round(CPU / ((t.type === 'tri' ? 32 : 16) * f) - 1);
      const base = t.type === 'tri' ? 0x4008 : 0x4000 + t.ch * 4;
      a.write(base + 2, p & 0xff);
      const hi = (p >> 8) & 7;
      // 上位を書くと位相がリセットされプチッと鳴るので、変わったときだけ書く（実際のドライバと同じ工夫）
      if (hi !== s.lastHi || t.type === 'tri') { a.write(base + 3, 0x08 | hi); s.lastHi = hi; }
    } else if (t.type === 'noise') {
      a.write(0x400f, 0x08);
    }
  }
  update(t, s, i) {
    const a = this.apu;
    const gap = s.left <= 1;   // 次の音の直前1フレームは切って粒立ちを出す
    if (t.type === 'pulse') {
      const duty = this.dutyOverride[t.ch] ?? t.duty;
      let vol = 0;
      if (s.note !== null && !gap) vol = Math.max(t.sustain, t.vol - Math.floor(s.frame / t.decay));
      a.write(0x4000 + t.ch * 4, (duty << 6) | 0x30 | vol);
    } else if (t.type === 'tri') {
      if (s.note === null || gap) { a.write(0x4008, 0x80); a.write(0x400b, 0x08 | (s.lastHi & 7)); }
      else a.write(0x4008, 0xff);
    } else if (t.type === 'noise') {
      const kit = this.song.drums[s.note];
      const step = kit && kit[s.frame];
      if (step) { a.write(0x400e, step[0]); a.write(0x400c, 0x30 | step[1]); }
      else a.write(0x400c, 0x30);
    }
  }
  position() {
    if (!this.on) return -1;
    return this.frameNo;
  }
}

// ---------- APU 本体 ----------
class APU {
  constructor() {
    this.p1 = new Pulse(); this.p2 = new Pulse(); this.tri = new Triangle(); this.noise = new Noise();
    this.regs = new Uint8Array(0x18);
    this.cycle = 0;
    this.fc = 0;
  }
  write(addr, v) {
    v &= 0xff;
    const r = addr - 0x4000;
    if (r >= 0 && r < 0x18) this.regs[r] = v;
    if (r < 4) this.p1.write(r, v);
    else if (r < 8) this.p2.write(r - 4, v);
    else if (r < 0x0c) this.tri.write(r - 8, v);
    else if (r < 0x10) this.noise.write(r - 0x0c, v);
    else if (r === 0x15) {
      const chs = [this.p1, this.p2, this.tri, this.noise];
      chs.forEach((c, i) => { c.enabled = !!(v & (1 << i)); if (!c.enabled) c.len = 0; });
    }
  }
  quarter() { this.p1.env.clock(); this.p2.env.clock(); this.noise.env.clock(); this.tri.quarter(); }
  half() { this.p1.half(); this.p2.half(); this.tri.half(); this.noise.half(); }
  // CPU 1サイクル進める。フレーム境界なら true を返す
  step() {
    this.tri.tick();
    this.noise.tick();
    if (this.cycle & 1) { this.p1.tick(); this.p2.tick(); }
    this.cycle++;
    this.fc++;
    // 4ステップモードのフレームカウンタ（約240Hzで1/4フレーム、120Hzで1/2フレーム）
    if (this.fc === 7457) this.quarter();
    else if (this.fc === 14913) { this.quarter(); this.half(); }
    else if (this.fc === 22371) this.quarter();
    else if (this.fc === 29829) { this.quarter(); this.half(); }
    else if (this.fc >= FRAME_CYCLES) { this.fc = 0; return true; }
    return false;
  }
}

// ---------- AudioWorkletProcessor ----------
class APUProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.apu = new APU();
    this.driver = new Driver(this.apu);
    this.cps = CPU / sampleRate;   // 1サンプルあたりのCPUサイクル数（約37〜41）
    this.acc = 0;
    this.mute = [false, false, false, false];
    // 実機の出力段に近いフィルタ（ハイパス約37Hz・ローパス約14kHz）
    this.hpA = 1 / (1 + 2 * Math.PI * 37 / sampleRate);
    this.lpA = 1 - Math.exp(-2 * Math.PI * 14000 / sampleRate);
    this.hpX = 0; this.hpY = 0; this.lpY = 0;
    // チャンネル別オシロスコープ用リングバッファ
    this.SC = 2048;
    this.scope = [0, 1, 2, 3].map(() => new Float32Array(this.SC));
    this.sp = 0;
    this.sinceMsg = 0;
    this.port.onmessage = e => this.onMsg(e.data);
  }
  onMsg(m) {
    if (m.writes) for (const [a, v] of m.writes) this.apu.write(a, v);
    if (m.song) this.driver.load(m.song);
    if (m.play === true) this.driver.start();
    if (m.play === false) this.driver.stop();
    if (m.mute) this.mute = m.mute;
    if (m.dutyOverride) this.driver.dutyOverride = m.dutyOverride;
    if (m.reset) { this.driver.on = false; this.apu.write(0x4015, 0); }
  }
  process(_in, outputs) {
    const out = outputs[0][0];
    const a = this.apu;
    for (let i = 0; i < out.length; i++) {
      this.acc += this.cps;
      const n = Math.floor(this.acc);
      this.acc -= n;
      let s1 = 0, s2 = 0, st = 0, sn = 0;
      for (let c = 0; c < n; c++) {
        if (a.step()) this.driver.frame();
        s1 += a.p1.out(); s2 += a.p2.out(); st += a.tri.out(); sn += a.noise.out();
      }
      // サイクル平均＝簡易な帯域制限（エイリアスを減らす）
      s1 /= n; s2 /= n; st /= n; sn /= n;
      const sc = [s1, s2, st, sn];
      for (let k = 0; k < 4; k++) this.scope[k][this.sp] = sc[k];
      this.sp = (this.sp + 1) % this.SC;
      if (this.mute[0]) s1 = 0;
      if (this.mute[1]) s2 = 0;
      if (this.mute[2]) st = 0;
      if (this.mute[3]) sn = 0;
      // 実機の非線形ミキサ（抵抗ラダーの近似式）
      const ps = s1 + s2;
      const pulse = ps > 0 ? 95.88 / (8128 / ps + 100) : 0;
      const tndIn = st / 8227 + sn / 12241;
      const tnd = tndIn > 0 ? 159.79 / (1 / tndIn + 100) : 0;
      const x = pulse + tnd;
      // ハイパスで直流を除き、ローパスで高域を丸める
      this.hpY = this.hpA * (this.hpY + x - this.hpX);
      this.hpX = x;
      this.lpY += this.lpA * (this.hpY - this.lpY);
      out[i] = this.lpY * 1.6;
    }
    for (let ch = 1; ch < outputs[0].length; ch++) outputs[0][ch].set(out);
    // 約30回/秒、チャンネル別波形とレジスタの中身をメインスレッドへ送る
    this.sinceMsg += out.length;
    if (this.sinceMsg >= 1536) {
      this.sinceMsg = 0;
      const N = 1024, scopes = [];
      for (let k = 0; k < 4; k++) {
        const b = new Float32Array(N);
        for (let j = 0; j < N; j++) b[j] = this.scope[k][(this.sp - N + j + this.SC) % this.SC];
        scopes.push(b);
      }
      this.port.postMessage({ scopes, regs: a.regs.slice(), frame: this.driver.position(),
        len: [a.p1.len, a.p2.len, a.tri.len, a.noise.len] });
    }
    return true;
  }
}

registerProcessor('apu-processor', APUProcessor);
