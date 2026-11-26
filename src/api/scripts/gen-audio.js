#!/usr/bin/env node
// LOOP-K N37（G-76）：程序合成「中奖」音效。纯 Node（内置 fs），不连库、不读 MX_DB_PATH、不引入素材。
// 格式（G-76）：WAV，44 字节标准头，PCM 16 位，单声道，44100 Hz，时长 0.6 秒（< 1 秒）。
// 用法：node scripts/gen-audio.js [--out <目录>]
//   缺省写到仓库内正式位置 src/h5/public/assets/audio/win.wav；
//   带 --out 时写到 <目录>/h5/public/assets/audio/win.wav（相对路径与 base/src 口径一致）。
// 同一台机器上重复运行逐字节相同：合成参数全部写死，无时间戳、无随机数。
const fs = require('fs');
const path = require('path');

const RATE = 44100;
const DURATION = 0.6; // 秒
const N = Math.floor(RATE * DURATION);

// 合成：C 大调上行琶音收在纯一度上（C5 → E5 → G5 → C6），合成波 = 基频正弦 + 1/2 幅度二次谐波，
// 每音 0.14 秒、相邻音交叠 0.02 秒淡入淡出；整体 8ms 淡入 / 末 120ms 指数淡出，防止爆音。
// 全部参数写死 → 输出逐字节可复现。
const NOTES = [
  { f: 523.25, t0: 0.0, dur: 0.14 }, // C5
  { f: 659.25, t0: 0.13, dur: 0.14 }, // E5
  { f: 783.99, t0: 0.26, dur: 0.14 }, // G5
  { f: 1046.5, t0: 0.39, dur: 0.21 }, // C6（收尾长一点）
];
function sampleAt(t) {
  let v = 0;
  for (const n of NOTES) {
    const te = t - n.t0;
    if (te < 0 || te > n.dur) continue;
    const fadeIn = Math.min(1, te / 0.02);
    const fadeOut = Math.min(1, (n.dur - te) / 0.02);
    const env = 0.6 * fadeIn * fadeOut;
    v += env * (Math.sin(2 * Math.PI * n.f * t) + 0.5 * Math.sin(4 * Math.PI * n.f * t));
  }
  // 整体包络：8ms 淡入，末 120ms 线性淡出
  const attack = Math.min(1, t / 0.008);
  const release = Math.min(1, (DURATION - t) / 0.12);
  return v * attack * release;
}

function buildWav() {
  const dataBytes = N * 2; // 16 位单声道
  const buf = Buffer.alloc(44 + dataBytes);
  // RIFF / fmt / data 标准头
  buf.write('RIFF', 0, 'ascii'); buf.writeUInt32LE(36 + dataBytes, 4); buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii'); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // 单声道
  buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii'); buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < N; i++) {
    const s = Math.max(-1, Math.min(1, sampleAt(i / RATE)));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return buf;
}

function main() {
  const argv = process.argv.slice(2);
  let outDir = null;
  const oi = argv.indexOf('--out');
  if (oi !== -1) {
    outDir = argv[oi + 1];
    if (!outDir) { console.error('gen-audio: --out 需要一个目录参数'); process.exit(2); }
  }
  const dest = outDir
    ? path.join(outDir, 'h5', 'public', 'assets', 'audio', 'win.wav')
    : path.resolve(__dirname, '..', '..', 'h5', 'public', 'assets', 'audio', 'win.wav');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const wav = buildWav();
  fs.writeFileSync(dest, wav);
  console.log(`gen-audio: win.wav ${(wav.length / 1024).toFixed(1)} KB（${(N / RATE).toFixed(3)} 秒）→ ${dest}`);
}
main();
