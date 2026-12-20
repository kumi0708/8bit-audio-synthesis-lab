// デモ曲「はじまりの丘」（このプロジェクトのオリジナル曲）
// 楽譜は「音名:長さ」の並びだけ。1単位 = 16分音符 = speed フレーム（1フレーム=1/60秒）
// ドライバはこの演奏情報を読んで、毎フレームAPUのレジスタに値を書き込む。
import { midi } from './theory.js';

const MELODY = [
  'E5:2 G5:2 C6:4 B5:2 G5:2 E5:4',
  'A5:2 C6:2 E6:4 D6:2 C6:2 A5:4',
  'F5:2 A5:2 C6:2 A5:2 G5:2 F5:2 E5:2 F5:2',
  'G5:6 D5:2 G5:4 -:4',
  'E5:2 G5:2 C6:4 E6:2 D6:2 C6:4',
  'C6:2 B5:2 A5:4 E5:2 A5:2 C6:4',
  'C6:4 A5:2 F5:2 A5:4 C6:2 D6:2',
  'B5:4 D6:4 C6:8'
];

const ARP = {
  C: 'C5:2 G4:2 E4:2 G4:2 C5:2 G4:2 E4:2 G4:2',
  Am: 'C5:2 A4:2 E4:2 A4:2 C5:2 A4:2 E4:2 A4:2',
  F: 'C5:2 A4:2 F4:2 A4:2 C5:2 A4:2 F4:2 A4:2',
  G: 'D5:2 B4:2 G4:2 B4:2 D5:2 B4:2 G4:2 B4:2'
};
const BASS = {
  C: 'C3:4 C3:2 C4:2 C3:4 G2:4',
  Am: 'A2:4 A2:2 A3:2 A2:4 E2:4',
  F: 'F2:4 F2:2 F3:2 F2:4 C3:4',
  G: 'G2:4 G2:2 G3:2 G2:4 D3:4'
};
const CHORDS = ['C', 'Am', 'F', 'G', 'C', 'Am', 'F', 'G'];
const DRUM_BAR = 'K:2 H:2 S:2 H:2 K:2 K:2 S:2 H:2';

const parse = s => s.trim().split(/\s+/).map(tok => {
  const [n, u] = tok.split(':');
  return [n === '-' ? null : midi(n), +u];
});
const drums = s => s.trim().split(/\s+/).map(tok => {
  const [n, u] = tok.split(':');
  return [n, +u];
});

export const SONG = {
  title: 'はじまりの丘',
  speed: 7,               // 16分音符1つ = 7フレーム（約128BPM）
  bars: 8,
  unitsPerBar: 16,
  tracks: [
    { name: 'パルス波 1', role: 'メロディー', type: 'pulse', ch: 0, duty: 2, vol: 11, sustain: 6, decay: 5,
      events: parse(MELODY.join(' ')) },
    { name: 'パルス波 2', role: '分散和音', type: 'pulse', ch: 1, duty: 0, vol: 6, sustain: 3, decay: 3,
      events: parse(CHORDS.map(c => ARP[c]).join(' ')) },
    { name: '三角波', role: 'ベース', type: 'tri',
      events: parse(CHORDS.map(c => BASS[c]).join(' ')) },
    { name: 'ノイズ', role: 'ドラム', type: 'noise',
      events: drums(Array(8).fill(DRUM_BAR).join(' ')) }
  ],
  // ドラム音色: フレームごとの [$400E の値(周期), 音量]
  drums: {
    K: [[12, 15], [13, 12], [14, 8], [15, 4], [15, 1]],
    S: [[6, 13], [6, 11], [7, 8], [7, 6], [8, 4], [8, 2], [9, 1]],
    H: [[1, 7], [1, 4], [1, 2]]
  }
};
