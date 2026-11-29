/**
 * LOOP-K N49 回归网之五：上传限制（G-82）
 * 扩展名白名单 jpg/jpeg/png/webp/gif、单文件 5MB；非法类型/超限/伪装扩展名 400 且不残留文件；SVG 不放开。
 * 四个入口 /admin/upload/image|upload 与 /api/upload/image|upload 行为一致。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n49-up-'));
process.env.JWT_SECRET = 'n49-up-secret-16+;';
process.env.UPLOAD_DIR = path.join(TMP, 'uploads');

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const { UPLOAD_CONFIG } = require('../routes/upload');

let handle = null;
let SUPER = null;

// 真 PNG（sharp 生成）：上传管线会做 magic + 图片元数据双重复核，假头会被拒。
// O01 收口：夹具自足——测试内用 sharp 现场生成，不再依赖手工放在 Temp 顶层的
// n49-real-png.png（clean clone / Temp 清理后 readFileSync 必 fallback 成 4 字节假头，
// magic 复核拒 → 「合法 PNG 应 200」假失败；LOOP-K 执行期曾在该机手工放置过此文件）。
let PNG_BYTES = null;
async function realPngBytes() {
  if (PNG_BYTES) return PNG_BYTES;
  const sharp = require('sharp');
  PNG_BYTES = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 255, g: 120, b: 0 } } }).png().toBuffer();
  return PNG_BYTES;
}

function multipart(filename, bytes, boundary) {
  return Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
}

test('N49-up 常量导出：白名单五类型、5MB、无 svg', () => {
  assert.deepStrictEqual(UPLOAD_CONFIG.allowedTypes, ['jpg', 'jpeg', 'png', 'webp', 'gif']);
  assert.strictEqual(UPLOAD_CONFIG.maxFileSize, 5 * 1024 * 1024);
});

test('N49-up 四个入口：合法 PNG 200；svg/html/pdf/超限/伪装扩展名各 400 且不残留文件', async () => {
  const PNG_BYTES = await realPngBytes();
  handle = await startApp({ dbPath: path.join(TMP, 'main.db') });
  const db = handle.db;
  SUPER = signAdmin(1, process.env.JWT_SECRET);
  const base = handle.url;
  const entries = ['/admin/upload/image', '/admin/upload/upload', '/api/upload/image', '/api/upload/upload'];
  const dir = UPLOAD_CONFIG.uploadDir;
  for (const entry of entries) {
    const token = entry.startsWith('/api/') ? undefined : SUPER; // /api/upload 走会员鉴权（签会员令牌）
    let memberTok = null;
    if (entry.startsWith('/api/')) {
      const jwt = require('jsonwebtoken');
      const m = db.prepare('SELECT * FROM member WHERE id = 9001').get();
      memberTok = jwt.sign({ id: m.id, role: 'member', auth_state: require('../lib/session-state').fingerprint('member', m, process.env.JWT_SECRET) }, process.env.JWT_SECRET, { expiresIn: '2h' });
    }
    const auth = entry.startsWith('/api/') ? memberTok : SUPER;
    // 合法 PNG
    const b1 = 'n49b' + Math.random().toString(36).slice(2, 8);
    const r1 = await fetch(base + entry, { method: 'POST', headers: { Authorization: 'Bearer ' + auth, 'Content-Type': 'multipart/form-data; boundary=' + b1 }, body: multipart('ok.png', PNG_BYTES, b1) });
    const j1 = await r1.json().catch(() => null);
    assert.strictEqual(j1 && j1.code, 200, `${entry} 合法 PNG 应 200，实得 ${JSON.stringify(j1).slice(0, 120)}`);
    // SVG 拒
    const b2 = 'n49s' + Math.random().toString(36).slice(2, 8);
    const r2 = await fetch(base + entry, { method: 'POST', headers: { Authorization: 'Bearer ' + auth, 'Content-Type': 'multipart/form-data; boundary=' + b2 }, body: multipart('bad.svg', Buffer.from('<svg/>'), b2) });
    const j2 = await r2.json().catch(() => null);
    assert.strictEqual(j2 && j2.code, 400, `${entry} svg 应 400`);
    // HTML 拒
    const b3 = 'n49h' + Math.random().toString(36).slice(2, 8);
    const r3 = await fetch(base + entry, { method: 'POST', headers: { Authorization: 'Bearer ' + auth, 'Content-Type': 'multipart/form-data; boundary=' + b3 }, body: multipart('bad.html', Buffer.from('<p>x</p>'), b3) });
    const j3 = await r3.json().catch(() => null);
    assert.strictEqual(j3 && j3.code, 400, `${entry} html 应 400`);
    // 超限（5MB+1）拒
    const b4 = 'n49l' + Math.random().toString(36).slice(2, 8);
    const r4 = await fetch(base + entry, { method: 'POST', headers: { Authorization: 'Bearer ' + auth, 'Content-Type': 'multipart/form-data; boundary=' + b4 }, body: multipart('big.png', Buffer.concat([PNG_BYTES, Buffer.alloc(5 * 1024 * 1024 + 1 - PNG_BYTES.length, 0)]), b4) });
    const j4 = await r4.json().catch(() => null);
    assert.strictEqual(j4 && j4.code, 400, `${entry} 超限应 400`);
    // 伪装扩展名（png 扩展 + HTML 内容）拒
    const b5 = 'n49f' + Math.random().toString(36).slice(2, 8);
    const r5 = await fetch(base + entry, { method: 'POST', headers: { Authorization: 'Bearer ' + auth, 'Content-Type': 'multipart/form-data; boundary=' + b5 }, body: multipart('fake.png', Buffer.from('<html>not an image</html>'), b5) });
    const j5 = await r5.json().catch(() => null);
    assert.strictEqual(j5 && j5.code, 400, `${entry} 伪装扩展名应 400，实得 ${JSON.stringify(j5).slice(0, 120)}`);
    // 不残留文件
    const left = fs.readdirSync(dir).filter((f) => f.includes('bad') || f.includes('fake') || f.includes('big'));
    assert.deepStrictEqual(left, [], `${entry} 残留文件: ` + left.join(','));
  }
});

test('N49-up 收尾', async () => { await stopApp(handle); });
