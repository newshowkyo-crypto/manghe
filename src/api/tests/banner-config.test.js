// H02：banner 配置（无配置空数组 / 写读往返 / 排序 / 非法过滤）
const fs = require('fs');
const path = require('path');
process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', 'banner-config-h02.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { getDB } = require('../lib/db');

test('H02：匿名 banners 端点（无配置空数组 / 写后按 sort 返回 / 非法项过滤）', () => {
  const db = new Database(process.env.MX_DB_PATH);
  db.exec(`CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)`);
  db.close();
  const cfgRouter = require('../routes/config');
  const layer = cfgRouter.stack.find((l) => l.route && l.route.path === '/banners');
  const handle = layer.route.stack[layer.route.stack.length - 1].handle;
  let out = null;
  handle({ query: {}, headers: {} }, { json: (b) => { out = b; } });
  assert.deepStrictEqual(out.data.banners, [], '无配置=空数组（H5 静态兜底）');
  // 写入（admin 端点直调）
  const mxRouter = require('../routes/admin-mx');
  const postLayer = mxRouter.stack.find((l) => l.route && l.route.path === '/banners' && l.route.methods.post);
  const postHandle = postLayer.route.stack[postLayer.route.stack.length - 1].handle;
  let postOut = null;
  postHandle({ body: { banners: [
    { url: '/assets/mx/banner/banner-2.svg', link: '', sort: 2 },
    { url: '/assets/mx/banner/banner-1.svg', link: '/box/8001', sort: 1 },
    { nope: true },
  ] }, headers: {} }, { json: (b) => { postOut = b; } });
  assert.strictEqual(postOut.code, 200);
  assert.strictEqual(postOut.data.banners.length, 2, '非法项过滤');
  // 再读：按 sort 排序
  out = null;
  handle({ query: {}, headers: {} }, { json: (b) => { out = b; } });
  assert.strictEqual(out.data.banners[0].url, '/assets/mx/banner/banner-1.svg', 'sort=1 在前');
  assert.strictEqual(out.data.banners[0].link, '/box/8001');
});
