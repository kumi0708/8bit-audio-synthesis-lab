// README 用のスクリーンショットをヘッドレス Chrome で撮る（依存ライブラリなし、Chrome DevTools Protocol を直接使う）
// 使い方:
//   python3 -m http.server 8765  （別ターミナルで）
//   node scripts/capture.mjs [http://127.0.0.1:8765/]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL_ = process.argv[2] || 'http://127.0.0.1:8765/';
const OUT = new URL('../docs/images/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333;

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, '--autoplay-policy=no-user-gesture-required',
  '--hide-scrollbars', '--mute-audio', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'cap-'))}`, 'about:blank'
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0;
const pending = new Map();
const cmd = (method, params = {}, sessionId) => new Promise(res => {
  const i = ++id; pending.set(i, res);
  ws.send(JSON.stringify({ id: i, method, params, sessionId }));
});

async function main() {
  let ver;
  for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });

  const { targetId } = await cmd('Target.createTarget', { url: 'about:blank' });
  const { sessionId: s } = await cmd('Target.attachToTarget', { targetId, flatten: true });
  const ev = expr => cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, s).then(r => r?.result?.value);

  async function view(w, h, mobile = false) {
    await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile }, s);
  }
  async function shot(name, selector, pad = 0) {
    const r = await ev(`(() => { const e = document.querySelector('${selector}'); e.scrollIntoView({block:'start'}); const b = e.getBoundingClientRect(); return {x:b.x+scrollX, y:b.y+scrollY, w:b.width, h:b.height}; })()`);
    await sleep(700);
    const clip = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.w + pad * 2, height: r.h + pad * 2, scale: 1 };
    const { data } = await cmd('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true }, s);
    writeFileSync(new URL(name, OUT), Buffer.from(data, 'base64'));
    console.log('wrote', name);
  }

  await cmd('Page.enable', {}, s);
  await view(1280, 900);
  await cmd('Page.navigate', { url: URL_ }, s);
  await sleep(2500);
  await ev(`localStorage.clear()`);
  await shot('screenshot-hero.png', '.hero');

  // ラボ: 25% を鳴らして実測マーカーを出す
  await ev(`document.getElementById('try-1').click()`);
  await sleep(2500);
  await shot('screenshot-lab-25.png', '#lab .lab');
  await ev(`document.getElementById('duty-0').click()`);
  await sleep(1800);
  await shot('screenshot-lab-12.png', '#lab .lab');
  await ev(`document.getElementById('ch-tri').click()`);
  await sleep(1800);
  await shot('screenshot-lab-tri.png', '#lab .lab');
  await ev(`document.getElementById('ch-noise').click()`);
  await sleep(1800);
  await shot('screenshot-lab-noise.png', '#lab .lab');
  await ev(`document.getElementById('play').click(); document.getElementById('ch-pulse').click(); document.getElementById('duty-2').click()`);

  await shot('screenshot-duty.png', '#duty');

  // 演奏
  await ev(`document.getElementById('songPlay').click()`);
  await sleep(4000);
  await shot('screenshot-song.png', '#song');
  await ev(`document.getElementById('songPlay').click()`);
  await shot('screenshot-how.png', '#how');

  // スマートフォン幅
  await view(390, 844, true);
  await cmd('Page.navigate', { url: URL_ }, s);
  await sleep(2500);
  const { data } = await cmd('Page.captureScreenshot', { format: 'png' }, s);
  writeFileSync(new URL('screenshot-mobile.png', OUT), Buffer.from(data, 'base64'));
  console.log('wrote screenshot-mobile.png');

  ws.close();
  chrome.kill();
}
main().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
